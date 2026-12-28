/* A saúde descreve a carteira consolidada. Não altera os saldos nem cria eventos. */
(function(){
  "use strict";
  function apurar(r,agenda,referencia){
    const cart=r.calculo.carteira;
    const avisos=new Map();
    for(const a of cart.avisos){
      if(["defasado","historicoEncerrado","pendente","sem_historico"].includes(a.tipo))
        avisos.set(a.t,a.tipo);
    }
    const cotacoes=[],custos=[];
    const proventos=window.RealTermsAgendaCarteira.apurar(cart,r.series,agenda);
    const semFonte=new Set(proventos.semFonte);
    for(const p of r.posicoes){
      if(p.g!=="caixa"&&p.custo==null)custos.push(p);
      if(p.fonte==="manual"||(!p.t&&p.g!=="tesouro"))continue;
      const motivo=avisos.get(p.t);
      const bolsa=["acoes","fii","etf","fiagro","bdr"].includes(p.g);
      if(!p.cotado||motivo||!p.dia||(bolsa&&p.dia<referencia))
        cotacoes.push({p,motivo:motivo||(!p.cotado?"saldo":"defasado")});
      if(bolsa&&!p.cotado)semFonte.add(p.t||p.nome);
      avisos.delete(p.t);
    }
    // Uma compra posterior ao último preço ainda não entrou nas posições.
    for(const [t,motivo] of avisos)if(motivo==="pendente"){
      cotacoes.push({p:{nome:t,t,dia:r.series[t]?.datas.at(-1)},motivo});
    }
    return {cotacoes,custos,pendentes:proventos.pendentes,semFonte:[...semFonte]};
  }

  function cobertura(r,ano){
    const linhas=new Map(ano?.linhas.map(x=>[x.p.chave,x]));
    const fora=[];
    let valor=0;
    for(const p of r.posicoes){
      const x=linhas.get(p.chave);
      if(!x||x.parcial||!Number.isFinite(x.pct)||!Number.isFinite(x.ganho))fora.push(p);
      else if(Number.isFinite(p.valor))valor+=p.valor;
    }
    return {fora,valor,fracao:r.total>0&&!r.incertos?valor/r.total:null};
  }

  function montar(c,r,op){
    const {X,din,qtd,nomeProvento}=op,{L,esc}=X;
    const {custos,cotacoes,pendentes,semFonte}=apurar(r,
      Object.values(window.AGENDA?.empresas||{}).flat(),window.DADOS?.cotacoes_em);
    const {comparadas,divergencias}=r.conferencia;
    const motivos=window.RealTermsAgendaCarteira.motivos(L);
    const porUnidade=new Intl.NumberFormat(X.locale(),{minimumFractionDigits:2,maximumFractionDigits:8});
    const semDados=L("Sem dados","No data");
    const rotulo=p=>p.codigo&&!p.nome.includes(p.codigo)?p.nome+" · "+p.codigo:p.nome;
    const linha=(nome,nota)=>'<li><strong>'+esc(nome)+'</strong><span>'+esc(nota)+'</span></li>';
    const lista=itens=>itens.length?'<ul tabindex="0">'+itens.join("")+'</ul>':"";
    const data=d=>d?X.data(d):"";
    const movimentos='<a href="#/movimentacoes">'+L("Revisar movimentações","Review activity")+'</a>';
    const importar='<button type="button" class="link" data-acao="csv">'+L("Importar extrato da B3","Import B3 statement")+'</button>';
    const secoes=[
      {titulo:L("Divergências B3","B3 discrepancies"),valor:comparadas?divergencias.length:null,
        vazio:L("A comparar","Not compared"),
        abrir:()=> (comparadas?
          '<p>'+L("Ativos comparados","Holdings compared")+' · '+comparadas+'. '+
          L("Em caso de diferença, vale a quantidade do extrato aprovado na data indicada.","If quantities differ, the approved statement takes precedence on the date shown.")+'</p>'+
          lista(divergencias.map(x=>linha(x.nome,data(x.dia)+" · B3 "+qtd(x.extrato)+L(" · Lançamentos "," · Entries ")+qtd(x.lancamentos))))+movimentos:
          '<p>'+L("A comparação exige um saldo da B3 e lançamentos do mesmo ativo até a data do saldo.","Comparison requires a B3 balance and entries for the same holding through that date.")+'</p>'+importar)},
      {titulo:L("Cotações em atraso","Missing or stale prices"),valor:cotacoes.length,
        abrir:()=>'<p>'+L("A referência é o último fechamento disponível. Saldos manuais e renda fixa privada ficam fora desta verificação.",
          "Prices are checked against the latest available close. Manual balances and private fixed income are excluded.")+'</p>'+
          lista(cotacoes.map(({p,motivo})=>{
            const texto=motivo==="pendente"?L("Operação após o último preço","Trade after last price"):
              motivo==="historicoEncerrado"?L("Histórico encerrado","Price history ended"):
              !p.cotado||!p.dia?L("Sem cotação","No quote"):L("Última cotação","Last quote");
            let referencia="";
            if(p.dia&&(p.cotado||motivo==="pendente"))referencia=" · "+data(p.dia);
            else if(p.dia&&p.fonte==="anual")referencia=L(" · Extrato de "," · Statement dated ")+data(p.dia);
            return linha(rotulo(p),texto+referencia);
          }))+movimentos},
      {titulo:L("Custos desconhecidos","Unknown costs"),valor:custos.length,
        abrir:()=>'<p>'+L("Confira o custo de aquisição nas operações e nos extratos. O saldo inicial sozinho não informa o custo.",
          "Review purchase costs in trades and statements. An opening balance alone does not establish cost.")+'</p>'+
          lista(custos.map(p=>linha(rotulo(p),p.valor==null?semDados:din(p.valor)+L(" de saldo"," balance"))))+movimentos},
      {titulo:L("Proventos a conferir","Payouts to review"),valor:pendentes.length||(!window.AGENDA||semFonte.length?null:0),
        vazio:L("Incompleto","Incomplete"),
        abrir:()=>'<p>'+L("A agenda verifica datas e valores dos direitos, inclusive após uma venda. Confira os créditos no extrato de movimentação.",
          "The calendar checks payout dates and amounts, including after a sale. Verify deposits on your activity statement.")+'</p>'+
          lista(pendentes.map(x=>linha(x.t+" · "+nomeProvento(x.tipo)+
            (Number.isFinite(x.porAcao)?" · R$ "+porUnidade.format(x.porAcao)+L(" por unidade"," per unit"):""),L("Data-com ","Record date ")+data(x.com)+" · "+motivos[x.motivo])))+
          (semFonte.length?'<p>'+L("Sem histórico de proventos para ","No payout history for ")+esc(semFonte.join(", "))+'</p>':"")+
          (!window.AGENDA?'<p>'+L("Agenda indisponível.","Calendar unavailable.")+'</p>':"")+importar}
    ];
    c.innerHTML='<div class="sau-topo"><h2>'+L("Saúde da carteira","Portfolio health")+'</h2>'+
      '<button type="button" class="sau-cobertura" aria-live="polite"></button></div>'+
      '<div class="sau-grupos">'+secoes.map(s=>'<button type="button"><span>'+s.titulo+'</span>'+
        '<b'+(s.valor>0?' class="sau-alerta"':'')+'>'+(s.valor??s.vazio)+'</b></button>').join("")+
      '</div><div class="sau-detalhe" hidden></div>';
    const detalhe=c.querySelector(".sau-detalhe");
    detalhe.id=c.closest(".cart-demo")?"saude-exemplo":"saude-detalhe";
    const botoes=[...c.querySelectorAll("button")];
    const botao=botoes[0];
    let aberto=null,explicarCobertura;
    detalhe.onclick=e=>{
      if(e.target.closest("[data-ver-ano]")){
        const alvo=c.parentElement.querySelector(".ren-ativos select");
        alvo?.focus({preventScroll:true});
        alvo?.scrollIntoView({block:"center"});
      }
    };
    function mostrar(b){
      aberto=b;
      botoes.forEach(x=>x.setAttribute("aria-expanded",String(x===b)));
      detalhe.hidden=!b;
      detalhe.innerHTML=b===botao?explicarCobertura():b?secoes[botoes.indexOf(b)-1].abrir():"";
    }
    botoes.forEach(b=>{
      b.setAttribute("aria-expanded","false");
      b.setAttribute("aria-controls",detalhe.id);
      b.onclick=()=>{
        mostrar(aberto===b?null:b);
        if(aberto&&detalhe.getBoundingClientRect().top>window.innerHeight-140)
          c.scrollIntoView({block:"start"});
      };
    });
    return ano=>{
      const {fora,fracao,valor}=cobertura(r,ano);
      const anoTexto=ano?.ano||op.hoje.slice(0,4);
      const percentual=fracao==null?L("Indeterminada","Unknown"):
        fracao>0&&fracao<.0005?L("Menos de 0,1%","Under 0.1%"):
        fracao<1&&fracao>=.9995?L("Mais de 99,9%","Over 99.9%"):X.pct(fracao,1);
      botao.innerHTML='<span>'+L("Patrimônio com retorno apurado em ","Value with measured return in ")+anoTexto+'</span><b>'+percentual+'</b>';
      explicarCobertura=()=>'<p>'+(fracao==null?
        L("O cálculo exige patrimônio positivo e valor conhecido para todas as posições.","Coverage requires a positive total and known values for all holdings."):
        din(valor)+L(" de "," of ")+din(r.total)+". ")+
        L(" Conta o saldo atual dos ativos com ganho e retorno percentual completos no ano selecionado. Posições encerradas ficam fora do cálculo.",
          " Coverage uses current balances with both gain and percentage return available for the selected year. Closed positions are excluded.")+'</p>'+
        (fora.length?'<p>'+L("Sem retorno completo","Without a complete return")+'</p>'+lista(fora.map(p=>linha(rotulo(p),p.valor==null?semDados:din(p.valor)))):"")+
        (ano?'<button type="button" class="link" data-ver-ano>'+L("Ver rendimento por ativo","View gain by holding")+'</button>':"");
      if(aberto===botao)mostrar(botao);
    };
  }
  window.RealTermsSaude={apurar,cobertura,montar};
})();
