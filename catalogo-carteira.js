/* Catálogo adicional de cotações. As séries detalhadas têm prioridade. */
(function(){
  "use strict";
  const classes={acao:["Ações","Stocks"],etf:["ETFs","ETFs"],fii:["FIIs","Real estate funds"],
    bdr:["BDRs","BDRs"],fiagro:["Fiagros","Fiagros"],fundo:["Outras cotas","Other funds"],
    tesouro:["Tesouro Direto","Brazilian Treasury"],eua:["Ações e ADRs nos EUA","US stocks and ADRs"],
    etfusa:["ETFs nos EUA","US ETFs"],cripto:["Criptoativos","Crypto assets"]};
  const rotulo=(g,L)=>L(...classes[g]);
  const unidades=g=>["etf","fii","fiagro","fundo","etfusa","cripto"].includes(g);
  const dados=window.CATALOGO_B3;
  const cache=Object.create(null);
  function incluir(conhecidos,lista){
    window.RealTermsMundo?.incluir(conhecidos,lista);
    if(!dados) return;
    for(const [t,[nome,grupo,,fim,volume]] of Object.entries(dados.ativos)){
      if(conhecidos[t]||!classes[grupo]||window.RealTermsCarteira.codigoAtual(t)!==t) continue;
      const e={catalogo:true,nome,grupo,fim,liquidez:volume/100};
      conhecidos[t]=e;
      lista.push({t,e});
    }
  }
  function carregar(t,script,C){
    if(!dados||!Object.hasOwn(dados.ativos,t)) return Promise.reject(Error("ticker"));
    const letra=t[0],chave="COT_B3_"+letra;
    return script("data/historico/_cot_"+letra+".js?v="+dados.versoes[letra],()=>!!window[chave]).then(()=>{
      const h=window[chave]?.[t];
      if(!h||h.t!==t||h.ate!==dados.ativos[t][3]) throw Error("historico");
      return cache[t] ||= Object.assign(C.decodificar(h),{catalogo:true,grupo:dados.ativos[t][1]});
    });
  }
  function montar(area,lista,X,selecionar){
    if(!area) return;
    const {L,esc}=X;
    const classe=y=>y.titulo?"tesouro":y.e.grupo||(y.e.fii?"fii":y.e.etf?"etf":"acao");
    const grupos=Object.keys(classes).map(g=>[g,lista.filter(y=>classe(y)===g)]).filter(x=>x[1].length);
    area.innerHTML=`<details><summary>${L("Explorar por classe","Browse by asset class")} · ${lista.length} ${L("códigos","symbols")}</summary>
      <div class="cart-filtros"><label>${L("Classe de investimento","Asset class")}<select>${grupos.map(([g,itens])=>`<option value="${g}">${rotulo(g,L)} (${itens.length})</option>`).join("")}</select></label>
      <label>${L("Buscar por nome ou código","Search by name or symbol")}<input type="search" autocomplete="off"></label></div>
      <p class="mudo">${L("Cotações desde 2024, conforme disponibilidade. Nos EUA e em cripto, os preços de referência são em dólar. Nos ativos marcados como “Só preço”, proventos e eventos societários não foram conferidos. O retorno é parcial.","Prices from 2024 where available. US and crypto quotes are in USD. Price-only assets lack verified payouts and corporate actions. Returns are partial.")}</p>
      <div class="cart-opcoes"></div><button type="button" class="link" hidden>${L("Mostrar mais","Show more")}</button></details>`;
    const sel=area.querySelector("select"),campo=area.querySelector("input"),saida=area.querySelector(".cart-opcoes"),mais=area.querySelector("button");
    const normal=s=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase();
    let limite=8;
    function desenhar(){
      const q=normal(campo.value.trim());
      const itens=grupos.find(([g])=>g===sel.value)[1].filter(y=>normal(y.t+" "+y.e.nome).includes(q))
        .sort((a,b)=>Number(b.t.startsWith(q))-Number(a.t.startsWith(q))||
          (b.e.fim||dados?.fim||"").localeCompare(a.e.fim||dados?.fim||"")||
          (b.e.liquidez||0)-(a.e.liquidez||0)||a.t.localeCompare(b.t));
      saida.innerHTML=itens.slice(0,limite).map(({t,e})=>{
        const data=e.fim||e.datas?.at(-1);
        const info=[e.externo?"USD":"",e.catalogo?L("Só preço","Price only"):"",data?X.data(data):""].filter(Boolean).join(" · ");
        return `<button type="button" data-papel="${esc(t)}"><strong>${esc(t)}</strong><span>${esc(e.nome)}</span><small>${esc(info)}</small></button>`;
      }).join("")||L("Nenhum ativo encontrado.","No matching asset.");
      mais.hidden=itens.length<=limite;
    }
    sel.onchange=()=>{campo.value="";limite=8;desenhar();};
    campo.oninput=()=>{limite=8;desenhar();};
    mais.onclick=()=>{limite+=24;desenhar();};
    saida.onclick=ev=>{const b=ev.target.closest("[data-papel]");if(b) selecionar(b.dataset.papel);};
    desenhar();
  }
  window.RealTermsCatalogo={incluir,carregar,montar,cache,rotulo,unidades};
})();
