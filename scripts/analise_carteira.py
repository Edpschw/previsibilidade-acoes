"""Temporário (só na branch tesouro-teste): olha o CSV do Tesouro Direto para desenhar o Tesouro na aba Carteira."""
import json
import sys
import urllib.request
from collections import defaultdict
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import processar as P  # noqa: E402
import tesouro as T  # noqa: E402

P.baixar(T.URL, T.ARQUIVO, forcar=True)
linhas = T.ler(T.decodificar(T.ARQUIVO.read_bytes()))
print("linhas", len(linhas), "de", min(l.base for l in linhas), "a", max(l.base for l in linhas))

por = defaultdict(list)
for l in linhas:
    por[(l.chave, l.venc)].append(l)


def ano_nome(ch, venc):
    return venc.year - 19 if ch == "renda" else venc.year - 4 if ch == "educa" else venc.year


nomes = defaultdict(list)
total = 0
for (ch, v), ls in sorted(por.items(), key=lambda kv: (T.ORDEM.index(kv[0][0]), kv[0][1])):
    ls.sort(key=lambda l: l.base)
    av = sum(T.a_venda(l) for l in ls)
    sem_pv = sum(1 for l in ls if not (l.pu_venda or 0) > 0)
    nomes[(ch, ano_nome(ch, v))].append(v)
    tipos = sorted(set(l.tipo for l in ls))
    validos = [l for l in ls if (l.pu_venda or 0) > 0]
    pv = [round(l.pu_venda * 100) for l in validos]
    pc = [round(l.pu_compra * 100) if T.a_venda(l) else None for l in validos]
    js = json.dumps({"d0": validos[0].base.isoformat() if validos else None,
                     "dd": [(b.base - a.base).days for a, b in zip(validos, validos[1:])],
                     "p0": pv[0] if pv else None, "dp": [b - a for a, b in zip(pv, pv[1:])],
                     "pc": T.diferencas(pc)}, separators=(",", ":"))
    total += len(js)
    print(f"{ch:16s} {v} ano {ano_nome(ch, v)} {ls[0].base}..{ls[-1].base} dias {len(ls)} a_venda {av} sem_pu_venda {sem_pv} "
          f"ult_pu_v {ls[-1].pu_venda} bytes {len(js)} nomes {tipos}")
print("DUPLICADOS (tipo, ano do nome):", {f"{k[0]} {k[1]}": [str(x) for x in v] for k, v in nomes.items() if len(v) > 1})
cont = defaultdict(int)
for l in linhas:
    cont[(l.chave, l.venc, l.base)] += 1
print("linhas repetidas (titulo, dia):", sum(1 for c in cont.values() if c > 1), "bytes estimados no total:", total)


def mostrar(ch, venc, de, ate):
    for l in sorted((l for l in por[(ch, date.fromisoformat(venc))] if date.fromisoformat(de) <= l.base <= date.fromisoformat(ate)),
                    key=lambda l: l.base):
        print(f"   {ch} {venc} {l.base} {l.base.strftime('%a')} tx_c {l.compra} tx_v {l.venda} pu_c {l.pu_compra} pu_v {l.pu_venda} pu_b {l.pu_base}")


print("== cupons NTN-B (IPCA+ com juros) ==")
mostrar("ipca_juros", "2035-05-15", "2024-05-08", "2024-05-22")
mostrar("ipca_juros", "2035-05-15", "2026-05-08", "2026-05-22")
mostrar("ipca_juros", "2035-05-15", "2026-11-09", "2026-11-20")
mostrar("ipca_juros", "2030-08-15", "2026-02-09", "2026-02-20")
mostrar("ipca_juros", "2030-08-15", "2026-08-10", "2026-08-21")
print("== cupons NTN-F (Prefixado com juros) ==")
mostrar("prefixado_juros", "2035-01-01", "2025-12-24", "2026-01-08")
mostrar("prefixado_juros", "2035-01-01", "2026-06-24", "2026-07-08")
print("== Educa+ 2026 (venc 2030-12-15), parcelas mensais em 2026 ==")
mostrar("educa", "2030-12-15", "2025-12-10", "2026-02-20")
mostrar("educa", "2030-12-15", "2026-11-09", "2026-12-14")
print("== vencimentos ==")
mostrar("ipca", "2026-08-15", "2026-08-05", "2026-08-20")
mostrar("prefixado", "2026-01-01", "2025-12-22", "2026-01-06")
mostrar("selic", "2026-03-01", "2026-02-20", "2026-03-06")
mostrar("ipca_juros", "2026-08-15", "2026-08-05", "2026-08-20")
print("== Tesouro Reserva ==")
for (ch, v), ls in por.items():
    if ch == "reserva":
        mostrar(ch, v.isoformat(), "2026-05-01", "2026-05-20")
        mostrar(ch, v.isoformat(), "2026-12-07", "2026-12-14")


def pegar(url):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=60) as r:
            return r.read().decode("utf-8")
    except Exception as e:  # noqa: BLE001
        print("  falhou", url, e)
        return None


print("== IPCA número-índice (IBGE SIDRA 1737, v 2266) ==")
for url in ("https://apisidra.ibge.gov.br/values/t/1737/n1/all/v/2266/p/all",
            "https://apisidra.ibge.gov.br/values/t/1737/n1/all/v/2266/p/all/d/v2266%2013"):
    txt = pegar(url)
    if not txt:
        continue
    dados = json.loads(txt)
    print("  ", url, len(dados), dados[0])
    idx = {}
    for d in dados[1:]:
        try:
            idx[d["D3C"]] = float(d["V"])
        except (KeyError, ValueError):
            pass
    print("   jun/2000", idx.get("200006"), "últimos", sorted(idx.items())[-8:])
    base = idx.get("200006")
    for venc_cupom in ("2024-05-15", "2026-02-15", "2026-05-15", "2026-08-15", "2026-11-15", "2026-01-15", "2026-02-15", "2026-12-15"):
        a, m = int(venc_cupom[:4]), int(venc_cupom[5:7]) - 1
        if m == 0:
            a, m = a - 1, 12
        k = f"{a}{m:02d}"
        if base and k in idx:
            vna = 1000 * idx[k] / base
            print(f"   VNA {venc_cupom} = {vna:.6f} cupom NTN-B {vna * 0.029563:.6f} parcela/60 {vna / 60:.6f} parcela/240 {vna / 240:.6f}")
txt = pegar("https://servicodados.ibge.gov.br/api/v3/agregados/1737/periodos/-6/variaveis/2266?localidades=N1[all]")
print("== servicodados ==", (txt or "")[:600])
