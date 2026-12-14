"""Temporário: perfil dos dados de fundos imobiliários (CVM, B3, COTAHIST) para desenhar a fase 3.
Só lê e imprime; não grava nada na base nem no cache."""

import base64
import collections
import csv
import io
import json
import statistics
import sys
import time
import traceback
import urllib.request
import zipfile
from datetime import date, datetime, timedelta
from pathlib import Path

FONTES = Path("scripts/sources")
TMP = Path("/tmp/fii")
TMP.mkdir(parents=True, exist_ok=True)
B3F = "https://sistemaswebb3-listados.b3.com.br/fundsProxy/fundsCall/"
B3I = "https://sistemaswebb3-listados.b3.com.br/indexProxy/indexCall/GetPortfolioDay/"
CVM = "https://dados.cvm.gov.br/dados/FII/DOC/"
AMOSTRA = {"11728688000147": "HGLG", "12005956000165": "KNRI", "97521225000125": "MXRF", "28757546000100": "XPML"}


def secao(t):
    print("\n" + "=" * 100 + f"\n== {t}\n" + "=" * 100, flush=True)


def get(url, ua="Mozilla/5.0", timeout=120):
    req = urllib.request.Request(url, headers={"User-Agent": ua})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def b3(base, params):
    q = base64.b64encode(json.dumps(params).encode()).decode()
    return json.loads(get(base + q, timeout=60))


def baixar(url, destino):
    if not destino.exists():
        t0 = time.time()
        destino.write_bytes(get(url, ua="previsibilidade-acoes/0.1", timeout=300))
        print(f"  baixado {url} ({destino.stat().st_size/1e6:.1f} MB em {time.time()-t0:.1f}s)")
    return destino


def linhas(zf, nome):
    with zf.open(nome) as f:
        bruto = f.read()
    try:
        txt = bruto.decode("utf-8")
        cod = "utf-8"
    except UnicodeDecodeError:
        txt = bruto.decode("latin-1")
        cod = "latin-1"
    return list(csv.DictReader(io.StringIO(txt), delimiter=";")), cod


def col_cnpj(row):
    for k in row:
        if k.startswith("CNPJ_Fundo"):
            return k
    return None


def dig(x):
    return "".join(c for c in str(x) if c.isdigit()).zfill(14)


def tentar(nome, f):
    secao(nome)
    try:
        return f()
    except Exception:  # noqa: BLE001
        traceback.print_exc()
        sys.stdout.flush()
        return None


# ------------------------------------------------------------------------------------------ cache
def cache():
    tot = 0
    for p in sorted(FONTES.iterdir()):
        tam = sum(x.stat().st_size for x in p.rglob("*") if x.is_file()) if p.is_dir() else p.stat().st_size
        tot += tam
        print(f"  {p.name:20s} {tam/1e6:9.1f} MB")
    print(f"  total {tot/1e6:.1f} MB")
    for p in sorted((FONTES / "cotahist").glob("COTAHIST_A*")):
        print(f"  {p.name} {p.stat().st_size/1e6:.1f} MB")
    print("  diários:", len(list((FONTES / "cotahist").glob("COTAHIST_D*.ZIP"))))
    print("  resumos historico:", sorted(p.name for p in (FONTES / "historico").glob("cotacoes_*")))


# ------------------------------------------------------------------------------------------ CVM mensal
MENSAL = {}


def cvm_mensal():
    for ano in range(2016, date.today().year + 1):
        try:
            z = baixar(f"{CVM}INF_MENSAL/DADOS/inf_mensal_fii_{ano}.zip", TMP / f"inf_mensal_fii_{ano}.zip")
        except Exception as e:  # noqa: BLE001
            print(f"  {ano}: {e}")
            continue
        zf = zipfile.ZipFile(z)
        print(f"  {ano}: " + ", ".join(f"{i.filename} ({i.file_size/1e6:.1f} MB)" for i in zf.infolist()))
        MENSAL[ano] = zf
    ult = max(MENSAL)
    zf = MENSAL[ult]
    for nome in zf.namelist():
        rows, cod = linhas(zf, nome)
        print(f"\n-- {nome}: {len(rows)} linhas, {cod}")
        print("   campos:", list(rows[0].keys()) if rows else None)
        c = col_cnpj(rows[0]) if rows else None
        if not rows or not c:
            continue
        refs = collections.Counter(r.get("Data_Referencia") for r in rows)
        print("   Data_Referencia:", sorted(refs.items())[-14:])
        print("   Versao:", collections.Counter(r.get("Versao") for r in rows).most_common(5))
        print("   CNPJs distintos:", len({r[c] for r in rows}))
        ultimo = None
        for r in rows:
            if dig(r[c]) == "11728688000147":
                ultimo = r
        print("   HGLG (última linha):", json.dumps(ultimo, ensure_ascii=False)[:3000])
        if "geral" in nome:
            for k in ("Mercado_Negociacao_Bolsa", "Segmento_Atuacao", "Mandato", "Tipo_Gestao", "Publico_Alvo",
                      "Fundo_Exclusivo", "Prazo_Duracao", "Encerramento_Exercicio_Social", "Entidade_Administradora_BVMF"):
                if k in rows[0]:
                    print(f"   {k}:", collections.Counter(r[k] for r in rows if r.get("Data_Referencia") == max(refs)).most_common(15))
            isin = [r for r in rows if r.get("Data_Referencia") == max(refs)]
            print("   com ISIN:", sum(1 for r in isin if (r.get("Codigo_ISIN") or "").strip()), "de", len(isin))
            print("   ISINs exemplo:", [r.get("Codigo_ISIN") for r in isin[:15]])
            print("   ISIN com mais de um código (separador?):", [r.get("Codigo_ISIN") for r in isin if len((r.get("Codigo_ISIN") or "")) > 12][:10])
            atraso = collections.Counter()
            for r in rows:
                try:
                    dr, de = date.fromisoformat(r["Data_Referencia"]), date.fromisoformat(r["Data_Entrega"])
                    atraso[min((de - dr).days // 15 * 15, 180)] += 1
                except (ValueError, KeyError):
                    pass
            print("   dias entre referência e entrega (faixas de 15):", sorted(atraso.items()))
        if "complemento" in nome:
            for k in rows[0]:
                if k.startswith("Percentual") or k.startswith("Valor") or k.startswith("Patrimonio") or "Cotistas" in k:
                    vals = []
                    for r in rows:
                        try:
                            vals.append(float((r[k] or "").replace(",", ".")))
                        except ValueError:
                            pass
                    if vals:
                        q = statistics.quantiles(vals, n=20)
                        print(f"   {k}: n={len(vals)} p5={q[0]:.6g} mediana={statistics.median(vals):.6g} p95={q[-1]:.6g}")
    # séries de amostra ao longo dos anos
    print("\n-- série mensal das amostras (complemento)")
    for ano in sorted(MENSAL):
        zf = MENSAL[ano]
        nome = next((n for n in zf.namelist() if "complemento" in n), None)
        if not nome:
            continue
        rows, _ = linhas(zf, nome)
        c = col_cnpj(rows[0])
        for r in rows:
            if dig(r[c]) in AMOSTRA and r["Data_Referencia"][5:7] in ("06", "12"):
                print("  ", AMOSTRA[dig(r[c])], r["Data_Referencia"], "v", r.get("Versao"), "VP", r.get("Valor_Patrimonial_Cotas"),
                      "PL", r.get("Patrimonio_Liquido"), "cotas", r.get("Cotas_Emitidas"), "DY", r.get("Percentual_Dividend_Yield_Mes"),
                      "rent_ef", r.get("Percentual_Rentabilidade_Efetiva_Mes"), "amort", r.get("Percentual_Amortizacao_Cotas_Mes"),
                      "tx_adm", r.get("Percentual_Despesas_Taxa_Administracao"), "cotistas", r.get("Total_Numero_Cotistas"))


# ------------------------------------------------------------------------------------------ CVM trimestral
def cvm_trimestral():
    anos = {}
    for ano in range(2016, date.today().year + 1):
        try:
            z = baixar(f"{CVM}INF_TRIMESTRAL/DADOS/inf_trimestral_fii_{ano}.zip", TMP / f"inf_trimestral_fii_{ano}.zip")
        except Exception as e:  # noqa: BLE001
            print(f"  {ano}: {e}")
            continue
        zf = zipfile.ZipFile(z)
        anos[ano] = zf
        print(f"  {ano}: " + ", ".join(f"{i.filename} ({i.file_size/1e6:.1f} MB)" for i in zf.infolist()))
    ult = max(anos)
    for ano in (ult, ult - 1):
        zf = anos[ano]
        for nome in zf.namelist():
            rows, cod = linhas(zf, nome)
            print(f"\n-- {nome}: {len(rows)} linhas, {cod}")
            if not rows:
                continue
            print("   campos:", list(rows[0].keys()))
            c = col_cnpj(rows[0])
            if c:
                print("   Data_Referencia:", sorted(collections.Counter(r.get("Data_Referencia") for r in rows).items())[-6:])
                print("   CNPJs distintos:", len({r[c] for r in rows}))
                hg = [r for r in rows if dig(r[c]) == "11728688000147"]
                print(f"   HGLG: {len(hg)} linhas")
                for r in hg[:4]:
                    print("    ", json.dumps(r, ensure_ascii=False)[:1500])
                kn = [r for r in rows if dig(r[c]) == "97521225000125"]
                print(f"   MXRF: {len(kn)} linhas")
                for r in kn[:2]:
                    print("    ", json.dumps(r, ensure_ascii=False)[:1500])
            for k in rows[0]:
                if "Vacancia" in k or "Inadimplencia" in k or "Percentual" in k:
                    vals = []
                    for r in rows:
                        try:
                            vals.append(float((r[k] or "").replace(",", ".")))
                        except ValueError:
                            pass
                    if len(vals) > 20:
                        q = statistics.quantiles(vals, n=20)
                        print(f"   {k}: n={len(vals)} vazios={len(rows)-len(vals)} p5={q[0]:.4g} mediana={statistics.median(vals):.4g} p95={q[-1]:.4g}")


# ------------------------------------------------------------------------------------------ B3
IFIX = []


def b3_ifix():
    d = b3(B3I, {"language": "pt-br", "pageNumber": 1, "pageSize": 200, "index": "IFIX", "segment": "1"})
    print("  page:", d.get("page"), "header:", d.get("header"))
    res = d.get("results") or []
    print(f"  {len(res)} fundos; primeiro:", res[:2])
    print("  tipos:", collections.Counter(r.get("type") for r in res))
    for r in res:
        IFIX.append((r.get("cod"), r.get("asset"), r.get("part")))
    print("  carteira:", [(c, p) for c, _, p in IFIX])


DETALHE = {}


def b3_fundos():
    for nome, params in (("GetListedFundsSIG", {"typeFund": 7, "pageNumber": 1, "pageSize": 120}),
                         ("GetListedFundsSIG", {"language": "pt-br", "typeFund": 7, "pageNumber": 1, "pageSize": 120, "keyword": ""}),
                         ("GetListedFunds", {"typeFund": 7, "pageNumber": 1, "pageSize": 120})):
        try:
            d = b3(B3F + nome + "/", params)
            print(f"  {nome} {params}: page={d.get('page')} n={len(d.get('results') or [])}")
            print("   exemplo:", json.dumps((d.get("results") or [None])[:2], ensure_ascii=False)[:1500])
            break
        except Exception as e:  # noqa: BLE001
            print(f"  {nome} {params}: {e}")
    for nome, params in (("GetDetailFundSIG", {"typeFund": 7, "identifierFund": "HGLG"}),
                         ("GetDetailFund", {"typeFund": 7, "identifierFund": "HGLG"}),
                         ("GetDetailFundSIG", {"language": "pt-br", "typeFund": 7, "identifierFund": "HGLG"})):
        try:
            d = b3(B3F + nome + "/", params)
            print(f"  {nome} {params}:", json.dumps(d, ensure_ascii=False)[:3000])
            break
        except Exception as e:  # noqa: BLE001
            print(f"  {nome} {params}: {e}")
    for params in ({"cnpj": "11728688000147", "identifierFund": "HGLG", "typeFund": 7},
                   {"language": "pt-br", "cnpj": "11728688000147", "identifierFund": "HGLG", "typeFund": 7}):
        try:
            d = b3(B3F + "GetListedSupplementFunds/", params)
            print(f"  GetListedSupplementFunds {params}: chaves", list(d.keys()) if isinstance(d, dict) else type(d))
            cd = (d or {}).get("cashDividends") or []
            print(f"   cashDividends: {len(cd)}; primeiro {cd[:1]}; último {cd[-1:]}")
            print("   labels:", collections.Counter(x.get("label") for x in cd))
            datas = sorted(x.get("lastDatePrior", "")[-4:] + x.get("lastDatePrior", "")[3:5] for x in cd if x.get("lastDatePrior"))
            print("   data-com de", datas[:1], "a", datas[-1:])
            print("   resto:", json.dumps({k: v for k, v in d.items() if k != "cashDividends"}, ensure_ascii=False)[:2000])
            break
        except Exception as e:  # noqa: BLE001
            print(f"  GetListedSupplementFunds {params}: {e}")


def b3_todos():
    """Detalhe e proventos de cada fundo do IFIX."""
    sem_cnpj, sem_prov, labels, inicio = [], [], collections.Counter(), []
    for cod, _, _ in IFIX:
        raiz = cod[:4]
        try:
            det = b3(B3F + "GetDetailFundSIG/", {"typeFund": 7, "identifierFund": raiz})
            df = det.get("detailFund") or det
            cnpj = df.get("cnpj")
            DETALHE[cod] = det
        except Exception as e:  # noqa: BLE001
            print(f"  {cod}: detalhe falhou {e}")
            continue
        if not cnpj:
            sem_cnpj.append(cod)
            continue
        try:
            sup = b3(B3F + "GetListedSupplementFunds/", {"cnpj": cnpj, "identifierFund": raiz, "typeFund": 7})
        except Exception as e:  # noqa: BLE001
            print(f"  {cod}: proventos falharam {e}")
            continue
        cd = (sup or {}).get("cashDividends") or []
        DETALHE[cod]["_prov"] = cd
        if not cd:
            sem_prov.append(cod)
        labels.update(x.get("label") for x in cd)
        ds = sorted(x["lastDatePrior"][-4:] for x in cd if x.get("lastDatePrior"))
        if ds:
            inicio.append(ds[0])
        time.sleep(0.1)
    print("  sem CNPJ:", sem_cnpj)
    print("  sem proventos:", sem_prov)
    print("  labels:", labels)
    print("  primeiro ano de proventos:", sorted(collections.Counter(inicio).items()))
    k = next(iter(DETALHE))
    print("  detalhe exemplo:", json.dumps({x: y for x, y in DETALHE[k].items() if x != "_prov"}, ensure_ascii=False)[:2500])


# ------------------------------------------------------------------------------------------ COTAHIST
def ler(caminho, filtro):
    zf = zipfile.ZipFile(caminho)
    with zf.open(zf.namelist()[0]) as f:
        for l in f:
            if l[:2] == b"01" and filtro(l):
                yield l


def campos(l):
    return {"data": l[2:10].decode(), "bdi": l[10:12].decode(), "cod": l[12:24].strip().decode("latin-1"),
            "mercado": l[24:27].decode(), "nome": l[27:39].strip().decode("latin-1"), "espec": l[39:49].strip().decode("latin-1"),
            "ult": int(l[108:121]) / 100, "neg": int(l[147:152]), "vol": int(l[170:188]) / 100,
            "fator": int(l[210:217]), "isin": l[230:242].decode()}


def cotahist():
    diarios = sorted((FONTES / "cotahist").glob("COTAHIST_D*.ZIP"), key=lambda p: p.name[-8:-4] + p.name[-10:-8] + p.name[-12:-10])
    ult = diarios[-1]
    print("  último diário:", ult.name)
    por_bdi = collections.Counter()
    por_esp = collections.Counter()
    exemplos = {}
    for l in ler(ult, lambda l: l[24:27] == b"010"):
        c = campos(l)
        por_bdi[c["bdi"]] += 1
        if c["cod"].endswith(("11", "12", "13", "14", "15")):
            por_esp[(c["bdi"], c["espec"][:6])] += 1
            exemplos.setdefault((c["bdi"], c["espec"][:6]), []).append(c["cod"])
    print("  mercado à vista por CODBDI:", sorted(por_bdi.items()))
    for k, v in sorted(por_esp.items()):
        print(f"   bdi {k[0]} espec {k[1]!r}: {v} — {exemplos[k][:12]}")
    for l in ler(ult, lambda l: l[12:24].strip() in (b"HGLG11", b"KNRI11", b"MXRF11", b"BOVA11", b"KDIF11", b"RZAG11", b"BTLG11", b"HGLG12", b"JURO11")):
        print("  ", campos(l))
    # bdi 12 = fundos imobiliários? quem são os códigos fora do padrão
    fii = [campos(l) for l in ler(ult, lambda l: l[10:12] == b"12" and l[24:27] == b"010")]
    print(f"  bdi 12 à vista: {len(fii)} linhas; sufixos:", collections.Counter(c["cod"][4:] for c in fii))
    print("  ISIN prefixos:", collections.Counter(c["isin"][6:9] for c in fii))
    print("  vol total bdi 12 (R$ mi):", round(sum(c["vol"] for c in fii) / 1e6, 1))
    # liquidez média dos últimos 21 pregões
    vol = collections.defaultdict(float)
    for p in diarios[-21:]:
        for l in ler(p, lambda l: l[10:12] == b"12" and l[24:27] == b"010"):
            c = campos(l)
            vol[c["cod"]] += c["vol"] / 21
    vs = sorted(vol.values(), reverse=True)
    print("  fundos bdi 12 com negócio em 21 pregões:", len(vs), "; volume médio > R$1 mi:", sum(v > 1e6 for v in vs),
          "> R$500 mil:", sum(v > 5e5 for v in vs), "> R$100 mil:", sum(v > 1e5 for v in vs))
    COT["vol"] = vol
    COT["preco"] = {}
    for p in diarios[-5:]:
        for l in ler(p, lambda l: l[10:12] == b"12" and l[24:27] == b"010"):
            c = campos(l)
            COT["preco"][c["cod"]] = (c["data"], c["ult"], c["isin"])
    # arquivo anual: custo para reconstruir o histórico
    for ano in (2025,):
        dest = TMP / f"COTAHIST_A{ano}.ZIP"
        t0 = time.time()
        try:
            dest.write_bytes(get(f"https://bvmf.bmfbovespa.com.br/InstDados/SerHist/COTAHIST_A{ano}.ZIP", ua="previsibilidade-acoes/0.1", timeout=600))
        except Exception as e:  # noqa: BLE001
            print(f"  anual {ano}: {e}")
            continue
        t1 = time.time()
        n, cods = 0, set()
        for l in ler(dest, lambda l: l[10:12] == b"12" and l[24:27] == b"010"):
            n += 1
            cods.add(l[12:24].strip())
        print(f"  anual {ano}: {dest.stat().st_size/1e6:.1f} MB, download {t1-t0:.0f}s, leitura {time.time()-t1:.0f}s; bdi 12: {n} linhas, {len(cods)} códigos")
    for p in sorted((FONTES / "cotahist").glob("COTAHIST_A201*.ZIP"))[:1]:
        n, cods = 0, set()
        for l in ler(p, lambda l: l[10:12] == b"12" and l[24:27] == b"010"):
            n += 1
            cods.add(l[12:24].strip())
        print(f"  {p.name}: bdi 12: {n} linhas, {len(cods)} códigos")


COT = {}


# ------------------------------------------------------------------------------------------ cruzamento
def cruzar():
    ult = max(MENSAL)
    geral, compl = {}, {}
    for ano in (ult - 1, ult):
        zf = MENSAL[ano]
        for nome in zf.namelist():
            rows, _ = linhas(zf, nome)
            c = col_cnpj(rows[0])
            alvo = geral if "geral" in nome else compl if "complemento" in nome else None
            if alvo is None:
                continue
            for r in rows:
                k = (dig(r[c]), r["Data_Referencia"])
                if k not in alvo or r.get("Versao", "") >= alvo[k].get("Versao", ""):
                    alvo[k] = r
    por_isin = {}
    for (cnpj, ref), r in geral.items():
        isin = (r.get("Codigo_ISIN") or "").strip()
        if isin:
            if isin not in por_isin or ref > por_isin[isin][1]:
                por_isin[isin] = (cnpj, ref, r)
    print(f"  ISINs no informe mensal: {len(por_isin)}")
    hoje = date.today()
    tab = []
    for cod, asset, part in IFIX:
        p = COT["preco"].get(cod)
        isin = p[2] if p else None
        cnpj_b3 = ((DETALHE.get(cod) or {}).get("detailFund") or {}).get("cnpj")
        cnpj = por_isin.get(isin, (None,))[0]
        if not cnpj and cnpj_b3:
            cnpj = dig(cnpj_b3)
        meses = sorted((ref, r) for (c, ref), r in compl.items() if c == cnpj)
        if not meses:
            tab.append((cod, "sem informe mensal", isin, cnpj_b3))
            continue
        ref, r = meses[-1]
        vp = float(r["Valor_Patrimonial_Cotas"].replace(",", ".") or 0)
        dy_cvm = sum(float((x.get("Percentual_Dividend_Yield_Mes") or "0").replace(",", ".")) for _, x in meses[-12:])
        g = geral.get((cnpj, ref), {})
        prov = (DETALHE.get(cod) or {}).get("_prov") or []
        soma = 0.0
        for x in prov:
            try:
                d = datetime.strptime(x["lastDatePrior"], "%d/%m/%Y").date()
            except (ValueError, KeyError):
                continue
            if (x.get("label") or "").upper().startswith("REND") and (hoje - d).days <= 365:
                soma += float(str(x.get("rate")).replace(".", "").replace(",", "."))
        preco = p[1] if p else None
        tab.append((cod, ref, round(vp, 2), preco, round(preco / vp, 2) if preco and vp else None,
                    round(dy_cvm, 4), round(soma, 4), round(soma / preco * 100, 2) if preco else None,
                    round(soma / vp * 100, 2) if vp else None, round(COT["vol"].get(cod, 0) / 1e6, 2),
                    r.get("Total_Numero_Cotistas"), g.get("Segmento_Atuacao"), g.get("Mandato"), g.get("Tipo_Gestao"),
                    cnpj == (dig(cnpj_b3) if cnpj_b3 else cnpj), part))
    print("  cod | ref | VP | preço | P/VP | soma DY_mes CVM 12m | rend 12m B3 | DY preço % | DY VP % | vol R$mi | cotistas | segmento | mandato | gestão | cnpj B3=CVM | peso")
    for t in tab:
        print("  ", " | ".join(str(x) for x in t))


tentar("cache das fontes", cache)
tentar("CVM informe mensal", cvm_mensal)
tentar("CVM informe trimestral", cvm_trimestral)
tentar("B3 carteira do IFIX", b3_ifix)
tentar("B3 fundos (lista, detalhe, proventos)", b3_fundos)
tentar("B3 detalhe e proventos de cada fundo do IFIX", b3_todos)
tentar("COTAHIST", cotahist)
tentar("Cruzamento", cruzar)
