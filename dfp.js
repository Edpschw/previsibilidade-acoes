/* Real Terms — dados conferidos da base-dfp na página da empresa (#/TICKER), para as empresas que a base-dfp já cobre.
 *
 * data/dfp/<TICKER>.js é gerado por base-dfp/exportar.py (não edite à mão) e traz, por exercício:
 * lucro dos controladores (DRE da DFP), eventos não recorrentes conferidos com valor antes e depois do IR,
 * lucro ajustado, política de dividendos, proventos declarados e payout, cada número com a citação
 * (documento, página, trecho e link da CVM). O arquivo só é baixado quando a página da empresa abre.
 *
 * data/dfp/indice.js (também do exportar.py) lista as empresas exportadas com o hash de cada arquivo,
 * que vai no ?v= para quem já visitou receber a versão nova. Sem ele, vale a lista do piloto.
 *
 * Duas seções: "Lucro ajustado e não recorrentes" e "Política de dividendos". As contas que dependem
 * da tela (moeda, soma dos itens, placar da aderência) ficam aqui e têm teste em tests/dfp_contas.js.
 */
(function () {
  "use strict";

  var INDICE = (window.DFP_INDICE && window.DFP_INDICE.arquivos) || null;
  var PILOTO = INDICE ? Object.keys(INDICE)
    : ["PETR4", "VALE3", "ITUB4", "BBDC4", "BBAS3", "BBSE3", "PSSA3", "WEGE3", "EGIE3", "RENT3", "PRIO3"];
  var promessas = {};

  /** ticker da empresa na base-dfp (PETR3 abre a página da Petrobras, cujo arquivo é PETR4), ou null */
  function tickerDe(e) {
    var tks = [e.ticker].concat(e.tickers || []);
    for (var k = 0; k < PILOTO.length; k++) if (tks.indexOf(PILOTO[k]) >= 0) return PILOTO[k];
    return null;
  }

  function versao() { var D = window.DADOS || {}; return String(D.cotacoes_em || D.gerado_em || "").replace(/\D/g, ""); }
  function carregar(tk) {
    if (window.DFP && window.DFP[tk]) return Promise.resolve(window.DFP[tk]);
    if (promessas[tk]) return promessas[tk];
    promessas[tk] = new Promise(function (ok, falha) {
      var s = document.createElement("script");
      s.src = "data/dfp/" + tk + ".js?v=" + ((INDICE && INDICE[tk]) || versao());
      s.onload = function () { if (window.DFP && window.DFP[tk]) ok(window.DFP[tk]); else { delete promessas[tk]; falha(new Error(tk)); } };
      s.onerror = function () { delete promessas[tk]; falha(new Error(tk)); };
      document.head.appendChild(s);
    });
    return promessas[tk];
  }

  // ---------------------------------------------------------------- contas

  /** reais → milhares na moeda da tela (dinheiro() do app recebe milhares). US$ pela PTAX média do ano. */
  function emMil(v, ano, moeda, ptax) {
    if (v == null) return null;
    if (moeda !== "usd") return v / 1000;
    var p = ptax && ptax[String(ano)];
    return p && p.media ? v / 1000 / p.media : null;
  }

  /** soma dos itens do ano: { antes, depois, usd } — antes e depois só com os itens em reais */
  function somaItens(ano) {
    var antes = 0, depois = 0, usd = 0;
    (ano.nao_recorrentes || []).forEach(function (x) {
      if (x.moeda !== "BRL") { usd += 1; return; }
      antes += x.valor;
      depois += x.valor_liquido;
    });
    return { antes: antes, depois: depois, usd: usd };
  }

  /** Como em scripts/destaques.py, tolerar uma unidade da série em milhares de reais. */
  function situacao(e, a) {
    var k = e.anos.indexOf(a.exercicio), referencia = k < 0 ? null : e.series.lucro_controladora[k];
    var lucro = a.lucro && a.lucro.valor;
    return {
      revisao: lucro == null || referencia == null || Math.abs(lucro - referencia * 1000) > 1000,
      parcial: !!(a.pendentes || a.itens_usd),
    };
  }

  /** Mesmo recorte para gráfico, resumo, payout e placar. A citação e a base original ficam intactas. */
  function conferir(e, d) {
    var anos = d.anos.map(function (a) {
      var estado = situacao(e, a);
      if (!estado.revisao && !estado.parcial) return a;
      var ano = Object.assign({}, a, estado, { lucro_ajustado: null, ajustado_estimado: false });
      if (estado.revisao) {
        ano.lucro = a.lucro && Object.assign({}, a.lucro, { valor: null });
        ano.payout = null;
        ano.aderencia = null;
      }
      return ano;
    });
    return Object.assign({}, d, { anos: anos });
  }

  /** séries do gráfico: lucro e ajustado por exercício (ajustado vazio no ano sem item conferido) */
  function series(d, moeda, ptax) {
    var anos = d.anos.map(function (a) { return a.exercicio; });
    return {
      anos: anos,
      lucro: d.anos.map(function (a) { return emMil(a.lucro && a.lucro.valor, a.exercicio, moeda, ptax); }),
      ajustado: d.anos.map(function (a) { return emMil(a.lucro_ajustado, a.exercicio, moeda, ptax); }),
      estimado: d.anos.map(function (a) { return !!a.ajustado_estimado; }),
    };
  }

  /** placar da política: anos com dado (payout e mínimo, ou prejuízo fora) e quantos ficaram acima ou no mínimo */
  function placar(d) {
    var n = { acima: 0, no_minimo: 0, abaixo: 0, incompleto: 0, sem_lucro: 0, sem_dado: 0 };
    d.anos.forEach(function (a) { n[a.aderencia || "sem_dado"] += 1; });
    n.cumpre = n.acima + n.no_minimo;
    n.comDado = n.acima + n.no_minimo + n.abaixo + n.incompleto;
    return n;
  }

  // ---------------------------------------------------------------- tela

  function RT() { return window.RealTerms; }

  var CATEGORIAS = {
    impairment: ["Impairment", "Impairment"], ativos: ["Venda de ativos", "Asset sales"], contingencias: ["Contingências", "Contingencies"],
    tributario: ["Tributário", "Tax"], pessoal: ["Pessoal e previdência", "Staff and pensions"], cambio: ["Câmbio", "FX"],
    agio: ["Ágio", "Goodwill"], outros: ["Outros", "Other"],
  };

  function secoes(e) { return tickerDe(e) ? [["s-dfp", "sec_dfp"], ["s-div", "sec_div"]] : []; }

  /** seções vazias, preenchidas por preencher() quando o arquivo chega */
  function html(e, capitulo) {
    if (!tickerDe(e)) return "";
    var R = RT(), t = R.t;
    var cab = function (id, chave) {
      return '<section class="cartao secao bloco dfp" id="' + id + '"><div class="cab-secao"><h2>' + capitulo(id) + t(chave) + "</h2>" +
        '<span class="mudo sub">' + t("dfp_sub") + "</span></div>" + '<div class="dfp-corpo"><p class="mudo">' + t("dfp_carregando") + "</p></div></section>";
    };
    return cab("s-dfp", "dfp_titulo") + cab("s-div", "div_titulo");
  }

  function prova(f) {
    if (!f) return "";
    var R = RT(), doc = R.estado.lingua === "en" ? (f.doc_en || f.doc) : f.doc;
    var rot = f.pagina ? R.L("p. ", "p. ") + f.pagina : R.L("documento", "document");
    var link = function (g, rotulo) {
      var d = R.estado.lingua === "en" ? (g.doc_en || g.doc) : g.doc;
      return '<a class="dfp-prova" href="' + R.esc(g.link) + '" target="_blank" rel="noopener" title="' + R.esc(d + (g.trecho ? " — “" + g.trecho + "”" : "")) + '">' +
        R.esc(rotulo) + " ↗</a>";
    };
    // fonte não auditada (release ou Relatório da Administração): selo; DFP com o release ao lado: link secundário
    return link(f, rot) + (f.auditado === false ? ' <span class="selo dfp-na" title="' + R.esc(R.t("dfp_na_dica")) + '">' + R.t("dfp_na") + "</span>" : "") +
      (f.secundaria ? ' <span class="dfp-sec">' + link(f.secundaria, R.t("dfp_release")) + "</span>" : "");
  }

  /** eventos do ano cuja fonte é o release ou o Relatório da Administração (sem auditoria) */
  function naoAuditados(ano) {
    return (ano.nao_recorrentes || []).filter(function (x) { return x.fonte && x.fonte.auditado === false; }).length;
  }
  function citacao(f) {
    if (!f) return "";
    var R = RT(), doc = R.estado.lingua === "en" ? (f.doc_en || f.doc) : f.doc;
    return '<p class="dfp-cita mudo">' + R.esc(doc) + (f.pagina ? ", " + R.L("página ", "page ") + f.pagina : "") +
      (f.trecho ? ': “' + R.esc(f.trecho) + "”" : "") + " " + prova(f) + "</p>";
  }

  function desenharLucro(el, d) {
    var R = RT(), t = R.t, L = R.L, esc = R.esc, moeda = R.estado.moeda, ptax = R.D.ptax;
    var s = series(d, moeda, ptax);
    var anos = d.anos.slice().reverse().map(function (a) {
      var soma = somaItens(a), ex = a.exercicio;
      var din = function (v) { return R.dinheiro(emMil(v, ex, moeda, ptax)); };
      var aviso = a.revisao ? L("Em revisão. Não foi possível conciliar o lucro dos controladores entre a DFP e a série anual.",
                                "Under review. Earnings attributable to shareholders could not be reconciled with the annual series.") :
        a.parcial ? L("Ajuste incompleto. Há itens pendentes ou sem valor em reais.",
                      "Incomplete adjustment. Some items are pending or have no value in reais.") : "";
      var resumo = '<span class="num">' + ex + "</span> · " + t("dfp_lucro") + " " + din(a.lucro && a.lucro.valor) +
        (aviso ? ' · <span class="selo-h aviso">' + (a.revisao ? L("Em revisão", "Under review") : L("Ajuste incompleto", "Incomplete adjustment")) + "</span>" :
          a.lucro_ajustado != null ? " · " + t("dfp_ajustado") + " <b>" + din(a.lucro_ajustado) + "</b>" + (a.ajustado_estimado ? ' <span class="selo">' + t("dfp_estimado") + "</span>" : "")
          : ' · <span class="mudo">' + t("dfp_sem_itens") + "</span>") +
        ' <span class="mudo">· ' + R.tf(a.nao_recorrentes.length === 1 ? "dfp_item1" : "dfp_itens", a.nao_recorrentes.length) +
        (naoAuditados(a) ? " · " + R.tf("dfp_na_n", naoAuditados(a)) : "") + (a.pendentes ? " · " + R.tf(a.pendentes === 1 ? "dfp_pendente1" : "dfp_pendentes", a.pendentes) : "") + "</span>";
      var linhas = a.nao_recorrentes.map(function (x) {
        var cat = CATEGORIAS[x.categoria] || CATEGORIAS.outros;
        var brl = x.moeda === "BRL";
        var valor = brl ? din(x.valor) : "US$ " + R.nf(1).format(x.valor / 1e6) + L(" mi", " M");
        var liq = brl ? din(x.valor_liquido) + (x.base_ir === "estimado" ? "*" : "") : '<span class="mudo">' + t("dfp_usd_fora") + "</span>";
        return "<tr><td>" + esc(x.descricao) + (x.fonte && x.fonte.trecho ? '<div class="dfp-trecho mudo">“' + esc(x.fonte.trecho) + "”</div>" : "") + "</td>" +
          "<td>" + esc(L(cat[0], cat[1])) + '</td><td class="num ' + (x.valor < 0 ? "neg" : "") + '">' + valor + '</td><td class="num ' + (brl && x.valor_liquido < 0 ? "neg" : "") + '">' + liq + "</td>" +
          "<td>" + prova(x.fonte) + "</td></tr>";
      }).join("");
      var total = a.nao_recorrentes.length ? '<tr class="dfp-total"><td>' + t("dfp_soma") + "</td><td></td><td class=\"num\">" + din(soma.antes) +
        '</td><td class="num">' + din(soma.depois) + "</td><td></td></tr>" : "";
      var cambio = (a.cambio || []).length ? '<div class="dfp-cambio"><p><b>' + t("dfp_cambio") + "</b>: " + din(a.cambio_total) +
        ' <span class="mudo">· ' + esc(t("dfp_cambio_dica")) + (a.correcao_ir_cambio ? " " + R.tf("dfp_cambio_ir", din(a.correcao_ir_cambio)) : "") + "</span></p><ul>" +
        a.cambio.map(function (x) {
          return "<li>" + esc(x.descricao) + ': <span class="num ' + (x.valor < 0 ? "neg" : "") + '">' + din(x.valor) + "</span> " + prova(x.fonte) + "</li>";
        }).join("") + "</ul></div>" : "";
      return '<details class="dfp-ano" data-exercicio="' + ex + '"><summary>' + resumo + "</summary>" +
        (aviso ? '<p class="aviso">' + aviso + "</p>" : "") +
        (a.lucro ? citacao(a.lucro.fonte) : "") +
        (linhas ? '<div class="tabela-wrap"><table class="tabela-dem dfp-tab"><thead><tr><th>' + t("dfp_col_item") + "</th><th>" + t("dfp_col_cat") +
          "</th><th>" + t("dfp_col_antes") + "</th><th>" + t("dfp_col_depois") + "</th><th>" + t("dfp_col_prova") + "</th></tr></thead><tbody>" +
          linhas + total + "</tbody></table></div>" : "") + cambio + "</details>";
    }).join("");
    el.innerHTML = '<div class="grafico" id="g-dfp"></div><p class="aviso">' + esc(t("dfp_aviso")) + "</p>" +
      '<p class="aviso">' + esc(L("* depois do IR estimado com 34%. ", "* after-tax figure estimated at 34%. ") +
        (moeda === "usd" ? L("Valores em US$ pela PTAX média do ano.", "US$ figures at the year's average PTAX rate.") : "")) + "</p>" +
      '<div class="dfp-anos">' + anos + "</div>";
    R.barras(document.getElementById("g-dfp"), s.anos, [
      { nome: t("dfp_ajustado"), cor: "var(--c1)", v: s.ajustado, claro: s.estimado },
      { nome: t("dfp_lucro"), cor: "var(--c2)", v: s.lucro },
    ], R.dinheiro);
  }

  function desenharDividendos(el, d) {
    var R = RT(), t = R.t, L = R.L, esc = R.esc, moeda = R.estado.moeda, ptax = R.D.ptax;
    var p = placar(d);
    var ultima = null;
    d.anos.forEach(function (a) { if (a.politica) ultima = a; });
    var pol = ultima ? '<div class="dfp-politica"><h3>' + esc(R.tf("div_politica", ultima.exercicio)) + "</h3><p>" + esc(ultima.politica.resumo || "") + "</p>" +
      (ultima.politica.adicional ? '<p class="mudo">' + esc(ultima.politica.adicional) + "</p>" : "") + citacao(ultima.politica.fonte) + "</div>" : "";
    var linhas = d.anos.slice().reverse().map(function (a) {
      var ader = a.aderencia || "sem_dado";
      var cls = ader === "acima" || ader === "no_minimo" ? "forte" : ader === "abaixo" ? "dfp-ruim" : ader === "incompleto" ? "aviso" : "";
      var fonteProv = a.proventos.length ? a.proventos[0].fonte : null;
      return '<tr><td class="num">' + a.exercicio + '</td><td class="num">' + (a.politica && a.politica.minimo_pct != null ? R.nf(0).format(a.politica.minimo_pct) + "%" : "–") +
        " " + (a.politica ? prova(a.politica.fonte) : "") + "</td>" +
        '<td class="num">' + (a.proventos_total != null ? R.dinheiro(emMil(a.proventos_total, a.exercicio, moeda, ptax)) : "–") + " " + prova(fonteProv) + "</td>" +
        '<td class="num">' + (a.payout != null ? R.nf(1).format(a.payout) + "%" : "–") + "</td>" +
        '<td><span class="selo-h ' + cls + '">' + (a.revisao ? L("Em revisão", "Under review") : t("div_" + ader)) + "</span>" +
        (a.proventos_pendentes ? ' <span class="mudo">' + R.tf(a.proventos_pendentes === 1 ? "dfp_pendente1" : "dfp_pendentes", a.proventos_pendentes) + "</span>" : "") + "</td></tr>";
    }).join("");
    el.innerHTML = '<p class="dfp-placar">' + esc(R.tf("div_placar", p.cumpre, p.comDado)) + "</p>" + pol +
      '<div class="tabela-wrap"><table class="tabela-dem dfp-tab"><thead><tr><th>' + t("div_col_ano") + "</th><th>" + t("div_col_min") + "</th><th>" +
      t("div_col_prov") + "</th><th>" + t("div_col_payout") + "</th><th>" + t("div_col_ader") + "</th></tr></thead><tbody>" + linhas + "</tbody></table></div>" +
      '<p class="aviso">' + esc(t("div_aviso")) + "</p>";
  }

  function preencher(e) {
    var tk = tickerDe(e);
    if (!tk) return;
    var corpo = function (id) { var s = document.getElementById(id); return s && s.querySelector(".dfp-corpo"); };
    carregar(tk).then(function (d) {
      if (RT().estado.ticker && e.tickers.indexOf(RT().estado.ticker) < 0) return;  // o usuário já mudou de página
      var a = corpo("s-dfp"), b = corpo("s-div"), conferido = conferir(e, d);
      if (a) desenharLucro(a, conferido);
      if (b) desenharDividendos(b, conferido);
    }, function () {
      ["s-dfp", "s-div"].forEach(function (id) { var c = corpo(id); if (c) c.innerHTML = '<p class="mudo">' + RT().t("dfp_falha") + "</p>"; });
    });
  }

  window.RealTermsDFP = {
    carregar: carregar, PILOTO: PILOTO, tickerDe: tickerDe, secoes: secoes, html: html, preencher: preencher,
    // contas (tests/dfp_contas.js)
    emMil: emMil, somaItens: somaItens, situacao: situacao, conferir: conferir,
    series: series, placar: placar, naoAuditados: naoAuditados,
  };
})();
