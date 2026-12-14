// Contas da aba Tesouro (tesouro.js), sem navegador: node tests/tesouro_contas.js
global.window = {}; global.document = undefined;
require(require("path").join(__dirname, "..", "impostos.js"));   // IR, IOF e custódia (o index.html carrega antes)
require(require("path").join(__dirname, "..", "tesouro.js"));
const T = window.RealTermsTesouro, assert = require("assert");
const quase = (a, b, tol = 1e-9) => assert(Math.abs(a - b) < tol, `${a} != ${b}`);
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

// Títulos do Tesouro Direto em 11/12/2026, como scripts/tesouro.py grava (taxas e preços do arquivo do Tesouro)
const HOJE = "2026-12-11";
const tit = (tipo, venc, compra, pu) => ({ tipo, nome: "", venc, compra, venda: compra == null ? 0.137 : compra + 0.0012, pu_compra: pu, a_venda: compra != null });
const TITULOS = [
  tit("selic", "2027-03-01", 0.0006, 20498.23), tit("selic", "2029-03-01", 0.0005, 20476.77),
  tit("prefixado", "2027-01-01", 0.1353, 993.47), tit("prefixado", "2028-01-01", 0.1365, 874.54),
  tit("prefixado", "2029-01-01", 0.1383, 768.6), tit("prefixado", "2031-01-01", 0.1423, 585.77),
  tit("prefixado", "2032-01-01", 0.1436, 509.88),
  tit("prefixado_juros", "2029-01-01", 0.1372, 984.42),
  tit("ipca", "2029-05-15", 0.0715), tit("ipca", "2032-08-15", 0.0753), tit("ipca", "2035-05-15", 0.0746),
  tit("ipca", "2040-08-15", 0.0716), tit("ipca", "2045-05-15", 0.0711),
  tit("ipca_juros", "2030-08-15", 0.0733), tit("ipca_juros", "2032-08-15", 0.0748), tit("ipca_juros", "2035-05-15", 0.0744),
  tit("educa", "2037-12-15", 0.0743), tit("renda", "2084-12-15", 0.0717),
];
const acha = (tipo, venc) => TITULOS.find((t) => t.tipo === tipo && t.venc === venc);

// ------------------------------------------------------------ calendário

// Páscoa (dela saem carnaval, Sexta-feira Santa e Corpus Christi)
assert.deepStrictEqual([2000, 2019, 2024, 2025, 2026, 2027].map((a) => iso(T.pascoa(a))),
  ["2000-04-23", "2019-04-21", "2024-03-31", "2025-04-20", "2026-04-05", "2027-03-28"]);
// dias úteis do dia seguinte à data-base até a véspera do vencimento
assert.strictEqual(T.diasUteis(HOJE, "2027-01-01"), 13);              // 25/12 é feriado
assert.strictEqual(T.diasUteis("2026-02-13", "2026-02-19"), 1);       // carnaval 16 e 17/02/2026: só a quarta
assert.strictEqual(T.diasUteis("2026-11-19", "2026-11-23"), 0);       // 20/11 é feriado nacional desde 2024
assert.strictEqual(T.diasUteis("2023-11-19", "2023-11-21"), 1);       // em 2023 ainda não era
assert.strictEqual(T.diasUteis(HOJE, HOJE), 0);
// o preço publicado de cada Prefixado é 1.000 ÷ (1 + taxa)^(dias úteis ÷ 252): confere o calendário até 2032
TITULOS.filter((t) => t.tipo === "prefixado").forEach((t) => {
  const pu = 1000 / Math.pow(1 + t.compra, T.diasUteis(HOJE, t.venc) / 252);
  assert(Math.abs(pu - t.pu_compra) < 0.02, `${t.venc}: ${pu} != ${t.pu_compra}`);
});
// e o dos prefixados com juros semestrais (10% ao ano, pagos em 1º/1 e 1º/7; 1º/7/2027, 2030 e 2031 caem em dia
// útil): confere que a conta vai até a véspera de cada pagamento
const cupom = 1000 * (Math.sqrt(1.1) - 1);
[["2027-01-01", 0.1362, 1041.92], ["2029-01-01", 0.1372, 984.42], ["2031-01-01", 0.1421, 926.42],
  ["2033-01-01", 0.1444, 879.24], ["2035-01-01", 0.1452, 845.67], ["2037-01-01", 0.1448, 823.29]].forEach(([venc, r, pu]) => {
  let v = 0;
  for (let a = 2027; a <= +venc.slice(0, 4); a++) ["01-01", "07-01"].forEach((md) => {
    const d = a + "-" + md;
    if (d > HOJE && d <= venc) v += (d === venc ? 1000 + cupom : cupom) / Math.pow(1 + r, T.diasUteis(HOJE, d) / 252);
  });
  assert(Math.abs(v - pu) < 0.02, `${venc}: ${v} != ${pu}`);
});
assert.strictEqual(T.dias(HOJE, "2032-01-01"), 1847);

// ------------------------------------------------------------ até o vencimento

const op = { hoje: HOJE, selic: 0.1364, inflacao: 0.0463, valor: 10000 };

// Prefixado 2032 a 14,36%: o fator bruto é o do preço (1.000 ÷ 509,88); custódia 0,20% ao ano corrido; IR de 15%
// (> 720 dias); ao ano na base de 252 dias úteis, a da taxa
let t = acha("prefixado", "2032-01-01"), r = T.liquido(t, op);
const anos = 1847 / 365.25, b32 = 1265 / 252;
assert.strictEqual(r.du, 1265);
quase(r.bruto, 0.1436);
assert(Math.abs(Math.pow(1 + r.bruto, b32) - 1000 / 509.88) < 1e-4);
assert.deepStrictEqual([r.ir, r.iof, r.custodia], [0.15, 0, 0.002]);
let f = Math.pow(1.1436, b32) * Math.pow(0.998, anos), n = f - 0.15 * (f - 1);
quase(r.liquido, Math.pow(n, 1 / b32) - 1);
quase(r.real, Math.pow(n / Math.pow(1.0463, anos), 1 / b32) - 1);     // a inflação do mesmo período
assert(r.liquido > 0.122 && r.liquido < 0.126);                        // ≈ 12,4% ao ano

// IPCA+ 2035: juro real pelos dias úteis, inflação pelos dias corridos
t = acha("ipca", "2035-05-15"); r = T.liquido(t, op);
const a35 = T.dias(HOJE, t.venc) / 365.25, b35 = T.diasUteis(HOJE, t.venc) / 252;
const g35 = Math.pow(1.0746, b35) * Math.pow(1.0463, a35);
quase(r.bruto, Math.pow(g35, 1 / b35) - 1);
assert(Math.abs(r.bruto - (1.0746 * 1.0463 - 1)) < 0.001);            // ≈ juro real mais inflação
f = g35 * Math.pow(0.998, a35); n = f - 0.15 * (f - 1);
quase(r.liquido, Math.pow(n, 1 / b35) - 1);
quase(r.real, Math.pow(n / Math.pow(1.0463, a35), 1 / b35) - 1);
// mais inflação, mais rendimento nominal; o líquido acima da inflação fica perto
const r2 = T.liquido(t, Object.assign({}, op, { inflacao: 0.08 }));
assert(r2.liquido > r.liquido && Math.abs(r2.real - r.real) < 0.005);

// Selic: isento de custódia até R$ 10 mil; acima, 0,20% só sobre o que passa
t = acha("selic", "2029-03-01");
r = T.liquido(t, Object.assign({}, op, { valor: 5000 }));
assert.strictEqual(r.custodia, 0);
quase(r.bruto, 1.1364 * 1.0005 - 1);                                  // a Selic de hoje mais a taxa do título
assert.strictEqual(T.dias(HOJE, t.venc), 811);
assert.strictEqual(r.ir, 0.15);                                        // mais de 720 dias
r = T.liquido(t, Object.assign({}, op, { valor: 20000 }));
quase(r.custodia, 0.001);
// IR pelo prazo: 80 dias (Selic 2027) 22,5%; 386 dias (Prefixado 2028) 17,5%
assert.strictEqual(T.liquido(acha("selic", "2027-03-01"), op).ir, 0.225);
assert.strictEqual(T.liquido(acha("prefixado", "2028-01-01"), op).ir, 0.175);

// Prefixado 2027 (21 dias): IOF de 30% do rendimento e IR de 22,5% sobre o resto
t = acha("prefixado", "2027-01-01"); r = T.liquido(t, op);
assert.deepStrictEqual([r.dias, r.du, r.iof, r.ir], [21, 13, 0.3, 0.225]);
f = Math.pow(1.1353, 13 / 252) * Math.pow(0.998, 21 / 365.25);
const aIof = 0.3 * (f - 1), aIr = 0.225 * (f - 1 - aIof);
quase(r.liquido, Math.pow(f - aIof - aIr, 252 / 13) - 1);
quase(r.bruto, 0.1353);

// sem conta: título com cupom, Selic sem a Selic, vencido, sem taxa
assert.strictEqual(T.liquido(acha("prefixado_juros", "2029-01-01"), op), null);
assert.strictEqual(T.liquido(acha("educa", "2037-12-15"), op), null);
assert.strictEqual(T.liquido(acha("selic", "2027-03-01"), Object.assign({}, op, { selic: null })), null);
assert.strictEqual(T.liquido(Object.assign({}, acha("prefixado", "2027-01-01"), { venc: HOJE }), op), null);
assert.strictEqual(T.liquido({ tipo: "prefixado", venc: "2030-01-01", compra: null, venda: null }, op), null);

// nome do Renda+ e do Educa+: o ano do primeiro pagamento (Renda+ 2065 vence em 15/12/2084; Educa+ 2026, em 2030)
assert.deepStrictEqual([["renda", "2084-12-15"], ["renda", "2049-12-15"], ["educa", "2030-12-15"], ["ipca", "2035-05-15"]]
  .map(([tipo, venc]) => T.nomeAno({ tipo, venc })), ["2065", "2030", "2026", "2035"]);

// fora de venda: vale a taxa de venda
assert.strictEqual(T.taxa({ compra: null, venda: 0.137 }), 0.137);
assert.strictEqual(T.taxa({ compra: 0.1, venda: 0.11 }), 0.1);

// ------------------------------------------------------------ juro real de ~10 anos e inflação implícita

assert.strictEqual(T.real10(TITULOS, HOJE), acha("ipca", "2035-05-15"));        // 8,4 anos; o 2040 tem 13,7
const semPrincipal = TITULOS.filter((t) => t.tipo !== "ipca" || t.venc === "2029-05-15");
assert.strictEqual(T.real10(semPrincipal, HOJE), acha("ipca_juros", "2035-05-15")); // sem IPCA+ de 5 a 15 anos
assert.strictEqual(T.real10(TITULOS.filter((t) => !/^ipca/.test(t.tipo)), HOJE), null);

const imp = T.implicitas(TITULOS.filter((t) => t.a_venda));
assert.deepStrictEqual(imp.map((x) => [x.pre.venc, x.ipca.tipo, x.ipca.venc]), [
  ["2028-01-01", "ipca", "2029-05-15"],
  ["2029-01-01", "ipca", "2029-05-15"],
  ["2031-01-01", "ipca_juros", "2030-08-15"],     // o mais perto, mesmo com juros semestrais
  ["2032-01-01", "ipca", "2032-08-15"],           // empate de vencimento: o sem cupom
]);                                               // o de 2027 fica sem par (IPCA+ mais perto a 865 dias)
quase(imp[3].inflacao, 1.1436 / 1.0753 - 1);
assert(Math.abs(imp[3].inflacao - 0.0635) < 0.0001);

// ------------------------------------------------------------ lucro sobre preço das ações

const empresas = [
  // lucro de 12 meses 100 sobre valor de mercado 1.000; nos anos, 80/800 e 90/1.000
  { valor_mercado: 1000, ttm: { lucro_controladora: 100 }, anos: [2023, 2024], series: { lucro_controladora: [80, 90], valor_mercado: [800, 1000] } },
  // sem 12 meses: o último exercício (prejuízo de 50); em 2023 sem lucro
  { valor_mercado: 500, ttm: null, anos: [2023, 2024], series: { lucro_controladora: [null, -50], valor_mercado: [500, 400] } },
  // sem valor de mercado hoje: fica fora de hoje, entra em 2024
  { valor_mercado: null, ttm: { lucro_controladora: 10 }, anos: [2024], series: { lucro_controladora: [20], valor_mercado: [100] } },
];
const lp = T.lucroPreco(empresas);
quase(lp.hoje.agregado, 50 / 1500);
quase(lp.hoje.mediana, 0);                         // mediana de 10% e −10%
assert.strictEqual(lp.hoje.n, 2);
quase(lp.anos[2023].agregado, 0.1);
assert.strictEqual(lp.anos[2023].n, 1);
quase(lp.anos[2024].agregado, (90 - 50 + 20) / 1500);
quase(lp.anos[2024].mediana, 0.09);                // 9%, −12,5% e 20%
assert.strictEqual(lp.anos[2024].n, 3);

// série mensal: valor do mês ou de até 2 meses antes
const serie = { m0: "2023-01", real10: new Array(24).fill(null) };
serie.real10[11] = 0.05; serie.real10[20] = 0.06;                // dez/2023 e set/2024
assert.strictEqual(T.noMes(serie, "real10", "2023-12"), 0.05);
assert.strictEqual(T.noMes(serie, "real10", "2024-12"), null);      // 3 meses antes: velho demais
assert.strictEqual(T.noMes(serie, "real10", "2024-11"), 0.06);
assert.strictEqual(T.noMes(serie, "real10", "2022-12"), null);      // antes do começo
assert.strictEqual(T.noMes(serie, "real10", "2025-03"), null);      // depois do fim
assert.strictEqual(T.noMes(null, "real10", "2024-01"), null);

// anos com ao menos metade das empresas de hoje (2 → mínimo 1) e hoje no fim
let cmp = T.comparacao(lp, serie, 0.0746);
assert.deepStrictEqual(cmp.map((x) => [x.rotulo, x.n, x.real]), [["2023", 1, 0.05], ["2024", 3, null], ["hoje", 2, 0.0746]]);
// com 4 empresas hoje o mínimo é 2: 2023 sai
cmp = T.comparacao({ hoje: { agregado: 0.1, mediana: 0.1, n: 4 }, anos: lp.anos }, serie, null);
assert.deepStrictEqual(cmp.map((x) => x.rotulo), ["2024", "hoje"]);

console.log("contas do Tesouro: ok");
