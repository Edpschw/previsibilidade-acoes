"""Grupos de setores (setores.js): roda tests/setores_grupos.js no Node. Confere a estrutura dos grupos (ids,
nomes nas duas línguas, nenhum segmento em dois grupos) e que toda empresa da base gerada cai num grupo.

    python3 -m unittest tests.test_setores      # pulado se o Node não estiver instalado
"""

import shutil
import subprocess
import unittest
from pathlib import Path

ARQUIVO = Path(__file__).resolve().parent / "setores_grupos.js"


@unittest.skipUnless(shutil.which("node"), "Node não instalado")
class GruposDeSetores(unittest.TestCase):
    def test_grupos(self):
        r = subprocess.run(["node", str(ARQUIVO)], capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr or r.stdout)
        self.assertIn("setores: ok", r.stdout)


if __name__ == "__main__":
    unittest.main()
