/* Balanços da CVM. Uma linha por empresa e nenhuma alteração nos lançamentos. */
(function () {
  "use strict";
  function listas(empresas,abertos,favorito) {
    const posicoes=new Set(abertos), grupos={carteira:[],favoritos:[]};
    for(const e of empresas) {
      const ativos=e.tickers.filter(t=>posicoes.has(t));
      if(ativos.length) grupos.carteira.push({e,codigos:ativos});
      else {
        const codigos=e.tickers.filter(favorito);
        if(codigos.length) grupos.favoritos.push({e,codigos});
      }
    }
    return grupos;
  }

  function media(ptax,fim) {
    if(!ptax || !fim || ptax.dd.length+1!==ptax.v.length) return null;
    const datas=window.RealTermsMetricas.datasDe(ptax.d0,ptax.dd);
    const inicio=fim.slice(0,4)+"-01-01";
    const dias=datas.filter(d=>d>=inicio && d<=fim);
    const distancia=(a,b)=>(Date.parse(b)-Date.parse(a))/86400000;
    if(!dias.length || distancia(inicio,dias[0])>7 || distancia(dias.at(-1),fim)>7 ||
       dias.some((d,i)=>i && distancia(dias[i-1],d)>7)) return null;
    const k=datas.indexOf(dias[0]);
    const taxas=ptax.v.slice(k,k+dias.length);
    return taxas.every(t=>t>0 && Number.isFinite(t)) ? taxas.reduce((a,b)=>a+b,0)/taxas.length : null;
  }

  function metrica(r,chave,taxas=[1,1]) {
    const margem=chave==="margem";
    function valor(i) {
      const v=r?.[margem?"lucro_liquido":chave]?.[i];
      const divisor=margem?r?.receita?.[i]:taxas[i];
      return Number.isFinite(v) && divisor>0 ? v/divisor : null;
    }
    const antes=valor(0), atual=valor(1);
    const mudanca=antes==null || atual==null ? null :
      margem ? atual-antes : antes>0 ? atual/antes-1 : null;
    return {antes,atual,mudanca};
  }

  function montar(c,{X,abertos,preferencias,exemplo=false}) {
    const {L,esc}=X, prod=window.RealTermsProduto;
    const grupos=listas(X.EMPRESAS,abertos,exemplo?()=>false:prod.favorito);
    c.hidden=!grupos.carteira.length && !grupos.favoritos.length;
    if(c.hidden) return;
    const dados=window.RESULTADOS_ITR, usd=X.estado.moeda==="usd";
    const base=dados?.base===X.D.gerado_em ? dados.empresas : {};
    const moeda=new Map();
    function taxa(d) {
      if(!usd) return 1;
      if(!moeda.has(d)) moeda.set(d,media(window.INDICES?.ptax,d));
      return moeda.get(d);
    }
    const titulos={lucro_liquido:L("Lucro líquido","Net income"),receita:L("Receita","Revenue"),margem:L("Margem líquida","Net margin")};
    const listasAtivas=Object.keys(grupos).filter(k=>grupos[k].length);
    let vista=listasAtivas.includes(preferencias.listaDre)?preferencias.listaDre:listasAtivas[0];
    let chave=preferencias.metricaDre||"lucro_liquido", limite=6;
    const botoes=(campo,itens)=>itens.map(([k,v])=>`<button type="button" data-${campo}="${k}">${v}</button>`).join("");
    const nomes={carteira:L("Em carteira","Holdings"),favoritos:L("Só favoritos","Watchlist only")};
    c.innerHTML=`<div class="cart-titulo"><h2>${L("Resultados das empresas","Company results")}</h2>
      ${exemplo?"":`<a class="link" href="#/favoritos">${L("Ver favoritos","View watchlist")} ↗</a>`}</div>
      <div class="des-periodos" role="group" aria-label="${L("Empresas","Companies")}">${botoes("lista",listasAtivas.map(k=>[k,nomes[k]+" ("+grupos[k].length+")"]))}</div>
      <div class="des-periodos" role="group" aria-label="${L("Indicador","Metric")}">${botoes("indicador",Object.entries(titulos))}</div>
      <div class="dre-lista" aria-live="polite"></div>
      <p class="mudo cart-nota">${L("Fonte CVM · ITR acumulado desde janeiro. Classes da mesma empresa aparecem juntas. Sem base positiva, a variação percentual fica em branco.",
      "Source CVM · year-to-date filings since January. Share classes are grouped by company. Percentage changes require a positive base.")}
      ${usd?L("Conversão pela PTAX média de cada período.","Converted at each period’s average PTAX."):""}</p>`;
    const lista=c.querySelector(".dre-lista");
    function mostrar() {
      c.querySelectorAll("[data-lista]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.lista===vista)));
      c.querySelectorAll("[data-indicador]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.indicador===chave)));
      const margem=chave==="margem";
      const fmt=v=>v==null?"–":margem?X.pct(v,2):X.dinheiro(v);
      const linhas=grupos[vista].map(({e,codigos})=>{
        const r=base[e.ticker];
        return {e,codigos,r,...metrica(r,chave,[taxa(r?.antes),taxa(r?.fim)])};
      }).sort((a,b)=>(b.mudanca??-Infinity)-(a.mudanca??-Infinity)||a.e.ticker.localeCompare(b.e.ticker));
      function linha({e,codigos,r,antes,atual,mudanca}) {
        const cor=mudanca>0?"pos":mudanca<0?"neg":"";
        const variacao=mudanca==null?"–":(mudanca>0?"+":"")+(margem?X.nf(2).format(100*mudanca)+L(" p.p."," pp"):X.pct(mudanca,2));
        const aviso=prod.alerta(e)?`<a class="neg" href="#/qualidade/${e.ticker}">${L("Revisão","Review")}</a>`:"";
        const motivo=!r ? "" : margem && r.receita?.some(v=>v<=0) ?
          L("Margem exige receita positiva","Margin requires positive revenue") :
          antes==null || atual==null ? L("Dados incompletos","Incomplete data") :
          !margem && antes<=0 ? L("Base anterior sem valor positivo","Nonpositive prior value") : "";
        const datas=r?X.data(r.antes)+" → "+X.data(r.fim):L("Sem períodos comparáveis","No comparable periods");
        return `<div class="dre-item"><div><b>${codigos.map(t=>`<a href="#/${t}">${esc(t)}</a>`).join(" / ")}</b> ${aviso}
          <small>${esc(X.nomeCurto(e.nome))}</small></div>
          <div><span>${fmt(antes)} → ${fmt(atual)}</span><small>${datas}</small>${motivo?"<small>"+motivo+"</small>":""}</div>
          <strong class="${cor}">${variacao}</strong></div>`;
      }
      lista.innerHTML=`<p class="mudo">${vista==="favoritos"?L("Empresas favoritas fora da carteira. Não entram no saldo nem no retorno.","Watchlist companies outside the portfolio. Excluded from value and returns."):L("Empresas com posição aberta.","Companies with open positions.")}</p>
        ${linhas.slice(0,limite).map(linha).join("")}
        ${linhas.length>6?`<button type="button" class="link" data-todos>${limite===6?L("Mostrar todas","Show all"):L("Mostrar menos","Show less")}</button>`:""}`;
    }
    c.onclick=ev=>{
      const b=ev.target.closest("button");
      if(!b) return;
      if(b.dataset.lista) preferencias.listaDre=vista=b.dataset.lista;
      else if(b.dataset.indicador) preferencias.metricaDre=chave=b.dataset.indicador;
      else if(b.hasAttribute("data-todos")) {
        limite=limite===6?Infinity:6;
        mostrar(); lista.querySelector("[data-todos]").focus({preventScroll:true}); return;
      } else return;
      limite=6; mostrar();
    };
    mostrar();
  }
  window.RealTermsFundamentos={listas,media,metrica,montar};
})();
