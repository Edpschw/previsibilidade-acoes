/* Real Terms — contas das métricas de comparação da página da empresa (app.js), sem DOM: testadas em
 * tests/metricas_contas.js. Carregado antes do app.js, que já desenha a página ao carregar.
 *   roic        retorno sobre o capital investido, a mesma conta do ranking (ranking.js, q_roic)
 *   referencia  mediana das outras empresas do grupo setorial; com poucas, a das outras empresas do site
 *   faixa       onde o múltiplo de hoje fica entre os fins de ano do próprio histórico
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

  var api = { IR_EBIT: IR_EBIT, MIN_GRUPO: MIN_GRUPO, mediana: mediana, roic: roic, referencia: referencia, faixa: faixa };
  if (typeof window !== "undefined") window.RealTermsMetricas = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
