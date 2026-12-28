"""Importação de negociações da B3."""
import shutil
import subprocess
import unittest
from pathlib import Path


class ExcelB3(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node"), "Node não instalado")
    def test_carteira_consolidada(self):
        subprocess.run(["node", str(Path(__file__).with_name("carteira_consolidada.js"))], check=True, timeout=30)

    @unittest.skipUnless(shutil.which("node"), "Node não instalado")
    def test_consolidado_anual(self):
        subprocess.run(["node", str(Path(__file__).with_name("consolidado_b3.js"))], check=True, timeout=30)

    @unittest.skipUnless(shutil.which("node"), "Node não instalado")
    def test_movimentos(self):
        subprocess.run(["node", str(Path(__file__).with_name("excel_b3.js"))], check=True, timeout=30)

    @unittest.skipUnless(shutil.which("node"), "Node não instalado")
    def test_catalogo(self):
        subprocess.run(["node", str(Path(__file__).with_name("catalogo_carteira.js"))], check=True, timeout=30)

    @unittest.skipUnless(shutil.which("node"), "Node não instalado")
    def test_exterior(self):
        subprocess.run(["node", str(Path(__file__).with_name("mundo_carteira.js"))], check=True, timeout=30)
