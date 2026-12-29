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

// Posição fora do encerramento anual. O fechamento repete o total da curva
// embora as linhas não tenham valor de fechamento.
const privada=aba("Renda Fixa",
  ["Produto","Instituição","Código","Quantidade","Valor Atualizado MTM","Valor Atualizado CURVA","Valor Atualizado FECHAMENTO"],
  ["CDB","Instituição fictícia","CDBTESTE",1,"-",110.23,"-"],
  ["LCI","Instituição fictícia","LCITESTE",2,"-",120.34,"-"],
  [],[,,,,,"Total","Total"],[,,,,,230.57,230.57]);
const mista=[{...etf,nome:"ETF"},privada,{...td,nome:"Tesouro Direto"}];
for(const a of mista)assert.equal(window.RealTermsExcel.identificar(a.linhas),"posicao");
assert(!A.reconhecer(mista.map(a=>a.nome),"posicao.xlsx"));
const foto=A.extrairPosicao(mista);
assert.equal(foto.abas,3);
assert.equal(foto.ignoradas,0);
assert.equal(foto.dia,null);
assert.equal(foto.saldos.get("TEST11"),5);
assert.deepEqual(A.totais(foto.grupos),{patrimonio:173057,renda:0,n:4});
assert.equal(foto.grupos.tesouro[0].qtd,.5);
assert.equal(foto.grupos.fixa[0].valor,12034);
assert(!JSON.stringify(foto).includes("Instituição fictícia"));
assert(!JSON.stringify(foto).includes("conta-ficticia"));
const faltante=aba("Notas",["Informativo"]);
assert.deepEqual(A.extrairPosicao([privada,faltante]).omitidas,["Notas"]);
const fechamento=aba("Renda Fixa",privada.linhas[0][1],
  ["CDB","Teste","EXEMPLO",.1,"-","-",54.32],[,,,,,,"Total"],[,,,,,,54.32]);
assert.equal(A.extrairPosicao([fechamento]).grupos.fixa[0].valor,5432);
for(const coluna of [5,6]){
  const conflito=structuredClone(privada);
  conflito.linhas.at(-1)[1][coluna]=230.56;
  assert.throws(()=>A.extrairPosicao([conflito]),/subtotal/);
}
assert.throws(()=>A.extrairPosicao([etf,{...privada,formula:true}]),/formula/);
assert.throws(()=>A.extrairPosicao([...mista,td]),/duplicada/);
const datada=aba("Tesouro Direto",[...td.linhas[0][1],"Data da posição"],[...td.linhas[1][1],"10/02/2026"]);
assert.equal(A.extrairPosicao([datada]).dia,"2026-02-10");
const outraData=aba("ETF",[...cab,"Data-base"],[...etf.linhas[1][1],"11/02/2026"]);
assert.throws(()=>A.extrairPosicao([datada,outraData]),/data/);
const posicoes=A.atualizarPosicao({},"2026-02-10",foto.grupos);
assert.deepEqual(A.atualizarPosicao(posicoes,"2026-02-10",foto.grupos),posicoes);
assert.throws(()=>A.atualizarPosicao(posicoes,"2026-02-09",foto.grupos),/data/);
const parcial=A.atualizarPosicao(posicoes,"2026-03-01",{fixa:grupos.fixa});
assert.equal(parcial.etf.dia,"2026-02-10");
assert.equal(parcial.fixa.dia,"2026-03-01");
assert.equal(window.RealTermsPatrimonio.conferir({bens:[],posicoes}).posicoes,posicoes);
assert.throws(()=>window.RealTermsPatrimonio.conferir({bens:[],posicoes:{proventos:posicoes.etf}}));
console.log("OK · posição com ETF, renda fixa, Tesouro, data, subtotais paralelos e reimportação");
