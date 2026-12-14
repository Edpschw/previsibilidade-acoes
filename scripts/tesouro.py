"""Taxas do Tesouro Direto para a aba Tesouro (#/tesouro): as do último dia de cada título e, mês a mês desde
2005, o juro real de cerca de 10 anos (Tesouro IPCA+), a taxa prefixada de cerca de 5 anos (Tesouro Prefixado)
e a inflação implícita entre os dois.

    python3 scripts/tesouro.py      # roda sozinho no fim de scripts/historico.py

Fontes:
  - "Taxas dos Títulos Ofertados pelo Tesouro Direto", do Tesouro Nacional no portal Tesouro Transparente: um CSV
    atualizado todo dia, com todas as datas desde 2002 (título, vencimento, data-base, taxas e preços de compra e
    de venda da manhã). Licença ODbL, a mesma dos dados abertos da CVM: pode ser usado citando a fonte.
  - Selic do Banco Central: a meta definida pelo Copom (SGS 432) e a efetiva (SGS 1178), que é a que o Tesouro
    Selic paga, mais a taxa do título.

Saída: data/historico/_tesouro.js (window.TESOURO), que a aba carrega só quando abre. Taxas em fração ao ano
(0.0753 = 7,53%). Se o Tesouro Transparente falhar, usa o arquivo baixado da última vez; se o Banco Central
falhar, a Selic da execução anterior.
"""

import csv
import io
import json
import sys
import unicodedata
from collections import namedtuple
from datetime import date, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import processar as P  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
SAIDA = RAIZ / "data" / "historico" / "_tesouro.js"
URL = ("https://www.tesourotransparente.gov.br/ckan/dataset/df56aa42-484a-4a59-8184-7676580c81e3/resource/"
       "796d2059-14e9-44e3-80c9-2d9e30b405c1/download/precotaxatesourodireto.csv")
PAGINA = "https://www.tesourotransparente.gov.br/ckan/dataset/df56aa42-484a-4a59-8184-7676580c81e3"
ARQUIVO = P.FONTES / "tesouro" / "precotaxatesourodireto.csv"
INICIO_SERIE = 2005

# nome do título no arquivo (sem acento, minúsculo) → chave curta; a ordem é a da tela
TIPOS = {
    "tesouro selic": "selic",
    "tesouro reserva": "reserva",
    "tesouro prefixado": "prefixado",
    "tesouro prefixado com juros semestrais": "prefixado_juros",
    "tesouro ipca+": "ipca",
    "tesouro ipca+ com juros semestrais": "ipca_juros",
    "tesouro igpm+ com juros semestrais": "igpm_juros",
    "tesouro renda+ aposentadoria extra": "renda",
    "tesouro educa+": "educa",
}
ORDEM = list(TIPOS.values()) + ["outro"]
COLUNAS = {"tipo titulo": "tipo", "data vencimento": "venc", "data base": "base", "taxa compra manha": "compra",
           "taxa venda manha": "venda", "pu compra manha": "pu_compra", "pu venda manha": "pu_venda",
           "pu base manha": "pu_base"}

Linha = namedtuple("Linha", "tipo chave venc base compra venda pu_compra pu_venda pu_base")


# ---------------------------------------------------------------- leitura

def _sem_acento(txt):
    return "".join(c for c in unicodedata.normalize("NFD", txt) if unicodedata.category(c) != "Mn").strip().lower()


def chave(tipo):
    """Chave curta do título ("Tesouro IPCA+ com Juros Semestrais" → "ipca_juros"); "outro" se não conhece."""
    return TIPOS.get(" ".join(_sem_acento(tipo).split()), "outro")


def numero(txt):
    """'7,53' → 7.53; '20.498,23' → 20498.23; vazio → None."""
    txt = (txt or "").strip()
    if not txt:
        return None
    if "," in txt:
        txt = txt.replace(".", "").replace(",", ".")
    return float(txt)


def data_br(txt):
    """'11/12/2026' (ou '2026-12-11') → date."""
    txt = txt.strip()
    if "/" in txt:
        return datetime.strptime(txt, "%d/%m/%Y").date()
    return date.fromisoformat(txt[:10])


def decodificar(dados):
    try:
        return dados.decode("utf-8-sig")
    except UnicodeDecodeError:
        return dados.decode("latin-1")


def ler(texto):
    """Linhas do CSV (ponto e vírgula, vírgula decimal). Linha com data ilegível fica de fora; coluna que falta
    é erro (o formato mudou e é melhor parar do que publicar taxa errada)."""
    leitor = csv.reader(io.StringIO(texto), delimiter=";")
    cab = [_sem_acento(c) for c in next(leitor)]
    faltam = [c for c in COLUNAS if c not in cab]
    if faltam:
        raise ValueError(f"colunas que faltam no CSV do Tesouro: {faltam} (cabeçalho: {cab})")
    pos = {COLUNAS[c]: cab.index(c) for c in COLUNAS}
    out = []
    for row in leitor:
        if len(row) < len(cab) or not row[pos["tipo"]].strip():
            continue
        try:
            venc, base = data_br(row[pos["venc"]]), data_br(row[pos["base"]])
            nums = {k: numero(row[pos[k]]) for k in ("compra", "venda", "pu_compra", "pu_venda", "pu_base")}
        except ValueError:
            continue
        tipo = " ".join(row[pos["tipo"]].split())
        out.append(Linha(tipo, chave(tipo), venc, base, **nums))
    return out


# ---------------------------------------------------------------- contas

def a_venda(l):
    """O título estava à venda no dia: tem preço de compra (a taxa de compra do Tesouro Selic pode ser zero)."""
    return (l.pu_compra or 0) > 0 and l.compra is not None


def taxa(l):
    """Taxa de mercado do título no dia, em fração ao ano: a de compra; sem compra, a de venda (resgate)."""
    v = l.compra if a_venda(l) else l.venda
    return None if v is None else v / 100


def anos(de, ate):
    return (ate - de).days / 365.25


def escolher(linhas, chaves, alvo, minimo, maximo):
    """O título dos tipos pedidos com prazo mais perto de `alvo` anos, entre `minimo` e `maximo`."""
    cands = [l for l in linhas if l.chave in chaves and taxa(l) is not None and minimo <= anos(l.base, l.venc) <= maximo]
    return min(cands, key=lambda l: (abs(anos(l.base, l.venc) - alvo), l.venc)) if cands else None


def ponto(linhas):
    """Num dia: juro real de ~10 anos (Tesouro IPCA+; sem ele, o com juros semestrais), prefixado de ~5 anos e a
    inflação implícita entre o prefixado e o IPCA+ de vencimento mais perto dele (até 2 anos de diferença)."""
    real = escolher(linhas, ("ipca",), 10, 5, 15) or escolher(linhas, ("ipca_juros",), 10, 5, 15)
    pre = escolher(linhas, ("prefixado",), 5, 2, 8)
    infl = None
    if pre:
        pares = [l for l in linhas if l.chave in ("ipca", "ipca_juros") and taxa(l) is not None
                 and abs((l.venc - pre.venc).days) <= 731]
        if pares:
            par = min(pares, key=lambda l: (abs((l.venc - pre.venc).days), l.chave != "ipca"))
            infl = (1 + taxa(pre)) / (1 + taxa(par)) - 1
    return real, pre, infl


def serie_mensal(linhas, inicio=INICIO_SERIE):
    """Um ponto por mês, no último dia com taxas do mês, de `inicio` até o mês mais recente."""
    por_dia = {}
    for l in linhas:
        if l.base.year >= inicio:
            por_dia.setdefault(l.base, []).append(l)
    if not por_dia:
        return None
    ultimo_do_mes = {}
    for d in sorted(por_dia):
        ultimo_do_mes[d.strftime("%Y-%m")] = d
    meses = sorted(ultimo_do_mes)
    a, m = int(meses[0][:4]), int(meses[0][5:])
    todos = []
    while f"{a:04d}-{m:02d}" <= meses[-1]:
        todos.append(f"{a:04d}-{m:02d}")
        a, m = (a + 1, 1) if m == 12 else (a, m + 1)
    out = {"m0": todos[0], "real10": [], "venc_real10": [], "pre5": [], "venc_pre5": [], "infl5": []}
    for mes in todos:
        d = ultimo_do_mes.get(mes)
        real, pre, infl = ponto(por_dia[d]) if d else (None, None, None)
        out["real10"].append(round(taxa(real), 6) if real else None)
        out["venc_real10"].append(real.venc.isoformat() if real else None)
        out["pre5"].append(round(taxa(pre), 6) if pre else None)
        out["venc_pre5"].append(pre.venc.isoformat() if pre else None)
        out["infl5"].append(round(infl, 6) if infl is not None else None)
    return out


def do_dia(linhas):
    """Data-base mais recente e os títulos dela, na ordem da tela (tipo, vencimento)."""
    ultima = max(l.base for l in linhas)
    dia = sorted((l for l in linhas if l.base == ultima), key=lambda l: (ORDEM.index(l.chave), l.venc))
    fr = lambda v: None if v is None else round(v / 100, 6)  # noqa: E731
    return ultima, [{"tipo": l.chave, "nome": l.tipo, "venc": l.venc.isoformat(), "compra": fr(l.compra) if a_venda(l) else None,
                     "venda": fr(l.venda), "pu_compra": l.pu_compra if a_venda(l) else None, "pu_venda": l.pu_venda,
                     "a_venda": a_venda(l)} for l in dia]


def montar(linhas, selic=None):
    ultima, titulos = do_dia(linhas)
    return {
        "gerado_em": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "fonte": "Tesouro Nacional, portal Tesouro Transparente: Taxas dos Títulos Ofertados pelo Tesouro Direto (licença ODbL)",
        "url": PAGINA,
        "data": ultima.isoformat(),
        "selic": selic,
        "titulos": titulos,
        "serie": serie_mensal(linhas),
    }


# ---------------------------------------------------------------- fontes e saída

def selic_vigente(valores, hoje):
    """A meta da Selic em vigor em `hoje`, de [(data, % ao ano)] do SGS 432, que já traz os dias seguintes até o fim
    do ano: {valor: fração, data: o último dia até hoje, desde: o primeiro dia seguido com esse valor, ou None se ele
    vem desde o começo da lista}. None sem valor até hoje."""
    ate = sorted((d, v) for d, v in valores if d <= hoje)
    if not ate:
        return None
    d, v = ate[-1]
    k = len(ate) - 1
    while k > 0 and ate[k - 1][1] == v:
        k -= 1
    return {"valor": round(v / 100, 6), "data": d.isoformat(), "desde": ate[k][0].isoformat() if k > 0 else None}


def com_efetiva(meta, valores, hoje):
    """Junta à meta a Selic efetiva mais recente até hoje, de [(data, % ao ano)] do SGS 1178: {efetiva: fração,
    efetiva_em: data}. Sem a meta ou sem a efetiva, devolve a meta como veio."""
    ate = sorted(x for x in valores if x[0] <= hoje)
    if meta and ate:
        meta = dict(meta, efetiva=round(ate[-1][1] / 100, 6), efetiva_em=ate[-1][0].isoformat())
    return meta


def meta_selic(hoje):
    """Meta da Selic em vigor hoje (SGS 432) e a Selic efetiva mais recente (SGS 1178, anualizada na base de 252 dias
    úteis: é a que o Tesouro Selic rende, em geral um pouco abaixo da meta), deste ano e do anterior; None se o BCB
    não responder."""
    import historico as H  # importado aqui: historico.py chama este script no fim
    anos = (hoje.year - 1, hoje.year)
    meta = selic_vigente([x for a in anos for x in H.serie_sgs(432, a, hoje, False)], hoje)
    return com_efetiva(meta, [x for a in anos for x in H.serie_sgs(1178, a, hoje, False)], hoje)


def anterior(destino=SAIDA):
    """O conteúdo do arquivo gravado na execução anterior ({} se não há ou não dá para ler)."""
    try:
        texto = destino.read_text(encoding="utf-8")
        return json.loads(texto[texto.index("window.TESOURO=") + len("window.TESOURO="):].rstrip().rstrip(";"))
    except (OSError, ValueError):
        return {}


def selic_ou_anterior(nova, velha):
    """A Selic desta execução; se o Banco Central não respondeu, a da anterior. Sem a efetiva de hoje, a efetiva
    anterior fica (com a data dela) enquanto a meta for a mesma."""
    if not nova:
        return velha or None
    if nova.get("efetiva") is None and velha and velha.get("efetiva") is not None and velha.get("valor") == nova.get("valor"):
        return dict(nova, efetiva=velha["efetiva"], efetiva_em=velha.get("efetiva_em"))
    return nova


def escrever(dados, destino=SAIDA):
    js = json.dumps(dados, ensure_ascii=False, separators=(",", ":"))
    destino.parent.mkdir(parents=True, exist_ok=True)
    temp = destino.with_name(destino.name + ".parcial")
    temp.write_text(f"// Gerado por scripts/tesouro.py — não edite à mão.\nwindow.TESOURO={js};\n", encoding="utf-8")
    temp.replace(destino)


def main():
    hoje = date.today()
    try:
        P.baixar(URL, ARQUIVO, forcar=True)
    except Exception as e:  # noqa: BLE001
        if not ARQUIVO.exists():
            raise
        print(f"  Tesouro Transparente indisponível ({e}); usa o arquivo guardado")
    linhas = ler(decodificar(ARQUIVO.read_bytes()))
    if not linhas:
        raise ValueError("CSV do Tesouro sem linhas")
    dados = montar(linhas, selic_ou_anterior(meta_selic(hoje), anterior().get("selic")))
    escrever(dados)
    s = dados["serie"] or {}
    real = [v for v in s.get("real10") or [] if v is not None]
    print(f"  {len(linhas)} linhas; {len(dados['titulos'])} títulos em {dados['data']} "
          f"({sum(t['a_venda'] for t in dados['titulos'])} à venda); série de {s.get('m0')} "
          f"({len(real)} meses com juro real); Selic {dados['selic']}")


if __name__ == "__main__":
    main()
