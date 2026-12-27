// Contas do simulador (simular.js) com histórico sintético, sem navegador: node tests/simular_contas.js
global.window = { DADOS: {} }; global.document = undefined;
require(require("path").join(__dirname, "..", "impostos.js"));   // as alíquotas por data (o index.html carrega antes)
require(require("path").join(__dirname, "..", "simular.js"));
require("../referencias.js");
const S = window.RealTermsSimular, assert = require("assert");
const quase = (a, b, tol = 1e-6) => assert(Math.abs(a - b) < tol, `${a} != ${b}`);

// 5 pregões; desdobramento 1:2 no 3º (o preço cai à metade); JCP de R$ 1 com data-com no 2º, pago no 4º
const h = { t: "TEST3", d0: "2024-01-02", dd: [1, 1, 1, 1], esc: 100, p0: 10000, dp: [0, -5000, 0, 1000],
  ev: [["2024-01-04", 2, "desdobramento", "b3"]], pv: [["2024-01-03", 1.0, "jcp", "2024-01-05"]] };
const s = S.decodificar(h);
assert.deepStrictEqual(s.datas, ["2024-01-02", "2024-01-03", "2024-01-04", "2024-01-05", "2024-01-06"]);
assert.deepStrictEqual(s.precos, [100, 100, 50, 50, 60]);

// compra de R$ 1.000 em 02/01: 10 ações; vira 20 em 04/01; JCP de 10 × R$ 1 (− 15% IR) = R$ 8,50
let r = S.simularTicker(s, "2024-01-02", 1000, { irJcp: true });
quase(r.acoes, 20);
quase(r.recebido.jcp, 8.5);
quase(r.recebido.ir, 1.5);
quase(r.valor, 20 * 60 + 8.5);                // sem reinvestir: ações + caixa
quase(r.acoesR, 20 + 8.5 / 50);               // reinveste no fechamento do pagamento (R$ 50)
quase(r.valorR, (20 + 8.5 / 50) * 60);
quase(r.valorizacao, 20 * 60 - 1000);
assert.deepStrictEqual(r.eventos.map(e => e[0]), ["2024-01-04"]);

// sem IR: JCP bruto
r = S.simularTicker(s, "2024-01-02", 1000, { irJcp: false });
quase(r.recebido.jcp, 10);

// compra depois da data-com: não recebe o JCP; depois do desdobramento: não multiplica
r = S.simularTicker(s, "2024-01-04", 1000, { irJcp: true });
quase(r.proventos, 0); quase(r.acoes, 20); assert.strictEqual(r.eventos.length, 0);

// compra num dia sem pregão: vale o seguinte
r = S.simularTicker(s, "2024-01-01", 1000, {});
assert.strictEqual(r.dCompra, "2024-01-02");

// provento ainda não pago conta como a receber (e não é reinvestido)
const h2 = { ...h, t: "TEST4", pv: [["2024-01-03", 1.0, "dividendo", null]] };
r = S.simularTicker(S.decodificar(h2), "2024-01-02", 1000, { irJcp: true });
quase(r.aReceber, 20 * 0 + 10);               // 10 ações na data-com × R$ 1
quase(r.valorR, 20 * 60 + 10);

// carteira: duas ações em partes iguais
const c = S.simularCarteira([s, S.decodificar(h2)], "2024-01-02", 2000, { irJcp: true });
quase(c.investido, 2000);
quase(c.valor, (20 * 60 + 8.5) + (20 * 60 + 10));
assert(c.linha.length >= 1);

// IR do JCP pela data-com: 15% até 2025, 17,5% desde 2026 (LC 224/2025). Preço fixo em R$ 100; compra de
// R$ 1.000 (10 ações); JCP de R$ 1 com data-com em 29/12/2025 (pago em 05/01/2026) e outro em 02/01/2026 (sem pagamento)
const hv = { t: "VIRA3", d0: "2025-12-26", dd: [3, 1, 3, 3, 1], esc: 100, p0: 10000, dp: [0, 0, 0, 0, 0], ev: [],
  pv: [["2025-12-29", 1.0, "jcp", "2026-01-05"], ["2026-01-02", 1.0, "jcp", null]] };
r = S.simularTicker(S.decodificar(hv), "2025-12-26", 1000, { irJcp: true });
quase(r.recebido.jcp, 10 * 0.85 + 10 * 0.825);   // 8,50 + 8,25
quase(r.recebido.ir, 1.5 + 1.75);
quase(r.aReceber, 8.25);                           // o de 2026 ainda não foi pago
quase(r.acoesR, 10 + 8.5 / 100);                   // só o de 2025 foi pago e reinvestido
quase(S.simularTicker(S.decodificar(hv), "2025-12-26", 1000, { irJcp: false }).recebido.jcp, 20);

// ao ano
quase(S.anual(0.21, "2020-01-01", "2022-01-01"), 0.1, 1e-3);

// IPCA: começo e fim de mês
const ipca = { m0: "2024-01", i: [1.01, 1.0201, 1.030301] };
quase(S.ipcaInicio(ipca, "2024-01-15"), 1);
quase(S.ipcaInicio(ipca, "2024-02-10"), 1.01);
quase(S.ipcaFim(ipca, "2024-03-31"), 1.030301);
quase(S.ipcaFim(ipca, "2025-06-30"), 1.030301);   // além do último publicado

// semana ISO
assert.strictEqual(S.semana("2024-01-01"), "2024-W01");
assert.strictEqual(S.semana("2021-01-03"), "2020-W53");

// projeção: uma ação, r = 10%, σ = 20%: mediana em 5 anos = 1,1^5; P(perder) = Φ(−5·ln1,1/(0,2·√5))
const p = [{ r: 0.10, sigma: 0.2, retornos: {} }];
const pr = S.projetar(p, [1], 1000, { cdi: 0.10, ipca: 0.04 });
quase(pr.cenarios[1].valor, 1000 * Math.pow(1.1, 5), 1e-6);
quase(pr.pPerder, S.phi(-5 * Math.log(1.1) / (0.2 * Math.sqrt(5))), 1e-9);
quase(pr.pCdi, 0.5, 1e-9);                     // referência igual ao CDI: meio a meio
assert(pr.cenarios[0].valor < pr.cenarios[1].valor && pr.cenarios[1].valor < pr.cenarios[2].valor);
quase(S.phi(1.2816), 0.9, 1e-3);

// duas ações descorrelacionadas (sem histórico comum: correlação de referência 0,45)
const pr2 = S.projetar([{ r: 0.1, sigma: 0.3, retornos: {} }, { r: 0.1, sigma: 0.3, retornos: {} }], [0.5, 0.5], 1000, {});
quase(pr2.sigma, 0.3 * Math.sqrt((1 + 0.45) / 2), 1e-9);
// ---------------------------------------------------------------- IR na venda das ações (impostos.js, irAcoes)
// R$ 1.000 em TEST3: 20 ações a R$ 60 = R$ 1.200 em ações; venda de até R$ 20 mil no mês: isento
let va = S.vendaAcoes(S.simularCarteira([s], "2024-01-02", 1000, { irJcp: true }), false);
quase(va.venda, 1200); quase(va.ganho, 200); assert.strictEqual(va.isento, true); quase(va.ir, 0); quase(va.liquido, 1200 + 8.5);
// R$ 100 mil: 2.000 ações a R$ 60 = R$ 120 mil; 15% de R$ 20 mil
va = S.vendaAcoes(S.simularCarteira([s], "2024-01-02", 100000, { irJcp: true }), false);
quase(va.ir, 3000); assert.strictEqual(va.isento, false); quase(va.liquido, 120000 + 850 - 3000);
// reinvestindo: o JCP de R$ 850 compra 17 ações a R$ 50 e entra no custo: ganho = 2.017 × 60 − 100.000 − 850
va = S.vendaAcoes(S.simularCarteira([s], "2024-01-02", 100000, { irJcp: true }), true);
quase(va.ganho, 2017 * 60 - 100000 - 850); quase(va.ir, 0.15 * (2017 * 60 - 100850)); quase(va.liquido, 2017 * 60 - va.ir);
// prejuízo: sem IR
va = S.vendaAcoes({ hoje: "2024-05-10", valor: 30000, valorR: 30000, itens: [{ emAcoes: 30000, emAcoesR: 30000, investido: 40000, reinvestido: 0 }] }, false);
quase(va.ir, 0); assert.strictEqual(va.isento, false);

// ---------------------------------------------------------------- Tesouro comprado no mesmo dia
// o arquivo de scripts/tesouro.py (para_simular) com os dias sintéticos de tests/test_tesouro.py (ParaOSimular)
const TS1 = {
  data: "2026-12-11", d0: "2010-01-04", dd: [1, 2, 5333, 849], selic: [0, 50000, 100000, null, null],
  prefixado: { vencs: [{ venc: "2014-01-01", resgate: 1000 }, { venc: "2012-01-01", resgate: 1000 }, { venc: "2029-01-01", pu: 766.55, taxa: 0.1395 }],
    trocas: [[0, 0], [2, 1], [3, null], [4, 2]], pu: [70000, 35, 15065, null, -8240], taxa: [1210, -2, -68, null, 243] },
  ipca: { vencs: [{ venc: "2024-08-15", resgate: 4321 }, { venc: "2035-05-15", pu: 2380, taxa: 0.0758 }],
    trocas: [[0, 0], [1, null], [2, 0], [3, null], [4, 1]], pu: [90000, null, 500, null, 149500], taxa: [605, null, -5, null, 146] },
};
let ts = S.tesouroSim(TS1);
assert.deepStrictEqual(ts.datas, ["2010-01-04", "2010-01-05", "2010-01-07", "2024-08-14", "2026-12-11"]);
quase(ts.selic[1], 1.0005); quase(ts.selic[2], 1.0005 * 1.001); quase(ts.selic[4], 1.0005 * 1.001);   // sem dado: parado
assert.deepStrictEqual(ts.prefixado.venc, ["2014-01-01", "2014-01-01", "2012-01-01", null, "2029-01-01"]);
assert.deepStrictEqual(ts.prefixado.pu, [700, 700.35, 851, null, 768.6]);
ts.prefixado.taxa.forEach((t, i) => (t == null ? assert.strictEqual(t, [0.121, 0.1208, 0.114, null, 0.1383][i]) : quase(t, [0.121, 0.1208, 0.114, null, 0.1383][i])));
assert.deepStrictEqual(ts.ipca.venc, ["2024-08-15", null, "2024-08-15", null, "2035-05-15"]);
assert.deepStrictEqual(ts.ipca.pu, [900, null, 905, null, 2400]);
assert.strictEqual(S.tesouroSim(TS1), ts);                       // decodifica uma vez só
// IPCA+ sem título à venda em 05/01 (venda suspensa): compra no dia seguinte que tem, até uma semana
let t1 = S.noTesouro(ts, "2010-01-05", 10000);
assert.strictEqual(t1.compra, "2010-01-05"); assert.strictEqual(t1.ipca.compra, "2010-01-07"); assert.strictEqual(t1.ipca.venceu, true);
assert.strictEqual(S.noTesouro(ts, "2026-12-11", 10000), null);  // comprado no último dia: nada a comparar
assert.strictEqual(S.noTesouro(ts, "2023-01-02", 10000), null);  // primeiro dia com preços a mais de uma semana

// contas conferidas à mão: 02/01/2023, 03/07/2023 (182 dias) e 02/01/2024 (183 dias); Selic de 6% e de 5% nos dois
// trechos; custódia de 0,20% ao ano (Selic isento até R$ 10 mil); R$ 50 mil
const TS2 = {
  data: "2024-01-02", d0: "2023-01-02", dd: [182, 183], selic: [0, 6000000, 5000000],
  prefixado: { vencs: [{ venc: "2027-01-01", pu: 880, taxa: 0.11 }], trocas: [[0, 0]], pu: [80000, 1000, 1000], taxa: [1200, 0, 0] },
  ipca: { vencs: [{ venc: "2023-07-03", resgate: 1100 }], trocas: [[0, 0], [1, null]], pu: [100000, null, null], taxa: [500, null, null] },
};
ts = S.tesouroSim(TS2);
const t2 = S.noTesouro(ts, "2023-01-02", 50000);
assert.strictEqual(t2.venda, "2024-01-02");
// Tesouro Selic: bruto 50.000 × 1,06 × 1,05; custódia sobre o que passa de R$ 10 mil em cada trecho; IR de 17,5% (365 dias)
const c1 = 0.002 * 40000 * 182 / 365.25, v1 = 53000 - c1, c2 = 0.002 * (v1 - 10000) * 183 / 365.25;
quase(t2.selic.bruto, 55650); quase(t2.selic.custodia, c1 + c2); quase(t2.selic.aliquota, 0.175);
quase(t2.selic.ir, 0.175 * (55650 - c1 - c2 - 50000)); quase(t2.selic.liquido, 55650 - c1 - c2 - t2.selic.ir);
quase(t2.selic.media, 0.113, 1e-3);
// Prefixado 2027: 62,5 títulos a R$ 800, vendidos a R$ 880; custódia de 0,20% sobre o valor que cresce a juro constante
const em = (i) => 50000 * Math.pow(1.1, [0, 182, 365][i] / 365);
const cp = 0.002 * em(0) * 182 / 365.25 + 0.002 * (em(1) - 0.002 * em(0) * 182 / 365.25) * 183 / 365.25;
quase(t2.prefixado.bruto, 55000); quase(t2.prefixado.custodia, cp); assert.strictEqual(t2.prefixado.venceu, false);
quase(t2.prefixado.taxa, 0.12); quase(t2.prefixado.taxaHoje, 0.11);
quase(t2.prefixado.liquido, 55000 - cp - 0.175 * (55000 - cp - 50000));
// IPCA+ que venceu em 03/07/2023: 50 títulos a R$ 1.000, resgate de R$ 1.100; IR de 20% (182 dias); o líquido vai para
// o Tesouro Selic (5%, mais 183 dias, IR de 20%)
const ci = 0.002 * 50000 * 182 / 365.25, l1 = 55000 - ci - 0.2 * (55000 - ci - 50000);
const cs = 0.002 * (l1 - 10000) * 183 / 365.25, l2 = l1 * 1.05 - cs - 0.2 * (l1 * 1.05 - cs - l1);
assert.strictEqual(t2.ipca.venceu, true); assert.strictEqual(t2.ipca.venc, "2023-07-03");
quase(t2.ipca.bruto, 55000 * 1.05); quase(t2.ipca.custodia, ci + cs); quase(t2.ipca.liquido, l2);
quase(t2.ipca.ir, 0.2 * (55000 - ci - 50000) + 0.2 * (l1 * 1.05 - cs - l1));
// resgate antes de 30 dias: IOF sobre o ganho, IR de 22,5% sobre o que sobra
const TS3 = { data: "2023-01-12", d0: "2023-01-02", dd: [10], selic: [0, 400000],
  prefixado: { vencs: [], trocas: [[0, null]], pu: [null, null], taxa: [null, null] }, ipca: { vencs: [], trocas: [[0, null]], pu: [null, null], taxa: [null, null] } };
const t3 = S.noTesouro(S.tesouroSim(TS3), "2023-01-02", 5000);
quase(t3.selic.iof, 0.66 * 20); quase(t3.selic.ir, 0.225 * (20 - 0.66 * 20)); assert.strictEqual(t3.prefixado, null);

console.log("contas do simulador: ok");

// CDI nominal de 10% e alta cambial idêntica não geram retorno em dólares.
const ref = window.RealTermsReferencias;
const ini = "2024-01-02", fim = "2024-01-03";
const indices = { cdi: { d0: ini, dd: [1], i: [100,110] }, ptax: { d0: ini, dd: [1], v: [5,5.5] } };
quase(ref.cdi(indices,ini,fim,false),0.10);
quase(ref.cdi(indices,ini,fim,true),0);
quase(ref.cdi({...indices,ptax:{...indices.ptax,v:[5,5]}},ini,fim,true),0.10);
assert.strictEqual(ref.cdi({cdi:indices.cdi},ini,fim,true),null);
assert.strictEqual(ref.cdi(indices,ini,"2024-01-04",true),null);
