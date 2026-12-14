"""Temporário (só na branch de teste): efeito de contar as linhas iguais da página da B3 como parcelas, em todo o
histórico diário. Compara os proventos de cada ticker antes (arquivos da main) e depois (roda historico.py), e
confere as parcelas novas grandes contra a queda da ação no pregão seguinte à data-com."""
import json
import subprocess
import sys
from collections import Counter, defaultdict
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SAIDA = RAIZ / "data" / "historico"


def ler():
    out = {}
    for arq in sorted(SAIDA.glob("*.js")):
        if arq.stem.startswith("_"):
            continue
        txt = arq.read_text(encoding="utf-8")
        d = json.loads(txt[txt.index("]=") + 2:txt.rindex(";")])
        datas, k = [], 0
        from datetime import date, timedelta
        dia = date.fromisoformat(d["d0"])
        datas.append(dia.isoformat())
        for passo in d["dd"]:
            dia = dia + timedelta(days=passo)
            datas.append(dia.isoformat())
        p, precos = d["p0"], [d["p0"] / d["esc"]]
        for x in d["dp"]:
            p += x
            precos.append(p / d["esc"])
        out[arq.stem] = {"pv": [tuple(x) for x in d["pv"]], "datas": datas, "precos": precos}
    return out


antes = ler()
r = subprocess.run([sys.executable, str(RAIZ / "scripts" / "historico.py")], capture_output=True, text=True)
print("historico.py saiu com", r.returncode)
if r.returncode:
    print((r.stderr or "")[-3000:])
depois = ler()

tot_n, tot_t = 0, Counter()
por_ano = defaultdict(float)
conferir = []
for t in sorted(depois):
    a, d = Counter(antes.get(t, {}).get("pv") or []), Counter(depois[t]["pv"])
    novos, sumidos = d - a, a - d
    if not novos and not sumidos:
        continue
    n_novos = sum(novos.values())
    tot_n += n_novos
    tot_t[t] = n_novos
    soma = sum(x[1] * c for x, c in novos.items())
    print(f"  {t}: +{n_novos} (R$ {soma:.4f} por ação) −{sum(sumidos.values())} | anos {sorted(Counter(x[0][:4] for x in novos.elements()).items())}")
    if sumidos:
        print("     saíram:", list(sumidos.elements())[:5])
    datas, precos = depois[t]["datas"], depois[t]["precos"]
    por_com = defaultdict(float)
    for x, c in novos.items():
        por_com[x[0]] += x[1] * c
    for com, extra in por_com.items():
        i = next((k for k, dd in enumerate(datas) if dd > com), None)
        if i is None or i == 0:
            continue
        p0, p1 = precos[i - 1], precos[i]
        if extra / p0 < 0.01:
            continue
        dia_antes = sum(x[1] for x in antes.get(t, {}).get("pv") or [] if x[0] == com)
        dia_depois = sum(x[1] for x in depois[t]["pv"] if x[0] == com)
        conferir.append((t, com, p0, p1, p0 - p1, dia_antes, dia_depois))
print(f"total: {tot_n} parcelas a mais em {len(tot_t)} tickers")
print("parcelas novas com mais de 1% da cotação: queda no pregão seguinte × proventos do dia antes e depois")
perto = 0
for t, com, p0, p1, queda, a, d in sorted(conferir, key=lambda x: -(x[6] - x[5]) / x[2]):
    melhor = "depois" if abs(queda - d) < abs(queda - a) else "antes"
    perto += melhor == "depois"
    print(f"  {t} {com}: cotação {p0:.2f} → {p1:.2f} (queda {queda:.2f}); proventos antes {a:.4f}, depois {d:.4f} → mais perto: {melhor}")
print(f"mais perto da queda: depois em {perto} de {len(conferir)}")
