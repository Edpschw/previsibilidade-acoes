// Contas de metricas.js (ROIC, mediana do setor, faixa histórica dos múltiplos), sem navegador: node tests/metricas_contas.js
global.window = {}; global.document = undefined;
const path = require("path"), assert = require("assert");
const raiz = path.join(__dirname, "..");
require(path.join(raiz, "metricas.js"));
const M = window.RealTermsMetricas;
const quase = (a, b, tol = 1e-12) => assert(Math.abs(a - b) < tol, `${a} != ${b}`);

// mediana: ignora o que não é número finito
assert.strictEqual(M.mediana([]), null);
assert.strictEqual(M.mediana([null, NaN, Infinity]), null);
assert.strictEqual(M.mediana([3, 1, 2]), 2);
assert.strictEqual(M.mediana([4, null, 1, 3, 2]), 2.5);

// ROIC = EBIT × (1 − 34%) / (patrimônio da controladora + dívida líquida)
quase(M.roic(100, 400, 100), 100 * 0.66 / 500);
quase(M.roic(100, 400, -100), 100 * 0.66 / 300);   // caixa líquido reduz o capital
quase(M.roic(100, 400, null), 100 * 0.66 / 400);   // sem dívida líquida, conta zero (como no ranking)
quase(M.roic(-50, 400, 100), -50 * 0.66 / 500);    // prejuízo operacional: ROIC negativo
assert.strictEqual(M.roic(100, 100, -100), null);  // capital zero
assert.strictEqual(M.roic(100, 100, -300), null);  // capital negativo
assert.strictEqual(M.roic(null, 400, 100), null);
assert.strictEqual(M.roic(100, null, 100), null);

// referência: mediana das outras empresas do grupo com 3 ou mais valores; senão, das outras do site
assert.deepStrictEqual(M.referencia([5, null, 7, 9], [1, 2, 3, 5, 7, 9]), { v: 7, n: 3, setor: true });
assert.deepStrictEqual(M.referencia([5, 7, null], [1, 2, 3, 5, 7]), { v: 3, n: 5, setor: false });
assert.deepStrictEqual(M.referencia([], [4, 8]), { v: 6, n: 2, setor: false });
assert.strictEqual(M.referencia([null], [null, NaN]), null);
assert.deepStrictEqual(M.referencia([5, 7], [1, 2, 3], 2), { v: 6, n: 2, setor: true });  // mínimo ajustável

// faixa: fins de ano 2016–2020, hoje 15
const anos = (vals) => vals.map((v, k) => ({ ano: 2016 + k, v: v }));
let f = M.faixa(anos([10, 12, 8, 20, 11]), 15);
assert.strictEqual(f.n, 5);
assert.deepStrictEqual(f.min, { ano: 2018, v: 8 });
assert.deepStrictEqual(f.max, { ano: 2019, v: 20 });
assert.strictEqual(f.mediana, 11);
assert.strictEqual(f.menores, 4);
assert.strictEqual(f.maiores, 1);
assert.strictEqual(f.lo, 8);
assert.strictEqual(f.hi, 20);
quase(f.pos(8), 0.04);                       // 4% de margem em cada ponta
quase(f.pos(20), 0.96);
quase(f.pos(14), 0.04 + 0.92 * 6 / 12);
assert.strictEqual(f.fora(20), false);

// um ano de lucro quase zero (100x, mais de 3× a mediana) vai para a borda e não achata a escala; o texto
// continua com o valor verdadeiro (max)
f = M.faixa(anos([10, 11, 12, 9, 100]), 10.5);
assert.strictEqual(f.mediana, 11);
assert.strictEqual(f.hi, 12);
assert.strictEqual(f.max.v, 100);
assert.strictEqual(f.fora(100), true);
quase(f.pos(100), 0.96);
assert.strictEqual(f.menores, 2);   // 10 e 9
assert.strictEqual(f.maiores, 3);   // 11, 12 e 100

// hoje fora da escala do histórico também vai para a borda
f = M.faixa(anos([10, 11, 12]), 50);
assert.strictEqual(f.fora(50), true);
quase(f.pos(50), 0.96);
assert.strictEqual(f.menores, 3);
// hoje dentro de 3× a mediana amplia a escala
f = M.faixa(anos([10, 11, 12]), 30);
assert.strictEqual(f.hi, 30);
assert.strictEqual(f.fora(30), false);

// menos de 3 anos com valor: sem faixa
assert.strictEqual(M.faixa(anos([10, null, 12, NaN]), 11), null);
assert.strictEqual(M.faixa([], 11), null);
// sem valor hoje (prejuízo nos 12 meses): a faixa sai, sem comparação
f = M.faixa(anos([10, null, 12, 14]), null);
assert.strictEqual(f.n, 3);
assert.strictEqual(f.hoje, null);
assert.strictEqual(f.menores, null);
assert.strictEqual(f.maiores, null);
assert.strictEqual(f.lo, 10);
// todos iguais: ponto no meio; empate não conta como maior nem menor
f = M.faixa(anos([5, 5, 5]), 5);
assert.strictEqual(f.pos(5), 0.5);
assert.strictEqual(f.menores, 0);
assert.strictEqual(f.maiores, 0);

// ROIC da página = ROIC do ranking (ranking.js, q_roic, antes do corte em −50% e 100%) em todas as empresas da base
require(path.join(raiz, "data", "empresas.js"));
require(path.join(raiz, "setores.js"));
require(path.join(raiz, "ranking.js"));
const q = window.RealTermsRanking.METRICAS.find((m) => m.id === "q_roic");
const atual = (e, c) => (e.ttm && e.ttm[c] != null ? e.ttm[c] : e.series[c][e.series[c].length - 1]);
let n = 0;
window.DADOS.empresas.forEach(function (e) {
  if (e.financeiro) return;
  const r = M.roic(atual(e, "ebit"), atual(e, "pl_controladora"), atual(e, "divida_liquida"));
  const esperado = q.calc(e, {});
  assert.strictEqual(r == null ? null : Math.max(-0.5, Math.min(1, r)), esperado, e.ticker);
  n++;
});
assert(n > 50, "poucas empresas não financeiras: " + n);

console.log("ok");
