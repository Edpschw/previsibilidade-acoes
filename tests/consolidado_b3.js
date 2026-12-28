// Consolidado anual sintético. Nenhuma cotação ou conta real é necessária.
const assert=require("node:assert/strict");
global.window={};
for(const n of ["carteira","excel-b3","consolidado-b3","patrimonio"])require("../"+n);
const A=window.RealTermsConsolidado;
function aba(nome,cab,...linhas){
  return {nome,linhas:[cab,...linhas].map((r,i)=>[i+1,r])};
}
const cab=["Produto","Instituição","Conta","Código de Negociação","Quantidade","Valor Atualizado"];
const acoes=aba("Posição - Ações",cab,
  ["Exemplo","Teste","conta-ficticia","TEST3",10,"100,01"],
  ["Exemplo","Teste","outra-conta","TEST3",10,100.01],
  [],[,,,,,"Total"],[,,,,,200.02]);
const etf=aba("Posição - ETF",cab,["ETF","Teste","conta-ficticia","TEST11",5,500]);
const rf=aba("Posição - Renda Fixa",
  ["Produto","Emissor","Código","Indexador","Data de Emissão","Vencimento","Quantidade","Valor Atualizado MTM","Valor Atualizado CURVA"],
  ["CDB","Banco Exemplo","XYZ","CDI","01/02/2024","02/01/2027",1,"-",300],
  ["Debênture","Emissor","ABC","IPCA",45658,"01/01/2030",2,250,280],
  [,,,,,,,"Total","Total"],[,,,,,,,250,580]);
const td=aba("Posição - Tesouro Direto",
  ["Produto","Código ISIN","Indexador","Vencimento","Quantidade","Valor Aplicado","Valor bruto","Valor líquido","Valor Atualizado"],
  ["Tesouro exemplo","XYZ","Selic","01/03/2027","0,5",800,1000,940,1000],[,,,,,,,,"Total"],[,,,,,,,,1000]);
const pv=aba("Proventos Recebidos",["Produto","Tipo de Evento","Valor líquido"],
  ["Exemplo","Dividendo",10.15],["Exemplo","JCP",4.95],[,,"Total"],[,,15.1]);
const abas=[acoes,etf,rf,td,pv];
const nomes=abas.map(a=>a.nome);
assert(A.reconhecer(nomes,"renomeado.xlsx"));
assert(!A.reconhecer(nomes.slice(0,4),"posicao-2025.xlsx"));
assert(A.reconhecer(nomes.slice(0,4),"relatorio-consolidado-anual-2025.xlsx"));
assert(A.reconhecer([acoes.nome],"Relatório Consolidado Anual 2025.xlsx"));
const {grupos,ano,ignoradas}=A.extrair(abas,"relatorio-consolidado-anual-2025.xlsx");
assert.equal(ano,"2025");
assert.deepEqual(ignoradas,[]);
assert.equal(Object.keys(grupos).length,5);
assert.deepEqual(A.totais(grupos),{patrimonio:225002,renda:1510,n:6});
assert.equal(grupos.fixa[0].vencimento,"2027-01-02");
assert.equal(grupos.fixa[1].emissao,"2025-01-01");
assert.equal(grupos.fixa[0].emissor,"Banco Exemplo");
assert.equal(grupos.fixa[1].indexador,"IPCA");
assert.equal(grupos.tesouro[0].bruto,100000);
assert.equal(grupos.tesouro[0].liquido,94000);
assert.equal(grupos.tesouro[0].qtd,.5);
assert.deepEqual(A.valorizacao(grupos.tesouro[0]),{
  base:80000,ganho:20000,pct:.25,liquida:{ganho:14000,pct:.175}
});
assert.equal(A.valorizacao(grupos.fixa[0]),null);
assert.deepEqual(A.valorizacao({...grupos.fixa[0],custoManual:40000}),{
  base:40000,ganho:-10000,pct:-.25,liquida:null
});
const comCusto=structuredClone(grupos);
comCusto.etf[0].custoManual=40000;
const salvo=A.atualizar({},ano,comCusto);
assert.equal(A.atualizar(salvo,ano,grupos)[ano].etf[0].custoManual,40000);
const diferente=[{...grupos.etf[0],qtd:7}];
assert.equal(A.atualizar(salvo,ano,{etf:diferente})[ano].etf[0].custoManual,undefined);
assert.ok(A.atualizar(salvo,ano,{etf:[...grupos.etf,...grupos.etf]})[ano].etf.every(x=>x.custoManual===undefined));
assert.ok(grupos.proventos.every(x=>!("data" in x)));
assert.ok(!JSON.stringify(grupos).includes("conta-ficticia"));
const base=A.atualizar({},ano,grupos);
assert.deepEqual(A.atualizar(base,ano,grupos),base);
const outra=A.atualizar(base,"2024",{tesouro:grupos.tesouro});
assert.equal(A.totais(outra[2024]).patrimonio,100000);
const alterada=A.atualizar(outra,ano,{fixa:[grupos.fixa[1]]});
assert.equal(A.totais(alterada[ano]).patrimonio,195002);
assert.deepEqual(alterada[2024],outra[2024]);
assert.equal(window.RealTermsPatrimonio.conferir({anuais:alterada,bens:[]}).anuais,alterada);
assert.throws(()=>A.atualizar(base,"2025",{}));
assert.throws(()=>A.extrair([...abas,rf],"2025"),/duplicada/);
assert.throws(()=>A.extrair([{...pv,formula:true}],"2025"),/formula/);
const errado=structuredClone(td);
errado.linhas.at(-1)[1][8]=940;
assert.throws(()=>A.extrair([errado],"2025"),/subtotal/);
const copia=structuredClone(acoes);
copia.linhas[2]=copia.linhas[1];
assert.throws(()=>A.extrair([copia],"2025"),/duplicada/);
const vazio=A.extrair([pv,aba("Notas",["Aviso"])],"arquivo.xlsx");
assert.equal(vazio.ano,"");
assert.deepEqual(vazio.ignoradas,["Notas"]);
assert.equal(A.totais(vazio.grupos).patrimonio,0);
console.log("OK · cinco classes, valores alternativos, totais, revisão por ano e reimportação");
