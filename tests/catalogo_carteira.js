const assert=require("node:assert/strict");
global.window={};
for(const arq of ["impostos","referencias","carteira","importacao","excel-b3","data/historico/_catalogo","catalogo-carteira"]) require("../"+arq);
const C=window.RealTermsCarteira,K=window.RealTermsCatalogo,base=window.CATALOGO_B3;
const conhecidos={PETR4:{nome:"Empresa"},MXRF11:{fii:true}},lista=[];
K.incluir(conhecidos,lista);
assert.equal(conhecidos.PETR4.catalogo,undefined);
assert.equal(conhecidos.MXRF11.fii,true);
assert.equal(conhecidos.AAPL34.grupo,"bdr");
assert.equal(conhecidos.WRLD11.grupo,"etf");
assert.equal(conhecidos.HGLG11.grupo,"fii");
assert.equal(conhecidos.SNAG11.grupo,"fiagro");
assert(window.RealTermsExcel.abaCustodia("Posição - BDRs"));
for(const letra of Object.keys(base.versoes)){
  require("../data/historico/_cot_"+letra);
  const bloco=window["COT_B3_"+letra];
  for(const [t,h] of Object.entries(bloco)){
    const s=C.decodificar(h);
    assert.equal(t[0],letra);
    assert.equal(h.pv,null);
    assert.equal(s.datas.at(-1),base.ativos[t][3]);
    assert.equal(s.precos.length,s.datas.length);
    assert(s.precos.every(p=>p>0&&Number.isFinite(p)));
    assert(s.datas.every((d,i)=>!i||s.datas[i-1]<d));
  }
}
for(const t of Object.keys(base.ativos)) assert(window["COT_B3_"+t[0]][t]);
(async()=>{
  const s=await C.carregarSerie("AAPL34");
  const x={ticker:s.t,tipo:"compra",data:s.datas.at(-1),quantidade:2,preco:12,custos:1};
  const series={AAPL34:s};
  const c=C.consolidar([x],series,null,false);
  assert(c.carteira.total.parcial);
  assert(c.carteira.avisos.some(a=>a.tipo==="soPreco"));
  assert.equal(c.carteira.total.valor,s.precos.at(-1)*2);
  const prever=data=>window.RealTermsImportacao.prever([{linha:2,x:{...x,data}}],[],series,new Set(),v=>C.problema(v,conhecidos,base.fim),5000);
  assert.equal(prever(x.data).bons.length,1);
  assert.equal(prever("2023-01-01").linhas[0].erro,"serieExtra");
  console.log("OK · histórico por classe, prioridade de fontes, preço parcial e data sem negociação");
})().catch(e=>{console.error(e);process.exitCode=1;});
