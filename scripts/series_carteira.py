"""Cotações exclusivas da Carteira. Atualiza a série publicada com o cache da B3."""
import json
import zipfile
from datetime import date, timedelta
from pathlib import Path

from historico import compactar_datas, compactar_precos, ler_base

RAIZ = Path(__file__).resolve().parents[1]
ARQUIVO = RAIZ / "data/historico/_carteira.js"
PREFIXO = "window.SERIES_CARTEIRA="
ATIVOS = {"BOVA11", "IVVB11", "AMER3", "BHIA3"}


def ler(arquivo, permitidos):
    # ETFs usam BDI 14. O regime especial 58 também tem negócios à vista.
    with zipfile.ZipFile(arquivo) as z, z.open(z.namelist()[0]) as f:
        for l in f:
            if l[:2] != b"01" or l[24:27] != b"010":
                continue
            t = l[12:24].strip().decode("latin-1")
            if t not in permitidos:
                continue
            d = date.fromisoformat(l[2:10].decode()).isoformat()
            p = int(l[108:121]) / 100 / (int(l[210:217]) or 1)
            if p > 0:
                yield t, d, p


def abrir(h):
    d, p = date.fromisoformat(h["d0"]), h["p0"]
    serie = {d.isoformat(): p / h["esc"]}
    for dd, dp in zip(h["dd"], h["dp"], strict=True):
        d += timedelta(days=dd)
        p += dp
        serie[d.isoformat()] = p / h["esc"]
    return serie


def compactar(t, serie, ev, pv):
    dias = sorted(serie)
    return dict(t=t, ate=dias[-1], ev=ev, pv=pv, **compactar_datas(dias),
                **compactar_precos([serie[d] for d in dias]))


def salvar(dados):
    js = json.dumps(dados, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    ARQUIVO.write_text(PREFIXO + js + ";\n", encoding="utf-8")


def atualizar():
    dados = json.loads(ARQUIVO.read_text(encoding="utf-8").removeprefix(PREFIXO).strip().removesuffix(";"))
    fim = ler_base()["cotacoes_em"]
    inicio = min(dados[t]["ate"] for t in ATIVOS)
    if inicio >= fim:
        return
    pasta = RAIZ / "scripts/sources/cotahist"
    series = {t: abrir(dados[t]) for t in ATIVOS}
    arquivos = []
    if (date.fromisoformat(fim) - date.fromisoformat(inicio)).days > 7:
        arquivos.extend(sorted(pasta.glob("COTAHIST_A2*.ZIP")))
    arquivos.extend(sorted(pasta.glob("COTAHIST_D*.ZIP")))
    for arquivo in arquivos:
        sufixo = arquivo.stem[10:]
        if arquivo.stem.startswith("COTAHIST_A"):
            if sufixo < inicio[:4]:
                continue
        elif sufixo[4:] + sufixo[2:4] + sufixo[:2] <= inicio.replace("-", ""):
            continue
        for t, d, preco in ler(arquivo, ATIVOS):
            if dados[t]["ate"] < d <= fim:
                series[t][d] = preco
    for t, serie in series.items():
        h = dados[t]
        dias = sorted(serie)
        for a, b in zip(dias, dias[1:]):
            if b > h["ate"] and not 0.4 < serie[b] / serie[a] < 2.5:
                raise ValueError(f"Verificar evento de {t} em {b}")
        dados[t] = compactar(t, serie, h["ev"], h["pv"])
        if dias[-1] < fim:
            print(f"::warning::{t} permanece em {dias[-1]}")
    salvar(dados)


if __name__ == "__main__":
    atualizar()
