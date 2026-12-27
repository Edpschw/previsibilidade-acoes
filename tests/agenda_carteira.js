// Direitos na data-com e conciliação por classe de ação, parcela e mês.
global.window = {};
const assert = require("node:assert/strict");
for (const nome of ["impostos","referencias","carteira","agenda-carteira"]) require("../"+nome+".js");
const C=window.RealTermsCarteira, A=window.RealTermsAgendaCarteira;
const perto=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+" ≠ "+b);
const datas=["2024-01-02","2024-01-03","2024-01-04","2024-02-09"];
const com=datas[1], pag="2024-03-04";
const pv=[[com,1,"jcp",pag],[com,1,"jcp","2024-03-05"],[com,2,"dividendo",null],
  [com,1,"dividendo","2024-02-02"],[com,1,"dividendo","2024-01-31"]];
const papel=t=>({t,datas,precos:[20,10,10,10],pv,ev:[[com,2,"desdobramento"]]});
const series={PETR3:papel("PETR3"),PETR4:papel("PETR4")};
const lancs=[["PETR3",0,"compra",10],["PETR3",2,"venda",20],["PETR4",2,"compra",10]]
  .map(([ticker,i,tipo,quantidade])=>({ticker,data:datas[i],tipo,quantidade,preco:10,custos:0}));
const cart=C.calcular(lancs,series);
const evento={t:"PETR3",tipo:"jcp",com,pag,valor:1};
const agenda=[evento,{...evento,pag:"2024-03-05"},{...evento,t:"PETR4",com:"2024-02-12"}];
const a=A.apurar(cart,series,agenda);
assert.equal(a.receber.length,2);
assert.equal(a.pagos.length,1);
assert.equal(a.pendentes.length,2);
assert.equal(a.anuncios.length,1);
assert.equal(a.receber[0].t,"PETR3");
assert.equal(a.receber[0].ex,datas[2]);
assert.equal(a.receber[0].quantidade,20);
perto(a.receber[0].ir,3);
perto(a.receber[0].liquido,17);
perto(A.meses(a.receber)[0].total,34);
perto(A.meses(a.pagos)[0].total,20);
const b=A.apurar(cart,series,[{...evento,t:"PETR4"}]);
assert.equal(b.receber.length,0);
assert.equal(b.pendentes.length,4);
series.PETR3.h={pv,pvFicha:[3]};
assert.equal(A.apurar(cart,series,agenda).pagos.length,2);
const semTaxa=C.calcular(lancs,series,{fxPagamento:()=>null});
assert.equal(A.apurar(semTaxa,series,agenda).receber.length,0);
assert.equal(A.apurar(semTaxa,series,agenda).pendentes.length,5);
assert.equal(A.apurar(cart,series,agenda).anuncios[0].liquido,undefined);
console.log("ok · agenda por classe, direito, imposto, venda, parcelas, estimativas e moeda");

// Na base gerada, cada direito de uma carteira diversificada aparece uma vez.
const fs=require("node:fs"),path=require("node:path");
if (fs.existsSync(path.join(__dirname,"../data/historico/_indices.js"))) {
  for (const n of ["empresas","agenda","historico/_indices"]) require("../data/"+n);
  const carteiraTeste=[],historicos={};
  for (const t of window.DADOS.empresas.flatMap(e=>e.tickers)) {
    if (!fs.existsSync(path.join(__dirname,"../data/historico/"+t+".js"))) continue;
    require("../data/historico/"+t);
    const hist=historicos[t]=C.decodificar(window.HIST[t]);
    const k=Math.max(0,hist.datas.length-253);
    carteiraTeste.push({ticker:t,tipo:"compra",data:hist.datas[k],preco:hist.precos[k],quantidade:10,custos:0});
  }
  const anuncios=Object.values(window.AGENDA.empresas).flat();
  for (const usd of [false,true]) {
    const {carteira,semTaxa}=C.consolidar(carteiraTeste,historicos,window.INDICES,usd);
    if (semTaxa) { assert.ok(usd); continue; }
    const v=A.apurar(carteira,historicos,anuncios);
    const direitos=[...carteira.posicoes,...carteira.encerradas].flatMap(p=>p.proventos);
    const todos=[...v.receber,...v.pagos,...v.pendentes.filter(x=>x.quantidade!=null)];
    assert.equal(todos.length,direitos.length);
    const somar=xs=>xs.reduce((n,x)=>n+(x.liquido??0),0);
    perto(somar(todos),somar(direitos));
    for (const itens of [v.receber,v.pagos]) {
      perto(A.meses(itens).reduce((n,g)=>n+g.total,0),somar(itens));
      assert.ok(itens.every(x=>x.pag && Number.isFinite(x.liquido)));
    }
    console.log(carteiraTeste.length,usd?"USD":"BRL",v.receber.length,v.pagos.length,v.pendentes.length);
  }
}
