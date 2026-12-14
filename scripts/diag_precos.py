"""Temporário (branch de teste): compara a base gerada sem (processar da main) e com os fins de ano
dos códigos antigos da mesma ação, e a auditoria de qualidade das duas. Não grava nada fora do runner."""
import base64
import gzip
import json


def ler(caminho):
    txt = open(caminho, encoding="utf-8").read()
    i = txt.index("window.")
    return json.loads(txt[txt.index("=", i) + 1:txt.rindex(";")])


A, B = ler("/tmp/antes.js"), ler("/tmp/depois.js")
ea = {e["cnpj"]: e for e in A["empresas"]}
eb = {e["cnpj"]: e for e in B["empresas"]}
print("empresas:", len(ea), len(eb), "só antes:", sorted(set(ea) - set(eb)), "só depois:", sorted(set(eb) - set(ea)))
print("topo diferente:", [k for k in A if k not in ("empresas", "gerado_em") and A[k] != B.get(k)])
mudaram = []
for c in sorted(set(ea) & set(eb), key=lambda c: eb[c]["ticker"]):
    a, b = ea[c], eb[c]
    campos = [k for k in sorted(set(a) | set(b)) if a.get(k) != b.get(k)]
    if not campos:
        continue
    mudaram.append(c)
    anos = b["anos"]
    series = [k for k in sorted(b["series"]) if a["series"].get(k) != b["series"].get(k)]
    print(f"\n== {b['ticker']} ({b['nome'][:45]}): campos {campos}; séries {series}")
    for t in b["precos_ano"]:
        pa, pb = a["precos_ano"].get(t, [None] * len(anos)), b["precos_ano"][t]
        novos = [(anos[i], pb[i]) for i in range(len(anos)) if pa[i] != pb[i]]
        if novos:
            print(f"  preços {t}: " + ", ".join(f"{y}={p}" for y, p in novos))
        mud = [(anos[i], pa[i], pb[i]) for i in range(len(anos)) if pa[i] is not None and pa[i] != pb[i]]
        if mud:
            print("  !! PREÇO QUE EXISTIA MUDOU:", mud)
    for k in series:
        va, vb = a["series"][k], b["series"][k]
        if isinstance(va, list) and isinstance(vb, list) and len(va) == len(vb) == len(anos):
            print(f"  série {k}: " + ", ".join(f"{anos[i]}: {va[i]} → {vb[i]}" for i in range(len(anos)) if va[i] != vb[i]))
        else:
            print(f"  série {k}: {va} → {vb}")
    if a.get("eventos_acoes") != b.get("eventos_acoes"):
        print("  eventos antes :", a.get("eventos_acoes"))
        print("  eventos depois:", b.get("eventos_acoes"))
    s = b["series"]
    linhas = []
    for i, y in enumerate(anos):
        vm, lc, pl = s["valor_mercado"][i], s["lucro_controladora"][i], s["pl_controladora"][i]
        if vm:
            linhas.append(f"{y}: vm {vm / 1e6:.1f} bi" + (f" P/L {vm / lc:.1f}" if lc else "") + (f" P/VP {vm / pl:.2f}" if pl else ""))
    print("  depois: " + " | ".join(linhas))
    for k in [k for k in campos if k not in ("precos_ano", "series", "eventos_acoes")]:
        print(f"  {k}: {str(a.get(k))[:400]} → {str(b.get(k))[:400]}")

print(f"\n{len(mudaram)} empresas mudaram: {', '.join(eb[c]['ticker'] for c in mudaram)}")

# auditoria e cruzamentos de qualidade, com o mesmo histórico diário nas duas
qa, qb = ler("/tmp/q_antes.js"), ler("/tmp/q_depois.js")
print("\nqualidade antes :", qa["resumo"])
print("qualidade depois:", qb["resumo"])
ca = {c["id"]: c for c in qa["checagens"]}
for c in qb["checagens"]:
    x = ca.get(c["id"], {})
    if (x.get("testados"), x.get("ok")) != (c["testados"], c["ok"]):
        print(f"  cruzamento {c['id']}: {x.get('ok')}/{x.get('testados')} → {c['ok']}/{c['testados']}")
for emp in sorted(set(qa["casos"]) | set(qb["casos"])):
    cb, cA = qb["casos"].get(emp, {}), qa["casos"].get(emp, {})
    for cid in sorted(set(cb) | set(cA)):
        lb, la = cb.get(cid, []), cA.get(cid, [])
        fb, fa = [x for x in lb if not x[0]], [x for x in la if not x[0]]
        if fb != fa:
            print(f"  falhas {emp} {cid}: {fa} → {fb}")
        if cid == "preco_ano_hist" and len(lb) != len(la):
            novos = [x for x in lb if x not in la]
            print(f"  preco_ano_hist {emp}: {len(la)} → {len(lb)} casos; novos: {novos}")
aa = {(x["ticker"], x["sev"], x["regra"], x["msg"]) for x in json.load(open("/tmp/a_antes.json", encoding="utf-8"))}
ab = {(x["ticker"], x["sev"], x["regra"], x["msg"]) for x in json.load(open("/tmp/a_depois.json", encoding="utf-8"))}
print("\nachados só antes :", sorted(aa - ab))
print("achados só depois:", sorted(ab - aa))

blob = base64.b64encode(gzip.compress(json.dumps([eb[c] for c in mudaram], ensure_ascii=False).encode())).decode()
print(f"\nBLOB-INICIO {len(blob)}")
for i in range(0, len(blob), 8000):
    print(blob[i:i + 8000])
print("BLOB-FIM")
