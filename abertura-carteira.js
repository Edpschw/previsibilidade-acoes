/* Variação da carteira consolidada até a última marcação diária. */
(function(){
  "use strict";
  function variacoes(r,referencia){
    const {diaria:d,carteira,semTaxa}=r.calculo;
    const fim=d.datas.at(-1);
    if(!fim||semTaxa)return null;
    const posicoes=[...carteira.posicoes,...carteira.encerradas];
    const saldos=posicoes.flatMap(p=>p.lancamentos.filter(x=>x.tipo==="saldo"));
    // Um saldo importado no próprio fechamento ainda não tem variação.
    const iniciados=new Set(saldos.filter(x=>x.data===fim).map(x=>x.ticker));
    const soAbertura=iniciados.size>0&&d.ultimo.every(x=>iniciados.has(x.t));
    const incompleto=!!r.fixos||carteira.total.parcial||fim<referencia;
    function medir(inicio){
      const i=d.datas.findIndex(dia=>dia>=inicio);
      if(soAbertura&&!d.valor.slice(Math.max(0,i-1),-1).some(v=>v>0)&&
          !d.entradas.slice(i,-1).some(v=>v>0))return null;
      const p=window.RealTermsDesempenho.variacao(d,i,d.datas.length-1);
      if(!Number.isFinite(p.retorno)||!Number.isFinite(p.ganho))return null;
      const parcial=incompleto||saldos.some(x=>x.data>=inicio);
      return {ganho:Math.round(p.ganho*100)/100,retorno:p.retorno,parcial,
        desde:inicio<d.datas[0]?d.datas[0]:null};
    }
    const ano=medir(fim.slice(0,4)+"-01-01");
    // O painel anual arredonda por ativo. Preserve seus centavos quando a cobertura coincide.
    const anual=r.resultados.anos.find(x=>x.ano===fim.slice(0,4));
    if(ano&&!ano.parcial&&anual&&!anual.parcial&&!anual.linhas.some(x=>x.manual)){
      ano.ganho=anual.ganho;
    }
    return {fim,dia:medir(fim),mes:medir(fim.slice(0,7)+"-01"),ano};
  }

  function montar(alvo,X,r,formatos){
    const {L,esc}=X;
    const v=r?variacoes(r,X.D.cotacoes_em):null;
    const painel=document.createElement("section");
    painel.className="cart-variacao"+(r?"":" cart-pulso");
    const periodos=[[L("No dia","Day"),v?.dia],[L("No mês","Month to date"),v?.mes],[L("No ano","Year to date"),v?.ano]];
    const linhas=periodos.map(([rotulo,item])=>{
      const notas=[];
      if(item?.parcial)notas.push(L("Parcial","Partial"));
      if(item?.desde)notas.push(L("Desde ","Since ")+esc(X.data(item.desde)));
      const taxa=item&&Math.abs(item.retorno)<.00005?0:item?.retorno;
      return '<div><dt>'+rotulo+'</dt><dd>'+
        (item?'<strong class="'+formatos.classe(taxa*100)+'">'+formatos.pct(taxa)+'</strong>'+
          '<span>'+formatos.sinal(item.ganho,formatos.din)+'</span>':'<strong>—</strong>')+
        (notas.length?'<small>'+notas.join(" · ")+'</small>':'')+'</dd></div>';
    }).join("");
    const notas=[];
    if(!r)notas.push(L("Adicione investimentos para acompanhar a variação em dinheiro e em percentual.",
      "Add investments to track gains and losses in money and percentage terms."));
    else{
      if(periodos.some(([,p])=>p?.parcial))notas.push(L("O resultado parcial usa apenas as cotações disponíveis. Saldos sem histórico diário ficam de fora.",
        "Partial returns use available prices and exclude balances without daily data."));
      if(periodos.some(([,p])=>!p))notas.push(L("O traço indica um período sem investimento ou sem histórico suficiente.",
        "A dash indicates no investment or insufficient history for the period."));
    }
    painel.innerHTML='<header><h2>'+L("Variação da carteira","Portfolio returns")+'</h2>'+
      (v?'<span>'+L("Até ","Through ")+esc(X.data(v.fim))+'</span>':'')+'</header>'+
      '<dl>'+linhas+'</dl>'+(notas.length?'<p>'+notas.join(" ")+'</p>':'');
    if(r)alvo.after(painel);
    else alvo.append(painel);
  }
  window.RealTermsAbertura={montar,variacoes};
})();
