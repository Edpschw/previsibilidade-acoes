/* Fechamento do pregão e comparação de cada empresa com seu próprio histórico. */
(function () {
  "use strict";
  const M = window.RealTermsMetricas;
  const positivo = v => Number.isFinite(v) && v > 0;
  const ANOS = 10, MINIMO = 5, ROE = 0.10, DIAS = 180;
  const limites = [10, 20, 30, 40];
  const filtros = {sinal:"todos", busca:"", ordem:"alta", limite:20};

  function referencia(historico, chave, hoje) {
    const valores = historico.slice(-ANOS).map(a => a[chave]).filter(positivo);
    const mediana = M.mediana(valores);
    const desvio = positivo(hoje) && mediana && valores.length >= MINIMO ? hoje / mediana - 1 : null;
    return {mediana, n:valores.length, desvio};
  }

  // As contas usam razões em reais sem arredondamento. Mudar a moeda de exibição
  // altera o fechamento e a variação, mas não o resultado da triagem.
  function avaliar({pl, pvp, roe, historico = [], bloqueio}, limite = 20) {
    const a = referencia(historico, "pl", pl), b = referencia(historico, "pvp", pvp);
    const saida = (sinal, motivo) => ({sinal, motivo, pl:a, pvp:b});
    if (bloqueio) return saida("sem", bloqueio);
    if (!positivo(pl) || !positivo(pvp) || !Number.isFinite(roe)) return saida("sem", "multiplos");
    if (a.desvio == null || b.desvio == null) return saida("sem", "historico");
    // Tolerância apenas para igualdade na fronteira em ponto flutuante.
    const corte = limite / 100 - 1e-12;
    if (a.desvio <= -corte && b.desvio <= -corte)
      return roe >= ROE ? saida("compra", "desconto") : saida("neutro", "roe");
    if (a.desvio >= corte && b.desvio >= corte) return saida("venda", "premio");
    return saida("neutro", "misto");
  }

  function baseEmpresa(e, X, f) {
    const tk = e.ticker, cot = e.cotacao[tk], i = X.indicadores(e, tk);
    const dfp = window.RealTermsProduto.indice(e);
    const ok = cot?.data === f.data && positivo(cot?.preco);
    const v = ok && f.variacoes?.[tk];
    const idade = (Date.parse(f.data) - Date.parse(i.d12?.ate)) / 86400000;
    const inicio = Math.max(0, e.anos.length - ANOS);
    const historico = e.anos.slice(inicio).map((_, j) =>
      X.multiplos(e, e.series.valor_mercado[inicio+j], inicio+j));
    const bloqueio = !ok || !Number.isFinite(v?.brl) ? "cotacao"
      : !f.auditado || !Array.isArray(f.conferidas) ? "auditoria"
      : !f.conferidas.includes(tk) ? "alerta"
      : !dfp || dfp.ano !== X.D.ano_final ? "dfp"
      : dfp.revisao ? "revisao" : dfp.parcial ? "parcial"
      : !Number.isFinite(idade) || idade < 0 || idade > DIAS ? "data" : null;
    const usd = X.estado.moeda === "usd";
    const preco = !ok ? null : !usd ? cot.preco : positivo(f.ptax) ? cot.preco / f.ptax : null;
    const variacao = v?.[X.estado.moeda];
    return {tk, nome:X.nomeCurto(e.nome), preco, variacao:Number.isFinite(variacao) ? variacao : null,
      pl:ok ? i.pl : null, pvp:ok ? i.pvp : null, roe:i.roe12, dy:ok ? i.dy : null,
      ev:ok ? i.evEbitda : null, ate:i.d12?.ate, historico, bloqueio};
  }

  function panorama(linhas) {
    const validas = linhas.filter(l => Number.isFinite(l.variacao)).sort((a,b) => b.variacao - a.variacao);
    const altas = validas.filter(l => l.variacao > 0), baixas = validas.filter(l => l.variacao < 0).reverse();
    return {n:validas.length, altas, baixas, iguais:validas.length - altas.length - baixas.length,
      mediana:M.mediana(validas.map(l => l.variacao))};
  }

  const normalizar = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
  function ordenar(lista, ordem) {
    const chave = {alta:"variacao", baixa:"variacao", pl:"pl", pvp:"pvp", dy:"dy", roe:"roe"}[ordem];
    const direcao = ["baixa","pl","pvp"].includes(ordem) ? 1 : -1;
    return lista.sort((a,b) => {
      const x = a[chave], y = b[chave];
      if (Number.isFinite(x) !== Number.isFinite(y)) return Number.isFinite(x) ? -1 : 1;
      return (x - y) * direcao || a.tk.localeCompare(b.tk);
    });
  }

  // Uma barra por papel com fechamento comparável. A escala é comum aos dois lados do zero.
  function distribuicao(linhas,p,variacao,esc,legendaGrafico,zeroTexto="0%") {
    if (!p.n) return "";
    const papeis = ordenar(linhas.filter(l => Number.isFinite(l.variacao)), "alta");
    const topo = Math.max(0, papeis[0].variacao), fundo = Math.min(0, papeis.at(-1).variacao);
    const y = v => topo === fundo ? 78 : 15 + 126 * (topo - v) / (topo - fundo);
    const passo = 370 / papeis.length, zero = y(0);
    const guia = v => `<path class="rd-guia" d="M75 ${y(v)}h370"/>
      <text x="65" y="${y(v)+4}" text-anchor="end">${variacao(v)}</text>`;
    const barras = papeis.map(({tk,variacao:v}, i) => {
      const x = 75 + passo * (i + .5);
      const tom = v > 0 ? "alta" : v < 0 ? "baixa" : "igual";
      return `<g class="rd-papel rd-${tom}">
        <title>${esc(tk)} · ${variacao(v)}</title>
        <path class="rd-haste" pathLength="1" d="M${x} ${zero}V${y(v)}"
          stroke-width="${Math.min(18, passo * .72)}" style="--rd-atraso:${Math.round(140 + 530 * i / p.n)}ms"/>
        ${v === 0 ? `<circle cx="${x}" cy="${zero}" r="2"/>` : ""}
        <rect fill="transparent" x="${x - passo/2}" width="${passo}" height="156"/>
      </g>`;
    }).join("");
    return `<figure class="rd-distribuicao">
      <svg role="img" aria-label="${legendaGrafico}" viewBox="0 0 450 156">
        ${y(0) - y(topo) > 18 ? guia(topo) : ""}
        ${y(fundo) - y(0) > 18 ? guia(fundo) : ""}
        <path class="rd-zero" pathLength="1" d="M75 ${zero}h370"/>
        <text x="65" y="${zero+4}" text-anchor="end">${zeroTexto}</text>
        ${barras}
      </svg>
      <figcaption>${legendaGrafico}</figcaption>
    </figure>`;
  }

  function render(app) {
    const X = window.RealTerms, {L, data, pct, esc, vezes, nf} = X;
    const d = window.DESTAQUES, f = d?.fechamento;
    const titulo = L("Resumo diário", "Daily recap");
    document.title = titulo + " · Real Terms";
    if (!f?.data || f.data !== X.D.cotacoes_em || d.base !== X.D.gerado_em) {
      app.innerHTML = `<h1>${titulo}</h1><p>${L("O fechamento e a base de empresas ainda não correspondem ao mesmo pregão.", "Closing data and company data are not yet aligned.")}</p>
        <a href="#/qualidade">${X.t("nav_qualidade")}</a>`;
      return;
    }
    const linhas = X.visiveis().map(e => baseEmpresa(e, X, f));
    const p = panorama(linhas), setor = X.setorAtivo();
    const variacao = v => (v > 0 ? "+" : "") + pct(v, 2);
    const pl = L("P/L","P/E"), pvp = L("P/VP","P/B");
    const sinais = {todos:L("Todas","All"), compra:L("Avaliar compra","Buy screen"),
      venda:L("Avaliar venda","Sell screen"), neutro:L("Neutro","Neutral"), sem:L("Sem base","Insufficient data")};
    const ordens = {alta:L("Maior alta","Top gainers"), baixa:L("Maior queda","Top losers"),
      tk:L("Código","Ticker"), pl:L("Menor P/L","Lowest P/E"), pvp:L("Menor P/VP","Lowest P/B"),
      dy:L("Maior DY","Highest yield"), roe:L("Maior ROE","Highest ROE")};
    function opcoes(obj, selecionado) {
      return Object.entries(obj).map(([k,v]) => `<option value="${k}" ${k === String(selecionado) ? "selected" : ""}>${v}</option>`).join("");
    }
    function extremos(nome, itens, classe) {
      return `<div class="rd-ext ${classe}"><h2>${nome}</h2>${itens.slice(0,3).map(l =>
        `<a href="#/${l.tk}"><b>${l.tk}</b><span>${variacao(l.variacao)}</span></a>`).join("") ||
        `<small>${L("Nenhum papel","None")}</small>`}</div>`;
    }
    const legenda = [L("Altas","Up"),L("Estáveis","Flat"),L("Quedas","Down")];
    const qtd = [p.altas.length, p.iguais, p.baixas.length];
      const legendaGrafico = L("Variação por ação, da maior à menor", "Daily moves, highest to lowest");
    const semDia = L("Sem variação disponível para este pregão na moeda escolhida.", "Daily change unavailable for this session in the selected currency.");
    const falta = linhas.length - p.n;
    const taxa = positivo(f.ptax) ? `<span>PTAX <b>R$ ${nf(4).format(f.ptax)}</b></span>` : "";
    const aviso = !f.auditado ? L("Conferência pendente para este pregão. Triagem suspensa.", "Checks pending for this session. Screening paused.")
      : falta ? L(`Variação disponível para ${p.n} de ${linhas.length} ações.`, `Daily change available for ${p.n} of ${linhas.length} stocks.`) : "";
    app.innerHTML = `<div class="rd">
      <header class="rd-topo"><h1>${titulo}</h1><span>${data(f.data)}${setor ? " · " + esc(setor.nome) : ""}</span>
        <a href="resumo/">${L("Boletins em inglês","Newsletter archive")}</a></header>
      <section class="rd-painel" aria-label="${L("Fechamento","Close")}">
        <div class="rd-mercado">
          <div class="rd-med">${L("Variação mediana","Median move")} (${X.estado.moeda === "usd" ? "US$" : "R$"})</div>
          <strong class="${p.mediana > 0 ? "rd-alta" : p.mediana < 0 ? "rd-baixa" : ""}">${variacao(p.mediana)}</strong>
          ${p.n ? `<div class="rd-qtd">${qtd.map((n,j)=>`<span>${legenda[j]} <b>${n}</b></span>`).join("")}</div>` : semDia}
          ${taxa}
        </div>
        ${distribuicao(linhas,p,variacao,esc,legendaGrafico)}
        ${extremos(L("Maiores altas","Top gainers"),p.altas,"rd-altas")}
        ${extremos(L("Maiores quedas","Top losers"),p.baixas,"rd-baixas")}
      </section>
      ${aviso ? `<p class="rd-aviso">${aviso}</p>` : ""}
      <div class="rd-sub"><h2>${L("Valuation por ação","Stock valuation")}</h2>
        <label>${L("Distância mínima","Minimum gap")} <select id="rd-limite">${opcoes(Object.fromEntries(limites.map(v=>[v,v+"%"])),filtros.limite)}</select></label></div>
      <p class="rd-legenda" id="rd-explica"></p>
      <details class="rd-regra"><summary>${L("Como interpretar os sinais","How to read the signals")}</summary><div></div></details>
      <span class="rd-criterio">${L("Triagem para estudo, sem recomendação de investimento.", "For research only. Not investment advice.")}</span>
      <div class="rd-filtros">
        <div class="rd-sinais" role="group" aria-label="${L("Filtrar por sinal","Screen by signal")}">
          ${Object.entries(sinais).map(([k,v])=>`<button type="button" data-sinal="${k}">${v} <b></b></button>`).join("")}
        </div>
        <div class="rd-controles">
          <input id="rd-busca" type="search" value="${esc(filtros.busca)}" placeholder="${L("Filtrar ações","Filter stocks")}" aria-label="${L("Filtrar por código ou nome","Filter by ticker or name")}">
          <select id="rd-ordem" aria-label="${L("Ordenar por","Sort by")}">${opcoes(ordens,filtros.ordem)}</select>
        </div>
      </div>
      <span class="rd-leitor" role="status" id="rd-contagem"></span>
      <div id="rd-lista"></div>
    </div>`;

    const $ = s => app.querySelector(s);
    function regras() {
      const lim = filtros.limite + "%", piso = pct(ROE,0);
      $("#rd-explica").textContent = L(
        `Avaliar compra se P/L e P/VP estiverem pelo menos ${lim} abaixo das próprias medianas e o ROE for de ${piso} ou mais. Avaliar venda se ambos estiverem pelo menos ${lim} acima.`,
        `Review for purchase if P/E and P/B are both at least ${lim} below their historical medians and ROE is at least ${piso}. Review for sale if both are at least ${lim} above.`);
      $(".rd-regra div").innerHTML = [
        L(`A distância é o múltiplo atual dividido pela sua mediana, menos 1. Usamos os últimos ${ANOS} exercícios e exigimos pelo menos ${MINIMO} valores positivos por múltiplo. A mediana considera o valor de mercado no fim de cada ano e o balanço daquele exercício.`,
          `The gap is the current multiple divided by its median, minus 1. We require at least ${MINIMO} positive observations per multiple over the last ${ANOS} fiscal years. Each historical observation uses year-end market value and that year's financial statements.`),
        L(`O P/L usa o lucro dos últimos 12 meses. O P/VP usa o patrimônio líquido mais recente. O ROE divide esse lucro pelo patrimônio. Os três usam valores atribuídos aos controladores. O DY considera proventos brutos do papel nos últimos 12 meses. DY, EV/EBITDA e variação diária ficam fora da regra.`,
          `P/E uses trailing 12-month earnings. P/B uses the latest book value. ROE divides those earnings by book value. All three use amounts attributable to the parent. Yield uses gross 12-month distributions for the share class. Yield, EV/EBITDA and daily moves do not enter the rule.`),
        L(`Neutro indica que nenhuma das condições foi atingida. Sem base indica dados insuficientes, balanço com mais de ${DIAS} dias, alerta médio ou alto, DFP em revisão ou ajustes incompletos. Abra o sinal na tabela para ver o motivo.`,
          `Neutral means neither condition was met. Insufficient data covers missing values, statements older than ${DIAS} days, medium or high alerts, statements under review or incomplete adjustments. Open a signal for details.`),
        !f.anterior ? semDia : L(`Comparamos o fechamento de ${data(f.data)} com ${data(f.anterior)}, ajustando desdobramentos, grupamentos e bonificações, sem proventos. Em US$, usamos a PTAX de cada dia. O painel considera o papel principal de cada empresa do setor selecionado ou de toda a base.`,
          `We compare ${data(f.data)} with ${data(f.anterior)}, adjusting for splits, reverse splits and bonus shares, excluding distributions. USD uses each day's PTAX. The recap covers one primary share class per company in the selected sector or across the full universe.`),
        L("Os limites são hipóteses de pesquisa. Juros, riscos e lucros podem mudar. Uma diferença histórica não estima o valor justo nem o retorno futuro.",
          "The thresholds are screening assumptions. Interest rates, risks and earnings can change. A historical gap does not estimate fair value or future returns.")
      ].map(t=>`<p>${t}</p>`).join("") +
        `<p><a href="https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/market-based-valuation-price-enterprise-value-multiples">${L("Referência sobre múltiplos", "Reference on valuation multiples")} · CFA Institute</a>.
        ${L("Os limites foram definidos para este painel e não passaram por teste de desempenho.", "The thresholds are specific to this screen and have not been backtested.")}</p>`;
    }
    const motivos = {
      cotacao:L("Faltam fechamentos comparáveis em reais.", "Comparable closing prices in reais are missing."),
      auditoria:L("A auditoria ainda não cobre este pregão.", "The latest audit does not cover this session."),
      alerta:L("Há alerta médio ou alto, ou falta a conferência da empresa.", "A medium or high alert is open, or the company check is missing."),
      dfp:L("O balanço anual da base não foi localizado nesta versão.", "No matching annual filing was found in this release."),
      revisao:L("O lucro anual está em revisão. Confira a demonstração na ficha.", "Annual earnings are under review. Check the company filing."),
      parcial:L("Os ajustes do lucro anual estão incompletos. Os múltiplos exibidos usam os valores contábeis.", "Annual earnings adjustments are incomplete. The multiples use reported figures."),
      data:L(`Faltam 12 meses de resultados com balanço encerrado nos últimos ${DIAS} dias.`, `Trailing earnings require a reporting date within the last ${DIAS} days.`),
      multiplos:L("A regra exige lucro e patrimônio positivos e ROE disponível.", "Positive earnings, positive equity and a reported ROE are required."),
      historico:L(`Cada múltiplo precisa de ${MINIMO} anos com valores positivos.`, `Each multiple requires ${MINIMO} years of positive values.`),
      desconto:L("Os dois múltiplos têm o desconto exigido e o ROE atinge o piso.", "Both multiples meet the discount threshold and ROE clears the minimum."),
      premio:L("Os dois múltiplos atingem o prêmio exigido. O ROE não tem piso para venda.", "Both multiples meet the premium threshold. A sale review has no minimum ROE."),
      roe:L(`Os múltiplos têm desconto, mas o ROE está abaixo de ${pct(ROE,0)}.`, `Both multiples meet the discount threshold but ROE is below ${pct(ROE,0)}.`),
      misto:L("Os dois múltiplos não atingem juntos o limite na mesma direção.", "The two multiples do not both reach the threshold in the same direction.")
    };
    function explicar(l) {
      const a = l.avaliacao;
      function conta(rot, atual, ref) {
        const anos = L("anos", "years");
        return `<span><b>${rot}</b> ${vezes(atual)} · ${L("mediana","median")} ${vezes(ref.mediana)} (${ref.n} ${anos})${ref.desvio == null ? "" : " · " + variacao(ref.desvio)}</span>`;
      }
      const motivo = a.motivo === "alerta" && d.alertas?.includes(l.tk)
        ? L("Alerta de alta gravidade na conferência dos dados.", "High-severity alert in the data checks.")
        : motivos[a.motivo];
      return `<p><b>${l.tk}</b> · ${motivo}</p>
        <div>${conta(pl,l.pl,a.pl)}${conta(pvp,l.pvp,a.pvp)}<span>ROE ${pct(l.roe,2)} · EV/EBITDA ${vezes(l.ev)}</span></div>
        <div>${l.ate ? `<span>${L("12 meses até ","12 months to ")}${data(l.ate)}</span>` : ""}
          <a href="#/${l.tk}">${L("Ver fundamentos","View fundamentals")}</a>
          <a href="#/qualidade/${l.tk}">${L("Conferir dados","Check data")}</a></div>`;
    }
    const preco = L("Fechamento","Close"), dia = L("No dia","Day"), dy = L("DY 12m","Yield 12m");
    const colunas = [L("Ação","Stock"), preco, dia, pl, pvp, "EV/EBITDA", dy, "ROE", L("Sinal e motivo","Signal and reason")];
    function linha(l) {
      const a = l.avaliacao;
      const cel = (rot,v,ref) => `<td data-rot="${rot}">${vezes(v)}
        <small>${ref.desvio == null ? "–" : variacao(ref.desvio)}</small></td>`;
      const tom = l.variacao > 0 ? "pos" : l.variacao < 0 ? "neg" : "";
      return `<tbody><tr>
        <th scope="row"><a href="#/${l.tk}">${l.tk}</a><small>${esc(l.nome)}</small></th>
        <td data-rot="${preco}">${X.porAcao(l.preco)}</td>
        <td data-rot="${dia}" class="${tom}"><b>${variacao(l.variacao)}</b></td>
        ${cel(pl,l.pl,a.pl)}${cel(pvp,l.pvp,a.pvp)}
        <td>${vezes(l.ev)}</td><td data-rot="${dy}">${pct(l.dy,2)}</td><td data-rot="ROE">${pct(l.roe,1)}</td>
        <td><button type="button" class="rd-abrir rd-${a.sinal}" data-codigo="${l.tk}" aria-expanded="false"
          aria-controls="rd-${l.tk}" aria-label="${l.tk} · ${sinais[a.sinal]} · ${L("Ver motivo","View reason")}">${sinais[a.sinal]}</button></td>
      </tr><tr class="rd-detalhe" id="rd-${l.tk}" hidden><td colspan="9"></td></tr></tbody>`;
    }

    const botoes = app.querySelectorAll(".rd-sinais button");
    function atualizar() {
      const filtro = normalizar(filtros.busca);
      const filtradas = linhas.filter(l => !filtro || normalizar(l.tk+" "+l.nome).includes(filtro));
      const lista = filtradas.filter(l => filtros.sinal === "todos" || l.avaliacao.sinal === filtros.sinal);
      botoes.forEach(b => {
        const k = b.dataset.sinal;
        b.setAttribute("aria-pressed", String(k === filtros.sinal));
        b.querySelector("b").textContent = k === "todos" ? filtradas.length : filtradas.filter(l=>l.avaliacao.sinal === k).length;
      });
      $("#rd-contagem").textContent = L(`${lista.length} ações encontradas`, `${lista.length} stocks found`);
      $("#rd-lista").innerHTML = lista.length ? `<table class="rd-tabela">
        <caption>${L("Percentuais sob P/L e P/VP indicam a distância da mediana histórica. Abra o sinal para ver o cálculo.",
          "Percentages under P/E and P/B show the gap to the historical median. Open the signal for details.")}</caption>
        <thead><tr>${colunas.map(c=>`<th scope="col">${c}</th>`).join("")}</tr></thead>
        ${ordenar(lista,filtros.ordem).map(linha).join("")}</table>` :
        `<p class="rd-vazio">${L("Nenhuma ação atende aos filtros.","No stocks match the filters.")}
         <button class="rt-bt" type="button" id="rd-limpar">${L("Limpar busca e sinal","Clear search and signal")}</button></p>`;
    }
    function classificar() {
      regras();
      linhas.forEach(l => { l.avaliacao = avaliar(l,filtros.limite); });
      atualizar();
    }
    botoes.forEach(b => { b.onclick = () => { filtros.sinal = b.dataset.sinal; atualizar(); }; });
    $("#rd-limite").onchange = e => { filtros.limite = +e.target.value; classificar(); };
    $("#rd-ordem").onchange = e => { filtros.ordem = e.target.value; atualizar(); };
    $("#rd-busca").oninput = e => { filtros.busca = e.target.value; atualizar(); };
    $("#rd-lista").onclick = e => {
      if (e.target.id === "rd-limpar") {
        filtros.busca = $("#rd-busca").value = "";
        filtros.sinal = "todos";
        atualizar();
        $("#rd-busca").focus();
        return;
      }
      const b = e.target.closest(".rd-abrir");
      if (!b) return;
      const detalhe = document.getElementById(b.getAttribute("aria-controls"));
      b.setAttribute("aria-expanded", String(detalhe.hidden));
      if (detalhe.hidden) detalhe.firstElementChild.innerHTML = explicar(linhas.find(l => l.tk === b.dataset.codigo));
      detalhe.hidden = !detalhe.hidden;
    };
    $("#rd-lista").insertAdjacentHTML("afterend", `<p class="rd-fontes">${L("Cotações da B3, balanços da CVM e PTAX do Banco Central.", "B3 prices, CVM filings and Central Bank PTAX.")}
      <a href="#/qualidade">${L("Ver qualidade dos dados", "Check data quality")}</a></p>`);
    classificar();
  }

  window.RealTermsDiario = {render, avaliar, baseEmpresa, panorama, ordenar, distribuicao};
})();
