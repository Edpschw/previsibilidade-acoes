"""Bloqueio de cifras divergentes e ajustes incompletos, da lista à ficha histórica."""

import json
import shutil
import subprocess
import sys
import unittest
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "scripts"))
import destaques as D  # noqa: E402


class ConciliacaoDFP(unittest.TestCase):
    empresa = {"anos": [2024, 2025], "series": {"lucro_controladora": [1200, 2000], "valor_mercado": [24000, 10000]}}
    ano = {"exercicio": 2025, "lucro": {"valor": 2_000_000}, "lucro_ajustado": 2_500_000,
           "ajustado_estimado": True, "nao_recorrentes": []}

    def test_pl_comparavel_com_escala_e_exercicio_corretos(self):
        d = D.destaque(self.empresa, self.ano)
        self.assertEqual((d["pl"], d["plAjustado"]), (5, 4))
        self.assertTrue(d["estimado"])
        self.assertFalse(d["revisao"] or d["parcial"])
        self.assertFalse(D.destaque(self.empresa, dict(self.ano, lucro={"valor": 2_001_000}))["revisao"])

    def test_divergencia_e_sem_referencia(self):
        for ano in [dict(self.ano, lucro={"valor": 0}), dict(self.ano, lucro={"valor": 1_998_999}),
                    dict(self.ano, lucro=None), dict(self.ano, exercicio=2019)]:
            d = D.destaque(self.empresa, ano)
            self.assertTrue(d["revisao"])
            self.assertFalse(d["estimado"])
            for chave in ("lucro", "ajustado", "pl", "plAjustado"):
                self.assertIsNone(d[chave])

    def test_itens_pendentes_ou_fora_da_moeda(self):
        for chave in ("pendentes", "itens_usd"):
            d = D.destaque(self.empresa, dict(self.ano, **{chave: 1}))
            self.assertTrue(d["parcial"])
            self.assertFalse(d["revisao"] or d["estimado"])
            self.assertEqual(d["pl"], 5)
            self.assertIsNone(d["plAjustado"])
            self.assertIsNone(d["ajustado"])

    @unittest.skipUnless(shutil.which("node"), "Node não instalado")
    def test_grafico_placar_e_indice_sao_coerentes(self):
        r = subprocess.run(["node", str(RAIZ / "tests" / "conciliacao_dfp.js")],
                           capture_output=True, text=True, timeout=30)
        self.assertEqual(r.returncode, 0, r.stderr or r.stdout)
        observado = json.loads(r.stdout)
        esperado = {}
        indice = D.ler("dfp/indice.js")["arquivos"]
        for e in D.ler("empresas.js")["empresas"]:
            tk = next((t for t in [e["ticker"], *e["tickers"]] if t in indice), None)
            if tk:
                for a in D.ler(f"dfp/{tk}.js")["anos"]:
                    d = D.destaque(e, a)
                    esperado[f"{tk}-{a['exercicio']}"] = [d["lucro"], d["ajustado"], d["revisao"], d["parcial"]]
        self.assertTrue(esperado)
        self.assertEqual(observado, esperado)


if __name__ == "__main__":
    unittest.main()
