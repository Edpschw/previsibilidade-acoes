"""Caixa em reais e rentabilidade pessoal com fluxos datados."""
import shutil
import subprocess
import unittest
from pathlib import Path


class Caixa(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node"), "Node não instalado")
    def test_movimentos(self):
        subprocess.run(["node", str(Path(__file__).with_name("caixa.js"))], check=True, timeout=30)
