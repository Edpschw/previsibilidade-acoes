"""Integração Google com dados simulados, sem credenciais ou chamadas externas."""
from pathlib import Path
import shutil
import subprocess
import unittest


RAIZ = Path(__file__).resolve().parents[1]


class GoogleConta(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node"), "Node não instalado")
    def test_fluxo_google(self):
        subprocess.run(["node", "tests/google_conta.js"], cwd=RAIZ, check=True, timeout=15)

    def test_login_preserva_protecoes(self):
        pagina = (RAIZ / "index.html").read_text(encoding="utf-8")
        js = (RAIZ / "carteira.js").read_text(encoding="utf-8")
        self.assertLess(pagina.index('src="login-google.js'), pagina.index('src="carteira.js'))
        self.assertIn("persistSession:false", js)
        self.assertIn("detectSessionInUrl:false", js)
        # Remover esta trava somente na liberação após revisar os cadastros.
        self.assertRegex(js, r"google:\s*false,")
        self.assertIn("await validarEntrada(sessao, vigente, false)", js)
        self.assertIn("await validarEntrada(r.data.session", js)
        self.assertLess(js.index("await seguro.autenticar("), js.index("conta.usuario = sessao.user"))
        self.assertTrue((RAIZ / "vendor/google/entrar.png").is_file())
