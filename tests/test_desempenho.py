"""Regressões de desempenho, caixa das operações e referências da carteira."""
import shutil
import subprocess
import unittest
from pathlib import Path


class Desempenho(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node"), "Node não instalado")
    def test_agenda_da_carteira(self):
        subprocess.run(["node", str(Path(__file__).with_name("agenda_carteira.js"))],
                       check=True, timeout=30)

    @unittest.skipUnless(shutil.which("node"), "Node não instalado")
    def test_periodos_e_cobertura(self):
        subprocess.run(["node", str(Path(__file__).with_name("desempenho_contas.js"))],
                       check=True, timeout=30)

    @unittest.skipUnless(shutil.which("node") and
                         (Path(__file__).parents[1]/"data/historico/_indices.js").exists(),
                         "Requer Node e as séries geradas")
    def test_base_gerada(self):
        subprocess.run(["node", str(Path(__file__).with_name("desempenho_base.js"))],
                       check=True, timeout=60)

    @unittest.skipUnless(shutil.which("node"), "Node não instalado")
    def test_previa_e_reversao(self):
        subprocess.run(["node", str(Path(__file__).with_name("importacao_contas.js"))],
                       check=True, timeout=30)
