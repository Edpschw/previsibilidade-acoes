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
