"""Universo do site só com a carteira do Ibovespa (scripts/universo.py, pedido do usuário em 2026-12-08).

    python3 -m unittest tests.test_universo -v
"""

import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import auditar  # noqa: E402
import processar  # noqa: E402
import resumo  # noqa: E402
import universo  # noqa: E402


class Carteira(unittest.TestCase):
    def test_carteira_de_dezembro(self):
        cd = universo.cd_cvms_ibovespa()
        self.assertEqual(len(cd), 74)
        self.assertIn("9512", cd)                 # Petrobras, sem os zeros à esquerda
        self.assertTrue(all(not c.startswith("0") for c in cd))
        self.assertIn("PETR", universo.raizes_ibovespa())

    def test_no_universo(self):
        with mock.patch.object(universo, "SOMENTE_IBOVESPA", True):
            self.assertTrue(universo.no_universo("009512"))
            self.assertFalse(universo.no_universo("99999"))
        with mock.patch.object(universo, "SOMENTE_IBOVESPA", False):
            self.assertTrue(universo.no_universo("99999"))


class Filtro(unittest.TestCase):
    CAD = {"33.000.167/0001-01": {"cd_cvm": "9512", "tickers": ["PETR3", "PETR4"]},
           "00.000.000/0001-00": {"cd_cvm": "99999", "tickers": ["XPTO3"]}}

    def test_so_ibovespa(self):
        with mock.patch.object(universo, "SOMENTE_IBOVESPA", True):
            self.assertEqual(list(processar.aplicar_universo(self.CAD)), ["33.000.167/0001-01"])

    def test_flag_desligada_mantem_tudo(self):
        with mock.patch.object(universo, "SOMENTE_IBOVESPA", False):
            self.assertEqual(processar.aplicar_universo(self.CAD), self.CAD)


class Trava(unittest.TestCase):
    """A troca de universo encolhe a base de 189 para 74 de propósito; a trava não pode barrar isso."""
    ANT = {"emissores_negociados": 302, "cobertura": 1.0, "empresas": 189, "graves": [], "cotacoes_em": "2026-12-04"}

    def test_troca_de_universo_nao_e_encolhimento(self):
        novo = dict(self.ANT, empresas=74, universo="ibovespa")
        self.assertEqual(auditar.trava(novo, self.ANT), [])

    def test_mesmo_universo_continua_vigiado(self):
        ant = dict(self.ANT, empresas=74, universo="ibovespa")
        self.assertTrue(auditar.trava(dict(ant, empresas=60), ant))


class Resumo(unittest.TestCase):
    def retrato(self, cnpjs, escopo=None):
        emp = {c: {"t": c, "nome": c, "ano": 2025, "rec_ano": 1, "ll_ano": 1, "ttm": None, "rec": None, "ll": None,
                   "indice": 50} for c in cnpjs}
        r = {"data": "2026-12-07", "empresas": emp}
        if escopo:
            r["escopo"] = escopo
        return r

    def test_troca_de_universo_vira_aviso_e_nao_lista(self):
        m = resumo.comparar(self.retrato(["A", "B", "C"]), self.retrato(["A"], "ibovespa"))
        self.assertEqual(m["sairam"], [])
        self.assertEqual((m["sairam_escopo"], m["empresas"]), (2, 1))

    def test_depois_da_troca_saidas_voltam_a_ser_listadas(self):
        m = resumo.comparar(self.retrato(["A", "B"], "ibovespa"), self.retrato(["A"], "ibovespa"))
        self.assertEqual([x["t"] for x in m["sairam"]], ["B"])
        self.assertNotIn("sairam_escopo", m)


if __name__ == "__main__":
    unittest.main()
