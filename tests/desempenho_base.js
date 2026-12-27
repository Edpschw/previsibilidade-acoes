// Invariantes sobre os papéis de hoje. Não fixa a quantidade de empresas do índice.
// Os índices são descompactados aqui de forma independente do código da interface.
const assert = require("node:assert/strict");
global.window = {};
for (const nome of ["metricas", "impostos", "referencias", "carteira", "desempenho", "data/historico/_indices", "data/historico/_ibov", "data/empresas"]) {
  require("../" + nome + ".js");
}
const {RealTermsCarteira:C, RealTermsDesempenho:D, INDICES:I, DADOS:dados} = window;
function mapa(serie) {
  if (!serie) return new Map();
  let dia = Date.parse(serie.d0);
  const datas = [serie.d0,...serie.dd.map(n => new Date(dia += n*86400000).toISOString().slice(0,10))];
  return new Map(datas.map((d,i) => [d,(serie.i || serie.v)[i]]));
}
const ibov = mapa(window.IBOV);
const cdi = mapa(I.cdi), ptax = mapa(I.ptax);
let casos = 0;
for (const {ticker} of dados.empresas) {
  require("../data/historico/" + ticker + ".js");
  const s = C.decodificar(window.HIST[ticker]);
  const i = Math.max(0, s.datas.length - 252);
  const lancs = [{tipo:"compra", data:s.datas[i], preco:s.precos[i], ticker, quantidade:10, custos:0}];
  for (const usd of [false,true]) {
    const {diaria,carteira,semTaxa} = C.consolidar(lancs,{[ticker]:s},I,usd);
    if (semTaxa) {
      assert.ok(usd && !ptax.get(semTaxa),ticker+" PTAX");
      continue;
    }
    const dia=C.impactos(diaria,()=>"Setor");
    const ultimo=D.periodo(diaria,{modo:"livre",inicio:diaria.datas.at(-1),fim:diaria.datas.at(-1)},I,usd);
    assert.ok(dia && Math.abs(dia.resultado-ultimo.ganho)<1e-7,ticker+" · impacto");
    assert.ok(Math.abs(dia.retorno-ultimo.retorno)<1e-7,ticker+" · retorno diário");
    assert.equal(dia.ativos[0].peso,1);
    for (const modo of ["inicio","1m","3m","ano","12m"]) {
      const p = D.periodo(diaria,{modo},I,usd);
      const perto = (v,esperado) => assert.ok(Number.isFinite(v) && Math.abs(v-esperado)<1e-7,
        [ticker,modo,usd?"US$":"R$",v,esperado].join(" "));
      perto(p.saldo,carteira.total.valor);
      perto(p.retorno,p.meses.reduce((f,m)=>f*(1+m.retorno),1)-1);
      perto(p.ganho,p.meses.reduce((v,m)=>v+m.ganho,0));
      if (cdi.get(p.base) && cdi.get(p.fim)) {
        const fator = cdi.get(p.fim) / cdi.get(p.base);
        perto(p.cdi, fator*(usd ? ptax.get(p.base) / ptax.get(p.fim) : 1) - 1);
        perto(p.cdi,p.referencia.at(-1));
      } else {
        assert.equal(p.cdi,null);
      }
      D.compararIbov(p,window.IBOV,I,usd);
      if (ibov.has(p.base) && ibov.has(p.fim)) {
        const fator = ibov.get(p.fim) / ibov.get(p.base);
        perto(p.indice,fator*(usd ? ptax.get(p.base)/ptax.get(p.fim) : 1)-1);
        perto(p.diferenca,p.retorno-p.indice);
        if (!p.incompleto) perto(p.indice,p.referencia.at(-1));
      } else assert.equal(p.indice,null);
      casos++;
    }
  }
}
assert.ok(casos > 0);
console.log("ok · " + casos + " combinações de ativo, período e moeda");
