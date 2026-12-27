const assert=require("node:assert/strict");
global.window={};
for(const n of ["metricas","fundamentos-carteira","data/empresas","data/historico/_indices","data/historico/_resultados"]) require("../"+n);
const F=window.RealTermsFundamentos;
const dados=window.DADOS,itr=window.RESULTADOS_ITR;
const perto=(v,esperado)=>assert.ok(Number.isFinite(v)&&Math.abs(v-esperado)<1e-8);
assert.equal(itr.base,dados.gerado_em);
const listas=F.listas(dados.empresas,["PETR4","PETR3","TS260101"],t=>["PETR3","VALE3"].includes(t));
assert.equal(listas.carteira.length,1);
assert.deepEqual(listas.carteira[0].codigos.sort(),["PETR3","PETR4"]);
assert.equal(listas.favoritos.length,1);
assert.equal(listas.favoritos[0].e.ticker,"VALE3");
const r={antes:"2025-09-30",fim:"2026-09-30",receita:[100,120],lucro_liquido:[-10,30]};
assert.equal(F.metrica(r,"lucro_liquido").mudanca,null);
perto(F.metrica(r,"receita").mudanca,.2);
perto(F.metrica(r,"margem").mudanca,.35);
perto(F.metrica(r,"lucro_liquido",[5,6]).atual,5);
assert.equal(F.metrica(r,"receita",[5,null]).atual,null);
assert.equal(F.metrica({...r,receita:[0,120]},"margem").mudanca,null);
assert.equal(F.metrica({...r,lucro_liquido:null},"lucro_liquido").atual,null);
assert.equal(F.media(null,r.fim),null);
for(const e of dados.empresas) {
  const x=itr.empresas[e.ticker];
  if(!x) continue;
  assert.equal(x.fim,e.ttm.ate);
  assert.equal(x.antes.slice(4),x.fim.slice(4));
  for (const k of ["receita","lucro_liquido"]) {
    if(!x[k])continue;
    assert.ok(Math.abs(e.series[k].at(-1)+x[k][1]-x[k][0]-e.ttm[k])<=0.501);
  }
}
console.log("ok · fundamentos por empresa, moedas, margem e favoritos");

const ptax={d0:"2025-01-02",dd:[1,3,1],v:[5,6,7,8]};
perto(F.media(ptax,"2025-01-06"),6);
assert.equal(F.media(ptax,"2025-09-30"),null);
assert.equal(F.media({...ptax,v:[5,0,7,8]},"2025-01-06"),null);
const metade=Math.floor(dados.empresas.length/2);
const grupos=F.listas(dados.empresas,dados.empresas.slice(0,metade).flatMap(e=>e.tickers),()=>true);
assert.equal(grupos.carteira.length,metade);
assert.equal(grupos.favoritos.length,dados.empresas.length-metade);
const todas=Object.values(grupos).flat();
assert.equal(new Set(todas.map(x=>x.e.cnpj)).size,dados.empresas.length);
let n=0,semMargem=0;
for(const {e} of todas) {
  const r=itr.empresas[e.ticker];
  if(!r) continue;
  const taxas=[r.antes,r.fim].map(fim=>F.media(window.INDICES.ptax,fim));
  for(const chave of ["receita","lucro_liquido","margem"]) {
    const br=F.metrica(r,chave),us=F.metrica(r,chave,taxas);
    if(chave==="margem") {
      assert.deepEqual(br,us);
      if(r.receita?.some(v=>v<=0)) {
        assert.equal(br.mudanca,null);
        semMargem++;
      }
    } else if(r[chave]) {
      perto(br.atual,r[chave][1]);
      if(taxas[1]) perto(us.atual,br.atual/taxas[1]);
      else assert.equal(us.atual,null);
    }
    n+=2;
  }
}
console.log(n,"combinações, empresas sem margem por receita não positiva",semMargem);
