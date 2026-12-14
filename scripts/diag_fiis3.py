"""Temporário (branch de teste): resumo da saída real de scripts/fiis.py. Não vai para a main."""
import collections
import json
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, "scripts")
import fiis as F  # noqa: E402

RAIZ = Path(".")


def ler(caminho, prefixo):
    txt = caminho.read_text(encoding="utf-8")
    return json.loads(txt[txt.index(prefixo) + len(prefixo):txt.rindex(";")])


lista = ler(RAIZ / "data/fiis.js", "window.FIIS=")
fundos = lista["fundos"]
print("lista:", {k: v for k, v in lista.items() if k != "fundos"}, "fundos:", len(fundos))
print("tamanho data/fiis.js:", (RAIZ / "data/fiis.js").stat().st_size)
tam = sorted(((p.stat().st_size, p.name) for p in (RAIZ / "data/fiis").glob("*.js")), reverse=True)
print("arquivos por fundo:", len(tam), "total", sum(t for t, _ in tam), "maiores", tam[:5])
print("sem CVM:", [f["t"] for f in fundos if f.get("sem_cvm")])
for campo in ("preco", "vp", "pvp", "dy12", "cotistas", "pl", "tx_adm", "comp", "tipo", "seg", "vac", "payout", "ult"):
    falta = [f["t"] for f in fundos if f.get(campo) is None and not f.get("sem_cvm")]
    print(f"  sem {campo}: {len(falta)} {falta[:12]}")
print("tipos:", collections.Counter(f.get("tipo") for f in fundos))
print("segmentos:", collections.Counter(f.get("seg") for f in fundos).most_common())
print("segmento anterior:", collections.Counter(f.get("seg_ant") for f in fundos).most_common())
print("avisos:", collections.Counter(a["cod"] for f in fundos for a in f.get("avisos") or []))
print("referência do VP:", collections.Counter(f.get("ref") for f in fundos))
print("referência da vacância:", collections.Counter(f.get("vac_ref") for f in fundos))
print("referência do payout:", collections.Counter(f.get("payout_ref") for f in fundos))
print("conferência CVM:", [(f["t"], f["conf"]["batem"], f["conf"]["meses"]) for f in fundos if f.get("conf")][:100])
print()
print("t | preço | vp | p/vp | dy12 | n12 | r12 | cotistas | tipo | vac | inad | payout | avisos")
for f in fundos:
    print(" ", f["t"], f.get("preco"), f.get("vp"), f.get("pvp"), f.get("dy12"), f.get("n12"), f.get("r12"), f.get("cotistas"), f.get("tipo"),
          f.get("vac"), f.get("inad"), f.get("payout"), [a["cod"] for a in f.get("avisos") or []])
print()
fontes, primeiros, divergem, n_rd = collections.Counter(), [], [], []
for p in sorted((RAIZ / "data/fiis").glob("*.js")):
    t = p.stem
    d = ler(p, f'["{t}"]=')
    rd = d.get("rd") or []
    n_rd.append((len(rd), t))
    for x in rd:
        fontes[x[4]] += 1
        if x[4] == "b!":
            divergem.append((t, x))
    if rd:
        primeiros.append((rd[0][0], t))
    if t in ("HGLG11", "KNCR11", "PMLL11", "TVRI11", "BTCI11", "MXRF11"):
        print(t, "rd:", len(rd), "fnet lidos:", len(d.get("fnet") or []), "primeiro", rd[:2], "últimos", rd[-3:])
        print("   m:", {k: (v if k == "m0" else (len(v), v[-2:])) for k, v in (d.get("m") or {}).items()})
        print("   q:", (d.get("q") or [])[-3:])
        print("   imoveis:", (d.get("imoveis") or {}).get("ref"), len((d.get("imoveis") or {}).get("lista") or []), ((d.get("imoveis") or {}).get("lista") or [])[:2])
        print("   inquilinos:", d.get("inquilinos"))
        print("   credito:", {k: v for k, v in (d.get("credito") or {}).items() if k != "lista"}, ((d.get("credito") or {}).get("lista") or [])[:3])
        print("   outros fundos:", {k: v for k, v in (d.get("outros_fundos") or {}).items() if k != "lista"}, ((d.get("outros_fundos") or {}).get("lista") or [])[:3])
        print("   cadastro:", {k: d.get(k) for k in ("nome", "nome_cvm", "cnpj", "isin", "adm", "inicio", "publico", "prazo", "exercicio", "site", "listagem")})
print("fontes dos rendimentos:", fontes)
print("histórico começa:", sorted(primeiros)[:8], "…", sorted(primeiros)[-8:])
print("menos rendimentos:", sorted(n_rd)[:10])
print("divergem B3 × Fundos.NET:", len(divergem), divergem[:15])

z = zipfile.ZipFile(F.CACHE / "cvm" / "inf_trimestral_fii_2026.zip")
tipos = collections.Counter(r.get("Tipo") for r in F.ler_csv(z, F.arquivo(z, "ativo")))
print("tipos de ativo no trimestral 2026:", tipos.most_common())
zm = zipfile.ZipFile(F.CACHE / "cvm" / "inf_mensal_fii_2026.zip")
for r in F.ler_csv(zm, F.arquivo(zm, "geral")):
    c = F.cnpj_da_linha(r)
    if c in F.CNPJ_POR_CODIGO.values() and r.get("Data_Referencia", "") >= "2026-08":
        print("  código trocado:", c, r.get("Data_Referencia"), r.get("Codigo_ISIN"), r.get("Nome_Fundo_Classe"), r.get("Segmento_Atuacao"))
