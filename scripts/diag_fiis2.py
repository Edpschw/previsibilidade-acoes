"""Temporário (2ª rodada): rendimentos (B3 e FNET), casamento ISIN→CNPJ, desdobramentos, classificação,
vacância e resultado distribuído dos fundos do IFIX. Só lê e imprime."""

import base64
import collections
import csv
import io
import json
import re
import sys
import time
import traceback
import urllib.parse
import urllib.request
import zipfile
from datetime import date, datetime
from pathlib import Path

FONTES = Path("scripts/sources")
TMP = Path("/tmp/fii")
TMP.mkdir(parents=True, exist_ok=True)
B3F = "https://sistemaswebb3-listados.b3.com.br/fundsProxy/fundsCall/"
B3L = "https://sistemaswebb3-listados.b3.com.br/listedCompaniesProxy/CompanyCall/"
B3I = "https://sistemaswebb3-listados.b3.com.br/indexProxy/indexCall/GetPortfolioDay/"
CVM = "https://dados.cvm.gov.br/dados/FII/DOC/"
FNET = "https://fnet.bmfbovespa.com.br/fnet/publico/"


def secao(t):
    print("\n" + "=" * 100 + f"\n== {t}\n" + "=" * 100, flush=True)


def get(url, ua="Mozilla/5.0", timeout=120, headers=None):
    h = {"User-Agent": ua}
    h.update(headers or {})
    req = urllib.request.Request(url, headers=h)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def b3(base, params):
    q = base64.b64encode(json.dumps(params).encode()).decode()
    return json.loads(get(base + q, timeout=60))


def baixar(url, destino):
    if not destino.exists():
        destino.write_bytes(get(url, ua="previsibilidade-acoes/0.1", timeout=300))
    return destino


def linhas(zf, nome):
    with zf.open(nome) as f:
        bruto = f.read()
    try:
        txt = bruto.decode("utf-8")
    except UnicodeDecodeError:
        txt = bruto.decode("latin-1")
    return list(csv.DictReader(io.StringIO(txt), delimiter=";"))


def dig(x):
    return "".join(c for c in str(x) if c.isdigit()).zfill(14)


def f(x):
    try:
        return float(str(x).replace(",", "."))
    except ValueError:
        return None


def br(x):
    try:
        return float(str(x).replace(".", "").replace(",", "."))
    except ValueError:
        return None


def dbr(x):
    try:
        return datetime.strptime(x, "%d/%m/%Y").date()
    except (TypeError, ValueError):
        return None


def tentar(nome, fn):
    secao(nome)
    try:
        return fn()
    except Exception:  # noqa: BLE001
        traceback.print_exc()
        sys.stdout.flush()
        return None


def ler(caminho, filtro):
    zf = zipfile.ZipFile(caminho)
    with zf.open(zf.namelist()[0]) as fh:
        for l in fh:
            if l[:2] == b"01" and filtro(l):
                yield l


# ---------------------------------------------------------------------------------- base
IFIX, PRECO, ISIN_COT = [], {}, {}
MENSAL, TRIM = {}, {}
GERAL, COMPL, ATIVO = {}, {}, {}


def base():
    d = b3(B3I, {"language": "pt-br", "pageNumber": 1, "pageSize": 200, "index": "IFIX", "segment": "1"})
    IFIX.extend(r["cod"] for r in d["results"])
    diarios = sorted((FONTES / "cotahist").glob("COTAHIST_D*.ZIP"), key=lambda p: p.name[-8:-4] + p.name[-10:-8] + p.name[-12:-10])
    for p in diarios[-5:]:
        for l in ler(p, lambda l: l[24:27] == b"010" and l[10:12] in (b"12", b"13", b"14")):
            cod = l[12:24].strip().decode()
            PRECO[cod] = (l[2:10].decode(), int(l[108:121]) / 100, l[10:12].decode())
            ISIN_COT[cod] = l[230:242].decode()
    print("  IFIX:", len(IFIX), "com preço:", sum(c in PRECO for c in IFIX), "bdi:", collections.Counter(PRECO[c][2] for c in IFIX if c in PRECO))
    for ano in range(2016, date.today().year + 1):
        MENSAL[ano] = zipfile.ZipFile(baixar(f"{CVM}INF_MENSAL/DADOS/inf_mensal_fii_{ano}.zip", TMP / f"m{ano}.zip"))
        TRIM[ano] = zipfile.ZipFile(baixar(f"{CVM}INF_TRIMESTRAL/DADOS/inf_trimestral_fii_{ano}.zip", TMP / f"t{ano}.zip"))
        for nome in MENSAL[ano].namelist():
            alvo = GERAL if "geral" in nome else COMPL if "complemento" in nome else ATIVO
            for r in linhas(MENSAL[ano], nome):
                k = (dig(r["CNPJ_Fundo_Classe" if "CNPJ_Fundo_Classe" in r else "CNPJ_Fundo"]), r["Data_Referencia"])
                if k not in alvo or int(r.get("Versao") or 0) >= int(alvo[k].get("Versao") or 0):
                    alvo[k] = r
    print("  linhas mensais:", len(GERAL), len(COMPL), len(ATIVO))


# ---------------------------------------------------------------------------------- ISIN → CNPJ
CNPJ = {}


def casar():
    por_isin = collections.defaultdict(dict)
    for (c, ref), r in GERAL.items():
        isin = (r.get("Codigo_ISIN") or "").strip().upper()
        if isin:
            por_isin[isin][c] = max(ref, por_isin[isin].get(c, ""))
    nomes = collections.defaultdict(set)
    for (c, ref), r in GERAL.items():
        nomes[c].add((r.get("Nome_Fundo_Classe") or r.get("Nome_Fundo") or "").strip())
    for cod in IFIX:
        isin = ISIN_COT.get(cod)
        cands = por_isin.get(isin, {})
        if len(cands) != 1:
            print(f"  {cod} {isin}: {len(cands)} CNPJs")
            for c, ref in sorted(cands.items(), key=lambda x: x[1]):
                r = GERAL[(c, ref)]
                cp = COMPL.get((c, ref), {})
                print(f"     {c} último {ref} {r.get('Tipo_Fundo_Classe')} {sorted(nomes[c])[:2]} cotistas {cp.get('Total_Numero_Cotistas')} PL {cp.get('Patrimonio_Liquido')} cotas {cp.get('Cotas_Emitidas')} bolsa {r.get('Mercado_Negociacao_Bolsa')}")
            if not cands:
                raiz = cod[:4]
                achou = sorted({(c, ref, (r.get('Codigo_ISIN') or '')) for (c, ref), r in GERAL.items() if raiz in (r.get('Codigo_ISIN') or '') or raiz in (r.get('Nome_Fundo_Classe') or '').upper()})[-6:]
                print("     pela raiz no ISIN ou nome:", achou)
        if cands:
            CNPJ[cod] = max(cands.items(), key=lambda x: (x[1], int((COMPL.get((x[0], x[1])) or {}).get("Total_Numero_Cotistas") or 0)))[0]
    print("  casados:", len(CNPJ), "de", len(IFIX))
    # segmento e mandato ao longo dos anos (algumas amostras)
    for cod in ("HGLG11", "MXRF11", "KNCR11", "XPML11", "BTLG11", "HGRE11", "KNRI11", "VISC11", "HFOF11", "TRXF11"):
        c = CNPJ.get(cod)
        hist = []
        for ano in range(2016, date.today().year + 1):
            r = GERAL.get((c, f"{ano}-06-01")) or GERAL.get((c, f"{ano}-01-01"))
            if r:
                hist.append(f"{ano}:{r.get('Segmento_Atuacao')}/{r.get('Mandato')}")
        print(f"  {cod}: {' | '.join(hist)}")
    for ano in (2019, 2022, 2023, 2024, 2025):
        print(f"  Mandato {ano}-06:", collections.Counter(r.get("Mandato") for (c, ref), r in GERAL.items() if ref == f"{ano}-06-01").most_common(8))
        print(f"  Segmento {ano}-06:", collections.Counter(r.get("Segmento_Atuacao") for (c, ref), r in GERAL.items() if ref == f"{ano}-06-01").most_common(12))


# ---------------------------------------------------------------------------------- rendimentos
SUP = {}


def rendimentos_b3():
    labels, n = collections.Counter(), []
    for cod in IFIX:
        c = CNPJ.get(cod)
        if not c:
            continue
        try:
            SUP[cod] = b3(B3F + "GetListedSupplementFunds/", {"cnpj": c, "identifierFund": cod[:4], "typeFund": 7})
        except Exception as e:  # noqa: BLE001
            print(f"  {cod}: {e}")
            continue
        cd = SUP[cod].get("cashDividends") or []
        labels.update(x.get("label") for x in cd)
        n.append(len(cd))
        time.sleep(0.05)
    print("  fichas:", len(SUP), "itens por fundo:", sorted(collections.Counter(n).items()), "labels:", labels)
    for cod in ("HGLG11", "MXRF11", "XPML11", "KNCR11"):
        print(f"  {cod}:", json.dumps({k: v for k, v in SUP.get(cod, {}).items() if k not in ("cashDividends", "stockDividends", "subscriptions")}, ensure_ascii=False))
        for x in SUP.get(cod, {}).get("cashDividends") or []:
            print("     ", x.get("label"), x.get("lastDatePrior"), x.get("paymentDate"), x.get("rate"), x.get("relatedTo"), x.get("isinCode"), x.get("approvedOn"), x.get("remarks"))
    eventos = collections.Counter()
    for cod, s in SUP.items():
        for x in s.get("stockDividends") or []:
            eventos[x.get("label")] += 1
            d = dbr(x.get("lastDatePrior"))
            if d and d.year >= 2024:
                print(f"  evento {cod}: {x.get('label')} fator {x.get('factor')} data-com {x.get('lastDatePrior')} isin {x.get('isinCode')}")
    print("  eventos (todos os anos):", eventos)
    # histórico completo? GetListedCashDividends com o nome de pregão do fundo
    for params in ({"language": "pt-br", "pageNumber": 1, "pageSize": 120, "tradingName": SUP.get("HGLG11", {}).get("fund", "FII HGLG PAX")},
                   {"language": "pt-br", "pageNumber": 1, "pageSize": 120, "tradingName": "HGLG"}):
        try:
            d = b3(B3L + "GetListedCashDividends/", params)
            res = d.get("results") or []
            print(f"  GetListedCashDividends {params}: page {d.get('page')} n={len(res)} primeiro {res[:1]} último {res[-1:]}")
        except Exception as e:  # noqa: BLE001
            print(f"  GetListedCashDividends {params}: {e}")
    for nome in ("GetListedCashDividends", "GetListedCashDividendsFunds", "GetCashDividends"):
        try:
            d = b3(B3F + nome + "/", {"language": "pt-br", "pageNumber": 1, "pageSize": 120, "cnpj": "11728688000147", "identifierFund": "HGLG", "typeFund": 7})
            print(f"  fundsCall/{nome}: {json.dumps(d, ensure_ascii=False)[:600]}")
        except Exception as e:  # noqa: BLE001
            print(f"  fundsCall/{nome}: {e}")


def fnet():
    """Documentos estruturados de rendimentos no Fundos.NET (B3)."""
    for params in ({"d": 1, "s": 0, "l": 10, "o[0][dataEntrega]": "desc", "cnpjFundo": "11728688000147", "idCategoriaDocumento": 14, "idTipoDocumento": 41, "idEspecieDocumento": 0},
                   {"d": 1, "s": 0, "l": 10, "o[0][dataEntrega]": "desc", "cnpjFundo": "11728688000147"}):
        url = FNET + "pesquisarGerenciadorDocumentosDados?" + urllib.parse.urlencode(params)
        try:
            d = json.loads(get(url, headers={"Accept": "application/json", "X-Requested-With": "XMLHttpRequest"}, timeout=60))
            print(f"  lista {params.get('idTipoDocumento')}: total {d.get('recordsTotal')} filtrados {d.get('recordsFiltered')}")
            for x in (d.get("data") or [])[:5]:
                print("    ", json.dumps(x, ensure_ascii=False)[:600])
            docs = d.get("data") or []
            if docs and params.get("idTipoDocumento"):
                t0 = time.time()
                bruto = get(FNET + f"downloadDocumento?id={docs[0]['id']}", timeout=60)
                print(f"  documento {docs[0]['id']} ({len(bruto)} bytes, {time.time()-t0:.1f}s):", bruto[:200])
                try:
                    xml = base64.b64decode(bruto.strip(b'"')).decode("utf-8", "replace")
                except Exception:  # noqa: BLE001
                    xml = bruto.decode("utf-8", "replace")
                print("   ", xml[:3000])
        except Exception as e:  # noqa: BLE001
            print(f"  FNET {params}: {e}")


def comparar_cvm():
    """Rendimento por cota da B3 (12 meses, por mês da data-com e por mês do pagamento) contra DY_mes × VP da CVM."""
    ok_com = ok_pag = total = 0
    ruins = []
    for cod, s in SUP.items():
        c = CNPJ[cod]
        por_com, por_pag = collections.defaultdict(float), collections.defaultdict(float)
        for x in s.get("cashDividends") or []:
            if (x.get("label") or "").upper() != "RENDIMENTO":
                continue
            v, dc, dp = br(x.get("rate")), dbr(x.get("lastDatePrior")), dbr(x.get("paymentDate"))
            if dc:
                por_com[f"{dc:%Y-%m}-01"] += v
            if dp:
                por_pag[f"{dp:%Y-%m}-01"] += v
        meses = sorted(set(por_com) | set(por_pag))
        linha = []
        for m in meses:
            cp = COMPL.get((c, m))
            if not cp:
                continue
            dy, vp = f(cp.get("Percentual_Dividend_Yield_Mes")), f(cp.get("Valor_Patrimonial_Cotas"))
            if dy is None or not vp:
                continue
            cvm = dy * vp
            total += 1
            a = abs(cvm - por_com.get(m, 0)) <= max(0.01, 0.02 * cvm)
            b = abs(cvm - por_pag.get(m, 0)) <= max(0.01, 0.02 * cvm)
            ok_com += a
            ok_pag += b
            linha.append(f"{m[:7]} cvm {cvm:.3f} com {por_com.get(m, 0):.3f} pag {por_pag.get(m, 0):.3f}")
            if not a and not b:
                ruins.append(cod)
        if cod in ("HGLG11", "MXRF11", "XPML11", "ICRI11", "ITRI11", "AFHI11", "KNCR11", "CACR11"):
            print(f"  {cod}: " + "; ".join(linha))
    print(f"  meses comparados {total}: bate pela data-com {ok_com}, pelo pagamento {ok_pag}")
    print("  fundos com meses que não batem em nenhum:", collections.Counter(ruins).most_common(40))


# ---------------------------------------------------------------------------------- desdobramentos e P/VP
def pvp():
    for cod in IFIX:
        c = CNPJ.get(cod)
        if not c or cod not in PRECO:
            continue
        refs = sorted(ref for (x, ref) in COMPL if x == c)
        ref = refs[-1]
        cp = COMPL[(c, ref)]
        vp = f(cp.get("Valor_Patrimonial_Cotas"))
        p = PRECO[cod][1]
        q_cvm = f(cp.get("Cotas_Emitidas"))
        q_b3 = br((SUP.get(cod) or {}).get("quantity"))
        if vp and (p / vp < 0.45 or p / vp > 1.6):
            ev = [(x.get("label"), x.get("factor"), x.get("lastDatePrior")) for x in (SUP.get(cod) or {}).get("stockDividends") or []]
            serie = [(r, round(f(COMPL[(c, r)].get("Valor_Patrimonial_Cotas")) or 0, 2), COMPL[(c, r)].get("Cotas_Emitidas")) for r in refs[-8:]]
            print(f"  {cod}: preço {p} VP {vp:.2f} ({ref}) P/VP {p/vp:.2f} cotas CVM {q_cvm} B3 {q_b3} eventos {ev}")
            print(f"     VP/cotas por mês: {serie}")
    # séries de preço desses fundos no ano corrente (salto de desdobramento?)
    alvo = {b"CACR11", b"DEVA11", b"HCTR11", b"TGAR11", b"MFII11", b"URPR11", b"GZIT11", b"VINO11", b"BRCR11", b"TRXF11"}
    anual = FONTES / "cotahist" / f"COTAHIST_A{date.today().year}.ZIP"
    serie = collections.defaultdict(list)
    for l in ler(anual, lambda l: l[24:27] == b"010" and l[12:24].strip() in alvo):
        serie[l[12:24].strip().decode()].append((l[2:10].decode(), int(l[108:121]) / 100, int(l[210:217])))
    for cod, s in sorted(serie.items()):
        s.sort()
        saltos = [(s[i][0], s[i - 1][1], s[i][1]) for i in range(1, len(s)) if s[i - 1][1] and abs(s[i][1] / s[i - 1][1] - 1) > 0.3]
        print(f"  {cod}: {len(s)} pregões em {date.today().year}, primeiro {s[0]}, último {s[-1]}, saltos >30%: {saltos}, fator≠1: {sum(1 for x in s if x[2] != 1)}")


# ---------------------------------------------------------------------------------- tipo, vacância, resultado
def composicao():
    imov = ("Direitos_Bens_Imoveis", "Acoes_Sociedades_Atividades_FII", "Cotas_Sociedades_Atividades_FII")
    receb = ("CRI", "CRI_CRA", "LCI", "LCI_LCA", "LIG", "Letras_Hipotecarias", "Debentures", "Cedulas_Debentures", "Notas_Promissorias", "Certificados_Deposito_Valores_Mobiliarios", "Outros_Valores_Mobliarios")
    fundos = ("FII", "Outras_Cotas_FI", "FDIC", "FIP", "Fundo_Acoes", "Acoes", "Bonus_Subscricao", "CEPAC")
    for cod in IFIX:
        c = CNPJ.get(cod)
        if not c:
            continue
        refs = sorted(ref for (x, ref) in ATIVO if x == c)
        r = ATIVO[(c, refs[-1])]
        s = lambda ks: sum(f(r.get(k)) or 0 for k in ks)  # noqa: E731
        liq, inv = f(r.get("Total_Necessidades_Liquidez")) or 0, f(r.get("Total_Investido")) or 0
        a, b, fu = s(imov), s(receb), s(fundos)
        tot = liq + inv
        resto = inv - a - b - fu
        print(f"  {cod} {refs[-1][:7]}: imóveis {a/tot:.0%} recebíveis {b/tot:.0%} fundos {fu/tot:.0%} liquidez {liq/tot:.0%} resto {resto/tot:+.1%} | seg {GERAL.get((c, refs[-1]), {}).get('Segmento_Atuacao')}")


def vacancia():
    ult = max(TRIM)
    imovel = [r for ano in (ult, ult - 1) for n in TRIM[ano].namelist() if n.startswith("inf_trimestral_fii_imovel_2") for r in linhas(TRIM[ano], n)]
    inq = [r for ano in (ult,) for n in TRIM[ano].namelist() if "inquilino" in n for r in linhas(TRIM[ano], n)]
    res = [r for ano in (ult, ult - 1) for n in TRIM[ano].namelist() if "resultado" in n for r in linhas(TRIM[ano], n)]
    print("  classes de imóvel:", collections.Counter(r.get("Classe") for r in imovel).most_common())
    for cod in IFIX:
        c = CNPJ.get(cod)
        if not c:
            continue
        rs = [r for r in imovel if dig(r["CNPJ_Fundo_Classe"]) == c]
        if not rs:
            continue
        ref = max(r["Data_Referencia"] for r in rs)
        rs = [r for r in rs if r["Data_Referencia"] == ref and "renda acabados" in (r.get("Classe") or "")]
        area = sum(f(r.get("Area")) or 0 for r in rs)
        vac_a = sum((f(r.get("Area")) or 0) * (f(r.get("Percentual_Vacancia")) or 0) for r in rs) / area if area else None
        rec = sum(f(r.get("Percentual_Receitas_FII")) or 0 for r in rs)
        vac_r = sum((f(r.get("Percentual_Receitas_FII")) or 0) * (f(r.get("Percentual_Vacancia")) or 0) for r in rs) / rec if rec else None
        inad = sum((f(r.get("Percentual_Receitas_FII")) or 0) * (f(r.get("Percentual_Inadimplencia")) or 0) for r in rs) / rec if rec else None
        qi = [r for r in inq if dig(r["CNPJ_Fundo_Classe"]) == c and r["Data_Referencia"] == max((x["Data_Referencia"] for x in inq if dig(x["CNPJ_Fundo_Classe"]) == c), default="")]
        setores = collections.defaultdict(float)
        for r in qi:
            setores[r.get("Setor_Atuacao")] += f(r.get("Percentual_Receitas_FII")) or 0
        top = sorted(setores.items(), key=lambda x: -x[1])[:3]
        maior = max((f(r.get("Percentual_Receitas_FII")) or 0 for r in qi), default=None)
        print(f"  {cod} {ref}: {len(rs)} imóveis, área {area:,.0f} m², vacância por área {vac_a if vac_a is None else round(vac_a*100,1)}%, por receita {vac_r if vac_r is None else round(vac_r*100,1)}%, inadimplência {inad if inad is None else round(inad*100,2)}%, soma receita {rec:.2f}; inquilinos {len(qi)} maior {maior}; setores {[(s, round(v, 3)) for s, v in top]}")
    print("\n  resultado e rendimentos declarados (último trimestre):")
    for cod in IFIX:
        c = CNPJ.get(cod)
        rs = sorted((r for r in res if dig(r["CNPJ_Fundo_Classe"]) == c), key=lambda r: (r["Data_Referencia"], int(r.get("Versao") or 0)))
        if not rs:
            print(f"  {cod}: sem resultado trimestral")
            continue
        r = rs[-1]
        cotas = f((COMPL.get((c, r["Data_Referencia"][:8] + "01")) or {}).get("Cotas_Emitidas"))
        rl, rd = f(r.get("Resultado_Trimestral_Liquido_Financeiro")), f(r.get("Rendimentos_Declarados"))
        print(f"  {cod} {r['Data_Referencia']}: resultado fin. {rl} declarados {rd} perc {r.get('Percentual_Resultado_Financeiro_Liquido_Declarado')} acumulado {r.get('Resultado_Financeiro_Liquido_Acumulado')} retido {r.get('Parcela_Rendimento_Retido')} | por cota: res {rl/cotas if rl and cotas else None} decl {rd/cotas if rd and cotas else None}")


tentar("Base (IFIX, cotações, CVM)", base)
tentar("ISIN → CNPJ", casar)
tentar("Rendimentos na B3", rendimentos_b3)
tentar("FNET", fnet)
tentar("B3 × CVM por mês", comparar_cvm)
tentar("P/VP fora do comum e desdobramentos", pvp)
tentar("Composição do ativo", composicao)
tentar("Vacância, inquilinos e resultado", vacancia)
