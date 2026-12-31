/* Índice e aulas interativas do Aprenda. As rotas numéricas pertencem ao curso de ações. */
(function(){
  "use strict";
  const chave="rt-trilhas-vistas";
  const seta='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h17m-7-7 7 7-7 7"/></svg>';
  const normalizar=s=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  const numero=n=>String(n).padStart(2,"0");
  const endereco=(id,k)=>id==="acoes"?(k?"#/curso/"+k:"#/curso/acoes"):"#/curso/"+id+"/"+k;
  const par=(X,texto)=>X.esc(X.L(...texto));
  const ajustes=new Map();
  // Termos comuns que não aparecem necessariamente no nome comercial do produto.
  const sinonimos={
    tesouro:"título do governo títulos do governo título público títulos públicos dívida pública government bonds",
    fiis:"fundo imobiliário fundos imobiliários real estate funds",
    credito:"renda fixa bancária títulos privados crédito privado bank deposits private credit",
    etfs:"fundo de índice fundos de índice exchange traded funds",
    exterior:"investimento internacional investimentos internacionais exterior international investments",
    cripto:"criptomoeda criptomoedas bitcoin ethereum cryptocurrency cryptocurrencies",
    fiagro:"agronegócio agropecuária agribusiness",
    previdencia:"aposentadoria previdência complementar retirement"
  };
  function lidas(nome){
    try{
      const v=JSON.parse(localStorage.getItem(nome)||"[]");
      return Array.isArray(v)?v:[];
    }catch{return [];}
  }
  function registrar(id,k){
    const vistas=lidas(chave),codigo=id+"/"+k;
    if(!vistas.includes(codigo)){
      vistas.push(codigo);
      try{localStorage.setItem(chave,JSON.stringify(vistas));}catch{/* leitura sem armazenamento */}
    }
  }
  function catalogo(){
    const acoes={id:"acoes",nome:["Ações","Stocks"],temas:["Empresas, dividendos e preço justo","Companies, dividends and valuation"],
      aulas:window.RealTermsInicio.aulas().slice(1).map(a=>({titulo:a.pergunta,conceito:a.palavra}))};
    const todas=[acoes,...(window.AulasPlanejamento||[]),...(window.AulasRenda||[]),...(window.AulasMercados||[])];
    return ["decisoes","acoes","fiis","tesouro","credito","etfs","exterior","fiagro","fundos","cripto","previdencia","caixa","outros"]
      .map(id=>todas.find(t=>t.id===id)).filter(Boolean);
  }
  function indice(app,X,trilhas){
    const {L}=X;
    const total=trilhas.reduce((n,t)=>n+t.aulas.length,0);
    const vistas=lidas(chave),acoes=lidas("rt-curso-vistas");
    document.title=X.t("nav_curso")+" · Real Terms";
    app.innerHTML=`<section class="curso aprender ap-indice">
      <div class="ap-grade">
        <div class="ap-intro">
          <h1 class="c-palavra"></h1>
          <p class="ap-chamada">${L("De onde vem o retorno?","Where do returns come from?")}</p>
          <p>${L("Escolha um investimento para entender como funciona, testar cenários e saber o que comparar antes de decidir.",
            "Choose an investment to see how it works, test scenarios and learn what to compare before you decide.")}</p>
          <label class="ap-busca"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
          <input type="search" autocomplete="off" aria-label="${L("Buscar trilhas e aulas","Search tracks and lessons")}"
            placeholder="${L("Buscar por FII, Selic, câmbio…","Search for FII, Selic, currency…")}"></label>
          <p class="ap-conta" role="status"></p>
        </div>
        <nav class="ap-lista" aria-label="${L("Trilhas de investimento","Investment tracks")}"></nav>
      </div>
      <p class="c-aviso">${L("Conteúdo educativo. Os exemplos são hipotéticos, exceto na trilha de ações, que usa dados de empresas.", "Educational content. Examples are hypothetical except in the stocks track, which uses company data.")}</p>
    </section>`;
    window.RealTermsPalco.decodificar(app.querySelector("h1"),L("APRENDA","LEARN"));
    const busca=app.querySelector(".ap-busca input");
    function listar(){
      const q=normalizar(busca.value.trim());
      // Um nome ou título correspondente vem antes de menções no corpo das aulas.
      const resultados=[];
      trilhas.forEach((t,i)=>{
        const classe=normalizar([...t.nome,t.id].join(" ")).includes(q);
        let k=-1,ordem=0;
        if(!classe){
          k=t.aulas.findIndex(a=>normalizar(a.titulo.join(" ")).includes(q));
          const tema=normalizar([...t.temas,sinonimos[t.id]].join(" ")).includes(q);
          ordem=k>=0?1:tema?2:3;
          if(k<0)k=t.aulas.findIndex(a=>normalizar([a.conceito,a.fatores,a.decisao].flat().join(" ")).includes(q));
          if(k<0&&!tema)return;
        }
        resultados.push({t,i,k,ordem});
      });
      const n=resultados.length;
      app.querySelector(".ap-lista").innerHTML=resultados.sort((a,b)=>a.ordem-b.ordem).map(({t,i,k})=>{
        const l=t.aulas.length;
        const feitas=t.aulas.filter((_,j)=>t.id==="acoes"?acoes.includes(j+1):vistas.includes(t.id+"/"+(j+1))).length;
        const inicio=t.id==="acoes"?0:1;
        const contagem=feitas?L(feitas+" de "+l+" "+(feitas===1?"vista":"vistas"),feitas+" of "+l+" seen"):
          l===1?L("1 aula","1 lesson"):L(l+" aulas",l+" lessons");
        return `<a href="${endereco(t.id,k<0?inicio:k+1)}"><span class="ap-num">${numero(i+1)}</span>
          <span class="ap-nome"><b>${par(X,t.nome)}</b><span>${par(X,k<0?t.temas:t.aulas[k].titulo)}</span></span>
          <span class="ap-quantia${feitas===l?" ap-feita":""}">${k<0?contagem:L("Aula ","Lesson ")+(k+1)}</span>${seta}</a>`;
      }).join("");
      app.querySelector(".ap-conta").textContent=!q?L(n+" trilhas · "+total+" aulas",n+" tracks · "+total+" lessons"):
        !n?L("Nenhum resultado. Tente outro assunto.","No results. Try another topic."):
        n===1?L("1 trilha encontrada","1 track found"):L(n+" trilhas encontradas",n+" tracks found");
      if(!window.AulasPlanejamento||!window.AulasRenda||!window.AulasMercados)
        app.querySelector(".ap-conta").textContent+=L(" · Algumas trilhas não carregaram. Recarregue a página."," · Some tracks failed to load. Reload the page.");
    }
    busca.oninput=listar;
    busca.onkeydown=ev=>{if(ev.key==="Enter")app.querySelector(".ap-lista a")?.click();};
    listar();
  }
  function formatar(X,v,unidade,casas){
    const {L,nf}=X;
    if(unidade==="unidades")return nf(0).format(v);
    const valor=nf(casas).format(v);
    if(unidade==="brl"||unidade==="un"){
      const simbolo=unidade==="brl"||X.estado.moeda==="brl"?"R$":"US$";
      return (v<0?"−":"")+simbolo+" "+nf(casas?2:0).format(Math.abs(v));
    }
    const sufixos={"%":"%",pp:L(" p.p."," pp"),anos:v===1?L(" ano"," year"):L(" anos"," years"),
      meses:v===1?L(" mês"," month"):L(" meses"," months"),dias:v===1?L(" dia"," day"):L(" dias"," days")};
    return valor+sufixos[unidade];
  }
  function simulacao(el,X,ex,codigo){
    const {L}=X;
    const t=texto=>par(X,texto);
    el.innerHTML=`<div class="ap-lab-topo"><h2>${L("Exemplo hipotético","Hypothetical example")}</h2>
      <button type="button">${L("Reiniciar","Reset")}</button></div>
      <p>${t(ex.texto)}</p>
      ${ex.campos.map(([nome,min,max,passo,inicial],i)=>`
        <div class="ap-campo"><label for="ap-${i}">${t(nome)}</label><b aria-hidden="true"></b>
          <input id="ap-${i}" type="range" min="${min}" max="${max}" step="${passo}" value="${ajustes.get(codigo)?.[i]??inicial}"></div>`).join("")}
      <div class="ap-res"><label for="ap-resultado">${t(ex.rotulo)}</label><output id="ap-resultado" for="ap-0 ap-1"></output></div>
      <p class="ap-formula">${t(ex.conta)}</p>
      <p class="ap-teste">${t(ex.leitura)}</p>`;
    const entradas=[...el.querySelectorAll("input")];
    const saida=el.querySelector("output");
    function atualizar(){
      const valores=entradas.map((campo,i)=>{
        const [,,,passo,,unidade]=ex.campos[i];
        const v=campo.valueAsNumber;
        const casas=String(passo).split(".")[1]?.length||0;
        const valor=formatar(X,v,unidade,casas);
        campo.previousElementSibling.textContent=valor;
        campo.setAttribute("aria-valuetext",valor);
        return v;
      });
      const resultado=ex.calcular(...valores);
      const v=Math.abs(resultado)<.005?0:resultado;
      saida.textContent=formatar(X,v,ex.unidade,2);
      saida.classList.toggle("ap-negativo",v<0);
      ajustes.set(codigo,valores);
    }
    el.oninput=atualizar;
    el.querySelector("button").onclick=()=>{
      entradas.forEach((c,i)=>{c.value=ex.campos[i][4];});
      atualizar();
    };
    atualizar();
  }
  function aula(app,X,trilha,k){
    const {L,esc}=X;
    const a=trilha.aulas[k-1],quantidade=trilha.aulas.length;
    const t=texto=>par(X,texto);
    const anterior=k>1?endereco(trilha.id,k-1):"#/curso";
    const proxima=k<quantidade?endereco(trilha.id,k+1):"#/curso";
    const destinos={"#/fiis":L("Explorar FIIs","Explore FIIs"),"#/tesouro":L("Ver títulos do Tesouro","Explore Treasury bonds"),
      "#/movimentacoes":L("Ver movimentações","View transactions"),"#/carteira":L("Abrir carteira","Open portfolio"),
      "#/classes":L("Comparar investimentos","Compare investments")};
    document.title=L(...a.titulo)+" · "+X.t("nav_curso")+" · Real Terms";
    app.innerHTML=`<article class="curso aprender ap-aula">
      <nav class="ap-topo" aria-label="${L("Navegação da trilha","Track navigation")}">
        <a class="ap-voltar" href="#/curso">${seta}${L("Todas as trilhas","All tracks")}</a>
        <strong>${t(trilha.nome)}</strong>
        ${quantidade>1?`<select aria-label="${L("Escolher aula","Choose lesson")}">${trilha.aulas.map((item,i)=>
          `<option value="${i+1}" ${k===i+1?"selected":""}>${numero(i+1)} · ${t(item.titulo)}</option>`).join("")}</select>`:""}
      </nav>
      <div class="ap-corpo">
        <div class="ap-texto">
          <h1 tabindex="-1">${t(a.titulo)}</h1>
          <p>${t(a.conceito)}</p>
          <h2>${L("O que afeta o retorno","What affects returns")}</h2>
          <p>${t(a.fatores)}</p>
          <h2>${L("Antes de decidir","Before you decide")}</h2>
          <p>${t(a.decisao)}</p>
          <div class="ap-referencias">${L("Fontes","Sources")} ${a.fontes.map(([nome,url])=>`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(nome)}</a>`).join(" · ")}</div>
        </div>
        <aside class="ap-lab" aria-label="${L("Simulação educativa","Learning exercise")}"></aside>
      </div>
      <nav class="ap-rodape" aria-label="${L("Sequência das aulas","Lesson sequence")}">
        ${k>1?`<a class="ap-voltar" href="${anterior}">${seta}${L("Anterior","Previous")}</a>`:""}
        <span>${numero(k)} / ${numero(quantidade)}</span>
        <a class="ap-proxima" href="${proxima}">${k<quantidade?L("Próxima aula","Next lesson"):L("Voltar às trilhas","Back to tracks")}${seta}</a>
      </nav>
      <a class="ap-site" href="${trilha.link}">${destinos[trilha.link]}</a>
      <p class="c-aviso">${L("Exercício educativo. Os resultados não são previsões nem recomendações de investimento.", "Educational exercise. Results are neither forecasts nor investment advice.")}</p>
    </article>`;
    const artigo=app.querySelector("article");
    const seletor=artigo.querySelector("select");
    if(seletor)seletor.onchange=()=>{location.hash=endereco(trilha.id,+seletor.value);};
    registrar(trilha.id,k);
    simulacao(artigo.querySelector(".ap-lab"),X,a.exemplo,trilha.id+"/"+k);
    // O controle deslizante usa as próprias setas. Só o restante da aula muda de página.
    artigo.querySelector("h1").focus({preventScroll:true});
    artigo.onkeydown=ev=>{
      if(ev.altKey||ev.ctrlKey||ev.metaKey||ev.target.closest("input,select,button"))return;
      if(ev.key==="ArrowLeft"||ev.key==="ArrowRight"){
        ev.preventDefault();
        location.hash=ev.key==="ArrowLeft"?anterior:proxima;
      }
    };
    let toque;
    artigo.addEventListener("touchstart",ev=>{
      toque=ev.touches.length===1&&!ev.target.closest(".ap-lab,select,a")?ev.touches[0]:null;
    },{passive:true});
    artigo.addEventListener("touchend",ev=>{
      if(!toque)return;
      const dx=ev.changedTouches[0].clientX-toque.clientX,dy=ev.changedTouches[0].clientY-toque.clientY;
      toque=null;
      if(Math.abs(dx)>70&&Math.abs(dx)>Math.abs(dy)*1.5)location.hash=dx<0?proxima:anterior;
    },{passive:true});
  }
  function render(app){
    const X=window.RealTerms,trilhas=catalogo();
    const [, ,id,n]=location.hash.split("?")[0].split("/");
    const trilha=trilhas.find(t=>t.id===id&&t.id!=="acoes");
    if(!trilha)return indice(app,X,trilhas);
    const k=Number(n);
    aula(app,X,trilha,Number.isInteger(k)&&k>=1&&k<=trilha.aulas.length?k:1);
  }
  const emAcoes=()=>/^#\/curso\/(?:acoes|\d+)(?:\?|$)/.test(location.hash);
  window.RealTermsTrilhas={render,emAcoes};
})();
