// Regressões de listas pessoais e comparação entre classes sem acesso ao DOM ou à rede.
const assert = require("node:assert/strict");
global.window = {};
global.localStorage = { getItem(k) {
  return k === "realterms-favoritos" ? JSON.stringify(["PETR3","ITUB3","ITUB4","HGLG11"]) : null;
} };
require("../metricas.js");
require("../produto.js");
require("../classes.js");
const P = window.RealTermsProduto;
const {alinhar,cambioDoDia} = window.RealTermsClasses;

const petrobras = {ticker:"PETR4",tickers:["PETR4","PETR3"]};
assert.deepEqual(P.papeisDaLista(petrobras,false),["PETR4"]);
assert.deepEqual(P.papeisDaLista(petrobras,true),["PETR3"]);
assert.deepEqual(P.papeisDaLista({ticker:"ITUB4",tickers:["ITUB3","ITUB4"]},true),["ITUB3","ITUB4"]);
assert.deepEqual(P.papeisDaLista({ticker:"VALE3",tickers:["VALE3"]},true),[]);
window.FIIS = {fundos:[{nome:"FII LOGÍSTICA",ticker:"HGLG11"}]};
assert.equal(P.link("HGLG11"),"#/fiis/HGLG11");
assert.equal(P.link("PETR3"),"#/PETR3");
assert.equal(P.buscarFundos("hgl",s=>s.toLowerCase())[0].ticker,"HGLG11");
assert.ok(P.favorito("HGLG11"));

const datas = ["2025-01-30","2025-01-31","2025-02-03","2025-02-04","2025-02-28"];
const serie = (nome,valores) => ({nome,dados:valores.map((v,i)=>[datas[i],v])});
const a = serie("Ação",[80,100,125,70,110]);
const t = serie("Tesouro",[95,100,102,null,104]);
const f = serie("FII",[null,50,60,70,45]);
const perto = (x,y) => assert.ok(Math.abs(x-y)<1e-9, String(x)+" ≠ "+y);
const res = alinhar([a,t,f],1);
assert.deepEqual(res.datas,[datas[1],datas[2],datas[4]]);
assert.ok(res.parcial);  // 28 de janeiro precede as três séries
assert.deepEqual(res.linhas.map(s=>s.nome),["Ação","Tesouro","FII"]);
perto(res.linhas[0].variacao, .10);
perto(res.linhas[0].queda, -.12);
perto(res.linhas[2].queda, -.25);
assert.equal(alinhar([a,t,serie("só uma data",[0,null,1])],1),null);
assert.equal(alinhar([t],12),null);
assert.equal(alinhar([a,t],1,()=>0),null);

const ptax = cambioDoDia({d0:datas[1],dd:[3,25],v:[5,5,5.5]});
assert.equal(ptax(datas[0]), undefined);
assert.equal(ptax(datas[3]), undefined);
assert.equal(ptax(datas[4]), 5.5);
const usd = alinhar([a,t,f],1,ptax);
perto(usd.linhas[0].variacao, 0);
perto(usd.linhas[0].queda,-.2);
const longa = {...a,dados:[["2024-10-01",1],["2025-01-27",50],...a.dados]};
const janela = alinhar([longa,longa],1);
assert.equal(janela.datas[0],"2025-01-27");
assert.equal(janela.parcial,false);
console.log("Listas e comparação entre classes conferidas.");
