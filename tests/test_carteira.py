"""Aba Carteira (carteira.js): contas no Node (tests/carteira_contas.js: preço médio, vendas, desdobramento, proventos
com data-com e IR do JCP, venda maior que a posição, dólar pela PTAX do dia, cota diária, marcas do gráfico, CSV,
armazenamento no navegador e na conta) e conferências do que vai ao ar: regras de acesso por linha da tabela no
Supabase (db/carteira.sql), versão do supabase-js em vendor/ e a aba ligada no index.html, no app.js e no i18n.js.

    python3 -m unittest tests.test_carteira      # as contas são puladas se o Node não estiver instalado
"""

import re
import shutil
import subprocess
import unittest
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
CONTAS = RAIZ / "tests" / "carteira_contas.js"


@unittest.skipUnless(shutil.which("node"), "Node não instalado")
class ContasDaCarteira(unittest.TestCase):
    def test_contas(self):
        r = subprocess.run(["node", str(CONTAS)], capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr or r.stdout)
        self.assertIn("ok", r.stdout)


class TabelaNoSupabase(unittest.TestCase):
    """A chave publicável vai no site: quem protege a carteira de cada um é a regra por linha do banco."""

    sql = (RAIZ / "db" / "carteira.sql").read_text(encoding="utf-8")

    def test_rls_ligado(self):
        self.assertRegex(self.sql, r"alter table public\.transacao enable row level security;")

    def test_cada_operacao_so_do_dono(self):
        for op in ("select", "insert", "update", "delete"):
            pol = re.search(r"create policy \"[^\"]+\" on public\.transacao\s+for " + op + r" to authenticated ([^;]+);", self.sql)
            self.assertIsNotNone(pol, f"sem regra para {op}")
            regra = pol.group(1)
            if op in ("select", "update", "delete"):
                self.assertIn("using ((select auth.uid()) = user_id)", regra, op)
            if op in ("insert", "update"):
                self.assertIn("with check ((select auth.uid()) = user_id)", regra, op)

    def test_anon_sem_acesso_e_dono_fixo(self):
        self.assertIn("revoke all on public.transacao from anon, authenticated;", self.sql)
        self.assertNotRegex(self.sql, r"grant [^;]*\bto anon\b")
        # insert e update só nos campos do lançamento: dono, id e data de registro vêm do banco
        for op in ("insert", "update"):
            g = re.search(r"grant " + op + r" \(([^)]+)\) on public\.transacao to authenticated;", self.sql)
            self.assertIsNotNone(g, op)
            colunas = {c.strip() for c in g.group(1).split(",")}
            self.assertEqual(colunas, {"ticker", "tipo", "data", "quantidade", "preco", "custos"}, op)
        self.assertIn("references auth.users (id) on delete cascade", self.sql)
        self.assertIn("default auth.uid()", self.sql)

    def test_limite_igual_ao_do_site(self):
        js = (RAIZ / "carteira.js").read_text(encoding="utf-8")
        limite = re.search(r"var MAX_LANCAMENTOS = (\d+);", js).group(1)
        self.assertIn(f">= {limite} then", self.sql)

    def test_funcoes_com_search_path_fixo(self):
        for f in re.findall(r"create or replace function [^$]+?\$\$", self.sql, re.S):
            self.assertIn("set search_path = ''", f)


class Ligacoes(unittest.TestCase):
    def test_supabase_js_da_versao_certa(self):
        js = (RAIZ / "carteira.js").read_text(encoding="utf-8")
        versao = re.search(r'var SUPABASE_JS = "vendor/supabase/supabase\.js\?v=([\d.]+)";', js).group(1)
        notice = (RAIZ / "vendor" / "supabase" / "NOTICE").read_text(encoding="utf-8")
        self.assertIn(f"supabase-js {versao} ", notice)
        lib = (RAIZ / "vendor" / "supabase" / "supabase.js").read_text(encoding="utf-8")
        self.assertTrue(lib.startswith("var supabase="), "build UMD (window.supabase)")
        self.assertTrue((RAIZ / "vendor" / "supabase" / "LICENSE").exists())

    def test_chave_da_conta_e_publica(self):
        """No site só pode ir a chave publicável (ou a anon antiga), nunca a secreta (service_role)."""
        js = (RAIZ / "carteira.js").read_text(encoding="utf-8")
        chave = re.search(r'chave: "([^"]*)"', js).group(1)
        url = re.search(r'url: "([^"]*)"', js).group(1)
        self.assertFalse(chave.startswith("sb_secret_"), "chave secreta no site")
        if chave.startswith("eyJ"):   # chave antiga (JWT): o papel tem de ser anon
            import base64, json
            meio = chave.split(".")[1]
            dados = json.loads(base64.urlsafe_b64decode(meio + "=" * (-len(meio) % 4)))
            self.assertEqual(dados.get("role"), "anon")
        self.assertEqual(bool(url), bool(chave), "endereço e chave vão juntos")
        if url:
            self.assertRegex(url, r"^https://[a-z0-9]+\.supabase\.co$")

    def test_aba_ligada(self):
        html = (RAIZ / "index.html").read_text(encoding="utf-8")
        self.assertIn('href="#/carteira" data-nav="carteira" data-i18n="nav_carteira"', html)
        self.assertLess(html.index('src="graficos.js'), html.index('src="carteira.js'))   # usa RealTermsGraficos.diario
        app = (RAIZ / "app.js").read_text(encoding="utf-8")
        self.assertIn('alvo === "carteira" ? "carteira"', app)
        self.assertIn("window.RealTermsCarteira.render", app)
        i18n = (RAIZ / "i18n.js").read_text(encoding="utf-8")
        self.assertEqual(i18n.count("nav_carteira:"), 2)


if __name__ == "__main__":
    unittest.main()
