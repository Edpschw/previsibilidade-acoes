// Compara o gráfico e o placar com casos conhecidos e devolve todos os anos para o teste em Python.
const assert = require("assert");
global.window = {};
require("../data/empresas.js");
require("../data/dfp/indice.js");
require("../dfp.js");
const F = window.RealTermsDFP;
const empresa = {anos:[2023, 2024, 2025], series:{lucro_controladora:[1000, 1500, 2500]}};
const ano = {exercicio:2023, lucro:{valor:1000000}, lucro_ajustado:1200000, aderencia:"acima", payout:40};
const dados = {anos: [
  ano,
  {...ano, exercicio:2024, lucro:{valor:1500000}, pendentes:1},
  {...ano, exercicio:2025, lucro:{valor:0, fonte:{doc:"DRE"}}, aderencia:"sem_lucro"},
]};
const leitura = F.conferir(empresa, dados);
const grafico = F.series(leitura, "brl", {});
assert.deepStrictEqual(grafico.lucro, [1000, 1500, null]);
assert.deepStrictEqual(grafico.ajustado, [1200, null, null]);
assert.strictEqual(F.placar(leitura).comDado, 2);
assert.strictEqual(F.placar(leitura).sem_lucro, 0);
assert.strictEqual(leitura.anos[2].payout, null);
assert.strictEqual(leitura.anos[2].lucro.fonte.doc, "DRE");
assert.strictEqual(dados.anos[2].lucro.valor, 0);
assert.strictEqual(dados.anos[1].lucro_ajustado, 1200000);

const resultado = {};
for (const e of window.DADOS.empresas) {
  const tk = F.tickerDe(e);
  if (!tk) continue;
  require("../data/dfp/" + tk + ".js");
  for (const a of F.conferir(e, window.DFP[tk]).anos) {
    resultado[tk + "-" + a.exercicio] = [a.lucro?.valor, a.lucro_ajustado, !!a.revisao, !!a.parcial];
  }
}
console.log(JSON.stringify(resultado));
