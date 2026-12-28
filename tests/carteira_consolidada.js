// Mesmas posições vistas por extrato, operações e saldos declarados.
const assert=require("node:assert/strict");
global.window={};
for(const f of ["carteira","excel-b3","consolidado-b3","carteira-consolidada","impostos"])require("../"+f);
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
