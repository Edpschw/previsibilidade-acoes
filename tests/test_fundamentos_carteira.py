"""Os acumulados do ITR devem explicar a passagem da DFP aos últimos 12 meses."""
from pathlib import Path
import shutil
import subprocess
import unittest
from scripts import processar as P


class FundamentosCarteira(unittest.TestCase):
    def test_acumulados_comparaveis(self):
        e = {"anos": [2025], "series": {"receita": [80], "lucro_liquido": [-4]},
             "ttm": {"ate": "2026-09-30", "receita": 100, "lucro_liquido": 6}}
        itr = {"2025-09-30": {"receita": 60, "lucro_liquido": -2},
               "2026-09-30": {"receita": 80, "lucro_liquido": 8}}
        r = P.comparativo_itr(e, itr)
        self.assertEqual(r["receita"], [60, 80])
        self.assertEqual(r["lucro_liquido"], [-2, 8])
        itr["2026-09-30"]["receita"] = 300
        self.assertNotIn("receita", P.comparativo_itr(e, itr))
        del itr["2025-09-30"]
        self.assertIsNone(P.comparativo_itr(e, itr))
        self.assertIsNone(P.comparativo_itr({**e, "ttm": None}, itr))

    @unittest.skipUnless(shutil.which("node"), "Node não instalado")
    def test_visao(self):
        subprocess.run(["node", str(Path(__file__).with_name("fundamentos_carteira.js"))],
                       check=True, timeout=30)
