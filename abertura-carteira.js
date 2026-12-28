/* Abertura da carteira com a mesma escala e animação do Resumo diário. */
(function(){
  "use strict";
  function montar(entrada,X,atalhos){
    const {L,esc}=X;
    const diario=window.RealTermsDiario;
    const titulo=entrada.querySelector("h1");
    const texto=entrada.querySelector("p");
    const lado=document.createElement("div");
    lado.className="rt-abertura";
    const frase=document.createElement("p");
    frase.className="rt-pergunta";
    const painel=document.createElement("div");
    painel.className="rd cart-pulso";
    entrada.classList.add("rt-capa");
    entrada.replaceChildren(lado,painel);
    lado.append(titulo,frase,texto,atalhos);
    window.RealTermsPalco.decodificar(titulo,L("CARTEIRA","PORTFOLIO"));
    function quadro(linhas,nome,legenda,dia,formatar,destino){
      const p=diario.panorama(linhas);
      const contador=(t,n)=>'<span>'+t+' <b>'+n+'</b></span>';
      painel.innerHTML='<div class="rd-topo"><a href="#/'+destino+'">'+nome+' ↗</a><span>'+esc(X.data(dia))+'</span></div>'+
        diario.distribuicao(linhas,p,formatar,esc,legenda,formatar(0))+
        '<div class="rd-qtd">'+contador(L("Altas","Up"),p.altas.length)+contador(L("Estáveis","Flat"),p.iguais)+contador(L("Quedas","Down"),p.baixas.length)+'</div>';
    }
    function mercado(){
      frase.textContent=L("Como seus investimentos estão rendendo?","How are your investments performing?");
      texto.textContent=L("Traga seu extrato da B3 ou um CSV. Confira os dados e aprove o que quer salvar.","Choose a B3 statement or CSV. Review the data and approve what to save.");
      const f=window.DESTAQUES?.fechamento;
      if(!f?.data||f.data!==X.D.cotacoes_em||window.DESTAQUES.base!==X.D.gerado_em)return;
      const linhas=X.EMPRESAS.map(({ticker:tk})=>({tk,variacao:f.variacoes?.[tk]?.[X.estado.moeda]}));
      quadro(linhas,L("Resumo do mercado","Market recap"),L("Variação por ação","Daily move by stock")+" · "+X.estado.moeda.toUpperCase(),f.data,
        v=>(v>0?"+":"")+X.pct(v,2),"resumo");
    }
    function pessoal(d,parcial){
      frase.textContent=L("Patrimônio em ativos cotados","Quoted holdings");
      texto.textContent=L("Conferindo os fechamentos…","Checking closing prices…");
      painel.replaceChildren();
      if(!d?.datas.length){
        texto.textContent=L("Aguardando cotações para o período.","Waiting for prices for this period.");return;
      }
      const saldo=d.valor.at(-1);
      const moeda=X.estado.moeda==="usd"?"US$":"R$";
      frase.textContent=moeda+" "+X.nf(2).format(saldo);
      texto.textContent=(d.saldoInicial?L("Posição da B3","B3 snapshot"):L("Carteira de operações","Trade portfolio"))+" · "+X.data(d.datas.at(-1))+
        (parcial?L(" · Cobertura parcial"," · Partial coverage"):"");
      if(d.datas.length<2)return;
      const anterior=d.valor.at(-2)+d.entradas.at(-1);
      if(!(anterior>0))return;
      const linhas=d.ultimo.map(x=>({tk:x.t,variacao:x.ganho/anterior}));
      quadro(linhas,L("Resultado do último dia","Latest daily result"),L("Contribuição por ativo em pontos percentuais","Contribution by holding in percentage points"),d.datas.at(-1),
        v=>(v>0?"+":"")+X.nf(2).format(v*100),"desempenho");
    }
    mercado();
    function anual(ano,t){
      frase.textContent=t.n?"R$ "+X.nf(2).format(t.patrimonio/100):L("Proventos recebidos","Payouts received");
      texto.textContent=L("Consolidado da B3 de ","B3 annual statement ")+ano+L(" · Valores históricos em reais"," · Historical BRL values");
    }
    return {pessoal,anual};
  }
  window.RealTermsAbertura={montar};
})();
