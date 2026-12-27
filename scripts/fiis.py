"""Cesta histórica do IFIX e cotações da B3. Rode depois de processar.py e historico.py.

Lê os ZIPs oficiais de scripts/sources/cotahist. A base publicada preserva os fechamentos
anteriores se o cache anual sair do disco. Não há inferência de rendimento pela cotação.
"""
import argparse
import json
import math
from collections import defaultdict
import zipfile
from datetime import date, timedelta
from pathlib import Path

import processar

RAIZ = Path(__file__).resolve().parent.parent
PASTA = RAIZ / "scripts/sources/cotahist"
PASTA_CVM = RAIZ / "scripts/sources/fiis"
URL_CVM = "https://dados.cvm.gov.br/dados/FII/DOC/INF_MENSAL/DADOS/inf_mensal_fii_{ano}.zip"
# Mais de um CNPJ declarou estes ISINs. Documentos de oferta da B3 em docs/fiis.md.
CNPJ_CONFERIDO = {"BRTRXFCTF003": "28.548.288/0001-52", "BRHSAFCTF004": "35.360.687/0001-50",
                  "BRXPMLCTF000": "28.757.546/0001-00"}
SAIDA = RAIZ / "data/fiis.js"
BOLETIM = "https://arquivos.b3.com.br/bdi/download/bdi/2026-10-30/BDI_02_20261030.pdf#page=21"
# IFIX, BDI n.º 208, pp. 21–22. Códigos conferidos com o nome de pregão no COTAHIST.
CESTA = """AFHI11 ALZR11 BBIG11 BCRI11 BPML11 BRCO11 BRCR11 BTCI11 BTHF11 BTLG11
CACR11 CLIN11 CPSH11 CPTS11 CYCR11 DEVA11 FATN11 GARE11 GGRC11 GTWR11
GZIT11 HABT11 HCTR11 HFOF11 HGBS11 HGCR11 HGLG11 HGRE11 HGRU11 HSAF11
HSLG11 HSML11 HTMX11 ICRI11 IRIM11 ITRI11 JSAF11 JSRE11 KCRE11 KFOF11
KISU11 KNCR11 KNHF11 KNHY11 KNIP11 KNRI11 KNSC11 KNUQ11 KORE11 LIFE11
LVBI11 MANA11 MCCI11 MCRE11 MFII11 MXRF11 OUJP11 PCIP11 PMLL11 PORD11
PSEC11 PVBI11 RBRL11 RBRP11 RBRR11 RBRX11 RBRY11 RBVA11 RCRB11 RECR11
RPRI11 RZAK11 RZAT11 RZTR11 SNCI11 SNEL11 SNFF11 SPXS11 TEPP11 TGAR11
TOPP11 TRBL11 TRXF11 TVRI11 URPR11 VCJR11 VGHF11 VGIP11 VGIR11 VGRI11
VILG11 VINO11 VISC11 VRTA11 WHGR11 XPCI11 XPLG11 XPML11 XPSF11""".split()
CODIGOS = {t.encode("ascii").ljust(12): t for t in CESTA}
PREFIXO = "window.FIIS="


def ler(arquivo):
    """Pregão, ticker, nome, preço por cota e volume financeiro em reais e ISIN."""
    with zipfile.ZipFile(arquivo) as z:
        with z.open(next(n for n in z.namelist() if n.upper().endswith(".TXT"))) as f:
            for r in f:
                if r[10:12] != b"12" or r[24:27] != b"010" or r[:2] != b"01":
                    continue
                ticker = CODIGOS.get(r[12:24])
                if not ticker:
                    continue
                d = r[2:10].decode()
                dia = date(int(d[:4]), int(d[4:6]), int(d[6:])).isoformat()
                fator = int(r[210:217]) or 1
                preco = int(r[108:121]) / 100 / fator
                if preco > 0:
                    yield dia, ticker, r[27:39].decode("latin-1").strip(), preco, int(r[170:188]) / 100, r[230:242].decode().strip()


def serie(pontos):
    """Não confundir mudança de escala com perda ou ganho. Isola a parte contínua mais recente."""
    for i in range(len(pontos) - 1, 0, -1):
        razao = pontos[i][1] / pontos[i - 1][1]
        if razao < 0.65 or razao > 1.5:
            return pontos[i:], pontos[i][0]
    return pontos, None


def montar(registros, anterior=None):
    anterior = anterior or {}
    por_ticker = {f["ticker"]: dict(f["historico"]) for f in anterior.get("fundos", [])}
    quebras = {f["ticker"]: f.get("quebra") for f in anterior.get("fundos", [])}
    atuais = {}
    for d, t, nome, preco, volume, isin in registros:
        por_ticker.setdefault(t, {})[d] = preco  # ZIP diário prevalece sobre o anual
        if t not in atuais or d >= atuais[t][0]:
            atuais[t] = (d, nome, preco, volume, isin)
    if not atuais:
        raise ValueError("Sem pregões do IFIX no cache COTAHIST.")
    fim = max(r[0] for r in atuais.values())
    if fim < anterior.get("cotacoes_em", ""):
        raise ValueError("As cotações recuariam. Última versão preservada.")
    inicio = min("2026-01-01", (date.fromisoformat(fim) - timedelta(days=395)).isoformat())
    fundos = []
    for t, (dia, nome, preco, volume, isin) in sorted(atuais.items()):
        if dia != fim:
            continue  # não apresentar uma cota de fundo descontinuado como atual
        pontos = sorted([d, p] for d, p in por_ticker[t].items() if inicio <= d <= fim)
        historico, quebra = serie(pontos)
        if quebra is None and quebras.get(t) == historico[0][0]:
            quebra = quebras[t]
        fundos.append(dict(ticker=t, nome=nome, isin=isin, preco=preco, volume=volume, data=dia,
                           historico=historico, quebra=quebra))
    return dict(cotacoes_em=fim, carteira_em="2026-10-30", fonte=BOLETIM, fundos=fundos)


def arquivos(pasta):
    anuais = sorted(pasta.glob("COTAHIST_A*.ZIP"))
    diarios = sorted(pasta.glob("COTAHIST_D*.ZIP"))
    return anuais[-2:] + diarios


def numero(valor):
    try:
        n = float(valor)
    except (ValueError, TypeError):
        return None
    return n if math.isfinite(n) else None


def dy_mensal(linha):
    """As três taxas vêm em fração. Um bloco inteiro zerado não atesta ausência de distribuição."""
    dy = numero(linha.get("Percentual_Dividend_Yield_Mes"))
    efetiva = numero(linha.get("Percentual_Rentabilidade_Efetiva_Mes"))
    patrimonial = numero(linha.get("Percentual_Rentabilidade_Patrimonial_Mes"))
    if None in (dy, efetiva, patrimonial) or not any((dy, efetiva, patrimonial)):
        return None
    if 0 <= dy <= .10 and abs(dy - (efetiva - patrimonial)) <= .00002:
        return dy
    return None


def escolher_informes(gerais, complementos, fim):
    """Última competência entregue por CNPJ, maior versão do mês. Só então associar o ISIN."""
    limite = (date.fromisoformat(fim) - timedelta(days=120)).isoformat()
    ultimos = {}
    for r in gerais:
        ref, entrega, cnpj = r["Data_Referencia"], r["Data_Entrega"], r["CNPJ_Fundo_Classe"]
        if not cnpj or not limite <= ref <= entrega <= fim or not r["Versao"].isdigit():
            continue
        chave = (ref, int(r["Versao"]), entrega)
        if cnpj not in ultimos or chave > ultimos[cnpj][0]:
            ultimos[cnpj] = (chave, r)
        elif chave == ultimos[cnpj][0] and r != ultimos[cnpj][1]:
            ultimos[cnpj] = (chave, None)
    candidatos = defaultdict(list)
    por_chave = {}
    for cnpj, ((ref, versao, _), r) in ultimos.items():
        if r is None:
            continue
        isin = r["Codigo_ISIN"].strip().upper()
        if len(isin) != 12 or cnpj != CNPJ_CONFERIDO.get(isin, cnpj):
            continue
        chave = (cnpj, ref, versao)
        candidatos[isin].append((chave, r))
        por_chave[chave] = None
    conflitos = set()
    for c in complementos:
        if not c["Versao"].isdigit():
            continue
        chave = (c["CNPJ_Fundo_Classe"], c["Data_Referencia"], int(c["Versao"]))
        if chave in por_chave:
            if por_chave[chave] and por_chave[chave] != c:
                conflitos.add(chave)
            por_chave[chave] = c
    resultado = {}
    for isin, linhas in candidatos.items():
        if len(linhas) != 1:
            continue
        (chave, r), = linhas
        if chave not in conflitos and por_chave[chave]:
            resultado[isin] = (r, por_chave[chave])
    return resultado


def incorporar(fundo, geral, c):
    """O preço é o do pregão. VP, cotistas e DY pertencem à competência do informe."""
    pl = numero(c.get("Patrimonio_Liquido"))
    cotas = numero(c.get("Cotas_Emitidas"))
    emitidas = numero(geral.get("Quantidade_Cotas_Emitidas"))
    vp = numero(c.get("Valor_Patrimonial_Cotas"))
    cotistas = numero(c.get("Total_Numero_Cotistas"))
    mes = geral["Data_Referencia"][:7]
    if not (cotas and cotas > 0 and emitidas == cotas and pl and pl > 0 and vp and vp > 0
            and math.isclose(vp, pl / cotas, rel_tol=.0001, abs_tol=.005)):
        vp = None
    posterior = fundo.get("quebra") and fundo["quebra"][:7] > mes
    fundo.update(cnpj=geral["CNPJ_Fundo_Classe"], razao=geral["Nome_Fundo_Classe"].strip(),
                 segmento=geral["Segmento_Atuacao"].strip() or None, competencia=mes,
                 entrega=geral["Data_Entrega"], versao=int(geral["Versao"]),
                 cotistas=int(cotistas) if cotistas and cotistas.is_integer() and cotistas > 0 else None,
                 data_cotistas=c.get("Data_Informacao_Numero_Cotistas") or None,
                 vp=vp, pvp=fundo["preco"] / vp if vp and not posterior else None, dy_mes=dy_mensal(c))


def informes(fim, atualizar):
    ano = int(fim[:4])
    fontes = []
    for a in (ano - 1, ano):
        caminho = PASTA_CVM / f"inf_mensal_fii_{a}.zip"
        if atualizar:
            try:
                processar.baixar(URL_CVM.format(ano=a), caminho, max_dias=1 if a == ano else 7)
            except OSError as exc:
                print(f"Informe CVM de {a} indisponível, verificando cache: {exc}")
        if caminho.exists():
            fontes.append((caminho, a))

    def linhas(tipo):
        for caminho, a in fontes:
            with zipfile.ZipFile(caminho) as z:
                yield from processar.ler_csv_zip(z, f"inf_mensal_fii_{tipo}_{a}.csv")

    return escolher_informes(linhas("geral"), linhas("complemento"), fim)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--atualizar", action="store_true", help="Atualizar o cache de informes da CVM.")
    args = parser.parse_args()
    anterior = {}
    if SAIDA.exists():
        anterior = json.loads(SAIDA.read_text(encoding="utf-8").strip()[len(PREFIXO):].rstrip(";"))
    dados = montar((r for arq in arquivos(PASTA) for r in ler(arq)), anterior)
    n = len(dados["fundos"])
    if n < len(CESTA) * .8:
        raise SystemExit("Cobertura inferior a 80% da cesta. Revise as fontes antes de publicar.")
    cvm = informes(dados["cotacoes_em"], args.atualizar)
    for fundo in dados["fundos"]:
        if fundo["isin"] in cvm:
            incorporar(fundo, *cvm[fundo["isin"]])
    n_vp = sum(f.get("vp") is not None for f in dados["fundos"])
    if n_vp < n * .8:
        raise SystemExit("Menos de 80% dos fundos com VP conciliado. Base anterior preservada.")
    print(f"CVM: {n_vp} fundos com VP conciliado.")
    saida = PREFIXO + json.dumps(dados, ensure_ascii=False, separators=(",", ":")) + ";\n"
    SAIDA.write_text(saida, encoding="utf-8")
    print(f"FIIs: {n} com pregão em {dados['cotacoes_em']}, dentre {len(CESTA)} na cesta.")


if __name__ == "__main__":
    main()
