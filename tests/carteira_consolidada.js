// Mesmas posições vistas por extrato, operações e saldos declarados.
const assert=require("node:assert/strict");
global.window={};
for(const f of ["carteira","excel-b3","consolidado-b3","rendimento-carteira","carteira-consolidada","impostos"])require("../"+f);
const U=window.RealTermsCarteiraConsolidada;
const op={titulos:[{t:"TS290301",tipo:"selic",nome:"Tesouro Selic 2029",venc:"2029-03-01"}],
  classe:()=>"acoes",rotulo:t=>t,resolver:t=>t.trim().toUpperCase(),taxa:()=>5};
const dias=["2025-12-30","2026-01-02","2026-01-05"];
const acao={t:"TEST3",datas:dias,precos:[10,12,13],ev:[],pv:[]};
const compra={ticker:"TEST3",tipo:"compra",data:dias[0],quantidade:10,preco:9};
const venda={ticker:"TEST3",tipo:"venda",data:dias[2],quantidade:2,preco:13};
const nome="Tesouro Selic 2029";
const base={anuais:{"2025":{
  acoes:[{produto:"Ação de teste",codigo:"TEST3",qtd:10,valor:10000}],
  tesouro:[{produto:nome,codigo:"ISIN-TESTE",qtd:.5,valor:100000,aplicado:80000,liquido:96000,vencimento:"2029-03-01"}],
  fixa:[{produto:"CDB de teste",codigo:"CDBTESTE",qtd:1,valor:20000}],
  proventos:[{produto:"Ação de teste",valor:500}]
}},bens:[{nome:"CDB de teste revisto",codigo:"cdbteste",grupo:0,valor:240,aplicado:220,dia:dias[1]},
  {nome:"Caixa de teste",grupo:2,valor:80,dia:"2025-12-31"}]};
const calc=(base,lista,series={},usd=false)=>U.conferir(base,lista,series,null,usd,op);
const conciliada=calc(base,[compra,venda],{TEST3:acao});
assert.equal(conciliada.posicoes.length,4);
assert.equal(conciliada.total,1424);
assert.equal(conciliada.historico.valor.at(-1),1424);
assert.equal(conciliada.posicoes.find(x=>x.t==="TEST3").custo,72);
assert.equal(conciliada.posicoes.find(x=>x.t==="TS290301").liquido,960);
assert.equal(conciliada.proventos,5);
assert.equal(conciliada.retornoCompleto,false);
const dolares=calc(base,[compra,venda],{TEST3:acao},true);
assert.ok(Math.abs(dolares.total-1424/5)<.001);
assert.equal(dolares.posicoes.find(x=>x.t==="TS290301").custo,160);
const parcial=calc(base,[{...compra,quantidade:4},venda],{TEST3:acao});
assert.equal(parcial.total,conciliada.total);
assert.equal(parcial.conflitos.length,1);
assert.equal(parcial.posicoes.find(x=>x.t==="TEST3").custo,null);
const semCompra=calc(base,[venda],{TEST3:acao});
assert.equal(semCompra.total,conciliada.total);
assert.equal(semCompra.posicoes.find(x=>x.t==="TEST3").qtd,8);
assert.equal(U.movimentos(base,"TEST3",acao,[venda],op.titulos,venda.data)[0].quantidade,10);
const foto={dia:dias[1],itens:[["TEST3",7]]};
const comFoto=calc({...base,foto},[compra,venda],{TEST3:acao});
assert.equal(comFoto.posicoes.find(x=>x.t==="TEST3").qtd,5);
const semCotacao=calc({foto,bens:[]},[],{});
assert.equal(semCotacao.incertos,1);
assert.equal(semCotacao.posicoes[0].valor,null);
const doisAnos=calc({anuais:{...base.anuais,"2026":{
  fixa:[{produto:"CDB novo",codigo:"NOVO",qtd:1,valor:10000}]
}}},[]);
assert.ok(!doisAnos.posicoes.some(x=>x.codigo==="CDBTESTE"));
assert.ok(doisAnos.posicoes.some(x=>x.t==="TEST3"));
console.log("OK · patrimônio sem duplicidade, posição inicial, vendas, renda fixa, Tesouro, proventos e moeda");

// O saldo que atravessa a virada do ano só rende a diferença a partir do fechamento.
const anual=(r,ano)=>r.resultados.anos.find(x=>x.ano===ano);
const puro=calc({bens:[]},[compra,venda],{TEST3:acao});
assert.deepEqual(puro.resultados.anos.map(x=>[x.ano,x.ganho]),[["2026",30],["2025",10]]);
assert.ok(Math.abs(anual(puro,"2025").linhas[0].pct-1/9)<1e-9);
assert.ok(Math.abs(anual(puro,"2026").linhas[0].pct-.30)<1e-9);
assert.equal(puro.resultados.total.ganho,40);
assert.equal(puro.resultados.total.parcial,false);
const fechado=calc({bens:[]},[compra,{...venda,quantidade:10}],{TEST3:{...acao,pv:[[dias[1],.5,"dividendo",dias[2]]]}});
assert.equal(fechado.posicoes.length,0);
assert.equal(anual(fechado,"2026").linhas[0].p.encerrada,true);
assert.equal(anual(fechado,"2026").ganho,35);
assert.equal(fechado.resultados.total.ganho,45);
const aporte=calc({bens:[]},[compra,{...compra,data:dias[1],preco:12,custos:2}],{TEST3:acao});
assert.equal(anual(aporte,"2026").ganho,38);
const perda=calc({bens:[]},[compra],{TEST3:{...acao,precos:[9,8,7]}});
assert.equal(anual(perda,"2025").ganho,0);
assert.equal(anual(perda,"2026").ganho,-20);
assert.equal(perda.resultados.total.ganho,-20);

// Saldo de abertura e proventos agregados do extrato não são um resultado anual.
assert.equal(anual(semCompra,"2025").ganho,null);
assert.equal(anual(semCompra,"2026").ganho,30);
assert.equal(semCompra.resultados.total.parcial,true);
const informado={...base,rendimentos:{"2026":{"codigo:cdbteste":{ganho:20,pct:.1},"codigo:test3":{ganho:99,pct:.99}}}};
const completo=calc(informado,[venda],{TEST3:acao});
assert.equal(anual(completo,"2026").ganho,50);
assert.equal(anual(completo,"2026").linhas.find(x=>x.manual).pct,.1);
assert.equal(completo.resultados.total.ganho,50);
assert.equal(anual(calc(informado,[venda],{TEST3:acao},true),"2026").ganho,6);
console.log("OK · rendimento por ano, ativo, aportes, vendas, proventos e informe em reais");

// Saúde usa a posição consolidada, inclusive quando as operações divergem da B3.
require("../agenda-carteira");
require("../saude-carteira");
const S=window.RealTermsSaude;
const saude=r=>S.apurar(r,[],dias.at(-1));
const cobertura=(r,ano="2026")=>S.cobertura(r,anual(r,ano));
assert.deepEqual(puro.conferencia,{comparadas:0,divergencias:[]});
assert.deepEqual(conciliada.conferencia,{comparadas:1,divergencias:[]});
assert.deepEqual(parcial.conferencia.divergencias,[
  {nome:"TEST3 · Ação de teste",dia:"2025-12-31",extrato:10,lancamentos:4}
]);
assert.equal(saude(parcial).custos.length,1);
assert.equal(saude(parcial).custos[0].t,"TEST3");
assert.equal(saude(semCotacao).cotacoes.length,1);
assert.deepEqual(saude(semCotacao).semFonte,["TEST3"]);
assert.equal(cobertura(semCotacao).fracao,null);
assert.equal(cobertura(fechado).fracao,null);
assert.equal(cobertura(perda,"2025").fracao,1);
assert.equal(cobertura(perda).fracao,1);
assert.equal(cobertura(conciliada).fracao,104/1424);
assert.equal(cobertura(completo).fracao,344/1424);
assert.equal(cobertura(completo,"2025").fracao,0);
assert.equal(cobertura(calc(informado,[venda],{TEST3:acao},true)).fracao,104/1424);
const soGanho=calc({...base,rendimentos:{"2026":{"codigo:cdbteste":{ganho:20}}}},[compra,venda],{TEST3:acao});
assert.equal(cobertura(soGanho).valor,104);
assert.equal(cobertura(comFoto).valor,0); // Saldo de abertura no ano, resultado parcial.
const curta={...acao,datas:dias.slice(0,2),precos:[10,12]};
assert.equal(saude(calc({},[compra],{TEST3:curta})).cotacoes.length,1);
assert.equal(saude(calc({},[compra,venda],{TEST3:curta})).cotacoes.length,1);
assert.equal(saude(calc({},[{...compra,data:dias[2]}],{TEST3:curta})).cotacoes[0].motivo,"pendente");
const semSerie=calc(base,[compra,venda],{});
assert.equal(saude(semSerie).cotacoes.filter(x=>x.p.t==="TEST3").length,1);
assert.equal(saude(semSerie).custos.some(p=>p.g==="caixa"),false);
const direitos=calc({},[compra,{...venda,quantidade:10}],{TEST3:{...acao,
  pv:[[dias[1],.4,"jcp",null],[dias[1],.3,"dividendo",dias[2]]]}});
assert.equal(saude(direitos).pendentes.length,1);
assert.equal(saude(direitos).pendentes[0].motivo,"semData");
console.log("OK · saúde, divergências, custos, preços, proventos e cobertura por peso");

// Uma posição por classe substitui o fechamento anterior, inclusive se
// ainda não houver cotações para o dia. Um novo anual pode superá-la.
{
  const grupos={etf:[{produto:"ETF",codigo:"TEST11",qtd:2,valor:5001}],
    fixa:[{produto:"LCI",codigo:"LCITESTE",qtd:1,valor:22000}],
    tesouro:[{...base.anuais[2025].tesouro[0],valor:101000}]};
  const A=window.RealTermsConsolidado;
  const posicoes=A.atualizarPosicao({},dias[2],grupos);
  const carteira={bens:[],posicoes,foto:{dia:dias[1],itens:[["TEST11",1]]},
    anuais:{2025:{fixa:base.anuais[2025].fixa,tesouro:base.anuais[2025].tesouro}}};
  const r=calc(carteira,[],{TEST11:{...acao,t:"TEST11",datas:dias.slice(0,2),precos:[10,12]}});
  assert.equal(r.posicoes.length,3);
  assert.equal(r.incertos,0);
  assert.equal(Math.round(r.total*100),A.totais(grupos).patrimonio);
  assert.equal(r.historico.valor.at(-1),r.total);
  assert(Math.abs(r.posicoes.reduce((s,x)=>s+x.valor/r.total,0)-1)<1e-10);
  assert(r.posicoes.every(x=>x.fonte==="posicao"&&x.dia===dias[2]));
  assert.equal(r.posicoes.find(x=>x.g==="tesouro").custo,800);
  assert.equal(calc({...carteira,anuais:{2026:{fixa:base.anuais[2025].fixa}}},[]).total,1260.01);
}

// A abertura mede o mês e o ano civis até a última data da carteira.
require("../desempenho");
require("../abertura-carteira");
const {variacoes}=window.RealTermsAbertura;
const conferirPeriodo=(p,ganho,taxa)=>{
  assert.equal(p.ganho,ganho);
  assert.ok(Math.abs(p.retorno-taxa)<1e-9,p.retorno+" ≠ "+taxa);
};
const fevereiro={...acao,datas:[...dias,"2026-01-30","2026-02-02","2026-02-03"],precos:[10,12,13,15,12,13.5]};
const virada=variacoes(calc({},[compra,venda],{TEST3:fevereiro}));
assert.equal(virada.fim,"2026-02-03");
conferirPeriodo(virada.dia,12,.125);
conferirPeriodo(virada.mes,-12,-.10);
conferirPeriodo(virada.ano,34,.35);
assert.equal(virada.ano.parcial,false);
conferirPeriodo(variacoes(puro).dia,10,1/12);
conferirPeriodo(variacoes(puro).ano,30,.30);
conferirPeriodo(variacoes(aporte).ano,38,240/222*13/12-1);
conferirPeriodo(variacoes(fechado).dia,15,.125);
conferirPeriodo(variacoes(fechado).ano,35,.35);
conferirPeriodo(variacoes(dolares).ano,6,.30);
conferirPeriodo(variacoes(calc({},[compra],{TEST3:{...acao,precos:[10,11,11]}})).dia,0,0);
assert.equal(variacoes(semCotacao),null);
assert.equal(variacoes(completo).ano.parcial,true);
assert.equal(variacoes(completo).ano.ganho,30); // Informe anual sem série fica fora.
const inicial=variacoes(calc({foto:{dia:dias[2],itens:[["TEST3",10]]}},[],{TEST3:acao}));
assert.deepEqual([inicial.dia,inicial.mes,inicial.ano],[null,null,null]);
const aposFoto=variacoes(calc({foto},[],{TEST3:acao}));
assert.equal(aposFoto.dia.parcial,false);
assert.equal(aposFoto.mes.parcial,true);
assert.equal(aposFoto.ano.desde,dias[1]);
conferirPeriodo(aposFoto.ano,7,1/12);
const depoisVenda=variacoes(calc({},[compra,{...venda,quantidade:10}],{TEST3:fevereiro}));
assert.equal(depoisVenda.dia,null);
assert.equal(depoisVenda.mes,null);
conferirPeriodo(depoisVenda.ano,30,.30);
console.log("OK · variação da carteira no dia, mês e ano civis");
assert.equal(variacoes(puro,"2026-01-06").dia.parcial,true);
const novaFoto=calc({foto:{dia:"2026-02-03",itens:[["NOVA3",2]]}},
  [compra,{...venda,quantidade:10}],{TEST3:fevereiro,NOVA3:{...fevereiro,t:"NOVA3"}});
assert.equal(variacoes(novaFoto).mes,null);
conferirPeriodo(variacoes(novaFoto).ano,30,.30);

// Média aritmética dos cinco anos civis encerrados. O primeiro ano parcial
// e o ano em andamento aparecem individualmente e não entram na média.
const anuaisDe=r=>window.RealTermsRendimento.retornosAnuais(r,"2026-12-29");
const longa={...acao,datas:["2020-12-30","2021-12-30","2022-12-29","2023-12-28","2024-12-30","2025-12-30","2026-01-02"],
  precos:[100,110,88,88,132,145.2,290.4]};
const primeira={...compra,data:longa.datas[0],preco:100};
const anosLongos=anuaisDe(calc({},[primeira],{TEST3:longa}));
const aproximarTaxa=(v,t)=>assert.ok(Number.isFinite(v)&&Math.abs(v-t)<1e-9,v+" ≠ "+t);
assert.deepEqual([anosLongos.inicio,anosLongos.fim,anosLongos.quantidade],[2021,2025,5]);
aproximarTaxa(anosLongos.media,.1);
[1,.1,.5,0,-.2,.1,0].forEach((t,i)=>aproximarTaxa(anosLongos.anos[i].retorno,t));
assert.equal(anosLongos.anos.at(-1).parcialPct,true);
const curtaMedia=anuaisDe(calc({},[{...primeira,data:longa.datas[1]}],{TEST3:longa}));
assert.equal(curtaMedia.media,null);
assert.equal(curtaMedia.quantidade,4);
const lacuna=anuaisDe(calc({},[primeira,{...venda,data:longa.datas[2],quantidade:10,preco:88},
  {...primeira,data:longa.datas[4],preco:132}],{TEST3:longa}));
assert.equal(lacuna.media,null);
assert.equal(lacuna.quantidade,4);
assert.equal(anuaisDe(semCotacao).anos[0].retorno,null);
assert.equal(anuaisDe(completo).anos[0].parcialPct,true);
aproximarTaxa(anuaisDe(fechado).anos[0].retorno,.35);
aproximarTaxa(anuaisDe(aporte).anos[0].retorno,240/222*13/12-1);
aproximarTaxa(anuaisDe(dolares).anos[0].retorno,.3);
const outra={...acao,t:"OUTR3",precos:[30,30,30]};
const misto=calc({},[compra,{...compra,ticker:"OUTR3",preco:30}],{TEST3:acao,OUTR3:outra});
aproximarTaxa(anuaisDe(misto).anos[0].retorno,.075);
console.log("OK · percentuais por ano, cinco anos completos e média sem o ano atual");

require("../referencias");
window.IBOV={d0:"2025-12-30",dd:[],i:[1]};
const semFechamento={...longa,datas:longa.datas.map(d=>d==="2025-12-30"?"2025-12-09":d)};
const dezembro=anuaisDe(calc({},[primeira],{TEST3:semFechamento}));
assert.equal(dezembro.media,null);
assert.equal(dezembro.quantidade,4);
assert.equal(dezembro.anos.find(x=>x.ano==="2025").parcialPct,true);
