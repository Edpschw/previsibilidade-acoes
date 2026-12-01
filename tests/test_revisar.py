"""Conta da aba Revisar (revisar.js): roda tests/revisar_contas.js no Node. A base precisa bater com as linhas da
CVM de onde vem (capex somado em dobro é acusado; série de uma linha só aceita qualquer das linhas que a
alimentam) e a importação da revisão fica com a anotação mais recente de cada empresa.

    python3 -m unittest tests.test_revisar      # pulado se o Node não estiver instalado
"""

import shutil
import subprocess
import unittest
from pathlib import Path

ARQUIVO = Path(__file__).resolve().parent / "revisar_contas.js"


@unittest.skipUnless(shutil.which("node"), "Node não instalado")
class ContaDaRevisao(unittest.TestCase):
    def test_contas(self):
        r = subprocess.run(["node", str(ARQUIVO)], capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr or r.stdout)
        self.assertIn("ok", r.stdout)


if __name__ == "__main__":
    unittest.main()
