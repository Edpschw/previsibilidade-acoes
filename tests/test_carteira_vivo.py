"""Aba Carteira contra o Supabase de verdade (projeto das contas em CONTA, no começo de carteira.js).

Manda as mesmas chamadas que o supabase-js faz pelo site (cadastro, login, ler em páginas, gravar em lote com
`columns`, alterar, apagar, apagar a conta) e confere as regras de acesso de db/carteira.sql: quem não entrou não lê
nada; cada conta só vê e muda as próprias linhas; o dono de uma linha não pode ser escolhido nem trocado; apagar a
conta leva os lançamentos junto. Cria duas contas de teste e apaga as duas no fim.

Só roda quando pedido (precisa de internet e de "Confirm email" desligado no Supabase):

    CARTEIRA_VIVO=1 python3 -m unittest tests.test_carteira_vivo -v
"""

import json
import os
import re
import secrets
import unittest
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
JS = (RAIZ / "carteira.js").read_text(encoding="utf-8")
URL = re.search(r'\burl: "([^"]*)"', JS).group(1)
CHAVE = re.search(r'\bchave: "([^"]*)"', JS).group(1)
CAMPOS = re.search(r'var CAMPOS = "([^"]+)";', JS).group(1)
COLUNAS = '"ticker","tipo","data","quantidade","preco","custos"'


def chamar(metodo, caminho, corpo=None, token=None, prefer=None):
    """(status, resposta em JSON ou None)"""
    cab = {"apikey": CHAVE, "Content-Type": "application/json", "Accept": "application/json"}
    if token:
        cab["Authorization"] = "Bearer " + token
    if prefer:
        cab["Prefer"] = prefer
    dados = json.dumps(corpo).encode() if corpo is not None else None
    req = urllib.request.Request(URL + caminho, data=dados, method=metodo, headers=cab)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            texto = r.read().decode()
            return r.status, (json.loads(texto) if texto else None)
    except urllib.error.HTTPError as e:
        with e:
            texto = e.read().decode()
        try:
            return e.code, json.loads(texto)
        except ValueError:
            return e.code, texto


def listar(token):
    q = urllib.parse.urlencode({"select": CAMPOS, "order": "data.asc,criado_em.asc", "offset": 0, "limit": 1000})
    return chamar("GET", "/rest/v1/transacao?" + q, token=token)


def gravar(token, linhas, colunas=COLUNAS):
    q = urllib.parse.urlencode({"columns": colunas, "select": CAMPOS})
    return chamar("POST", "/rest/v1/transacao?" + q, linhas, token=token, prefer="return=representation")


def por_id(id_):
    return "/rest/v1/transacao?id=eq." + urllib.parse.quote(id_)


@unittest.skipUnless(os.environ.get("CARTEIRA_VIVO") == "1", "teste com o Supabase de verdade: CARTEIRA_VIVO=1")
class CarteiraNoSupabase(unittest.TestCase):
    contas = []

    @classmethod
    def criar_conta(cls):
        email = f"rt-teste-{secrets.token_hex(5)}@mailinator.com"
        senha = "Teste-" + secrets.token_urlsafe(12)
        st, r = chamar("POST", "/auth/v1/signup", {"email": email, "password": senha})
        assert st == 200, f"cadastro: {st} {r}"
        assert isinstance(r, dict) and r.get("access_token"), (
            "o cadastro não devolveu sessão: desligue Confirm email em Authentication › Sign In / Providers")
        conta = {"email": email, "senha": senha, "token": r["access_token"], "id": r["user"]["id"]}
        cls.contas.append(conta)
        return conta

    @classmethod
    def tearDownClass(cls):
        sobras = []
        for c in cls.contas:
            chamar("POST", "/rest/v1/rpc/apagar_minha_conta", {}, token=c["token"])
            st, _ = chamar("POST", "/auth/v1/token?grant_type=password", {"email": c["email"], "password": c["senha"]})
            if st != 400:
                sobras.append(c["email"])
        if sobras:
            raise AssertionError("contas de teste que sobraram no Supabase (apague em Authentication › Users): " + ", ".join(sobras))

    def test_fluxo(self):
        self.assertTrue(URL and CHAVE.startswith("sb_publishable_"), "CONTA sem endereço ou chave publicável")
        # com a confirmação de e-mail ligada, o cadastro não entra e a conta de teste ficaria pendurada: para antes
        st, conf = chamar("GET", "/auth/v1/settings")
        self.assertEqual(st, 200, conf)
        self.assertTrue(conf.get("mailer_autoconfirm"), "Confirm email ligado: desligue em Authentication › Sign In / Providers")

        # quem não entrou não lê, não grava e não apaga conta
        st, _ = listar(None)
        self.assertIn(st, (401, 403), "anônimo leu a tabela")
        st, _ = gravar(None, [{"ticker": "PETR4", "tipo": "compra", "data": "2024-01-02", "quantidade": 1, "preco": 30, "custos": 0}])
        self.assertIn(st, (401, 403), "anônimo gravou")
        st, _ = chamar("POST", "/rest/v1/rpc/apagar_minha_conta", {})
        self.assertIn(st, (401, 403, 404), "anônimo chamou apagar_minha_conta")

        a, b = self.criar_conta(), self.criar_conta()

        # O caixa é separado das operações, isolado por titular e versão.
        caixa = "/rest/v1/caixa_carteira"
        versao = "ab234567-0000-4000-8000-000000000001"
        nova = "ab234567-0000-4000-8000-000000000002"
        doc = {"ajustes": {}, "mov": [{"tipo": "saldo", "valor": 1000, "data": "2025-01-02"}]}
        linha = {"user_id": a["id"], "revisao": versao, "extrato": doc}
        self.assertIn(chamar("GET", caixa)[0], (401, 403))
        self.assertIn(chamar("POST", caixa, linha, b["token"])[0], (401, 403))
        self.assertEqual(chamar("POST", caixa, linha, a["token"])[0], 201)
        self.assertEqual(chamar("GET", caixa, token=b["token"]), (200, []))
        cond = caixa + "?revisao=eq." + versao
        for conta, n in [(b, 0), (a, 1), (a, 0)]:
            st, itens = chamar("PATCH", cond, {"revisao": nova}, conta["token"], "return=representation")
            self.assertEqual(st, 200)
            self.assertEqual(len(itens), n)
        self.assertEqual(chamar("DELETE", caixa+"?user_id=eq."+a["id"], token=b["token"],
                                prefer="return=representation"), (200, []))
        self.assertEqual(chamar("GET", caixa, token=a["token"])[1][0]["extrato"], doc)

        estrategias = "/rest/v1/estrategias_carteira"
        versao = "ab234567-0000-4000-8000-000000000001"
        nova = "ab234567-0000-4000-8000-000000000002"
        doc = {"grupos": [{"id":"padrao","nome":"Renda","instituicao":"","meta":None}], "partes": []}
        linha = {"user_id": a["id"], "revisao": versao, "extrato": doc}
        self.assertIn(chamar("GET", estrategias)[0], (401, 403))
        self.assertIn(chamar("POST", estrategias, linha, b["token"])[0], (401, 403))
        self.assertEqual(chamar("POST", estrategias, linha, a["token"])[0], 201)
        self.assertEqual(chamar("GET", estrategias, token=b["token"]), (200, []))
        cond = estrategias + "?revisao=eq." + versao
        for conta, n in [(b, 0), (a, 1), (a, 0)]:
            st, itens = chamar("PATCH", cond, {"revisao": nova}, conta["token"], "return=representation")
            self.assertEqual(st, 200)
            self.assertEqual(len(itens), n)
        self.assertEqual(chamar("DELETE", estrategias+"?user_id=eq."+a["id"], token=b["token"],
                                prefer="return=representation"), (200, []))
        self.assertEqual(chamar("GET", estrategias, token=a["token"])[1][0]["extrato"], doc)

        pesquisa = "/rest/v1/pesquisa_excel"
        self.assertIn(chamar("GET", pesquisa)[0], (401, 403))
        self.assertIn(chamar("POST", pesquisa, {"user_id":a["id"],"interesse":True}, b["token"])[0], (401,403))
        from datetime import datetime
        from zoneinfo import ZoneInfo
        dia = datetime.now(ZoneInfo("America/Sao_Paulo")).date().isoformat()
        ativo = "2026-12-27" <= dia <= "2027-01-25"
        st = chamar("POST", pesquisa, {"interesse":True}, a["token"])[0]
        self.assertEqual(st, 201 if ativo else 403)
        if ativo:
            self.assertEqual(chamar("POST", pesquisa, {"interesse":True}, a["token"])[0],409)
            self.assertEqual(chamar("GET", pesquisa, token=b["token"]), (200, []))
            self.assertEqual(chamar("DELETE", pesquisa+"?user_id=eq."+a["id"],token=b["token"],prefer="return=representation"), (200, []))
            self.assertEqual(len(chamar("GET", pesquisa, token=a["token"])[1]),1)
            self.assertEqual(chamar("DELETE", pesquisa+"?user_id=eq."+a["id"],token=a["token"])[0],204)
            self.assertEqual(chamar("GET", pesquisa, token=a["token"]), (200, []))

        # A grava em lote, como o site (columns + select) e lê em ordem
        lote = [
            {"ticker": "PETR4", "tipo": "compra", "data": "2024-03-01", "quantidade": 100, "preco": 38.5, "custos": 4.9},
            {"ticker": "VALE3", "tipo": "compra", "data": "2024-01-02", "quantidade": 50, "preco": 70.1, "custos": 0},
            {"ticker": "PETR4", "tipo": "venda", "data": "2024-06-03", "quantidade": 40, "preco": 37.2, "custos": 0},
        ]
        st, r = gravar(a["token"], lote)
        self.assertEqual(st, 201, r)
        self.assertEqual(len(r), 3)
        self.assertEqual(set(r[0]), set(CAMPOS.split(",")), "campos devolvidos")
        st, r = listar(a["token"])
        self.assertEqual(st, 200, r)
        self.assertEqual([x["data"] for x in r], ["2024-01-02", "2024-03-01", "2024-06-03"])
        ids = {x["ticker"] + x["tipo"]: x["id"] for x in r}

        # o dono não é escolhido pelo navegador: gravar ou trocar user_id é recusado
        st, _ = gravar(a["token"], [dict(lote[0], user_id=b["id"])], COLUNAS + ',"user_id"')
        self.assertIn(st, (401, 403), "gravou com user_id escolhido")
        st, _ = chamar("PATCH", por_id(ids["PETR4compra"]), {"user_id": b["id"]}, token=a["token"])
        self.assertIn(st, (401, 403), "trocou o dono da linha")

        # regras do banco: ticker, data e quantidade
        for ruim in ({"ticker": "petr4"}, {"data": "1980-01-01"}, {"quantidade": 0}):
            st, _ = gravar(a["token"], [dict(lote[0], **ruim)])
            self.assertEqual(st, 400, f"aceitou {ruim}")

        # B não vê, não altera e não apaga nada de A
        st, r = listar(b["token"])
        self.assertEqual((st, r), (200, []))
        st, r = chamar("PATCH", por_id(ids["PETR4compra"]), {"quantidade": 1}, token=b["token"], prefer="return=representation")
        self.assertEqual((st, r), (200, []), "B alterou linha de A")
        st, r = chamar("DELETE", por_id(ids["PETR4compra"]), token=b["token"], prefer="return=representation")
        self.assertEqual((st, r), (200, []), "B apagou linha de A")
        st, r = chamar("DELETE", "/rest/v1/transacao?user_id=eq." + a["id"], token=b["token"], prefer="return=representation")
        self.assertEqual((st, r), (200, []), "B apagou tudo de A")
        self.assertEqual(len(listar(a["token"])[1]), 3)

        # A altera e apaga as próprias linhas, como o site
        st, _ = chamar("PATCH", por_id(ids["PETR4compra"]), {"ticker": "PETR4", "tipo": "compra", "data": "2024-03-01", "quantidade": 150, "preco": 38.5, "custos": 4.9}, token=a["token"])
        self.assertIn(st, (200, 204))
        st, _ = chamar("DELETE", por_id(ids["VALE3compra"]), token=a["token"])
        self.assertIn(st, (200, 204))
        r = listar(a["token"])[1]
        self.assertEqual([(x["ticker"], float(x["quantidade"])) for x in r], [("PETR4", 150.0), ("PETR4", 40.0)])

        # "Apagar todos" do site: delete pelo user_id
        st, _ = chamar("DELETE", "/rest/v1/transacao?user_id=eq." + a["id"], token=a["token"])
        self.assertIn(st, (200, 204))
        self.assertEqual(listar(a["token"])[1], [])

        # apagar a conta leva o login e os lançamentos
        self.assertEqual(gravar(a["token"], lote[:1])[0], 201)
        st, r = chamar("POST", "/rest/v1/rpc/apagar_minha_conta", {}, token=a["token"])
        self.assertIn(st, (200, 204), r)
        self.assertEqual(listar(a["token"])[1], [], "lançamentos sobraram depois de apagar a conta")
        st, _ = chamar("POST", "/auth/v1/token?grant_type=password", {"email": a["email"], "password": a["senha"]})
        self.assertEqual(st, 400, "a conta apagada ainda entra")


if __name__ == "__main__":
    unittest.main()
