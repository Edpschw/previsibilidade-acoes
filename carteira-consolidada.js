/* Reconciliação por instrumento. Extratos e operações mantêm suas datas e origens. */
(function(){
  "use strict";
  const EPS=1e-6;
  const grupos={
    acoes:["Ações","Stocks"],etf:["ETFs","ETFs"],bdr:["BDRs","BDRs"],fiagro:["Fiagros","Fiagros"],fii:["FIIs","REITs"],
    fundos:["Fundos","Funds"],fixa:["Renda fixa privada","Private fixed income"],tesouro:["Tesouro Direto","Brazilian Treasury"],
    caixa:["Caixa","Cash"],previdencia:["Previdência","Pension plans"],outros:["Outros","Other"],
    exterior:["Exterior","International"],cripto:["Criptoativos","Crypto"]
  };
  const classeManual=["fixa","fundos","caixa","previdencia","outros"];
  const somar=(itens,k)=>itens.reduce((s,x)=>s+x[k],0);
  const norm=x=>window.RealTermsExcel.norm(x);
  const chaveCodigo=x=>"codigo:"+norm(x);
  const custoB3=x=>(x.aplicado>0?x.aplicado:x.custoManual>0?x.custoManual:null);
  function codigoTesouro(x,titulos){
    const nome=norm(x.produto);
    const tipo=nome.includes("selic")||nome.includes("lft")?"selic":
      nome.includes("renda+")?"renda":nome.includes("educa+")?"educa":
      /ipca|ntn-b/.test(nome)?(nome.includes("juros")?"ipca_juros":"ipca"):
      /prefixado|ltn|ntn-f/.test(nome)?(/juros|ntn-f/.test(nome)?"prefixado_juros":"prefixado"):"";
    const exatos=titulos.filter(t=>t.venc===x.vencimento&&
      [t.nome,t.curto].some(n=>norm(n)===nome));
    if(exatos.length===1)return exatos[0].t;
    const porTipo=titulos.filter(t=>t.venc===x.vencimento&&t.tipo===tipo);
    return porTipo.length===1?porTipo[0].t:null;
  }
  function extrato(anuais,foto,titulos,classe,rotulo){
    const porClasse=new Map();
    for(const ano of Object.keys(anuais).sort()){
      for(const [g,xs] of Object.entries(anuais[ano])){
        if(g!=="proventos")porClasse.set(g,{dia:ano+"-12-31",xs});
      }
    }
    const ativos=new Map(),C=window.RealTermsCarteira;
    for(const [g,{dia,xs}] of porClasse){
      for(const x of xs){
        const t=g==="tesouro"?codigoTesouro(x,titulos):g==="fixa"?null:C.codigoAtual(x.codigo);
        const chave=t?chaveCodigo(t):x.codigo?chaveCodigo(x.codigo):
          [g,norm(x.produto),norm(x.emissor),x.vencimento||"",x.emissao||""].join("|");
        const a=ativos.get(chave),base=custoB3(x);
        if(!a){
          ativos.set(chave,{chave,t,g,nome:t&&g!=="tesouro"?t+" · "+x.produto:x.produto,
            codigo:x.codigo,qtd:x.qtd,valor:x.valor/100,custo:base==null?null:base/100,
            liquido:x.liquido==null?null:x.liquido/100,dia,fonte:"anual",venc:x.vencimento});
          continue;
        }
        a.qtd+=x.qtd;
        a.valor+=x.valor/100;
        a.custo=a.custo==null||base==null?null:a.custo+base/100;
        a.liquido=a.liquido==null||x.liquido==null?null:a.liquido+x.liquido/100;
      }
    }
    for(const [codigo,qtd] of foto?.itens||[]){
      const t=C.codigoAtual(codigo),chave=chaveCodigo(t),a=ativos.get(chave);
      if(!a||a.dia<foto.dia){
        ativos.set(chave,{chave,t,g:a?.g||classe(t),nome:rotulo(t),codigo:t,qtd,valor:null,custo:null,
          dia:foto.dia,fonte:"posicao"});
      }
    }
    return ativos;
  }
  function abertura(a,s,xs){
    if(!a||!(a.qtd>EPS))return null;
    const i=s?.datas.indexOf(a.dia)??-1;
    const preco=a.valor!=null?a.valor/a.qtd:i>=0?s.precos[i]:null;
    if(!(preco>=0&&preco!=null))return null;
    return [{ticker:a.t,data:a.dia,quantidade:a.qtd,preco,tipo:"saldo",custos:0},
      ...xs.filter(x=>x.data>a.dia)];
  }
  function movimentos(base,t,s,xs,titulos,dia){
    if(!base)return xs;
    const a=extrato(base.anuais||{},base.foto,titulos,()=>"acoes",String).get(chaveCodigo(t));
    if(!a||dia<=a.dia)return xs;
    const C=window.RealTermsCarteira;
    if(xs.some(x=>x.data<=a.dia)&&Math.abs(C.quantidadeEm(s,xs,a.dia)-a.qtd)<EPS)return xs;
    return abertura(a,s,xs)||xs;
  }
  function conferir(base,lista,series,indices,usd,op){
    const C=window.RealTermsCarteira;
    const anuais=base.anuais||{};
    const ativos=extrato(anuais,base.foto,op.titulos,op.classe,op.rotulo);
    const porTicker=new Map();
    for(const x of lista){
      if(!porTicker.has(x.ticker))porTicker.set(x.ticker,[]);
      porTicker.get(x.ticker).push(x);
    }
    const livro=new Map(porTicker),seriesLivro={...series},fixos=new Map(),repostos=new Map();
    const conflitos=[],semAtualizar=[];
    for(const a of ativos.values()){
      const s=series[a.t],xs=porTicker.get(a.t)||[];
      const q=xs.length?C.quantidadeEm(s,xs,a.dia):0;
      const bate=xs.some(x=>x.data<=a.dia)&&Math.abs(q-a.qtd)<EPS;
      if(s&&bate&&s.datas.at(-1)>=a.dia)continue;
      if(a.t&&xs.some(x=>x.data<=a.dia)&&!bate)conflitos.push(a.nome);
      if(a.t)livro.delete(a.t);
      if(a.qtd<=EPS)continue;
      const lancs=abertura(a,s,xs);
      if(s&&lancs&&s.datas.at(-1)>=a.dia){
        const j=s.datas.findIndex(d=>d>a.dia);
        const datas=[a.dia,...(j<0?[]:s.datas.slice(j))];
        const precos=[lancs[0].preco,...(j<0?[]:s.precos.slice(j))];
        seriesLivro[a.t]={...s,datas,precos};
        livro.set(a.t,lancs);
        repostos.set(a.t,a);
      }else{
        if(xs.some(x=>x.data>a.dia))semAtualizar.push(a.nome);
        fixos.set(a.chave,a);
      }
    }
    const calculo=C.consolidar(Array.from(livro.values()).flat(),seriesLivro,indices,usd,op.taxa);
    const cotados=new Map();
    for(const p of calculo.carteira.posicoes){
      const a=repostos.get(p.t),chave=chaveCodigo(p.t);
      const g=a?.g||op.classe(p.t);
      // O saldo de abertura serve à curva e não é custo de aquisição. O custo do
      // extrato vale enquanto a composição das unidades segue a mesma.
      const custo=a?(p.lancamentos.length===1?a.custo:null):p.custo;
      if(p.semHistorico){
        fixos.set(chave,{chave,g,t:p.t,nome:op.rotulo(p.t),valor:null,custo:null,qtd:p.qtd,
          dia:p.lancamentos.at(-1).data,fonte:"semcotacao"});
        continue;
      }
      cotados.set(chave,{chave,g,t:p.t,nome:a?.nome||op.rotulo(p.t),qtd:p.qtd,valor:p.valor,
        custo,baseEmReais:!!a,dia:p.dataPreco,fonte:a?.fonte||"operacoes",
        liquido:a?(p.dataPreco===a.dia?a.liquido:null):p.hoje?.liquido,liquidoEmReais:!!a,
        cotado:true});
    }
    const porCodigoExtrato=new Map();
    for(const a of ativos.values())if(a.codigo){
      const k=chaveCodigo(a.codigo);
      porCodigoExtrato.set(k,porCodigoExtrato.has(k)?null:a.chave);
    }
    const ocupados=new Set([...cotados.keys(),...fixos.keys(),...Array.from(livro.keys(),chaveCodigo)]);
    const substituidos=[];
    const batemNome=(x,a,g)=>a.g===g&&a.venc&&a.venc===x.fim&&norm(a.nome)===norm(x.nome);
    for(const x of base.bens||[]){
      const g=classeManual[x.grupo],codigo=x.codigo?.trim();
      const possiveis=Array.from(fixos.values()).filter(a=>!codigo&&batemNome(x,a,g));
      const codigoExtrato=codigo?porCodigoExtrato.get(chaveCodigo(codigo)):null;
      const chave=codigoExtrato||(codigo?chaveCodigo(op.resolver(codigo)):
        possiveis.length===1?possiveis[0].chave:[g,norm(x.nome)].join("|"));
      const anterior=fixos.get(chave);
      if((ocupados.has(chave)&&!anterior)||(anterior&&anterior.dia>x.dia)){
        substituidos.push(x.nome);
        continue;
      }
      fixos.set(chave,{chave,g:anterior?.g||g,nome:x.nome,valor:x.valor,custo:x.aplicado??null,dia:x.dia,fonte:"manual",venc:x.fim});
    }
    const listaFixa=Array.from(fixos.values());
    const dias=calculo.diaria.datas;
    const data=Array.from(cotados.values()).map(x=>x.dia).concat(listaFixa.map(x=>x.dia),dias.at(-1)||"").sort().at(-1);
    const taxa=d=>usd?op.taxa(d):1;
    const dividir=(valor,d)=>valor!=null&&taxa(d)>0?valor/taxa(d):null;
    const posicoes=[...Array.from(cotados.values(),x=>({...x,
      custo:x.baseEmReais?dividir(x.custo,repostos.get(x.t).dia):x.custo,
      liquido:x.liquidoEmReais?dividir(x.liquido,x.dia):x.liquido})),
      ...listaFixa.map(x=>({...x,valor:dividir(x.valor,data),custo:dividir(x.custo,x.dia),liquido:dividir(x.liquido,data)}))]
      .sort((a,b)=>(b.valor??-Infinity)-(a.valor??-Infinity)||a.nome.localeCompare(b.nome));
    const total=somar(posicoes,"valor");
    const incertos=posicoes.filter(x=>x.valor==null).length;
    const cobertura=listaFixa.length||repostos.size||calculo.carteira.total.parcial||calculo.semTaxa;
    const aPartirDe=[...listaFixa.map(x=>x.dia),...Array.from(repostos.values(),a=>a.dia)].sort().at(-1)||"";
    const historico=seriePatrimonio(calculo.diaria,listaFixa,aPartirDe,taxa);
    if(!lista.length&&!base.foto&&!base.bens?.length&&aPartirDe){
      // Um encerramento anterior é comparável quando as mesmas classes foram aprovadas.
      const classes=new Set(Object.values(anuais).flatMap(g=>Object.keys(g)).filter(g=>g!=="proventos"));
      const observados=Object.entries(anuais).sort(([a],[b])=>a.localeCompare(b)).flatMap(([ano,g])=>{
        const dia=ano+"-12-31";
        if(dia>=historico.datas[0]||!Array.from(classes).every(k=>g[k]?.length)||!(taxa(dia)>0))return [];
        return [{dia,valor:window.RealTermsConsolidado.totais(g).patrimonio/100/taxa(dia)}];
      });
      historico.datas.unshift(...observados.map(x=>x.dia));
      historico.valor.unshift(...observados.map(x=>x.valor));
      historico.custo.unshift(...observados.map(()=>null));
      historico.parcial.unshift(...observados.map(()=>null));
    }
    const maisRecente=Object.keys(anuais).sort().reverse().find(ano=>anuais[ano].proventos?.length);
    const proventos=maisRecente?window.RealTermsConsolidado.totais(anuais[maisRecente]).renda/100:null;
    return {total,posicoes,data,incertos,calculo,historico,conflitos,substituidos,semAtualizar,
      retornoCompleto:!cobertura&&dias.length>0,fixos:listaFixa.length,repostos:repostos.size,
      proventos,anoProventos:maisRecente,series:seriesLivro};
  }
  function seriePatrimonio(d,fixos,inicio,taxa){
    const datas=Array.from(new Set([...d.datas,...fixos.map(x=>x.dia),...(inicio?[inicio]:[])]))
      .sort();
    const valor=[],parcial=[],custo=[];
    let p=-1;
    for(const data of datas){
      while(p+1<d.datas.length&&d.datas[p+1]<=data)p++;
      const t=taxa(data);
      const saldos=fixos.filter(x=>x.dia<=data);
      const v=p<0?0:d.valor[p];
      const total=t>0&&Number.isFinite(v)&&(p>=0||saldos.some(x=>x.valor!=null))?v+somar(saldos,"valor")/t:null;
      valor.push(data>=inicio?total:null);
      parcial.push(data<inicio?total:null);
      custo.push(null);
    }
    return {datas,valor,custo,parcial};
  }
  async function montar(base,op){
    const {lista,series,conhecidos,carregar}=op;
    const ativos=extrato(base.anuais||{},base.foto,op.titulos,op.classe,op.rotulo);
    const fila=Array.from(new Set(Array.from(ativos.values(),x=>x.t)))
      .filter(t=>t&&Object.hasOwn(conhecidos,t)&&!series[t]);
    const dados={...series};
    await Promise.all(Array.from({length:Math.min(6,fila.length)},async()=>{
      while(fila.length){
        const t=fila.shift();
        try{dados[t]=await carregar(t);}catch{/* usa o último valor do extrato */}
      }
    }));
    return conferir(base,lista,dados,op.I,op.usd,op);
  }

  function painel(c,r,op){
    const {X,din,sinal,pct,classe,area,grafico,desempenho}=op,{L,esc}=X;
    const nome=g=>L(...(grupos[g]||grupos.outros));
    const fontes={
      anual:L("Extrato anual","Annual statement"),posicao:L("Posição B3","B3 holdings"),
      operacoes:L("Operações","Trades"),manual:L("Saldo informado","Manual balance"),
      semcotacao:L("Sem cotação","Unpriced")
    };
    const linhas=r.posicoes.map(p=>{
      const ganho=p.custo>0&&p.valor!=null?p.valor-p.custo:null;
      const liq=p.liquido!=null&&p.custo>0?p.liquido-p.custo:null;
      const origem=p.cotado&&p.fonte!=="operacoes"?fontes[p.fonte]+L(" + cotação"," + quote"):fontes[p.fonte];
      const referencia=origem+(p.dia?" · "+X.data(p.dia):"");
      const sub=liq!=null?'<small class="cart-sub">'+L("Líquida ","Net ")+sinal(liq,din)+'</small>':"";
      return '<tr><th scope="row">'+esc(p.nome)+'</th><td>'+nome(p.g)+'</td><td class="num">'+din(p.valor)+
        '</td><td class="num">'+(p.valor!=null&&r.total>0?X.pct(p.valor/r.total,1):"–")+
        '</td><td class="num">'+din(p.custo)+'</td><td class="num '+classe(ganho)+'">'+
        (ganho==null?(p.valor==null?"–":L("Custo pendente","Cost needed")):sinal(ganho,din)+' · '+pct(ganho/p.custo))+sub+
        '</td><td>'+referencia+'</td></tr>';
    }).join("");
    const porClasse=new Map();
    for(const p of r.posicoes)porClasse.set(p.g,(porClasse.get(p.g)||0)+(p.valor||0));
    function barras(itens){
      const maior=Math.max(0,...itens.map(x=>x.valor||0));
      return '<ol>'+itens.map(x=>'<li><span>'+esc(x.nome)+'</span><strong>'+din(x.valor)+
        '</strong><span>'+(x.valor!=null&&r.total>0?X.pct(x.valor/r.total,1):"–")+'</span>'+
        '<i aria-hidden="true" style="width:'+(maior&&x.valor!=null?100*x.valor/maior:0)+'%"></i></li>').join("")+'</ol>';
    }
    const classes=Array.from(porClasse,([g,valor])=>({nome:nome(g),valor})).sort((a,b)=>b.valor-a.valor);
    const ajuda=r.fixos?L("Inclui os últimos saldos informados. Confira a data de cada ativo.","Includes the latest reported balances. Check each holding’s date."):"";
    const qtdIncerta=r.incertos?'<p class="des-cobertura">'+r.incertos+
      L(" posições sem valor confirmado. O total usa os valores disponíveis."," holdings lack verified values. The total uses available values.")+'</p>':"";
    c.innerHTML='<section class="cartao sim-bloco"><h2>'+L("Carteira consolidada","Consolidated portfolio")+'</h2>'+
      '<div class="sim-kpis"><div class="sim-kpi"><span class="sim-kpi-rot">'+L("Patrimônio consolidado","Total portfolio value")+
      '</span><b>'+din(r.posicoes.length===r.incertos&&r.incertos?null:r.total)+'</b><small>'+r.posicoes.length+
      L(" posições"," holdings")+(r.data?" · "+X.data(r.data):"")+'</small></div>'+
      (r.proventos!=null?'<div class="sim-kpi"><span class="sim-kpi-rot">'+L("Proventos no extrato","Statement payouts")+
        ' · '+r.anoProventos+'</span><b>'+esc("R$ "+X.nf(2).format(r.proventos))+'</b></div>':"")+'</div>'+
      (ajuda?'<p class="mudo">'+ajuda+'</p>':"")+qtdIncerta+
      (r.conflitos.length?'<details><summary>'+L("Conferência dos saldos da B3","B3 balance reconciliation")+
        '</summary><p>'+L("A posição do extrato substitui os lançamentos anteriores quando as quantidades divergem.","The statement position replaces earlier trades when quantities differ.")+
        ' '+esc(r.conflitos.join(", "))+'</p></details>':"")+
      (r.semAtualizar.length?'<p class="des-cobertura">'+L("Último saldo do extrato. Faltam cotações para aplicar operações mais recentes em ","Latest statement balance. Newer trades need quotes for ")+
        esc(r.semAtualizar.join(", "))+'</p>':"")+
      (r.substituidos.length?'<p class="mudo">'+L("Saldos já representados na carteira","Balances already represented in the portfolio")+
        ' · '+esc(r.substituidos.join(", "))+'</p>':"")+'</section>'+
      (r.posicoes.length?'<section class="cartao distribuicao"><h2>'+L("Composição da carteira","Portfolio composition")+'</h2>'+
        '<div class="cons-composicao"><div><h3>'+L("Por classe","By class")+'</h3>'+barras(classes)+'</div>'+
        '<div><h3>'+L("Por ativo","By holding")+'</h3>'+barras(r.posicoes)+'</div></div></section>':"")+
      (area!=="ativos"?'<section class="cartao" data-evolucao hidden></section>':"")+
      (linhas?'<section class="cartao"><h2>'+L("Todos os ativos","All holdings")+'</h2>'+
        '<div class="tabela-wrap cart-tabela" tabindex="0" role="region" aria-label="'+L("Posições consolidadas","Consolidated holdings")+'"><table><thead><tr>'+
        [["Ativo","Asset"],["Classe","Class"],["Valor","Value"],["Peso","Weight"],["Custo","Cost"],["Valorização","Gain"],["Origem e data","Source and date"]]
          .map(k=>'<th scope="col">'+L(...k)+'</th>').join("")+'</tr></thead><tbody>'+linhas+'</tbody></table></div></section>':"");
    const alvo=c.querySelector("[data-evolucao]");
    if(!alvo)return;
    if(r.retornoCompleto){
      alvo.hidden=false;
      desempenho(alvo,r.calculo.diaria);
    }else if(r.historico.datas.length&&r.historico.valor.some(Number.isFinite)){
      alvo.hidden=false;
      alvo.innerHTML='<h2>'+L("Evolução do patrimônio consolidado","Consolidated portfolio value over time")+'</h2>'+
        '<p class="mudo">'+L("A linha de cobertura parcial mostra os saldos disponíveis antes da primeira data em comum. A comparação com Ibovespa e CDI exige histórico e fluxos completos da carteira.",
          "The partial-coverage line uses balances available before the first common date. Comparing with Ibovespa and CDI requires complete portfolio history and cash flows.")+'</p>'+
        '<div class="grafico-lwc cart-grafico" data-plot></div><div class="legenda" data-legenda></div>';
      grafico(alvo.querySelector("[data-plot]"),alvo.querySelector("[data-legenda]"),r.historico);
    }
  }

  window.RealTermsCarteiraConsolidada={codigoTesouro,extrato,conferir,seriePatrimonio,movimentos,montar,painel};
})();
