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
require(require("path").join(__dirname, "..", "carteira.js"));
const C = window.RealTermsCarteira, assert = require("assert");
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
  assert.strictEqual(f("2024-01-02"), 5); assert.strictEqual(f("2024-01-04"), 5.1); assert.strictEqual(f("2024-01-09"), 5.2);
  assert.strictEqual(f("2023-12-01"), 5);   // antes da série: a primeira
  assert.strictEqual(C.cdiEm(I, "2024-01-05"), 1.002);
  assert.strictEqual(C.cambio({}), null);

  // configuração da conta: vazia por padrão (sem login até ligar o Supabase)
  assert.strictEqual(typeof C.conta.url, "string");
  assert(/^vendor\/supabase\/supabase\.js\?v=\d+\.\d+\.\d+$/.test(C.supabaseJs));
  console.log("ok");
})().catch((e) => { console.error(e); process.exit(1); });
