"""Temporário (branch de teste): resumo da saída real de scripts/fiis.py. Não vai para a main."""
import collections
import json
from pathlib import Path

RAIZ = Path(".")


def ler(caminho, prefixo):
    txt = caminho.read_text(encoding="utf-8")
    return json.loads(txt[txt.index(prefixo) + len(prefixo):txt.rindex(";")])


lista = ler(RAIZ / "data/fiis.js", "window.FIIS=")
fundos = lista["fundos"]
print("lista:", {k: v for k, v in lista.items() if k != "fundos"}, "fundos:", len(fundos), "bytes:", (RAIZ / "data/fiis.js").stat().st_size)
tam = sorted(((p.stat().st_size, p.name) for p in (RAIZ / "data/fiis").glob("*.js")), reverse=True)
print("arquivos por fundo:", len(tam), "total", sum(t for t, _ in tam), "maiores", tam[:4])
for campo in ("vp", "pvp", "dy12", "cotistas", "tx_adm", "tipo", "vac", "vac_rec", "inad", "payout", "ult"):
    falta = [f["t"] for f in fundos if f.get(campo) is None and not f.get("sem_cvm")]
    print(f"  sem {campo}: {len(falta)} {falta[:15]}")
print("avisos:", collections.Counter(a["cod"] for f in fundos for a in f.get("avisos") or []))
print("janelas do DY:", collections.Counter(tuple(f.get("jan12") or ()) for f in fundos), "n12:", collections.Counter(f.get("n12") for f in fundos))
print("conferência B3 × Fundos.NET:", collections.Counter((f["conf"]["n"], f["conf"]["iguais"], f["conf"]["so_b3"], f["conf"]["so_fnet"], f["conf"]["diferentes"]) for f in fundos if f.get("conf")).most_common(12))
print()
print("t | preço | vp | p/vp | dy12 | n12 | vac | vac_rec | inad | imóveis | payout (ref) | avisos")
for f in fundos:
    print(" ", f["t"], f.get("preco"), f.get("vp"), f.get("pvp"), f.get("dy12"), f.get("n12"), f.get("vac"), f.get("vac_rec"), f.get("inad"),
          f.get("n_imoveis"), f.get("payout"), f.get("payout_ref"), [a["cod"] for a in f.get("avisos") or []])
print()
comeco, sem_ev = [], []
for p in sorted((RAIZ / "data/fiis").glob("*.js")):
    t = p.stem
    d = ler(p, f'["{t}"]=')
    rd = d.get("rd") or []
    m = d.get("m") or {}
    cot = m.get("cotas") or []
    saltos = [(k, cot[k - 1], cot[k]) for k in range(1, len(cot)) if cot[k] and cot[k - 1] and not 0.25 < cot[k] / cot[k - 1] < 4]
    comeco.append((rd[0][0] if rd else None, len(rd), t))
    print(f"  {t}: ev={d.get('ev')} rd={len(rd)} desde {rd[0][0] if rd else None} fora={m.get('fora')} saltos de cotas={saltos[:3]} q={[x[0] for x in d.get('q') or []][-3:]}")
print("histórico começa:", collections.Counter((c or "")[:4] for c, _, _ in comeco))
for t in ("HGLG11", "XPML11", "KNCR11", "RBVA11"):
    d = ler(RAIZ / f"data/fiis/{t}.js", f'["{t}"]=')
    print(t, "q:", d.get("q")[-4:])
    print("   imóveis:", (d.get("imoveis") or {}).get("ref"), len((d.get("imoveis") or {}).get("lista") or []), ((d.get("imoveis") or {}).get("lista") or [])[:3])
    print("   rd primeiros:", d["rd"][:3])
