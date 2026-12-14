"""Contas de metricas.js (página da empresa): roda tests/metricas_contas.js no Node. Confere o ROIC (igual ao do
ranking em todas as empresas da base), a mediana das outras empresas do setor com a troca para a de todo o site
quando o grupo é pequeno, e a faixa histórica dos múltiplos (mínimo, máximo, mediana, hoje e escala com os pontos
fora dela na borda).

    python3 -m unittest tests.test_metricas     # pulado se o Node não estiver instalado
"""

import shutil
import subprocess
import unittest
from pathlib import Path

ARQUIVO = Path(__file__).resolve().parent / "metricas_contas.js"


@unittest.skipUnless(shutil.which("node"), "Node não instalado")
class ContasDasMetricas(unittest.TestCase):
    def test_contas(self):
        r = subprocess.run(["node", str(ARQUIVO)], capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr or r.stdout)
        self.assertIn("ok", r.stdout)


if __name__ == "__main__":
    unittest.main()
