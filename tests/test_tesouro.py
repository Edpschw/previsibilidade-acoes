"""Taxas do Tesouro Direto (scripts/tesouro.py) e contas da aba Tesouro (tesouro.js), sem internet.

O CSV de exemplo tem o formato do arquivo do Tesouro Transparente. As linhas de 11/12/2026 de Selic, Prefixado,
IPCA+ com juros semestrais, IGPM+, Renda+ e Educa+ são as do arquivo; as do Tesouro IPCA+ têm as taxas do arquivo e
preços inventados; as de 2010 e o título fora de venda são sintéticos.

    python3 -m unittest tests.test_tesouro      # a parte do Node é pulada se ele não estiver instalado
"""

import json
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "scripts"))
import tesouro as T  # noqa: E402

CSV = """Tipo Titulo;Data Vencimento;Data Base;Taxa Compra Manha;Taxa Venda Manha;PU Compra Manha;PU Venda Manha;PU Base Manha
Tesouro Selic;01/03/2027;11/12/2026;0,06;0,07;20498,23;20487,28;20487,28
Tesouro Selic;01/03/2029;11/12/2026;0,05;0,06;20476,77;20461,75;20461,75
Tesouro Selic;01/03/2031;11/12/2026;0,11;0,12;20405,01;20385,98;20385,98
Tesouro Selic;01/03/2028;11/12/2026;0,04;0,05;20489,89;20476,89;20476,89
Tesouro Prefixado;01/01/2028;11/12/2026;13,65;13,77;874,54;873,13;873,13
Tesouro Prefixado;01/01/2032;11/12/2026;14,36;14,48;509,88;506,93;506,93
Tesouro Prefixado;01/01/2029;11/12/2026;13,83;13,95;768,60;766,55;766,55
Tesouro Prefixado;01/01/2031;11/12/2026;14,23;14,35;585,77;583,00;583,00
Tesouro Prefixado;01/01/2027;11/12/2026;13,53;13,65;993,47;992,91;992,91
Tesouro IPCA+ com Juros Semestrais;15/08/2050;11/12/2026;7,19;7,31;4273,57;4214,33;4214,33
Tesouro IPCA+ com Juros Semestrais;15/05/2035;11/12/2026;7,44;7,56;4412,06;4376,93;4376,93
Tesouro IPCA+;15/08/2032;11/12/2026;7,53;7,65;2950,00;2930,00;2930,00
Tesouro IPCA+;15/05/2035;11/12/2026;7,46;7,58;2400,00;2380,00;2380,00
Tesouro IPCA+;15/08/2040;11/12/2026;7,16;7,28;1700,00;1680,00;1680,00
Tesouro IPCA+;15/05/2029;11/12/2026;7,15;7,27;3800,00;3790,00;3790,00
Tesouro IGPM+ com Juros Semestrais;01/01/2031;11/12/2026;7,61;7,73;8247,14;8207,97;8207,97
Tesouro Renda+ Aposentadoria Extra;15/12/2084;11/12/2026;7,17;7,29;189,65;180,12;180,12
Tesouro Educa+;15/12/2037;11/12/2026;7,43;7,55;2619,34;2593,37;2593,37
Tesouro Prefixado com Juros Semestrais;01/01/2027;11/12/2026;;13,70;0,00;1000,00;1000,00
Tesouro Selic;xx/03/2027;11/12/2026;0,06;0,07;1;1;1
Tesouro Selic;01/03/2028;10/12/2026;0,05;0,06;20478,69;20465,70;20465,70
Tesouro Prefixado;01/01/2029;10/12/2026;13,86;13,98;767,79;765,75;765,75
Tesouro IPCA+;15/05/2015;30/06/2010;6,10;6,20;1500,00;1490,00;1490,00
Tesouro IPCA+;15/08/2024;30/06/2010;6,05;6,15;900,00;890,00;890,00
Tesouro IPCA+;15/05/2035;30/06/2010;6,00;6,10;500,00;495,00;495,00
Tesouro Prefixado;01/01/2014;30/06/2010;12,10;12,20;700,00;698,00;698,00
Tesouro Prefixado;01/01/2012;30/06/2010;11,50;11,60;850,00;848,00;848,00
Tesouro IPCA+;15/08/2024;29/06/2010;9,99;9,99;1,00;1,00;1,00
"""


class Leitura(unittest.TestCase):
    def setUp(self):
        self.linhas = T.ler(CSV)

    def test_linhas_e_numeros(self):
        self.assertEqual(len(self.linhas), 27)                      # a linha com data ilegível fica de fora
        l = self.linhas[0]
        self.assertEqual((l.tipo, l.chave, l.venc, l.base), ("Tesouro Selic", "selic", date(2027, 3, 1), date(2026, 12, 11)))
        self.assertEqual((l.compra, l.venda, l.pu_compra), (0.06, 0.07, 20498.23))

    def test_chaves(self):
        self.assertEqual(T.chave("Tesouro IPCA+ com Juros Semestrais"), "ipca_juros")
        self.assertEqual(T.chave("  tesouro  IPCA+ "), "ipca")
        self.assertEqual(T.chave("Tesouro Renda+ Aposentadoria Extra"), "renda")
        self.assertEqual(T.chave("Tesouro Educa+"), "educa")
        self.assertEqual(T.chave("Tesouro Reserva"), "reserva")
        self.assertEqual(T.chave("Tesouro Novo Qualquer"), "outro")

    def test_numeros(self):
        self.assertEqual(T.numero("7,53"), 7.53)
        self.assertEqual(T.numero("20.498,23"), 20498.23)
        self.assertEqual(T.numero("0.5"), 0.5)
        self.assertIsNone(T.numero(""))
        self.assertIsNone(T.numero(None))

    def test_cabecalho_errado_para(self):
        with self.assertRaises(ValueError):
            T.ler("Titulo;Vencimento\nTesouro Selic;01/03/2027\n")

    def test_acento_e_bom(self):
        texto = T.decodificar(("﻿" + CSV.replace("Tipo Titulo", "Tipo Título")).encode("utf-8"))
        self.assertEqual(len(T.ler(texto)), 27)


class Contas(unittest.TestCase):
    def setUp(self):
        self.linhas = T.ler(CSV)
        self.dia = [l for l in self.linhas if l.base == date(2026, 12, 11)]

    def test_fora_de_venda_usa_a_taxa_de_venda(self):
        l = next(l for l in self.dia if l.chave == "prefixado_juros")
        self.assertFalse(T.a_venda(l))
        self.assertAlmostEqual(T.taxa(l), 0.137)
        selic = next(l for l in self.dia if l.chave == "selic")
        self.assertTrue(T.a_venda(selic))
        self.assertAlmostEqual(T.taxa(selic), 0.0006)

    def test_ponto_do_dia(self):
        real, pre, infl = T.ponto(self.dia)
        # IPCA+ entre 5 e 15 anos mais perto de 10: 2035 (2032 fica a 5,7 anos; 2040 a 13,7)
        self.assertEqual(real.venc, date(2035, 5, 15))
        self.assertEqual(real.chave, "ipca")
        self.assertAlmostEqual(T.taxa(real), 0.0746)
        # prefixado entre 2 e 8 anos mais perto de 5: 2032
        self.assertEqual(pre.venc, date(2032, 1, 1))
        # par do prefixado 2032: IPCA+ 2032 (o com juros de 2035 fica mais longe)
        self.assertAlmostEqual(infl, 1.1436 / 1.0753 - 1, places=9)

    def test_ponto_sem_ipca_principal_usa_o_com_juros(self):
        sem = [l for l in self.dia if l.chave != "ipca"]
        real, _, infl = T.ponto(sem)
        self.assertEqual((real.chave, real.venc), ("ipca_juros", date(2035, 5, 15)))
        self.assertIsNone(infl)                                     # nenhum IPCA+ até 2 anos do prefixado 2032

    def test_serie_mensal(self):
        s = T.serie_mensal(self.linhas)
        self.assertEqual(s["m0"], "2010-06")
        self.assertEqual(len(s["real10"]), 16 * 12 + 7)            # jun/2010 a dez/2026
        # junho de 2010: o último dia do mês (30/06), não o 29
        self.assertEqual((s["real10"][0], s["venc_real10"][0]), (0.0605, "2024-08-15"))
        self.assertEqual((s["pre5"][0], s["venc_pre5"][0]), (0.121, "2014-01-01"))
        self.assertAlmostEqual(s["infl5"][0], round(1.121 / 1.061 - 1, 6))   # par: IPCA+ 2015
        self.assertIsNone(s["real10"][1])                           # julho de 2010: sem dados
        self.assertEqual(s["real10"][-1], 0.0746)                   # dezembro de 2026: o dia 11, não o 10
        self.assertEqual(T.serie_mensal(self.linhas, inicio=2011)["m0"], "2026-12")

    def test_do_dia_e_montar(self):
        ultima, titulos = T.do_dia(self.linhas)
        self.assertEqual(ultima, date(2026, 12, 11))
        self.assertEqual(len(titulos), 19)
        tipos = [t["tipo"] for t in titulos]
        self.assertEqual(tipos, sorted(tipos, key=T.ORDEM.index))   # na ordem da tela
        selic = [t["venc"] for t in titulos if t["tipo"] == "selic"]
        self.assertEqual(selic, sorted(selic))                      # e por vencimento dentro do tipo
        fora = next(t for t in titulos if t["tipo"] == "prefixado_juros")
        self.assertEqual((fora["a_venda"], fora["compra"], fora["venda"]), (False, None, 0.137))
        d = T.montar(self.linhas, {"valor": 0.1375, "data": "2026-12-12"})
        self.assertEqual(d["data"], "2026-12-11")
        self.assertEqual(d["selic"]["valor"], 0.1375)
        self.assertIn("ODbL", d["fonte"])

    def test_selic_vigente(self):
        # o SGS 432 traz a meta até o fim do ano: vale a de hoje, com o dia em que entrou em vigor
        valores = [(date(2026, 12, d), 14.25) for d in range(1, 10)] + [(date(2026, 12, d), 13.75) for d in range(10, 32)]
        self.assertEqual(T.selic_vigente(valores, date(2026, 12, 14)), {"valor": 0.1375, "data": "2026-12-14", "desde": "2026-12-10"})
        self.assertEqual(T.selic_vigente(valores, date(2026, 12, 5))["desde"], None)    # a lista não mostra o começo
        self.assertEqual(T.selic_vigente(valores, date(2026, 12, 5))["valor"], 0.1425)
        self.assertIsNone(T.selic_vigente(valores, date(2026, 11, 30)))
        self.assertIsNone(T.selic_vigente([], date(2026, 12, 14)))
        # a efetiva (SGS 1178): a mais recente até hoje; sem meta ou sem efetiva, a meta como veio
        meta = T.selic_vigente(valores, date(2026, 12, 14))
        efetiva = [(date(2026, 12, 11), 13.65), (date(2026, 12, 12), 13.64), (date(2026, 12, 15), 9.99)]
        self.assertEqual(T.com_efetiva(meta, efetiva, date(2026, 12, 14)),
                         dict(meta, efetiva=0.1364, efetiva_em="2026-12-12"))
        self.assertNotIn("efetiva", meta)                                    # não mexe no dicionário de entrada
        self.assertEqual(T.com_efetiva(meta, [], date(2026, 12, 14)), meta)
        self.assertIsNone(T.com_efetiva(None, efetiva, date(2026, 12, 14)))

    def test_selic_da_execucao_anterior(self):
        velha = {"valor": 0.1375, "data": "2026-12-11", "desde": "2026-09-17", "efetiva": 0.1365, "efetiva_em": "2026-12-11"}
        nova = {"valor": 0.1375, "data": "2026-12-14", "desde": "2026-09-17"}
        self.assertEqual(T.selic_ou_anterior(None, velha), velha)                     # o BCB não respondeu
        self.assertEqual(T.selic_ou_anterior(nova, velha), dict(nova, efetiva=0.1365, efetiva_em="2026-12-11"))
        self.assertEqual(T.selic_ou_anterior(dict(nova, valor=0.13), velha), dict(nova, valor=0.13))   # meta mudou
        self.assertEqual(T.selic_ou_anterior(dict(nova, efetiva=0.1364), velha)["efetiva"], 0.1364)
        self.assertIsNone(T.selic_ou_anterior(None, None))
        with tempfile.TemporaryDirectory() as tmp:
            destino = Path(tmp) / "_tesouro.js"
            self.assertEqual(T.anterior(destino), {})                                 # sem arquivo
            T.escrever(T.montar(self.linhas, velha), destino)
            self.assertEqual(T.anterior(destino)["selic"], velha)
            destino.write_text("lixo", encoding="utf-8")
            self.assertEqual(T.anterior(destino), {})

    def test_escrever(self):
        with tempfile.TemporaryDirectory() as tmp:
            destino = Path(tmp) / "_tesouro.js"
            T.escrever(T.montar(self.linhas), destino)
            texto = destino.read_text(encoding="utf-8")
            m = re.search(r"window\.TESOURO=(\{.*\});\n$", texto, re.S)
            self.assertTrue(m)
            self.assertEqual(json.loads(m.group(1))["data"], "2026-12-11")
            self.assertFalse((Path(tmp) / "_tesouro.js.parcial").exists())


# Tesouro no Simular: cinco dias sintéticos (2010-01-04, 05 e 07, a véspera do vencimento do IPCA+ 2024 e 11/12/2026)
CSV_SIMULAR = """Tipo Titulo;Data Vencimento;Data Base;Taxa Compra Manha;Taxa Venda Manha;PU Compra Manha;PU Venda Manha;PU Base Manha
Tesouro Selic;01/02/2010;04/01/2010;0,00;0,02;5000,00;5000,00;5000,00
Tesouro Selic;01/03/2011;04/01/2010;0,00;0,02;4000,50;4000,00;4000,00
Tesouro Selic;07/03/2015;04/01/2010;0,00;0,02;2999,50;2999,00;2999,00
Tesouro Prefixado;01/01/2014;04/01/2010;12,10;12,20;700,00;698,00;698,00
Tesouro Prefixado;01/01/2012;04/01/2010;11,50;11,60;850,00;848,00;848,00
Tesouro IPCA+;15/08/2024;04/01/2010;6,05;6,15;900,00;890,00;890,00
Tesouro IPCA+;01/01/2015;04/01/2010;6,10;6,20;1500,00;1490,00;1490,00
Tesouro IPCA+;15/05/2035;04/01/2010;6,00;6,10;500,00;495,00;495,00
Tesouro Selic;01/02/2010;05/01/2010;0,00;0,02;5001,00;5001,00;5001,00
Tesouro Selic;01/03/2011;05/01/2010;0,00;0,02;4002,50;4002,00;4002,00
Tesouro Selic;07/03/2015;05/01/2010;0,00;0,02;3000,50;3000,00;3000,00
Tesouro Prefixado;01/01/2014;05/01/2010;12,08;12,18;700,35;698,40;698,40
Tesouro Prefixado;01/01/2012;05/01/2010;11,45;11,55;850,50;848,50;848,50
Tesouro IPCA+;15/08/2024;05/01/2010;;6,15;0,00;891,00;891,00
Tesouro Selic;07/03/2015;07/01/2010;0,00;0,02;3003,50;3003,00;3003,00
Tesouro Prefixado;01/01/2014;07/01/2010;;12,20;0,00;699,00;699,00
Tesouro Prefixado;01/01/2012;07/01/2010;11,40;11,50;851,00;849,00;849,00
Tesouro IPCA+;15/08/2024;07/01/2010;6,00;6,10;905,00;895,00;895,00
Tesouro IPCA+;15/08/2024;14/08/2024;;6,00;0,00;4321,00;4321,00
Tesouro Selic;01/03/2027;11/12/2026;0,06;0,07;20498,23;20487,28;20487,28
Tesouro Prefixado;01/01/2029;11/12/2026;13,83;13,95;768,60;766,55;766,55
Tesouro IPCA+;15/05/2035;11/12/2026;7,46;7,58;2400,00;2380,00;2380,00
Tesouro IPCA+;15/08/2032;11/12/2026;7,53;7,65;2950,00;2930,00;2930,00
"""


class ParaOSimular(unittest.TestCase):
    def setUp(self):
        self.s = T.para_simular(T.ler(CSV_SIMULAR))

    def test_dias(self):
        self.assertEqual(self.s["d0"], "2010-01-04")
        self.assertEqual(self.s["dd"], [1, 2, (date(2024, 8, 14) - date(2010, 1, 7)).days, (date(2026, 12, 11) - date(2024, 8, 14)).days])

    def test_tesouro_selic_como_indice(self):
        # 04→05: o de 2011 (o de 01/02/2010 tem menos de 30 dias pela frente): 4002/4000 − 1 = 0,05%
        # 05→07: o de 2011 sumiu, passa ao de 2015: 3003/3000 − 1 = 0,1%; depois, sem título nos dois dias
        self.assertEqual(self.s["selic"], [0, 50000, 100000, None, None])

    def test_prefixado_comprado_em_cada_dia(self):
        p = self.s["prefixado"]
        # 04 e 05/01: o de 2014 (4 anos); 07/01 o de 2014 sai de venda e o de 2012 (1,99 ano, fora de 2 a 8) é o que há
        self.assertEqual(p["trocas"], [[0, 0], [2, 1], [3, None], [4, 2]])
        self.assertEqual(p["pu"], [70000, 35, 15065, None, -8240])         # 700,00 → 700,35 → 851,00; 768,60
        self.assertEqual(p["taxa"], [1210, -2, -68, None, 243])            # 12,10% → 12,08% → 11,40%; 13,83%
        self.assertEqual(p["vencs"], [{"venc": "2014-01-01", "resgate": 1000.0}, {"venc": "2012-01-01", "resgate": 1000.0},
                                      {"venc": "2029-01-01", "pu": 766.55, "taxa": 0.1395}])

    def test_ipca_comprado_em_cada_dia(self):
        p = self.s["ipca"]
        # 04/01: o de 2024 (14,6 anos; o de 2015 tem 4,99 e o de 2035, 25); 05/01 nenhum à venda; 11/12/2026: o de 2035
        self.assertEqual(p["trocas"], [[0, 0], [1, None], [2, 0], [3, None], [4, 1]])
        self.assertEqual(p["pu"], [90000, None, 500, None, 149500])
        self.assertEqual(p["taxa"], [605, None, -5, None, 146])
        # o de 2024 venceu: paga o preço de venda da véspera do vencimento; o de 2035 tem preço e taxa de venda de hoje
        self.assertEqual(p["vencs"], [{"venc": "2024-08-15", "resgate": 4321.0}, {"venc": "2035-05-15", "pu": 2380.0, "taxa": 0.0758}])

    def test_diferencas(self):
        self.assertEqual(T.diferencas([10, 12, None, 11, None]), [10, 2, None, -1, None])
        self.assertEqual(T.diferencas([]), [])

    def test_sem_dias(self):
        self.assertIsNone(T.para_simular(T.ler(CSV_SIMULAR), inicio=date(2027, 1, 1)))

    def test_escrever_com_outro_nome(self):
        with tempfile.TemporaryDirectory() as tmp:
            destino = Path(tmp) / "_tesouro_simular.js"
            T.escrever(self.s, destino, "TESOURO_SIM")
            m = re.search(r"window\.TESOURO_SIM=(\{.*\});\n$", destino.read_text(encoding="utf-8"), re.S)
            self.assertEqual(json.loads(m.group(1))["d0"], "2010-01-04")


@unittest.skipUnless(shutil.which("node"), "Node não instalado")
class ContasDaAba(unittest.TestCase):
    def test_contas(self):
        r = subprocess.run(["node", str(RAIZ / "tests" / "tesouro_contas.js")], capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr or r.stdout)
        self.assertIn("ok", r.stdout)


class Ligacoes(unittest.TestCase):
    def test_aba_ligada(self):
        html = (RAIZ / "index.html").read_text(encoding="utf-8")
        self.assertIn('data-nav="tesouro"', html)
        self.assertLess(html.index('src="impostos.js'), html.index('src="tesouro.js'))
        app = (RAIZ / "app.js").read_text(encoding="utf-8")
        self.assertIn("RealTermsTesouro", app)
        i18n = (RAIZ / "i18n.js").read_text(encoding="utf-8")
        self.assertEqual(i18n.count("nav_tesouro:"), 2)             # português e inglês

    def test_historico_chama_e_nao_apaga(self):
        h = (RAIZ / "scripts" / "historico.py").read_text(encoding="utf-8")
        self.assertIn("tesouro.main()", h)
        self.assertIn('startswith("_")', h)                         # a limpeza dos tickers não apaga _tesouro.js


if __name__ == "__main__":
    unittest.main()
