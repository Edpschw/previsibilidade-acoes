"""Índice leve das DFPs e dos alertas. Rodar após a auditoria e ao renovar data/dfp/."""
import json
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


def gerar():
    dados = ler("empresas.js")
    indice = ler("dfp/indice.js")
    q = ler("qualidade.js")
    alertas = [a["t"] for a in q["achados"] if a["sev"] == "alta"] if q["gerado_em"] == dados["gerado_em"] else []
    resumo = {}
    for e in dados["empresas"]:
        tk = next((t for t in [e["ticker"], *e["tickers"]] if t in indice["arquivos"]), None)
        if not tk:
            continue
        anos = ler(f"dfp/{tk}.js")["anos"]
        ano = next((a for a in anos if a["exercicio"] == dados["ano_final"]), None)
        if ano and dados["ano_final"] in e["anos"]:
            resumo[e["ticker"]] = destaque(e, ano)
    saida = dict(base=dados["gerado_em"], dfp=indice["gerado_em"], empresas=resumo, alertas=sorted(set(alertas)))
    (DADOS / "destaques.js").write_text("// Gerado por scripts/destaques.py\nwindow.DESTAQUES=" +
        json.dumps(saida, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + ";\n", encoding="utf-8")


if __name__ == "__main__":
    gerar()
