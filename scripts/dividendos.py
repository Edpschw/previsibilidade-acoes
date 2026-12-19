"""Reconcilia o DY de data-com com o histórico do papel, na base do fechamento.

    python3 scripts/dividendos.py   # só os arquivos locais, sem baixar dados

A rotina diária passa primeiro pela base já disponível e de novo após gerar os
históricos. Não publica um DY antigo junto com um preço novo. Ver docs/dy.md.
"""

import json
import math
from datetime import date, timedelta
from pathlib import Path

from resumo import ler_hist

BASE = Path(__file__).resolve().parent.parent / "data" / "empresas.js"


def inicio_janela(fim):
    """Mesmo dia do ano anterior, ou 28/2 quando a referência é 29/2."""
    d = date.fromisoformat(fim)
    if d.month == 2 and d.day == 29:
        d = d.replace(day=28)
    return d.replace(year=d.year - 1).isoformat()


def por_papel(ticker, cotacao, h):
    """R$ brutos por ação na base da cotação. None significa que não dá para conferir."""
    if not h or h.get("t") != ticker or h.get("pv") is None or h.get("ev") is None:
        return None
    fim = cotacao["data"]
    inicio = inicio_janela(fim)
    ultima = date.fromisoformat(h["d0"]) + timedelta(days=sum(h["dd"]))
    fechamento = (h["p0"] + sum(h["dp"])) / h["esc"]
    if (ultima.isoformat() != fim or h["d0"] > inicio or fechamento <= 0
            or not math.isclose(fechamento, cotacao["preco"], abs_tol=1e-8)):
        return None

    # A data do evento é a primeira na base nova. A data-com no próprio
    # desdobramento já usa a quantidade nova. Parcelas distintas contam todas.
    eventos = [(d, f) for d, f, *_ in h["ev"] if inicio < d <= fim]
    if any(f <= 0 for _, f in eventos):
        return None
    return math.fsum(valor / math.prod(f for d, f in eventos if com < d)
                     for com, valor, *_ in h["pv"] if inicio <= com <= fim and valor > 0)


def consolidado(e, valores, pregao):
    """R$ mil sobre ações em circulação. Somar a unit e seus componentes duplicaria o provento."""
    acoes = e.get("acoes_b3")
    if not acoes:
        return None
    total = 0
    for classe, codigos in (("on", ("3",)), ("pn", ("4", "5", "6", "7", "8"))):
        if not acoes[classe]:
            continue
        papeis = [t for t in e["cotacao"] if t[4:] in codigos]
        # A B3 só fornece a quantidade total de PN. Não presumir o provento de
        # outra classe nem usar o maior DY se houver mais de uma série.
        if not papeis or any(t not in valores or e["cotacao"][t]["data"] != pregao for t in papeis):
            return None
        taxas = {valores[t] for t in papeis}
        if len(taxas) != 1:
            return None
        total += acoes[classe] * taxas.pop()
    return round(total / 1000)


def reconciliar(dados, ler=ler_hist):
    """Preenche somente as duas chaves existentes no retrato do Postgres."""
    for e in dados["empresas"]:
        valores = {}
        for t, c in e["cotacao"].items():
            soma = por_papel(t, c, ler(t))
            if soma is not None:
                valores[t] = soma
        e["dy12m"] = {t: round(v / e["cotacao"][t]["preco"], 8) for t, v in valores.items()}
        e["proventos_12m"] = consolidado(e, valores, dados["cotacoes_em"])


def gravar(dados, caminho=BASE):
    reconciliar(dados)
    js = json.dumps(dados, ensure_ascii=False, separators=(",", ":"))
    caminho.write_text(f"// Gerado por scripts/processar.py — não edite à mão.\nwindow.DADOS = {js};\n", encoding="utf-8")


if __name__ == "__main__":
    from resumo import ler_js
    gravar(ler_js(BASE))
