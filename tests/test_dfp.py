"""Contas das seções de dados conferidos da base-dfp (dfp.js): roda tests/dfp_contas.js no Node
(ticker do piloto, conversão para US$ pela PTAX, soma dos itens sem os em US$, séries do gráfico e placar
da política de dividendos), e confere os arquivos data/dfp/ gerados por base-dfp/exportar.py.

    python3 -m unittest tests.test_dfp     # a parte do Node é pulada se ele não estiver instalado
"""

import json
import shutil
import subprocess
import unittest
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
ARQUIVO = Path(__file__).resolve().parent / "dfp_contas.js"
PASTA = RAIZ / "data" / "dfp"


@unittest.skipUnless(shutil.which("node"), "Node não instalado")
class ContasDFP(unittest.TestCase):
    def test_contas(self):
        r = subprocess.run(["node", str(ARQUIVO)], capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr or r.stdout)
        self.assertIn("ok", r.stdout)


class ArquivosDFP(unittest.TestCase):
    """Invariantes dos arquivos exportados: só conferidos, toda cifra com link da CVM, ajustado fecha com os itens."""

    def arquivos(self):
        return sorted(PASTA.glob("*.js")) if PASTA.exists() else []

    def ler(self, caminho):
        texto = caminho.read_text(encoding="utf-8")
        return json.loads(texto.split(f'["{caminho.stem}"]=', 1)[1].rstrip(";\n"))

    def test_piloto_completo(self):
        if not self.arquivos():
            self.skipTest("data/dfp/ ainda não gerado (base-dfp/exportar.py)")
        js = (RAIZ / "dfp.js").read_text(encoding="utf-8")
        for c in self.arquivos():
            self.assertIn(f'"{c.stem}"', js, f"{c.stem} sem entrada em PILOTO (dfp.js)")

    def test_invariantes(self):
        for c in self.arquivos():
            d = self.ler(c)
            for a in d["anos"]:
                if a["lucro"]:
                    self.assertTrue(a["lucro"]["fonte"]["link"].startswith("https://www.rad.cvm.gov.br/"), c.stem)
                soma = 0.0
                for x in a["nao_recorrentes"]:
                    self.assertIn(x["conferido"], ("humano", "automatico"), c.stem)
                    self.assertTrue(x["fonte"]["link"].startswith("https://www.rad.cvm.gov.br/"), (c.stem, x["descricao"]))
                    self.assertTrue(x["fonte"]["trecho"], (c.stem, x["descricao"]))
                    # origem declarada: DFP auditada, ou release/RA com o selo de não auditado
                    self.assertIn(x["fonte"]["origem"], ("dfp", "release", "relatorio_administracao"), (c.stem, x["descricao"]))
                    self.assertEqual(x["fonte"]["auditado"], x["fonte"]["origem"] == "dfp")
                    if x["moeda"] == "BRL":
                        soma += x["valor_liquido"]
                    else:
                        self.assertIsNone(x["valor_liquido"])
                # câmbio não é não recorrente: fica fora da lista e do ajuste, só como informação
                self.assertFalse([x for x in a["nao_recorrentes"] if x["categoria"] == "cambio"], (c.stem, a["exercicio"]))
                for x in a.get("cambio") or []:
                    self.assertEqual(x["categoria"], "cambio")
                    self.assertTrue(x["fonte"]["link"].startswith("https://www.rad.cvm.gov.br/"), (c.stem, x["descricao"]))
                if a.get("cambio"):
                    self.assertAlmostEqual(a["cambio_total"], sum(x["valor"] for x in a["cambio"] if x["moeda"] == "BRL"), delta=1)
                if a["lucro_ajustado"] is not None:
                    self.assertAlmostEqual(a["lucro_ajustado"], a["lucro"]["valor"] - soma - (a.get("correcao_ir_cambio") or 0), delta=1, msg=(c.stem, a["exercicio"]))
                for p in a["proventos"]:
                    self.assertIn(p["conferido"], ("humano", "automatico"), c.stem)


if __name__ == "__main__":
    unittest.main()
