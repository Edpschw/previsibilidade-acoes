"""FIIs: leitura da B3, composição, datas de referência e integridade da base pública."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "scripts"))
import fiis


class Fundos(unittest.TestCase):
    def test_layout_fator_e_volume(self):
        r = bytearray(b" " * 245)
        r[:39] = b"012026120712KNCR11      010FII KINEA RI"
        r[108:121] = b"0000001024400"
        r[170:188] = b"000000002392589483"
        r[210:217] = b"0000100"
        r[230:242] = b"BRKNCRCTF000"
        with tempfile.TemporaryDirectory() as pasta:
            arquivo = Path(pasta) / "b3.zip"
            with ZipFile(arquivo, "w") as z:
                z.writestr("COTAHIST.TXT", r + b"\n" + r.replace(b"12KNCR", b"02KNCR") +
                           b"\n" + r.replace(b"010FII", b"020FII") + b"\n")
            self.assertEqual(list(fiis.ler(arquivo)),
                             [("2026-12-07", "KNCR11", "FII KINEA RI", 102.44, 23925894.83, "BRKNCRCTF000")])

    def test_duplicidade_e_ultima_data(self):
        a = ("2026-12-03", "KNCR11", "KINEA", 100, 240, "BRKNCRCTF000")
        b = ("2026-12-04", "KNCR11", "KINEA", 101, 260, "BRKNCRCTF000")
        outro = ("2026-12-03", "HGLG11", "HGLG", 105, 110, "BRHGLGCTF004")
        dados = fiis.montar([a, b, outro, b, b])
        self.assertEqual(len(dados["fundos"]), 1)
        self.assertEqual(dados["fundos"][0]["historico"], [["2026-12-03", 100], ["2026-12-04", 101]])
        with self.assertRaises(ValueError):
            fiis.montar([a], dados)
        self.assertEqual(fiis.montar([b], dados), dados)

    def test_quebra_de_escala_sem_inventar_evento(self):
        h = [["2026-03-05", 99], ["2026-03-06", 10], ["2026-03-09", 10.2]]
        self.assertEqual(fiis.serie(h), (h[1:], "2026-03-06"))

    def test_isin_competencia_versao_entrega_e_ambiguidade(self):
        g = dict(CNPJ_Fundo_Classe="A", Codigo_ISIN="BRKNCRCTF000", Data_Referencia="2026-10-01",
                 Versao="1", Data_Entrega="2026-11-14")
        corrigida = dict(g, Versao="2", Data_Entrega="2026-11-30")
        geral = [g, corrigida, dict(g, Versao="3", Data_Entrega="2026-12-16")]
        referencia = "2026-12-15"
        escolher = fiis.escolher_informes
        self.assertEqual(escolher(geral, [g], referencia), {})
        self.assertEqual(escolher(geral, [g, corrigida], referencia), {"BRKNCRCTF000": (corrigida, corrigida)})
        self.assertEqual(escolher(geral + [dict(g, CNPJ_Fundo_Classe="B")], [g, corrigida], referencia), {})
        self.assertEqual(escolher(geral, [corrigida], "2027-04-30"), {})
        self.assertEqual(escolher([dict(g, Codigo_ISIN="BRTRXFCTF003")], [g], referencia), {})

    def test_vp_quebra_e_dy_fracionario(self):
        f = dict(preco=100)
        g = dict(CNPJ_Fundo_Classe="A", Data_Referencia="2026-10-01", Versao="1", Data_Entrega="2026-11-13",
                 Quantidade_Cotas_Emitidas="10", Nome_Fundo_Classe="EXEMPLO", Segmento_Atuacao="Shoppings")
        c = dict(Cotas_Emitidas="10", Patrimonio_Liquido="1250", Valor_Patrimonial_Cotas="125",
                 Percentual_Dividend_Yield_Mes="0.009468", Percentual_Rentabilidade_Efetiva_Mes="0.005694",
                 Percentual_Rentabilidade_Patrimonial_Mes="-0.003774")
        fiis.incorporar(f, g, c)
        self.assertEqual((f["vp"], f["pvp"], f["dy_mes"]), (125, .8, .009468))
        self.assertIsNone(f["cotistas"])
        f["quebra"] = "2026-11-10"
        fiis.incorporar(f, g, c)
        self.assertIsNone(f["pvp"])
        fiis.incorporar(f, g, dict(c, Patrimonio_Liquido="25", Percentual_Dividend_Yield_Mes=".9468"))
        self.assertIsNone(f["vp"])
        self.assertIsNone(f["dy_mes"])
        self.assertIsNone(fiis.dy_mensal(dict.fromkeys(c, "0")))
        self.assertEqual(fiis.dy_mensal(dict.fromkeys(c, "0") | {
            "Percentual_Rentabilidade_Efetiva_Mes": ".03", "Percentual_Rentabilidade_Patrimonial_Mes": ".03"}), 0)

    def test_arquivo_publico(self):
        texto = fiis.SAIDA.read_text(encoding="utf-8").strip()
        self.assertTrue(texto.startswith(fiis.PREFIXO))
        dados = json.loads(texto[len(fiis.PREFIXO):].rstrip(";"))
        codigos = {f["ticker"] for f in dados["fundos"]}
        self.assertEqual(len(codigos), len(dados["fundos"]))
        self.assertTrue(codigos <= set(fiis.CESTA))
        self.assertGreaterEqual(len(codigos), len(fiis.CESTA) * .8)
        for f in dados["fundos"]:
            h = f["historico"]
            self.assertEqual(h[-1], [dados["cotacoes_em"], f["preco"]])
            self.assertEqual([d for d, p in h if p > 0], sorted({d for d, p in h}))
            self.assertGreaterEqual(f["volume"], 0)
            if f.get("pvp") is not None:
                self.assertAlmostEqual(f["pvp"], f["preco"] / f["vp"])
                self.assertLessEqual(f["entrega"], f["data"])
                self.assertLessEqual(f["competencia"], f["entrega"][:7])
                self.assertRegex(f["isin"], "^[A-Z0-9]{12}$")
            if f.get("dy_mes") is not None:
                self.assertTrue(0 <= f["dy_mes"] <= .10)

    def test_janela_sem_historico_suficiente(self):
        subprocess.run(["node", "-e", """
          const assert = require("node:assert/strict");
          global.window = {};
          require("./metricas.js");
          require("./fiis.js");
          const F = window.RealTermsFiis;
          const h = [["2026-05-29",100], ["2026-06-01",103], ["2026-06-30",125]];
          assert.equal(F.variacao(F.janela(h,1)), .25);
          assert.equal(F.variacao(F.janela(h,3)), null);
          assert.equal(F.variacao([]), null);
        """], cwd=RAIZ, check=True)
