// Casos fixos para o cálculo de uma janela fechada e a conciliação dos dois painéis.
const assert = require("node:assert/strict");
global.window = {};
require("../metricas.js");
require("../impostos.js");
require("../referencias.js");
require("../desempenho.js");
require("../carteira.js");
const D = window.RealTermsDesempenho, C = window.RealTermsCarteira;
const perto = (v, esperado) => assert.ok(Number.isFinite(v) && Math.abs(v - esperado) < 1e-8, v+" ≠ "+esperado);
const compra = (data, quantidade, preco, ticker="TEST3") => ({ tipo:"compra", data, quantidade, preco, ticker, custos:0 });
const datas = ["2023-12-29","2024-01-02","2024-01-31","2024-02-01","2024-02-29","2024-03-01"];
const s = {t:"TEST3", datas, precos:[10,10,11,11,9.9,9.9], pv:[], ev:[]};
const ind = {cdi:{d0:datas[0], dd:[4,29,1,28,1], i:[1,1.01,1.02,1.03,1.04,1.05]},
  ptax:{d0:datas[0], dd:[4,29,1,28,1], v:[5,5,5,5,5.5,5.5]}, ipca:{m0:"2023-12", i:[100,101,102.01]}, ipca_ate:"2024-02"};
const lancs = [compra(datas[0],100,10),compra(datas[1],100,10)];
const d = C.diaria([{s,lancs}]);
const janela = (modo,inicio,fim) => D.periodo(d,{modo,inicio,fim},ind,false);
let p = janela("livre",datas[1],datas[1]);
perto(p.liquido,1000); perto(p.ganho,0); perto(p.retorno,0); perto(p.saldo,2000);
p = janela("livre","2024-01-01","2024-02-29");
perto(p.retorno,-0.01); perto(p.queda,-0.10); perto(p.ganho,-20);
perto(p.cdi,0.04); perto(p.diferenca,-0.05);
assert.deepEqual(p.meses.map(m=>m.mes),["2024-01","2024-02"]);
perto(p.meses[0].retorno,0.1); perto(p.meses[1].retorno,-0.1);
perto(p.meses.reduce((v,m)=>v*(1+m.retorno),1),1+p.retorno);
perto(p.inflacao.ipca,0.0201); perto(p.inflacao.real,0.99/1.0201-1);
assert.equal(janela("livre","2024-02-20","2024-02-10"),null);
assert.equal(janela("livre","2024-02-11","2024-02-12"),null);
assert.equal(janela("livre","2024-01-30",datas[4]).meses[0].parcial,true);
assert.equal(janela("inicio").meses.at(-1).parcial,true);
assert.equal(janela("ano").base,"2023-12-29");
assert.equal(janela("1m").base,"2024-02-01");
assert.equal(janela("12m").curto,true);
assert.equal(janela("3m").base,"2023-12-29");
assert.equal(D.periodo(d,{modo:"inicio"},null,false).cdi,null);
const us = D.periodo(C.diaria([{s,lancs}],{fx:window.RealTermsReferencias.cambio(ind)}),{modo:"inicio"},ind,true);
perto(us.cdi,1.05*5/5.5-1); perto(us.retorno,0.99*5/5.5-1); assert.equal(us.inflacao,null);
// Compra e venda não viram retorno. Sem posição, a cota para até a reentrada.
const sai = {...compra(datas[2],100,11),tipo:"venda"};
const zerou = C.diaria([{s,lancs:[lancs[0],sai,compra(datas[5],10,9.9)]}]);
const volta = D.periodo(zerou,{modo:"inicio"},ind,false);
assert.ok(volta.zerou && volta.reentrou);
perto(volta.ganho,100); perto(volta.retorno,0.1);
assert.equal(volta.meses[2].retorno,null);
assert.equal(D.periodo(zerou,{modo:"livre",inicio:datas[3],fim:datas[4]},ind,false).retorno,null);
// Provento na data-ex entra na variação uma vez, sem confundir com venda.
const provento = C.diaria([{s:{...s,precos:[10,9,9,9,9,9],pv:[[datas[0],1,"dividendo",datas[2]]]},lancs:[lancs[0]]}]);
const ex = D.periodo(provento,{modo:"inicio"},ind,false);
perto(ex.ganho,0); perto(ex.retorno,0); perto(ex.distribuido,100);
// O pagamento sem PTAX não implica falta de câmbio para o pregão ex.
const sabado = {...s,pv:[[datas[1],1,"dividendo","2024-01-06"]]};
const historico = C.consolidar(lancs,{TEST3:sabado},ind,true);
assert.equal(historico.semTaxa,null);
assert.equal(historico.carteira.total.resultado,null);
assert.equal(historico.carteira.total.proventos,null);
assert.equal(historico.carteira.avisos[0].tipo,"pagamento_sem_ptax");
perto(historico.carteira.total.valor,historico.diaria.valor.at(-1));
assert.ok(Number.isFinite(historico.diaria.cota.at(-1)));
// Uma posição sem série não entra a custo disfarçada de cotação, nem no peso.
const semSerie = compra(datas[0],10,100,"FORA3");
const misto = C.calcular([...lancs,semSerie],{TEST3:s});
perto(misto.total.valor,d.valor.at(-1)); perto(misto.total.semPreco,1000);
perto(misto.total.custo,2000); perto(misto.posicoes.find(x=>x.t==="TEST3").peso,1);
assert.equal(misto.posicoes.find(x=>x.t==="FORA3").peso,null);
assert.ok(misto.total.parcial);
const parcial = C.diaria([{s,lancs},{s:null,lancs:[semSerie]}]);
perto(parcial.valor.at(-1),misto.total.valor);
assert.ok(C.calcular([semSerie],{}).total.parcial);
const petro = {...s,t:"PETR4",precos:datas.map(()=>41.04)};
const fora = C.consolidar([compra(datas[0],10,31.5,"PETR4"),semSerie],{PETR4:petro},ind,false);
perto(fora.carteira.total.valor,410.40);
perto(fora.diaria.valor.at(-1),410.40);
perto(fora.carteira.total.semPreco,1000);
assert.ok(fora.carteira.total.parcial);
const lacuna = {...d,datas:["2023-12-29","2024-01-02","2024-01-31","2024-03-01","2024-03-29","2024-04-01"]};
const semFevereiro = D.periodo(lacuna,{modo:"inicio"},{...ind,ipca_ate:"2024-03"},false);
assert.equal(semFevereiro.inflacao,null);
assert.equal(semFevereiro.lacuna,true);
const aguarda = C.consolidar([...lancs,compra("2024-03-04",2,8)],{TEST3:s},ind,false);
perto(aguarda.carteira.total.valor,aguarda.diaria.valor.at(-1));
assert.equal(aguarda.carteira.avisos.at(-1).tipo,"pendente");
assert.equal(C.consolidar(lancs,{TEST3:s},null,true).semTaxa,datas[0]);
const atrasada = {...s,t:"OUTR3",datas:datas.slice(0,3),precos:s.precos.slice(0,3)};
const duas = C.consolidar([...lancs,compra(datas[0],10,10,"OUTR3")],{TEST3:s,OUTR3:atrasada},ind,true);
perto(duas.carteira.total.valor,duas.diaria.valor.at(-1));
assert.equal(duas.carteira.avisos.at(-1).tipo,"defasado");
// Regressão histórica com índices e PTAX observados no recorte da auditoria.
const R = window.RealTermsReferencias, dia = "2025-12-23", fim = "2026-12-23";
const indices = {cdi:{d0:dia,dd:[365],i:[4.38160404,4.99810992]},ptax:{d0:dia,dd:[365],v:[5.5643,5.6568]}};
perto(R.cdi(indices,dia,fim,false),0.14070323889878478);
perto(R.cdi(indices,dia,fim,true),0.12205045824574134);
for (const retorno of [0.12904131125892726,0.1364672767200492]) {
  assert.ok(retorno > R.cdi(indices,dia,fim,true));
  assert.ok(retorno < R.cdi(indices,dia,fim,false));
}
{
  const parcial = D.compararIbov(janela("inicio"),{d0:datas[0],dd:[63],i:[1,1.1]},ind,false);
  perto(parcial.indice,0.1);
  perto(parcial.diferenca,parcial.retorno-0.1);
  assert.ok(parcial.referencia.every(v=>v===null));
  assert.equal(parcial.meses[1].indice,null);
  const serie = {d0:datas[0],dd:ind.cdi.dd,i:datas.map((_,k)=>100+2*k)};
  const usd = D.compararIbov(janela("inicio"),serie,ind,true);
  perto(usd.indice,0);
  perto(usd.referencia[2],0.04);
  perto(usd.meses[1].indice,0.04);
  // A última sessão da carteira ainda não chegou à B3.
  const atraso = {...serie,dd:serie.dd.slice(0,-1),i:serie.i.slice(0,-1)};
  const parcialFim = D.compararIbov(janela("inicio"),atraso,ind,false);
  assert.equal(parcialFim.ateComum,datas[4]);
  assert.equal(parcialFim.indice,null);
  assert.equal(parcialFim.diferenca,null);
  assert.equal(parcialFim.referencia.at(-1),null);
  perto(parcialFim.referencia.at(-2),0.08);
  const ajustada = D.compararIbov(janela("livre",parcialFim.inicio,parcialFim.ateComum),atraso,ind,false);
  perto(ajustada.indice,0.08);
  perto(ajustada.diferenca,ajustada.retorno-0.08);
  assert.equal(ajustada.ateComum,null);
  assert.equal(parcial.ateComum,null);
  for (const dados of [null,{d0:datas[0],dd:[],i:[1]}]) {
    const ausente = D.compararIbov(janela("inicio"),dados,ind,false);
    assert.equal(ausente.indice,null);
    assert.equal(ausente.diferenca,null);
    assert.ok(ausente.referencia.every(x=>x===null));
  }
}

// Impacto por ativo no último fechamento, inclusive uma venda que zerou a posição.
{
  const papel = (t,precos,pv=[],ev=[]) => ({t,datas:datas.slice(0,2),precos,pv,ev});
  const ativos = [
    {s:papel("PETR3",[20,9],[[datas[0],1,"jcp",datas[4]]],[[datas[1],2,"desdobramento"]]),
     lancs:[compra(datas[0],10,20,"PETR3")]},
    {s:papel("PETR4",[10,13]),lancs:[compra(datas[0],10,10,"PETR4"),
      {...compra(datas[1],10,13,"PETR4"),tipo:"venda",custos:2}]},
    {s:papel("TEST3",[10,10]),lancs:[{...compra(datas[1],10,10),custos:1}]}
  ];
  const dia=C.diaria(ativos);
  const resumo=C.impactos(dia,t=>t.startsWith("PETR")?"Petróleo":"Outro");
  perto(resumo.resultado,15.5);
  perto(resumo.retorno,15.5/401);
  assert.deepEqual(resumo.ativos.map(x=>x.t),["PETR4","TEST3","PETR3"]);
  perto(resumo.ativos[0].peso,0);
  perto(resumo.ativos[0].ganho,28);
  perto(resumo.ativos[2].ganho,-11.5);
  perto(resumo.setores[0].ganho,16.5);
  perto(resumo.setores[0].peso,180/280);
  perto(resumo.setores[1].peso,100/280);
  const usd=C.diaria(ativos,{fx:d=>d===datas[0]?5:6});
  const emDolar=C.impactos(usd,()=>"Todos");
  perto(emDolar.resultado,(280-101+128+8.5)/6-300/5);
  perto(emDolar.setores[0].ganho,emDolar.resultado);
  const primeiro=C.diaria([ativos[2]]);
  perto(C.impactos(primeiro,()=>"Outro").resultado,-1);
  assert.equal(C.impactos(C.diaria([]),()=>"Outro"),null);
}
console.log("ok · desempenho por período e impactos por ativo e setor");

// A foto não é uma compra. Não há aporte, ganho ou período anterior ao fechamento inicial.
require("../patrimonio.js");
(async()=>{
  const P=window.RealTermsPatrimonio;
  const foto={dia:datas[0],itens:[["TEST3",10]]};
  assert.throws(()=>P.conferir({bens:[],foto:{...foto,itens:foto.itens.concat(foto.itens)}}));
  assert.throws(()=>P.conferir({bens:[{nome:"X",valor:-10,dia:datas[0],grupo:0}]}));
  assert.throws(()=>P.conferir({bens:[],meta:Infinity}));
  const base=await P.preparar(datas[0],[...foto.itens,["NADA3",5]],{TEST3:{}},async()=>s);
  assert.deepEqual(base.fora,["NADA3"]);
  assert.equal(base.aceitos[0].tipo,"saldo");
  const r=P.calcular(base,ind,false),v=D.periodo(r.diaria,{modo:"inicio"},ind,false);
  perto(v.inicial,100);perto(v.liquido,0);perto(v.retorno,-.01);perto(v.ganho,-1);
  const sp={d0:datas[0],dd:ind.ptax.dd,i:[100,101,105,107,109,110]};
  perto(D.compararIbov(v,sp,ind,false,true).indice,.21);
  perto(D.compararIbov(v,sp,ind,true,true).indice,.1);
  assert.equal(D.compararIbov(v,sp,{},false,true).indice,null);
  assert.equal((await P.preparar("2023-12-30",foto.itens,{TEST3:{}},async()=>s)).aceitos.length,0);
  const split=await P.preparar(datas[1],foto.itens,{TEST3:{}},async()=>({...s,ev:[[datas[1],2],[datas[2],3]]}));
  perto(P.calcular(split,ind,false).carteira.posicoes[0].qtd,30);
  console.log("OK · posição sem compra, data exata, desdobramento e S&P 500 em BRL e USD");
})().catch(e=>{console.error(e);process.exitCode=1;});
