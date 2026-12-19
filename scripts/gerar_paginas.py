"""Gera as páginas estáticas indexáveis da base de data/empresas.js.

acao/ (inglês) e pt/acao/ (português) têm um índice por setor e uma ficha por ticker
principal. O HTML traz os números, a origem e a data dos dados mesmo sem JavaScript.
Os links entre idiomas são recíprocos e o botão abre a ficha interativa no idioma escolhido.

Roda depois de scripts/processar.py e scripts/resumo.py no GitHub Actions.
SITE_URL define a raiz pública das páginas, de sitemap.xml e de robots.txt.

    python3 scripts/gerar_paginas.py
"""

import html
import json
import os
import re
from datetime import date
from pathlib import Path

if __package__:
    from . import destaques, universo
else:
    import destaques
    import universo

RAIZ = Path(__file__).resolve().parent.parent
BASE = RAIZ / "data" / "empresas.js"
AGENDA = RAIZ / "data" / "agenda.js"
PASTAS = {"en": "acao/", "pt": "pt/acao/"}
IDIOMAS = {"en": "en", "pt": "pt-BR"}
SITE_URL = os.environ.get("SITE_URL", "https://edpschw.github.io/previsibilidade-acoes").rstrip("/")
MARCA = "<!-- gerado por scripts/gerar_paginas.py -->"
# Nome da newsletter no Buttondown (buttondown.com/<nome>), que entra no endereço do formulário de
# inscrição do resumo diário. Vazio: as páginas ficam sem formulário e mostram só o RSS.
BUTTONDOWN = "RealTerms"


def carregar():
    ler = lambda p: json.loads(p.read_text(encoding="utf-8").split("=", 1)[1].rstrip().rstrip(";"))
    d = ler(BASE)
    nomes = {}
    if universo.SOMENTE_IBOVESPA:
        carteira = json.loads(universo.ARQUIVO.read_text(encoding="utf-8"))
        d["data_carteira"] = carteira["data_carteira"]
        nomes = {x["cd_cvm"].lstrip("0"): x["nome"] for x in carteira["empresas"]}
    ag = ler(AGENDA)["empresas"] if AGENDA.exists() else {}
    pasta = RAIZ / "data" / "dfp"
    indice = ler(pasta / "indice.js") if (pasta / "indice.js").exists() else {}
    for e in d["empresas"]:
        e["apelido"] = nomes.get(str(e["cd_cvm"]).lstrip("0")) or nome_curto(e["nome"])
        e["agenda"] = ag.get(e["cnpj"], [])
        tk = next((t for t in [e["ticker"], *e["tickers"]] if t in indice.get("arquivos", {})), None)
        if tk:
            js = (pasta / f"{tk}.js").read_text(encoding="utf-8")
            dfp = json.loads(js.split(f'["{tk}"]=', 1)[1].rstrip(";\n"))
            e["ajuste"] = ultimo_ajuste(e, dfp["anos"])
    return d


def ultimo_ajuste(e, anos):
    """Uma pendência no exercício mais recente tem prioridade sobre um ajuste antigo."""
    for a in sorted(anos, key=lambda a: a["exercicio"], reverse=True):
        if a["lucro_ajustado"] is not None or any(destaques.situacao(e, a)):
            return a
    return None


def esc(s):
    return html.escape(str(s if s is not None else ""), quote=True)


# ---------------------------------------------------------------- formatos

def traduzir(idioma):
    return lambda pt, en: pt if idioma == "pt" else en


def data(iso, idioma):
    return date.fromisoformat(iso).strftime("%d/%m/%Y") if idioma == "pt" else iso


def num(v, casas=1, idioma="en"):
    n = f"{v:,.{casas}f}"
    return n.translate(str.maketrans(".,", ",.")) if idioma == "pt" else n


def acoes_txt(c, idioma="en"):
    """Emitidas por classe e em tesouraria. O saldo exclui as ações em tesouraria."""
    tr = traduzir(idioma)
    tes = c["tesouraria_on"] + c["tesouraria_pn"]
    circ = c["on"] + c["pn"] - tes
    partes = [num(v, 0, idioma) + " " + nome for v, nome in (
        (c["on"], tr("ON", "common")), (c["pn"], tr("PN", "preferred")),
        (tes, tr("em tesouraria", "in treasury"))) if v]
    return f"{num(circ, 0, idioma)} ({', '.join(partes)})"


def dinheiro(v_mil, idioma="en"):
    if v_mil is None:
        return "–"
    v = v_mil * 1000
    sufixos = (" tri", " bi", " mi", " mil") if idioma == "pt" else (" tn", " bn", " M", " k")
    for lim, suf in zip((1e12, 1e9, 1e6, 1e3), sufixos):
        if abs(v) >= lim:
            s = v / lim
            casas = 0 if abs(s) >= 100 else 1 if abs(s) >= 10 else 2
            return "R$ " + num(s, casas, idioma) + suf
    return "R$ " + num(v, 0, idioma)


def pct(v, casas=1, idioma="en"):
    return "–" if v is None else num(v * 100, casas, idioma) + "%"


def vezes(v, idioma="en"):
    return "–" if v is None else num(v, 1, idioma) + "x"


def nome_curto(n):
    n = re.sub(r"\s+(S\.?/?A\.?|S/A|SA)\b.*$", "", n, flags=re.I)
    n = re.sub(r"\s+-\s+em Recupera.*$", "", n, flags=re.I)
    t = re.sub(r"(^|[\s.(/-])([a-zà-ú])", lambda m: m.group(1) + m.group(2).upper(), n.lower())
    return re.sub(r"\b(De|Da|Do|Das|Dos|E)\b", lambda m: m.group(0).lower(), t)


# ---------------------------------------------------------------- indicadores (mesmas regras do app.js)

def ultimo(lst):
    return lst[-1] if lst else None


def indicadores(e):
    s, vm, t = e["series"], e.get("valor_mercado"), e.get("ttm") or {}
    lc = t.get("lucro_controladora", ultimo(s["lucro_controladora"]))
    plc = t.get("pl_controladora", ultimo(s["pl_controladora"]))
    eb = t.get("ebitda", ultimo(s["ebitda"]))
    dl = t.get("divida_liquida", ultimo(s["divida_liquida"]))
    rec = t.get("receita", ultimo(s["receita"]))
    ll = t.get("lucro_liquido", ultimo(s["lucro_liquido"]))
    return {
        "pl": vm / lc if vm and lc and lc > 0 else None,
        "pvp": vm / plc if vm and plc and plc > 0 else None,
        # O DY de uma ação não pode ser substituído pelo consolidado de todas as classes.
        "dy": (e.get("dy12m") or {}).get(e["ticker"]),
        "roe": lc / plc if lc is not None and plc and plc > 0 else None,
        "mliq": ll / rec if ll is not None and rec and rec > 0 else None,
        "dl_ebitda": dl / eb if not e["financeiro"] and dl is not None and eb and eb > 0 else None,
        "ttm": bool(e.get("ttm")),
    }


def resumo(e, idioma="en"):
    tr = traduzir(idioma)
    s, partes = e["series"], []
    idx = [k for k in range(len(e["anos"])) if s["receita"][k] is not None and s["lucro_liquido"][k] is not None][-10:]
    n = len(idx)
    if n >= 3:
        pos = sum(1 for k in idx if s["lucro_liquido"][k] > 0)
        partes.append(tr(f"Lucro em {pos} dos últimos {n} exercícios com dados",
                         f"Profitable in {pos} of the last {n} reported years"))
    if not e["financeiro"]:
        t = e.get("ttm") or {}
        dl = t.get("divida_liquida", ultimo(s["divida_liquida"]))
        eb = t.get("ebitda", ultimo(s["ebitda"]))
        if dl is not None:
            if dl < 0:
                partes.append(tr("Caixa superior à dívida", "Cash exceeds debt"))
            elif eb and eb > 0:
                x = num(dl / eb, 2, idioma)
                partes.append(tr(f"Dívida líquida de {x} vezes o EBITDA", f"Net debt of {x}x EBITDA"))
    com = [k for k in idx if s["dividendos_pagos"][k] is not None]
    if len(com) >= 3:
        pagou = sum(1 for k in com if s["dividendos_pagos"][k] > 0)
        partes.append(tr(f"Proventos pagos em {pagou} de {len(com)} exercícios",
                         f"Cash distributions in {pagou} of {len(com)} years"))
    return " ".join(p + "." for p in partes)


def nivel(total, idioma="en"):
    tr = traduzir(idioma)
    if total is None:
        return tr("Histórico insuficiente", "Insufficient history"), "var(--muted)"
    if total >= 75:
        return tr("Alta", "High"), "var(--pos)"
    if total >= 50:
        return tr("Média", "Medium"), "var(--warn)"
    return tr("Baixa", "Low"), "var(--neg)"


PAISES = {"Estados Unidos": "United States", "Espanha": "Spain", "Luxemburgo": "Luxembourg"}
SEGMENTOS = {"Básico": "Basic", "Nível 1 de Governança Corporativa": "Corporate Governance Level 1",
             "Nível 2 de Governança Corporativa": "Corporate Governance Level 2"}


def setor(e, idioma="en"):
    return (e.get("setor_b3") or {}).get(idioma) or e["setor"]


def escopo(d, idioma):
    tr = traduzir(idioma)
    if d.get("data_carteira"):
        dia = data(d["data_carteira"], idioma)
        return tr(f"Carteira do Ibovespa de {dia}", f"Ibovespa constituents as of {dia}")
    return tr("Empresas da B3 com filtro de liquidez", "B3 companies screened for liquidity")


# ---------------------------------------------------------------- HTML

def form_assinatura(origem, idioma="en"):
    """Formulário em HTML puro, sem script. A confirmação é feita no Buttondown."""
    if not BUTTONDOWN:
        return ""
    tr = traduzir(idioma)
    campo = f"assinar-{esc(origem)}"
    return (f'<form class="assinar" action="https://buttondown.com/api/emails/embed-subscribe/{esc(BUTTONDOWN)}" method="post">'
            f'<label for="{campo}">{tr("Receba o Real Terms Daily por e-mail", "Get Real Terms Daily by email")}</label>'
            f'<div class="assinar-linha"><input type="email" name="email" id="{campo}" required placeholder="{tr("voce@exemplo.com", "you@example.com")}" autocomplete="email">'
            '<input type="hidden" name="embed" value="1">'
            f'<input type="hidden" name="metadata__origem" value="{esc(origem)}">'
            f'<button type="submit" class="botao">{tr("Assinar", "Subscribe")}</button></div>'
            '<p class="mudo">' + tr("Grátis, em inglês, após cada pregão. Envio pelo Buttondown. Cancele quando quiser.",
                                    "Free after each trading day. Sent through Buttondown. Unsubscribe anytime.") + '</p></form>')


def bloco_assinatura(origem, raiz, idioma="en"):
    form = form_assinatura(origem, idioma)
    if not form:
        return ""
    tr = traduzir(idioma)
    desc = tr("Câmbio, maiores variações, proventos e novos balanços em um resumo em inglês.",
              "The real against the dollar, the biggest moves in Brazilian stocks, dividends and new filings.")
    return (f'<section class="cartao" style="margin-top:16px"><h2>{tr("Resumo diário", "Daily briefing")}</h2>'
            f'<p class="mudo" style="margin:0">{desc} <a href="{raiz}resumo/">{tr("Ver última edição", "See the latest issue")}</a>.</p>{form}</section>')


def versao(asset):
    m = re.search(re.escape(asset) + r"\?v=([0-9a-f]+)", (RAIZ / "index.html").read_text(encoding="utf-8"))
    return f"{asset}?v={m.group(1)}" if m else asset


def cabeca(titulo, descricao, url, extra="", *, idioma="en", ficha=None):
    """ficha é o ticker seguido de /, vazio no índice ou None nas edições monolíngues de resumo.py."""
    tr = traduzir(idioma)
    alternativos = troca = ""
    inicio = "{raiz}"
    comparar = "{raiz}#/comparar"
    if ficha is not None:
        urls = {i: f"{SITE_URL}/{pasta}{ficha}" for i, pasta in PASTAS.items()}
        alternativos = "".join(
            f'<link rel="alternate" hreflang="{codigo}" href="{esc(urls[i])}">\n'
            for i, codigo in IDIOMAS.items())
        alternativos += f'<link rel="alternate" hreflang="x-default" href="{esc(urls["en"])}">\n'
        outro = tr("en", "pt")
        troca = (f'<a class="topo-acoes" lang="{IDIOMAS[outro]}" hreflang="{IDIOMAS[outro]}" '
                 f'href="{{raiz}}{PASTAS[outro]}{ficha}">{tr("English", "Português")}</a>')
        inicio += f"#/?lang={idioma}"
        comparar += f"?lang={idioma}"
    return f"""<!doctype html>
<html lang="{IDIOMAS[idioma]}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
{MARCA}
<title>{esc(titulo)}</title>
<meta name="description" content="{esc(descricao)}">
<link rel="canonical" href="{esc(url)}">
{alternativos}<meta property="og:site_name" content="Real Terms">
<meta property="og:type" content="website">
<meta property="og:title" content="{esc(titulo)}">
<meta property="og:description" content="{esc(descricao)}">
<meta property="og:url" content="{esc(url)}">
<meta property="og:image" content="{esc(SITE_URL)}/og.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="{{raiz}}favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="{{raiz}}icon-180.png">
<link rel="stylesheet" href="{{raiz}}{versao('style.css')}">
<link rel="alternate" type="application/rss+xml" title="Real Terms Daily" href="{{raiz}}resumo/feed.xml">
<script>try{{var t=localStorage.getItem("realterms-tema");if(t)document.documentElement.setAttribute("data-theme",t)}}catch(e){{}}</script>
<script defer src="{{raiz}}{versao('palco.js')}"></script>
{extra}
</head>
<body>
<header class="topo"><div class="topo-in">
  <a class="marca" href="{inicio}" aria-label="Real Terms"><svg viewBox="0 0 32 32" aria-hidden="true"><rect x="4" y="18" width="6" height="10" rx="1.5"/><rect x="13" y="11" width="6" height="17" rx="1.5"/><rect x="22" y="4" width="6" height="24" rx="1.5"/></svg><span class="marca-nome"><b>Real</b> Terms</span></a>
  <nav class="nav-principal" aria-label="{tr('Navegação principal', 'Main navigation')}"><a href="{inicio}">{tr('Início', 'Home')}</a><a href="{{raiz}}{PASTAS[idioma]}">{tr('Empresas', 'Companies')}</a><a href="{comparar}">{tr('Comparar', 'Compare')}</a><a href="{{raiz}}resumo/">{tr('Resumo (EN)', 'Daily')}</a></nav>{troca}
</div></header>
<main class="conteudo">
"""


RODAPE = """</main>
<footer class="rodape"><div class="rodape-in">
<p><strong>Sources:</strong> standardized annual (DFP) and quarterly (ITR) statements from the CVM open-data portal, prices and issuer records from B3, and the Central Bank's PTAX exchange rate.</p>
<p>A data tool, not investment advice. Figures are as companies filed them with the CVM and may include restatements or filing errors.</p>
<p class="mudo">Updated {data}.</p>
</div></footer>
</body>
</html>
"""


def rodape(d, idioma):
    tr = traduzir(idioma)
    fontes = tr("Demonstrações anuais e trimestrais da CVM (DFP e ITR), cotações e proventos da B3 e PTAX do Banco Central.",
                "Annual and quarterly CVM filings (DFP and ITR), B3 prices and cash distributions, and the Central Bank’s PTAX exchange rate.")
    aviso = tr("As empresas podem reapresentar seus balanços. Dados para consulta, sem recomendação de investimento.",
               "Companies may restate their accounts. This information is for research only and does not constitute investment advice.")
    atualizacao = data(d["gerado_em"][:10], idioma)
    return f"""</main>
<footer class="rodape"><div class="rodape-in">
<p><strong>{tr('Fontes', 'Sources')}</strong> · {fontes}</p>
<p>{aviso}</p>
<p class="mudo">{escopo(d, idioma)} · {tr('Atualização', 'Updated')} {atualizacao}.</p>
</div></footer>
</body>
</html>
"""


def tabela(titulo, colunas, linhas):
    cab = "".join(f'<th scope="col">{c}</th>' for c in colunas)
    return (f'<section class="cartao" style="margin-top:16px"><h2>{titulo}</h2>'
            f'<div class="tabela-wrap"><table><thead><tr>{cab}</tr></thead>'
            f'<tbody>{"".join(linhas)}</tbody></table></div></section>')


def pagamentos(e, d, idioma):
    tr = traduzir(idioma)
    precos = {t: c["preco"] for t, c in e["cotacao"].items()}
    tipos = {"dividendo": tr("Dividendo", "Dividend"), "jcp": tr("JCP", "Interest on equity")}
    linhas = []
    eventos = [x for x in e.get("agenda", []) if x.get("pag") and x["pag"] >= d["gerado_em"][:10]]
    for x in sorted(eventos, key=lambda a: a["pag"])[:6]:
        preco = precos.get(x["t"])
        valor = num(x["valor"], 4, idioma)
        taxa = pct(x["valor"] / preco, 2, idioma) if preco else "–"
        linhas.append(f"<tr><td>{esc(x['t'])}</td><td>{esc(tipos.get(x['tipo'], x['tipo']))}</td>"
                      f"<td class='num'>R$ {valor}</td><td class='num'>{taxa}</td>"
                      f"<td>{data(x['com'], idioma)}</td><td>{data(x['pag'], idioma)}</td></tr>")
    if not linhas:
        return ""
    return tabela(tr("Próximos pagamentos", "Upcoming payments"),
                  tr(["Ação", "Tipo", "Por ação", "Rendimento", "Data-com", "Pagamento"],
                     ["Ticker", "Type", "Per share", "Yield", "Record date", "Payment"]), linhas)


def fontes(e, idioma, raiz):
    tr = traduzir(idioma)
    tk, codigo = e["ticker"], esc(e["cd_cvm"])
    cvm = f"https://www.rad.cvm.gov.br/ENET/frmConsultaExternaCVM.aspx?codigoCVM={codigo}"
    b3 = f"https://sistemaswebb3-listados.b3.com.br/listedCompaniesPage/main/{codigo}/{tk[:4]}/overview?language={tr('pt-br', 'en-us')}"
    referencia = (tr("12 meses até ", "12 months to ") + data(e["ttm"]["ate"], idioma) if e.get("ttm")
                  else tr("Exercício de ", "Fiscal year ") + str(e["anos"][-1]))
    ajuste = tr(f"O DY de {tk} usa proventos brutos por ação com data-com nos últimos 12 meses, ajustados por eventos societários, divididos pelo fechamento. Os valores anuais são nominais, em reais, e incluem os pagamentos de todas as classes.",
                f"The yield for {tk} uses gross distributions per share with record dates in the last 12 months, adjusted for corporate actions, divided by the closing price. Annual figures are in nominal reais and cover all share classes.")
    return f"""<p class="mudo">{tr('Período dos resultados', 'Earnings period')} · {referencia}. {ajuste}</p>
<p><a href="{raiz}#/revisar/{tk}?lang={idioma}">{tr('Conferir os cálculos', 'Check the calculations')}</a> · <a href="{cvm}">{tr('Balanços na CVM', 'CVM filings')}</a> · <a href="{b3}">{tr('Ficha na B3', 'B3 company profile')}</a></p>"""


def lucro_ajustado(e, idioma, raiz):
    a = e.get("ajuste")
    if not a:
        return ""
    tr = traduzir(idioma)
    ano = a["exercicio"]
    revisao, parcial = destaques.situacao(e, a)
    fonte = (a.get("lucro") or {}).get("fonte")
    destino = f"{raiz}#/{e['ticker']}?lang={idioma}&amp;dfp={ano}"
    links = f'<a href="{destino}">{tr("Ver ajustes e fontes", "See adjustments and sources")}</a>'
    if fonte:
        links += f' · <a href="{esc(fonte["link"])}">{esc(tr(fonte["doc"], fonte.get("doc_en") or fonte["doc"]))}</a>'
    valores = ""
    if revisao:
        nota = tr("Em revisão. Ainda não foi possível conciliar o lucro dos controladores entre a DFP e a série anual.",
                  "Under review. Earnings attributable to shareholders could not be reconciled with the annual series.")
    else:
        # A exportação da base-dfp é em reais, enquanto dinheiro() recebe milhares de reais.
        informado = dinheiro(a["lucro"]["valor"] / 1000, idioma)
        valores = f'<p>{tr("Divulgado na DFP", "Reported in the annual filing")} · <strong>{informado}</strong></p>'
        if parcial or a.get("lucro_ajustado") is None:
            nota = tr("Ajuste incompleto. Há itens pendentes ou sem valor em reais.",
                      "Incomplete adjustment. Some items are pending or have no value in reais.")
        else:
            calculado = dinheiro(a["lucro_ajustado"] / 1000, idioma)
            rotulo = tr("Lucro ajustado estimado", "Estimated adjusted earnings") if a["ajustado_estimado"] else tr("Lucro ajustado", "Adjusted earnings")
            valores += f'<p>{rotulo} (Real Terms) · <strong>{calculado}</strong></p>'
            nota = tr("Último exercício com ajuste disponível. O P/L usa o lucro contábil dos controladores.",
                      "Most recent fiscal year with an adjustment. P/E uses reported earnings attributable to shareholders.")
    return f"""<section class="cartao" style="margin-top:16px">
<h2>{tr('Lucro dos controladores', 'Earnings attributable to shareholders')} · {ano}</h2>
{valores}
<p class="mudo">{nota}</p>
<p>{links}</p>
</section>"""


def pagina_empresa(e, d, idioma="en"):
    tr = traduzir(idioma)
    tk = e["ticker"]
    pasta = PASTAS[idioma] + tk + "/"
    raiz = "../" * pasta.count("/")
    url = f"{SITE_URL}/{pasta}"
    i, s = indicadores(e), e["series"]
    sc = (e["score"].get("brl") or {}).get("total")
    niv, cor = nivel(sc, idioma)
    nome = e.get("apelido") or nome_curto(e["nome"])
    cot = e["cotacao"].get(tk)
    frase = resumo(e, idioma)
    rot12 = tr("12m", "TTM") if i["ttm"] else str(e["anos"][-1])
    pl, dy = vezes(i["pl"], idioma), pct(i["dy"], 2, idioma)
    titulo = tr(f"{tk} · {nome} | Cotação, dividendos e indicadores", f"{tk} · {nome} | Share price, dividends and ratios") + " · Real Terms"
    descricao = tr(f"{nome} ({tk}), {setor(e, idioma)}. P/L {pl}, DY de 12 meses {dy}. Confira balanços desde {e['anos'][0]} e a previsibilidade em reais e dólares.",
                   f"{nome} ({tk}), {setor(e, idioma)}. P/E {pl}, 12-month yield {dy}. Explore accounts since {e['anos'][0]} and predictability in reais and US dollars.")
    ld = {"@context": "https://schema.org", "@type": "Corporation", "name": e["nome"], "alternateName": nome, "tickerSymbol": tk,
          "url": e["site"] if e.get("site", "").startswith("http") else (f"https://{e['site']}" if e.get("site") else None),
          "description": descricao}
    # Mesmo nomes recebidos de fontes externas precisam ficar dentro do JSON, sem encerrar a tag.
    dados = json.dumps({k: v for k, v in ld.items() if v}, ensure_ascii=False).replace("<", r"\u003c")
    extra = f'<script type="application/ld+json">{dados}</script>'

    linhas = []
    for k in range(max(0, len(e["anos"]) - 6), len(e["anos"])):
        valores = "".join(f"<td class='num'>{dinheiro(s[campo][k], idioma)}</td>"
                          for campo in ("receita", "lucro_liquido", "dividendos_pagos"))
        linhas.append(f"<tr><td>{e['anos'][k]}</td>{valores}</tr>")
    historico = tabela(tr("Resultados anuais (R$)", "Annual results (R$)"),
                       tr(["Ano", "Receita", "Lucro líquido", "Proventos pagos"],
                          ["Year", "Revenue", "Net income", "Cash distributions paid"]), linhas)

    preco = acoes = ""
    if cot:
        preco = (f'<div class="hero-preco"><span class="preco num">R$ {num(cot["preco"], 2, idioma)}</span>'
                 f'<span class="mudo">{tk} · {tr("fechamento de", "close of")} {data(cot["data"], idioma)}</span></div>')
    if e.get("acoes_cvm"):
        c = e["acoes_cvm"]
        acoes = (f'<p class="mudo" style="margin-top:12px">{tr("Ações fora da tesouraria", "Shares outstanding")} · '
                 f'{acoes_txt(c, idioma)} (CVM, {data(c["data"], idioma)})</p>')
    selos = f'<span class="selo-h forte">{esc(setor(e, idioma))}</span>'
    if e["exterior"]:
        paises = ", ".join(tr(x, PAISES.get(x, x)) for x in e["exterior"])
        selos += f'<span class="selo-h">{tr("Exterior", "Also traded in")} · {esc(paises)}</span>'
    if e["controle"].startswith("Estatal"):
        selos += f'<span class="selo-h aviso">{tr("Controle estatal", "State-controlled")}</span>'
    segmento = tr(e["segmento"], SEGMENTOS.get(e["segmento"], e["segmento"]))

    def stat(r, v):
        return f'<div class="stat"><span>{r}</span><b class="num">{v}</b></div>'

    stats = (stat(tr("Valor de mercado", "Market cap"), dinheiro(e.get("valor_mercado"), idioma)) +
             stat(tr("P/L ", "P/E ") + rot12, pl) + stat(tr("DY 12m", "12m yield"), dy) +
             stat("ROE " + rot12, pct(i["roe"], idioma=idioma)))
    score_usd = (e["score"].get("usd") or {}).get("total")
    usd = f'<div class="mini">{tr("Em US$", "In USD")} · {score_usd}/100</div>' if score_usd is not None else ""
    corpo = f"""<a class="voltar" href="../">← {tr('Empresas por setor', 'Companies by sector')}</a>
<section class="cartao hero">
<div class="hero-principal">
<h1>{esc(nome)} ({tk})</h1>
<div class="tickers">{"".join(f'<span class="chip{" ativo" if t == tk else ""}">{esc(t)}</span>' for t in e["tickers"])}</div>
{preco}
{f'<p class="resumo">{esc(frase)}</p>' if frase else ''}
<div class="selos">{selos}</div>
<div class="stats">{stats}</div>
{acoes}
<p style="margin-top:18px"><a class="botao" href="{raiz}#/{tk}?lang={idioma}">{tr('Abrir ficha interativa', 'Open the interactive page')} →</a></p>
</div>
<div class="score-box"><div><div class="rot">{tr("Previsibilidade em R$", "Predictability in BRL")}</div><div class="nivel" style="color:{cor};font-size:34px">{sc if sc is not None else "–"}<span class="mudo" style="font-size:15px">/100</span></div><div class="mudo janela">{niv}</div>{usd}</div></div>
</section>
<section class="cartao" style="margin-top:16px"><h2>{tr("Indicadores", "Key figures")}</h2>
<div class="grade-ind">
<div class="ind"><div class="r">{tr("P/VP", "P/B")}</div><div class="v">{vezes(i["pvp"], idioma)}</div></div>
<div class="ind"><div class="r">{tr("Margem líquida", "Net margin")} {rot12}</div><div class="v">{pct(i["mliq"], idioma=idioma)}</div></div>
<div class="ind"><div class="r">{tr("Dívida líquida/EBITDA", "Net debt/EBITDA")}</div><div class="v">{vezes(i["dl_ebitda"], idioma)}</div></div>
<div class="ind"><div class="r">{tr("Segmento de listagem", "Listing segment")}</div><div class="v" style="font-size:15px">{esc(segmento)}</div></div>
</div>
{fontes(e, idioma, raiz)}
</section>
{lucro_ajustado(e, idioma, raiz)}
{historico}
{pagamentos(e, d, idioma)}
{bloco_assinatura("empresa", raiz, idioma)}
"""
    topo = cabeca(titulo, descricao, url, extra, idioma=idioma, ficha=tk + "/")
    return topo.replace("{raiz}", raiz) + corpo + rodape(d, idioma)


def pagina_indice(empresas, d, idioma="en"):
    tr = traduzir(idioma)
    pasta = PASTAS[idioma]
    raiz = "../" * pasta.count("/")
    url = f"{SITE_URL}/{pasta}"
    por_setor = {}
    for e in empresas:
        por_setor.setdefault(setor(e, idioma), []).append(e)
    blocos = []
    for st in sorted(por_setor):
        def nota(e):
            return (e["score"].get("brl") or {}).get("total")

        grupo = sorted(por_setor[st], key=lambda e: (nota(e) is None, -(nota(e) or 0), e["ticker"]))
        itens = "".join(
            f'<li><a href="{e["ticker"]}/"><b>{e["ticker"]}</b> {esc(e.get("apelido") or nome_curto(e["nome"]))}'
            f'<span class="mudo"> · {nota(e) if nota(e) is not None else "–"}</span></a></li>'
            for e in grupo)
        blocos.append(f'<section class="cartao" style="margin-top:12px"><h2>{esc(st)} <span class="mudo">({len(grupo)})</span></h2><ul class="lista-acoes">{itens}</ul></section>')
    assunto = (tr("Empresas do Ibovespa por setor", "Ibovespa companies by sector") if d.get("data_carteira")
               else tr("Empresas brasileiras por setor", "Brazilian companies by sector"))
    descricao = tr(f"{len(empresas)} empresas com cotações da B3, indicadores, dividendos e previsibilidade calculada com dados da CVM.",
                   f"{len(empresas)} companies with B3 prices, ratios, dividends and predictability scores based on CVM filings.")
    ordem = tr("Em cada setor, a ordem segue a nota de previsibilidade em reais, de 100 a 0.",
               "Within each sector, companies are ranked by predictability in reais, from 100 to 0.")
    corpo = (f'<section class="intro"><h1>{assunto}</h1><p>{esc(descricao)} {ordem} '
             f'<a href="{raiz}#/acoes?lang={idioma}">{tr("Abrir lista interativa", "Open the interactive list")} →</a></p></section>' + "".join(blocos))
    estilo = "<style>.lista-acoes{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(240px,100%),1fr));gap:6px 16px}.lista-acoes b{font-family:var(--mono);margin-right:6px}</style>"
    topo = cabeca(assunto + " · Real Terms", descricao, url, estilo, idioma=idioma, ficha="")
    return topo.replace("{raiz}", raiz) + corpo + rodape(d, idioma)


def main():
    d = carregar()
    empresas = [e for e in d["empresas"] if e["cotacao"]]
    vivos = {e["ticker"] for e in empresas}
    urls = [f"{SITE_URL}/"]
    for idioma, caminho in PASTAS.items():
        saida = RAIZ / caminho
        saida.mkdir(exist_ok=True, parents=True)
        for e in empresas:
            pasta = saida / e["ticker"]
            pasta.mkdir(exist_ok=True)
            (pasta / "index.html").write_text(pagina_empresa(e, d, idioma), encoding="utf-8")
        # Remove apenas fichas geradas de empresas que saíram do universo.
        for pasta in saida.iterdir():
            alvo = pasta / "index.html"
            if pasta.is_dir() and pasta.name not in vivos and alvo.exists() and MARCA in alvo.read_text(encoding="utf-8"):
                alvo.unlink()
                if not any(pasta.iterdir()):
                    pasta.rmdir()
        (saida / "index.html").write_text(pagina_indice(empresas, d, idioma), encoding="utf-8")
        urls.append(f"{SITE_URL}/{caminho}")
        urls.extend(f"{SITE_URL}/{caminho}{t}/" for t in sorted(vivos))

    # As edições do resumo diário continuam apenas em inglês.
    arquivo = RAIZ / "resumo"
    if (arquivo / "index.html").exists():
        urls += [f"{SITE_URL}/resumo/"] + [f"{SITE_URL}/resumo/{p.name}/" for p in sorted(arquivo.iterdir(), reverse=True)
                                          if p.is_dir() and (p / "index.html").exists()]
    hoje = date.today().isoformat()
    (RAIZ / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        "".join(f"  <url><loc>{esc(u)}</loc><lastmod>{hoje}</lastmod></url>\n" for u in urls) + "</urlset>\n", encoding="utf-8")
    (RAIZ / "robots.txt").write_text(f"User-agent: *\nAllow: /\nSitemap: {SITE_URL}/sitemap.xml\n", encoding="utf-8")
    print(f"{len(vivos)} fichas e índice em cada idioma (EN, PT) · sitemap com {len(urls)} endereços")


if __name__ == "__main__":
    main()
