// Sinais do diário com dados sintéticos. Execução direta: node tests/diario_contas.js
"use strict";
const assert = require("node:assert/strict");
global.window = {};
require("../metricas.js");
require("../diario.js");
const { avaliar } = window.RealTermsDiario;

// As medianas são 10 e 2. A ordem e os extremos distinguem a mediana da média.
const historico = [[10, 2], [9, 30], [50, 1.8], [8, 2.4], [12, 1.6]].map(([pl, pvp]) => ({ pl, pvp }));
const base = { pl: 8, pvp: 1.6, roe: .10, historico, bloqueio: null };
function conferir(esperado, alteracoes = {}, limite) {
  const entrada = { ...base, ...alteracoes };
  const r = avaliar(entrada, limite);
  assert.equal(r.sinal, esperado, 'Sinal esperado: ' + esperado + ', obtido: ' + r.sinal +
    ', P/L ' + entrada.pl + ', P/VP ' + entrada.pvp + ', ROE ' + entrada.roe +
    ', limite ' + (limite ?? 20) + '%, ' + entrada.historico.length + ' exercícios');
  return r;
}
function conferirMultiplo(m, n, mediana, desvio) {
  assert.equal(m.n, n);
  assert.equal(m.mediana, mediana);
  assert.ok(Number.isFinite(m.desvio) && Math.abs(m.desvio - desvio) < 1e-12,
    'Desvio esperado: ' + desvio + ', obtido: ' + m.desvio);
}

// Os limites são inclusivos. 8/10 - 1, por exemplo, fica ligeiramente acima de -0,20.
const compra = conferir("compra");
conferirMultiplo(compra.pl, 5, 10, -.2);
conferirMultiplo(compra.pvp, 5, 2, -.2);
const venda = conferir("venda", { pl: 12, pvp: 2.4, roe: 0 });
conferirMultiplo(venda.pl, 5, 10, .2);
conferirMultiplo(venda.pvp, 5, 2, .2);
conferir("compra", { pl: 5, pvp: 1, roe: .18 });
conferir("venda", { pl: 15, pvp: 3, roe: -.02 });
conferir("neutro", { roe: .09999 });
conferir("neutro", { pl: 8.001 });
conferir("neutro", { pvp: 1.601 });
conferir("neutro", { pl: 11.999, pvp: 3 });
conferir("neutro", { pl: 13, pvp: 2.399 });
conferir("neutro", { pl: 8, pvp: 2.4 });
conferir("neutro", { pl: 10, pvp: 2 });
conferir("neutro", {}, 25);
conferir("compra", { pl: 7.5, pvp: 1.5 }, 25);
conferir("venda", { pl: 12.5, pvp: 2.5 }, 25);

// O bloqueio e a ausência de ROE valem também quando os múltiplos sugerem venda.
for (const situacao of [{}, { pl: 13, pvp: 3 }]) {
  conferir("sem", { ...situacao, bloqueio: "Dado em revisão" });
  for (const roe of [null, undefined, NaN, Infinity]) conferir("sem", { ...situacao, roe });
}
for (const valor of [null, undefined, 0, -1, NaN, Infinity, "1"]) {
  conferir("sem", { pl: valor });
  conferir("sem", { pvp: valor });
}
conferir("sem", { historico: [] });
conferir("sem", { historico: historico.slice(0, 4) });

// Só os dez últimos registros contam. Cada múltiplo tem a sua própria amostra.
const antigos = Array.from({ length: 8 }, () => ({ pl: 70, pvp: 9 }));
const recentes = historico.concat([
  { pl: null, pvp: 2.2 }, { pl: 0, pvp: -1 }, { pl: NaN, pvp: null },
  { pl: Infinity, pvp: 0 }, { pl: -3, pvp: NaN }
]);
const longo = conferir("compra", { historico: antigos.concat(recentes) });
conferirMultiplo(longo.pl, 5, 10, -.2);
conferirMultiplo(longo.pvp, 6, 2.1, 1.6 / 2.1 - 1);
// Quatro valores recentes e oito antigos não completam a janela mínima.
for (const campo of ["pl", "pvp"]) {
  const excluir = campo === "pl" ? 1 : 2;
  const curto = recentes.map((r, i) => i < excluir ? { ...r, [campo]: null } : r);
  conferir("sem", { historico: antigos.concat(curto) });
}

// Exercita a seleção do papel, a validade das fontes e os motivos de exclusão.
const { baseEmpresa, panorama, ordenar } = window.RealTermsDiario;
const empresa = {ticker:"TEST4",nome:"Teste",anos:[2021,2022,2023,2024,2025],
  series:{valor_mercado:[100,100,100,100,100]},
  cotacao:{TEST4:{data:"2026-12-16",preco:10},TEST3:{data:"2026-12-16",preco:30}}};
const dia = {data:"2026-12-16",anterior:"2026-12-15",ptax:5, auditado:true,
  conferidas:["TEST4"],variacoes:{TEST4:{brl:0,usd:-0.01}}};
let ficha = {ano:2025}, ate = "2026-09-30";
window.RealTermsProduto = {indice:() => ficha};
const X = {estado:{moeda:"brl"},D:{ano_final:2025},nomeCurto:n=>n,
  indicadores:()=>({d12:{ate}, pl:7, pvp:1.5, roe12:0.12, dy:0, evEbitda:4}),
  multiplos:()=>({pl:10, pvp:2})};
const ler = (dados={}, e=empresa) => baseEmpresa(e, X, {...dia,...dados});
const emReais = ler();
assert.equal(emReais.preco,10);
assert.equal(emReais.variacao,0);
assert.equal(emReais.dy,0);
assert.equal(avaliar(emReais).sinal,"compra");
X.estado.moeda = "usd";
assert.equal(ler().preco,2);
assert.equal(ler().variacao,-0.01);
assert.deepEqual(avaliar(ler()),avaliar(emReais));
const semCambio = ler({ptax:null,variacoes:{TEST4:{brl:0,usd:null}}});
assert.equal(semCambio.preco,null);
assert.equal(semCambio.variacao,null);
assert.equal(ler({auditado:false}).bloqueio,"auditoria");
assert.equal(ler({conferidas:[]}).bloqueio,"alerta");
assert.equal(ler({variacoes:{}}).bloqueio,"cotacao");
const semPrincipal = ler({}, {...empresa,cotacao:{TEST3:empresa.cotacao.TEST3}});
assert.equal(semPrincipal.preco,null);
assert.equal(semPrincipal.pl,null);
assert.equal(avaliar(semPrincipal).sinal,"sem");
assert.equal(ler({}, {...empresa,cotacao:{TEST4:{data:dia.anterior,preco:10}}}).bloqueio,"cotacao");
for(const [pendente, motivo] of [[null,"dfp"],[{ano:2024},"dfp"],[{ano:2025,revisao:true},"revisao"],[{ano:2025,parcial:true},"parcial"]]){
  ficha = pendente;
  assert.equal(avaliar(ler()).motivo,motivo);
}
ficha = {ano:2025};
for (ate of ["2025-12-31", "2027-03-31", undefined]) assert.equal(avaliar(ler()).motivo,"data");
const amostra = [null, 0, 0.03, -0.01, 0.05, -0.2].map((variacao,i)=>({tk:"AAA"+i,variacao}));
const p = panorama(amostra);
assert.deepEqual([p.n,p.iguais,p.altas.length,p.baixas.length,p.mediana],[5,1,2,2,0]);
assert.equal(panorama([]).mediana,null);
assert.equal(p.altas[0].variacao,0.05);
assert.equal(p.baixas[0].variacao,-0.2);
for (const ordem of ["alta","baixa"]) assert.equal(ordenar([...amostra],ordem).at(-1).variacao,null);
console.log("Diário de sinais: ok");
