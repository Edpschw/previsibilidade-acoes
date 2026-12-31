/* Valores de referência calculados à parte para detectar alterações nas contas. */
"use strict";
const assert=require("node:assert/strict");
global.window={};
require("../aulas-planejamento.js");
require("../aulas-renda.js");
require("../aulas-mercados.js");
const trilhas=[...window.AulasPlanejamento,...window.AulasRenda,...window.AulasMercados];
function conferir(id,n,a,b,esperado){
  const {campos,calcular}=trilhas.find(t=>t.id===id).aulas[n-1].exemplo;
  for(const [i,v] of [a,b].entries())assert(v>=campos[i][1] && v<=campos[i][2],id+" "+n+" fora da faixa");
  const valor=calcular(a,b);
  assert(Math.abs(valor-esperado)<1e-6, id+" "+n+" retornou "+valor+" em vez de "+esperado);
}
// Uma baixa de 5% sobre 5.200 deixa 4.940 para uma despesa de 5.000.
conferir("decisoes",1,5200,5,-60);
conferir("decisoes",2,10,10,0);
conferir("decisoes",2,10,6,3.773584906);
conferir("decisoes",3,25,40,-10);
conferir("caixa",1,18000,3000,6);
conferir("caixa",2,1000,0.5,20);
conferir("caixa",2,5000,1,0);
conferir("previdencia",1,10000,25000,15000);
conferir("previdencia",2,1,2,213);
conferir("outros",1,105000,5,-0.25);

conferir("fiis",1,90,8,-2);
conferir("fiis",2,15,20000,65000);
conferir("fiis",3,20,60,-8);
conferir("tesouro",1,10000,10,1000);
conferir("tesouro",2,10,1,909.09090909);
conferir("tesouro",3,5,6,11.3);
conferir("tesouro",4,500,8,40);
conferir("tesouro",5,1500,2000,-500);
conferir("credito",1,10,100,10);
conferir("credito",2,12,15,10.2);
conferir("credito",3,14,12,2);
conferir("credito",4,20,50,-1000);
conferir("fiagro",1,40,25,-10);
conferir("etfs",1,35,-20,-7);
conferir("etfs",2,9.5,10,-.5);
conferir("etfs",3,10,-10,-1);
conferir("exterior",1,-5,3,-2);
conferir("exterior",2,5,10,50);
conferir("exterior",3,50,2,200);
conferir("cripto",1,50,100,0);
conferir("cripto",2,1000,20,2.5);
conferir("fundos",1,10,11,10);
conferir("fundos",2,5,2,7);
conferir("fundos",3,25,20,-6.25);
conferir("fundos",3,10,20,0);

function bilingue(par){
  assert.equal(par.length,2);
  for(const valor of par)assert(typeof valor==="string" && valor.trim().length>0);
}
const unidades=["un","brl","%","anos","meses","dias","pp","unidades"];
const ids=["decisoes","fiis","tesouro","credito","etfs","exterior","fiagro","fundos","cripto","previdencia","caixa","outros"];
assert.deepEqual(trilhas.map(t=>t.id).sort(),ids.sort());
let total=0;
for(const t of trilhas){
  bilingue(t.nome);
  bilingue(t.temas);
  assert(["#/fiis","#/tesouro","#/carteira","#/movimentacoes","#/classes"].includes(t.link));
  assert(t.aulas.length>0);
  for(const a of t.aulas){
    total++;
    const e=a.exemplo;
    for(const p of [a.titulo,a.conceito,a.fatores,a.decisao,e.texto,e.rotulo,e.conta,e.leitura])bilingue(p);
    assert(a.fontes.length);
    for(const [nome,url] of a.fontes){
      assert(nome);
      assert.equal(new URL(url).protocol,"https:");
    }
    assert(unidades.includes(e.unidade));
    assert.equal(e.campos.length,2);
    const valores=e.campos.map(([label,min,max,passo,inicio,unidade])=>{
      bilingue(label);
      assert(unidades.includes(unidade));
      assert(min<max && min<=inicio && inicio<=max && passo>0);
      for(const v of [max,inicio]){
        const n=(v-min)/passo;
        assert(Math.abs(Math.round(n)-n)<1e-7);
      }
      return [min,inicio,max];
    });
    for(const a of valores[0])for(const b of valores[1])assert(Number.isFinite(e.calcular(a,b)));
  }
}
assert(total>=32);
console.log(total+" exemplos de investimento conferidos em português e inglês.");
