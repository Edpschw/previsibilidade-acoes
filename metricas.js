/* Real Terms — contas das métricas de comparação da página da empresa (app.js), sem DOM: testadas em
 * tests/metricas_contas.js. Carregado antes do app.js, que já desenha a página ao carregar.
 *   roic        retorno sobre o capital investido, a mesma conta do ranking (ranking.js, q_roic)
 *   referencia  mediana das outras empresas do grupo setorial; com poucas, a das outras empresas do site
 *   faixa       onde o múltiplo de hoje fica entre os fins de ano do próprio histórico
 *   variacao, volatilidade, quedaMaxima, extremos, dyAnual, dyDesde: retorno e risco sobre a série diária
 *               (datas ISO e valores alinhados, como as de graficos.js: diario)
 *   ipcaMeses, ipcaAno: inflação acumulada nos últimos meses publicados
 * Números, não recomendação de investimento. */
(function () {
  "use strict";

  var IR_EBIT = 0.34;     // IR + CSLL sobre o EBIT, como no ranking
  var MIN_GRUPO = 3;      // outras empresas do grupo com valor para a mediana do grupo valer
  var TETO_MEDIANA = 3;   // na faixa, ponto acima de 3× a mediana vai para a borda (um ano de lucro quase zero não achata o resto)

  function finito(v) { return typeof v === "number" && isFinite(v); }

  function mediana(arr) {
    var a = (arr || []).filter(finito).sort(function (x, y) { return x - y; });
    if (!a.length) return null;
    var m = a.length >> 1;
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }

  /** EBIT depois de 34% de IR e CSLL / (patrimônio da controladora + dívida líquida). Dívida líquida sem
   *  valor conta como zero; capital zero ou negativo não tem ROIC. Valores na mesma moeda. */
  function roic(ebit, plc, dl) {
    if (!finito(ebit) || !finito(plc)) return null;
    var cap = plc + (finito(dl) ? dl : 0);
    return cap > 0 ? ebit * (1 - IR_EBIT) / cap : null;
  }

  /** grupo: valores das outras empresas do grupo setorial; todos: das outras empresas do site (a própria fica
   *  de fora nos dois, como numa tabela de comparáveis). Mediana do grupo quando ele tem pelo menos `minimo`
   *  valores; senão, a de todos. → { v, n, setor: true | false } ou null sem nenhum valor */
  function referencia(grupo, todos, minimo) {
    var min = minimo == null ? MIN_GRUPO : minimo;
    var g = (grupo || []).filter(finito);
    if (g.length >= min) return { v: mediana(g), n: g.length, setor: true };
    var t = (todos || []).filter(finito);
    return t.length ? { v: mediana(t), n: t.length, setor: false } : null;
  }

  /** pontos: [{ ano, v }] dos fins de ano (v null = sem valor no ano); hoje: o valor atual (pode ser null).
   *  → null com menos de 3 anos com valor; senão
   *    { n, min: {ano, v}, max: {ano, v}, mediana, hoje, menores, maiores, lo, hi, pos(v), fora(v) }
   *  menores/maiores: anos com valor abaixo/acima do de hoje (null sem valor hoje). pos(v) leva o valor à
   *  posição de 0 a 1 no trilho, com 4% de margem em cada ponta; fora(v): valor além da escala, desenhado
   *  na borda (acima de 3× a mediana, ou abaixo de −1× a mediana) */
  function faixa(pontos, hoje) {
    var vals = (pontos || []).filter(function (p) { return p && finito(p.v); });
    if (vals.length < 3) return null;
    var min = vals[0], max = vals[0];
    vals.forEach(function (p) { if (p.v < min.v) min = p; if (p.v > max.v) max = p; });
    var med = mediana(vals.map(function (p) { return p.v; }));
    var temHoje = finito(hoje);
    var base = vals.map(function (p) { return p.v; });
    if (temHoje) base.push(hoje);
    var dentro = med > 0 ? base.filter(function (v) { return v <= TETO_MEDIANA * med && v >= -med; }) : base;
    if (!dentro.length) dentro = base;
    var lo = Math.min.apply(null, dentro), hi = Math.max.apply(null, dentro);
    var pos = function (v) {
      if (!finito(v)) return null;
      if (hi === lo) return 0.5;
      var x = (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo);
      return 0.04 + 0.92 * x;
    };
    var fora = function (v) { return finito(v) && (v > hi || v < lo); };
    var menores = null, maiores = null;
    if (temHoje) {
      menores = vals.filter(function (p) { return p.v < hoje; }).length;
      maiores = vals.filter(function (p) { return p.v > hoje; }).length;
    }
    return { n: vals.length, min: min, max: max, mediana: med, hoje: temHoje ? hoje : null,
      menores: menores, maiores: maiores, lo: lo, hi: hi, pos: pos, fora: fora };
  }

  // ---------------------------------------------------------------- retorno e risco (séries diárias)
  // Todas as contas partem do fechamento do último pregão até a data `desde` e vão até o último pregão da série.
  // Quando o histórico começa depois de `desde` (empresa listada há menos tempo), o período não está coberto: null.

  /** última posição com datas[i] <= d (−1 se nenhuma) */
  function ate(datas, d) {
    var lo = 0, hi = datas.length;
    while (lo < hi) { var m = (lo + hi) >> 1; if (datas[m] <= d) lo = m + 1; else hi = m; }
    return lo - 1;
  }
  function dois(n) { return (n < 10 ? "0" : "") + n; }
  /** a mesma data n meses antes (no último dia do mês quando o dia não existe: 31/03 − 1 mês = 28 ou 29/02) */
  function mesesAntes(d, n) {
    var a = +d.slice(0, 4), m = +d.slice(5, 7) - n, dia = +d.slice(8, 10);
    while (m <= 0) { m += 12; a--; }
    var ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
    return a + "-" + dois(m) + "-" + dois(Math.min(dia, ultimo));
  }
  function inicio(datas, v, desde) {
    var i0 = ate(datas, desde);
    return i0 >= 0 && v[i0] > 0 ? i0 : -1;
  }

  /** variação entre o fechamento de partida e o último (ou o do último pregão até `fim`, se dado) */
  function variacao(datas, v, desde, fim) {
    var i0 = inicio(datas, v, desde), i1 = fim ? ate(datas, fim) : v.length - 1;
    return i0 < 0 || i1 < i0 || !(v[i1] > 0) ? null : v[i1] / v[i0] - 1;
  }
  /** datas de uma série compacta: d0 e os saltos em dias até cada pregão (o formato de data/historico) */
  function datasDe(d0, dd) {
    var out = new Array(dd.length + 1), ms = Date.parse(d0 + "T00:00:00Z");
    out[0] = d0;
    for (var i = 0; i < dd.length; i++) { ms += dd[i] * 864e5; out[i + 1] = new Date(ms).toISOString().slice(0, 10); }
    return out;
  }

  /** desvio-padrão dos retornos diários (logaritmo) do período, anualizado por √252; null com menos de 60 pregões */
  function volatilidade(datas, v, desde) {
    var i0 = inicio(datas, v, desde), r = [], i;
    if (i0 < 0) return null;
    for (i = i0 + 1; i < v.length; i++) if (v[i] > 0 && v[i - 1] > 0) r.push(Math.log(v[i] / v[i - 1]));
    if (r.length < 60) return null;
    var m = 0, s2 = 0;
    for (i = 0; i < r.length; i++) m += r[i];
    m /= r.length;
    for (i = 0; i < r.length; i++) s2 += (r[i] - m) * (r[i] - m);
    return Math.sqrt(s2 / (r.length - 1) * 252);
  }

  /** maior queda do pico ao fundo no período → { queda (≤ 0), pico, fundo, volta } com as datas; volta = primeiro
   *  pregão de novo no nível do pico, null se ainda não voltou (ou sem queda) */
  function quedaMaxima(datas, v, desde) {
    var i0 = inicio(datas, v, desde);
    if (i0 < 0) return null;
    var pico = i0, q = 0, p = i0, f = i0, i;
    for (i = i0 + 1; i < v.length; i++) {
      if (!(v[i] > 0)) continue;
      if (v[i] > v[pico]) pico = i;
      if (v[i] / v[pico] - 1 < q) { q = v[i] / v[pico] - 1; p = pico; f = i; }
    }
    var volta = null;
    if (q < 0) for (i = f + 1; i < v.length; i++) if (v[i] >= v[p]) { volta = datas[i]; break; }
    return { queda: q, pico: datas[p], fundo: datas[f], volta: volta };
  }

  /** menor e maior valor nos pregões depois de `desde` → { min: {d, v}, max: {d, v} } */
  function extremos(datas, v, desde) {
    if (inicio(datas, v, desde) < 0) return null;
    var min = null, max = null;
    for (var i = ate(datas, desde) + 1; i < v.length; i++) {
      if (!(v[i] > 0)) continue;
      if (!min || v[i] < min.v) min = { d: datas[i], v: v[i] };
      if (!max || v[i] > max.v) max = { d: datas[i], v: v[i] };
    }
    return min ? { min: min, max: max } : null;
  }

  /** dividend yield de cada ano: proventos por ação com data-com no ano / fechamento do último pregão do ano.
   *  prov[i] = provento que entra no pregão i, o seguinte à data-com, na base de ações de hoje (graficos.js: diario);
   *  por isso o provento de prov[i] pertence ao ano do pregão i − 1. Só anos inteiros no histórico: com pregão antes
   *  do começo e depois do fim do ano (o ano corrente fica de fora). */
  function dyAnual(datas, preco, prov, anos) {
    return anos.map(function (a) {
      var fim = ate(datas, a + "-12-31"), ini = ate(datas, (a - 1) + "-12-31");
      if (ini < 0 || fim <= ini || fim >= datas.length - 1 || !(preco[fim] > 0)) return { ano: a, v: null };
      var soma = 0;
      for (var i = ini + 2; i <= fim + 1 && i < prov.length; i++) soma += prov[i] || 0;
      return { ano: a, v: soma / preco[fim] };
    });
  }
  /** proventos que quem comprou no fechamento de partida recebe (data-com nele ou depois, como no retorno total)
   *  / último fechamento; com a partida 12 meses antes, o dividend yield de 12 meses */
  function dyDesde(datas, preco, prov, desde) {
    var i0 = inicio(datas, preco, desde), n = preco.length;
    if (i0 < 0 || !(preco[n - 1] > 0)) return null;
    var soma = 0;
    for (var i = i0 + 1; i < n; i++) soma += prov[i] || 0;
    return soma / preco[n - 1];
  }

  /** IPCA acumulado nos últimos n meses publicados. ipca = { m0: "AAAA-MM", i: nível no fim de cada mês desde m0 } */
  function ipcaMeses(ipca, n) {
    if (!ipca || !ipca.i || !ipca.i.length) return null;
    var k = ipca.i.length - 1, j = k - n;
    var base = j >= 0 ? ipca.i[j] : j === -1 ? 1 : null;
    return base ? ipca.i[k] / base - 1 : null;
  }
  /** último mês publicado, "AAAA-MM" */
  function ipcaUltimo(ipca) {
    if (!ipca || !ipca.i || !ipca.i.length) return null;
    var t = +ipca.m0.slice(0, 4) * 12 + (+ipca.m0.slice(5, 7) - 1) + ipca.i.length - 1;
    return Math.floor(t / 12) + "-" + dois(t % 12 + 1);
  }
  /** IPCA do ano `ano` até o último mês publicado; null se nenhum mês do ano saiu */
  function ipcaAno(ipca, ano) {
    var u = ipcaUltimo(ipca);
    if (!u || +u.slice(0, 4) !== ano) return null;
    return ipcaMeses(ipca, +u.slice(5, 7));
  }

  // ---------------------------------------------------------------- filtro de ações (lista #/acoes)

  /** número digitado pela pessoa: "6,5", "6.5", "1.234,5", "-2", "12%"; vazio ou ilegível → null */
  function numeroDigitado(txt) {
    var s = String(txt == null ? "" : txt).replace(/[\s%x×]/gi, "").replace(/^R\$|^US\$/i, "");
    if (!s) return null;
    if (s.indexOf(",") >= 0) s = s.replace(/\./g, "").replace(",", ".");   // 1.234,5 → 1234.5
    if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
    var v = parseFloat(s);
    return isFinite(v) ? v : null;
  }

  /** v dentro da faixa {min, max} (cada ponta pode faltar, inclusive). Com alguma ponta, sem valor não passa. */
  function dentro(v, faixa) {
    if (!faixa || (faixa.min == null && faixa.max == null)) return true;
    if (v == null || !isFinite(v)) return false;
    return (faixa.min == null || v >= faixa.min) && (faixa.max == null || v <= faixa.max);
  }

  var api = { IR_EBIT: IR_EBIT, MIN_GRUPO: MIN_GRUPO, mediana: mediana, roic: roic, referencia: referencia, faixa: faixa,
    ate: ate, datasDe: datasDe, mesesAntes: mesesAntes, variacao: variacao, volatilidade: volatilidade, quedaMaxima: quedaMaxima, extremos: extremos,
    dyAnual: dyAnual, dyDesde: dyDesde, ipcaMeses: ipcaMeses, ipcaUltimo: ipcaUltimo, ipcaAno: ipcaAno,
    numeroDigitado: numeroDigitado, dentro: dentro };
  if (typeof window !== "undefined") window.RealTermsMetricas = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
