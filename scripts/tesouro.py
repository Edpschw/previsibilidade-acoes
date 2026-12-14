"""Taxas do Tesouro Direto para a aba Tesouro (#/tesouro): as do último dia de cada título e, mês a mês desde
2005, o juro real de cerca de 10 anos (Tesouro IPCA+), a taxa prefixada de cerca de 5 anos (Tesouro Prefixado)
e a inflação implícita entre os dois.

    python3 scripts/tesouro.py      # roda sozinho no fim de scripts/historico.py

Fontes:
  - "Taxas dos Títulos Ofertados pelo Tesouro Direto", do Tesouro Nacional no portal Tesouro Transparente: um CSV
    atualizado todo dia, com todas as datas desde 31/12/2004 (título, vencimento, data-base, taxas e preços de compra
    e de venda da manhã). Licença ODbL, a mesma dos dados abertos da CVM: pode ser usado citando a fonte.
  - Selic do Banco Central: a meta definida pelo Copom (SGS 432) e a efetiva (SGS 1178), que é a que o Tesouro
    Selic paga, mais a taxa do título.
  - IPCA do IBGE (número-índice, tabela 1737 do SIDRA): o valor nominal atualizado dos títulos IPCA+, que dá o valor
    dos juros semestrais, das parcelas do Renda+ e do Educa+ e do resgate no vencimento.

Saídas, que cada aba carrega só quando abre:
  - data/historico/_tesouro.js (window.TESOURO), da aba Tesouro. Taxas em fração ao ano (0.0753 = 7,53%).
  - data/historico/_tesouro_simular.js (window.TESOURO_SIM), da aba Simular: dia a dia desde 2010, o Tesouro Selic
    como índice e o Tesouro Prefixado e o Tesouro IPCA+ que dava para comprar em cada dia, com preço e taxa, para
    comparar a compra de ações com a do Tesouro no mesmo dia.
  - data/historico/tesouro/<CÓDIGO>.js (window.TITULOS), da aba Carteira: um arquivo por título, com os preços de
    compra e de venda de cada dia e o que ele pagou (juros, parcelas e vencimento); e
    data/historico/_tesouro_titulos.js (window.TESOURO_TITULOS), a lista dos títulos para escolher no lançamento.
Se o Tesouro Transparente falhar, usa o arquivo baixado da última vez; se o Banco Central falhar, a Selic da
execução anterior; se o IBGE falhar, o IPCA baixado da última vez.
"""

import bisect
import csv
import io
import json
import sys
import unicodedata
from collections import defaultdict, namedtuple
from datetime import date, datetime
from decimal import ROUND_DOWN, Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import processar as P  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
SAIDA = RAIZ / "data" / "historico" / "_tesouro.js"
SAIDA_SIMULAR = RAIZ / "data" / "historico" / "_tesouro_simular.js"
URL = ("https://www.tesourotransparente.gov.br/ckan/dataset/df56aa42-484a-4a59-8184-7676580c81e3/resource/"
       "796d2059-14e9-44e3-80c9-2d9e30b405c1/download/precotaxatesourodireto.csv")
PAGINA = "https://www.tesourotransparente.gov.br/ckan/dataset/df56aa42-484a-4a59-8184-7676580c81e3"
ARQUIVO = P.FONTES / "tesouro" / "precotaxatesourodireto.csv"
INICIO_SERIE = 2005
INICIO_SIMULAR = date(2010, 1, 1)   # a aba Simular aceita compras desde 2010 (simular.js)
# o título sem cupom que o Simular compra em cada dia: o à venda com vencimento mais perto de 5 anos (prefixado) e de
# 10 anos (IPCA+), as mesmas referências da série mensal da aba Tesouro: (alvo, mínimo, máximo) em anos
COMPRA_SIMULAR = {"prefixado": (5, 2, 8), "ipca": (10, 5, 15)}
ESCALA_SELIC = 1e8   # retorno diário do Tesouro Selic em inteiros (51100 = 0,0511% no dia)

# aba Carteira: um arquivo por título e a lista deles
PASTA_CARTEIRA = RAIZ / "data" / "historico" / "tesouro"
SAIDA_TITULOS = RAIZ / "data" / "historico" / "_tesouro_titulos.js"
URL_IPCA = "https://apisidra.ibge.gov.br/values/t/1737/n1/all/v/2266/p/all"   # IPCA, número-índice (dez/1993 = 100)
ARQUIVO_IPCA = P.FONTES / "ibge" / "ipca_numero_indice.json"
# Código do título na carteira: T, a letra do tipo e o vencimento em aammdd (TB350515 = IPCA+ com juros de
# 15/05/2035). Cabe na regra do banco das contas (4 a 8 letras e números, db/carteira.sql) e não se confunde com
# ação nem com BDR (4 letras e 1 ou 2 números). O Tesouro IGP-M+ fica de fora: os juros dele dependem do IGP-M da
# FGV, que não tem fonte aberta com o número-índice.
LETRA = {"selic": "S", "prefixado": "P", "prefixado_juros": "F", "ipca": "I", "ipca_juros": "B", "renda": "R", "educa": "E"}
CURTO = {"selic": "Selic", "prefixado": "Prefixado", "prefixado_juros": "Prefixado com Juros", "ipca": "IPCA+",
         "ipca_juros": "IPCA+ com Juros", "renda": "Renda+", "educa": "Educa+"}
PARCELAS = {"renda": 240, "educa": 60}            # parcelas mensais do Renda+ (20 anos) e do Educa+ (5 anos)
CUPOM_PREFIXADO = Decimal("48.808848")            # juros de cada semestre por título: 1.000 × (1,10^½ − 1)
FATOR_CUPOM_IPCA = Decimal("0.029563")            # juros de cada semestre sobre o valor nominal: 1,06^½ − 1
SEIS = Decimal("0.000001")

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


def comprado(linhas, chave_, alvo, minimo, maximo):
    """O título sem cupom do tipo `chave_` que o Simular compra no dia: entre os à venda, o de vencimento mais perto de
    `alvo` anos dentro de `minimo` a `maximo`; sem nenhum nessa faixa, o mais perto de `alvo` entre todos à venda."""
    venda = [l for l in linhas if l.chave == chave_ and a_venda(l)]
    return escolher(venda, (chave_,), alvo, minimo, maximo) or escolher(venda, (chave_,), alvo, 0, 100)


def diferencas(valores):
    """[10, 12, None, 11] → [10, 2, None, -1]: o primeiro número inteiro, depois a diferença para o último número
    (o mesmo jeito dos preços em data/historico/<TICKER>.js); None fica None."""
    out, ultimo = [], 0
    for v in valores:
        if v is None:
            out.append(None)
        else:
            out.append(v - ultimo)
            ultimo = v
    return out


def indice_selic(datas, por_dia):
    """Retorno diário do Tesouro Selic, em inteiros de 1/ESCALA_SELIC: o preço de venda (recompra pelo Tesouro) do mesmo
    título de um dia com taxas para o seguinte. Usa o de vencimento mais curto com mais de 30 dias pela frente e só
    troca quando ele some. O primeiro dia é 0; dia sem título nos dois dias, None."""
    out, ref = [0], None
    for ant, dia in zip(datas, datas[1:]):
        hoje_ = {l.venc: l for l in por_dia[dia] if l.chave == "selic" and (l.pu_venda or 0) > 0}
        ontem = {l.venc: l for l in por_dia[ant] if l.chave == "selic" and (l.pu_venda or 0) > 0}
        comuns = sorted(v for v in hoje_ if v in ontem and (v - dia).days > 30)
        if ref not in comuns:
            ref = comuns[0] if comuns else None
        out.append(round((hoje_[ref].pu_venda / ontem[ref].pu_venda - 1) * ESCALA_SELIC) if ref else None)
    return out


def resgate(chave_, ultima_linha):
    """Quanto o título sem cupom paga no vencimento: R$ 1.000 no prefixado; no IPCA+, o valor nominal atualizado, que
    é o preço de venda do último dia com preço antes do vencimento (com a liquidação no dia seguinte, esse preço já
    está a um dia útil do vencimento)."""
    if chave_ == "prefixado":
        return 1000.0
    return round(ultima_linha.pu_venda, 2) if ultima_linha else None


def para_simular(linhas, inicio=INICIO_SIMULAR):
    """Os dados da comparação com o Tesouro na aba Simular, dia a dia desde `inicio`:
      d0, dd: o primeiro dia com taxas e os dias corridos até cada um dos seguintes;
      selic: retorno diário do Tesouro Selic (indice_selic);
      prefixado e ipca: o título que o Simular compra em cada dia (comprado), com
        trocas: [[dia, k]] — a partir do dia (posição em d0/dd), o título é vencs[k] (None: nenhum à venda);
        pu: preço de compra em centavos; taxa: taxa de compra em centésimos de ponto (753 = 7,53% ao ano), as duas
          em diferenças (diferencas); None nos dias sem título;
        vencs: [{venc, pu, taxa}] com o preço e a taxa de venda do último dia, se o título ainda existe, ou
          [{venc, resgate}] com o valor pago no vencimento, se já venceu.
    None sem dias."""
    por_dia, ultima_de = {}, {}
    for l in linhas:
        if l.base >= inicio:
            por_dia.setdefault(l.base, []).append(l)
        if (l.pu_venda or 0) > 0 and l.base < l.venc:
            k = (l.chave, l.venc)
            if k not in ultima_de or l.base > ultima_de[k].base:
                ultima_de[k] = l
    datas = sorted(por_dia)
    if not datas:
        return None
    ultima = datas[-1]
    out = {"d0": datas[0].isoformat(), "dd": [(b - a).days for a, b in zip(datas, datas[1:])],
           "selic": indice_selic(datas, por_dia)}
    for chave_, (alvo, minimo, maximo) in COMPRA_SIMULAR.items():
        vencs, posicao, trocas, pus, taxas, atual = [], {}, [], [], [], "inicio"
        for i, dia in enumerate(datas):
            l = comprado(por_dia[dia], chave_, alvo, minimo, maximo)
            k = None
            if l:
                k = posicao.setdefault(l.venc, len(vencs))
                if k == len(vencs):
                    vencs.append(l.venc)
            if k != atual:
                trocas.append([i, k])
                atual = k
            pus.append(round(l.pu_compra * 100) if l else None)
            taxas.append(round(l.compra * 100) if l else None)
        info = []
        for v in vencs:
            hoje_ = next((l for l in por_dia[ultima] if l.chave == chave_ and l.venc == v and (l.pu_venda or 0) > 0), None)
            if hoje_:
                info.append({"venc": v.isoformat(), "pu": hoje_.pu_venda,
                             "taxa": None if hoje_.venda is None else round(hoje_.venda / 100, 6)})
            elif v <= ultima:
                info.append({"venc": v.isoformat(), "resgate": resgate(chave_, ultima_de.get((chave_, v)))})
            else:   # ainda não venceu, mas sem preço no último dia: o último preço de venda que houve
                ult = ultima_de.get((chave_, v))
                info.append({"venc": v.isoformat(), "pu": ult.pu_venda if ult else None, "em": ult.base.isoformat() if ult else None,
                             "taxa": None if not ult or ult.venda is None else round(ult.venda / 100, 6)})
        out[chave_] = {"vencs": info, "trocas": trocas, "pu": diferencas(pus), "taxa": diferencas(taxas)}
    return out


# ---------------------------------------------------------------- aba Carteira: um arquivo por título

NOME = {"selic": "Tesouro Selic", "prefixado": "Tesouro Prefixado", "prefixado_juros": "Tesouro Prefixado com Juros Semestrais",
        "ipca": "Tesouro IPCA+", "ipca_juros": "Tesouro IPCA+ com Juros Semestrais",
        "renda": "Tesouro Renda+ Aposentadoria Extra", "educa": "Tesouro Educa+"}


def codigo(chave_, venc):
    """Código do título na carteira (LETRA): Tesouro IPCA+ com Juros Semestrais de 15/05/2035 → TB350515."""
    return "T" + LETRA[chave_] + venc.strftime("%y%m%d")


def ano_do_nome(chave_, venc):
    """O ano do nome do título: o do vencimento; no Renda+, o da aposentadoria (19 anos antes do vencimento, que é o
    da última das 240 parcelas); no Educa+, o da primeira parcela (4 anos antes)."""
    return venc.year - 19 if chave_ == "renda" else venc.year - 4 if chave_ == "educa" else venc.year


def mes_somado(dia, meses):
    """O mesmo dia do mês, `meses` meses depois (antes, se negativo)."""
    m = dia.month - 1 + meses
    return dia.replace(year=dia.year + m // 12, month=m % 12 + 1)


def ler_ipca(texto):
    """JSON da tabela 1737 do SIDRA (IBGE) → {"aaaamm": número-índice}; mês sem número ("...") fica de fora."""
    out = {}
    for d in json.loads(texto)[1:]:
        try:
            out[str(d["D3C"])] = Decimal(str(d["V"]).strip())
        except (KeyError, ArithmeticError, ValueError):
            continue
    return out


def vna_ipca(dia, indice):
    """Valor nominal atualizado dos títulos IPCA+ no dia 15 do mês de `dia`: R$ 1.000 em 15/07/2000 corrigidos pelo
    IPCA até o mês anterior (o número-índice dele sobre o de junho de 2000), truncado em 6 casas, como na conta do
    Tesouro. None se falta o índice."""
    a, m = (dia.year, dia.month - 1) if dia.month > 1 else (dia.year - 1, 12)
    i, base = indice.get(f"{a}{m:02d}"), indice.get("200006")
    if i is None or not base:
        return None
    fator = (i / base).quantize(Decimal("1e-16"), rounding=ROUND_DOWN)
    return (Decimal(1000) * fator).quantize(SEIS, rounding=ROUND_DOWN)


def agenda(chave_, venc):
    """As datas marcadas em que o título paga, do vencimento para trás: [(data, tipo, parcela)].
    Juros semestrais: nos dias 1º (prefixado) ou 15 (IPCA+) do mês do vencimento e de 6 meses antes; Renda+ e
    Educa+: dia 15 de cada mês das N parcelas (a primeira em janeiro do ano do nome); os outros, só o vencimento."""
    if chave_ in ("prefixado_juros", "ipca_juros"):
        datas, d = [], venc
        while d.year >= 2000:
            datas.append((d, "vencimento" if d == venc else "juros", None))
            d = mes_somado(d, -6)
        return datas
    if chave_ in PARCELAS:
        n, ini = PARCELAS[chave_], date(ano_do_nome(chave_, venc), 1, 15)
        return [(mes_somado(ini, k - 1), "vencimento" if k == n else "amortizacao", k) for k in range(n, 0, -1)]
    return [(venc, "vencimento", None)]


def resgate_selic(ls, pagamento, util):
    """Tesouro Selic no vencimento: o valor nominal corrigido pela Selic até o dia do pagamento, que o arquivo não traz.
    Sai do preço de venda do último dia com preço (a um dia útil do fim, já é quase o valor nominal), corrigido pelo
    ritmo diário do preço nos 5 dias úteis anteriores, pelos dias úteis que faltavam até o pagamento."""
    ult = ls[-6:]
    passos = len(ult) - 1
    ritmo = (ult[-1].pu_venda / ult[0].pu_venda) ** (1 / passos) if passos else 1.0
    du = sum(1 for d in util if ult[-1].base < d <= pagamento)
    return Decimal(str(round(ult[-1].pu_venda * ritmo ** du, 6)))


def fluxos(chave_, venc, ls, util, indice):
    """O que o título pagou por unidade depois do primeiro dia com preço (ls: as linhas dele, em ordem), cada
    pagamento no primeiro dia útil em ou depois da data marcada (util: os dias com preços no arquivo, em ordem), até o
    último dia do arquivo: [[pagamento, valor, tipo, fração, data marcada, data marcada anterior]]
      tipo: "juros" (cupom semestral), "amortizacao" (parcela mensal do Renda+ e do Educa+) ou "vencimento" (o resgate,
        com o último cupom ou a última parcela);
      fração: quanto do principal que ainda restava sai nesse pagamento (0 nos juros, 1 no vencimento);
      data marcada anterior (só nos juros): para a regra do primeiro cupom, em que o IR vai só sobre a parte dele
        desde a compra.
    None se falta o IPCA de um pagamento que já aconteceu (fica o arquivo da execução anterior)."""
    inicio, out = ls[0].base, []
    n = PARCELAS.get(chave_)
    ta = (Decimal(100) / n).quantize(SEIS, rounding=ROUND_DOWN) if n else None
    for marcada, tipo, k in sorted(agenda(chave_, venc)):
        if marcada <= inicio:
            continue
        i = bisect.bisect_left(util, marcada)
        if i == len(util):
            break   # ainda não aconteceu
        pagamento = util[i]
        vna = vna_ipca(marcada, indice) if chave_ in ("ipca", "ipca_juros", "renda", "educa") else None
        if chave_ in ("ipca", "ipca_juros", "renda", "educa") and vna is None:
            print(f"  sem o IPCA para o pagamento de {marcada} de {codigo(chave_, venc)}")
            return None
        fracao, anterior = Decimal(1), None
        if chave_ == "selic":
            valor = resgate_selic(ls, pagamento, util)
        elif chave_ == "prefixado":
            valor = Decimal(1000)
        elif chave_ == "prefixado_juros":
            valor = CUPOM_PREFIXADO + (1000 if tipo == "vencimento" else 0)
        elif chave_ == "ipca":
            valor = vna
        elif chave_ == "ipca_juros":
            valor = (vna * (FATOR_CUPOM_IPCA + (1 if tipo == "vencimento" else 0))).quantize(SEIS, rounding=ROUND_DOWN)
        else:   # parcela k do Renda+ ou do Educa+: Ta% do valor nominal (a última leva o que sobra do truncamento)
            parte = ta if k < n else Decimal(100) - (n - 1) * ta
            valor = (vna * parte / 100).quantize(SEIS, rounding=ROUND_DOWN)
            fracao = parte / (Decimal(100) - (k - 1) * ta)
        if tipo == "juros":
            fracao, anterior = Decimal(0), mes_somado(marcada, -6).isoformat()
        out.append([pagamento.isoformat(), float(valor), tipo, round(float(fracao), 10), marcada.isoformat(), anterior])
    return out


def para_carteira(linhas, indice):
    """Os títulos para a aba Carteira: ({código: dados do arquivo do título}, a lista para escolher no lançamento).
    Dados de cada título, com preços em centavos e taxas em centésimos de ponto, em diferenças (diferencas), como os
    de data/historico/<TICKER>.js:
      t, tipo, nome, curto, venc; d0, dd: os dias com preço; ate: o último deles;
      esc = 100, p0, dp: o preço de venda (o que o Tesouro paga para recomprar o título), que vale como o valor dele
        no dia; pc: o preço de compra e tc: a taxa de compra, None nos dias em que não estava à venda;
      fl: o que ele pagou (fluxos).
    Lista: {data (último dia do arquivo), titulos: [{t, tipo, nome, curto, venc, d0, ate, a_venda}]}, os que não
    venceram primeiro (pela ordem da aba Tesouro e pelo vencimento), depois os vencidos, do mais recente ao mais
    antigo. Título sem fluxos (falta IPCA) fica só na lista."""
    util = sorted({l.base for l in linhas})
    ultimo = util[-1]
    por = defaultdict(list)
    for l in linhas:
        if l.chave in LETRA and (l.pu_venda or 0) > 0 and l.base < l.venc:
            por[(l.chave, l.venc)].append(l)
    contagem = defaultdict(int)
    for chave_, venc in por:
        contagem[(chave_, ano_do_nome(chave_, venc))] += 1
    arquivos, lista = {}, []
    for (chave_, venc), ls in sorted(por.items()):
        ls.sort(key=lambda l: l.base)
        ano = ano_do_nome(chave_, venc)
        quando = str(ano) if contagem[(chave_, ano)] == 1 else venc.strftime("%d/%m/%Y")   # dois no mesmo ano: a data
        t = codigo(chave_, venc)
        info = {"t": t, "tipo": chave_, "nome": f"{NOME[chave_]} {quando}", "curto": f"{CURTO[chave_]} {quando}",
                "venc": venc.isoformat(), "d0": ls[0].base.isoformat(), "ate": ls[-1].base.isoformat(),
                "a_venda": ls[-1].base == ultimo and a_venda(ls[-1])}
        lista.append(info)
        fl = fluxos(chave_, venc, ls, util, indice)
        if fl is None:
            continue
        pv = [round(l.pu_venda * 100) for l in ls]
        arquivos[t] = dict(info, dd=[(b.base - a.base).days for a, b in zip(ls, ls[1:])], esc=100, p0=pv[0],
                           dp=[b - a for a, b in zip(pv, pv[1:])],
                           pc=diferencas([round(l.pu_compra * 100) if a_venda(l) else None for l in ls]),
                           tc=diferencas([round(l.compra * 100) if a_venda(l) else None for l in ls]), fl=fl)
    vivos = sorted((x for x in lista if x["venc"] > ultimo.isoformat()), key=lambda x: (ORDEM.index(x["tipo"]), x["venc"]))
    vencidos = sorted((x for x in lista if x["venc"] <= ultimo.isoformat()), key=lambda x: x["venc"], reverse=True)
    return arquivos, {"data": ultimo.isoformat(), "titulos": vivos + vencidos}


def escrever_carteira(arquivos, lista, pasta=PASTA_CARTEIRA, destino_lista=SAIDA_TITULOS):
    """Um arquivo por título em `pasta` ((window.TITULOS=window.TITULOS||{})["TB350515"]={…}), regravado só se mudou,
    e a lista em `destino_lista` (window.TESOURO_TITULOS)."""
    pasta.mkdir(parents=True, exist_ok=True)
    for t, dados in arquivos.items():
        js = json.dumps(dados, ensure_ascii=False, separators=(",", ":"))
        texto = f'// Gerado por scripts/tesouro.py — não edite à mão.\n(window.TITULOS=window.TITULOS||{{}})["{t}"]={js};\n'
        caminho = pasta / f"{t}.js"
        if caminho.exists() and caminho.read_text(encoding="utf-8") == texto:
            continue
        temp = caminho.with_name(caminho.name + ".parcial")
        temp.write_text(texto, encoding="utf-8")
        temp.replace(caminho)
    escrever(lista, destino_lista, "TESOURO_TITULOS")


def indice_ipca(hoje, url=URL_IPCA, arquivo=ARQUIVO_IPCA):
    """Número-índice do IPCA ({"aaaamm": Decimal}) do IBGE; se ele falhar ou vier sem os meses esperados, o baixado da
    última vez; {} se nunca deu."""
    novo = arquivo.with_name(arquivo.name + ".novo")
    try:
        P.baixar(url, novo, forcar=True)
        dados = ler_ipca(novo.read_text(encoding="utf-8"))
        um_ano = f"{hoje.year - 1}{hoje.month:02d}"
        if "200006" not in dados or max(dados) < um_ano:
            raise ValueError(f"IPCA sem os meses esperados (o último é {max(dados, default=None)})")
        novo.replace(arquivo)
        return dados
    except Exception as e:  # noqa: BLE001
        print(f"  IBGE indisponível ({e}); usa o IPCA guardado")
    try:
        return ler_ipca(arquivo.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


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


def escrever(dados, destino=SAIDA, nome="TESOURO"):
    js = json.dumps(dados, ensure_ascii=False, separators=(",", ":"))
    destino.parent.mkdir(parents=True, exist_ok=True)
    temp = destino.with_name(destino.name + ".parcial")
    temp.write_text(f"// Gerado por scripts/tesouro.py — não edite à mão.\nwindow.{nome}={js};\n", encoding="utf-8")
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
    sim = para_simular(linhas)
    if sim:
        escrever(dict(sim, gerado_em=dados["gerado_em"], fonte=dados["fonte"], url=dados["url"], data=dados["data"]),
                 SAIDA_SIMULAR, "TESOURO_SIM")
        sem = {k: sum(v is None for v in sim[k]["pu"]) for k in COMPRA_SIMULAR}
        print(f"  Simular: {len(sim['dd']) + 1} dias desde {sim['d0']}; dias sem título à venda {sem}; "
              f"dias sem Tesouro Selic {sum(v is None for v in sim['selic'])}; "
              + "; ".join(f"{k}: {[x['venc'][:4] for x in sim[k]['vencs']]}" for k in COMPRA_SIMULAR))
    try:
        arquivos, lista = para_carteira(linhas, indice_ipca(hoje))
        escrever_carteira(arquivos, lista)
        faltam = [x["t"] for x in lista["titulos"] if x["t"] not in arquivos]
        print(f"  Carteira: {len(arquivos)} títulos em {PASTA_CARTEIRA.relative_to(RAIZ)}, "
              f"{sum(len(a['fl']) for a in arquivos.values())} pagamentos"
              + (f"; sem IPCA para algum pagamento, ficam os arquivos anteriores de {faltam}" if faltam else ""))
    except Exception as e:  # noqa: BLE001
        print(f"  Carteira: títulos do Tesouro não atualizados ({e})")
    s = dados["serie"] or {}
    real = [v for v in s.get("real10") or [] if v is not None]
    print(f"  {len(linhas)} linhas; {len(dados['titulos'])} títulos em {dados['data']} "
          f"({sum(t['a_venda'] for t in dados['titulos'])} à venda); série de {s.get('m0')} "
          f"({len(real)} meses com juro real); Selic {dados['selic']}")


if __name__ == "__main__":
    main()
