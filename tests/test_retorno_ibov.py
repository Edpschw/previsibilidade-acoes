"""Cobertura e proteção da atualização diária do Ibovespa."""
import json
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch

from scripts import retorno_ibov as ibov


class RetornoIbov(unittest.TestCase):
    def test_grade_b3(self):
        linhas = [dict(day=d, **{f"rateValue{m}": None for m in range(1, 13)})
                  for d in range(1, 32)]
        linhas[1]["rateValue1"] = "125.345,67"
        dados = lambda: json.dumps({"results": linhas})
        self.assertEqual(ibov.interpretar(2026, dados()), {date(2026, 1, 2): 12534567})
        for invalido in ("0,00", "12.34,56", "erro"):
            linhas[1]["rateValue1"] = invalido
            with self.assertRaises(ValueError):
                ibov.interpretar(2026, dados())
        linhas.pop()
        with self.assertRaises(ValueError):
            ibov.interpretar(2026, dados())

    def test_virada_do_ano(self):
        dias = [date(2025, 12, 30), date(2026, 1, 2)]
        s = ibov.serie(dias, dict(zip(dias, [10000, 10125])))
        self.assertEqual(s["dd"], [3])
        self.assertEqual(s["i"], [1, 1.0125])

    def test_preserva_arquivo_com_lacuna_ou_falha(self):
        dias = [date(2026, 1, 2), date(2026, 1, 5)]
        with tempfile.TemporaryDirectory() as temp, patch.object(ibov, "calendario", return_value=dias):
            pasta = Path(temp)
            arq = pasta / "_ibov.js"
            anterior = 'window.IBOV={"d0":"2026-01-02","ate":"2026-01-02","dd":[],"i":[1]};'
            arq.write_text(anterior)
            with patch.object(ibov, "baixar", return_value=({dias[0]: 100}, b"")):
                with self.assertRaises(ValueError):
                    ibov.atualizar(pasta, pasta)
            with patch.object(ibov, "baixar", side_effect=TimeoutError()):
                with self.assertRaises(TimeoutError):
                    ibov.atualizar(pasta, pasta)
            self.assertEqual(arq.read_text(), anterior)
