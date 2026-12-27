"""Série de rentabilidade do Ibovespa para o gráfico da Carteira."""
import base64
import json
import re
import time
import urllib.request
from datetime import date, timedelta
from pathlib import Path

FONTE = "https://sistemaswebb3-listados.b3.com.br/indexStatisticsProxy/IndexCall/GetPortfolioDay/"
RAIZ = Path(__file__).resolve().parent
SAIDA = RAIZ.parent / "data" / "historico"


def interpretar(ano, dados):
    """A B3 organiza os dias nas linhas e os meses nas colunas."""
    linhas = json.loads(dados)["results"]
    if len(linhas) != 31 or {x["day"] for x in linhas} != set(range(1, 32)):
        raise ValueError(f"Grade incompleta de {ano}")
    pontos = {}
    for linha in linhas:
        for mes in range(1, 13):
            valor = linha[f"rateValue{mes}"]
            if valor is None:
                continue
            if not re.fullmatch(r"(?:[0-9]{1,3}(?:\.[0-9]{3})*|[0-9]+),[0-9]{2}", valor):
                raise ValueError(f"Formato de fechamento inesperado em {ano}")
            dia = date(ano, mes, linha["day"])
            centesimos = int(valor.replace(".", "").replace(",", ""))
            if centesimos <= 0 or dia.weekday() >= 5:
                raise ValueError(f"Fechamento inválido em {dia}")
            pontos[dia] = centesimos
    return pontos


def baixar(ano):
    filtro = dict(index="IBOVESPA", language="pt-br", year=str(ano))
    chave = base64.b64encode(json.dumps(filtro, separators=(",", ":")).encode()).decode()
    for tentativa in range(3):
        try:
            with urllib.request.urlopen(FONTE + chave, timeout=20) as resposta:
                dados = resposta.read()
            return interpretar(ano, dados), dados
        except (OSError, ValueError, KeyError, TypeError):
            if tentativa == 2:
                raise
            time.sleep(2 ** tentativa)


def calendario(pasta):
    # Exige dois negócios entre três papéis líquidos para confirmar o pregão.
    contagem = {}
    for ticker in ("PETR4", "VALE3", "ITUB4"):
        texto = (pasta / f"{ticker}.js").read_text(encoding="utf-8")
        serie = json.loads(texto.split("]=", 1)[1].strip().rstrip(";"))
        dia = date.fromisoformat(serie["d0"])
        for delta in [0, *serie["dd"]]:
            dia += timedelta(days=delta)
            contagem[dia] = contagem.get(dia, 0) + 1
    return sorted(d for d, n in contagem.items() if n >= 2)


def serie(dias, pontos):
    faltam = set(dias) - pontos.keys()
    if faltam:
        raise ValueError(f"Ibovespa sem fechamento em {min(faltam)} ({len(faltam)} lacunas)")
    base = pontos[dias[0]]
    return dict(d0=str(dias[0]), ate=str(dias[-1]),
                dd=[(b-a).days for a, b in zip(dias, dias[1:])],
                i=[round(pontos[d] / base, 10) for d in dias])


def atualizar(pasta=SAIDA, cache=RAIZ / "sources" / "ibov"):
    dias = calendario(pasta)
    destino = pasta / "_ibov.js"
    if destino.exists():
        anterior = json.loads(destino.read_text(encoding="utf-8").split("window.IBOV=")[1].strip().rstrip(";"))
        dia = date.fromisoformat(anterior["d0"])
        atuais = set(dias)
        for delta in [0, *anterior["dd"]]:
            dia += timedelta(days=delta)
            if dia not in atuais:
                raise ValueError(f"O calendário perdeu o pregão de {dia}")
        if anterior["ate"] > str(dias[-1]):
            raise ValueError("O calendário de pregões encolheu")
    pontos = {}
    cache.mkdir(parents=True, exist_ok=True)
    for ano in range(dias[0].year, dias[-1].year + 1):
        arq = cache / f"{ano}.json"
        ano_fechado = ano < dias[-1].year
        if ano_fechado and arq.exists():
            try:
                valores = interpretar(ano, arq.read_bytes())
                if all(d in valores for d in dias if d.year == ano):
                    pontos.update(valores)
                    continue
            except (ValueError, KeyError, TypeError):
                pass
        valores, dados = baixar(ano)
        if ano_fechado and all(d in valores for d in dias if d.year == ano):
            arq.write_bytes(dados)
        pontos.update(valores)
    retorno = serie(dias, pontos)
    texto = json.dumps(retorno, separators=(",", ":"))
    tmp = destino.with_suffix(".tmp")
    tmp.write_text(f"// Rentabilidade acumulada, base 1. Fonte: B3. Gerado por retorno_ibov.py.\nwindow.IBOV={texto};\n", encoding="utf-8")
    tmp.replace(destino)
    print(f"Ibovespa: {len(dias)} pregões de {dias[0]} até {dias[-1]}")


if __name__ == "__main__":
    atualizar()
