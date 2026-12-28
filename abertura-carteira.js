/* Panorama público apenas para a carteira vazia. */
(function(){
  "use strict";
  function montar(entrada,X){
    const {L,esc}=X;
    const diario=window.RealTermsDiario;
    const painel=document.createElement("div");
    painel.className="rd cart-pulso";
    const f=window.DESTAQUES?.fechamento;
    if(!f?.data||f.data!==X.D.cotacoes_em||window.DESTAQUES.base!==X.D.gerado_em)return;
    const linhas=X.EMPRESAS.map(({ticker:tk})=>({tk,variacao:f.variacoes?.[tk]?.[X.estado.moeda]}));
    const p=diario.panorama(linhas);
    const contador=(t,n)=>'<span>'+t+' <b>'+n+'</b></span>';
    const formatar=v=>(v>0?"+":"")+X.pct(v,2);
    const legenda=L("Variação por ação","Daily move by stock")+" · "+X.estado.moeda.toUpperCase();
    painel.innerHTML='<div class="rd-topo"><a href="#/resumo">'+L("Resumo do mercado","Market recap")+' ↗</a><span>'+esc(X.data(f.data))+'</span></div>'+
      diario.distribuicao(linhas,p,formatar,esc,legenda,formatar(0))+
      '<div class="rd-qtd">'+contador(L("Altas","Up"),p.altas.length)+contador(L("Estáveis","Flat"),p.iguais)+contador(L("Quedas","Down"),p.baixas.length)+'</div>';
    entrada.append(painel);
  }
  window.RealTermsAbertura={montar};
})();
