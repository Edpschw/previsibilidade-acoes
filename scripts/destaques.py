"""Índice leve de fechamento, DFPs e alertas. Rodar após a auditoria e ao renovar data/dfp/."""
import json
import math
from datetime import date
from pathlib import Path

DADOS = Path(__file__).resolve().parents[1] / "data"


def ler(nome):
    linha = (DADOS / nome).read_text(encoding="utf-8").split("\n", 1)[1]
    return json.loads(linha[linha.index('{"'):].strip().rstrip(";"))


def situacao(e, ano):
    """Mesma regra de dfp.js. O limite cobre uma unidade de arredondamento da série em R$ mil."""
    ex = ano["exercicio"]
    lucro = (ano.get("lucro") or {}).get("valor")
    referencia = e["series"]["lucro_controladora"][e["anos"].index(ex)] if ex in e["anos"] else None
    revisao = lucro is None or referencia is None or abs(lucro - referencia * 1000) > 1000
    parcial = bool(ano.get("pendentes") or ano.get("itens_usd"))
    return revisao, parcial


def destaque(e, ano):
    """Ambos os P/L usam preço e lucro do mesmo exercício em reais, nunca o lucro de 12 meses."""
    ex = ano["exercicio"]
    revisao, parcial = situacao(e, ano)
    vm = e["series"]["valor_mercado"][e["anos"].index(ex)] if not revisao else None
    lucro = None if revisao else ano["lucro"]["valor"]
    ajustado = None if revisao or parcial else ano.get("lucro_ajustado")

    def pl(valor):
        return round(vm * 1000 / valor, 4) if vm and vm > 0 and valor else None

    return dict(ano=ex, lucro=lucro, ajustado=ajustado,
                estimado=ajustado is not None and bool(ano.get("ajustado_estimado")),
                revisao=revisao, parcial=parcial, itens=len(ano["nao_recorrentes"]),
                pl=pl(lucro), plAjustado=pl(ajustado))


def fechamento(dados, qualidade, ler_hist=None):
    """Variações de preço, sem reinvestimento. Só comparar os mesmos dois pregões da B3."""
    # resumo.py usa o cabeçalho de gerar_paginas.py, que também importa destaques.
    if __package__:
        from . import resumo as R
    else:
        import resumo as R
    ler_hist = ler_hist or R.ler_hist
    qualidade = qualidade or {}
    auditado = all(dados.get(k) and dados[k] == qualidade.get(k) for k in ("gerado_em", "cotacoes_em"))
    conferidas = sorted({q["t"] for q in qualidade.get("empresas", [])
                         if q.get("alta") == 0 and q.get("media") == 0}) if auditado else []
    resultado = dict(data=dados.get("cotacoes_em"), anterior=None, ptax=None, ptaxAnterior=None,
                     auditado=auditado, conferidas=conferidas, variacoes={})
    if not resultado["data"]:
        return resultado

    fim = date.fromisoformat(resultado["data"])
    base, inicio, _ = R.periodo(fim, "dia")
    ptax = (ler_hist("_indices") or {}).get("ptax")
    taxas = {dia: taxa for dia, taxa in zip(R.datas(ptax), ptax["v"]) if taxa and taxa > 0} if ptax else {}
    resultado["ptax"] = taxas.get(fim)

    # Um papel pode ter ficado sem negócios no último pregão. A referência comum
    # vem da data mais recente observada antes de fim, inclusive nas séries atrasadas.
    anterior = None
    movimentos = {}
    for e in dados["empresas"]:
        tk = e["ticker"]
        h = ler_hist(tk)
        if not h or h.get("t") != tk or not h.get("esc") or len(h["dp"]) != len(h["dd"]):
            continue
        ultimo = R.no_dia(R.datas(h), R.precos(h), base)
        if ultimo and (anterior is None or ultimo[0] > anterior):
            anterior = ultimo[0]
        cot = e["cotacao"].get(tk)
        if not cot or cot["data"] != resultado["data"] or not cot.get("preco") or cot["preco"] <= 0:
            continue
        if h.get("ev") is None or not ultimo or ultimo[1] <= 0:
            continue
        v = R.variacao(h, base, fim, inicio)
        if v and v["var"] > -1 and math.isclose(v["ate"][1], cot["preco"], abs_tol=1e-8):
            movimentos[tk] = v
    if anterior is None:
        return resultado

    resultado["anterior"] = anterior.isoformat()
    resultado["ptaxAnterior"] = taxas.get(anterior)
    for tk, v in movimentos.items():
        if v["de"][0] != anterior:
            continue
        brl = v["var"]
        usd = (1 + brl) * taxas[anterior] / taxas[fim] - 1 if anterior in taxas and fim in taxas else None
        resultado["variacoes"][tk] = dict(brl=round(brl, 6), usd=round(usd, 6) if usd is not None else None)
    return resultado


def gerar():
    dados = ler("empresas.js")
    indice = ler("dfp/indice.js")
    q = ler("qualidade.js") if (DADOS / "qualidade.js").exists() else {}
    dia = fechamento(dados, q)
    alertas = [a["t"] for a in q["achados"] if a["sev"] == "alta"] if dia["auditado"] else []
    resumo = {}
    for e in dados["empresas"]:
        tk = next((t for t in [e["ticker"], *e["tickers"]] if t in indice["arquivos"]), None)
        if not tk:
            continue
        anos = ler(f"dfp/{tk}.js")["anos"]
        ano = next((a for a in anos if a["exercicio"] == dados["ano_final"]), None)
        if ano and dados["ano_final"] in e["anos"]:
            resumo[e["ticker"]] = destaque(e, ano)
    saida = dict(base=dados["gerado_em"], dfp=indice["gerado_em"], empresas=resumo,
                 alertas=sorted(set(alertas)), fechamento=dia)
    (DADOS / "destaques.js").write_text("// Gerado por scripts/destaques.py\nwindow.DESTAQUES=" +
        json.dumps(saida, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + ";\n", encoding="utf-8")


if __name__ == "__main__":
    gerar()
