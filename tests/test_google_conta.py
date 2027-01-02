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
        self.assertRegex(js, r"google:\s*true,")
        self.assertIn("await validarEntrada(sessao, vigente)", js)
        for removido in ("signInWithPassword", ".signUp(", "resetPasswordForEmail",
                         "cart-senha", "cart-email", "modo-login", "use e-mail e senha"):
            self.assertNotIn(removido, js)
        self.assertIn('data-acao="google"', js)
        self.assertIn('href="privacidade.html', js)
        self.assertIn('href="privacidade.html"', pagina)
        self.assertTrue((RAIZ / "privacidade.html").is_file())
        self.assertLess(js.index("await seguro.autenticar("), js.index("conta.usuario = sessao.user"))
        self.assertTrue((RAIZ / "vendor/google/entrar.png").is_file())
