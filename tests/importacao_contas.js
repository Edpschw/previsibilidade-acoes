// Entradas fictícias. O mesmo motor de eventos é usado na prévia e no resumo.
const assert = require("node:assert/strict");
const dados = new Map();
global.window = {DADOS:{},localStorage:{
  getItem:k=>dados.get(k),setItem:(k,v)=>dados.set(k,v),removeItem:k=>dados.delete(k)
}};
require("../impostos.js");
require("../referencias.js");
require("../carteira.js");
require("../importacao.js");
const C = window.RealTermsCarteira, I = window.RealTermsImportacao;
const base = "data;tipo;ticker;quantidade;preco;custos\n02/01/2024;compra;TEST3;10;10,50;0";
const itens = C.lerCsv(base).itens;
const s = {TEST3:{t:"TEST3",datas:["2024-01-02","2024-01-03"],precos:[10,5],ev:[["2024-01-03",2,"desdobramento"]],pv:[]}};
const pr = (itens,salvas=[],aceitas=[]) => I.prever(itens,salvas,s,new Set(aceitas),x=>C.problema(x,{TEST3:{}},"2024-02-01"),5000);
(async function () {
  const local = C.local;
  assert.equal(pr(itens).bons.length,1);
  assert.equal((await local.listar()).length,0);
  const ja = await local.criar(pr(itens).bons);
  const en = C.lerCsv("date,type,ticker,quantity,price,costs\n2024-01-02,buy,TEST3,10,10.5,0").itens;
  assert.equal(pr(en,ja).bons.length,0);
  assert.equal(pr(en,ja,[2]).bons.length,1);
  const outro = await local.criar(pr(en,ja,[2]).bons);
  assert.equal((await local.listar()).reduce((a,x)=>a+x.quantidade,0),20);
  await local.apagarLote(outro.map(x=>x.id));
  assert.deepEqual(await local.listar(),ja);
  const linhas = C.lerCsv(base+"\n02/01/2024;compra;TEST3;10;10,50;0\n03/01/2024;venda;TEST3;21;10;0\n03/01/2024;venda;TEST3;20;10;0\n31/02/2024;venda;TEST3;20;10;0").itens;
  const selecionar=omitidas=>I.prever([linhas[0],linhas[3]],[],s,new Set(),()=>"",5000,new Set(omitidas));
  assert.equal(selecionar([]).bons.length,2);
  assert.equal(selecionar([2]).bons.length,0);
  assert.equal(selecionar([2]).linhas[1].erro,"venda_maior");
  assert.deepEqual(selecionar([5]).bons.map(x=>x.tipo),["compra"]);
  const pendente={linha:8,x:{...itens[0].x,custos:null},pendente:true};
  const fora=I.prever([pendente],[],s,new Set(),()=>"",5000,new Set([8]));
  assert.equal(fora.bons.length,0);
  assert.equal(fora.linhas[0].erro,"");
  const p = pr(linhas.reverse());
  assert.equal(p.bons.length,2);
  assert.equal(p.linhas.filter(l=>l.repetida).length,1);
  assert.equal(p.linhas.find(l=>l.linha===6).erro,"data");
  assert.equal(pr([linhas[1]]).linhas[0].erro,"venda_maior");
  const venda = {...ja[0],tipo:"venda",id:"venda",data:"2024-01-03",quantidade:20};
  assert.ok(pr([{linha:1,x:{...venda,data:"2024-01-02",quantidade:1}}],ja.concat(venda)).conflito);
  const outroPreco = [{linha:1,x:{...itens[0].x,preco:12}}];
  assert.equal(pr(outroPreco,Array(4999).fill(ja[0])).excesso,false);
  assert.equal(pr(outroPreco,Array(5000).fill(ja[0])).excesso,true);
  const antes = I.retrato(ja);
  const criar = () => local.criar(pr(outroPreco,ja).bons);
  await assert.rejects(I.alterar(local,antes,()=>false,criar),/alterada/);
  await assert.rejects(I.alterar(local,antes,()=>true,async()=>{throw Error("offline");}),/offline/);
  await I.alterar(local,antes,()=>true,criar);
  await assert.rejects(I.alterar(local,antes,()=>true,criar),/alterada/);
  assert.equal((await local.listar()).length,2);
  assert.equal(pr(outroPreco,await local.listar()).bons.length,0);
  const lista=await local.listar(), ids=[lista[1].id];
  for (const depois of [false,true]) {
    let saldo=lista, n=0;
    const api={listar:async()=>saldo, apagarLote:async(remover,atuais)=>{
      assert.deepEqual(atuais,lista);
      n++;
      if (depois || n>1) saldo=saldo.filter(x=>!remover.includes(x.id));
      if (n===1) throw new TypeError("offline");
    }};
    await I.reverter(api,{ids,depois:I.retrato(lista)},()=>true);
    assert.equal(n,depois?1:2);
    assert.deepEqual(saldo,[lista[0]]);
  }
  await assert.rejects(I.reverter(local,{ids,depois:"antigo"},()=>true),/alterada/);
  const sb={rpc:async(nome,args)=>{
    assert.equal(nome,"desfazer_importacao");
    assert.deepEqual(args.ids,ids);
    assert.equal(Object.keys(args.esperado).length,2);
    return {data:1};
  }};
  await C.remoto(sb,"um").apagarLote(ids,lista);
  console.log("ok · importação, repetição, saldo, reconexão e reversão");
})().catch(e=>{console.error(e);process.exitCode=1;});

// O guia é de consulta. Os links externos devem ir apenas a canais oficiais.
require("../guia-importacao.js");
const dominios=["www.itau.com.br","investimentos.bb.com.br","agorainvestimentos.com.br",
  "app.btgpactual.com","www.caixa.gov.br","blog.inter.co","blog.nubank.com.br","cms.santander.com.br"];
for(const L of [(pt,en)=>pt,(pt,en)=>en]){
  const bancos=window.RealTermsGuia.bancos(L);
  assert.deepEqual(bancos.map(b=>new URL(b.site).hostname),dominios);
  for(const b of bancos){
    assert.ok(b.link&&b.passos.length>=2&&b.passos.every(Boolean));
    assert.equal(new URL(b.site).protocol,"https:");
  }
  assert.equal(new URL(bancos[0].extra[0]).origin,"https://ww5.itaucorretora.com.br");
}
