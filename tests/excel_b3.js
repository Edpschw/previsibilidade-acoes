const assert=require("node:assert/strict");
global.window={};
for(const n of ["impostos","referencias","carteira","importacao","excel-b3"]) require("../"+n);
const B=window.RealTermsExcel,C=window.RealTermsCarteira,I=window.RealTermsImportacao;
const cab=["Data do Negócio","Tipo de Movimentação","Mercado","Prazo/Vencimento","Instituição","Código de Negociação","Quantidade","Preço","Valor"];
const exemplo=["05/01/2026","Compra","Mercado à Vista","-","Teste","PETR4",100,"R$ 32,10","3.210,00"];
const lote=(...linhas)=>B.converter([[1,cab],...linhas.map((r,i)=>[i+2,r])]);
const a=lote(exemplo)[0];
assert.deepEqual(a.x,{ticker:"PETR4",tipo:"compra",data:"2026-01-05",quantidade:100,preco:32.1,custos:null});
assert.equal(a.linha,2);
const outra=(i,v)=>exemplo.map((c,j)=>i===j?v:c);
assert.equal(lote(outra(0,46027))[0].x.data,"2026-01-05");
assert.equal(lote(outra(0,""))[0].x.data,"");
assert.equal(lote(outra(2,"Opções"))[0].falha,"mercado");
assert.equal(lote(outra(8,200))[0].falha,"total");
assert.equal(lote(outra(6,"1.000"))[0].x.quantidade,1000);
const frac=outra(2,"Mercado Fracionário");frac[5]="PETR4F";
assert.equal(lote(frac)[0].x.ticker,"PETR4");
assert.throws(()=>B.converter([[1,["Posição","Preço"]]]));
assert.throws(()=>B.converter([[1,cab.concat("Preço")],[2,exemplo]]));
const s={PETR4:{t:"PETR4",datas:["2026-01-05"],precos:[32],ev:[],pv:[]}};
const prever=(itens,antes=[])=>I.prever(itens,antes,s,new Set(),x=>C.problema(x,{PETR4:{}},"2026-01-06"),5000);
assert.equal(prever([a]).bons.length,0);
assert.equal(prever(lote(outra(8,200))).linhas[0].erro,"total");
a.x.custos=0;
assert.equal(prever([a]).bons.length,1);
assert.equal(prever([a],[{...a.x,custos:2}]).bons.length,0);
assert.equal(prever([a,a]).bons.length,1);
assert.equal(B.custo("0,01"),.01);
assert.ok(Number.isNaN(B.custo("1,123")));
console.log("OK · Excel B3, datas, custos, mercado e repetições");
const repeticao=lote(exemplo);
const anteriores=[{...a.x,custos:1.25}];
const pulada=prever(repeticao,anteriores).linhas[0];
assert.equal(pulada.repetida,true);
assert.equal(pulada.selecionada,false);
assert.equal(pulada.erro,"");
assert.equal(pulada.pendente,false);
const aceita=I.prever(repeticao,anteriores,s,new Set([2]),()=>"",5000);
assert.equal(aceita.linhas[0].erro,"ausente");
assert.equal(aceita.bons.length,0);
// Posição é fotografia de custódia. Não cria compra nem usa o preço de fechamento.
const col=["Produto","Instituição","Conta","Código de Negociação","Quantidade","Qtd. Disponível","Qtd. Indisponível"];
const pos=(...itens)=>B.posicoes([[1,col],...itens.map((x,i)=>[i+2,x])]);
const linha=(conta,q,t="PETR4")=>["Teste","Instituição",conta,t,q,2,1];
const foto=pos(linha(1,10),linha(2,7),linha(3,1,"HGLG11"));
assert.equal(foto.saldos.get("PETR4"),17);
assert.throws(()=>pos(linha(1,10),linha(1,10)),/duplicada/);
assert.throws(()=>pos(linha(1,"")),/saldo/);
assert.throws(()=>B.posicoes([[1,cab],[2,exemplo]]),/layout/);
assert.throws(()=>B.posicoes([[1,col.concat("Data da Posição")],[2,linha(1,10).concat("31/02/2026")]]),/data/);
const fim="2026-01-07",inicio="2026-01-05",meio="2026-01-06";
const mov=[{...a.x,quantidade:10,data:inicio},{...a.x,tipo:"venda",quantidade:3,data:meio},{...a.x,quantidade:2,data:fim}];
const series={PETR4:{...s.PETR4,datas:[inicio,meio,fim],precos:[30,15,16],ev:[[meio,2,"desdobramento"]]}};
const antes=JSON.stringify(mov);
const conferir=(d,ls=mov,f=foto)=>B.comparar(f,d,ls,series,{PETR4:{},HGLG11:{}},fim);
assert.equal(conferir(meio).find(x=>x.t==="PETR4").estado,"igual");
assert.equal(conferir(fim).find(x=>x.t==="PETR4").dif,2);
assert.equal(conferir(inicio).find(x=>x.t==="PETR4").dif,-7);
assert.equal(conferir(meio).find(x=>x.t==="HGLG11").estado,"soB3");
assert.equal(conferir(meio,mov,pos(linha(4,2,"FORA3"))).find(x=>x.t==="PETR4").estado,"soSite");
assert.equal(conferir(meio,mov,pos(linha(4,2,"FORA3"))).find(x=>x.t==="FORA3").estado,"fora");
assert.equal(conferir(meio,[mov[1]]).find(x=>x.t==="PETR4").estado,"parcial");
assert.equal(JSON.stringify(mov),antes);
assert.throws(()=>conferir("2026-01-08"),/data/);
assert.throws(()=>conferir(""),/data/);
assert.throws(()=>conferir(meio,mov,{...foto,dia:inicio}),/data/);
console.log("OK · posição por data, desdobramento, instituições, faltas e divergências");
// O relatório de Movimentação não cria crédito nem altera o histórico.
require("../agenda-carteira");
require("../proventos-b3");
const P=window.RealTermsProventosB3;
const cabMov=["Entrada/Saída","Data","Movimentação","Produto","Instituição","Quantidade","Preço unitário","Valor da Operação"];
const credito=(v,inst="A",evento="Dividendo",t="PETR4")=>["Credito","07/01/2026",evento,t+" - Teste",inst,10,"-",v];
const extrato=(...linhas)=>P.extrair([[1,cabMov],...linhas.map((l,i)=>[i+2,l])]);
const jcp="Juros Sobre Capital Próprio";
const rel=extrato(credito("1,25"),credito("R$ 2,10","B"),credito(8.25,"A",jcp),
  credito(2,"B","Rendimento","HGLG11"),credito(10,"A","Transferência - Liquidação"));
const ag={pagos:[{t:"PETR4",pag:fim,tipo:"dividendo",liquido:3.35,bruto:3.35},
  {t:"PETR4",pag:fim,tipo:"jcp",liquido:8.25,bruto:10},
  {t:"ITUB4",pag:fim,tipo:"dividendo",liquido:2,bruto:2}],
  semFonte:[],pendentes:[{t:"TEST3",com:inicio,pag:null,tipo:"dividendo",motivo:"semData"}]};
const cruza=(r,agenda=ag)=>P.comparar(r,agenda,inicio,fim,fim);
assert.equal(rel.ignoradas,1);
const res=cruza(rel);
assert.equal(res.linhas.filter(l=>l.estado==="igual").length,2);
assert.equal(res.linhas.find(l=>l.t==="HGLG11").estado,"arquivo");
assert.equal(res.linhas.find(l=>l.t==="ITUB4").estado,"carteira");
assert.equal(res.pendentes.length,1);
assert.equal(res.recebido,1360);
assert.equal(res.previsto,1360);
assert.equal(cruza(extrato(credito(10,"A",jcp))).linhas.find(l=>l.tipo==="jcp").estado,"bruto");
assert.equal(cruza(extrato(credito("3,34"))).linhas.find(l=>l.t==="PETR4"&&l.tipo==="dividendo").dif,-1);
assert.equal(cruza(extrato(credito(2),credito(2))).linhas.find(l=>l.recebido).estado,"repetida");
assert.equal(cruza(extrato(["Débito",...credito(3.35).slice(1)])).linhas.find(l=>l.t==="PETR4"&&l.tipo==="dividendo").estado,"debito");
assert.throws(()=>extrato(credito("")),/valor/);
assert.throws(()=>extrato(["Crédito","",...credito(2).slice(2)]),/data/);
assert.throws(()=>P.extrair([[1,cab],[2,exemplo]]),/layout/);
assert.throws(()=>P.comparar(rel,ag,fim,inicio,fim),/data/);
const passado=P.comparar(rel,ag,inicio,meio,fim);
assert.equal(passado.linhas.length,0);
const semData={...ag,pagos:[],pendentes:[{t:"PETR4",com:inicio,pag:fim,tipo:"dividendo",motivo:"estimada"}]};
assert.equal(cruza(extrato(credito(2)),semData).linhas[0].estado,"revisar");
assert.equal(cruza(extrato(credito(2)),semData).previsto,0);
console.log("OK · proventos, JCP bruto e líquido, débitos, parcelas e datas incertas");

assert.equal(B.identificar([[1,cab]]),"negociacao");
assert.equal(B.identificar([[1,["Relatório"]],[3,col]]),"posicao");
assert.equal(B.identificar([[1,cabMov]]),"movimentacao");
assert.equal(B.identificar([[1,["Produto","Quantidade"]]]),undefined);
assert.throws(()=>B.identificar([[1,cab],[2,cabMov]]),/ambiguo/);
console.log("OK · identificação de relatórios e rejeição de cabeçalhos mistos");

// Relatório consolidado com total financeiro vertical e abas de outras classes.
assert(B.abaCustodia("Posição - Ações"));
assert(B.abaCustodia("Posição - Fundo de Investimento"));
assert(B.abaCustodia("Ações"));
assert(B.abaCustodia("Posição - ETF"));
for(const aba of ["Posição - Renda Fixa","Posição - Tesouro Direto","Proventos Recebidos"]) assert(!B.abaCustodia(aba));
const planilha=[[1,[...col,"Valor Atualizado"]],[2,linha(1,12)],[3,[]],[4,[,,,,,,,"Total"]],[5,[,,,,,,,450]]];
assert.equal(B.posicoes(planilha).saldos.get("PETR4"),12);
assert.throws(()=>B.posicoes(planilha.slice(0,-1)),/saldo/);
assert.throws(()=>B.posicoes([...planilha.slice(0,-1),[5,["Outro",,,,,,,450]]]),/saldo/);
console.log("OK · posição consolidada, seleção de abas e total vertical");

const resumoB3=["Código de Negociação","Período (Inicial)","Período (Final)","Instituição","Quantidade (Compra)","Quantidade (Venda)","Quantidade (Líquida)","Preço Médio (Compra)","Preço Médio (Venda)"];
assert.equal(B.identificar([[1,resumoB3]]),"resumo");
assert.throws(()=>B.converter([[1,resumoB3],[2,["TEST3","01/01/2026","31/01/2026","Teste",10,3,7,20,21]]]),/layout/);
assert.throws(()=>B.identificar([[1,resumoB3],[2,cab]]),/ambiguo/);
const cabResumo=[1,resumoB3];
const venda=["TEST3F","05/01/2026","-","Instituição fictícia",0,20,-20,0,21.33];
const compra=["TEST3F",46027,"31/01/2026","Outra","1.000","20","980","R$ 20,30","21,33"];
const lerLinha=alteracoes=>B.lerResumo([cabResumo,[2,Object.assign([...venda],alteracoes)]]);
const linhasResumo=B.lerResumo([cabResumo,[2,venda],[3,[]],[4,resumoB3],[5,compra],[6,["Total"]]]);
assert.deepEqual(linhasResumo,[
  {linha:2,ticker:"TEST3F",inicio:"2026-01-05",fim:null,compras:0,vendas:20,liquida:-20,precoCompra:null,precoVenda:21.33},
  {linha:5,ticker:"TEST3F",inicio:"2026-01-05",fim:"2026-01-31",compras:1000,vendas:20,liquida:980,precoCompra:20.3,precoVenda:21.33}
]);
assert.equal(lerLinha({6:"-20",8:"-"})[0].precoVenda,null);
assert.equal(lerLinha({6:"-20",2:""})[0].fim,null);
assert.throws(()=>lerLinha({2:"03/01/2026"}),/data/);
assert.throws(()=>lerLinha({2:"31/02/2026"}),/data/);
assert.throws(()=>lerLinha({4:""}),/resumo/);
assert.throws(()=>lerLinha({5:-1}),/resumo/);
assert.throws(()=>lerLinha({8:"inválido"}),/resumo/);
assert.throws(()=>lerLinha({7:12}),/resumo/);
assert.throws(()=>lerLinha({5:20.1}),/resumo/);
assert.throws(()=>lerLinha({1:"-"}),/data/);
assert.throws(()=>lerLinha({6:20}),/liquida/);
assert.throws(()=>lerLinha({0:"<script>"}),/resumo/);
assert.throws(()=>B.lerResumo([[1,[...resumoB3,resumoB3[4]]],[2,venda]]),/ambiguo/);
assert.throws(()=>B.lerResumo([cabResumo]),/resumo/);
console.log("OK · resumo de negociações não gera operações");

// Histórico adicional da carteira. Nenhuma transação real é necessária.
require("../data/historico/_carteira.js");
const adicionais=C.extrasCarteira();
for(const t of ["BOVA11","IVVB11","AMER3","BHIA3","AZUL4","GOLL4"]){
  const h=adicionais[t];
  assert(h.extra);
  assert.equal(h.precos.length,h.datas.length);
  assert(h.precos.every(p=>p>0&&Number.isFinite(p)));
  assert(h.datas.every((d,i)=>i===0||d>h.datas[i-1]));
  assert.equal(C.problema({...a.x,ticker:t,data:h.datas.at(-1)},adicionais),"");
  assert.equal(C.problema({...a.x,ticker:t,data:"2018-01-01"},adicionais),"serieExtra");
}
for(const [antes,atual,q] of [["VVAR3","BHIA3",25],["VIIA3","BHIA3",25],["BTOW3","AMER3",100]]){
  const item=lote(outra(5,antes))[0];
  assert.equal(item.original,antes);
  assert.equal(item.x.ticker,atual);
  const compra={...item.x,data:"2021-03-01",quantidade:q,custos:0};
  const venda={...compra,tipo:"venda",data:"2024-12-02",quantidade:1};
  const p=C.posicao(adicionais[atual],[compra,venda],{recusarExcesso:true});
  assert.equal(p.avisos.length,0);
  assert.equal(p.qtd,0);
}
const antiga={...a.x,ticker:"GOLL4",data:"2024-06-03",custos:0};
assert(adicionais.GOLL4.datas.includes(antiga.data));
assert.equal(C.problema({...antiga,data:"2026-01-05"},adicionais),"serieExtra");
assert(C.consolidar([antiga],adicionais,null,false).carteira.avisos.some(x=>x.tipo==="historicoEncerrado"));
assert.equal(pos(linha(1,3,"BOVA11")).saldos.get("BOVA11"),3);
assert.equal(pos(linha(1,3,"VVAR3")).saldos.get("BHIA3"),3);
console.log("OK · ETFs, mudanças de código, grupamentos e séries encerradas");
