const assert=require("node:assert/strict");
global.window={};
for(const arq of ["impostos","referencias","data/historico/_indices","data/historico/_mundo",
  "mundo-carteira","catalogo-carteira","carteira","importacao","excel-b3","data/historico/_usd_eua",
  "data/historico/_usd_etfusa","data/historico/_usd_cripto"]) require("../"+arq);
const C=window.RealTermsCarteira,M=window.RealTermsMundo,I=window.INDICES;
const conhecidos={},lista=[];
window.RealTermsCatalogo.incluir(conhecidos,lista);
assert.equal(M.resolver("BTC-USD"),"BTCUSD");
assert.equal(M.resolver("ETH"),"ETHUSD");
assert.equal(M.resolver("AAPL"),"USAAPL");
assert.equal(M.resolver("AAPL34"),"AAPL34");
assert.equal(M.resolver("VOO"),"USVOO");
assert.equal(M.resolver("BRK-B"),"USBRKB");
const indices={ptax:{d0:"2025-01-03",dd:[3],v:[5,6]}};
assert.deepEqual(M.taxa(indices,"2025-01-04"),{valor:5,dia:"2025-01-03"});
assert.equal(M.taxa(indices,"2025-01-02"),null);
assert.equal(M.taxa(indices,"2025-01-12"),null);
const csv=C.lerCsv("data;tipo;ticker;quantidade;preco;custos;moeda\n04/01/2025;compra;BTC;0,001;50000;0,25;USD").itens[0];
assert.equal(csv.moeda,"USD");
const x=M.emReais({...csv.x,ticker:M.resolver(csv.x.ticker)},indices);
assert.equal(x.preco,250000);
assert.equal(x.custos,1.25);
assert.equal(M.emReais({...x,ticker:"PETR4"},indices),null);
assert.equal(C.problema({...x,quantidade:1e-7},conhecidos),"fracao");
const modelo=(t,d0,dd,p0,dp)=>M.converter({t,d0,dd,p0,dp,esc:1,pv:null,ev:[]},indices,C);
const ativo=modelo("USAAPL","2025-01-03",[3],100,[10]);
const cripto=modelo("BTCUSD","2025-01-04",[1,1],50000,[1000,2000]);
const itens=[{...x,ticker:"USAAPL",data:"2025-01-03",preco:500,quantidade:0.5,custos:0},x];
const series={USAAPL:ativo,BTCUSD:cripto};
const usd=C.consolidar(itens,series,indices,true),brl=C.consolidar(itens,series,indices,false);
assert.deepEqual(usd.diaria.valor,[50,100,101,108]);
assert.deepEqual(brl.diaria.valor,[250,500,505,648]);
assert.equal(usd.carteira.total.valor,108);
assert.equal(brl.carteira.total.valor,648);
assert(usd.carteira.total.parcial);
assert.equal(window.RealTermsExcel.comparar({saldos:new Map()},"2025-01-06",itens,series,conhecidos,"2025-01-06").length,0);
const excesso=C.posicao(cripto,[x,{...x,tipo:"venda",quantidade:0.001001}],{recusarExcesso:true});
assert.equal(excesso.avisos[0].tipo,"venda_maior");
const resto=C.posicao(cripto,[x,{...x,tipo:"venda",quantidade:0.000999}]);
assert(resto.aberta);
(async()=>{
 for(const {t,e} of lista){
   assert(/^[A-Z0-9]{4,8}$/.test(t));
   const s=await C.carregarSerie(t);
   assert(s.datas.length>0&&s.datas.every((d,i)=>!i||s.datas[i-1]<d));
   assert(s.dolares.every(p=>Number.isFinite(p)&&p>0));
   const op={...x,ticker:t,data:s.datas[0],quantidade:0.000001,preco:s.precos[0]};
   assert.equal(C.problema(op,conhecidos,e.fim),"");
   const r=C.consolidar([op],{[t]:s},I,true);
   assert(r.diaria.valor.every(Number.isFinite)&&r.diaria.cota.every(Number.isFinite));
 }
 console.log("OK · exterior, cripto, frações, câmbio, CSV e carteira mista");
})().catch(e=>{console.error(e);process.exitCode=1;});
