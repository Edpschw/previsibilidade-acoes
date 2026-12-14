"""Regras de imposto (impostos.js): roda tests/impostos_contas.js no Node (alíquota do JCP por data-com, textos) e
confere que o index.html carrega impostos.js antes das abas que fazem as contas (Simular e Carteira).

    python3 -m unittest tests.test_impostos      # a parte do Node é pulada se ele não estiver instalado
"""

import shutil
import subprocess
import unittest
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
ARQUIVO = RAIZ / "tests" / "impostos_contas.js"


class RegrasDeImposto(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node"), "Node não instalado")
    def test_contas(self):
        r = subprocess.run(["node", str(ARQUIVO)], capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr or r.stdout)
        self.assertIn("ok", r.stdout)

    def test_carrega_antes_das_contas(self):
        html = (RAIZ / "index.html").read_text(encoding="utf-8")
        self.assertIn('src="impostos.js', html)
        for aba in ("simular.js", "carteira.js"):
            self.assertLess(html.index('src="impostos.js'), html.index(f'src="{aba}'), aba)

    def test_sem_aliquota_fixa_nas_contas(self):
        """A alíquota do JCP só existe em impostos.js: as abas perguntam a ele pela data."""
        for aba in ("simular.js", "carteira.js"):
            js = (RAIZ / aba).read_text(encoding="utf-8")
            self.assertNotIn("IR_JCP", js, aba)
            self.assertIn("RealTermsImpostos.jcp(", js, aba)


if __name__ == "__main__":
    unittest.main()
