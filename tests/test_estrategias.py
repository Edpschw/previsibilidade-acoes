"""Estratégias e cobertura dos FIIs."""
import shutil
import subprocess
import unittest
from pathlib import Path


class Estrategias(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node"), "Node não instalado")
    def test_movimentos(self):
        subprocess.run(["node", str(Path(__file__).with_name("estrategias.js"))], check=True, timeout=30)
