// Conta da aba Revisar (revisar.js): base × linhas da CVM e importação da revisão, sem navegador: node tests/revisar_contas.js
global.window = { RealTerms: { L: function (pt) { return pt; }, esc: String, locale: function () { return "pt-BR"; } } };
global.document = undefined;
require(require("path").join(__dirname, "..", "revisar.js"));
const R = window.RealTermsRevisar, assert = require("assert");

// capex: a base somou a mesma linha duas vezes em 2023 (o arquivo da CVM repetia a linha); 2024 certo
// lucro da controladora: duas linhas iguais alimentam a série; a base fica com uma delas, e isso está certo
const e = { anos: [2023, 2024], series: { capex: [200, 100], receita: [1000, 1100], lucro_controladora: [50, 60], lucro_liquido: [55, 66], ebit: [300, 310], ebitda: [400, 330] } };
const b = { anos: [2022, 2023, 2024], dem: {
  dre: { contas: [
    { c: "3.01", v: [900, 1000, 1100], u: ["receita", "receita", "receita"] },
    { c: "3.05", v: [250, 300, 310], u: ["ebit", "ebit", "ebit"] },
    { c: "3.09.01", v: [40, 50, 60], u: ["lucro_controladora", "lucro_controladora", "lucro_controladora"] },
    { c: "3.11.01", v: [40, 50, 60], u: ["lucro_controladora", "lucro_controladora", "lucro_controladora"] },
  ] },
  dfc: { contas: [
    { c: "6.01.01.04", v: [10, 100, 20], u: ["da", "da", "da"] },
    { c: "6.02.01", v: [-90, -100, -100], u: ["capex", "capex", "capex"] },
  ] } } };
const esp = R.pelaCvm(e, b);
assert.strictEqual(esp.receita[0].v, 1000);
assert.strictEqual(esp.capex[0].v, 100);
assert.strictEqual(esp.ebitda[1].v, 330);   // EBIT + depreciação
assert.deepStrictEqual(R.divergencias(e, b), [{ serie: "capex", ano: 2023, base: 200, cvm: 100 }]);

// importação: em cada empresa vence a revisão anotada por último
const n1 = R.importar({ empresas: { PETR4: { s: "ok", n: "conferida", q: "2026-12-01 10:00", m: {} } } });
const n2 = R.importar({ empresas: { PETR4: { s: "problema", n: "velha", q: "2026-11-01 10:00", m: {} }, VALE3: { s: "ok", q: "2026-12-01 11:00" } } });
assert.strictEqual(n1, 1);
assert.strictEqual(n2, 1);
assert.strictEqual(R.importar({}), 0);

console.log("revisar_contas: ok");
