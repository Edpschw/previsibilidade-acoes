"""Catálogo de preços para a carteira, sem alterar o universo de empresas."""
import hashlib
import json
import re
import zipfile
from collections import Counter
from datetime import date
from pathlib import Path

from series_carteira import RAIZ, abrir, compactar
from historico import ler_base

PASTA = RAIZ / "data/historico"
INDICE = PASTA / "_catalogo.js"
PREFIXO = "window.CATALOGO_B3="
# O BDI 14 inclui fundos de várias classes. Não presumir ETF pelo sufixo 11.
ETFS = set("""BOVA11 IVVB11 SMAL11 BOVV11 BOVB11 BOVX11 BOVS11 XBOV11
BRAX11 PIBB11 FIND11 DIVO11 DIVD11 ECOO11 GOVE11 MATB11 ISUS11 SMAC11
SPXI11 NASD11 WRLD11 GOLD11 HASH11 QBTC11 QETH11 BITH11 ETHE11 DEFI11
XINA11 XFIX11 XDIV11 XVAL11 TECK11 ACWI11 ALUG11 USTK11 IBOB11 BBOV11
BBSD11 SPXB11 SPYI11 NSDV11 NDIV11 DOLX11 BBOI11 WEB311""".split())


def classe(bdi, especie, nome, t):
    if bdi in ("02", "05", "06", "07", "08", "58") and re.fullmatch("ON|PN[A-D]?|UNT", especie):
        return "acao"
    if bdi in ("34", "35", "36") and especie.startswith("DR"):
        return "bdr"
    if especie != "CI" or bdi not in ("12", "13", "14"):
        return None
    if nome.startswith("FII "):
        return "fii"
    if nome.startswith("FIAG"):
        return "fiagro"
    if t in ETFS or nome.startswith("ETF "):
        return "etf"
    return "fundo"


def ler(arquivo, fim):
    with zipfile.ZipFile(arquivo) as z, z.open(z.namelist()[0]) as f:
        for l in f:
            if l[:2] != b"01" or l[24:27] != b"010" or l[52:56].strip() != b"R$":
                continue
            t = l[12:24].strip().decode("latin-1")
            if not re.fullmatch(r"[A-Z0-9]{4}\d{1,2}", t):
                continue
            nome = l[27:39].decode("latin-1").strip()
            especie = l[39:49].decode("latin-1").strip().split()
            grupo = classe(l[10:12].decode(), especie[0] if especie else "", nome, t)
            if not grupo:
                continue
            dia = date.fromisoformat(l[2:10].decode()).isoformat()
            isin = l[230:242].decode("latin-1").strip()
            preco = int(l[108:121]) / 100 / (int(l[210:217]) or 1)
            if dia <= fim and preco > 0 and re.fullmatch("[A-Z0-9]{12}", isin):
                yield t, dia, preco, nome, grupo, isin, int(l[170:188])


def ler_js(arq):
    return json.loads(arq.read_text(encoding="utf-8").split("=", 1)[1].strip().removesuffix(";"))


def gravar(arq, prefixo, dados):
    js = prefixo + json.dumps(dados, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + ";\n"
    arq.write_text(js, encoding="utf-8")
    return hashlib.sha256(js.encode()).hexdigest()[:12]


def gerar(arquivos, fim, inicial=False):
    # Um único ISIN por série. Cortar a série diante de uma quebra de preço
    # importante sem evento confirmado, sem estimar fator a partir do salto.
    historicos, meta = {}, {}
    if not inicial:
        indice = ler_js(INDICE)
        if fim <= indice["fim"]:
            return
        meta = indice["ativos"]
        for letra in indice["versoes"]:
            for t, h in ler_js(PASTA / f"_cot_{letra}.js").items():
                historicos[t] = abrir(h)
    novos = {}
    for arq in arquivos:
        for t, d, p, nome, grupo, isin, volume in ler(arq, fim):
            novos.setdefault(t, {})[d] = (p, nome, grupo, isin, volume)
    if not novos or max(max(dias) for dias in novos.values()) < fim:
        raise ValueError("Falta o último pregão no catálogo")
    for t, itens in novos.items():
        serie = historicos.setdefault(t, {})
        for d in sorted(itens):
            p, nome, grupo, isin, volume = itens[d]
            if t in meta:
                anterior = meta[t]
                if d <= anterior[3]:
                    continue
                if anterior[2] != isin or grupo != anterior[1] or not 0.58 < p / serie[anterior[3]] < 1.75:
                    serie.clear()
            serie[d] = p
            meta[t] = [nome, grupo, isin, d, volume]
    blocos = {}
    for t, serie in historicos.items():
        blocos.setdefault(t[0], {})[t] = compactar(t, serie, [], None)
    versoes = {}
    for letra, bloco in blocos.items():
        versoes[letra] = gravar(PASTA / f"_cot_{letra}.js", f"window.COT_B3_{letra}=", bloco)
    gravar(INDICE, PREFIXO, {"fim": fim, "ativos": meta, "versoes": versoes})
    print("Catálogo por classe", Counter(m[1] for m in meta.values()))


def atualizar():
    pasta = RAIZ / "scripts/sources/cotahist"
    fim = ler_base()["cotacoes_em"]
    anterior = ler_js(INDICE)["fim"]
    arquivos = []
    for arq in pasta.glob("COTAHIST_D*.ZIP"):
        s = arq.stem[10:]
        if anterior < f"{s[4:]}-{s[2:4]}-{s[:2]}" <= fim:
            arquivos.append(arq)
    if (date.fromisoformat(fim) - date.fromisoformat(anterior)).days > 7:
        arquivos[:0] = sorted(pasta.glob("COTAHIST_A2*.ZIP"))
    gerar(arquivos, fim)


if __name__ == "__main__":
    atualizar()
