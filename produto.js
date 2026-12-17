/* Busca, leitura da DFP e listas pessoais. Preferências e alertas só neste navegador. */
(function () {
  "use strict";
  let X, L, esc, redesenharLista;
  const $ = s => document.querySelector(s);
  const listaDe = k => {
    try {
      const v = JSON.parse(localStorage.getItem("realterms-" + k));
      return Array.isArray(v) ? v : [];
    } catch { return []; }
  };
  function salvar(k, v) {
    try { localStorage.setItem("realterms-" + k, JSON.stringify(v)); return true; }
    catch { avisar(L("Armazenamento indisponível.", "Storage unavailable.")); return false; }
  }
  let temporizador;
  function avisar(texto) {
    const el = $("#rt-status");
    el.textContent = texto;
    clearTimeout(temporizador);
    temporizador = setTimeout(() => { el.textContent = ""; }, 3600);
  }

  // O menu muda de tamanho sem duplicar os controles ou escondê-los da navegação por teclado.
  let abas, botao, mais;
  function fechar() { mais.hidden = true; botao.setAttribute("aria-expanded", "false"); }
  function menu(pagina) {
    fechar();
    const max = innerWidth < 370 ? 3 : innerWidth < 620 ? 4 : innerWidth < 960 ? 6 : 10;
    const controle = mais.querySelector(".palco-movimento");
    abas.forEach((a, i) => {
      if (i < max) botao.before(a);
      else mais.insertBefore(a, controle);
    });
    botao.classList.toggle("selecionado", !!mais.querySelector('[aria-current="page"]'));
    $("#filtro-setor").hidden = ["inicio", "fiis", "classes", "favoritos", "uso", "carteira", "tesouro"].includes(pagina);
  }

  // Contadores locais opcionais. Nunca registrar o texto buscado, endereço ou carteira.
  const eventos = ["busca", "empresa", "prova", "teia", "classes"];
  function medir(nome) {
    if (!eventos.includes(nome)) return;
    try {
      if (localStorage.getItem("realterms-medir") !== "true") return;
      const a = listaDe("contadores");
      const i = eventos.indexOf(nome);
      a[i] = (+a[i] || 0) + 1;
      salvar("contadores", a);
    } catch { /* armazenamento bloqueado */ }
  }
  function uso(app) {
    document.title = X.t("nav_uso") + " · Real Terms";
    let ligado = false;
    try { ligado = localStorage.getItem("realterms-medir") === "true"; } catch {}
    const a = listaDe("contadores");
    app.innerHTML = `<section class="cartao"><h1>${X.t("nav_uso")}</h1>
      <p>${L("Estes contadores são opcionais e privados. Ficam somente neste navegador. Nenhuma pesquisa ou posição é registrada.", "Optional private counters, stored only in this browser. Search terms and holdings are never recorded.")}</p>
      <label><input id="medir-local" type="checkbox" ${ligado ? "checked" : ""}> ${L("Contar interações", "Count interactions")}</label>
      <ul>${[L("Buscas","Searches"),L("Fichas abertas","Company views"),L("Fontes consultadas","Source views"),X.t("nav_teia"),X.t("nav_classes")].map((nome,i) =>
        `<li>${nome} <b>${Number(a[i]) || 0}</b></li>`).join("")}</ul>
      <button class="rt-bt" id="zerar-uso">${L("Zerar contadores","Reset counters")}</button></section>`;
    $("#medir-local").onchange = e => { if (!salvar("medir", e.target.checked)) e.target.checked = false; };
    $("#zerar-uso").onclick = () => { salvar("contadores", []); uso(app); };
  }

  function fundos() { return window.FIIS?.fundos || []; }
  function fundo(tk) { return fundos().find(f => f.ticker === tk); }
  function link(tk) { return (fundo(tk) ? "#/fiis/" : "#/") + tk; }
  function buscarFundos(q, norm) {
    return fundos().filter(f => norm(f.ticker).startsWith(q) || norm(f.nome).includes(q) || norm(f.razao || "").includes(q))
      .map(f => ({nome:f.nome, ticker:f.ticker, tickers:[f.ticker]}));
  }

  const favoritos = new Set(listaDe("favoritos").filter(t => typeof t === "string" && /^[A-Z0-9]{5,8}$/.test(t)));
  const favorito = tk => favoritos.has(tk);
  function papeisDaLista(e, soFavoritos) {
    return soFavoritos ? e.tickers.filter(favorito) : [e.ticker];
  }
  function estrela(tk) {
    return `<button type="button" class="rt-fav" data-fav="${esc(tk)}" aria-pressed="${favorito(tk)}" aria-label="${L("Favorito","Watchlist")} ${esc(tk)}" title="${X.t("nav_favoritos")}">${favorito(tk) ? "★" : "☆"}</button>`;
  }

  function proximos(tk) {
    const e = X.POR_TICKER[tk];
    if (!e) return [];
    return (window.AGENDA?.empresas[e.cnpj] || []).filter(p => p.t === tk && (p.com > X.D.cotacoes_em || p.pag > X.D.cotacoes_em))
      .sort((a,b) => (a.pag || a.com).localeCompare(b.pag || b.com));
  }
  function retrato(tk) {
    const e = X.POR_TICKER[tk];
    if (!e) return null;
    return [e.ttm?.ate || e.anos.at(-1), e.score.brl?.total ?? null, e.score.usd?.total ?? null,
      proximos(tk).map(p => [p.com,p.pag,p.valor,p.tipo].join("|"))];
  }
  function marcar(tk) {
    const a = listaDe("vistos").filter(x => x?.[0] !== tk);
    if (favorito(tk)) a.push([tk, retrato(tk)]);
    salvar("vistos", a);
  }
  function avisos(tk) {
    const antes = listaDe("vistos").find(x => x?.[0] === tk)?.[1], atual = retrato(tk), itens = [];
    if (!antes || !atual) return itens;
    if (antes[0] !== atual[0]) itens.push(L("Novo balanço", "New filing"));
    if (antes[1] !== atual[1] || antes[2] !== atual[2]) itens.push(L("Previsibilidade alterada", "Predictability changed"));
    if (atual[3].some(v => !antes[3]?.includes(v))) itens.push(L("Proventos atualizados", "Payouts updated"));
    return itens;
  }
  function lista(app) {
    document.title = X.t("nav_favoritos") + " · Real Terms";
    const acoes = [...favoritos].filter(t => X.POR_TICKER[t]);
    const pares = acoes.filter((t,i) => acoes.findIndex(outro => X.POR_TICKER[outro] === X.POR_TICKER[t]) === i);
    const vistos = [...favoritos].filter(t => avisos(t).length);
    app.innerHTML = `<div class="intro"><h1>${X.t("nav_favoritos")}</h1><p>${L("Use a estrela para acompanhar ativos neste navegador. Os alertas de ações são atualizados ao abrir a lista.", "Use the star to follow assets in this browser. Stock alerts refresh when you open the list.")}</p></div>
      <div class="rt-ferramentas"><a class="rt-bt" href="#/acoes">${X.t("nav_acoes")}</a><a class="rt-bt" href="#/fiis">FIIs</a>
      ${pares.length > 1 ? `<a class="rt-bt" href="#/comparar/${pares.slice(0,5).join(",")}">${X.t("nav_teia")} (${Math.min(5,pares.length)})</a>` : ""}
      ${vistos.length ? `<button class="rt-bt" id="ler-avisos">${L("Marcar alertas como lidos","Mark alerts as read")}</button>` : ""}</div>
      <section class="cartao rt-lista">${!favoritos.size ? L("Sua lista está vazia. Escolha uma ação ou um fundo para começar.", "Your watchlist is empty. Pick a stock or a fund to start.") : ""}
      ${[...favoritos].sort((a,b) => (X.POR_TICKER[b]?.score[X.estado.moeda]?.total ?? -1) - (X.POR_TICKER[a]?.score[X.estado.moeda]?.total ?? -1)).map(t => {
        const e = X.POR_TICKER[t], f = fundo(t), pag = proximos(t).find(p => p.pag > X.D.cotacoes_em);
        const preco = e?.cotacao[t]?.preco ?? f?.preco;
        return `<div class="rt-linha">${estrela(t)}<div>${e || f ? `<a href="${link(t)}"><b>${t}</b> ${esc(X.nomeCurto((e || f).nome))}</a>` : t}
          <small>${pag ? L("Próximo pagamento em ","Next payment on ") + X.data(pag.pag) : ""}</small>
          <strong>${avisos(t).join(" · ")}</strong></div>
          <b>${e || f ? X.porAcao(preco == null ? null : preco / (X.estado.moeda === "usd" ? X.D.ptax_atual.valor : 1)) : L("Fora da base","Unavailable")}</b></div>`;
      }).join("")}</section>`;
    if (vistos.length) $("#ler-avisos").onclick = () => { vistos.forEach(marcar); lista(app); };
  }

  function indice(e) {
    const d = window.DESTAQUES;
    if (!d || d.base !== X.D.gerado_em || d.dfp !== window.DFP_INDICE?.gerado_em) return null;
    return d.empresas[e.ticker];
  }
  function alerta(e) {
    return window.DESTAQUES?.base === X.D.gerado_em && window.DESTAQUES.alertas.includes(e.ticker);
  }
  function destaque(e) {
    const d = indice(e);
    const aviso = alerta(e) ? `<a class="rt-alerta" href="#/qualidade/${e.ticker}">${L("Conferência pendente · ver divergência","Review required · see discrepancy")}</a>` : "";
    if (d?.revisao || d?.parcial) {
      const nota = d.revisao ? L("Lucro em revisão", "Earnings under review") : L("Ajustes incompletos", "Incomplete adjustments");
      return aviso + `<div class="rt-dfp">${nota} · ${d.ano} <a href="#/" data-ir="s-dfp">${L("Conferir os dados", "Inspect data")}</a></div>`;
    }
    if (!d || d.ajustado == null) return aviso;
    const valor = X.dinheiro(window.RealTermsDFP.emMil(d.ajustado, d.ano, X.estado.moeda, X.D.ptax));
    return aviso + `<div class="rt-dfp">${L("Lucro ajustado", "Adjusted earnings")} ${d.ano} <b>${valor}</b>
      ${d.estimado ? L("(estimativa)", "(estimate)") : ""} ${d.parcial ? L(" · parcial", " · partial") : ""}
      ${d.plAjustado == null ? "" : `<small>${L("P/L no fim de ","P/E at year-end ")}${d.ano} · ${X.vezes(d.pl)} → ${X.vezes(d.plAjustado)} ${L("após ajustes", "after adjustments")}</small>`}
      <a href="#/" data-ir="s-dfp">${L("Conferir os ajustes", "Check adjustments")}</a></div>`;
  }

  // Somente os parâmetros conhecidos entram no estado. Favoritos e nomes de listas nunca entram na URL.
  function parametros() {
    const {filtros:f, moeda, lingua, setor, ord} = X.estado;
    const q = new URLSearchParams({f:"1", moeda, lang:lingua, setor, col:ord.col, dir:ord.dir});
    for (const k of ["segmento","controle","exterior","semFin"]) if (f[k]) q.set(k, f[k]);
    for (const [id, faixa] of Object.entries(f.faixas)) {
      for (const p of ["min","max"]) if (faixa[p] != null) q.set(id + "." + p, faixa[p]);
    }
    return q;
  }
  function importarFiltros(q, faixas, cols) {
    if (q.get("f") !== "1") return;
    const f = {faixas:{}, favoritos:q.get("favoritos")==="1"};
    for (const k of ["segmento","controle"]) f[k] = q.get(k) || "";
    for (const k of ["exterior","semFin"]) f[k] = q.get(k) === "true";
    X.estado.setor = X.EMPRESAS.some(e => X.setorChave(e) === q.get("setor")) ? q.get("setor") : "";
    X.estado.ord = {col:cols.some(c => c.id === q.get("col")) ? q.get("col") : "score", dir:q.get("dir") === "1" ? 1 : -1};
    for (const {col} of faixas) {
      for (const p of ["min","max"]) {
        const valor = q.get(col + "." + p);
        if (valor == null || !/^-?\d+(\.\d+)?$/.test(valor) || !Number.isFinite(+valor)) continue;
        const a = f.faixas[col] ||= {};
        a[p] = +valor;
        a["t"+p] = X.estado.lingua === "pt" ? valor.replace(".",",") : valor;
      }
    }
    X.estado.filtros = f;
  }
  function barraFiltros() {
    return `<div class="rt-ferramentas">
      <label class="check"><input id="rt-so-favoritos" type="checkbox" ${X.estado.filtros.favoritos ? "checked" : ""}>${L("Só favoritos", "Watchlist only")}</label>
      <select id="rt-buscas" aria-label="${L("Filtros salvos","Saved filters")}"></select>
      <button class="rt-bt" id="rt-salvar">${L("Salvar filtros","Save filters")}</button>
      <button class="rt-bt" id="rt-apagar" hidden>${L("Excluir seleção","Delete saved filter")}</button>
      <button class="rt-bt" id="rt-copiar">${L("Copiar link","Copy link")}</button>
      <button class="rt-bt" id="rt-reset">${L("Limpar tudo","Clear all")}</button>
      <form id="rt-novo" hidden><input required maxlength="45" placeholder="${L("Nome dos filtros","Filter name")}" aria-label="${L("Nome dos filtros","Filter name")}"><button class="rt-bt">${L("Salvar","Save")}</button></form>
    </div><p class="mudo rt-nota">${L("O P/L ajustado usa o valor de mercado e o lucro do mesmo exercício. O asterisco indica estimativa. Ajustes incompletos ficam em branco.", "Adjusted P/E uses market cap and earnings from the same fiscal year. An asterisk marks an estimate. Incomplete adjustments are omitted.")}</p>`;
  }
  function ligarFiltros(tela) {
    redesenharLista = tela;
    const salvos = listaDe("buscas").filter(b => b && typeof b.nome === "string" && typeof b.q === "string");
    const escolher = $("#rt-buscas"), novo = $("#rt-novo"), apagar = $("#rt-apagar");
    const opcoes = () => {
      escolher.replaceChildren(new Option(L("Filtros salvos","Saved filters"),""));
      salvos.forEach((b,i) => escolher.add(new Option(b.nome, i)));
      escolher.disabled = !salvos.length;
      escolher.value = String(salvos.findIndex(b => b.q === consulta()));
      if (escolher.selectedIndex < 0) escolher.value = "";
      apagar.hidden = escolher.value === "";
    };
    function consulta() {
      const q = parametros();
      if (X.estado.filtros.favoritos) q.set("favoritos","1");
      return q.toString();
    }
    function aplicar(q) {
      history.replaceState(null,"","#/acoes?" + q);
      window.dispatchEvent(new Event("hashchange"));
    }
    opcoes();
    escolher.onchange = () => { if (escolher.value !== "") aplicar(salvos[+escolher.value].q); else apagar.hidden = true; };
    $("#rt-so-favoritos").onchange = ev => { X.estado.filtros.favoritos = ev.target.checked; tela(); };
    $("#rt-reset").onclick = () => aplicar("f=1");
    $("#rt-salvar").onclick = () => { novo.hidden = !novo.hidden; if (!novo.hidden) novo.querySelector("input").focus(); };
    novo.onsubmit = ev => {
      ev.preventDefault();
      const nome = novo.querySelector("input").value.trim();
      if (!nome || $("#f-faixas .invalido")) return avisar(L("Confira o nome e os intervalos.", "Check name and ranges."));
      if (salvos.some(b => b.nome === nome)) return avisar(L("Escolha outro nome.", "Choose a different name."));
      salvos.push({nome,q:consulta()});
      if (!salvar("buscas", salvos)) { salvos.pop(); return; }
      novo.reset(); novo.hidden = true; opcoes();
      avisar(L("Filtros salvos neste dispositivo.","Filters saved on this device."));
    };
    apagar.onclick = () => {
      if (escolher.value === "") return;
      const i = +escolher.value;
      if (!confirm(L("Excluir filtro salvo", "Delete saved filter") + " “" + salvos[i].nome + "”?")) return;
      salvos.splice(i,1);
      salvar("buscas", salvos); opcoes();
    };
    $("#rt-copiar").onclick = async () => {
      if ($("#f-faixas .invalido")) return avisar(L("Confira os intervalos.", "Check ranges."));
      const url = new URL(location.href);
      url.search = ""; url.hash = "#/acoes?" + parametros();
      try { await navigator.clipboard.writeText(url.href); }
      catch { window.prompt(L("Copie o endereço","Copy this link"),url.href); return; }
      avisar(L("Link copiado sem dados de favoritos.", "Link copied without watchlist data."));
    };
  }

  function capa(app, busca) {
    document.title = X.t("titulo");
    const tk = "PETR4";
    const destaques = ["PETR4","ITUB4","VALE3","WEGE3"].filter(t => X.POR_TICKER[t]);
    const opcoes = [...favoritos, ...destaques].filter((t,i,a) => X.POR_TICKER[t] && a.indexOf(t) === i).slice(0,4);
    app.innerHTML = `<section class="rt-capa">
      <div class="rt-abertura">
        <h1>${L("LUCRO", "EARNINGS")}</h1>
        <p class="rt-pergunta">${L("Quanto do lucro se repete?", "How much of the profit is recurring?")}</p>
        <p>${L("Investigue os resultados das empresas do Ibovespa em reais e dólares. Confira cada ajuste no documento de origem.", "Explore Ibovespa earnings in reais and US dollars. Trace each adjustment back to its source.")}</p>
        <div class="busca rt-pesquisa"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
          <input type="search" id="rt-pesquisa" autocomplete="off" aria-label="${X.t("buscar")}" placeholder="${X.t("buscar")}">
          <ul class="sugestoes" role="listbox" hidden></ul></div>
        <div class="rt-atalhos">${opcoes.map(t => `<a href="#/${t}">${t}</a>`).join("")}</div>
      </div>
      <article class="rt-caso" id="rt-caso">${L("Carregando a demonstração…","Loading financial statement…")}</article>
    </section>
    <section class="rt-explorar">
      <h2>${L("Explore o mercado", "Explore the market")}</h2>
      <div class="rt-rotas">${[
        ["acoes", L("Encontre empresas","Find companies"), L("Filtre por ROIC, dividendos e previsibilidade.","Filter by ROIC, dividends and predictability.")],
        ["classes", L("Compare o retorno", "Compare returns"), L("Use o mesmo período para diferentes investimentos.","Measure different investments over the same period.")],
        ["curso", L("Aprenda com dados reais","Learn with real data"), L("18 aulas com a empresa que você escolher.","18 lessons featuring the company you choose.")],
      ].map(([r,n,p]) => `<a href="#/${r}"><b>${n} <span>↗</span></b>${p}</a>`).join("")}</div>
      <p class="rt-base"><a href="#/resumo">${L("Resumo diário e valuation", "Daily recap and valuation")}</a> · ${X.data(X.D.cotacoes_em)} · <a href="#/qualidade">${L("Conferir a qualidade dos dados", "Review data quality")}</a></p>
    </section>`;
    busca($("#rt-pesquisa"), $(".rt-pesquisa .sugestoes"));
    const lugar = $("#rt-caso");
    window.RealTermsDFP.carregar(tk).then(d => {
      if (!lugar.isConnected) return;
      const anos = d.anos.filter(a => {
        const {revisao, parcial} = window.RealTermsDFP.situacao(X.POR_TICKER[tk], a);
        return !revisao && !parcial && a.lucro?.valor > 0 && a.lucro_ajustado > 0;
      }).reverse();
      if (!anos.length) throw Error("Sem exercício completo");
      const inicial = anos.find(a => a.exercicio === 2024) || anos[0];
      lugar.innerHTML = `<div class="rt-cab"><a href="#/PETR4">Petrobras · PETR4</a>
        <select aria-label="${L("Exercício","Fiscal year")}">${anos.map(a => `<option${a === inicial ? " selected" : ""}>${a.exercicio}</option>`).join("")}</select></div>
        <h2>${L("O efeito dos eventos não recorrentes", "The impact of one-off events")}</h2>
        <div class="rt-exercicio" aria-live="polite" aria-atomic="true"></div>`;
      const painel = lugar.querySelector(".rt-exercicio");
      function mostrar(a) {
        const ex = a.exercicio, divulgado = a.lucro.valor, ajustado = a.lucro_ajustado;
        const dif = ajustado - divulgado;
        const valor = v => X.dinheiro(window.RealTermsDFP.emMil(v, ex, X.estado.moeda, X.D.ptax));
        // Cascata com a mesma base zero. O ajuste parte do divulgado, mesmo quando reduz o lucro.
        const y = v => 166 - 152 * v / Math.max(divulgado, ajustado);
        const de = y(divulgado), ate = y(ajustado);
        painel.innerHTML = `<figure class="rt-cascata${dif < 0 ? " rt-queda" : ""}">
          <svg viewBox="0 0 450 174" aria-hidden="true">
            <defs><pattern id="rt-hachura" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(40)">
              <path d="M0 0V7" stroke-width="3"/></pattern></defs>
            <path class="rt-guia" d="M0 14H450M0 52H450M0 90H450M0 128H450"/>
            <path class="rt-traco rt-eixo" pathLength="1" d="M0 166H450"/>
            <rect class="rt-coluna rt-divulgado" x="34" y="${de}" width="82" height="${166-de}" rx="2"/>
            <path class="rt-traco rt-de" pathLength="1" d="M116 ${de}H184"/>
            <rect class="rt-coluna rt-ajuste" x="184" y="${Math.min(de,ate)}" width="82" height="${Math.abs(ate-de)}" rx="2" fill="url(#rt-hachura)"/>
            <path class="rt-traco rt-ate" pathLength="1" d="M266 ${ate}H334"/>
            <rect class="rt-coluna rt-ajustado" x="334" y="${ate}" width="82" height="${166-ate}" rx="2"/>
          </svg>
          <figcaption>
            <div class="rt-divulgado">${L("Lucro divulgado","Reported earnings")}<b>${valor(divulgado)}</b></div>
            <div class="rt-ajuste">${L("Ajuste líquido","Net adjustment")}<b>${dif > 0 ? "+" : ""}${valor(dif)}</b></div>
            <div class="rt-ajustado">${L("Lucro ajustado","Adjusted earnings")}<b>${valor(ajustado)}</b></div>
          </figcaption>
        </figure>
        <small>${a.ajustado_estimado ? L("O Real Terms estimou o efeito dos impostos.", "Real Terms estimate with assumed tax effects.") : L("Cálculo do Real Terms.", "Real Terms calculation.")} ${X.estado.moeda === "usd" ? L("PTAX média do ano.", "Annual average PTAX.") : ""}</small>
        <a class="rt-prova" href="#/PETR4?dfp=${ex}">${L("Ver os ajustes e as fontes","See adjustments and sources")} (${a.nao_recorrentes.length}) ↗</a>`;
      }
      lugar.querySelector("select").onchange = ev => mostrar(anos[ev.target.selectedIndex]);
      mostrar(inicial);
    }).catch(() => { lugar.innerHTML = `<a href="#/PETR4">${L("Abrir a ficha da Petrobras","Open Petrobras financials")}</a>`; });
  }

  function aposRota(pagina) {
    if (pagina !== ultimaPagina || ultimoHash !== location.hash) medir(pagina);
    ultimaPagina = pagina; ultimoHash = location.hash;
    if (pagina === "teia") {
      const topo = $("#app h1");
      if (topo) topo.insertAdjacentHTML("afterend", `<a class="rt-bt" href="#/classes">${L("Comparar com Tesouro e FIIs","Compare with Treasuries and FIIs")}</a>`);
    }
    if (pagina !== "empresa") return;
    const ano = new URLSearchParams(location.hash.split("?")[1]).get("dfp");
    if (!/^\d{4}$/.test(ano)) return;
    const secao = $("#s-dfp");
    if (!secao) return;
    const abrir = () => {
      const det = secao.querySelector(`[data-exercicio="${ano}"]`);
      if (det && det.isConnected) {
        det.open = true;
        requestAnimationFrame(() => { if(det.isConnected) det.scrollIntoView({block:"center"}); });
      }
    };
    const obs = new MutationObserver(() => { obs.disconnect(); abrir(); });
    obs.observe(secao.querySelector(".dfp-corpo"), {childList:true});
  }

  let ultimaPagina, ultimoHash;
  function iniciar() {
    X = window.RealTerms; L = X.L; esc = X.esc;
    document.body.insertAdjacentHTML("beforeend", '<div role="status" id="rt-status"></div>');
    abas = Array.from(document.querySelectorAll(".nav-principal > a"));
    botao = $("#menu-abrir"); mais = $("#menu-mais");
    botao.onclick = () => { mais.hidden = !mais.hidden; botao.setAttribute("aria-expanded", String(!mais.hidden)); };
    document.addEventListener("keydown", ev => {
      if (ev.key === "Escape" && !mais.hidden) { fechar(); botao.focus(); }
    });
    document.addEventListener("click", ev => {
      if (!botao.contains(ev.target)) fechar();
      if (ev.target.closest(".dfp-prova, .rt-prova")) medir("prova");
      const bt = ev.target.closest("[data-fav]");
      if (!bt) return;
      const tk = bt.dataset.fav, era = favorito(tk);
      if (!/^[A-Z0-9]{5,8}$/.test(tk)) return;
      if (era) favoritos.delete(tk); else favoritos.add(tk);
      if (!salvar("favoritos", [...favoritos])) { if (era) favoritos.add(tk); else favoritos.delete(tk); return; }
      marcar(tk);
      avisar(tk + (era ? L(" removido dos favoritos", " removed from watchlist") : L(" adicionado aos favoritos"," added to watchlist")));
      bt.textContent = era ? "☆" : "★";
      bt.setAttribute("aria-pressed",String(!era));
      if (document.body.dataset.pagina === "favoritos") lista($("#app"));
      if (document.body.dataset.pagina === "acoes" && X.estado.filtros.favoritos) redesenharLista();
    });
    window.addEventListener("resize", () => menu(document.body.dataset.pagina));
    const hoje = new Date();
    const uteis = [];
    for (let d = new Date(X.D.cotacoes_em+"T12:00:00Z"); d < hoje && uteis.length < 3; d.setUTCDate(d.getUTCDate()+1)) {
      if (d.toISOString().slice(0,10) > X.D.cotacoes_em && d.getUTCDay() % 6 !== 0) uteis.push(d.getTime());
    }
    if (uteis.length >= 3) $(".topo").insertAdjacentHTML("afterend", `<div class="rt-atraso">${L("Confira a data das cotações de ações. Último pregão disponível em ", "Check stock price dates. Last available session on ")}${X.data(X.D.cotacoes_em)}.</div>`);
  }
  window.RealTermsProduto = {iniciar, menu, capa, lista, estrela, favorito, papeisDaLista, link, fundos, buscarFundos, barraFiltros, ligarFiltros, importarFiltros, indice, alerta, destaque, aposRota, medir, uso};
})();
