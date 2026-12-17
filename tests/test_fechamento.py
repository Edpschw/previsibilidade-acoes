"""Variação de preço por pregão, PTAX exata e vínculo da auditoria com a base."""

import json
import sys
import unittest
from pathlib import Path
from statistics import median

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ / "scripts"))
import destaques as D  # noqa: E402


SEXTA = "2026-12-11"
SEGUNDA = "2026-12-14"


def empresa(tk, preco=11, dia=SEGUNDA):
    return {"ticker": tk, "cotacao": {tk: {"data": dia, "preco": preco}}}


def historico(tk, inicio=SEXTA, dias=3, anterior=10, atual=11, eventos=()):
    return dict(t=tk, d0=inicio, dd=[dias], p0=anterior * 100, dp=[(atual - anterior) * 100],
                esc=100, ev=eventos, pv=[[SEXTA, 2, "dividendo"]])


class Fechamento(unittest.TestCase):
    def setUp(self):
        self.base = dict(gerado_em="2026-12-15 06:00", cotacoes_em=SEGUNDA, empresas=[empresa("TEST3")])
        self.series = {"TEST3": historico("TEST3"), "_indices": {"ptax": dict(d0=SEXTA, dd=[3], v=[5, 5.5])}}
        self.qualidade = dict(gerado_em=self.base["gerado_em"], cotacoes_em=SEGUNDA, empresas=[
            dict(t="TEST3", alta=0, media=0, baixa=1), dict(t="MEDI3", alta=0, media=1),
            dict(t="ALTA3", alta=1, media=0), dict(t="ABCD3", alta=0, media=0), dict(t="INCO3", alta=0)])

    def dia(self):
        return D.fechamento(self.base, self.qualidade, self.series.get)

    def test_eventos_somente_entre_pregoes_sem_reinvestir_dividendos(self):
        for fator, preco_anterior in [(2, 20), (0.5, 5), (1.1, 11)]:
            eventos = [(SEXTA, 3), (SEGUNDA, fator), ("2026-12-15", 4)]
            self.series["TEST3"] = historico("TEST3", anterior=preco_anterior, eventos=eventos)
            d = self.dia()
            self.assertEqual((d["anterior"], d["data"]), (SEXTA, SEGUNDA))
            self.assertEqual(d["variacoes"]["TEST3"], {"brl": 0.1, "usd": 0.0})

    def test_nao_confunde_retorno_acumulado_com_diario(self):
        self.base["empresas"] += [empresa("ACUM3"), empresa("DIFE3", 12), empresa("SEMH3"),
                                  empresa("VELH3", dia=SEXTA), empresa("SEM2D3"), empresa("CODI3")]
        self.series.update(ACUM3=historico("ACUM3", "2026-12-10", 4), DIFE3=historico("DIFE3"),
                           VELH3=historico("VELH3"), CODI3=historico("OUTR3"),
                           SEM2D3=historico("SEM2D3", "2026-12-10", 1))
        self.assertEqual(set(self.dia()["variacoes"]), {"TEST3"})
        # Mesmo se só a série atrasada confirmar o pregão de sexta, quinta não pode ser a base.
        self.base["empresas"] = [empresa("ACUM3"), empresa("SEM2D3", dia=SEXTA)]
        d = self.dia()
        self.assertEqual(d["anterior"], SEXTA)
        self.assertEqual(d["variacoes"], {})

    def test_ptax_incompleta_preserva_reais_sem_repetir_taxa_anterior(self):
        for taxa, par in [(dict(d0=SEXTA, dd=[], v=[5]), (5, None)),
                          (dict(d0="2026-12-10", dd=[4], v=[5, 5.5]), (None, 5.5)),
                          (None, (None, None))]:
            self.series["_indices"] = {"ptax": taxa}
            d = self.dia()
            self.assertEqual((d["ptaxAnterior"], d["ptax"]), par)
            self.assertEqual(d["variacoes"]["TEST3"], {"brl": 0.1, "usd": None})

    def test_falta_de_historico_ou_pregao(self):
        self.series.clear()
        self.assertIsNone(self.dia()["anterior"])
        self.assertEqual(self.dia()["variacoes"], {})
        self.base["cotacoes_em"] = None
        self.assertFalse(self.dia()["auditado"])
        self.assertIsNone(self.dia()["data"])

    def test_auditoria_exige_mesma_geracao_e_pregao(self):
        self.assertTrue(self.dia()["auditado"])
        self.assertEqual(self.dia()["conferidas"], ["ABCD3", "TEST3"])
        for chave in ("gerado_em", "cotacoes_em"):
            with self.subTest(chave=chave):
                anterior = self.qualidade[chave]
                self.qualidade[chave] = "2026-12-10"
                self.assertFalse(self.dia()["auditado"])
                self.assertEqual(self.dia()["conferidas"], [])
                self.qualidade[chave] = anterior
        self.qualidade = None
        self.assertFalse(self.dia()["auditado"])
        self.assertEqual(self.dia()["conferidas"], [])

    def test_indice_gerado_e_boletim_de_referencia(self):
        dados = D.ler("empresas.js")
        q = D.ler("qualidade.js")
        dia = D.fechamento(dados, q)
        self.assertEqual(dia, D.ler("destaques.js")["fechamento"])
        self.assertTrue(set(dia["variacoes"]) <= {e["ticker"] for e in dados["empresas"]})
        # A base muda a cada pregão. A edição congelada só serve de comparação nesta data.
        if dia["data"] != "2026-12-16":
            return
        edicao = json.loads((RAIZ / "resumo/2026-12-16/resumo.json").read_text(encoding="utf-8"))
        self.assertEqual(dia["anterior"], "2026-12-15")
        self.assertEqual((dia["ptaxAnterior"], dia["ptax"]), (edicao["cambio"]["de"], edicao["cambio"]["para"]))
        variacoes = dia["variacoes"]
        u = edicao["universo"]
        self.assertEqual(len(variacoes), u["n"])
        self.assertEqual(sum(v["brl"] > 0 for v in variacoes.values()), u["sobe"])
        self.assertEqual(sum(v["brl"] < 0 for v in variacoes.values()), u["desce"])
        for moeda in ("brl", "usd"):
            self.assertEqual(round(median(v[moeda] for v in variacoes.values()), 6), u["mediana_" + moeda])
            for item in edicao["movimentos"]["topo"] + edicao["movimentos"]["fim"]:
                self.assertEqual(variacoes[item["t"]][moeda], item[moeda])


if __name__ == "__main__":
    unittest.main()
