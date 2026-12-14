/* Real Terms — Tesouro Direto como régua (#/tesouro).
 *
 * As taxas do último dia de cada título do Tesouro Direto e o que sobra delas até o vencimento: rendimento bruto,
 * IR pelo prazo, IOF (antes de 30 dias), custódia da B3, rendimento líquido e quanto ele fica acima da inflação que a
 * pessoa escolher. A inflação implícita: a que iguala o Prefixado ao IPCA+ de vencimento parecido. E o lucro sobre o
 * preço das ações do site ao lado do juro real do Tesouro IPCA+ de cerca de 10 anos, hoje e no fim de cada ano.
 *
 * Dados sob demanda: data/historico/_tesouro.js (scripts/tesouro.py: Tesouro Transparente, licença ODbL, e meta da
 * Selic do BCB) e data/historico/_indices.js (IPCA de 12 meses). Regras de IR, IOF e custódia: impostos.js.
 * Não é recomendação de investimento. */
(function () {
  "use strict";

  // títulos sem cupom nem parcelas: a conta até o vencimento é direta (o IR sai uma vez, no fim)
  var CALCULA = { selic: 1, reserva: 1, prefixado: 1, ipca: 1 };
  var NOME = {
    selic: ["Selic", "Selic"], reserva: ["Reserva", "Reserva"], prefixado: ["Prefixado", "Fixed-rate"],
    prefixado_juros: ["Prefixado com juros semestrais", "Fixed-rate with coupons"], ipca: ["IPCA+", "IPCA+"],
    ipca_juros: ["IPCA+ com juros semestrais", "IPCA+ with coupons"], igpm_juros: ["IGP-M+ com juros semestrais", "IGP-M+ with coupons"],
    renda: ["Renda+", "Renda+"], educa: ["Educa+", "Educa+"],
  };
  var ui = { valor: 10000, inflacao: null };

  // ---------------------------------------------------------------- dados sob demanda

  var promessas = {};
  function versao() { var D = window.DADOS || {}; return String(D.cotacoes_em || D.gerado_em || "").replace(/\D/g, ""); }
  /** carrega data/historico/<nome>.js uma vez (tag script: funciona também abrindo o arquivo local) */
  function carregar(nome, global) {
    if (window[global]) return Promise.resolve();
    if (promessas[nome]) return promessas[nome];
    promessas[nome] = new Promise(function (ok, falha) {
      var s = document.createElement("script");
      s.src = "data/historico/" + nome + ".js?v=" + versao();
      s.onload = function () { ok(); };
      s.onerror = function () { delete promessas[nome]; falha(new Error(nome)); };
      document.head.appendChild(s);
    });
    return promessas[nome];
  }

  // ---------------------------------------------------------------- contas

  function dias(de, ate) { return Math.round((Date.parse(ate + "T00:00:00Z") - Date.parse(de + "T00:00:00Z")) / 864e5); }

  /** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher), em ms UTC */
  function pascoa(ano) {
    var a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4,
      f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30,
      i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
      x = h + l - 7 * m + 114;
    return Date.UTC(ano, Math.floor(x / 31) - 1, (x % 31) + 1);
  }
  /** Feriados nacionais do calendário da ANBIMA, que conta os dias úteis da renda fixa: os fixos, o Dia da
   *  Consciência Negra (desde 2024, Lei 14.759/2023), carnaval (segunda e terça), Sexta-feira Santa e Corpus Christi */
  var FERIADOS = {};
  function feriados(ano) {
    if (FERIADOS[ano]) return FERIADOS[ano];
    var s = {}, p = pascoa(ano);
    ["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "12-25"].concat(ano >= 2024 ? ["11-20"] : [])
      .forEach(function (md) { s[Date.UTC(ano, +md.slice(0, 2) - 1, +md.slice(3))] = 1; });
    [-48, -47, -2, 60].forEach(function (k) { s[p + k * 864e5] = 1; });
    return (FERIADOS[ano] = s);
  }
  /** Dias úteis da data-base ao vencimento como o Tesouro conta no preço: do dia seguinte à data-base (a compra
   *  liquida no dia útil seguinte) até a véspera do vencimento. Confere com os preços publicados dos prefixados. */
  function diasUteis(de, ate) {
    var n = 0, fim = Date.parse(ate + "T00:00:00Z");
    for (var t = Date.parse(de + "T00:00:00Z") + 864e5; t < fim; t += 864e5) {
      var dt = new Date(t), w = dt.getUTCDay();
      if (w !== 0 && w !== 6 && !feriados(dt.getUTCFullYear())[t]) n++;
    }
    return n;
  }
  function mediana(arr) {
    var a = arr.filter(function (v) { return v != null && isFinite(v); }).sort(function (x, y) { return x - y; });
    if (!a.length) return null;
    var m = a.length >> 1;
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }

  /** O ano do nome do título: o do vencimento; no Renda+ e no Educa+, o do primeiro pagamento mensal (Renda+ paga
   *  por 20 anos e vence em 15/12 do último; Educa+, por 5 anos), como o Tesouro chama: Renda+ 2065 vence em 2084 */
  function nomeAno(t) { var a = +t.venc.slice(0, 4); return String(t.tipo === "renda" ? a - 19 : t.tipo === "educa" ? a - 4 : a); }

  /** taxa do título no dia (fração ao ano): a de compra; fora de venda, a de venda (resgate) */
  function taxa(t) { return t.compra != null ? t.compra : t.venda; }

  /** Compra na data-base `op.hoje` e resgate no vencimento, com `op.valor` reais, de um título sem cupom. A taxa do
   *  título vale por ano de 252 dias úteis, contados como o Tesouro conta no preço (Prefixado: o fator é o mesmo do
   *  preço publicado); Selic: `op.selic` (a efetiva de hoje) mantida, mais a taxa do título. A inflação `op.inflacao`
   *  (no IPCA+ e na conta acima da inflação) e a custódia contam por ano corrido. IOF e IR pelos dias corridos, sobre
   *  o ganho depois da custódia (as taxas saem da base do IR). Devolve bruto, líquido e líquido acima da inflação ao
   *  ano na base de 252 dias úteis, a das taxas do Tesouro, do CDI e da Selic (assim o bruto do Prefixado é a taxa
   *  dele), mais a custódia ao ano e as alíquotas de IOF e IR. null para título com cupom ou parcelas (o IR sai a
   *  cada pagamento), para o que vence antes do próximo dia útil e para o Selic sem a Selic. */
  function liquido(t, op) {
    var I = window.RealTermsImpostos, tx = taxa(t), d = dias(op.hoje, t.venc), pi = op.inflacao;
    if (!CALCULA[t.tipo] || tx == null || d < 1) return null;
    var selic = t.tipo === "selic" || t.tipo === "reserva", du = diasUteis(op.hoje, t.venc);
    if ((selic && op.selic == null) || du < 1) return null;
    var b = du / 252, anos = d / 365.25, infl = Math.pow(1 + pi, anos);   // b: anos de 252 dias úteis
    var g = t.tipo === "prefixado" ? Math.pow(1 + tx, b) : t.tipo === "ipca" ? Math.pow(1 + tx, b) * infl :
      Math.pow((1 + op.selic) * (1 + tx), b);
    var c = I.custodia(t.tipo, op.valor), f = g * Math.pow(1 - c, anos);   // fator depois da custódia
    var ganho = f - 1, iof = I.iof(d), aIof = ganho > 0 ? iof * ganho : 0;
    var ir = I.irRendaFixa(d), aIr = ganho - aIof > 0 ? ir * (ganho - aIof) : 0;
    var n = f - aIof - aIr;                                                // fator líquido no vencimento
    return {
      dias: d, du: du, anos: anos, bruto: Math.pow(g, 1 / b) - 1, custodia: c, iof: iof, ir: ir,
      liquido: Math.pow(n, 1 / b) - 1, real: Math.pow(n / infl, 1 / b) - 1,
    };
  }

  /** O Tesouro IPCA+ com prazo mais perto de 10 anos, entre 5 e 15 (sem ele, o com juros semestrais): a mesma
   *  escolha de scripts/tesouro.py para a série mensal */
  function real10(titulos, hoje) {
    var escolhe = function (tipo) {
      var melhor = null, dist = Infinity;
      titulos.forEach(function (t) {
        var a = dias(hoje, t.venc) / 365.25, x = Math.abs(a - 10);
        if (t.tipo === tipo && taxa(t) != null && a >= 5 && a <= 15 && (x < dist || (x === dist && t.venc < melhor.venc))) { melhor = t; dist = x; }
      });
      return melhor;
    };
    return escolhe("ipca") || escolhe("ipca_juros");
  }

  /** Inflação implícita de cada Tesouro Prefixado: a que iguala a taxa dele à do Tesouro IPCA+ de vencimento mais
   *  perto (até 2 anos de diferença; no empate, o sem cupom). [{ pre, ipca, inflacao }] */
  function implicitas(titulos) {
    var ipcas = titulos.filter(function (t) { return (t.tipo === "ipca" || t.tipo === "ipca_juros") && taxa(t) != null; });
    return titulos.filter(function (t) { return t.tipo === "prefixado" && taxa(t) != null; }).map(function (p) {
      var par = null, melhor = Infinity;
      ipcas.forEach(function (q) {
        var dd = Math.abs(dias(p.venc, q.venc));
        if (dd <= 731 && dd + (q.tipo === "ipca" ? 0 : 0.5) < melhor) { melhor = dd + (q.tipo === "ipca" ? 0 : 0.5); par = q; }
      });
      return par ? { pre: p, ipca: par, inflacao: (1 + taxa(p)) / (1 + taxa(par)) - 1 } : null;
    }).filter(Boolean);
  }

  /** Lucro sobre o preço das empresas: agregado (soma dos lucros ÷ soma dos valores de mercado) e mediana. Hoje:
   *  lucro dos controladores de 12 meses (sem ele, o do último exercício) ÷ valor de mercado de hoje. No fim de cada
   *  ano: lucro do exercício ÷ valor de mercado do fim do ano. { hoje: {agregado, mediana, n}, anos: { 2024: … } } */
  function lucroPreco(empresas) {
    var hoje = { l: 0, v: 0, ey: [] }, anos = {};
    var soma = function (x, l, vm) { x.l += l; x.v += vm; x.ey.push(l / vm); };
    empresas.forEach(function (e) {
      var lc = e.series && e.series.lucro_controladora || [], vm = e.series && e.series.valor_mercado || [];
      var l12 = e.ttm && e.ttm.lucro_controladora != null ? e.ttm.lucro_controladora : null;
      if (l12 == null) for (var k = lc.length - 1; k >= 0 && l12 == null; k--) l12 = lc[k];
      if (e.valor_mercado > 0 && l12 != null) soma(hoje, l12, e.valor_mercado);
      (e.anos || []).forEach(function (a, k) {
        if (vm[k] > 0 && lc[k] != null) soma(anos[a] = anos[a] || { l: 0, v: 0, ey: [] }, lc[k], vm[k]);
      });
    });
    var fecha = function (x) { return { agregado: x.v > 0 ? x.l / x.v : null, mediana: mediana(x.ey), n: x.ey.length }; };
    var out = { hoje: fecha(hoje), anos: {} };
    Object.keys(anos).forEach(function (a) { out.anos[a] = fecha(anos[a]); });
    return out;
  }

  /** valor da série mensal no mês aaaa-mm (ou no último mês com valor até 2 meses antes) */
  function noMes(serie, campo, mes) {
    if (!serie || !serie[campo]) return null;
    var k = (+mes.slice(0, 4) - +serie.m0.slice(0, 4)) * 12 + (+mes.slice(5, 7) - +serie.m0.slice(5, 7));
    for (var j = Math.min(k, serie[campo].length - 1); j >= 0 && j >= k - 2; j--) if (serie[campo][j] != null) return serie[campo][j];
    return null;
  }

  /** Lucro/preço e juro real de ~10 anos lado a lado: no fim de cada ano em que ao menos metade das empresas de hoje
   *  já tinha os dois números, e hoje. [{ rotulo, agregado, mediana, n, real }] */
  function comparacao(lp, serie, realHoje) {
    var minimo = Math.max(1, Math.ceil(lp.hoje.n / 2));
    var out = Object.keys(lp.anos).sort().filter(function (a) { return lp.anos[a].n >= minimo; }).map(function (a) {
      var x = lp.anos[a];
      return { rotulo: a, agregado: x.agregado, mediana: x.mediana, n: x.n, real: noMes(serie, "real10", a + "-12") };
    });
    out.push({ rotulo: "hoje", agregado: lp.hoje.agregado, mediana: lp.hoje.mediana, n: lp.hoje.n, real: realHoje });
    return out;
  }

  // ---------------------------------------------------------------- tela

  function render(app) {
    var X = window.RealTerms, L = X.L, esc = X.esc;
    document.title = L("Tesouro", "Treasuries") + " · Real Terms";
    app.innerHTML =
      '<section class="mapa-cab sim-cab"><span class="olho"><span class="capitulo">%</span>' + esc(L("Tesouro Direto", "Brazilian Treasuries")) + "</span>" +
      "<h1>" + esc(L("A régua: quanto rende o Tesouro", "The yardstick: what Treasuries pay")) + "</h1>" +
      '<p class="mudo">' + esc(L(
        "Os títulos do Tesouro Direto são o ponto de partida para comparar qualquer investimento no Brasil. Aqui, as taxas do dia, o que sobra delas até o vencimento depois do IR e da custódia, quanto isso fica acima da inflação e quanto as ações do site lucram sobre o preço, ao lado do juro real do Tesouro.",
        "Brazil's Treasury bonds (Tesouro Direto) are the starting point for comparing any investment in Brazil. Here: today's rates, what is left of them at maturity after income tax and custody fees, how much that beats inflation, and how much the site's stocks earn relative to their price, next to the Treasury's real yield.")) + "</p></section>" +
      '<div id="tes-resultado" aria-live="polite"><section class="cartao"><p class="mudo">' + esc(L("Carregando as taxas…", "Loading rates…")) + "</p></section></div>";
    Promise.all([carregar("_tesouro", "TESOURO"), carregar("_indices", "INDICES").catch(function () { return null; })])
      .then(function () { desenhar(document.getElementById("tes-resultado")); })
      .catch(function () {
        var alvo = document.getElementById("tes-resultado");
        if (alvo) alvo.innerHTML = '<section class="cartao"><p>' + esc(L("Não foi possível carregar as taxas do Tesouro. Tente de novo mais tarde.", "Could not load Treasury rates. Please try again later.")) + "</p></section>";
      });
  }

  function desenhar(alvo) {
    if (!alvo) return;
    var X = window.RealTerms, L = X.L, esc = X.esc, nf = X.nf, T = window.TESOURO, I = window.INDICES || {};
    var titulos = T.titulos || [], hoje = T.data, S = T.selic || {}, meta = S.valor != null ? S.valor : null;
    var selic = S.efetiva != null ? S.efetiva : meta;   // o Tesouro Selic rende a Selic efetiva
    if (ui.inflacao == null) ui.inflacao = I.ipca_12m != null ? I.ipca_12m : 0.045;
    var pct = function (v, c) { return v == null || !isFinite(v) ? "–" : X.pct(v, c == null ? 2 : c); };
    var pp = function (v) { return v == null || !isFinite(v) ? "–" : (v > 0 ? "+" : "") + nf(1).format(v * 100) + L(" p.p.", " pp"); };
    var nome = function (t) { var n = NOME[t.tipo]; return "Tesouro " + (n ? L(n[0], n[1]) : t.nome.replace(/^Tesouro\s+/i, "")) + " " + nomeAno(t); };
    var taxaTxt = function (t) {
      var v = taxa(t);
      if (v == null) return "–";
      if (t.tipo === "selic" || t.tipo === "reserva") return "Selic " + (v < 0 ? "− " : "+ ") + X.pct(Math.abs(v), 2);
      if (t.tipo === "prefixado" || t.tipo === "prefixado_juros") return X.pct(v, 2);
      return (t.tipo === "igpm_juros" ? "IGP-M + " : "IPCA + ") + X.pct(v, 2);
    };
    var op = { hoje: hoje, selic: selic, inflacao: ui.inflacao, valor: ui.valor };
    var atalhos = [];
    if (I.ipca_12m != null) atalhos.push({ rot: L("IPCA de 12 meses", "12-month IPCA"), v: I.ipca_12m });
    var conta = titulos.filter(function (t) { return t.a_venda && CALCULA[t.tipo]; });
    var outros = titulos.filter(function (t) { return !(t.a_venda && CALCULA[t.tipo]); });
    var r10 = real10(titulos, hoje), imps = implicitas(titulos.filter(function (t) { return t.a_venda; }));
    var imp5 = imps.length ? imps.reduce(function (a, x) { return Math.abs(dias(hoje, x.pre.venc) / 365.25 - 5) < Math.abs(dias(hoje, a.pre.venc) / 365.25 - 5) ? x : a; }) : null;
    if (imp5) atalhos.push({ rot: L("Inflação implícita de ~5 anos", "~5-year breakeven"), v: Math.round(imp5.inflacao * 10000) / 10000 });
    var empresas = X.visiveis(), lp = lucroPreco(empresas);
    var setor = X.setorAtivo && X.setorAtivo();
    var velho = (Date.now() - Date.parse(hoje + "T12:00:00Z")) / 864e5 > 10;

    var kpi = function (rot, val, sub, cls) {
      return '<div class="sim-kpi"><span class="sim-kpi-rot">' + esc(rot) + '</span><b class="' + (cls || "") + '">' + val + "</b>" + (sub ? "<small>" + sub + "</small>" : "") + "</div>";
    };
    var premioHoje = lp.hoje.agregado != null && r10 ? lp.hoje.agregado - taxa(r10) : null;
    var html = '<section class="cartao sim-bloco"><h2>' + esc(L("Taxas de ", "Rates on ")) + X.data(hoje) + "</h2>" +
      '<p class="mudo sim-sub">' + esc(L("Taxas de compra da manhã, como o Tesouro publica. ", "Morning purchase rates, as published by the Treasury. ")) +
      (velho ? "<b>" + esc(L("Atenção: são as taxas mais recentes que a fonte publicou, de mais de 10 dias atrás.", "Note: these are the latest rates the source has published, more than 10 days old.")) + "</b>" : "") + "</p>" +
      '<div class="sim-kpis">' +
      (meta != null ? kpi(L("Selic (meta)", "Selic (target)"), pct(meta), esc(L("definida pelo Copom", "set by the central bank's Copom") +
        (S.desde ? L(", em vigor desde ", ", in effect since ") + X.data(S.desde) : ""))) : "") +
      (r10 ? kpi(L("Juro real de ~10 anos", "~10-year real yield"), "IPCA + " + pct(taxa(r10)), esc(nome(r10))) : "") +
      (imp5 ? kpi(L("Inflação implícita de ~5 anos", "~5-year breakeven inflation"), pct(imp5.inflacao), esc(nome(imp5.pre) + " × " + nome(imp5.ipca))) : "") +
      (lp.hoje.agregado != null ? kpi(L("Lucro sobre preço das ações", "Stocks' earnings yield"), pct(lp.hoje.agregado, 1),
        esc(L("soma de " + lp.hoje.n + " empresas; mediana " + pct(lp.hoje.mediana, 1), "aggregate of " + lp.hoje.n + " companies; median " + pct(lp.hoje.mediana, 1)))) : "") +
      (premioHoje != null ? kpi(L("Lucro sobre preço − juro real", "Earnings yield − real yield"), pp(premioHoje), esc(L("ações do site contra o " + nome(r10), "the site's stocks vs. " + nome(r10))), premioHoje < 0 ? "neg" : "") : "") +
      "</div>" +
      (setor ? '<p class="mudo sim-sub">' + esc(L("Lucro sobre preço só das empresas do filtro de setor.", "Earnings yield for the sector filter's companies only.")) + "</p>" : "") +
      "</section>";

    // ------------------------------------------------------------ até o vencimento
    html += '<section class="cartao sim-bloco"><h2>' + esc(L("Comprando hoje e levando até o vencimento", "Buying today and holding to maturity")) + "</h2>" +
      '<p class="mudo sim-sub">' + esc(L("Quanto sobra ao ano depois do IR, do IOF e da custódia da B3, e quanto isso fica acima da inflação que você escolher.",
        "What is left each year after income tax, IOF and B3's custody fee, and how much that beats the inflation rate you choose.")) + "</p>" +
      '<div class="sim-linha" style="margin-bottom:14px">' +
      '<label class="sim-campo"><span class="sim-rot">' + esc(L("Valor aplicado (R$)", "Amount invested (R$)")) + '</span><input type="number" id="tes-valor" min="100" step="100" value="' + ui.valor + '"></label>' +
      '<label class="sim-campo"><span class="sim-rot">' + esc(L("Inflação ao ano (%)", "Inflation a year (%)")) + '</span><input type="number" id="tes-infl" min="0" max="30" step="0.01" value="' + (Math.round(ui.inflacao * 10000) / 100) + '"></label>' +
      (atalhos.length ? '<div class="sim-campo"><span class="sim-rot">' + esc(L("Ou use", "Or use")) + '</span><div class="pilulas tes-atalhos" role="group" aria-label="' + esc(L("Inflação", "Inflation")) + '">' +
        atalhos.map(function (x) {
          return '<button type="button" data-infl="' + x.v + '" aria-pressed="' + (Math.abs(ui.inflacao - x.v) < 1e-9) + '">' + esc(x.rot) + " " + pct(x.v) + "</button>";
        }).join("") + "</div></div>" : "") + "</div>" +
      '<p class="mudo sim-sub">' + esc(L("Comece pela inflação que você espera. O IPCA de 12 meses é o que passou" + (I.ipca_ate ? " (até " + I.ipca_ate.slice(5) + "/" + I.ipca_ate.slice(0, 4) + ")" : "") + "; a inflação implícita é a que as taxas do Tesouro embutem para os próximos ~5 anos (tabela abaixo).",
        "Start with the inflation you expect. The 12-month IPCA is what already happened" + (I.ipca_ate ? " (through " + I.ipca_ate + ")" : "") + "; breakeven inflation is what Treasury rates price in for the next ~5 years (table below).")) + "</p>" +
      '<div class="tabela-wrap"><table class="tabela-dem sim-tabela"><thead><tr><th>' + esc(L("Título", "Bond")) + "</th><th>" + esc(L("Taxa", "Rate")) +
      "</th><th>" + esc(L("Bruto ao ano", "Gross a year")) + "</th><th>" + esc(L("IR", "Tax")) + "</th><th>" + esc(L("Custódia", "Custody")) +
      "</th><th>" + esc(L("Líquido ao ano", "Net a year")) + "</th><th>" + esc(L("Acima da inflação", "Above inflation")) + "</th></tr></thead><tbody>" +
      conta.map(function (t) {
        var r = liquido(t, op);
        return "<tr><td><b>" + esc(nome(t)) + '</b><br><small class="mudo">' + esc(L("vence em ", "matures ")) + X.data(t.venc) + "</small></td>" +
          '<td class="num">' + esc(taxaTxt(t)) + "</td>" +
          '<td class="num">' + pct(r && r.bruto) + "</td>" +
          '<td class="num">' + (r ? pct(r.ir, 1) + (r.iof ? '<br><small class="mudo">+ IOF ' + pct(r.iof, 0) + L(" do rendimento", " of the gain") + "</small>" : "") : "–") + "</td>" +
          '<td class="num">' + (r ? (r.custodia ? pct(r.custodia, 2) : esc(L("isento", "exempt"))) : "–") + "</td>" +
          '<td class="num"><b>' + pct(r && r.liquido) + "</b></td>" +
          '<td class="num ' + (r && r.real < 0 ? "neg" : "") + '">' + (r ? (r.real > 0 ? "+" : "") + pct(r.real) : "–") + "</td></tr>";
      }).join("") + "</tbody></table></div>" +
      '<ul class="sim-lista">' +
      "<li>" + esc(L("Tesouro Selic: " + (S.efetiva != null ? "a Selic efetiva de hoje (" + pct(S.efetiva) + " ao ano; a meta é " + pct(meta) + ")" : "a meta da Selic de hoje" + (meta != null ? " (" + pct(meta) + ")" : "")) + " mantida até o vencimento, só como régua: a Selic vai mudar. Tesouro IPCA+: o juro real mais a inflação escolhida acima. Tesouro Prefixado: a taxa já é a do contrato.",
        "Tesouro Selic: " + (S.efetiva != null ? "today's effective Selic rate (" + pct(S.efetiva) + " a year; the target is " + pct(meta) + ")" : "today's Selic target" + (meta != null ? " (" + pct(meta) + ")" : "")) + " held to maturity, only as a yardstick: the Selic rate will change. Tesouro IPCA+: the real yield plus the inflation chosen above. Fixed-rate: the contracted rate.")) + "</li>" +
      "<li>" + esc(L("Ao ano na base de 252 dias úteis, a das taxas do Tesouro, do CDI e da Selic, contando os dias úteis até o vencimento como o Tesouro conta no preço. Acima da inflação: o líquido descontada a inflação escolhida no mesmo período.",
        "Per year on a 252-business-day basis, the one used for Treasury, CDI and Selic rates, counting business days to maturity as the Treasury does in its prices. Above inflation: the net figure after the chosen inflation over the same period.")) + "</li>" +
      "<li>" + esc(L("IR pelo prazo da aplicação: 22,5% até 180 dias, 20% até 360, 17,5% até 720 e 15% depois. IOF só no resgate antes de 30 dias. Custódia da B3 de 0,20% ao ano; no Tesouro Selic, só sobre o que passa de R$ 10 mil. Sem taxa da corretora (a maioria não cobra).",
        "Income tax by holding period: 22.5% up to 180 days, 20% up to 360, 17.5% up to 720 and 15% after that. IOF only on redemptions within 30 days. B3 custody fee of 0.20% a year; on Tesouro Selic, only above R$ 10,000. No broker fee (most charge none).")) + "</li>" +
      "<li>" + esc(L("Vender antes do vencimento sai pelo preço do dia, que pode ser maior ou menor: as taxas mudam todo dia, e os títulos longos oscilam mais.",
        "Selling before maturity happens at that day's price, which may be higher or lower: rates change every day, and long bonds swing more.")) + "</li>" +
      "</ul></section>";

    // ------------------------------------------------------------ inflação implícita
    if (imps.length) {
      html += '<section class="cartao sim-bloco"><h2>' + esc(L("Inflação implícita", "Breakeven inflation")) + "</h2>" +
        '<p class="mudo sim-sub">' + esc(L("A inflação média que faria o Tesouro Prefixado e o Tesouro IPCA+ de vencimento parecido renderem o mesmo. Acima dela, o IPCA+ rende mais; abaixo, o Prefixado. Inclui um prêmio pelo risco de a inflação surpreender, então costuma ficar acima da inflação que o mercado espera.",
          "The average inflation rate that would make a fixed-rate bond and an IPCA+ bond of similar maturity pay the same. Above it, IPCA+ pays more; below it, the fixed-rate bond does. It includes a premium for inflation risk, so it usually sits above the inflation the market expects.")) + "</p>" +
        '<div class="tabela-wrap"><table class="tabela-dem sim-tabela"><thead><tr><th>' + esc(L("Prefixado", "Fixed-rate")) + "</th><th>" + esc(L("Taxa", "Rate")) + "</th><th>" + esc(L("IPCA+ comparado", "Matched IPCA+")) + "</th><th>" + esc(L("Juro real", "Real yield")) + "</th><th>" + esc(L("Inflação implícita ao ano", "Breakeven inflation a year")) + "</th></tr></thead><tbody>" +
        imps.map(function (x) {
          return "<tr><td><b>" + esc(nome(x.pre)) + "</b></td><td class=\"num\">" + pct(taxa(x.pre)) + "</td><td>" + esc(nome(x.ipca)) + "</td><td class=\"num\">" + pct(taxa(x.ipca)) + "</td><td class=\"num\"><b>" + pct(x.inflacao) + "</b></td></tr>";
        }).join("") + "</tbody></table></div></section>";
    }

    // ------------------------------------------------------------ ações × juro real
    var cmp = comparacao(lp, T.serie, r10 ? taxa(r10) : null);
    html += '<section class="cartao sim-bloco"><h2>' + esc(L("Lucro sobre preço das ações e juro real do Tesouro", "Stocks' earnings yield and the Treasury's real yield")) + "</h2>" +
      '<p class="mudo sim-sub">' + esc(L("Lucro sobre preço é quanto as empresas lucram por real de preço; se o lucro só acompanhar a inflação, é uma medida de retorno acima dela, como o juro real do Tesouro IPCA+. A diferença entre os dois é o que as ações pagam a mais pelo risco. No fim de cada ano e hoje.",
        "Earnings yield is how much companies earn per real of price; if earnings just keep up with inflation, it measures a return above inflation, like the real yield on IPCA+ bonds. The gap is what stocks pay on top for the risk. At each year end and today.")) + "</p>" +
      '<div class="grafico sim-graf" id="tes-graf-premio"></div>' +
      '<div class="tabela-wrap"><table class="tabela-dem sim-tabela"><thead><tr><th>' + esc(L("Fim de", "Year end")) + "</th><th>" + esc(L("Lucro sobre preço (soma)", "Earnings yield (aggregate)")) + "</th><th>" + esc(L("Mediana", "Median")) + "</th><th>" + esc(L("Empresas", "Companies")) + "</th><th>" + esc(L("Juro real ~10 anos", "~10-year real yield")) + "</th><th>" + esc(L("Diferença", "Gap")) + "</th></tr></thead><tbody>" +
      cmp.slice().reverse().map(function (x) {
        var dif = x.agregado != null && x.real != null ? x.agregado - x.real : null;
        return "<tr><td><b>" + esc(x.rotulo === "hoje" ? L("hoje", "today") : x.rotulo) + "</b></td><td class=\"num\">" + pct(x.agregado, 1) + "</td><td class=\"num\">" + pct(x.mediana, 1) +
          "</td><td class=\"num\">" + x.n + "</td><td class=\"num\">" + pct(x.real) + '</td><td class="num ' + (dif < 0 ? "neg" : "") + '">' + pp(dif) + "</td></tr>";
      }).join("") + "</tbody></table></div>" +
      '<ul class="sim-lista">' +
      "<li>" + esc(L("Hoje: lucro dos controladores dos últimos 12 meses ÷ valor de mercado de hoje. Nos anos: lucro do exercício ÷ valor de mercado do fim do ano. Soma = soma dos lucros ÷ soma dos valores de mercado (as grandes pesam mais); mediana = a empresa do meio.",
        "Today: trailing 12-month earnings attributable to shareholders ÷ today's market value. In past years: that year's earnings ÷ year-end market value. Aggregate = total earnings ÷ total market value (large companies weigh more); median = the middle company.")) + "</li>" +
      "<li>" + esc(L("Só as empresas que estão hoje no site, nos anos em que já tinham balanço e ações na bolsa (anos com menos da metade delas ficam de fora). Lucro contábil, com os não recorrentes; não é o que chega ao acionista (só parte vira provento) nem desconta os impostos do investidor.",
        "Only the companies on the site today, in the years they already had filings and listed shares (years with fewer than half of them are left out). Reported earnings, including one-offs; not what reaches shareholders (only part becomes payouts), and before the investor's taxes.")) + "</li>" +
      "<li>" + esc(L("Juro real de ~10 anos: a taxa do Tesouro IPCA+ (sem juros semestrais) com vencimento mais perto de 10 anos, no último dia de cada ano.",
        "~10-year real yield: the rate on the IPCA+ bond (no coupons) maturing closest to 10 years out, on each year's last trading day.")) + "</li>" +
      "</ul></section>";

    // ------------------------------------------------------------ série desde 2005
    if (T.serie && T.serie.real10) {
      html += '<section class="cartao sim-bloco"><h2>' + esc(L("Juros do Tesouro desde ", "Treasury rates since ")) + T.serie.m0.slice(0, 4) + "</h2>" +
        '<p class="mudo sim-sub">' + esc(L("No último dia de cada mês: juro real do Tesouro IPCA+ de ~10 anos, taxa do Tesouro Prefixado de ~5 anos e a inflação implícita entre os dois.",
          "On each month's last trading day: real yield on the ~10-year IPCA+ bond, rate on the ~5-year fixed-rate bond, and the breakeven inflation between them.")) + "</p>" +
        '<div class="grafico sim-graf" id="tes-graf-serie"></div></section>';
    }

    // ------------------------------------------------------------ outros títulos
    if (outros.length) {
      html += '<details class="cartao rk-perfil tes-outros"><summary><h3>' + esc(L("Outros títulos (" + outros.length + ")", "Other bonds (" + outros.length + ")")) + "</h3>" +
        '<span class="mudo">' + esc(L("Com juros semestrais, Renda+ e Educa+: só a taxa", "With coupons, Renda+ and Educa+: rate only")) + "</span></summary>" +
        '<div class="rk-perfil-corpo"><p class="mudo sim-sub">' + esc(L("Estes pagam ao longo do tempo, e o IR sai a cada pagamento; a conta líquida depende do calendário de cada um, por isso aqui só a taxa. Renda+ e Educa+ levam no nome o ano do primeiro pagamento mensal. Os fora de venda só podem ser vendidos de volta ao Tesouro.",
          "These pay out over time, and tax is withheld at each payment, so the net return depends on each one's schedule; only the rate is shown here. Renda+ and Educa+ are named after the year of their first monthly payment. Bonds no longer on sale can only be sold back to the Treasury.")) + "</p>" +
        '<div class="tabela-wrap"><table class="tabela-dem sim-tabela"><thead><tr><th>' + esc(L("Título", "Bond")) + "</th><th>" + esc(L("Vencimento", "Maturity")) + "</th><th>" + esc(L("Taxa", "Rate")) + "</th><th>" + esc(L("Situação", "Status")) + "</th></tr></thead><tbody>" +
        outros.map(function (t) {
          return "<tr><td><b>" + esc(nome(t)) + "</b></td><td class=\"num\">" + X.data(t.venc) + "</td><td class=\"num\">" + esc(taxaTxt(t)) + "</td><td>" +
            esc(t.a_venda ? L("à venda", "on sale") : L("só resgate (taxa de venda)", "redemption only (selling rate)")) + "</td></tr>";
        }).join("") + "</tbody></table></div></div></details>";
    }

    html += '<p class="aviso">' + esc(L(
      "Fontes: taxas do Tesouro Nacional (portal Tesouro Transparente, \"Taxas dos Títulos Ofertados pelo Tesouro Direto\", licença ODbL), Selic (meta e efetiva) e IPCA do Banco Central, custódia pela tabela da B3, lucros dos balanços da CVM e valor de mercado pelas cotações da B3. Regras de IR, IOF e custódia em impostos.js. Números para comparar, não recomendação de investimento.",
      "Sources: rates from Brazil's National Treasury (Tesouro Transparente portal, \"Rates of Bonds Offered by Tesouro Direto\", ODbL license), Selic (target and effective) and IPCA from the central bank, custody fee from B3's price list, earnings from CVM filings and market value from B3 prices. Tax and fee rules in impostos.js. Figures for comparison, not investment advice.")) + "</p>";

    alvo.innerHTML = html;

    // ------------------------------------------------------------ campos
    var inValor = document.getElementById("tes-valor"), inInfl = document.getElementById("tes-infl");
    inValor.addEventListener("change", function () { var v = +inValor.value; if (v > 0) { ui.valor = Math.round(v); desenhar(alvo); } });
    inInfl.addEventListener("change", function () { var v = +String(inInfl.value).replace(",", "."); if (isFinite(v) && v >= 0 && v <= 30) { ui.inflacao = v / 100; desenhar(alvo); } });
    Array.prototype.forEach.call(alvo.querySelectorAll("[data-infl]"), function (bt) {
      bt.addEventListener("click", function () { ui.inflacao = +bt.getAttribute("data-infl"); desenhar(alvo); });
    });

    // ------------------------------------------------------------ gráficos
    var fmt = function (v) { return pct(v); };
    X.linhas(document.getElementById("tes-graf-premio"), cmp.map(function (x) { return x.rotulo === "hoje" ? L("hoje", "today") : x.rotulo; }), [
      { nome: L("Lucro sobre preço (soma)", "Earnings yield (aggregate)"), cor: "var(--c1)", v: cmp.map(function (x) { return x.agregado; }) },
      { nome: L("Lucro sobre preço (mediana)", "Earnings yield (median)"), cor: "var(--c2)", v: cmp.map(function (x) { return x.mediana; }) },
      { nome: L("Juro real ~10 anos (Tesouro IPCA+)", "~10-year real yield (IPCA+)"), cor: "var(--c3)", v: cmp.map(function (x) { return x.real; }) },
    ], fmt, { limites: [-0.2, 0.5] });
    if (T.serie && T.serie.real10) {
      var s = T.serie, meses = [], a = +s.m0.slice(0, 4), m = +s.m0.slice(5, 7);
      for (var k = 0; k < s.real10.length; k++) { meses.push((m < 10 ? "0" : "") + m + "/" + a); m++; if (m > 12) { m = 1; a++; } }
      var passo = meses.length > 180 ? 4 : meses.length > 96 ? 2 : 1;
      X.linhas(document.getElementById("tes-graf-serie"), meses, [
        { nome: L("Juro real ~10 anos (IPCA+)", "~10-year real yield (IPCA+)"), cor: "var(--c3)", v: s.real10 },
        { nome: L("Prefixado ~5 anos", "~5-year fixed rate"), cor: "var(--c1)", v: s.pre5 },
        { nome: L("Inflação implícita ~5 anos", "~5-year breakeven inflation"), cor: "var(--muted)", v: s.infl5 },
      ], fmt, {
        limites: [0, 0.3], pontos: false,
        rotX: function (r, k) { var y = +r.slice(3); return r.slice(0, 2) === "01" && y % passo === 0 ? String(y) : ""; },
      });
    }
  }

  window.RealTermsTesouro = {
    render: render, liquido: liquido, real10: real10, implicitas: implicitas, lucroPreco: lucroPreco, comparacao: comparacao,
    noMes: noMes, taxa: taxa, dias: dias, diasUteis: diasUteis, pascoa: pascoa, nomeAno: nomeAno,
  };
  // app.js roteia antes deste arquivo carregar: se a página já é a do Tesouro, desenha agora
  if (typeof document !== "undefined" && document.body && document.body.getAttribute("data-pagina") === "tesouro") render(document.getElementById("app"));
})();
