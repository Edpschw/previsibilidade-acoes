"""Proteção de conta sem credenciais ou acesso à rede."""
import base64
import hashlib
import re
import shutil
import subprocess
import unittest
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]


class SegurancaConta(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node"), "Node não instalado")
    def test_cliente(self):
        subprocess.run(["node", str(RAIZ / "tests/seguranca_conta.js")], check=True, timeout=15)

    def test_politicas(self):
        sql = (RAIZ / "db/carteira.sql").read_text()
        self.assertIn("as restrictive for all to authenticated", sql)
        self.assertIn("auth.mfa_factors", sql)
        self.assertIn("auth.jwt()->>'aal' = 'aal2'", sql)
        self.assertIn("interval '30 minutes'", sql)
        self.assertIn("if not rt_privado.sessao_valida(true)", sql)
        self.assertIn("interval '5 minutes'", sql)
        self.assertIn("s.user_id = auth.uid()", sql)
        self.assertIn("revoke all on rt_privado.atividade from public, anon, authenticated", sql)

    def test_pagina(self):
        html = (RAIZ / "index.html").read_text()
        for codigo in re.findall(r"<script>(.*?)</script>",html,re.S):
            resumo = base64.b64encode(hashlib.sha256(codigo.encode()).digest()).decode()
            self.assertIn("'sha256-" + resumo + "'", html)
        self.assertLess(html.index('src="seguranca-conta.js'),html.index('src="carteira.js'))
        self.assertIn("persistSession:false",(RAIZ / "carteira.js").read_text())
