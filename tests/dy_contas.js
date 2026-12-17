// Executa as contas públicas das telas sem iniciar a interface.
const assert = require("assert");
global.window = {};
global.document = { addEventListener() {} };
if (typeof navigator === "undefined") global.navigator = { language: "pt-BR" };
for (const arq of ["data/empresas", "setores", "metricas", "app", "ranking", "impostos", "simular"]) require("../" + arq + ".js");
const X = window.RealTerms, S = window.RealTermsSimular;
const metrica = window.RealTermsRanking.METRICAS.find(m => m.id === "p_dy");
const e = { ...X.EMPRESAS[0], ticker: "PETR4", tickers: ["PETR3", "PETR4"], dy12m: { PETR3: .05, PETR4: .08 },
  valor_mercado: 100000, proventos_12m: 7000, cotacao: { PETR3: { preco: 43.79 }, PETR4: { preco: 39.04 } } };
for (const moeda of ["brl", "usd"]) {
  X.estado.moeda = moeda;
  assert.strictEqual(X.indicadores(e).dy, .08);
  assert.strictEqual(X.indicadores(e, "PETR3").dy, .05);
  assert.strictEqual(metrica.calc(e), .07);
  assert.strictEqual(S.fundamentos(e, "PETR3", {}).dy12, .05);
  assert.strictEqual(S.fundamentos(e, "PETR4", {}).dy12, .08);
}
// Mesmo valor na base atual, mesmo que o JCP tenha sido anunciado antes do desdobramento.
const s = { t: "PETR3", datas: ["2025-12-15", "2026-12-15"], precos: [80, 40], ev: [["2026-02-10", 2]],
  pv: [["2025-12-15", 2, "jcp"], ["2026-12-15", 1, "dividendo"]] };
assert.strictEqual(S.pressupostos(e, "PETR3", s, {}).fracJcp, .5);
e.proventos_12m = null;
e.dy12m.PETR3 = 0;
assert.strictEqual(metrica.calc(e), null);
assert.strictEqual(S.fundamentos(e, "PETR3", {}).dy12, 0);
delete e.dy12m.PETR3;
assert.strictEqual(X.indicadores(e, "PETR3").dy, null);
assert.strictEqual(S.fundamentos(e, "PETR3", {}).dyNota, "semDados");
// Com DY ausente, um lucro negativo não pode virar renda negativa no simulador.
const prejuizo = { ...e, ttm: { ...e.ttm, lucro_controladora: -10000 },
  series: { ...e.series, lucro_controladora: e.anos.map(() => -12000) } };
const semRenda = S.fundamentos(prejuizo, "PETR3", {});
assert.strictEqual(semRenda.ey, -.1);
assert.strictEqual(semRenda.dy12, null);
assert.strictEqual(semRenda.dy, 0);
assert.strictEqual(semRenda.dyNota, "semDados");
assert.strictEqual(S.fundamentos(prejuizo, "PETR4", {}).dyNota, "prejuizo");
// Conferência independente com os eventos já ajustados pela rotina dos gráficos.
// A série de retorno só credita no pregão seguinte. No último dia a data-com já vale para o DY.
global.document = undefined;
require("../graficos.js");
const M = window.RealTermsMetricas;
for (const empresa of X.EMPRESAS) {
  for (const [tk, dy] of Object.entries(empresa.dy12m)) {
    require("../data/historico/" + tk + ".js");
    const d = window.RealTermsGraficos.diario(tk);
    const fim = empresa.cotacao[tk].data, inicio = M.mesesAntes(fim, 12);
    assert.strictEqual(d.datas[d.datas.length - 1], fim);
    const aReceber = d.h.pv.filter(p => p[0] === fim).reduce((soma, p) => soma + p[1], 0);
    // Se a janela começa sem pregão, excluir data-com anterior ao aniversário.
    const ini = d.datas.find(v => v >= inicio);
    const historico = M.dyDesde(d.datas, d.aj, d.prov, ini);
    if (!d.h.pv.some(p => inicio <= p[0] && p[0] < ini)) {
      assert(Math.abs(dy - historico - aReceber / empresa.cotacao[tk].preco) < 1e-7, tk);
    }
  }
}
console.log("DY por classe e consolidado: ok");
