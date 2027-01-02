// Contas da carteira (carteira.js) com histórico sintético, sem navegador: node tests/carteira_contas.js
const armazenado = {};
global.window = {
  DADOS: {}, HIST: {},
  localStorage: {
    getItem: (k) => (k in armazenado ? armazenado[k] : null),
    setItem: (k, v) => { armazenado[k] = String(v); },
    removeItem: (k) => { delete armazenado[k]; },
  },
};
global.document = undefined;
require(require("path").join(__dirname, "..", "impostos.js"));   // as alíquotas por data (o index.html carrega antes)
require("../referencias.js");
require(require("path").join(__dirname, "..", "carteira.js"));
const C = window.RealTermsCarteira, assert = require("assert");
{
  const dados=[
    {ticker:"ABCZ3",tipo:"compra",quantidade:1,preco:10,custos:1},
    {ticker:"TEST11",tipo:"venda",quantidade:0.3,preco:50},
    {ticker:"ABCZ3",tipo:"compra",quantidade:3,preco:20},
    {ticker:"ABCZ3",tipo:"venda",quantidade:2,preco:30}
  ];
  const [a,b]=C.agruparMovimentacoes(dados);
  assert.deepStrictEqual(a.itens,[dados[0],dados[2],dados[3]]);
  assert.deepStrictEqual(a.compra,{quantidade:4,media:17.5});
  assert.deepStrictEqual(a.venda,{quantidade:2,media:30});
  assert.strictEqual(a.liquida,2);
  assert.strictEqual(b.liquida,-0.3);
  const resumo=C.agruparMovimentacoes([
    {ticker:"ABCZ3F",compras:10,precoCompra:15,vendas:1,precoVenda:null},
    {ticker:"ABCZ3",compras:100,precoCompra:26,vendas:2,precoVenda:10}
  ],true);
  assert.strictEqual(resumo.length,1);
  assert.strictEqual(resumo[0].compra.media,25);
  assert.strictEqual(resumo[0].venda.media,null);
  assert.strictEqual(resumo[0].itens[0].ticker,"ABCZ3F");
}
const quase = (a, b, tol = 1e-6) => assert(Math.abs(a - b) < tol, `${a} != ${b}`);

// 7 pregões: R$ 10, 12, 20, 10 (desdobramento 1:2 em 05/01), 11, 11, 12.
// JCP de R$ 1 com data-com 04/01 (pago 09/01, antes do fim) e dividendo de R$ 0,50 com data-com 08/01 (pago depois).
const h = { t: "TEST3", d0: "2024-01-02", dd: [1, 1, 1, 3, 1, 1], esc: 100, p0: 1000, dp: [200, 800, -1000, 100, 0, 100],
  ev: [["2024-01-05", 2, "desdobramento", "b3"]],
  pv: [["2024-01-04", 1.0, "jcp", "2024-01-09"], ["2024-01-08", 0.5, "dividendo", "2024-02-01"]] };
const s = C.decodificar(h);
assert.deepStrictEqual(s.datas, ["2024-01-02", "2024-01-03", "2024-01-04", "2024-01-05", "2024-01-08", "2024-01-09", "2024-01-10"]);
assert.deepStrictEqual(s.precos, [10, 12, 20, 10, 11, 11, 12]);

const L = (tipo, data, quantidade, preco, custos, id) => ({ id: id || `${tipo}-${data}`, ticker: "TEST3", tipo, data, quantidade, preco, custos });
const lancs = [
  L("venda", "2024-01-08", 100, 11, 5),     // fora de ordem de propósito
  L("compra", "2024-01-02", 100, 10, 5),
  L("compra", "2024-01-04", 100, 20, 5),    // no dia da data-com: recebe o JCP
];

// ---------------------------------------------------------------- posição
let p = C.posicao(s, lancs);
// compras: 1.005 + 2.005 = 3.010 por 200 ações; o desdobramento leva a 400 ações (preço médio 7,525)
quase(p.comprado, 3010);
assert.deepStrictEqual(p.eventos.map((e) => [e.data, e.fator]), [["2024-01-05", 2]]);
// venda de 100 a R$ 11 com R$ 5 de custos: recebe 1.095; custo saindo = 3.010 × 100/400 = 752,50
quase(p.vendido, 1095);
quase(p.realizado, 1095 - 752.5);
quase(p.qtd, 300);
quase(p.custo, 2257.5);
quase(p.pm, 7.525);
// JCP: 200 ações na data-com × R$ 1, menos 15% de IR = 170, pago; dividendo: 300 × 0,50 = 150, a receber
quase(p.recebido.jcp, 170);
quase(p.recebido.ir, 30);
quase(p.aReceber, 150);
quase(p.proventosRecebidos, 170);
assert.deepStrictEqual(p.proventos.map((x) => [x.com, x.quantidade, x.pago]), [["2024-01-04", 200, true], ["2024-01-08", 300, false]]);
// hoje: 300 × R$ 12
assert.strictEqual(p.dataPreco, "2024-01-10");
quase(p.valor, 3600);
quase(p.valorizacao, 3600 - 2257.5);
quase(p.valorizacaoPct, (3600 - 2257.5) / 2257.5);
// resultado = valorização + vendas + proventos; bate com o dinheiro: saiu 3.010, voltou 1.095 + 170 + 150 + 3.600
quase(p.resultado, 1095 + 170 + 150 + 3600 - 3010);
assert.strictEqual(p.aberta, true);
assert.strictEqual(p.avisos.length, 0);

// sem IR no JCP
quase(C.posicao(s, lancs, { irJcp: false }).recebido.jcp, 200);

// IR do JCP pela data-com: 15% até 2025, 17,5% desde 2026 (LC 224/2025). 100 ações a R$ 10; JCP de R$ 1 com
// data-com em 30/12/2025 (pago em 06/01/2026) e outro em 05/01/2026 (pago em 07/01/2026)
const hv = { t: "VIRA3", d0: "2025-12-29", dd: [1, 3, 4, 1, 1], esc: 1, p0: 10, dp: [0, 0, 0, 0, 0], ev: [],
  pv: [["2025-12-30", 1.0, "jcp", "2026-01-06"], ["2026-01-05", 1.0, "jcp", "2026-01-07"]] };
const sv = C.decodificar(hv), lv = [{ id: "v1", ticker: "VIRA3", tipo: "compra", data: "2025-12-29", quantidade: 100, preco: 10, custos: 0 }];
p = C.posicao(sv, lv);
quase(p.recebido.jcp, 85 + 82.5);
quase(p.recebido.ir, 15 + 17.5);
assert.deepStrictEqual(p.proventos.map((x) => Math.round(x.ir * 100) / 100), [15, 17.5]);
quase(C.posicao(sv, lv, { irJcp: false }).recebido.ir, 0);
// a série diária desconta a mesma alíquota: com o preço parado, cada provento líquido é o retorno do pregão
// seguinte à data-com (8,5% e depois 8,25%)
const dv = C.diaria([{ s: sv, lancs: lv }]);
quase(dv.cota[dv.cota.length - 1], (1 + 85 / 1000) * (1 + 82.5 / 1000));

// quantidade em cada dia: o desdobramento conta a partir da data dele; a venda, no fim do dia
assert.strictEqual(C.quantidadeEm(s, lancs, "2024-01-01"), 0);
assert.strictEqual(C.quantidadeEm(s, lancs, "2024-01-03"), 100);
assert.strictEqual(C.quantidadeEm(s, lancs, "2024-01-04"), 200);
assert.strictEqual(C.quantidadeEm(s, lancs, "2024-01-05"), 400);
assert.strictEqual(C.quantidadeEm(s, lancs, "2024-01-08"), 300);

// compra na própria data do desdobramento já está na base nova: não multiplica
p = C.posicao(s, [L("compra", "2024-01-05", 10, 10, 0)]);
quase(p.qtd, 10);
assert.strictEqual(p.eventos.length, 0);

// venda na data-com perde o provento; compra no dia seguinte também não recebe
p = C.posicao(s, [L("compra", "2024-01-02", 100, 10, 0), L("venda", "2024-01-04", 100, 20, 0), L("compra", "2024-01-05", 50, 10, 0)]);
assert.strictEqual(p.proventos.filter((x) => x.com === "2024-01-04").length, 0);
quase(p.realizado, 1000);
quase(p.qtd, 50);   // a recompra depois da venda total começa um preço médio novo
quase(p.pm, 10);

// venda maior que a posição: avisa e usa só o que havia; a posição fecha
p = C.posicao(s, lancs.concat([L("venda", "2024-01-09", 500, 11, 0, "v-demais")]));
assert.strictEqual(p.avisos.length, 1);
assert.strictEqual(p.avisos[0].tipo, "venda_maior");
assert.strictEqual(p.avisos[0].id, "v-demais");
quase(p.avisos[0].posicao, 300);
assert.strictEqual(p.aberta, false);
quase(p.qtd, 0); quase(p.custo, 0); quase(p.valor, 0);
quase(p.realizado, (1095 - 752.5) + (300 * 11 - 2257.5));

// sem histórico no site: fica pelo custo e avisa
p = C.posicao(null, [{ id: "x", ticker: "ZZZZ3", tipo: "compra", data: "2024-01-02", quantidade: 10, preco: 5, custos: 0 }]);
assert.strictEqual(p.preco, null);
quase(p.valor, 50); quase(p.valorizacao, 0);
assert.strictEqual(p.avisos[0].tipo, "sem_historico");
// compra antes do começo do histórico: avisa
p = C.posicao(s, [L("compra", "2023-12-01", 10, 9, 0)]);
assert.strictEqual(p.avisos[0].tipo, "antes_do_historico");

// em dólar: cada valor pela taxa do seu dia (5 até 04/01, 4 depois)
const fx = (d) => (d < "2024-01-05" ? 5 : 4);
p = C.posicao(s, lancs, { fx });
quase(p.comprado, 1005 / 5 + 2005 / 5);
quase(p.realizado, 1095 / 4 - 602 * 100 / 400);
quase(p.recebido.jcp, 170 / 4);        // pago em 09/01
quase(p.aReceber, 150 / 4);            // a receber: taxa do último pregão
quase(p.preco, 3);
quase(p.valor, 900);
quase(p.custo, 602 * 300 / 400);

// ---------------------------------------------------------------- carteira inteira
const h2 = { t: "OUTR4", d0: "2024-01-02", dd: [1, 1, 1, 3, 1, 1], esc: 1, p0: 50, dp: [0, 0, 0, 0, 0, 10], ev: [], pv: [] };
const s2 = C.decodificar(h2);
const outros = [
  { id: "o1", ticker: "OUTR4", tipo: "compra", data: "2024-01-03", quantidade: 10, preco: 50, custos: 0 },
  { id: "o2", ticker: "FECH3", tipo: "compra", data: "2024-01-02", quantidade: 10, preco: 10, custos: 0 },
  { id: "o3", ticker: "FECH3", tipo: "venda", data: "2024-01-03", quantidade: 10, preco: 12, custos: 0 },
];
const h3 = { t: "FECH3", d0: "2024-01-02", dd: [1], esc: 1, p0: 10, dp: [2], ev: [], pv: [] };
const cart = C.calcular(lancs.concat(outros), { TEST3: s, OUTR4: s2, FECH3: C.decodificar(h3) });
assert.deepStrictEqual(cart.posicoes.map((x) => x.t), ["TEST3", "OUTR4"]);   // da maior para a menor
assert.deepStrictEqual(cart.encerradas.map((x) => x.t), ["FECH3"]);
quase(cart.total.valor, 3600 + 600);
quase(cart.total.custo, 2257.5 + 500);
quase(cart.total.realizado, 342.5 + 20);
quase(cart.total.proventos, 170);
quase(cart.total.aReceber, 150);
quase(cart.total.comprado, 3010 + 500 + 100);
quase(cart.total.resultado, (2005) + (100) + (20));
quase(cart.total.resultadoPct, cart.total.resultado / cart.total.comprado);
quase(cart.posicoes[0].peso + cart.posicoes[1].peso, 1);

// ---------------------------------------------------------------- série diária e rentabilidade por cotas
const d = C.diaria([{ s, lancs }]);
assert.deepStrictEqual(d.datas, s.datas);
// valor no fechamento de cada dia
assert.deepStrictEqual(d.valor.map((v) => Math.round(v * 100) / 100), [1000, 1200, 4000, 4000, 3300, 3300, 3600]);
quase(d.custo[6], 2257.5);
// retorno de cada dia: (V − V ontem − compras + vendas + proventos) ÷ (V ontem + compras)
const r = [
  (1000 - 0 - 1005) / 1005,          // compra a R$ 10 + custos, fecha a R$ 10
  (1200 - 1000) / 1000,
  (4000 - 1200 - 2005) / (1200 + 2005),
  (4000 - 4000 + 170) / 4000,        // desdobramento: valor igual; o JCP líquido entra no pregão seguinte à data-com
  (3300 - 4000 + 1095) / 4000,       // venda de 100 a R$ 11
  (3300 - 3300 + 150) / 3300,        // dividendo da data-com de 08/01
  (3600 - 3300) / 3300,
];
let cota = 1;
r.forEach((x, k) => { cota *= 1 + x; quase(d.cota[k], cota, 1e-9); });

// duas ações: o eixo é a união dos pregões; o dinheiro novo entra no começo do dia e não vira retorno
const d2 = C.diaria([{ s, lancs: [L("compra", "2024-01-02", 100, 10, 0)] }, { s: s2, lancs: [outros[0]] }]);
quase(d2.valor[1], 100 * 12 + 10 * 50);
quase(d2.cota[0], 1);
// 03/01: TEST3 ganhou R$ 200 sobre R$ 1.000; OUTR4 entrou com R$ 500 a R$ 50 e fechou a R$ 50 (0%): 200 ÷ 1.500
quase(d2.cota[1], 1 + 200 / 1500);
quase(d2.cota[2], (1 + 200 / 1500) * (1 + (100 * 20 + 500 - 1700) / 1700));

// ---------------------------------------------------------------- marcas do gráfico
let m = C.marcadores(lancs.concat([L("compra", "2024-01-06", 7, 10, 0, "sab")]), s.datas);
// a compra de sábado vai para segunda (08/01) e fica ao lado da venda do mesmo dia
assert.deepStrictEqual(m.map((x) => [x.data, x.tipo, x.quantidade]), [
  ["2024-01-02", "compra", 100], ["2024-01-04", "compra", 100], ["2024-01-08", "compra", 7], ["2024-01-08", "venda", 100]]);
// mesmo dia e tipo: uma marca só, com a soma
m = C.marcadores([L("compra", "2024-01-03", 10, 12, 0, "a"), L("compra", "2024-01-03", 5, 12, 0, "b")], s.datas);
assert.strictEqual(m.length, 1); assert.strictEqual(m[0].quantidade, 15); assert.strictEqual(m[0].itens.length, 2);
// fora do período do gráfico: de fora
m = C.marcadores([L("compra", "2023-12-29", 10, 12, 0, "a"), L("compra", "2024-01-11", 5, 12, 0, "b")], s.datas);
assert.strictEqual(m.length, 0);
assert.deepStrictEqual(C.marcadores(lancs, []), []);

// ---------------------------------------------------------------- conferência e CSV
const conhecidos = { TEST3: 1 };
const ok = { tipo: "compra", ticker: "TEST3", data: "2024-01-02", quantidade: 10, preco: 10, custos: 0 };
assert.strictEqual(C.problema(ok, conhecidos, "2024-12-31"), "");
assert.strictEqual(C.problema({ ...ok, tipo: "x" }, conhecidos), "tipo");
assert.strictEqual(C.problema({ ...ok, ticker: "NADA3" }, conhecidos), "ticker");
assert.strictEqual(C.problema({ ...ok, data: "2024-02-30" }, conhecidos), "data");   // o Date do JS aceitaria (vira 1º/3)
assert.strictEqual(C.problema({ ...ok, data: "02/01/2024" }, conhecidos), "data");
assert.strictEqual(C.problema({ ...ok, data: "2025-01-01" }, conhecidos, "2024-12-31"), "data_futura");
assert.strictEqual(C.problema({ ...ok, quantidade: 0 }, conhecidos), "quantidade");
assert.strictEqual(C.problema({ ...ok, quantidade: NaN }, conhecidos), "quantidade");
assert.strictEqual(C.problema({ ...ok, preco: -1 }, conhecidos), "preco");
assert.strictEqual(C.problema({ ...ok, custos: -1 }, conhecidos), "custos");

assert.strictEqual(C.lerNumero("1.234,56"), 1234.56);
assert.strictEqual(C.lerNumero("1234.56"), 1234.56);
assert.strictEqual(C.lerNumero("1,234.56"), 1234.56);
assert.strictEqual(C.lerNumero("R$ 10,5"), 10.5);
assert.strictEqual(C.lerNumero("37"), 37);
assert(isNaN(C.lerNumero("abc")));
assert(isNaN(C.lerNumero("")));

for (const en of [false, true]) {
  const texto = C.csv(lancs, en);
  assert.strictEqual(texto.split("\r\n")[0], en ? "date,type,ticker,quantity,price,costs" : "data;tipo;ticker;quantidade;preco;custos");
  const lido = C.lerCsv(texto);
  assert.strictEqual(lido.itens.length, 3);
  assert.deepStrictEqual(lido.itens.map((it) => [it.x.data, it.x.tipo, it.x.ticker, it.x.quantidade, it.x.preco, it.x.custos]),
    C.ordenar(lancs).map((x) => [x.data, x.tipo, x.ticker, x.quantidade, x.preco, x.custos]));
}
// planilha sem cabeçalho, com data brasileira e vírgula decimal
let lido = C.lerCsv("02/01/2024;C;test3;100;10,50;\n05/01/2024;venda;TEST3;50;11;2,5\n");
assert.deepStrictEqual(lido.itens.map((it) => it.x), [
  { data: "2024-01-02", tipo: "compra", ticker: "TEST3", quantidade: 100, preco: 10.5, custos: 0 },
  { data: "2024-01-05", tipo: "venda", ticker: "TEST3", quantidade: 50, preco: 11, custos: 2.5 }]);
// cabeçalho em outra ordem
lido = C.lerCsv("ticker,quantity,price,date,type\nTEST3,10,12.5,2024-01-03,buy\n");
assert.deepStrictEqual(lido.itens[0].x, { data: "2024-01-03", tipo: "compra", ticker: "TEST3", quantidade: 10, preco: 12.5, custos: 0 });
assert.strictEqual(lido.itens[0].linha, 2);

// ---------------------------------------------------------------- Tesouro Direto
// arquivo sintético no formato de scripts/tesouro.py (preços em centavos, em diferenças; taxa em centésimos de ponto)
const msDe = (d) => Date.parse(d + "T00:00:00Z");
const difs = (xs) => { let ult = 0; return xs.map((v) => { if (v == null) return null; const d = v - ult; ult = v; return d; }); };
function titulo(t, tipo, venc, dias, venda, compra, fl) {
  const vs = venda.map((v) => Math.round(v * 100));
  return { t, tipo, nome: "Tesouro " + t, curto: t, venc, d0: dias[0], ate: dias[dias.length - 1], a_venda: true,
    dd: dias.slice(1).map((d, i) => (msDe(d) - msDe(dias[i])) / 864e5), esc: 100, p0: vs[0], dp: vs.slice(1).map((v, i) => v - vs[i]),
    pc: difs(compra.map((v) => (v == null ? null : Math.round(v * 100)))), tc: difs(compra.map((v) => (v == null ? null : 1234)).map((v, i) => v == null ? null : v + i)), fl };
}
const T = (tk) => (tipo, data, quantidade, preco, custos, id) => ({ id: id || `${tk}-${tipo}-${data}`, ticker: tk, tipo, data, quantidade, preco, custos });
const CUST = 0.002 / 365.25;   // custódia da B3 por dia corrido desde 2022

// Prefixado com juros: cupom marcado para 1º/7/2024 (segunda) e pago no mesmo dia. Na véspera (28/6), o preço de compra
// já vem sem os juros (a compra liquida no dia seguinte) e o de venda ainda com eles (a venda liquida no mesmo dia).
const diasF = ["2024-06-26", "2024-06-27", "2024-06-28", "2024-07-01", "2024-07-02", "2024-07-03"];
const sF = C.decodificarTitulo(titulo("TF290101", "prefixado_juros", "2029-01-01", diasF, [1000, 1001, 1002, 954, 955, 956],
  [1003, 1004, 957, 958, null, 960], [["2024-07-01", 48.808848, "juros", 0, "2024-07-01", "2024-01-01"]]));
assert.strictEqual(sF.titulo, true);
assert.deepStrictEqual(sF.datas, diasF);
assert.deepStrictEqual(sF.precos, [1000, 1001, 1002, 954, 955, 956]);
assert.deepStrictEqual(sF.compra, [1003, 1004, 957, 958, null, 960]);
quase(sF.taxa[0], 0.1234); quase(sF.taxa[5], 0.1239); assert.strictEqual(sF.taxa[4], null);
assert.deepStrictEqual(sF.fl[0], { data: "2024-07-01", valor: 48.808848, tipo: "juros", fracao: 0, marcada: "2024-07-01", anterior: "2024-01-01" });
assert(C.ehTitulo("TF290101") && C.ehTitulo("TE301215") && !C.ehTitulo("PETR4") && !C.ehTitulo("TX290101") && !C.ehTitulo("TF2901"));

const F = T("TF290101");
const lancF = [F("venda", "2024-07-03", 4, 956, 0), F("compra", "2024-06-26", 10, 1003, 0), F("compra", "2024-06-28", 5, 957, 0)];
let pf = C.posicaoTitulo(sF, lancF);
// juros só para o lote de 26/6 (liquidado em 27/6); o de 28/6 liquida no dia do pagamento e foi comprado sem eles
const brutoF = 10 * 48.808848;
assert.strictEqual(pf.proventos.length, 1);
quase(pf.proventos[0].quantidade, 10);
quase(pf.proventos[0].bruto, brutoF);
// primeiro cupom de um lote comprado no meio do semestre: IR (22,5%, 5 dias) só sobre a parte de 27/6 a 1º/7 (4 de 182 dias)
quase(pf.proventos[0].ir, 0.225 * brutoF * 4 / 182);
// custódia provisionada desde a liquidação sobre o valor de cada dia, cobrada nos juros
const custF = 10 * 1001 * CUST + 10 * 1002 * 3 * CUST;
quase(pf.proventos[0].custodia, custF);
const jurosF = brutoF - 0.225 * brutoF * 4 / 182 - custF;
quase(pf.recebido.juros, jurosF);
quase(pf.proventosRecebidos, jurosF);
// venda de 4 em 3/7, do lote mais antigo: custódia de 1º/7 a 3/7, IOF (7 dias: 76%) e IR (22,5%) sobre o ganho, que inclui a
// parte dos juros que não pagou IR no cupom
const custA = (10 * 954 + 10 * 955) * CUST * 0.4;
const baseF = 4 * 956 - custA - 4 * 1003 + (brutoF - brutoF * 4 / 182) * 0.4;
const iofF = 0.76 * baseF, irF = 0.225 * (baseF - iofF);
assert.strictEqual(pf.vendas.length, 1);
assert.strictEqual(pf.vendas[0].tipo, "venda");
quase(pf.vendas[0].custodia, custA);
quase(pf.vendas[0].ir, iofF + irF);
quase(pf.vendas[0].receita, 4 * 956 - custA - iofF - irF);
quase(pf.vendas[0].resultado, 4 * 956 - custA - iofF - irF - 4 * 1003);
quase(pf.qtd, 11);
quase(pf.custo, 6 * 1003 + 5 * 957);
quase(pf.comprado, 10 * 1003 + 5 * 957);
quase(pf.valor, 11 * 956);
quase(pf.irVendas, iofF + irF);
quase(pf.custodia, custF + custA);
// resultado = o que vale + o que voltou − o que foi pago
quase(pf.resultado, pf.valor + pf.vendido + pf.recebido.juros - pf.comprado);
// se vendesse no último preço: o lote antigo ainda tem a parte dos juros sem IR; o novo, prejuízo (sem IR)
quase(pf.hoje.bruto, pf.valor);
quase(pf.hoje.custodia, (10 * 954 + 10 * 955) * CUST * 0.6 + (5 * 954 + 5 * 955) * CUST);
quase(pf.hoje.liquido, pf.hoje.bruto - pf.hoje.custodia - pf.hoje.ir);
assert(pf.hoje.ir > 0);
assert.strictEqual(C.quantidadeEm(sF, lancF, "2024-06-01"), 0);
assert.strictEqual(C.quantidadeEm(sF, lancF, "2024-06-27"), 10);
assert.strictEqual(C.quantidadeEm(sF, lancF, "2024-07-03"), 11);
// em dólares: cada valor pela taxa do dia; o imposto, em reais
const pfUsd = C.posicaoTitulo(sF, lancF, { fx: () => 5 });
quase(pfUsd.comprado, (10 * 1003 + 5 * 957) / 5);
quase(pfUsd.recebido.juros, jurosF / 5);
quase(pfUsd.valor, 11 * 956 / 5);
// venda no dia do pagamento recebe os juros; na véspera, os juros vão no preço de venda; compra no dia, sem eles
pf = C.posicaoTitulo(sF, [F("compra", "2024-06-26", 10, 1003, 0), F("venda", "2024-07-01", 10, 954, 0)]);
assert.strictEqual(pf.proventos.length, 1); assert.strictEqual(pf.aberta, false);
pf = C.posicaoTitulo(sF, [F("compra", "2024-06-26", 10, 1003, 0), F("venda", "2024-06-28", 10, 1002, 0)]);
assert.strictEqual(pf.proventos.length, 0); assert.strictEqual(pf.aberta, false);
pf = C.posicaoTitulo(sF, [F("compra", "2024-07-01", 10, 958, 0)]);
assert.strictEqual(pf.proventos.length, 0);
// venda maior que a posição: vende o que havia, com aviso
pf = C.posicaoTitulo(sF, [F("compra", "2024-06-26", 2, 1003, 0), F("venda", "2024-06-27", 3, 1001, 0, "v1")]);
assert.deepStrictEqual(pf.avisos.map((a) => [a.tipo, a.id]), [["venda_maior", "v1"]]);
quase(pf.vendas[0].quantidade, 2);
// série diária: no dia dos juros o preço cai, e os juros líquidos entram como retorno
const dF = C.diaria([{ s: sF, lancs: lancF }]);
assert.deepStrictEqual(dF.datas, diasF);
quase(dF.valor[2], 15 * 1002);
quase(dF.valor[5], 11 * 956);
quase(dF.custo[5], 6 * 1003 + 5 * 957);
quase(dF.cota[1], 1001 / 1000 * dF.cota[0]);
quase(dF.cota[3] / dF.cota[2] - 1, (15 * 954 - 15 * 1002 + jurosF) / (15 * 1002));

// Tesouro Selic: custódia só sobre o que passa de R$ 10 mil, somados os títulos Selic da carteira
const diasS = ["2024-03-01", "2024-04-01", "2024-05-02"];
const sS1 = C.decodificarTitulo(titulo("TS290301", "selic", "2029-03-01", diasS, [14000, 14000, 14000], [14001, 14001, 14001], []));
const sS2 = C.decodificarTitulo(titulo("TS270301", "selic", "2027-03-01", diasS, [7000, 7000, 7000], [7001, 7001, 7001], []));
const S1 = T("TS290301"), S2 = T("TS270301");
// R$ 14 mil num título: custódia sobre R$ 4 mil, da liquidação (1º/4) à venda (2/5)
let ps = C.posicaoTitulo(sS1, [S1("compra", "2024-03-01", 1, 14000, 0), S1("venda", "2024-05-02", 1, 14000, 0)]);
quase(ps.vendas[0].custodia, 4000 * 0.002 * 31 / 365.25);
quase(ps.vendas[0].ir, 0);   // sem ganho, sem IR
// R$ 7 mil sozinho: isento
ps = C.posicaoTitulo(sS2, [S2("compra", "2024-03-01", 1, 7000, 0), S2("venda", "2024-05-02", 1, 7000, 0)]);
quase(ps.vendas[0].custodia, 0);
// R$ 7 mil em cada um (R$ 14 mil somados): R$ 4 mil pagam custódia, divididos pelo valor de cada título
const lancS = [S1("compra", "2024-03-01", 0.5, 14000, 0), S2("compra", "2024-03-01", 1, 7000, 0), S1("venda", "2024-05-02", 0.5, 14000, 0), S2("venda", "2024-05-02", 1, 7000, 0)];
const opS = { fx: (d) => 1 };
const cs = C.calcular(lancS, { TS290301: sS1, TS270301: sS2 }, opS);
assert(!("selic" in opS));   // o op de quem chamou não muda
quase(cs.total.custodia, 4000 * 0.002 * 31 / 365.25);
cs.encerradas.forEach((p) => quase(p.custodia, 2000 * 0.002 * 31 / 365.25));
assert.strictEqual(cs.total.titulos, true); assert.strictEqual(cs.total.acoes, false);
const selic = C.totalSelic({ TS290301: sS1, TS270301: sS2 }, { TS290301: lancS.slice(0, 1), TS270301: lancS.slice(1, 2) });
quase(selic("2024-04-01"), 14000);
assert.strictEqual(C.totalSelic({ TF290101: sF }, { TF290101: lancF }), null);

// Educa+: a parcela mensal devolve 1/60 do principal que restava, com IR sobre o ganho dessa parte; sem custódia
const diasE = ["2025-12-10", "2026-01-14", "2026-01-15", "2026-01-16"];
const sE = C.decodificarTitulo(titulo("TE301215", "educa", "2030-12-15", diasE, [3000, 3010, 2960, 2961], [3005, 3015, 2965, 2966],
  [["2026-01-15", 76.419292, "amortizacao", 1 / 60, "2026-01-15", null]]));
const E = T("TE301215");
const pe = C.posicaoTitulo(sE, [E("compra", "2025-12-10", 2, 3000, 0)]);
const ganhoE = 2 * 76.419292 - 6000 / 60;
assert.strictEqual(pe.vendas.length, 1);
assert.strictEqual(pe.vendas[0].tipo, "amortizacao");
quase(pe.vendas[0].ir, 0.225 * ganhoE);   // 36 dias: 22,5%, sem IOF
quase(pe.vendas[0].receita, 2 * 76.419292 - 0.225 * ganhoE);
quase(pe.vendas[0].custo, 100);
quase(pe.custodia, 0);
quase(pe.qtd, 2);
quase(pe.custo, 5900);
quase(pe.valor, 2 * 2961);
quase(pe.resultado, pe.valor + pe.vendido - pe.comprado);

// Prefixado no vencimento: R$ 1.000 por título no dia útil seguinte (2/1/2025), menos a custódia e o IR (213 dias: 20%)
const diasP = ["2024-06-03", "2024-12-31"];
const sP = C.decodificarTitulo(titulo("TP250101", "prefixado", "2025-01-01", diasP, [900, 950], [901, null],
  [["2025-01-02", 1000, "vencimento", 1, "2025-01-01", null]]));
const P = T("TP250101");
const lancP = [P("compra", "2024-06-03", 3, 900, 0)];
const pp = C.posicaoTitulo(sP, lancP);
const custP = 3 * 950 * 2 * CUST, irP = 0.2 * (3000 - custP - 2700);
assert.strictEqual(pp.aberta, false);
assert.strictEqual(pp.vendas[0].tipo, "vencimento");
quase(pp.vendas[0].custodia, custP);
quase(pp.vendas[0].ir, irP);
assert.deepStrictEqual([pp.venceu.data, pp.venceu.marcada], ["2025-01-02", "2025-01-01"]);
quase(pp.venceu.receita, 3000 - custP - irP);
quase(pp.resultado, pp.vendido - pp.comprado);
assert.strictEqual(C.quantidadeEm(sP, lancP, "2025-01-03"), 0);
const dP = C.diaria([{ s: sP, lancs: lancP }]);
assert.deepStrictEqual(dP.datas, ["2024-06-03", "2024-12-31", "2025-01-02"]);
quase(dP.valor[2], 0);
quase(dP.cota[2], (3000 - custP - irP) / 2700);
// lançamento no vencimento ou depois: fica de fora, com aviso; problema() não deixa gravar
const pv = C.posicaoTitulo(sP, lancP.concat([P("venda", "2025-01-01", 3, 1000, 0, "tarde")]));
assert.deepStrictEqual(pv.avisos.map((a) => [a.tipo, a.id]), [["depois_do_vencimento", "tarde"]]);
const conhT = { TP250101: { titulo: true, venc: "2025-01-01" } };
assert.strictEqual(C.problema({ ...ok, ticker: "TP250101", data: "2024-12-31" }, conhT, "2026-12-31"), "");
assert.strictEqual(C.problema({ ...ok, ticker: "TP250101", data: "2025-01-01" }, conhT, "2026-12-31"), "vencido");
// ações e títulos juntos
const cm = C.calcular(lancs.concat(lancP), { TEST3: s, TP250101: sP });
assert.strictEqual(cm.total.titulos, true); assert.strictEqual(cm.total.acoes, true);
quase(cm.total.custodia, custP);
quase(cm.total.irTitulos, irP);
quase(cm.total.resultado, C.posicao(s, lancs).resultado + pp.resultado);
assert.strictEqual(C.calcular(lancs, { TEST3: s }).total.titulos, false);

// ---------------------------------------------------------------- sem login: no navegador
(async () => {
  const local = C.local;
  assert.deepStrictEqual(await local.listar(), []);
  const novos = await local.criar([ok, { ...ok, tipo: "venda", quantidade: 5 }]);
  assert.strictEqual(novos.length, 2);
  assert(novos[0].id && novos[0].criado_em < novos[1].criado_em);
  let lista = await local.listar();
  assert.strictEqual(lista.length, 2);
  await local.alterar(novos[1].id, { ...ok, tipo: "venda", quantidade: 7 });
  lista = await local.listar();
  assert.strictEqual(lista.filter((x) => x.id === novos[1].id)[0].quantidade, 7);
  await local.apagar(novos[0].id);
  assert.strictEqual((await local.listar()).length, 1);
  await local.apagarTudo();
  assert.deepStrictEqual(await local.listar(), []);
  assert(!("realterms-carteira" in armazenado));
  // limite de lançamentos
  await assert.rejects(local.criar(new Array(5001).fill(ok)), /limite/);
  // lixo no armazenamento não quebra
  armazenado["realterms-carteira"] = "{nada";
  assert.deepStrictEqual(await local.listar(), []);
  delete armazenado["realterms-carteira"];

  // ---------------------------------------------------------------- com login: Supabase (cliente falso)
  const chamadas = [];
  const linhas = Array.from({ length: 2345 }, (_, k) => ({ id: "r" + k, ticker: "TEST3", tipo: "compra", data: "2024-01-02", quantidade: "10", preco: "10.5", custos: null, criado_em: "t" + k }));
  const sb = {
    from(tabela) {
      const q = { tabela, ops: [] };
      const b = {
        select(c) { q.ops.push(["select", c]); return b; },
        order(c) { q.ops.push(["order", c]); return b; },
        range(a, z) { q.ops.push(["range", a, z]); q.range = [a, z]; return b; },
        insert(v) { q.ops.push(["insert", v]); q.ins = v; return b; },
        update(v) { q.ops.push(["update", v]); return b; },
        delete() { q.ops.push(["delete"]); return b; },
        eq(c, v) { q.ops.push(["eq", c, v]); return b; },
        then(ok, falha) {
          chamadas.push(q);
          let data = null;
          if (q.range) data = linhas.slice(q.range[0], q.range[1] + 1);
          else if (q.ins) data = q.ins.map((x, k) => ({ ...x, id: "n" + k, criado_em: "c" + k }));
          return Promise.resolve({ data, error: null }).then(ok, falha);
        },
      };
      return b;
    },
  };
  const api = C.remoto(sb, "uid-1");
  const todas = await api.listar();
  assert.strictEqual(todas.length, 2345);                 // três páginas de até 1.000
  assert.deepStrictEqual(chamadas.map((q) => q.range), [[0, 999], [1000, 1999], [2000, 2999]]);
  assert.strictEqual(chamadas[0].tabela, "transacao");
  assert.strictEqual(todas[0].quantidade, 10); assert.strictEqual(todas[0].preco, 10.5); assert.strictEqual(todas[0].custos, 0);
  chamadas.length = 0;
  const criados = await api.criar(new Array(1200).fill(ok));
  assert.strictEqual(criados.length, 1200);
  assert.deepStrictEqual(chamadas.map((q) => q.ins.length), [500, 500, 200]);   // em lotes
  assert(!("id" in chamadas[0].ins[0]) && !("user_id" in chamadas[0].ins[0]));  // o banco preenche id e dono
  chamadas.length = 0;
  await api.apagarTudo();
  assert.deepStrictEqual(chamadas[0].ops, [["delete"], ["eq", "user_id", "uid-1"]]);   // DELETE sempre com filtro
  chamadas.length = 0;
  await api.alterar("r1", { ...ok, ticker: " test3 " });
  assert.deepStrictEqual(chamadas[0].ops[0][1].ticker, "TEST3");
  assert.deepStrictEqual(chamadas[0].ops[1], ["eq", "id", "r1"]);

  // ---------------------------------------------------------------- ao ano, câmbio e CDI
  quase(C.anual(0.21, "2020-01-01", "2022-01-01"), 0.1, 1e-3);
  assert.strictEqual(C.anual(0.05, "2024-01-01", "2024-06-01"), null);
  const I = { ptax: { d0: "2024-01-02", dd: [1, 2], v: [5, 5.1, 5.2] }, cdi: { d0: "2024-01-02", dd: [1, 2], i: [1, 1.001, 1.002] } };
  const f = C.cambio(I);
  assert.strictEqual(f("2024-01-02"), 5); assert.strictEqual(f("2024-01-04"), null); assert.strictEqual(f("2024-01-09"), null);
  assert.strictEqual(f("2023-12-01"), null);   // não extrapola a primeira PTAX
  assert.strictEqual(C.cdiEm(I, "2024-01-05"), 1.002);
  assert.strictEqual(C.cambio({}), null);

  // configuração da conta: vazia por padrão (sem login até ligar o Supabase)
  assert.strictEqual(typeof C.conta.url, "string");
  assert(/^vendor\/supabase\/supabase\.js\?v=\d+\.\d+\.\d+$/.test(C.supabaseJs));
  console.log("ok");
})().catch((e) => { console.error(e); process.exit(1); });
