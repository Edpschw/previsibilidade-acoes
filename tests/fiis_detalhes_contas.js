// Contas de fiis-detalhes.js (rendimentos e vacância da aba FIIs), sem navegador: node tests/fiis_detalhes_contas.js
global.window = {}; global.document = undefined;
const path = require("path"), assert = require("assert");
require(path.join(__dirname, "..", "fiis-detalhes.js"));
const F = window.RealTermsFiisDetalhes;
const quase = (a, b, tol = 1e-12) => assert(Math.abs(a - b) < tol, `${a} != ${b}`);

// meses
assert.strictEqual(F.somaMeses("2026-11", 2), "2027-01");
assert.strictEqual(F.somaMeses("2026-01", -1), "2025-12");
assert.strictEqual(F.somaMeses("2026-12", -24), "2024-12");

// desdobramento 1:10 com último dia "com" em 13/04/2018: o que tem data-com até esse dia vale 10 cotas de hoje
// (a mesma regra de fator_depois em scripts/fiis_detalhes.py)
const ev = [{ data: "2018-04-13", tipo: "desdobramento", fator: 10 }];
assert.strictEqual(F.fatorDepois(ev, "2018-03-29"), 10);
assert.strictEqual(F.fatorDepois(ev, "2018-04-13"), 10);
assert.strictEqual(F.fatorDepois(ev, "2018-04-30"), 1);
assert.strictEqual(F.fatorDepois([], "2018-03-29"), 1);
assert.strictEqual(F.fatorDepois(null, "2018-03-29"), 1);
// grupamento 10:1 depois de um desdobramento 1:2: os fatores se multiplicam
assert.strictEqual(F.fatorDepois([{ data: "2020-01-10", fator: 2 }, { data: "2022-06-30", fator: 0.1 }], "2019-12-31"), 0.2);

// rendimentos por mês da data-com, na cota de hoje; amortização à parte
const pm = F.porMes([
  ["2018-03-29", 8.7, "r"], ["2018-04-30", 0.65, "r"], ["2018-04-30", 0.1, "a"], ["2018-05-30", 0.65, "r"], ["2018-05-31", 0.05, "r"],
], ev);
quase(pm["2018-03"].r, 0.87);
assert.strictEqual(pm["2018-03"].a, 0);
quase(pm["2018-04"].r, 0.65);
quase(pm["2018-04"].a, 0.1);
quase(pm["2018-05"].r, 0.7);   // dois rendimentos no mesmo mês somam
assert.deepStrictEqual(F.porMes(null, ev), {});

// mediana ignora o que não é número
assert.strictEqual(F.mediana([]), null);
assert.strictEqual(F.mediana([null, NaN, Infinity]), null);
assert.strictEqual(F.mediana([0.12, null, 0.1, 0.11]), 0.11);
quase(F.mediana([0.9, 1.1, 1.0, 0.8]), 0.95);

// DY de 12 meses sobre o preço da lista; sem rendimento ou sem preço, nada
quase(F.dy12({ r12: 13.55, n12: 12 }, 141), 13.55 / 141);
assert.strictEqual(F.dy12({ r12: null, n12: 0 }, 141), null);
assert.strictEqual(F.dy12({ r12: 13.55, n12: 12 }, null), null);
assert.strictEqual(F.dy12(null, 141), null);

// vacância da lista: com imóveis que pesem e sem a que parece ser a ocupação
assert.strictEqual(F.vacLista({ vac: 0.0245, comp: [0.95, 0, 0, 0.05], avisos: [] }), 0.0245);
assert.strictEqual(F.vacLista({ vac: 0.918, comp: [0.9, 0, 0, 0.1], avisos: [{ cod: "vacancia_parece_ocupacao", v: 0.918, v_rec: 0.97 }] }), null);
assert.strictEqual(F.vacLista({ vac: 1.0, comp: [0.03, 0.92, 0.03, 0.02], avisos: [] }), null);   // recebíveis com um imóvel
assert.strictEqual(F.vacLista({ vac: 0.4, comp: null }), 0.4);
assert.strictEqual(F.vacLista({ vac: null }), null);
assert.strictEqual(F.vacLista(null), null);

// os detalhes de um fundo vêm de window.FIIS_DET
window.FIIS_DET = { gerado_em: "2026-12-19", fundos: { HGLG11: { r12: 13.55, n12: 12 } } };
assert.strictEqual(F.det("HGLG11").r12, 13.55);
assert.strictEqual(F.det("XXXX11"), null);

console.log("fiis_detalhes_contas: ok");
