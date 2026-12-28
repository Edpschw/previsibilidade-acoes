"""Fechamentos em USD para a carteira. Nenhuma consulta usa dados do investidor."""
import hashlib
import json
import math
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

from historico import compactar_datas

PASTA = Path(__file__).resolve().parents[1] / "data/historico"
INDICE = PASTA / "_mundo.js"
GRUPOS = {
    "eua": "AAPL MSFT NVDA AMZN GOOGL META TSLA BRK-B JPM V MA WMT COST KO PEP MCD DIS NFLX AMD INTC AVGO TSM ASML ARM ORCL CRM ADBE PLTR QCOM IBM CSCO GOOG JNJ LLY ABBV UNH PFE XOM CVX CAT GE GS BAC C NKE SBUX PG HD T VZ UBER COIN MSTR NU MELI PBR VALE",
    "etfusa": "VOO SPY IVV VTI VT VXUS QQQ QQQM SCHD VIG VYM IWM DIA BND AGG TLT SGOV GLD SLV VNQ VEA VWO EFA EEM EWZ XLK XLF XLV SMH SOXX ARKK IBIT ETHA",
    "cripto": "BTC ETH SOL BNB XRP ADA DOGE AVAX LINK LTC BCH DOT XLM TRX UNI AAVE NEAR ATOM ETC HBAR SUI POL USDC USDT DAI",
}
NY = ZoneInfo("America/New_York")


CRIPTO_FONTE = {"UNI":"UNI7083", "SUI":"SUI20947", "POL":"POL28321"}


def codigo(simbolo, grupo):
    return simbolo + "USD" if grupo == "cripto" else ("USA" if len(simbolo)==1 else "US") + simbolo.replace("-", "")


def extrair(r, grupo, agora):
    cripto = grupo == "cripto"
    if r["meta"]["currency"] != "USD":
        raise ValueError("Moeda incorreta")
    zona = timezone.utc if cripto else NY
    def dia(ts):
        return datetime.fromtimestamp(ts, zona).date().isoformat()
    hoje = agora.astimezone(zona)
    limite = hoje.date() - timedelta(days=int(cripto or hoje.hour < 17))
    eventos = {}
    for x in r.get("events", {}).get("splits", {}).values():
        fator = float(x["numerator"]) / float(x["denominator"])
        if not math.isfinite(fator) or fator <= 0:
            raise ValueError("Fator inválido")
        eventos[dia(x["date"])] = fator
    # Close já reflete os splits. Recuperar a base do negócio para que
    # o motor aplique o evento uma única vez sobre a quantidade.
    precos = {}
    for ts, valor in zip(r["timestamp"], r["indicators"]["quote"][0]["close"], strict=True):
        d = dia(ts)
        if d < "2024-01-01" or d > limite.isoformat() or not valor or valor <= 0:
            continue
        bruto = valor * math.prod(f for ex, f in eventos.items() if ex > d)
        p = round(bruto * 1_000_000)
        if p > 0:
            precos[d] = p
    if not precos:
        raise ValueError("Sem preços")
    return precos, eventos


def ler_js(arq):
    return json.loads(arq.read_text(encoding="utf-8").split("=", 1)[1].strip().removesuffix(";"))


def salvar(nome, chave, dados):
    js = "window." + chave + "=" + json.dumps(dados, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + ";\n"
    nome.write_text(js, encoding="utf-8")
    return hashlib.sha256(js.encode()).hexdigest()[:12]


def juntar(antigo, precos, eventos):
    if antigo:
        d = datetime.fromisoformat(antigo["d0"])
        p = antigo["p0"]
        precos.setdefault(d.date().isoformat(), p)
        for dd, dp in zip(antigo["dd"], antigo["dp"], strict=True):
            d += timedelta(days=dd)
            p += dp
            precos.setdefault(d.date().isoformat(), p)
        for ex, fator, *_ in antigo["ev"]:
            eventos.setdefault(ex, fator)
    datas = sorted(precos)
    valores = [precos[d] for d in datas]
    ev = [[d, f, "desdobramento" if f >= 1 else "grupamento", "yahoo"]
          for d, f in sorted(eventos.items()) if datas[0] < d <= datas[-1]]
    return dict(ate=datas[-1], **compactar_datas(datas), p0=valores[0], esc=1000000,
                dp=[b-a for a, b in zip(valores, valores[1:])], ev=ev, pv=None)


def atualizar_sp():
    """Índice de preços, em dólar. Manter a última série válida se a coleta falhar."""
    arq = PASTA / "_sp500.js"
    url = "https://query1.finance.yahoo.com/v8/finance/chart/%5EGSPC?interval=1d&range=5y"
    with urlopen(Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=20) as resp:
        r = json.load(resp)["chart"]["result"][0]
    if r["meta"]["symbol"] != "^GSPC" or r["meta"]["currency"] != "USD":
        raise ValueError("Referência incorreta")
    agora = datetime.now(NY)
    limite = (agora.date() - timedelta(days=int(agora.hour < 17))).isoformat()
    pontos = {}
    for ts, v in zip(r["timestamp"], r["indicators"]["quote"][0]["close"], strict=True):
        d = datetime.fromtimestamp(ts, NY).date().isoformat()
        if d <= limite and v and math.isfinite(v) and v > 0:
            pontos[d] = round(v, 2)
    if len(pontos) < 1000 or (arq.exists() and max(pontos) < ler_js(arq)["ate"]):
        raise ValueError("Histórico insuficiente ou desatualizado")
    if arq.exists():
        anterior = ler_js(arq)
        d = datetime.fromisoformat(anterior["d0"])
        for salto, v in zip([0] + anterior["dd"], anterior["i"], strict=True):
            d += timedelta(days=salto)
            pontos.setdefault(d.date().isoformat(), v)
    datas = sorted(pontos)
    salvar(arq, "SP500", dict(ate=datas[-1], **compactar_datas(datas), i=[pontos[d] for d in datas]))
    print("S&P 500", len(datas), datas[0], datas[-1])


def atualizar():
    try:
        atualizar_sp()
    except Exception as e:
        print(f"::warning::S&P 500: {e}", flush=True)
    agora = datetime.now(timezone.utc)
    meta = {}
    versoes = {}
    for grupo, simbolos in GRUPOS.items():
        arq = PASTA / f"_usd_{grupo}.js"
        series = ler_js(arq) if arq.exists() else {}
        for simbolo in simbolos.split():
            t = codigo(simbolo, grupo)
            anterior = series.get(t)
            curto = anterior and anterior["ate"] >= (agora.date()-timedelta(days=20)).isoformat()
            intervalo = "1mo" if curto and agora.day != 1 else "5y"
            ativo = CRIPTO_FONTE.get(simbolo, simbolo) + "-USD" if grupo == "cripto" else simbolo
            url = f"https://query1.finance.yahoo.com/v8/finance/chart/{ativo}?interval=1d&range={intervalo}&events=splits"
            try:
                with urlopen(Request(url, headers={"User-Agent":"Mozilla/5.0"}), timeout=12) as resp:
                    r = json.load(resp)["chart"]["result"][0]
                if r["meta"]["symbol"] != ativo:
                    raise ValueError("Símbolo divergente")
                precos, eventos = extrair(r, grupo, agora)
                nome = r["meta"].get("shortName") or r["meta"].get("longName") or ativo
                h = juntar(anterior, precos, eventos)
                series[t] = dict(h, t=t, nome=nome, simbolo=simbolo, grupo=grupo)
            except Exception as e:
                print(f"::warning::{ativo}: {e}", flush=True)
            time.sleep(.18)
        if not series:
            raise ValueError(f"Sem séries para {grupo}")
        for t, h in series.items():
            meta[t] = [h["simbolo"], h["nome"], grupo, h["ate"]]
        versoes[grupo] = salvar(arq, "PRECO_USD_"+grupo, series)
        print(grupo, len(series), flush=True)
    salvar(INDICE, "MUNDO", {"ativos":meta, "versoes":versoes})


if __name__ == "__main__":
    atualizar()
