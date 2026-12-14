"""Temporário (só na branch de teste): linhas repetidas da página de eventos corporativos da B3, para decidir se são
parcelas (contam todas) ou repetição (conta uma). Compara com a ficha onde as duas existem."""
import json
import sys
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "scripts"))
import processar as P  # noqa: E402
import historico as H  # noqa: E402

hoje = date.today()
base = H.ler_base()
raizes = sorted({t[:4] for e in base["empresas"] for t in e["tickers"]})
nomes = {r.get("issuingCompany"): (r.get("tradingName") or "").strip() for r in P.carregar_empresas_b3(False)}
paginas = {r: H.proventos_b3(r, nomes.get(r), hoje) for r in raizes}
sups = P.carregar_suplementos(set(raizes), False)

# parcelas da ficha por (raiz, espécie do ISIN, data-com, tipo, valor)
ESP = {"ACNOR": "ON", "ACNPR": "PN", "ACNPA": "PNA", "ACNPB": "PNB", "ACNPC": "PNC", "CDAM": "UNT"}
ficha = Counter()
ini_ficha = {}
for raiz, s in sups.items():
    for x in s.get("cashDividends") or []:
        isin = x.get("isinCode") or x.get("assetIssued") or ""
        cls = next((v for k, v in ESP.items() if isin[6:].startswith(k)), "?")
        ficha[(raiz, cls, x.get("lastDatePrior"), (x.get("label") or "").strip().upper(), round(P.num_br(x.get("rate")), 8))] += 1
        com = P.data_br(x.get("lastDatePrior"))
        if com:
            ini_ficha[raiz] = min(ini_ficha.get(raiz, com), com)

grupos = defaultdict(list)
for raiz, itens in paginas.items():
    for x in itens:
        cls = (H._campo(x, "typeStock", "stockType", "classStock") or "").strip().upper()
        com = H._campo(x, "lastDatePriorEx", "lastDatePrior", "dateLastPrior")
        tipo = (H._campo(x, "corporateAction", "label", "typeEvent") or "").strip().upper()
        por = P.num_br(H._campo(x, "quotedPerShares", "quotedPerShare")) or 1
        valor = round(P.num_br(H._campo(x, "valueCash", "rate", "value")) / por, 8)
        grupos[(raiz, cls, com, tipo, valor)].append(P.num_br(x.get("closingPricePriorExDate")))

rep = [(k, v) for k, v in grupos.items() if len(v) > 1 and k[3] in H.TIPOS_DINHEIRO]
print(f"grupos repetidos (só proventos em dinheiro): {len(rep)}; por número de linhas: {sorted(Counter(len(v) for _, v in rep).items())}")
print("por empresa:", sorted(Counter(k[0] for k, _ in rep).items(), key=lambda x: -x[1]))
print("por ano:", sorted(Counter((P.data_br(k[2]) or date(1900, 1, 1)).year for k, _ in rep).items()))

# na janela da ficha: a ficha tem o mesmo número de parcelas?
bate = difere = 0
for k, v in rep:
    n_ficha = ficha.get(k)
    if n_ficha:
        if n_ficha == len(v):
            bate += 1
        else:
            difere += 1
            print("  ficha diferente:", k, "página", len(v), "ficha", n_ficha)
print(f"na janela da ficha: {bate} grupos com o mesmo número de parcelas, {difere} diferentes")

linhas = []
for k, v in rep:
    fech = max(v) if v else 0
    soma = k[4] * len(v)
    linhas.append((soma / fech if fech else 0, k, len(v), fech))
linhas.sort(key=lambda x: -x[0])
print("maiores somas em % da cotação (grupo inteiro):")
for pct, k, n, fech in linhas[:40]:
    print(f"  {pct * 100:6.2f}%  {k[0]} {k[1]} com {k[2]} {k[3]} {k[4]} × {n} (cotação {fech})")
print("todos os grupos fora da janela da ficha (amostra por empresa):")
vistos = Counter()
for pct, k, n, fech in sorted(linhas, key=lambda x: (x[1][0], x[1][2])):
    if ficha.get(k):
        continue
    vistos[k[0]] += 1
    if vistos[k[0]] <= 4:
        print(f"  {k[0]} {k[1]} com {k[2]} {k[3]} {k[4]} × {n} ({pct * 100:.2f}% da cotação)")
