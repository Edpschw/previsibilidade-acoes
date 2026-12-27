/* Elementos de Aprenda usados nas telas do aplicativo e nas páginas geradas. */
(function () {
  "use strict";
  const html = document.documentElement;
  const reduzir = window.matchMedia("(prefers-reduced-motion: reduce)");
  const glifos = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/%$#";
  const app = document.getElementById("app");
  const parado = () => reduzir.matches || html.dataset.movimento === "pausado";
  const pt = () => html.lang.startsWith("pt");

  // Mantém texto, largura e nome acessível estáveis. Só o glifo sobreposto se move.
  function decodificar(alvo, palavra, animar = true) {
    const letras = Array.from(palavra);
    const destaque = Math.floor(letras.length * .45);
    const marca = letras.findIndex((c,i) => i >= destaque && /\p{L}/u.test(c));
    const partes = letras.map((ch,i) => {
      const s = document.createElement("span");
      s.setAttribute("aria-hidden","true");
      if (i === marca) s.className = "dest";
      s.textContent = ch;
      return s;
    });
    alvo.setAttribute("aria-label",palavra);
    alvo.replaceChildren(...partes);
    if (!animar || parado()) return;
    const inicio = performance.now();
    const passo = Math.min(55, 600 / letras.length);
    let anterior = -100;
    function quadro(t) {
      if (!alvo.isConnected) return;
      const dt = t - inicio;
      if (dt - anterior < 48) return requestAnimationFrame(quadro);
      anterior = dt;
      let ativo = false;
      partes.forEach((s,i) => {
        if (!parado() && dt < 230 + i * passo && /\p{L}/u.test(letras[i])) {
          s.dataset.eco = glifos[Math.floor(Math.random() * glifos.length)];
          ativo = true;
        } else if (s.hasAttribute("data-eco")) s.removeAttribute("data-eco");
      });
      if (ativo) requestAnimationFrame(quadro);
    }
    quadro(inicio);
  }

  // Um único plano de fundo para toda a navegação, sem recriar listeners por aba.
  function fundo() {
    const plano = document.createElement("div");
    plano.className = "palco-fundo";
    plano.setAttribute("aria-hidden", "true");
    plano.innerHTML = '<div class="c-grade"><i></i><i></i><i></i><i></i></div><canvas class="c-particulas"></canvas>';
    document.body.prepend(plano);
    const cv = plano.querySelector("canvas"), ctx = cv.getContext("2d");
    if (!ctx) return;
    const pontos = Array.from({length:70}, () => ({
      x:Math.random(), y:Math.random(), v:.00004+Math.random()*.00012,
      l:4+Math.random()*14, cor:Math.random()<.55 ? "#35c9ad" : "#f0695c", a:.15+Math.random()*.45
    }));
    let w,h,quadro,ultimo=0;
    function pintar(dt) {
      ctx.clearRect(0,0,w,h);
      for (const p of pontos) {
        p.x += p.v * dt;
        if (p.x>1.02) { p.x=-.05; p.y=Math.random(); }
        ctx.globalAlpha=p.a;
        ctx.fillStyle=p.cor;
        ctx.fillRect(p.x*w, Math.round(p.y*h), p.l, 1);
      }
    }
    function medir() {
      w = cv.clientWidth; h = cv.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      cv.width = w*dpr; cv.height = h*dpr;
      ctx.setTransform(dpr,0,0,dpr,0,0);
      pintar(0);
    }
    function avancar(t) {
      if (t-ultimo >= 32) { pintar(Math.min(64,t-ultimo)); ultimo=t; }
      quadro = requestAnimationFrame(avancar);
    }
    const controle = document.createElement("button");
    controle.className = "palco-movimento";
    controle.type = "button";
    (document.getElementById("menu-mais") || document.querySelector(".rodape-in"))?.append(controle);
    function atualizar() {
      cancelAnimationFrame(quadro);
      controle.hidden = reduzir.matches;
      controle.textContent = parado() ? (pt() ? "Ativar animações" : "Enable animations")
        : (pt() ? "Pausar animações" : "Pause animations");
      if (!parado() && !document.hidden) quadro=requestAnimationFrame(avancar);
    }
    try { if (localStorage.getItem("realterms-movimento")==="pausado") html.dataset.movimento="pausado"; } catch {}
    controle.onclick = () => {
      html.dataset.movimento = parado() ? "ativo" : "pausado";
      try { localStorage.setItem("realterms-movimento",html.dataset.movimento); } catch {}
      atualizar();
    };
    if (window.ResizeObserver) new ResizeObserver(medir).observe(plano);
    else window.addEventListener("resize",medir);
    new MutationObserver(atualizar).observe(html,{attributes:true,attributeFilter:["lang"]});
    document.addEventListener("visibilitychange",atualizar);
    reduzir.addEventListener("change",atualizar);
    medir();
    atualizar();
  }

  // A pergunta original de cada tela continua como título. A palavra em destaque
  // segue o nome da aba, ou o papel se o visitante abriu a ficha de uma empresa.
  let ultima = null;
  function pagina() {
    const secao = document.body.dataset.pagina;
    const caminho = location.hash.split("?")[0];
    const h = app.querySelector("h1");
    if (!h || h.dataset.palco) return;
    const mudou = caminho !== ultima;
    ultima = caminho;
    if (secao === "curso" || secao === "carteira") return;
    h.dataset.palco = "1";
    const intro = h.closest(".intro");
    if (intro && (secao === "acoes" || secao === "fiis")) {
      window.RealTermsFaixa.montar(secao,intro);
    }
    const nome = document.querySelector('[data-nav][aria-current="page"]')?.textContent.trim();
    const cod = h.parentElement.querySelector(".tickers .ativo")?.textContent.trim();
    const palavra = cod || nome;
    const curta = ["inicio","resumo","graficos","favoritos"].includes(secao) || h.closest(".fii-titulo");
    let alvo = h;
    if (palavra && !curta && palavra !== h.textContent.trim()) {
      alvo = document.createElement("div");
      alvo.setAttribute("aria-hidden","true");
      const selo = h.parentElement.querySelector(":scope > .olho");
      if (selo) selo.replaceWith(alvo);
      else h.before(alvo);
      h.classList.add("palco-pergunta");
    }
    if (!alvo.children.length) {
      alvo.classList.add("palco-palavra");
      decodificar(alvo, alvo === h ? h.textContent.trim() : palavra, mudou);
    }
    if (mudou && !parado()) {
      alvo.classList.add("palco-entra");
      if (h !== alvo) h.classList.add("palco-segue");
      const p = h.nextElementSibling;
      if (p?.matches("p,.tickers")) p.classList.add("palco-segue");
    }
  }

  fundo();
  if (app) {
    // Algumas telas carregam o conteúdo depois da escolha de rota.
    new MutationObserver(pagina).observe(app,{childList:true});
    window.RealTermsPalco = {decodificar, rolagem: () => parado() ? "auto" : "smooth"};
  } else {
    const h = document.querySelector("main h1");
    if (h && !h.children.length) {
      h.classList.add("palco-estatico","palco-entra");
      decodificar(h,h.textContent);
    }
  }
})();
