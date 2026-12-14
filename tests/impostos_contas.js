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

// renda fixa: IR regressivo pelos dias corridos (Lei 11.033/2004)
assert.deepStrictEqual([1, 180, 181, 360, 361, 720, 721, 10000].map(I.irRendaFixa), [0.225, 0.225, 0.2, 0.2, 0.175, 0.175, 0.15, 0.15]);
// IOF regressivo nos primeiros 29 dias (Decreto 6.306/2007): 96% no 1º, 3% no 29º, zero do 30º em diante
assert.strictEqual(I.IOF.length, 29);
for (let i = 1; i < I.IOF.length; i++) assert(I.IOF[i] < I.IOF[i - 1]);
assert.deepStrictEqual([1, 2, 10, 21, 29, 30, 400].map(I.iof), [0.96, 0.93, 0.66, 0.3, 0.03, 0, 0]);
// custódia da B3: 0,20% ao ano; Selic isento até R$ 10 mil (acima, só sobre o que passa); Educa+ e Renda+ isentos
assert.strictEqual(I.custodia("prefixado", 5000), 0.002);
assert.strictEqual(I.custodia("ipca", 1e6), 0.002);
assert.strictEqual(I.custodia("selic", 10000), 0);
assert.strictEqual(I.custodia("selic", 40000), 0.0015);
assert.strictEqual(I.custodia("reserva", 20000), 0.001);
assert.strictEqual(I.custodia("educa", 1e6), 0);
assert.strictEqual(I.custodia("renda", 1e6), 0);
// custódia pela data: 0,30% até 2018, 0,25% de 2019 a 2021 (Selic isento até R$ 10 mil desde 1º/8/2020), 0,20% desde 2022
assert.strictEqual(I.custodia("ipca", 5000, "2015-06-30"), 0.003);
assert.strictEqual(I.custodia("selic", 5000, "2018-12-31"), 0.003);
assert.strictEqual(I.custodia("selic", 5000, "2019-01-01"), 0.0025);
assert.strictEqual(I.custodia("selic", 5000, "2020-07-31"), 0.0025);
assert.strictEqual(I.custodia("selic", 5000, "2020-08-01"), 0);
assert.strictEqual(I.custodia("selic", 20000, "2021-06-30"), 0.00125);
assert.strictEqual(I.custodia("prefixado", 5000, "2021-12-31"), 0.0025);
assert.strictEqual(I.custodia("prefixado", 5000, "2022-01-01"), 0.002);
assert.strictEqual(I.custodia("prefixado", 5000, "2005-01-01"), 0.003);   // antes da primeira regra: a primeira
// ações: 15% sobre o ganho do mês; isento com vendas de até R$ 20 mil no mês; prejuízo não paga
assert.deepStrictEqual(I.irAcoes(20000, 5000, "2024-05-10"), { aliquota: 0.15, isento: true, ir: 0 });
assert.deepStrictEqual(I.irAcoes(20000.01, 5000, "2024-05-10"), { aliquota: 0.15, isento: false, ir: 750 });
assert.deepStrictEqual(I.irAcoes(50000, -100, "2024-05-10"), { aliquota: 0.15, isento: false, ir: 0 });

console.log("regras de imposto: ok");
