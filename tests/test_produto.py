"""Coerência da capa, da lista de ações e da comparação com FIIs e Tesouro."""

import re
import shutil
import subprocess
import sys
import unittest
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ / "scripts"))
import destaques as D  # noqa: E402
import versionar  # noqa: E402


class Produto(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node"), "Node não instalado")
    def test_listas_e_comparacoes(self):
        subprocess.run(["node", "tests/produto_contas.js"], cwd=RAIZ, check=True, timeout=30)

    def test_multiplos_do_mesmo_exercicio(self):
        empresa = {"anos": [2023, 2024], "series": {"valor_mercado": [800, 1000], "lucro_controladora": [50, 100]}}
        ano = {"exercicio": 2024, "lucro": {"valor": 100000}, "lucro_ajustado": 200000,
               "nao_recorrentes": [{}], "ajustado_estimado": True}
        ajuste = D.destaque(empresa, ano)
        self.assertEqual((ajuste["pl"], ajuste["plAjustado"]), (10, 5))
        self.assertTrue(ajuste["estimado"])
        self.assertIsNone(D.destaque(empresa, dict(ano, pendentes=1))["plAjustado"])
        self.assertIsNone(D.destaque(empresa, dict(ano, lucro_ajustado=0))["plAjustado"])
        self.assertTrue(D.destaque(empresa, dict(ano, lucro={"valor": 0}))["revisao"])

    def test_navegacao_pessoal(self):
        html = (RAIZ / "index.html").read_text(encoding="utf-8")
        nav = html.split('<nav class="nav-principal"')[1].split('</nav>')[0]
        principal, mais = nav.split('id="menu-abrir"')
        self.assertEqual(re.findall(r'data-nav="([^"]+)"', principal),
                         ["carteira", "mercado", "analises", "favoritos"])
        self.assertEqual(re.findall(r'data-nav="([^"]+)"', mais),
                         ["curso", "qualidade", "revisar", "uso"])
        areas = {
            "carteira": ["", "desempenho", "movimentacoes"],
            "mercado": ["resumo", "acoes", "fiis", "tesouro", "agenda", "mercado"],
            "analises": ["comparar", "classes", "ranking", "graficos", "simular"],
        }
        for grupo, rotas in areas.items():
            bloco = html.split(f'data-area-nav="{grupo}"')[1].split("</nav>")[0]
            self.assertEqual(re.findall(r'href="#/([^"]*)"', bloco), rotas)
        # A seleção da área e o título da tela dependem de chaves únicas.
        chaves = re.findall(r'data-nav="([^"]+)"', html)
        self.assertEqual(len(chaves), len(set(chaves)))
        textos = (RAIZ / "i18n.js").read_text(encoding="utf-8")
        for chave in re.findall(r'data-i18n="([^"]+)"', html):
            self.assertEqual(textos.count(chave + ":"), 2, chave)

    def test_versoes_e_ordem_de_carga(self):
        html = (RAIZ / "index.html").read_text(encoding="utf-8")
        referencias = re.findall(r'(?:src|href)="([^"?#]+\.(?:js|css))(?:\?v=([^"]+))?"', html)
        nomes = [nome for nome, _ in referencias]
        for nome, versao in referencias:
            self.assertEqual(versao, versionar.hash_arquivo(RAIZ / nome), nome)
        for primeiro, depois in [("produto.js", "app.js"), ("app.js", "fiis.js"),
                                 ("faixa.js", "app.js"), ("palco.js", "app.js"), ("palco.js", "inicio.js"),
                                 ("graficos.js", "classes.js"), ("carteira.js", "classes.js")]:
            self.assertLess(nomes.index(primeiro), nomes.index(depois))

    def test_indice_corresponde_a_base(self):
        indice = D.ler("destaques.js")
        dados, dfp = D.ler("empresas.js"), D.ler("dfp/indice.js")
        self.assertEqual((indice["base"], indice["dfp"]), (dados["gerado_em"], dfp["gerado_em"]))
        self.assertTrue(indice["empresas"])
        for tk, d in indice["empresas"].items():
            self.assertEqual(d["ano"], dados["ano_final"], tk)
            if d["parcial"] or d["revisao"]:
                self.assertIsNone(d["plAjustado"], tk)
        qualidade = D.ler("qualidade.js")
        if qualidade["gerado_em"] == dados["gerado_em"]:
            self.assertEqual(set(indice["alertas"]), {a["t"] for a in qualidade["achados"] if a["sev"] == "alta"})
