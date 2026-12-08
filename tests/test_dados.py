"""Invariantes sobre a base gerada (data/empresas.js).

Cada teste fixa um caso real que já esteve errado. Rodam depois de scripts/processar.py;
sem a base gerada, são pulados.

    python3 -m unittest discover -s tests
"""

import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
ARQ = Path(__file__).resolve().parent.parent / "data" / "empresas.js"
import universo  # noqa: E402


def no_universo(ticker):
    """Com SOMENTE_IBOVESPA, os casos reais de empresas fora do índice ficam sem base para conferir."""
    return not universo.SOMENTE_IBOVESPA or ticker[:4] in universo.raizes_ibovespa()


def carregar():
    texto = ARQ.read_text(encoding="utf-8")
    return json.loads(texto.split("=", 1)[1].rstrip().rstrip(";"))


@unittest.skipUnless(ARQ.exists(), "rode scripts/processar.py antes")
class Base(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.d = carregar()
        cls.por_ticker = {t: e for e in cls.d["empresas"] for t in e["tickers"]}

    def e(self, ticker):
        if not no_universo(ticker):
            self.skipTest(f"{ticker} fora do Ibovespa (scripts/universo.py)")
        self.assertIn(ticker, self.por_ticker, f"{ticker} saiu da base")
        return self.por_ticker[ticker]

    def no_ano(self, e, chave, ano):
        return e["series"][chave][e["anos"].index(ano)]

    # ---- cobertura
    def test_tamanho_da_base(self):
        if universo.SOMENTE_IBOVESPA:
            # carteira do Ibovespa: 74 companhias em dez/2026; todas têm de estar na base, e só elas
            cd = {e["cd_cvm"].lstrip("0") for e in self.d["empresas"]}
            self.assertEqual(cd, universo.cd_cvms_ibovespa())
            return
        # corte de liquidez de R$ 1 mi/dia: 188 empresas em nov/2026
        self.assertGreaterEqual(len(self.d["empresas"]), 150)

    def test_corte_de_liquidez(self):
        import processar as P
        for e in self.d["empresas"]:
            self.assertGreaterEqual(e["liquidez"], P.LIQUIDEZ_SAIDA, e["ticker"])
        for t in ("MRSA3B", "REDE3", "CASN3"):  # grandes, mas quase sem negócio: fora do escopo
            self.assertNotIn(t, self.por_ticker)

    def test_casos_que_ja_faltaram(self):
        for t in ("SAPR11", "B3SA3", "BPAC11", "CSNA3", "MBRF3", "CEAB3", "TUPY3", "TIMS3", "PETR4", "VALE3", "ITUB4"):
            if no_universo(t):
                self.e(t)

    def test_ticker_em_uma_empresa_so(self):
        vistos = {}
        for e in self.d["empresas"]:
            for t in e["tickers"]:
                self.assertNotIn(t, vistos, f"{t} em {vistos.get(t)} e {e['nome']}")
                vistos[t] = e["nome"]

    def test_base_bate_com_a_linha_da_cvm(self):
        """as séries de uma linha só são a própria linha da DFP (data/brutos, aba Revisar); capex, dividendos e
        EBITDA somam linhas e ficam de fora: o arquivo da CVM repete linhas de algumas empresas"""
        pasta = ARQ.parent / "brutos"
        if not pasta.exists():
            self.skipTest("sem data/brutos")
        series = {"receita": "dre", "lucro_bruto": "dre", "ebit": "dre", "lucro_liquido": "dre", "ativo_total": "bpa",
                  "pl": "bpp", "fco": "dfc", "fci": "dfc", "fcf": "dfc", "var_caixa": "dfc"}
        conferidos = 0
        for e in self.d["empresas"]:
            arq = pasta / f"{e['ticker']}.js"
            self.assertTrue(arq.exists(), f"sem data/brutos/{e['ticker']}.js")
            t = arq.read_text(encoding="utf-8")
            b = json.loads(t[t.index("={") + 1:].rstrip().rstrip(";"))
            for serie, demo in series.items():
                contas = (b["dem"].get(demo) or {}).get("contas", [])
                for k, ano in enumerate(e["anos"]):
                    v, j = e["series"][serie][k], b["anos"].index(ano)
                    opcoes = [x["v"][j] for x in contas if x.get("u") and x["u"][j] == serie and x["v"][j] is not None]
                    if v is None or not opcoes:
                        continue
                    conferidos += 1
                    self.assertTrue(any(abs(o - v) <= 1 for o in opcoes), f"{e['ticker']} {serie} {ano}: base {v}, CVM {opcoes}")
        self.assertGreater(conferidos, 10_000)

    def test_ticker_no_formato_da_b3(self):
        # raiz de 4 caracteres começando por letra e a classe; o FCA já pôs "000000" no BTG e "25585" na CSN Mineração
        for e in self.d["empresas"]:
            for t in e["tickers"]:
                self.assertRegex(t, r"^[A-Z][A-Z0-9]{3}[1-9]\d?$", e["nome"])

    # ---- valores que já estiveram errados
    def test_b3_tem_valor_de_mercado(self):
        self.assertGreater(self.e("B3SA3")["valor_mercado"], 30_000_000)  # R$ mil

    def test_b3_dividendos_no_fluxo_de_caixa(self):
        self.assertGreater(self.e("B3SA3")["series"]["dividendos_pagos"][-1], 0)

    def test_csn_mineracao_escala(self):
        e = self.e("CMIN3")
        self.assertLess(self.no_ano(e, "acoes", 2025), 6e9)
        self.assertGreater(self.no_ano(e, "lucro_controladora", 2024), 0)

    def test_vivo_escala(self):
        e = self.e("VIVT3")
        self.assertGreater(self.no_ano(e, "acoes", 2021), 1e9)

    def test_magalu_intacta(self):
        e = self.e("MGLU3")
        self.assertGreater(self.no_ano(e, "acoes", 2023), 6e9)
        self.assertLess(self.no_ano(e, "acoes", 2024), 1e9)

    # RSUL4 (escala de ações intacta) saiu no corte de liquidez; a regra segue em test_regras.EscalaDasAcoes

    def test_tim_ativo(self):
        self.assertGreater(self.e("TIMS3")["series"]["ativo_total"][-1], 0)

    def test_sanepar_individual(self):
        e = self.e("SAPR11")
        self.assertTrue(e["individual"])
        self.assertGreater(e["series"]["receita"][-1], 0)

    def test_petrobras_valor_de_mercado(self):
        e = self.e("PETR4")
        p = e["cotacao"]["PETR4"]["preco"]
        self.assertAlmostEqual(e["valor_mercado"] * 1000 / (p * 12_888_732_761), 1, delta=0.1)

    def test_sem_brasil_como_exterior(self):
        self.assertFalse(any("Brasil" in e["exterior"] for e in self.d["empresas"]))

    def test_doze_meses_petrobras(self):
        t = self.e("PETR4")["ttm"]
        self.assertIsNotNone(t)
        self.assertAlmostEqual(t["lucro_controladora"] / 140_421_000, 1, delta=0.05)

    def test_maioria_tem_doze_meses(self):
        com = sum(1 for e in self.d["empresas"] if e.get("ttm"))
        self.assertGreater(com / len(self.d["empresas"]), 0.85)

    def test_sanepar_caixa_operacional_explicado_pelo_giro(self):
        s = self.e("SAPR11")["series"]
        i = self.e("SAPR11")["anos"].index(2025)
        self.assertGreater(s["fco_giro"][i], 3_000_000)  # R$ 3,3 bi de capital de giro em 2025

    def test_fluxo_de_caixa_fecha_no_ultimo_ano(self):
        quebras = []
        for e in self.d["empresas"]:
            s = e["series"]
            fco, fci, fcf, vc = s["fco"][-1], s["fci"][-1], s["fcf"][-1], s["var_caixa"][-1]
            if None in (fco, fci, fcf, vc):
                continue
            soma = fco + fci + fcf + (s["fx_caixa"][-1] or 0)
            if abs(soma - vc) > max(0.02 * max(abs(fco), abs(fci), abs(fcf), 1), 1000):
                quebras.append(e["ticker"])
        self.assertLessEqual(len(quebras), 3, quebras)

    # ---- sanidade geral
    def test_ativo_positivo_no_ultimo_ano(self):
        ruins = [e["ticker"] for e in self.d["empresas"]
                 if e["series"]["ativo_total"][-1] is not None and e["series"]["ativo_total"][-1] <= 0]
        self.assertEqual(ruins, [])

    def test_acoes_da_cvm(self):
        E = self.d["empresas"]
        com = [e for e in E if e.get("acoes_cvm")]
        self.assertGreater(len(com) / len(E), 0.95)
        pet = self.e("PETR4")["acoes_cvm"]
        self.assertGreater(pet["on"] + pet["pn"], 12e9)
        # a contagem da CVM bate com a da B3 na grande maioria (diferença = evento societário recente)
        par = [e for e in com if e.get("acoes_b3")]
        perto = [e for e in par if 0.95 < (e["acoes_cvm"]["on"] + e["acoes_cvm"]["pn"] - e["acoes_cvm"]["tesouraria_on"]
                                           - e["acoes_cvm"]["tesouraria_pn"]) / (e["acoes_b3"]["on"] + e["acoes_b3"]["pn"]) < 1.05]
        self.assertGreater(len(perto) / len(par), 0.9)

    def test_ptax_e_datas(self):
        self.assertTrue(self.d["ptax_atual"]["valor"] > 1)
        self.assertTrue(self.d["cotacoes_em"])


if __name__ == "__main__":
    unittest.main()
