// Regras de imposto (impostos.js), sem navegador: node tests/impostos_contas.js
global.window = {};
require(require("path").join(__dirname, "..", "impostos.js"));
const I = window.RealTermsImpostos, assert = require("assert");

// IR do JCP pela data-com: 15% até 31/12/2025, 17,5% desde 01/01/2026 (LC 224/2025, art. 8º)
assert.strictEqual(I.jcp("2010-06-30"), 0.15);
assert.strictEqual(I.jcp("2025-12-31"), 0.15);
assert.strictEqual(I.jcp("2026-01-01"), 0.175);
assert.strictEqual(I.jcp("2030-01-01"), 0.175);
assert.strictEqual(I.jcp("1990-01-01"), 0.15);              // antes da primeira regra: a primeira
assert.strictEqual(I.jcp(), I.jcp(new Date().toISOString().slice(0, 10)));

// regras em ordem de data, sem repetir data, com fonte legal
for (let i = 0; i < I.JCP.length; i++) {
  assert(/^\d{4}-\d{2}-\d{2}$/.test(I.JCP[i].desde), I.JCP[i].desde);
  assert(I.JCP[i].aliquota > 0 && I.JCP[i].aliquota < 1);
  assert(I.JCP[i].fonte);
  if (i) assert(I.JCP[i - 1].desde < I.JCP[i].desde);
}

// texto das alíquotas por período
assert.strictEqual(I.textoJcp(), "15% até 2025 e 17,5% desde 2026");
assert.strictEqual(I.textoJcp(true), "15% through 2025 and 17.5% since 2026");
// regra no meio do ano aparece com a data inteira; três períodos
const antes = I.JCP.slice();
I.JCP.push({ desde: "2028-07-01", aliquota: 0.2, fonte: "teste" });
assert.strictEqual(I.textoJcp(), "15% até 2025, 17,5% de 2026 a 30/06/2028 e 20% desde 01/07/2028");
assert.strictEqual(I.textoJcp(true), "15% through 2025, 17.5% from 2026 to 2028-06-30 and 20% since 2028-07-01");
I.JCP.length = 0; antes.forEach((r) => I.JCP.push(r));

console.log("regras de imposto: ok");
