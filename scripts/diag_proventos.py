"""Temporário (só na branch de teste, não vai para a main): o que a ficha e a página de eventos da B3 trazem
de proventos repetidos, a raiz do ISIN da Axia e o efeito da correção das parcelas iguais no histórico diário."""
import json
import re
import subprocess
import sys
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "scripts"))
import processar as P  # noqa: E402
import historico as H  # noqa: E402

hoje = date.today()
SAIDA = RAIZ / "data" / "historico"


def ler_pv():
    out = {}
    for arq in sorted(SAIDA.glob("*.js")):
        if arq.stem.startswith("_"):
            continue
        txt = arq.read_text(encoding="utf-8")
        d = json.loads(txt[txt.index("]=") + 2:txt.rindex(";")])
        out[arq.stem] = {"pv": [tuple(x) for x in d["pv"]], "cod": d.get("cod")}
    return out


def curto(x, campos):
    return {k: x.get(k) for k in campos if x.get(k) not in (None, "")}


antes = ler_pv()
base = H.ler_base()
empresas = base["empresas"]
raizes = sorted({t[:4] for e in empresas for t in e["tickers"]})

print("=" * 30, "A. Fichas da B3 (cashDividends)")
sups = P.carregar_suplementos(set(raizes) | {"ELET", "AXIA"}, False)
print("fichas carregadas:", len(sups), "| AXIA:", "AXIA" in sups, "| ELET:", "ELET" in sups)
CAMPOS = ["isinCode", "assetIssued", "label", "rate", "lastDatePrior", "paymentDate", "approvedOn", "relatedTo", "remarks"]
for raiz in ["PETR", "AXIA", "ELET"]:
    cd = (sups.get(raiz) or {}).get("cashDividends") or []
    print(f"-- {raiz}: {len(cd)} itens; campos {sorted(cd[0]) if cd else '-'}")
    for x in cd:
        com = P.data_br(x.get("lastDatePrior"))
        if com and com >= date(2025, 6, 1):
            print("  ", json.dumps(curto(x, CAMPOS), ensure_ascii=False))

grupos = defaultdict(list)
for raiz, s in sups.items():
    for x in s.get("cashDividends") or []:
        isin = x.get("isinCode") or x.get("assetIssued") or ""
        grupos[(raiz, isin, x.get("lastDatePrior"), (x.get("label") or "").strip().upper(), x.get("rate"))].append(x)
iguais_mesmo_pag, iguais_outro_pag = [], []
for k, v in grupos.items():
    if len(v) < 2:
        continue
    pags = [x.get("paymentDate") for x in v]
    (iguais_mesmo_pag if len(set(pags)) == 1 else iguais_outro_pag).append((k, v))
print(f"grupos repetidos (mesmo ISIN, data-com, tipo e valor): {len(iguais_mesmo_pag)} com o mesmo pagamento, "
      f"{len(iguais_outro_pag)} com pagamentos diferentes")
for rot, lista in (("MESMO pagamento", iguais_mesmo_pag), ("pagamentos DIFERENTES", iguais_outro_pag)):
    for k, v in lista[:25]:
        print(f"  [{rot}] {k[0]} {k[1]} com {k[2]} {k[3]} {k[4]}:",
              json.dumps([curto(x, ["paymentDate", "approvedOn", "relatedTo", "remarks"]) for x in v], ensure_ascii=False))
    if len(lista) > 25:
        print(f"  … mais {len(lista) - 25}")

# raízes de ISIN diferentes do código de negociação, por ficha
for raiz, s in sorted(sups.items()):
    outras = sorted({(x.get("isinCode") or x.get("assetIssued") or "")[2:6] for x in s.get("cashDividends") or []} - {raiz})
    if outras:
        print(f"  ficha {raiz}: ISIN com raiz {outras}")

print("=" * 30, "B. Página de eventos corporativos (histórico)")
nomes = {r.get("issuingCompany"): (r.get("tradingName") or "").strip() for r in P.carregar_empresas_b3(False)}
print("nome de pregão AXIA:", nomes.get("AXIA"), "| ELET:", nomes.get("ELET"))
paginas = {r: H.proventos_b3(r, nomes.get(r), hoje) for r in raizes}
amostra = next((v[0] for v in paginas.values() if v), None)
print("campos da página:", sorted(amostra) if amostra else "-")
for raiz in ["PETR", "AXIA"]:
    itens = paginas.get(raiz) or []
    print(f"-- {raiz}: {len(itens)} itens")
    for x in itens:
        com = P.data_br(H._campo(x, "lastDatePriorEx", "lastDatePrior", "dateLastPrior"))
        if com and (com >= date(2025, 6, 1) or (raiz == "PETR" and date(2024, 1, 1) <= com <= date(2024, 12, 31))):
            print("  ", json.dumps(x, ensure_ascii=False))
pg = defaultdict(list)
for raiz, itens in paginas.items():
    for x in itens:
        k = (raiz, H._campo(x, "typeStock", "stockType", "classStock"), H._campo(x, "lastDatePriorEx", "lastDatePrior", "dateLastPrior"),
             H._campo(x, "corporateAction", "label", "typeEvent"), H._campo(x, "valueCash", "rate", "value"))
        pg[k].append(x)
rep = [(k, v) for k, v in pg.items() if len(v) > 1]
print(f"grupos repetidos na página (classe, data-com, tipo, valor): {len(rep)}")
for k, v in rep[:30]:
    dif = sorted({c for c in set().union(*v) if len({json.dumps(x.get(c), ensure_ascii=False) for x in v}) > 1})
    print(f"  {k}: {len(v)} linhas; campos que mudam: {dif or 'nenhum'}",
          json.dumps([{c: x.get(c) for c in dif} for x in v], ensure_ascii=False)[:400])

print("=" * 30, "C. Proventos de 12 meses do processar (card de DY)")
def p12_atual(sup, tickers):
    return P.proventos_12m(sup, tickers, hoje)

def p12_sem_repetidos(sup, tickers):
    out = {}
    for t in tickers:
        m = re.match(r"\d+", t[4:])
        esp = P.ISIN_ESPECIE.get(m.group(0) if m else "")
        if not esp:
            continue
        vistos, total = set(), 0.0
        for x in sup.get("cashDividends") or []:
            dc = P.data_br(x.get("lastDatePrior"))
            isin = x.get("isinCode") or x.get("assetIssued") or ""
            if dc and 0 <= (hoje - dc).days <= 365 and isin[6:].startswith(esp):
                k = (isin, dc, (x.get("label") or "").strip().upper(), x.get("rate"), x.get("paymentDate"))
                if k in vistos:
                    continue
                vistos.add(k)
                total += P.num_br(x.get("rate"))
        out[t] = total
    return out

mud = 0
for e in empresas:
    sup = sups.get(e["tickers"][0][:4]) or {}
    a, b = p12_atual(sup, e["tickers"]), p12_sem_repetidos(sup, e["tickers"])
    for t in e["tickers"]:
        if abs((a.get(t) or 0) - (b.get(t) or 0)) > 1e-9:
            mud += 1
            print(f"  {t}: hoje {a.get(t):.6f} → sem repetidos e qualquer raiz {b.get(t):.6f}")
print("tickers com mudança:", mud)

print("=" * 30, "D. Histórico diário com a correção (roda scripts/historico.py)")
r = subprocess.run([sys.executable, str(RAIZ / "scripts" / "historico.py")], capture_output=True, text=True)
print("historico.py saiu com", r.returncode)
print("\n".join((r.stdout or "").splitlines()[-25:]))
if r.returncode:
    print((r.stderr or "")[-3000:])
depois = ler_pv()
total_novos = total_sumidos = 0
for t in sorted(set(antes) | set(depois)):
    a, d = set(antes.get(t, {}).get("pv") or []), set(depois.get(t, {}).get("pv") or [])
    novos, sumidos = sorted(d - a), sorted(a - d)
    # mesma data-com, tipo e valor com outra data de pagamento não conta como mudança de valor
    if not novos and not sumidos:
        continue
    total_novos += len(novos)
    total_sumidos += len(sumidos)
    soma = lambda xs: sum(x[1] for x in xs)
    print(f"  {t}: +{len(novos)} (R$ {soma(novos):.4f}) −{len(sumidos)} (R$ {soma(sumidos):.4f})"
          f" | novos {novos[:6]}{' …' if len(novos) > 6 else ''} | sumidos {sumidos[:4]}{' …' if len(sumidos) > 4 else ''}")
print(f"total: {total_novos} proventos novos, {total_sumidos} que saíram")
