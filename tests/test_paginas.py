"""Geração bilíngue das fichas e dos índices, independente da data do pregão."""

import json
import re
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urljoin

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import gerar_paginas as G  # noqa: E402


class Pagina(HTMLParser):
    def __init__(self, texto):
        super().__init__()
        self.campos = {}
        self.links = []
        self.feed(texto)
        self.close()

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "html":
            self.campos["idioma"] = a["lang"]
        elif tag == "link":
            self.campos[a.get("hreflang") or a["rel"]] = a["href"]
        elif tag == "script" and "defer" in a and "palco.js" in a.get("src", ""):
            self.campos["palco"] = a["src"]
        elif tag == "a":
            self.links.append(a["href"])


class Paginas(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dados = G.carregar()
        cls.petr = next(e for e in cls.dados["empresas"] if e["ticker"] == "PETR4")

    def test_fichas_indices_e_sitemap(self):
        """Gera tudo em uma cópia temporária com o site publicado numa subpasta."""
        site = "https://exemplo.test/projeto"
        with tempfile.TemporaryDirectory() as temp, patch.object(G, "RAIZ", Path(temp)), \
                patch.object(G, "SITE_URL", site), patch.object(G, "carregar", return_value=self.dados):
            (G.RAIZ / "index.html").write_text(
                '<link href="style.css?v=abc123"><script src="palco.js?v=def456"></script>', encoding="utf-8")
            for pasta in ("resumo", "resumo/2026-05-04", "pt/acao/ANTIGA", "acao/manual"):
                (G.RAIZ / pasta).mkdir(parents=True)
                texto = G.MARCA if "ANTIGA" in pasta else "manual"
                (G.RAIZ / pasta / "index.html").write_text(texto, encoding="utf-8")
            G.main()
            self.assertFalse((G.RAIZ / "pt/acao/ANTIGA").exists())
            self.assertTrue((G.RAIZ / "acao/manual/index.html").exists())
            self.assertIn(f"Sitemap: {site}/sitemap.xml", (G.RAIZ / "robots.txt").read_text(encoding="utf-8"))
            urls = [x.text for x in ET.parse(G.RAIZ / "sitemap.xml").findall(".//{*}loc")]
            esperadas = [site + "/", site + "/resumo/", site + "/resumo/2026-05-04/"]
            fichas = [e["ticker"] + "/" for e in self.dados["empresas"] if e["cotacao"]]
            for idioma, pasta, lingua in (("pt", "pt/acao/", "pt-BR"), ("en", "acao/", "en")):
                for ficha in [""] + fichas:
                    url = site + "/" + pasta + ficha
                    esperadas.append(url)
                    texto = (G.RAIZ / pasta / ficha / "index.html").read_text(encoding="utf-8")
                    pagina = Pagina(texto)
                    self.assertEqual(pagina.campos["idioma"], lingua)
                    self.assertEqual(pagina.campos["canonical"], url)
                    self.assertEqual(pagina.campos["pt-BR"], f"{site}/pt/acao/{ficha}")
                    self.assertEqual(pagina.campos["en"], f"{site}/acao/{ficha}")
                    self.assertEqual(pagina.campos["x-default"], pagina.campos["en"])
                    self.assertEqual(urljoin(url, pagina.campos["stylesheet"]), site + "/style.css?v=abc123")
                    self.assertEqual(urljoin(url, pagina.campos["palco"]), site + "/palco.js?v=def456")
                    destinos = [urljoin(url, a) for a in pagina.links]
                    self.assertIn(pagina.campos["pt-BR" if idioma == "en" else "en"], destinos)
                    self.assertIn(f"{site}/#/{ficha.rstrip('/') or 'acoes'}?lang={idioma}", destinos)
                    if ficha:
                        json_ld = re.search(r'<script type="application/ld\+json">(.*?)</script>', texto)[1]
                        self.assertEqual(json.loads(json_ld)["tickerSymbol"], ficha.rstrip("/"))
                        self.assertIn(f"{site}/{pasta}", destinos)
                        self.assertIn(f"{site}/#/revisar/{ficha.rstrip('/')}?lang={idioma}", destinos)
                    else:
                        self.assertIn("Ibovespa", texto)
                        for ticker in fichas:
                            self.assertIn(url + ticker, destinos)
            self.assertCountEqual(urls, esperadas)

    def test_dy_usa_somente_o_papel(self):
        e = dict(self.petr, dy12m={"PETR4": 0.12345, "PETR3": 0.076}, proventos_12m=99)
        self.assertIn("12,35%", G.pagina_empresa(e, self.dados, "pt"))
        self.assertIn("12.35%", G.pagina_empresa(e, self.dados, "en"))
        self.assertIsNone(G.indicadores(dict(e, dy12m={"PETR3": 0.076}))["dy"])
        self.assertEqual(G.indicadores(dict(e, dy12m={"PETR4": 0}))["dy"], 0)

    def test_ajuste_ano_origem_e_escala(self):
        a = {"exercicio": 2023, "lucro": {"valor": 1_250_000, "fonte": {"doc": "DRE", "link": "https://exemplo.test/?a=1&b=2"}},
             "lucro_ajustado": 875_000, "ajustado_estimado": True}
        e = dict(self.petr, ajuste=a, anos=[2023], series={"lucro_controladora": [1250]})
        pt = G.lucro_ajustado(e, "pt", "../../../")
        self.assertIn("R$ 1,25 mi", pt)
        self.assertIn("R$ 875 mil", pt)
        self.assertIn("estimado", pt)
        self.assertIn("../../../#/PETR4?lang=pt&dfp=2023", Pagina(pt).links)
        self.assertIn(a["lucro"]["fonte"]["link"], Pagina(pt).links)
        self.assertIn("Estimated", G.lucro_ajustado(e, "en", "../../"))
        self.assertEqual(G.lucro_ajustado({}, "pt", ""), "")

    def test_ajuste_incompleto_ou_divergente_preserva_link_sem_promover_cifra(self):
        e = {"ticker": "TEST3", "anos": [2024, 2025], "series": {"lucro_controladora": [2000, 1250]}}
        fonte = {"doc": "DRE", "link": "https://exemplo.test/dfp"}
        anterior = {"exercicio": 2024, "lucro": {"valor": 2_000_000, "fonte": fonte}, "lucro_ajustado": 1_750_000}
        atual = {"exercicio": 2025, "lucro": {"valor": 1_250_000, "fonte": fonte}, "lucro_ajustado": 875_000}
        for caso, aviso, divulgado in [
            (dict(atual, lucro={"valor": 0, "fonte": fonte}), "Em revisão", False),
            (dict(atual, pendentes=1), "Ajuste incompleto", True),
            (dict(atual, itens_usd=2), "Ajuste incompleto", True),
            (dict(atual, lucro=None, lucro_ajustado=None), "Em revisão", False),
        ]:
            e["ajuste"] = G.ultimo_ajuste(e, [caso, anterior])
            pt = G.lucro_ajustado(e, "pt", "../../../")
            self.assertIn(aviso, pt)
            self.assertEqual("R$ 1,25 mi" in pt, divulgado)
            self.assertNotIn("R$ 875 mil", pt)
            self.assertIn("../../../#/TEST3?lang=pt&dfp=2025", Pagina(pt).links)
            en = G.lucro_ajustado(e, "en", "../../")
            self.assertNotIn("R$ 875 k", en)
            if caso["lucro"]:
                self.assertIn(fonte["link"], Pagina(en).links)

    def test_escopo_e_diario_sem_traducao(self):
        self.assertNotIn("Ibovespa", G.escopo({}, "en"))
        self.assertNotIn("hreflang=", G.cabeca("Daily", "Daily", G.SITE_URL + "/resumo/"))

    def test_nome_externo_preservado_no_json(self):
        nome = "A & B </script> <b>lt</b>"
        pagina = G.pagina_empresa(dict(self.petr, nome=nome, apelido=nome), self.dados)
        self.assertNotIn(nome, pagina)
        self.assertEqual(json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', pagina)[1])["name"], nome)


if __name__ == "__main__":
    unittest.main()
