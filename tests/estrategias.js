const assert=require("node:assert/strict");
global.window={};
for(const n of ["impostos","referencias","caixa","estrategias","carteira","data/fiis","data/fiis_detalhes"]) require("../"+n);
const E=window.RealTermsEstrategias,C=window.RealTermsCarteira;
const pos=[{t:"TEST3",qtd:100,valor:1111.11},{t:"OUTR3",qtd:5,valor:50}];
let d=E.inicial();
d.grupos.push({id:"a",nome:"Renda",instituicao:"Banco A",meta:3000});
d.grupos.push({id:"b",nome:"Longo prazo",instituicao:"",meta:null});
assert.ok(E.validar(d));
let a=E.mover(d,pos,"TEST3","padrao","a",40);
let b=E.mover(a,pos,"TEST3","a","b",25);
assert.deepEqual(E.resumo(b,pos).map(g=>[g.id,g.itens[0].qtd]),[["padrao",60],["b",25],["a",15]]);
assert.equal(E.resumo(b,pos).reduce((s,g)=>s+g.centavos,0),116111);
assert.equal(E.resumo(a,pos).find(g=>g.id==="a").itens[0].qtd,40);
assert.throws(()=>E.mover(b,pos,"TEST3","a","b",16));
assert.throws(()=>E.mover(b,pos,"TEST3","a","a",1));
assert.throws(()=>E.resumo(b,[{...pos[0],qtd:10}]));
assert.ok(!E.validar({...d,grupos:d.grupos.concat(d.grupos[1])}));
d.grupos[0].meta=7001;
assert.ok(!E.validar(d));
const fundos=E.fundos(window.FIIS,window.FIIS_DET,window.FIIS.cotacoes_em);
console.log(Object.keys(fundos).length,"FIIs elegíveis");
assert.equal(E.resumo(E.inicial(),[{t:"A",valor:1.125,qtd:1},{t:"B",valor:1.125,qtd:1}])[0].centavos,225);
// A cobertura real varia a cada pregão. Os testes negativos usam um calendário fixo.
const dias=Array.from({length:357},(_,i)=>new Date(Date.UTC(2026,0,1+i))).filter(d=>d.getUTCDay()%6).map(d=>d.toISOString().slice(0,10));
const fim=dias.at(-1),isin="BRHGLGCTF004",cnpj="11728688000147";
const rd=Array.from({length:11},(_,i)=>{
  const mes=dias.filter(d=>Number(d.slice(5,7))===i+1);
  return [mes[0],1,"r",mes[5],"fb"];
});
const base={cotacoes_em:fim,fundos:[{ticker:"HGLG11",isin,cnpj,data:fim,preco:100,historico:dias.map(d=>[d,100])}]};
const det={cotacoes_em:fim,fundos:{HGLG11:{cnpj,conf:{n:12,iguais:12},carteira:{cnpj,isin,rd,ev:[]}}}};
const simulados=E.fundos(base,det,fim);
const s=simulados.HGLG11;
assert.ok(s && s.pv.length>=11);
const x={id:"1",ticker:s.t,data:s.datas[0],tipo:"compra",preco:s.precos[0],quantidade:10,custos:0};
const p=C.consolidar([x],simulados,null,false).carteira.posicoes[0];
assert.ok(Math.abs(p.proventosRecebidos-10*s.pv.filter(v=>v[3]<=s.datas.at(-1)).reduce((a,v)=>a+v[1],0))<1e-6);
assert.equal(C.problema({...x,data:"2025-01-03"},simulados),"fii");
const elegivel=()=>E.fundos(base,det,fim).HGLG11;
const f=det.fundos.HGLG11;
for(const campo of ["cnpj","isin","ev","rd"]) {
  const antes=f.carteira[campo];
  f.carteira[campo]=({cnpj:"",isin:"",ev:[{data:s.datas[0]}],rd:[...rd,rd[0]]})[campo];
  assert.ok(!elegivel());
  f.carteira[campo]=antes;
}
f.carteira.rd[0][3]=null;
assert.ok(!elegivel());
