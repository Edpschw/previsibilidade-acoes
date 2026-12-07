// Contas das seções de dados conferidos (dfp.js), sem navegador: node tests/dfp_contas.js
global.window = { DADOS: {} }; global.document = undefined;
require(require("path").join(__dirname, "..", "dfp.js"));
const F = window.RealTermsDFP, assert = require("assert");

// empresa do piloto por qualquer ticker dela (PETR3 abre a página da Petrobras); fora do piloto, nada
assert.strictEqual(F.tickerDe({ ticker: "PETR3", tickers: ["PETR3", "PETR4"] }), "PETR4");
assert.strictEqual(F.tickerDe({ ticker: "ABEV3", tickers: ["ABEV3"] }), null);
assert.deepStrictEqual(F.secoes({ ticker: "ABEV3", tickers: ["ABEV3"] }), []);
assert.deepStrictEqual(F.secoes({ ticker: "VALE3", tickers: ["VALE3"] }).map((s) => s[0]), ["s-dfp", "s-div"]);

// reais → milhares na moeda da tela; US$ pela PTAX média do ano; sem PTAX, vazio
const ptax = { 2024: { media: 5.0, fim: 6.0 } };
assert.strictEqual(F.emMil(36606000000, 2024, "brl", ptax), 36606000);
assert.strictEqual(F.emMil(5000000, 2024, "usd", ptax), 1000);
assert.strictEqual(F.emMil(5000000, 2023, "usd", ptax), null);
assert.strictEqual(F.emMil(null, 2024, "brl", ptax), null);

// soma dos itens: US$ fica fora e é contado
const ano = { nao_recorrentes: [
  { moeda: "BRL", valor: -1000, valor_liquido: -660 },
  { moeda: "BRL", valor: 500, valor_liquido: 500 },
  { moeda: "USD", valor: -9999, valor_liquido: null },
] };
assert.deepStrictEqual(F.somaItens(ano), { antes: -500, depois: -160, usd: 1 });

// séries: ajustado vazio no ano sem item; estimado marca a barra clara
const d = { anos: [
  { exercicio: 2023, lucro: { valor: 1000000 }, lucro_ajustado: null, ajustado_estimado: false, aderencia: "acima" },
  { exercicio: 2024, lucro: { valor: 2000000 }, lucro_ajustado: 2500000, ajustado_estimado: true, aderencia: "incompleto" },
  { exercicio: 2025, lucro: null, lucro_ajustado: null, ajustado_estimado: false, aderencia: "sem_lucro" },
  { exercicio: 2026, lucro: { valor: 10 }, lucro_ajustado: null, ajustado_estimado: false, aderencia: null },
] };
const s = F.series(d, "brl", ptax);
assert.deepStrictEqual(s.anos, [2023, 2024, 2025, 2026]);
assert.deepStrictEqual(s.lucro, [1000, 2000, null, 0.01]);
assert.deepStrictEqual(s.ajustado, [null, 2500, null, null]);
assert.deepStrictEqual(s.estimado, [false, true, false, false]);

// placar: prejuízo e sem dado não contam; incompleto conta como ano com dado, mas não como cumprido
const p = F.placar(d);
assert.strictEqual(p.cumpre, 1);
assert.strictEqual(p.comDado, 2);
assert.strictEqual(p.sem_lucro, 1);
assert.strictEqual(p.sem_dado, 1);

// eventos sem auditoria (release ou Relatório da Administração) contados para o selo do ano
assert.strictEqual(F.naoAuditados({ nao_recorrentes: [
  { fonte: { auditado: false } }, { fonte: { auditado: true } }, { fonte: null }, { fonte: { auditado: false } },
] }), 2);
assert.strictEqual(F.naoAuditados({}), 0);

console.log("ok");
