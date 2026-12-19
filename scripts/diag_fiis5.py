"""Temporário (branch de teste): resumo da saída real de scripts/fiis_detalhes.py. Não vai para a main."""
import collections
import json
from pathlib import Path

RAIZ = Path(".")


def ler(caminho, prefixo):
    txt = caminho.read_text(encoding="utf-8")
    return json.loads(txt[txt.index(prefixo) + len(prefixo):txt.rindex(";")])


aba = {f["ticker"]: f for f in ler(RAIZ / "data/fiis.js", "window.FIIS=")["fundos"]}
det = ler(RAIZ / "data/fiis_detalhes.js", "window.FIIS_DET=")
fundos = det["fundos"]
print("detalhes:", {k: v for k, v in det.items() if k != "fundos"}, "fundos:", len(fundos), "da aba:", len(aba),
      "bytes:", (RAIZ / "data/fiis_detalhes.js").stat().st_size)
print("na aba sem detalhes:", sorted(set(aba) - set(fundos)), "detalhes fora da aba:", sorted(set(fundos) - set(aba)))
print("sem informe da CVM:", sorted(t for t, f in fundos.items() if f.get("sem_cvm")))
print("fora do IFIX (sem peso):", sorted(t for t, f in fundos.items() if f.get("peso") is None))
print("CNPJ diferente da aba:", [(t, f.get("cnpj"), aba[t].get("cnpj")) for t, f in fundos.items()
                                 if f.get("cnpj") and aba.get(t, {}).get("cnpj") and f["cnpj"] != "".join(ch for ch in aba[t]["cnpj"] if ch.isdigit())])
tam = sorted(((p.stat().st_size, p.name) for p in (RAIZ / "data/fiis").glob("*.js")), reverse=True)
print("arquivos por fundo:", len(tam), "total", sum(t for t, _ in tam), "maiores", tam[:4])
for campo in ("vp", "pvp", "dy12", "cotistas", "tx_adm", "tipo", "vac", "vac_rec", "inad", "payout", "ult"):
    falta = [t for t, f in fundos.items() if f.get(campo) is None and not f.get("sem_cvm")]
    print(f"  sem {campo}: {len(falta)} {falta[:20]}")
print("avisos:", collections.Counter(a["cod"] for f in fundos.values() for a in f.get("avisos") or []))
print("n12:", collections.Counter(f.get("n12") for f in fundos.values()))
print("conferência B3 × Fundos.NET:", collections.Counter((f["conf"]["n"], f["conf"]["iguais"], f["conf"]["so_b3"], f["conf"]["so_fnet"], f["conf"]["diferentes"])
                                                          for f in fundos.values() if f.get("conf")).most_common(12))
print("P/VP da aba × daqui (diferença > 2%):", [(t, aba[t].get("pvp"), f.get("pvp")) for t, f in fundos.items()
                                               if aba.get(t, {}).get("pvp") and f.get("pvp") and abs(aba[t]["pvp"] / f["pvp"] - 1) > 0.02])
print()
print("t | preço | vp | p/vp | dy12 | n12 | vac | vac_rec | inad | imóveis | payout (ref) | tipo | peso | avisos")
for t, f in sorted(fundos.items()):
    print(" ", t, aba.get(t, {}).get("preco"), f.get("vp"), f.get("pvp"), f.get("dy12"), f.get("n12"), f.get("vac"), f.get("vac_rec"), f.get("inad"),
          f.get("n_imoveis"), f.get("payout"), f.get("payout_ref"), f.get("tipo"), f.get("peso"), [a["cod"] for a in f.get("avisos") or []])
print()
comeco = []
for p in sorted((RAIZ / "data/fiis").glob("*.js")):
    t = p.stem
    d = ler(p, f'["{t}"]=')
    rd = d.get("rd") or []
    comeco.append(((rd[0][0] if rd else "") or "")[:4])
    cvm = [e for e in d.get("ev") or [] if e.get("fonte") == "cvm"]
    if cvm or t in ("GARE11", "MCRE11", "RBVA11", "RZAT11", "SNEL11", "TEPP11", "HGBS11", "GZIT11", "KCRE11", "KNHF11", "CACR11"):
        print(f"  {t}: ev={d.get('ev')} rd={len(rd)} ult={fundos.get(t, {}).get('ult')} n12={fundos.get(t, {}).get('n12')}")
    sobe = [e for e in cvm if (e.get("fator") or 0) > 1]
    desce = [e for e in cvm if 0 < (e.get("fator") or 0) < 1]
    if sobe and desce:
        print(f"  ATENÇÃO {t}: desdobramento e grupamento inferidos juntos {cvm}")
print("histórico começa:", collections.Counter(comeco))
for t in ("HGLG11", "XPML11", "KNCR11", "MXRF11"):
    p = RAIZ / f"data/fiis/{t}.js"
    if not p.exists():
        print(t, "sem arquivo")
        continue
    d = ler(p, f'["{t}"]=')
    print(t, "q:", (d.get("q") or [])[-3:])
    print("   imóveis:", (d.get("imoveis") or {}).get("ref"), len((d.get("imoveis") or {}).get("lista") or []), ((d.get("imoveis") or {}).get("lista") or [])[:2])
    print("   rd últimos:", d["rd"][-3:])
