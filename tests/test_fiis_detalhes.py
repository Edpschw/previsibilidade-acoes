"""Testes dos rendimentos, imóveis e avisos dos FIIs (scripts/fiis_detalhes.py), com dados sintéticos; e as contas
das seções da página do fundo (fiis-detalhes.js) em tests/fiis_detalhes_contas.js, no Node.

    python3 -m unittest tests.test_fiis_detalhes
"""

import contextlib
import io
import shutil
import subprocess
import sys
import tempfile
import unittest
import unittest.mock
import zipfile
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import fiis_detalhes as F  # noqa: E402


def mensal_de(*linhas):
    """{mês: registro do informe mensal} de (mês, valor patrimonial por cota, cotas emitidas)."""
    return {m: {"Valor_Patrimonial_Cotas": v, "Cotas_Emitidas": c, "Patrimonio_Liquido": v * c} for m, v, c in linhas}


class Utilidades(unittest.TestCase):
    def test_numero_dos_csvs_da_cvm(self):
        self.assertEqual(F.num("0.006943"), 0.006943)
        self.assertEqual(F.num("8.07536797862455E-06"), 8.07536797862455e-06)
        self.assertIsNone(F.num(""))
        self.assertIsNone(F.num("abc"))

    def test_nome_curto(self):
        self.assertEqual(F.nome_curto("PÁTRIA LOG - FUNDO DE INVESTIMENTO IMOBILIÁRIO - RESPONSABILIDADE LIMITADA"), "Pátria Log")
        self.assertEqual(F.nome_curto("MAXI RENDA FI IMOBILIARIO FII"), "Maxi Renda")
        self.assertEqual(F.nome_curto("FII XP MALLS"), "XP Malls")
        self.assertEqual(F.nome_curto("CSHG RENDA URBANA - FUNDO DE INVESTIMENTO IMOBILIÁRIO - FII"), "CSHG Renda Urbana")

    def test_data_da_carteira(self):
        self.assertEqual(F.data_iso("14/12/26"), "2026-12-14")
        self.assertEqual(F.data_iso("14/12/2026"), "2026-12-14")
        self.assertEqual(F.data_iso("2026-12-14"), "2026-12-14")
        self.assertIsNone(F.data_iso(""))
        self.assertIsNone(F.data_iso(None))

    def test_soma_meses(self):
        self.assertEqual(F.soma_meses("2026-11", 2), "2027-01")
        self.assertEqual(F.soma_meses("2026-01", -1), "2025-12")


class FundosDaAba(unittest.TestCase):
    def test_le_os_fundos_de_data_fiis_js(self):
        # o arquivo que scripts/fiis.py publica: window.FIIS={...}; sem cabeçalho
        with tempfile.TemporaryDirectory() as tmp:
            arq = Path(tmp) / "fiis.js"
            arq.write_text('window.FIIS={"cotacoes_em":"2026-12-18","fundos":[{"ticker":"HGLG11","nome":"PATRIA LOG","isin":"BRHGLGCTF004",'
                           '"preco":141.0,"data":"2026-12-18","cnpj":"11.728.688/0001-47"},{"ticker":"XXXX11","isin":"brxxxxctf000",'
                           '"preco":9.5,"data":"2026-12-18"}]};\n', encoding="utf-8")
            with unittest.mock.patch.object(F, "LISTA_ABA", arq):
                self.assertEqual(F.fundos_da_aba(), {
                    "HGLG11": {"isin": "BRHGLGCTF004", "preco": 141.0, "data": "2026-12-18", "nome": "PATRIA LOG", "cnpj": "11728688000147"},
                    "XXXX11": {"isin": "BRXXXXCTF000", "preco": 9.5, "data": "2026-12-18", "nome": None, "cnpj": None}})
            with unittest.mock.patch.object(F, "LISTA_ABA", Path(tmp) / "nao_existe.js"):
                self.assertEqual(F.fundos_da_aba(), {})

    def test_sem_informe_da_cvm_fica_a_base_anterior(self):
        # CVM fora do ar e nenhum ZIP guardado: não grava a lista com todos os fundos "sem informe"
        with tempfile.TemporaryDirectory() as tmp:
            saida = Path(tmp) / "fiis_detalhes.js"
            saida.write_text("window.FIIS_DET={};\n", encoding="utf-8")
            with unittest.mock.patch.multiple(F, SAIDA_LISTA=saida, SAIDA=Path(tmp) / "fiis",
                                              fundos_da_aba=lambda: {"HGLG11": {"isin": "BRHGLGCTF004", "preco": 141.0, "data": "2026-12-18"}},
                                              carteira_ifix=lambda: {"data": "", "fundos": []}, zip_cvm=lambda *a: None), \
                    contextlib.redirect_stdout(io.StringIO()):
                F.main()
            self.assertEqual(saida.read_text(encoding="utf-8"), "window.FIIS_DET={};\n")
            self.assertFalse((Path(tmp) / "fiis").exists())


class Casamento(unittest.TestCase):
    def setUp(self):
        F.COTISTAS.clear()

    def test_isin_igual_e_desempate_por_cotistas(self):
        geral = {
            "28548288000152": {"2026-09": {"Codigo_ISIN": "BRTRXFCTF003"}},
            "63134454000175": {"2026-10": {"Codigo_ISIN": "BRTRXFCTF003"}},   # outra classe que repetiu o ISIN
            "11728688000147": {"2026-10": {"Codigo_ISIN": "BRHGLGCTF004"}},
        }
        F.COTISTAS.update({"28548288000152": 354483, "63134454000175": 1})
        cot = {"TRXF11": {"isin": "BRTRXFCTF003"}, "HGLG11": {"isin": "BRHGLGCTF004"}, "XXXX11": {"isin": "BRXXXXCTF000"}}
        out = F.casar(["TRXF11", "HGLG11", "XXXX11"], cot, geral)
        self.assertEqual(out, {"TRXF11": "28548288000152", "HGLG11": "11728688000147"})

    def test_mesmo_comeco_de_isin_quando_muda_a_distribuicao(self):
        geral = {"09552812000114": {"2026-10": {"Codigo_ISIN": "BRBTCICTF013"}}}
        out = F.casar(["BTCI11"], {"BTCI11": {"isin": "BRBTCICTF005"}}, geral)
        self.assertEqual(out, {"BTCI11": "09552812000114"})

    def test_fundo_sem_informe_recente_perde_para_o_recente(self):
        geral = {
            "30578239000104": {"2020-11": {"Codigo_ISIN": "BRHCTRCTF003"}},
            "30248180000196": {"2026-10": {"Codigo_ISIN": "BRHCTRCTF003"}},
        }
        F.COTISTAS.update({"30578239000104": 1, "30248180000196": 115100})
        self.assertEqual(F.casar(["HCTR11"], {"HCTR11": {"isin": "BRHCTRCTF003"}}, geral), {"HCTR11": "30248180000196"})

    def test_codigo_trocado_usa_o_cnpj_conhecido(self):
        # MALL11 virou PMLL11: o informe ainda traz o ISIN antigo
        geral = {"26499833000132": {"2026-10": {"Codigo_ISIN": "BRMALLCTF000"}}}
        self.assertEqual(F.casar(["PMLL11"], {"PMLL11": {"isin": "BRPMLLCTF005"}}, geral), {"PMLL11": "26499833000132"})
        self.assertEqual(F.casar(["PMLL11"], {"PMLL11": {"isin": "BRPMLLCTF005"}}, {}), {})   # sem informe: fica de fora
        # os rendimentos de antes da troca, com o ISIN e o código antigos, contam
        self.assertTrue(F.da_cota("BRMALLCTF000", {"BRPMLLCTF", "BRMALLCTF"}, "MALL11", "PMLL11"))
        self.assertFalse(F.da_cota("BRMALLCTF000", {"BRPMLLCTF"}, "MALL11", "PMLL11"))


class Composicao(unittest.TestCase):
    def test_tipo_pelo_que_domina_o_ativo(self):
        tijolo = {"Total_Necessidades_Liquidez": 4, "Total_Investido": 96, "Direitos_Bens_Imoveis": 90, "FII": 6}
        papel = {"Total_Necessidades_Liquidez": 7, "Total_Investido": 93, "CRI": 70, "FII": 13, "Direitos_Bens_Imoveis": 10}
        fof = {"Total_Necessidades_Liquidez": 2, "Total_Investido": 98, "FII": 98}
        hibrido = {"Total_Necessidades_Liquidez": 5, "Total_Investido": 95, "Direitos_Bens_Imoveis": 28, "CRI_CRA": 52, "FII": 15}
        self.assertEqual(F.composicao(tijolo), (0.9, 0.0, 0.06, 0.04))
        self.assertEqual(F.tipo_fundo(F.composicao(tijolo)), "imoveis")
        self.assertEqual(F.tipo_fundo(F.composicao(papel)), "recebiveis")   # 70 de 93 aplicados
        self.assertEqual(F.tipo_fundo(F.composicao(fof)), "fundos")
        self.assertEqual(F.tipo_fundo(F.composicao(hibrido)), "hibrido")
        self.assertIsNone(F.tipo_fundo(F.composicao({})))

    def test_segmento_vago_mostra_o_anterior(self):
        g = {"2024-06": {"Segmento_Atuacao": "Logística"}, "2025-06": {"Segmento_Atuacao": "Logística"},
             "2026-10": {"Segmento_Atuacao": "Multicategoria"}}
        self.assertEqual(F.segmento(g), ("Multicategoria", "Logística"))
        self.assertEqual(F.segmento({"2026-10": {"Segmento_Atuacao": "Shoppings"}}), ("Shoppings", None))


XML = b"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<DadosEconomicoFinanceiros><DadosGerais><CNPJFundo>11728688000147</CNPJFundo></DadosGerais>
<InformeRendimentos>
 <Provento><CodISIN>BRHGLGCTF004</CodISIN><CodNegociacao>HGLG11</CodNegociacao>
  <Rendimento><DataBase>2026-11-30</DataBase><ValorProvento>1.17</ValorProvento><DataPagamento>2026-12-14</DataPagamento></Rendimento>
 </Provento>
 <Provento><CodISIN>BRHGLGR26M17</CodISIN><CodNegociacao>HGLG13 </CodNegociacao>
  <Rendimento><DataBase>2026-11-30</DataBase><ValorProvento>1.17</ValorProvento><DataPagamento>2026-12-14</DataPagamento></Rendimento>
 </Provento>
 <Provento><CodISIN>BRHGLGCTF004</CodISIN><CodNegociacao>HGLG11</CodNegociacao>
  <Amortizacao><DataBase>2026-11-30</DataBase><ValorProvento>0.5</ValorProvento><DataPagamento>2026-12-14</DataPagamento></Amortizacao>
 </Provento>
</InformeRendimentos></DadosEconomicoFinanceiros>"""


class Rendimentos(unittest.TestCase):
    def test_le_o_informe_de_rendimentos(self):
        provs = F.ler_informe_rendimentos(XML)
        self.assertEqual(len(provs), 3)
        self.assertEqual(provs[0], {"isin": "BRHGLGCTF004", "codigo": "HGLG11", "tipo": "r", "com": "2026-11-30", "valor": 1.17, "pagamento": "2026-12-14"})
        self.assertEqual(provs[2]["tipo"], "a")

    def test_le_o_formato_antigo(self):
        # até 2022: ISIN e código da cota nos dados gerais, sem o bloco Provento
        xml = (b'<?xml version="1.0" encoding="UTF-8"?><DadosEconomicoFinanceiros><DadosGerais><NomeFundo>CSHG LOGISTICA</NomeFundo>'
               b"<CodISINCota>BRHGLGCTF004</CodISINCota><CodNegociacaoCota>HGLG11</CodNegociacaoCota></DadosGerais><InformeRendimentos>"
               b"<Rendimento><DataAprovacao>2017-08-31</DataAprovacao><DataBase>2017-08-31</DataBase><DataPagamento>2017-09-15</DataPagamento>"
               b"<ValorProventoCota>8.7</ValorProventoCota><PeriodoReferencia>Agosto</PeriodoReferencia><Ano>2017</Ano></Rendimento>"
               b'<Amortizacao tipo=""/></InformeRendimentos></DadosEconomicoFinanceiros>')
        self.assertEqual(F.ler_informe_rendimentos(xml), [{"isin": "BRHGLGCTF004", "codigo": "HGLG11", "tipo": "r", "com": "2017-08-31",
                                                           "valor": 8.7, "pagamento": "2017-09-15"}])

    def test_recusa_xml_com_entidades(self):
        self.assertEqual(F.ler_informe_rendimentos(b'<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "b">]><x>&a;</x>'), [])

    def test_so_a_cota_negociada_e_reapresentacao_vale(self):
        docs = {1: F.ler_informe_rendimentos(XML),
                2: [{"isin": "BRHGLGCTF004", "codigo": "HGLG11", "tipo": "r", "com": "2026-11-30", "valor": 1.2, "pagamento": "2026-12-14"}]}
        entregas = {1: "2026-11-30 17:19", 2: "2026-12-01 09:00"}
        out = F.fnet_por_chave(docs, entregas, "BRHGLGCTF004", "HGLG11")
        self.assertEqual(out[("2026-11-30", "r")], (1.2, "2026-12-14", "2026-12-01 09:00"))   # o recibo (HGLG13) fica de fora
        self.assertEqual(out[("2026-11-30", "a")][0], 0.5)
        self.assertTrue(F.da_cota("BRHGLGCTF004", "BRHGLGCTF004", "HGLG", "HGLG11"))      # só a raiz no documento
        self.assertFalse(F.da_cota("BRHGLGCTF004", "BRHGLGCTF004", "HGLG12", "HGLG11"))   # outra classe
        self.assertFalse(F.da_cota("BRHGLGR26M17", "BRHGLGCTF004"))                       # recibo de subscrição

    def test_ficha_da_b3_sem_recibos(self):
        ficha = {"cashDividends": [
            {"label": "RENDIMENTO", "lastDatePrior": "30/11/2026", "paymentDate": "14/12/2026", "rate": "1,17000000000", "isinCode": "BRHGLGCTF004"},
            {"label": "RENDIMENTO", "lastDatePrior": "30/11/2026", "paymentDate": "14/12/2026", "rate": "1,17000000000", "isinCode": "BRHGLGR26M17"},
            {"label": "AMORTIZACAO", "lastDatePrior": "15/10/2026", "paymentDate": "31/12/9999", "rate": "2,00000000000", "isinCode": "BRHGLGCTF004"},
        ]}
        self.assertEqual(F.rendimentos_b3(ficha, "BRHGLGCTF004"),
                         [("2026-10-15", 2.0, "a", None), ("2026-11-30", 1.17, "r", "2026-12-14")])

    def test_ficha_da_b3_so_com_o_isin_da_cota(self):
        # GZIT11 em 2026: a ficha traz também a outra classe (mesmo começo de ISIN, BRGZITCTF013), que somada à cota
        # dava 1,0369 em vez dos 0,78 do aviso do fundo
        ficha = {"cashDividends": [
            {"label": "RENDIMENTO", "lastDatePrior": "23/01/2026", "paymentDate": "30/01/2026", "rate": "0,78000000000", "isinCode": "BRGZITCTF005"},
            {"label": "RENDIMENTO", "lastDatePrior": "23/01/2026", "paymentDate": "30/01/2026", "rate": "0,25688920000", "isinCode": "BRGZITCTF013"},
            {"label": "RENDIMENTO", "lastDatePrior": "24/07/2026", "paymentDate": "31/07/2026", "rate": "0,42000000000", "isinCode": "BRGZITR01M14"},
        ]}
        self.assertEqual(F.rendimentos_b3(ficha, {"BRGZITCTF"}, "BRGZITCTF005"), [("2026-01-23", 0.78, "r", "2026-01-30")])
        # sem o ISIN da cota (ou com um que a ficha não traz), vale o começo do ISIN, como antes
        self.assertEqual(len(F.rendimentos_b3(ficha, {"BRGZITCTF"})), 2)
        self.assertEqual(len(F.rendimentos_b3(ficha, {"BRGZITCTF"}, "BRGZITCTF999")), 2)
        desd = [{"label": "DESDOBRAMENTO", "lastDatePrior": "17/04/2018", "factor": "900,0", "isinCode": "BRHGLGCTF004"},
                {"label": "DESDOBRAMENTO", "lastDatePrior": "10/05/2025", "factor": "100,0", "isinCode": "BRHGLGCTF012"}]
        self.assertEqual(F.linhas_da_cota(desd, {"BRHGLGCTF"}, "BRHGLGCTF004"), desd[:1])

    def test_juntar_marca_a_fonte(self):
        anteriores = [("2025-01-31", 1.1, "r", "2025-02-14", "f")]
        fnet = {("2026-10-30", "r"): (1.17, "2026-11-16", "x"), ("2026-11-30", "r"): (1.2, "2026-12-14", "x")}
        b3 = [("2026-10-30", 1.17, "r", "2026-11-16"), ("2026-11-30", 1.17, "r", "2026-12-14"), ("2026-12-01", 0.3, "r", None),
              ("2026-12-01", 0.2, "r", None)]
        out = F.juntar_rendimentos(anteriores, fnet, b3)
        self.assertEqual(out, [
            ("2025-01-31", 1.1, "r", "2025-02-14", "f"),
            ("2026-10-30", 1.17, "r", "2026-11-16", "fb"),
            ("2026-11-30", 1.17, "r", "2026-12-14", "b!", 1.2),   # valores diferentes: fica o da B3 e o do Fundos.NET vai junto
            ("2026-12-01", 0.5, "r", None, "b"),                  # dois itens no mesmo dia: somados
        ])
        # na execução seguinte, sem documento novo e com a B3 mostrando menos itens: nada se perde e a fonte é preservada
        self.assertEqual(F.juntar_rendimentos(out, {}, b3[:2]), out)

    def test_aviso_repetido_com_data_com_errada(self):
        # o mesmo rendimento (pagamento, tipo e valor) em dois avisos: um com a data-com digitada errado (depois do
        # pagamento) ou reapresentado com a data corrigida. Ficam os que a B3 confirma; sem a B3, o de data-com
        # possível mais perto do pagamento
        rends = [("2025-01-31", 0.11, "r", "2025-02-13", "f"), ("2025-12-31", 0.11, "r", "2025-02-13", "f"),
                 ("2024-06-13", 1.5, "r", "2024-06-21", "f"), ("2024-06-14", 1.5, "r", "2024-06-21", "fb"),
                 ("2024-05-14", 1.5, "r", "2024-05-21", "f"), ("2024-05-15", 1.5, "r", "2024-05-21", "f"),
                 ("2024-07-15", 1.5, "r", "2024-07-22", "b"), ("2024-07-15", 1.5, "a", "2024-07-22", "b"),
                 ("2024-09-13", 1.0, "r", "2024-10-15", "b"), ("2024-10-01", 1.0, "r", "2024-10-15", "b!", 1.1),
                 ("2024-08-15", 1.5, "r", None, "f"), ("2024-08-16", 1.5, "r", None, "f")]
        self.assertEqual(F.sem_repeticao(sorted(rends)), [
            ("2024-05-15", 1.5, "r", "2024-05-21", "f"),
            ("2024-06-14", 1.5, "r", "2024-06-21", "fb"),
            ("2024-07-15", 1.5, "a", "2024-07-22", "b"),          # tipos diferentes: os dois ficam
            ("2024-07-15", 1.5, "r", "2024-07-22", "b"),
            ("2024-08-15", 1.5, "r", None, "f"), ("2024-08-16", 1.5, "r", None, "f"),   # sem pagamento: não dá para dizer
            ("2024-09-13", 1.0, "r", "2024-10-15", "b"),          # os dois na B3: ficam
            ("2024-10-01", 1.0, "r", "2024-10-15", "b!", 1.1),
            ("2025-01-31", 0.11, "r", "2025-02-13", "f"),
        ])
        # juntando: o aviso só do Fundos.NET com a data-com errada sai, o da B3 fica
        fnet = {("2024-06-13", "r"): (1.5, "2024-06-21", "x"), ("2024-06-14", "r"): (1.5, "2024-06-21", "y")}
        self.assertEqual(F.juntar_rendimentos([], fnet, [("2024-06-14", 1.5, "r", "2024-06-21")]),
                         [("2024-06-14", 1.5, "r", "2024-06-21", "fb")])

    def test_dy_de_12_meses_e_pico(self):
        hoje = date(2026, 12, 14)
        # data-com no fim do mês: dezembro ainda não teve, a janela vai de dez/2025 a nov/2026
        rends = [(f"2026-{m:02d}-28", 1.0, "r", None, "b") for m in range(1, 12)] + [("2026-11-30", 2.0, "r", None, "b"),
                                                                                       ("2025-12-10", 9.0, "r", None, "f"), ("2026-06-01", 5.0, "a", None, "b"),
                                                                                       ("2025-11-28", 7.0, "r", None, "f")]
        soma, n, dy, jan = F.dy_12m(sorted(rends), 100.0, hoje)
        self.assertEqual((soma, n, jan), (22.0, 13, ["2025-12", "2026-11"]))   # 11 de 1,00, o complementar de 2,00 e dez/2025
        self.assertAlmostEqual(dy, 0.22)
        self.assertEqual(F.pico_rendimento(sorted(rends), hoje), ("2026-11-30", 2.0, 1.0))

    def test_janela_quando_a_data_com_muda_de_dia(self):
        # data-com no começo do mês, em dias diferentes: 365 dias pegariam 13 rendimentos; a janela por mês pega 12
        hoje = date(2026, 12, 14)
        rends = [("2025-12-15", 1.0, "r", None, "b")] + [(f"2026-{m:02d}-01", 1.0, "r", None, "b") for m in range(1, 13)]
        soma, n, dy, jan = F.dy_12m(rends, 100.0, hoje)
        self.assertEqual((n, jan), (12, ["2026-01", "2026-12"]))

    def test_desdobramento_na_base_de_cotas_de_hoje(self):
        ev = [{"data": "2026-04-15", "tipo": "desdobramento", "fator": 10.0}]
        self.assertEqual(F.fator_depois(ev, "2026-03-31"), 10.0)
        self.assertEqual(F.fator_depois(ev, "2026-04-15"), 10.0)   # último dia "com": ainda a cota antiga
        self.assertEqual(F.fator_depois(ev, "2026-04-16"), 1.0)
        rends = [(f"2026-{m:02d}-28", 9.0 if m < 4 else 0.9, "r", None, "f") for m in range(1, 12)] + [("2025-12-28", 9.0, "r", None, "f")]
        soma, n, dy, jan = F.dy_12m(sorted(rends), 9.0, date(2026, 12, 14), ev)
        self.assertEqual((n, round(soma, 6)), (12, 10.8))   # 12 × 0,90
        self.assertAlmostEqual(dy, 1.2)


class Desdobramentos(unittest.TestCase):
    """Desdobramentos e grupamentos que a ficha da B3 não traz, achados no informe mensal da CVM."""

    def test_rendimentos_mostram_a_troca_no_mes_seguinte(self):
        # como o GARE11 em 2022: 1:10 entre os informes de julho e agosto; o rendimento de julho ainda foi na cota
        # antiga e o de agosto já na nova: fica o fim de julho
        ms = [f"2022-{m:02d}" for m in range(3, 13)]
        mensal = mensal_de(*[(m, 95.0 if m <= "2022-07" else 9.5, 1e6 if m <= "2022-07" else 1e7) for m in ms])
        rends = [(f"{m}-25", 0.8 if m <= "2022-07" else 0.08, "r", None, "f") for m in ms]
        self.assertEqual(F.desdobramentos_cvm(mensal, rends, []),
                         [{"data": "2022-07-31", "tipo": "desdobramento", "fator": 10.0, "fonte": "cvm"}])

    def test_ultimo_rendimento_antigo_no_mes_do_salto(self):
        # como o SNEL11 em 2024: 1:15 em junho, depois do rendimento de 14/06, que ainda foi na cota antiga
        ms = [f"2024-{m:02d}" for m in range(1, 11)]
        mensal = mensal_de(*[(m, 150.0 if m <= "2024-05" else 10.0, 1e6 if m <= "2024-05" else 1.5e7) for m in ms])
        rends = [(f"{m}-14", 1.5 if m <= "2024-06" else 0.1, "r", None, "f") for m in ms]
        self.assertEqual(F.desdobramentos_cvm(mensal, rends, []),
                         [{"data": "2024-06-14", "tipo": "desdobramento", "fator": 15.0, "fonte": "cvm"}])

    def test_com_emissao_e_informe_atrasado(self):
        # como o TEPP11 no fim de 2025: 1:10 com emissão de cotas junto (as cotas sobem 12 vezes); o informe de
        # novembro ainda veio na cota antiga, mas o rendimento de novembro já foi na nova: vale a data do de outubro
        ms = [f"2025-{m:02d}" for m in range(6, 13)] + [f"2026-{m:02d}" for m in range(1, 5)]
        mensal = mensal_de(*[(m, 100.0 if m <= "2025-11" else 10.0, 1e6 if m <= "2025-11" else 1.2e7) for m in ms])
        rends = [(F.fim_do_mes(m), 1.0 if m <= "2025-10" else 0.1, "r", None, "f") for m in ms]
        self.assertEqual(F.desdobramentos_cvm(mensal, rends, []),
                         [{"data": "2025-10-31", "tipo": "desdobramento", "fator": 10.0, "fonte": "cvm"}])
        # rendimentos que não mostram a troca de escala (o fundo também cortou o rendimento): fim do mês antes do salto
        rends = [(F.fim_do_mes(m), 1.0 if m <= "2025-10" else 0.05, "r", None, "f") for m in ms]
        self.assertEqual(F.desdobramentos_cvm(mensal, rends, [])[0]["data"], "2025-11-30")

    def test_mes_fora_do_lugar_nao_e_evento(self):
        ms = [f"2023-{m:02d}" for m in range(1, 9)]
        # um informe com valor e cotas na escala errada, e o seguinte de volta: erro de digitação, não desdobramento
        mensal = mensal_de(*[(m, 10.0 if m == "2023-04" else 100.0, 1e7 if m == "2023-04" else 1e6) for m in ms])
        self.assertEqual(F.desdobramentos_cvm(mensal, [], []), [])
        # o valor por cota cai e as cotas não acompanham: o patrimônio caiu, não é desdobramento
        mensal = mensal_de(*[(m, 10.0 if m >= "2023-04" else 100.0, 1e6) for m in ms])
        self.assertEqual(F.desdobramentos_cvm(mensal, [], []), [])
        # informes faltando em volta do salto: não dá para situar
        mensal = mensal_de(*[(m, 100.0 if m <= "2023-02" else 10.0, 1e6 if m <= "2023-02" else 1e7) for m in ("2022-06", "2023-02", "2023-07", "2023-08")])
        self.assertEqual(F.desdobramentos_cvm(mensal, [], []), [])

    def test_grupamento_de_fator_quebrado(self):
        # como o GZIT11 em 2021: grupamento de 65,43 cotas em 1
        ms = [f"2021-{m:02d}" for m in range(4, 12)]
        mensal = mensal_de(*[(m, 1.53 if m <= "2021-07" else 100.1, 6.543e7 if m <= "2021-07" else 1e6) for m in ms])
        self.assertEqual(F.desdobramentos_cvm(mensal, [], []),
                         [{"data": "2021-07-31", "tipo": "grupamento", "fator": round(1 / 65.43, 8), "fonte": "cvm"}])

    def test_o_que_a_b3_ja_traz_nao_repete(self):
        ms = [f"2022-{m:02d}" for m in range(3, 13)]
        mensal = mensal_de(*[(m, 95.0 if m <= "2022-07" else 9.5, 1e6 if m <= "2022-07" else 1e7) for m in ms])
        ev = [{"data": "2022-08-12", "tipo": "desdobramento", "fator": 10.0}]
        self.assertEqual(F.desdobramentos_cvm(mensal, [], ev), [])


class Trimestral(unittest.TestCase):
    def test_vacancia_pela_area_e_pela_receita(self):
        imoveis = [
            {"Classe": "Imóveis para renda acabados", "Area": "1000", "Percentual_Vacancia": "0.1", "Percentual_Inadimplencia": "0", "Percentual_Receitas_FII": "0.2"},
            {"Classe": "Imóveis para renda acabados", "Area": "3000", "Percentual_Vacancia": "0", "Percentual_Inadimplencia": "0.05", "Percentual_Receitas_FII": "0.6"},
            {"Classe": "Imóveis para venda acabados", "Area": "500", "Percentual_Vacancia": "", "Percentual_Inadimplencia": "", "Percentual_Receitas_FII": ""},
        ]
        v = F.vacancia(imoveis)
        self.assertEqual(v, {"vac": 0.025, "vac_rec": 0.025, "inad": 0.0375, "n": 2, "area": 4000})
        self.assertIsNone(F.vacancia([imoveis[2]]))

    def test_setores_sem_os_genericos(self):
        inq = [{"Setor_Atuacao": "E-commerce", "Percentual_Receitas_FII": "0.15"}, {"Setor_Atuacao": "E-commerce", "Percentual_Receitas_FII": "0.05"},
               {"Setor_Atuacao": "Setor2", "Percentual_Receitas_FII": "0.3"}, {"Setor_Atuacao": "logística", "Percentual_Receitas_FII": "0.1"}]
        setores, maior, n = F.setores_inquilinos(inq)
        self.assertEqual(setores, [("E-commerce", 0.2), ("Logística", 0.1)])
        self.assertEqual((maior, n), (0.3, 4))

    def test_carteira_de_credito_e_cotas_de_fundos(self):
        ativos = [{"Tipo": "CRI/CRA", "Emissor": "BARI SECURITIZADORA S.A.", "Valor": "41184249.89", "Data_Vencimento": "2031-05-15"},
                  {"Tipo": "FII", "Emissor": "PATL11 - PÁTRIA LOGÍSTICA FII", "Valor": "10433307"},
                  {"Tipo": "Ações de Sociedades", "Emissor": "SPE X", "Valor": "235160883.29"},
                  {"Tipo": "CRI/CRA", "Emissor": "OPEA", "Valor": "90000000"}]
        credito, fundos = F.carteira_credito(ativos)
        self.assertEqual(credito, [("CRI/CRA", "OPEA", 90000000, None), ("CRI/CRA", "BARI SECURITIZADORA S.A.", 41184250, "2031-05-15")])
        self.assertEqual(fundos, [("PATL11 - PÁTRIA LOGÍSTICA FII", 10433307)])
        # cotas de fundo de caixa e cotas de sociedades (imóveis) não entram em "outros fundos"
        credito, fundos = F.carteira_credito([{"Tipo": "Outras Cotas de FI", "Emissor": "ITAU SOBERANO", "Valor": "5"},
                                              {"Tipo": "Cotas de Sociedades", "Emissor": "SPE Y", "Valor": "7"},
                                              {"Tipo": "LCI/LCA", "Emissor": "CAIXA", "Valor": "3", "Data_Vencimento": "2027-10-20"}])
        self.assertEqual((credito, fundos), ([("LCI/LCA", "CAIXA", 3, "2027-10-20")], []))

    def test_resultado_e_rendimento_por_trimestre(self):
        resultados = {("c", "2026-06-30"): [{"Resultado_Trimestral_Liquido_Financeiro": "300", "Percentual_Resultado_Financeiro_Liquido_Declarado": "1.9"}],
                      ("c", "2026-09-30"): [{"Resultado_Trimestral_Liquido_Financeiro": "330", "Percentual_Resultado_Financeiro_Liquido_Declarado": "0.95"}],
                      ("c", "2026-03-30"): [{"Resultado_Trimestral_Liquido_Financeiro": "1"}],
                      ("c", "2026-03-31"): [{"Resultado_Trimestral_Liquido_Financeiro": "270"}]}
        cotas = {"2026-03": 10, "2026-06": 100, "2026-09": 100}
        ev = [{"data": "2026-04-15", "tipo": "desdobramento", "fator": 10.0}]
        rends = [(f"2026-{m:02d}-28", 9.0 if m < 4 else 1.0, "r", None, "f") for m in range(1, 10)]
        q = F.resultado_trimestres(resultados, cotas, rends, ev)
        self.assertEqual([x[0] for x in q], ["2026-03", "2026-06", "2026-09"])   # 30 e 31/03: vale o 31
        self.assertEqual(q[0], ["2026-03", 270, 10, None, 2.7, 2.7])            # 270 ÷ 10 cotas ÷ 10 (desdobramento depois)
        self.assertEqual(q[2], ["2026-09", 330, 100, 0.95, 3.3, 3.0])
        self.assertEqual(F.payout_semestre(q, date(2026, 12, 14)), (0.9524, "2026-09"))   # 6,00 ÷ 6,30
        self.assertEqual(F.payout_semestre(q, date(2027, 9, 1)), (None, None))             # informe velho

    def test_nome_exato_do_csv(self):
        with tempfile.TemporaryDirectory() as d:
            caminho = Path(d) / "t.zip"
            with zipfile.ZipFile(caminho, "w") as zf:
                for n in ("alienacao_imovel", "imovel", "imovel_renda_acabado_inquilino", "ativo_garantia_rentabilidade", "ativo"):
                    zf.writestr(f"inf_trimestral_fii_{n}_2026.csv", "x")
            with zipfile.ZipFile(caminho) as zf:
                self.assertEqual(F.arquivo(zf, "imovel"), "inf_trimestral_fii_imovel_2026.csv")
                self.assertEqual(F.arquivo(zf, "ativo"), "inf_trimestral_fii_ativo_2026.csv")
                self.assertIsNone(F.arquivo(zf, "terreno"))


class Conferencia(unittest.TestCase):
    def test_b3_contra_o_fundos_net(self):
        hoje = date(2026, 12, 14)
        rends = [("2025-11-28", 1.0, "r", None, "f"),                 # fora da janela
                 ("2026-09-30", 1.17, "r", None, "fb"), ("2026-10-30", 1.17, "r", None, "b"),
                 ("2026-11-30", 1.17, "r", None, "b!", 1.2), ("2026-06-30", 1.1, "r", None, "f")]
        self.assertEqual(F.conferencia_fontes(sorted(rends), hoje),
                         {"n": 4, "iguais": 1, "so_b3": 1, "so_fnet": 1, "diferentes": [["2026-11-30", 1.17, 1.2]]})

    def test_avisos(self):
        hoje = date(2026, 12, 14)
        f = {"ref": "2026-06", "pvp": 0.3, "vac": 0.92, "vac_rec": 0.1, "inad": 133.2, "payout": 1.43, "payout_ref": "2026-09",
             "cotistas": 50, "conf": {"diferentes": [["2026-11-30", 1.17, 1.2]]}, "pico": ("2026-11-30", 2.0, 1.0), "pausa": "2026-08"}
        cods = [a["cod"] for a in F.avisos(f, hoje)]
        self.assertEqual(cods, ["vp_antigo", "preco_metade_vp", "vacancia_alta", "inadimplencia_invalida",
                                "rendimento_acima_resultado", "sem_rendimento_recente", "rendimento_fora_padrao",
                                "menos_100_cotistas", "fontes_diferentes"])
        self.assertEqual(F.avisos({"ref": "2026-10", "pvp": 0.9}, hoje), [])

    def test_vacancia_que_parece_ocupacao(self):
        hoje = date(2026, 12, 14)
        # os imóveis de "vacância" alta somam quase toda a receita: imóvel vago não gera receita, o número é a ocupação
        self.assertEqual(F.avisos({"ref": "2026-10", "vac": 0.918, "vac_rec": 0.9707, "comp": [0.9, 0, 0, 0.1]}, hoje),
                         [{"cod": "vacancia_parece_ocupacao", "v": 0.918, "v_rec": 0.9707}])
        # vacância alta de verdade: os imóveis vagos quase não têm receita (ou nenhuma informada)
        self.assertEqual([a["cod"] for a in F.avisos({"ref": "2026-10", "vac": 0.7, "vac_rec": None}, hoje)], ["vacancia_alta"])
        # fundo de recebíveis com um imóvel que é 3% do ativo: a vacância dele não diz muito do fundo
        self.assertEqual(F.avisos({"ref": "2026-10", "vac": 1.0, "vac_rec": None, "comp": [0.03, 0.92, 0.03, 0.02]}, hoje), [])

    def test_taxa_de_administracao_media_de_12_meses(self):
        tx = lambda v: {"Percentual_Despesas_Taxa_Administracao": v}  # noqa: E731
        mensal = {F.soma_meses("2026-10", -k): tx(0.0006) for k in range(12)}
        mensal["2026-10"] = tx(0.0011)                 # cobrança em dobro no último mês: pesa 1/12, não 12×
        self.assertAlmostEqual(F.taxa_adm_12m(mensal, "2026-10"), round((0.0006 * 11 + 0.0011) / 12 * 12, 6))
        poucos = {"2026-09": tx(0.0005), "2026-10": tx(0.0007), "2026-08": {}}
        self.assertEqual(F.taxa_adm_12m(poucos, "2026-10"), 0.0084)   # menos de 6 meses: o último × 12
        self.assertIsNone(F.taxa_adm_12m({}, None))
        self.assertIsNone(F.taxa_adm_12m({"2026-10": {}}, "2026-10"))

    def test_fundo_que_parou_de_pagar(self):
        hoje = date(2026, 12, 14)
        todo_mes = [(F.fim_do_mes(F.soma_meses("2025-09", i)), 1.0, "r", None, "b") for i in range(12)]   # set/2025 a ago/2026
        self.assertEqual(F.pausa_rendimentos(todo_mes, hoje), "2026-08")
        # pagou até outubro: novembro sem data-com ainda não é pausa (a de novembro pode sair no começo de dezembro)
        ate_out = [(F.fim_do_mes(F.soma_meses("2025-11", i)), 1.0, "r", None, "b") for i in range(12)]
        self.assertIsNone(F.pausa_rendimentos(ate_out, hoje))
        # semestral: não pagava todo mês
        semestral = [("2025-06-30", 6.0, "r", None, "b"), ("2025-12-30", 6.0, "r", None, "b"), ("2026-06-30", 6.0, "r", None, "b")]
        self.assertIsNone(F.pausa_rendimentos(semestral, hoje))
        self.assertIsNone(F.pausa_rendimentos([], hoje))


class SerieMensal(unittest.TestCase):
    def test_valor_patrimonial_na_base_de_hoje_e_sem_erro_de_digitacao(self):
        mensal = {m: {"Valor_Patrimonial_Cotas": v, "Cotas_Emitidas": c, "Patrimonio_Liquido": v * c}
                  for m, v, c in (("2018-01", 1100.0, 10), ("2018-02", 1105.0, 10), ("2018-03", 1102.0, 10), ("2018-04", 110.0, 100),
                                  ("2018-05", 111.0, 100), ("2018-06", 1.11, 100), ("2018-07", 112.0, 100), ("2018-08", 112.5, 100))}
        ev = [{"data": "2018-04-10", "tipo": "desdobramento", "fator": 10.0}]
        s = F.serie_mensal(mensal, "2018-01", "2018-08", ev)
        self.assertEqual(s["vp"], [110.0, 110.5, 110.2, 110.0, 111.0, None, 112.0, 112.5])   # junho: VP digitado errado
        self.assertEqual(s["fora"], ["2018-06"])
        self.assertEqual(s["cotas"][:4], [100, 100, 100, 100])
        self.assertNotIn("dy", s)



@unittest.skipUnless(shutil.which("node"), "Node não instalado")
class ContasDaAba(unittest.TestCase):
    def test_fiis_contas_js(self):
        r = subprocess.run(["node", str(Path(__file__).resolve().parent / "fiis_detalhes_contas.js")], capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr or r.stdout)


if __name__ == "__main__":
    unittest.main()
