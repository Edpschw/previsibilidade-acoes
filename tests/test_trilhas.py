"""O Aprenda preserva os endereços públicos e os exemplos de cada classe."""
import shutil
import subprocess
import unittest
from pathlib import Path


RAIZ = Path(__file__).resolve().parents[1]


class Trilhas(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node"), "Node não instalado")
    def test_exemplos(self):
        subprocess.run(["node", "tests/trilhas.js"], cwd=RAIZ, check=True, timeout=30)

    def test_ordem_das_aulas(self):
        html = (RAIZ / "index.html").read_text(encoding="utf-8")
        for arquivo in ["aulas-planejamento.js", "aulas-renda.js", "aulas-mercados.js"]:
            self.assertLess(html.index(arquivo), html.index("trilhas.js"))
        self.assertLess(html.index("trilhas.js"), html.index("inicio.js"))
        self.assertIn("trilhas.css?v=", html)
