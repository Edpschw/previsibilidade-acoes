"""Executa as contas do diário no Node, sem navegador ou rede."""

import shutil
import subprocess
import unittest
from pathlib import Path


@unittest.skipUnless(shutil.which("node"), "Node não instalado")
class Diario(unittest.TestCase):
    def test_sinais_e_desvios(self):
        arquivo = Path(__file__).resolve().with_name("diario_contas.js")
        resultado = subprocess.run(["node", str(arquivo)], capture_output=True, text=True, timeout=30)
        self.assertEqual(resultado.returncode, 0, resultado.stderr or resultado.stdout)
        self.assertIn("Diário de sinais: ok", resultado.stdout)


if __name__ == "__main__":
    unittest.main()
