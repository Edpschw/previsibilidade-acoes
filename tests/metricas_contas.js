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

// ---------------------------------------------------------------- retorno e risco (séries diárias)

// datas no formato de data/historico (d0 e saltos em dias) e meses para trás
assert.deepStrictEqual(M.datasDe("2024-02-28", [1, 1, 4]), ["2024-02-28", "2024-02-29", "2024-03-01", "2024-03-05"]);
assert.strictEqual(M.mesesAntes("2026-12-11", 1), "2026-11-11");
assert.strictEqual(M.mesesAntes("2026-12-11", 120), "2016-12-11");
assert.strictEqual(M.mesesAntes("2026-03-31", 1), "2026-02-28");   // dia que não existe: último do mês
assert.strictEqual(M.mesesAntes("2024-03-31", 1), "2024-02-29");
assert.strictEqual(M.mesesAntes("2026-01-15", 1), "2025-12-15");
assert.strictEqual(M.ate(["2024-01-02", "2024-01-03"], "2024-01-01"), -1);
assert.strictEqual(M.ate(["2024-01-02", "2024-01-03"], "2024-01-02"), 0);

// variação: parte do último fechamento até a data pedida; sem histórico que cubra o começo, null
const ds = ["2024-01-02", "2024-01-03", "2024-01-04", "2024-01-05", "2024-01-08"], vs = [100, 110, 99, 121, 132];
quase(M.variacao(ds, vs, "2024-01-03"), 132 / 110 - 1);
quase(M.variacao(ds, vs, "2024-01-06"), 132 / 121 - 1);         // fim de semana: o fechamento de sexta
quase(M.variacao(ds, vs, "2024-01-02", "2024-01-04"), 99 / 100 - 1);  // até uma data (CDI no mesmo período)
assert.strictEqual(M.variacao(ds, vs, "2024-01-01"), null);     // o período começa antes do histórico

// volatilidade: retornos diários de +1% e −1% alternados, 100 pregões → desvio de ln(1,01) e ln(0,99) × √252
const dv = [], vv = [100];
for (let i = 0; i <= 100; i++) dv.push(new Date(Date.UTC(2024, 0, 1) + i * 864e5).toISOString().slice(0, 10));
for (let i = 1; i <= 100; i++) vv.push(vv[i - 1] * (i % 2 ? 1.01 : 0.99));
const lr = []; for (let i = 1; i <= 100; i++) lr.push(Math.log(vv[i] / vv[i - 1]));
const media = lr.reduce((a, b) => a + b) / lr.length;
const dp = Math.sqrt(lr.reduce((a, b) => a + (b - media) ** 2, 0) / (lr.length - 1));
quase(M.volatilidade(dv, vv, dv[0]), dp * Math.sqrt(252), 1e-12);
assert.strictEqual(M.volatilidade(dv, vv.map(() => 50), dv[0]), 0);        // preço parado: volatilidade zero
assert.strictEqual(M.volatilidade(dv, vv, dv[50]), null);                   // só 50 retornos: menos de 60
assert.strictEqual(M.volatilidade(dv, vv, "2023-12-31"), null);             // começa antes do histórico

// maior queda: de 130 a 80 (−38,5%), ainda sem voltar; a de 120 a 90 é menor
const dq = ["2024-01-01", "2024-01-02", "2024-01-03", "2024-01-04", "2024-01-05", "2024-01-06", "2024-01-07"];
let q = M.quedaMaxima(dq, [100, 120, 90, 110, 130, 80, 100], dq[0]);
quase(q.queda, 80 / 130 - 1);
assert.deepStrictEqual([q.pico, q.fundo, q.volta], ["2024-01-05", "2024-01-06", null]);
// recupera: volta = primeiro pregão de novo no pico
q = M.quedaMaxima(dq, [100, 120, 90, 110, 125, 119, 121], dq[0]);
quase(q.queda, 90 / 120 - 1);
assert.deepStrictEqual([q.pico, q.fundo, q.volta], ["2024-01-02", "2024-01-03", "2024-01-05"]);
// só sobe: queda zero; o período começa no pregão de partida (a alta antes dele não conta como pico)
q = M.quedaMaxima(dq, [200, 100, 101, 102, 103, 104, 105], dq[1]);
assert.strictEqual(q.queda, 0);
assert.strictEqual(M.quedaMaxima(dq, [1, 2, 3, 4, 5, 6, 7], "2023-12-31"), null);

// mínimo e máximo nos pregões depois da partida
assert.deepStrictEqual(M.extremos(dq, [500, 120, 90, 110, 130, 80, 100], dq[0]),
  { min: { d: "2024-01-06", v: 80 }, max: { d: "2024-01-05", v: 130 } });

// dividend yield por ano: o provento entra no pregão seguinte à data-com (prov[i]) e conta no ano do pregão i − 1.
// Data-com no último pregão de 2023 (29/12) → entra em 02/01/2024, mas é de 2023.
const dd = ["2022-12-30", "2023-06-01", "2023-12-29", "2024-01-02", "2024-06-03", "2024-12-30", "2025-01-02"];
const pr = [10, 11, 12, 12.5, 13, 14, 14.2];
const pv = [0, 0, 0, 0.6, 0.4, 0, 0.3];   // 0,6 com data-com 29/12/2023; 0,4 em 2024; 0,3 com data-com 30/12/2024
const dy = M.dyAnual(dd, pr, pv, [2022, 2023, 2024, 2025]);
assert.deepStrictEqual(dy.map((x) => x.ano), [2022, 2023, 2024, 2025]);
assert.strictEqual(dy[0].v, null);                 // 2022: o histórico começa no último pregão do ano (ano incompleto)
quase(dy[1].v, 0.6 / 12);
quase(dy[2].v, (0.4 + 0.3) / 14);
assert.strictEqual(dy[3].v, null);                 // 2025 ainda sem fim de ano
// 12 meses: o que recebe quem comprou no fechamento de partida (data-com nele ou depois), sobre o último fechamento
quase(M.dyDesde(dd, pr, pv, "2024-01-02"), (0.4 + 0.3) / 14.2);
quase(M.dyDesde(dd, pr, pv, "2023-12-29"), (0.6 + 0.4 + 0.3) / 14.2);   // comprou no fechamento da data-com: recebe
quase(M.dyDesde(dd, pr, pv, "2023-12-28"), (0.6 + 0.4 + 0.3) / 14.2);
assert.strictEqual(M.dyDesde(dd, pr, pv, "2022-12-29"), null);

// IPCA: nível no fim de cada mês desde m0; últimos n meses publicados e o ano até o último mês
const ipca = { m0: "2025-01", i: [1.01, 1.02, 1.03, 1.04, 1.05, 1.06, 1.07, 1.08, 1.09, 1.10, 1.11, 1.12, 1.125, 1.13] };  // até fev/2026
assert.strictEqual(M.ipcaUltimo(ipca), "2026-02");
quase(M.ipcaMeses(ipca, 1), 1.13 / 1.125 - 1);
quase(M.ipcaMeses(ipca, 12), 1.13 / 1.02 - 1);
quase(M.ipcaMeses(ipca, 14), 1.13 - 1);            // desde o começo da série (nível 1 antes do primeiro mês)
assert.strictEqual(M.ipcaMeses(ipca, 15), null);
quase(M.ipcaAno(ipca, 2026), 1.13 / 1.12 - 1);     // jan e fev/2026
assert.strictEqual(M.ipcaAno(ipca, 2027), null);   // nenhum mês de 2027 publicado
assert.strictEqual(M.ipcaUltimo({ m0: "2025-11", i: [1, 1, 1] }), "2026-01");

// filtro de ações: número digitado e faixa
assert.strictEqual(M.numeroDigitado("6,5"), 6.5);
assert.strictEqual(M.numeroDigitado("6.5"), 6.5);
assert.strictEqual(M.numeroDigitado(" 1.234,5 "), 1234.5);
assert.strictEqual(M.numeroDigitado("-2"), -2);
assert.strictEqual(M.numeroDigitado("12%"), 12);
assert.strictEqual(M.numeroDigitado("8x"), 8);
assert.strictEqual(M.numeroDigitado(",5"), 0.5);
assert.strictEqual(M.numeroDigitado(""), null);
assert.strictEqual(M.numeroDigitado("abc"), null);
assert.strictEqual(M.numeroDigitado("1-2"), null);
assert.strictEqual(M.numeroDigitado(null), null);
assert.strictEqual(M.dentro(5, {}), true);
assert.strictEqual(M.dentro(null, {}), true);                  // sem limite, quem não tem o indicador fica
assert.strictEqual(M.dentro(null, { min: 0 }), false);         // com limite, sai
assert.strictEqual(M.dentro(NaN, { max: 10 }), false);
assert.strictEqual(M.dentro(10, { min: 0, max: 10 }), true);   // pontas inclusivas
assert.strictEqual(M.dentro(0, { min: 0, max: 10 }), true);
assert.strictEqual(M.dentro(-3, { max: 10 }), true);           // P/L negativo passa num "até 10" sem mínimo
assert.strictEqual(M.dentro(10.01, { min: 0, max: 10 }), false);
assert.strictEqual(M.dentro(-0.01, { min: 0 }), false);

// ROIC da página = ROIC do ranking (ranking.js, q_roic, antes do corte em −50% e 100%) em todas as empresas da base
require(path.join(raiz, "data", "empresas.js"));
require(path.join(raiz, "setores.js"));
require(path.join(raiz, "ranking.js"));
const qRoic = window.RealTermsRanking.METRICAS.find((m) => m.id === "q_roic");
const atual = (e, c) => (e.ttm && e.ttm[c] != null ? e.ttm[c] : e.series[c][e.series[c].length - 1]);
let n = 0;
window.DADOS.empresas.forEach(function (e) {
  if (e.financeiro) return;
  const r = M.roic(atual(e, "ebit"), atual(e, "pl_controladora"), atual(e, "divida_liquida"));
  const esperado = qRoic.calc(e, {});
  assert.strictEqual(r == null ? null : Math.max(-0.5, Math.min(1, r)), esperado, e.ticker);
  n++;
});
assert(n > 50, "poucas empresas não financeiras: " + n);

console.log("ok");
