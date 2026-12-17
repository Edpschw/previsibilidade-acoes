"""DY por papel e consolidado. Casos congelados em 15/12/2026 e conferência da base do dia."""

import json
import shutil
import tempfile
import subprocess
import sys
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "scripts"))
import dividendos as D  # noqa: E402
import historico as H  # noqa: E402
import resumo as R  # noqa: E402

FIM = "2026-12-15"


def hist(ticker, preco, pv, ev=(), fim=FIM, inicio="2025-12-15"):
    dias = (date.fromisoformat(fim) - date.fromisoformat(inicio)).days
    return dict(t=ticker, d0=inicio, dd=[dias], p0=round(preco * 100), esc=100, dp=[0], pv=pv, ev=ev)


def soma(tk, h):
    return D.por_papel(tk, dict(data=FIM, preco=h["p0"] / 100), h)


class PorPapel(unittest.TestCase):
    def test_sbsp3_duas_bonificacoes_e_desdobramento(self):
        h = hist("SBSP3", 27.50,
                 [("2025-12-23", 2.64389299), ("2026-03-19", .83342454), ("2026-11-10", .74985577)],
                 [("2025-12-26", 1.02964697), ("2026-03-20", 1.0016098), ("2026-04-29", 5)])
        self.assertAlmostEqual(soma("SBSP3", h) / 27.50, .05196366)

    def test_klbn11_unit_quatro_parcelas_na_data_limite(self):
        pv = [("2025-12-15", .22798586, "dividendo", f"2026-{mes}-15") for mes in ("02", "05", "08", "11")]
        h = hist("KLBN11", 13.60, pv, [("2025-12-18", 1.01)])
        self.assertAlmostEqual(soma("KLBN11", h), 4 * .22798586 / 1.01)

    def test_klbn11_quatro_parcelas_saem_juntas_no_dia_seguinte(self):
        pv = [("2025-12-15", .22798586, "dividendo", f"2026-{mes}-15") for mes in ("02", "05", "08", "11")]
        h = hist("KLBN11", 13.60, pv, [("2025-12-18", 1.01)], fim="2026-12-16")
        self.assertEqual(D.por_papel("KLBN11", {"data": "2026-12-16", "preco": 13.60}, h), 0)

    def test_beef3_janela_pelo_fechamento_nao_pela_execucao(self):
        h = hist("BEEF3", 3.92, [("2025-12-14", 3), ("2025-12-15", .16455196),
                                  ("2026-04-28", .03114733), ("2026-12-16", 2)])
        self.assertAlmostEqual(soma("BEEF3", h) / 3.92, .04992329)
        self.assertEqual(D.inicio_janela("2024-02-29"), "2023-02-28")

    def test_data_com_no_dia_do_evento_e_no_fechamento(self):
        h = hist("TEST3", 10, [("2026-12-14", 1), (FIM, .5)], [(FIM, 2), ("2026-12-16", 2)])
        self.assertEqual(soma("TEST3", h), 1)

    def test_cmig4_preserva_parcelas_de_mesmo_valor(self):
        pv = [("2025-12-22", .14587483)] + [(d, v) for d, v in [
            ("2025-12-23", .11840132), ("2026-03-24", .11500003), ("2026-04-30", .11817794),
            ("2026-06-23", .11020257), ("2026-09-22", .03495670)] for _ in range(2)]
        self.assertAlmostEqual(soma("CMIG4", hist("CMIG4", 11.11, pv)) / 11.11, .10255193)

    def test_fontes_ausentes_ou_vazias(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(H, "CACHE", Path(tmp)), patch.object(H, "SAIDA", Path(tmp)):
            sem_pagina = H.proventos_b3("TEST", None, date.fromisoformat(FIM))
            self.assertIsNone(sem_pagina)
            self.assertIsNone(H.proventos_do_papel({}, sem_pagina, "TEST3", {"TEST"}, None, date.fromisoformat(FIM)))
            for ficha, pagina in (({"cashDividends": []}, sem_pagina), ({}, [])):
                self.assertEqual(H.proventos_do_papel(ficha, pagina, "TEST3", {"TEST"}, None, date.fromisoformat(FIM)), [])
            for provs, esperado in ((None, None), ([], 0)):
                H.escrever("TEST3", {"2025-12-15": 10, FIM: 10}, [], provs, [], date.fromisoformat(FIM))
                js = (Path(tmp) / "TEST3.js").read_text(encoding="utf-8")
                h = json.loads(js.split("]=", 1)[1].strip().rstrip(";"))
                self.assertEqual(soma("TEST3", h), esperado)

    def test_ausencia_nao_e_zero(self):
        h = hist("PETR3", 43.79, [])
        self.assertEqual(soma("PETR3", h), 0)
        self.assertIsNone(soma("PETR4", h))
        self.assertIsNone(soma("PETR3", hist("PETR3", 43.79, [], inicio="2026-01-02")))
        self.assertIsNone(soma("PETR3", hist("PETR3", 43.79, [], fim="2026-12-14")))
        self.assertIsNone(D.por_papel("PETR3", dict(data=FIM, preco=45), h))
        self.assertIsNone(D.por_papel("PETR3", dict(data=FIM, preco=43.79), None))


class Consolidado(unittest.TestCase):
    def test_petr3_petr4_sobre_preco_da_classe_e_consolidado_ponderado(self):
        precos = {"PETR3": 43.79, "PETR4": 39.04}
        e = {"cotacao": {t: dict(data=FIM, preco=p) for t, p in precos.items()},
             "acoes_b3": {"on": 2000, "pn": 1000}}
        D.reconciliar({"cotacoes_em": FIM, "empresas": [e]},
                      lambda t: hist(t, precos[t], [("2026-12-07", 4)]))
        self.assertAlmostEqual(e["dy12m"]["PETR3"], 4 / 43.79)
        self.assertAlmostEqual(e["dy12m"]["PETR4"], 4 / 39.04)
        self.assertEqual(e["proventos_12m"], 12)

    def test_unit_nao_duplica_on_e_pn_e_nao_empresta_dy(self):
        v = {"KLBN3": .2, "KLBN4": .1, "KLBN11": .6}
        e = {"cotacao": {t: dict(data=FIM) for t in v}, "acoes_b3": {"on": 10000, "pn": 40000}}
        self.assertEqual(D.consolidado(e, v, FIM), 6)
        self.assertIsNone(D.consolidado(e, {"KLBN11": .6}, FIM))
        e["cotacao"]["KLBN3"]["data"] = "2026-12-14"
        self.assertIsNone(D.consolidado(e, v, FIM))

    def test_base_publicada_reproduzivel(self):
        dados = R.ler_js(D.BASE)
        antes = [(e["dy12m"], e["proventos_12m"]) for e in dados["empresas"]]
        D.reconciliar(dados)
        self.assertEqual(antes, [(e["dy12m"], e["proventos_12m"]) for e in dados["empresas"]])

    @unittest.skipUnless(shutil.which("node"), "Node não instalado")
    def test_mesma_classe_na_ficha_e_no_simulador(self):
        r = subprocess.run(["node", str(RAIZ / "tests" / "dy_contas.js")], capture_output=True, text=True, timeout=30)
        self.assertEqual(r.returncode, 0, r.stderr or r.stdout)


if __name__ == "__main__":
    unittest.main()
