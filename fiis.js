/* FIIs da carteira de referência do IFIX com preço e volume da B3. Rendimentos de 12 meses, vacância, avisos e as
 * seções de rendimentos e imóveis da página do fundo vêm de fiis-detalhes.js (window.RealTermsFiisDetalhes). */
(function () {
  "use strict";
  const filtros = { busca: "", segmento: "", tipo: "", ordem: "volume", prazo: 1 };
  const norm = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();

  function janela(h, meses) {
    if (!meses || !h.length) return h;
    const limite = window.RealTermsMetricas.mesesAntes(h.at(-1)[0], meses);
    const i = h.findLastIndex(p => p[0] <= limite);
    return i < 0 ? [] : h.slice(i);
  }

  function variacao(h) {
    return h.length > 1 ? h.at(-1)[1] / h[0][1] - 1 : null;
  }

  function render(app) {
    const X = window.RealTerms, { esc, L, data, pct } = X, P = window.RealTermsProduto;
    const D = window.FIIS;
    if (!D?.fundos?.length) {
      app.textContent = L("Dados de fundos indisponíveis.", "Fund data unavailable.");
      return;
    }
    const ticker = location.hash.split("?")[0].split("/")[2]?.toUpperCase();
    const f = D.fundos.find(item => item.ticker === ticker);
    const titulo = L("Fundos imobiliários", "Brazilian real estate funds");
    document.title = (f ? f.ticker : titulo) + " · Real Terms";
    const usd = X.estado.moeda === "usd", fator = usd ? X.D.ptax_atual.valor : 1;
    const moeda = p => X.porAcao(p / fator);
    const volume = v => X.dinheiro(v / fator / 1000);
    const variacaoFmt = v => v == null ? "–" : (v > 0 ? "+" : "") + pct(v, 2);
    const segmentos = { Multicategoria: "Multi-sector", Outros: "Other", "Logística": "Logistics",
      Shoppings: "Shopping malls", "Escritórios": "Offices", Residencial: "Residential", Varejo: "Retail", Hotel: "Hotel" };
    const segmento = s => s ? L(s, segmentos[s] || s) : "–";
    const periodo = v => v ? v.slice(5) + "/" + v.slice(0,4) : "–";
    const dy = v => pct(v, 3);
    const referencia = L("DY mensal informado à CVM para a competência indicada, sem anualização. Um traço indica dado ausente ou sem confirmação.",
      "Monthly yield as reported to CVM for the period shown, without annualization. A dash indicates missing or unconfirmed data.");
    const D12 = window.RealTermsFiisDetalhes && window.FIIS_DET ? window.RealTermsFiisDetalhes : null;
    const referenciaLista = L("DY 12m: rendimentos com data-com nos últimos 12 meses, da B3 e dos avisos do fundo no Fundos.NET, ÷ a cota do último pregão. Vacância: a parte vaga da área dos imóveis prontos para renda, no último informe trimestral; \"?\" quando o número informado parece ser a ocupação.",
      "12m yield: payouts with record date in the last 12 months, from B3 and the fund's notices on Fundos.NET, ÷ the latest closing price. Vacancy: the vacant share of the area of completed rental properties, in the latest quarterly filing; \"?\" when the reported figure looks like occupancy.");
    const fontes = '<footer class="fii-fontes"><p>' +
      L("Cotas do IFIX de ", "IFIX basket dated ") + data(D.carteira_em) +
      L(" com negociação em ", " with trades on ") + data(D.cotacoes_em) +
      '. <a href="' + esc(D.fonte) + '" target="_blank" rel="noopener">' +
      L("Carteira da B3", "B3 index basket") + '</a> · <a href="https://www.b3.com.br/pt_br/market-data-e-indices/servicos-de-dados/market-data/historico/mercado-a-vista/series-historicas/" target="_blank" rel="noopener">COTAHIST</a> · <a href="https://dados.cvm.gov.br/dataset/fii-doc-inf_mensal" target="_blank" rel="noopener">CVM</a></p>' +
      L("Variação da cota em reais, sem rendimentos ou ajustes de eventos. Saltos bruscos interrompem a série.",
        "Unit price change in BRL, excluding income and corporate action adjustments. Large jumps break the series.") +
      (usd ? L(" Preço, VP e volume convertidos pela PTAX de ", " Price, NAV and volume converted using PTAX on ") + data(X.D.ptax_atual.data) + "." : "") + "</footer>";
    const voltar = '<a href="#/fiis">← ' + titulo + '</a>';
    if (ticker && !f) {
      app.innerHTML = voltar + "<p>" + L("Este fundo está fora da seleção.", "This fund is outside the selection.") + "</p>";
      return;
    }
    const comparar = t => '<a class="rt-bt" href="#/classes?fii=' + esc(t) + '">' +
      L("Comparar com ação e Tesouro", "Compare with stocks and Treasuries") + '</a>';
    const dataCot = L("Fechamento de ", "Closing price on ") + data(D.cotacoes_em);

    if (f) {
      const informe = f.competencia ? '<section class="cartao fii-informe"><h2>' +
        L("Informe mensal da CVM", "CVM monthly report") + ' · ' + periodo(f.competencia) + '</h2><p>' +
        esc(f.razao) + ' · ' + esc(segmento(f.segmento)) + '</p><div class="fii-kpis"><div>' +
        L("VP por cota", "NAV per unit") + '<b>' + (f.vp == null ? "–" : moeda(f.vp)) + '</b></div><div>' +
        L("P/VP", "Price/NAV") + '<b>' + X.vezes(f.pvp) + '</b></div><div>' +
        L("DY mensal", "Monthly yield") + '<b>' + dy(f.dy_mes) + '</b></div><div>' + L("Cotistas", "Unitholders") +
        '<b>' + (f.cotistas == null ? "–" : X.nf(0).format(f.cotistas)) + '</b></div></div><p>' + referencia +
        '</p><p>CNPJ ' + esc(f.cnpj) + ' · ISIN ' + esc(f.isin) + ' · ' + L("Entrega em ", "Filed on ") +
        data(f.entrega) + ' (v' + f.versao + ')' + (f.cotistas && f.data_cotistas ?
          ' · ' + L("Cotistas em ", "Unitholders on ") + data(f.data_cotistas) : "") + '</p></section>' :
        '<p class="mudo">' + L("Sem informe mensal conciliado para este ISIN.", "No matched monthly filing for this ISIN.") +
        ' ' + esc(f.isin) + '</p>';
      app.innerHTML = '<section class="fii-pagina">' + voltar + '<div class="fii-titulo"><h1>' +
        esc(f.ticker) + '</h1>' + P.estrela(f.ticker) + '<span>' + esc(f.nome) + '</span></div>' + informe +
        '<div class="cartao"><div class="fii-kpis"><div>' + dataCot + '<b>' + moeda(f.preco) +
        '</b></div><div>' + L("Volume no pregão", "Trading value") + '<b>' + volume(f.volume) +
        '</b></div><div>' + L("Variação em reais", "Change in BRL") + '<b id="fii-var"></b></div></div>' +
        '<div class="fii-periodos">' + [1, 3, 6, 12, 0].map(m =>
          '<button type="button" data-prazo="' + m + '">' + (m ? m + "M" : L("Tudo", "All")) + '</button>').join("") +
        '</div><div id="fii-grafico" aria-live="polite"></div>' +
        '<p class="mudo">'+L("O gráfico mostra apenas preços, sem rendimentos.","The chart shows prices only, excluding distributions.")+" "+
        (window.RealTermsCarteira?.fundosCarteira?.()[f.ticker]?'<a href="#/carteira">'+L("Disponível na carteira desde janeiro de 2026.","Available in portfolios from January 2026.")+'</a>':L("Sem cobertura de retorno total na carteira.","No portfolio total return coverage."))+"</p>"+
        (f.quebra ? '<p>' + L("Série limitada por mudança brusca de preço em ", "Series limited by a price jump on ") + data(f.quebra) + '.</p>' : "") +
        comparar(f.ticker) + '</div></section><div id="fii-detalhes" class="fii-detalhes"></div><section class="fii-pagina">' + fontes + '</section>';
      if (D12) D12.secoes(app.querySelector("#fii-detalhes"), f);
      const botoes = app.querySelectorAll("[data-prazo]");
      function grafico(m) {
        const h = janela(f.historico, m);
        if (!h.length) return grafico(0);
        botoes.forEach(b => {
          b.disabled = janela(f.historico, +b.dataset.prazo).length < 2;
          b.setAttribute("aria-pressed", String(+b.dataset.prazo === m));
        });
        app.querySelector("#fii-var").textContent = variacaoFmt(variacao(h));
        const precos = h.map(p => p[1]), min = Math.min(...precos), max = Math.max(...precos);
        const pontos = precos.map((p,i) => (i * 900 / Math.max(h.length - 1, 1)).toFixed(1) + "," +
          (max === min ? 100 : 194 - 188 * (p - min) / (max - min)).toFixed(1)).join(" ");
        const brl = p => "R$ " + X.nf(2).format(p);
        const desc = data(h[0][0]) + " (" + brl(h[0][1]) + ") — " + data(h.at(-1)[0]) + " (" + brl(h.at(-1)[1]) + ")";
        app.querySelector("#fii-grafico").innerHTML =
          '<div class="fii-eixo"><span>' + L("Máxima ", "High ") + brl(max) + '</span><span>' +
          L("Mínima ", "Low ") + brl(min) + '</span></div>' +
          '<svg role="img" aria-label="' + esc(desc) + '" viewBox="0 0 900 200" preserveAspectRatio="none">' +
          '<polyline class="palco-traco" pathLength="1" vector-effect="non-scaling-stroke" points="' + pontos + '"/></svg>' +
          '<div class="fii-eixo"><span>' + data(h[0][0]) + '</span><span>' + data(h.at(-1)[0]) + '</span></div>' +
          '<details><summary>' + L("Fechamentos em reais", "Closing prices in BRL") + ' (' + h.length +
          ')</summary><div>' + h.slice().reverse().map(([d,p]) => '<div class="fii-eixo"><span>' +
            data(d) + '</span><b>' + brl(p) + '</b></div>').join("") + '</div></details>';
      }
      botoes.forEach(b => b.onclick = () => grafico(+b.dataset.prazo));
      grafico(6);
      return;
    }

    const ordem = {volume:L("Maior volume","Trading value"), ticker:L("Código","Ticker"),
      pvp:L("Menor P/VP","Lowest price/NAV"),
      ...(D12 ? {dy12:L("Maior DY 12 meses","Highest 12-month yield"), vac:L("Menor vacância","Lowest vacancy")} : {dy_mes:L("Maior DY mensal","Highest monthly yield")}),
      cotistas:L("Mais cotistas","Most unitholders"), preco:L("Menor preço","Lowest price"), variacao:L("Maior alta","Top gainers"), queda:L("Maior queda","Top decliners")};
    const grupos = [...new Set(D.fundos.map(x => x.segmento).filter(Boolean))].sort();
    app.innerHTML = '<div class="fii-pagina"><div class="intro"><h1>' + titulo + '</h1><p>' +
      dataCot + ' · ' + L("Selecione o código para ver o histórico da cota.", "Select a ticker to see its price history.") +
      '</p></div><div class="cartao"><div class="fii-filtros"><label>' + L("Buscar fundo","Find fund") +
      '<input id="fii-busca" type="search" placeholder="HGLG11" value="' + esc(filtros.busca) + '"></label><label>' +
      L("Segmento CVM","CVM sector") + '<select id="fii-segmento"><option value="">' + L("Todos","All") +
      '</option>' + grupos.map(g => '<option value="' + esc(g) + '">' + esc(segmento(g)) + '</option>').join("") +
      '</select></label>' + (D12 ? '<label>' + L("Tipo","Type") + '<select id="fii-tipo"><option value="">' + L("Todos","All") + '</option>' +
        D12.tipos().filter(k => D.fundos.some(x => D12.det(x.ticker)?.tipo === k)).map(k => '<option value="' + k + '">' + esc(D12.F().tipoCurto(k)) + '</option>').join("") +
        '</select></label>' : '') + '<label>' + L("Ordenar por","Sort by") + '<select id="fii-ordem">' + Object.entries(ordem).map(([k,v]) =>
        '<option value="' + k + '">' + v + '</option>').join("") + '</select></label><label>' + L("Variação","Change") +
        '<select id="fii-prazo">' + [1,3,6,12].map(m => '<option value="' + m + '">' + m + 'M</option>').join("") +
      '</select></label><span role="status" id="fii-conta"></span></div>' +
      '<details class="fii-referencia"><summary>' + L("Como ler os indicadores","How to read the metrics") +
      '</summary><p>' + (D12 ? referenciaLista : referencia) + '</p></details><table class="fii-lista"><thead><tr><th>' + L("Fundo","Fund") + '</th><th>' + L("Cota","Price") + '</th><th>' +
      L("Volume","Turnover") + '</th><th>' + L("P/VP","Price/NAV") + '</th><th>' +
      (D12 ? L("DY 12m","12m yield") + '</th><th>' + L("Vacância","Vacancy") : L("DY mensal","Monthly yield")) + '</th><th class="fii-variacao">Δ R$ (%)</th></tr></thead><tbody></tbody></table></div>' + fontes + '</div>';
    const rotulos = Array.from(app.querySelectorAll(".fii-lista th"), th => th.textContent);
    function atualizar() {
      const q = norm(filtros.busca);
      const fundos = D.fundos.filter(x => (!filtros.segmento || x.segmento === filtros.segmento) &&
        (!filtros.tipo || D12?.det(x.ticker)?.tipo === filtros.tipo) &&
        norm([x.ticker, x.nome, x.razao, x.cnpj, x.isin].join(" ")).includes(q)).map(x => ({
        ...x, variacao: variacao(janela(x.historico, filtros.prazo)),
        dy12: D12 ? D12.dy12(D12.det(x.ticker), x.preco) : null, vac: D12 ? D12.vacLista(D12.det(x.ticker)) : null
      }));
      fundos.sort((a,b) => {
        if (filtros.ordem === "ticker") return a.ticker.localeCompare(b.ticker);
        if (filtros.ordem === "volume") return b.volume - a.volume;
        if (filtros.ordem === "preco") return a.preco - b.preco;
        if (["pvp","cotistas","dy_mes","dy12","vac"].includes(filtros.ordem)) {
          const k = filtros.ordem;
          if (a[k] == null || b[k] == null) return (a[k] == null) - (b[k] == null);
          return k === "pvp" || k === "vac" ? a[k] - b[k] : b[k] - a[k];
        }
        if (a.variacao == null || b.variacao == null) return (a.variacao == null) - (b.variacao == null);
        return (filtros.ordem === "queda" ? 1 : -1) * (a.variacao - b.variacao);
      });
      app.querySelector("#fii-conta").textContent = fundos.length + "/" + D.fundos.length + " FIIs";
      app.querySelector("tbody").innerHTML = fundos.map(x =>
        '<tr><td><div>' + P.estrela(x.ticker) + '<a href="#/fiis/' + esc(x.ticker) + '" title="' + esc(x.razao || x.nome) + '"><b>' +
        esc(x.ticker) + '</b>' + (D12 ? D12.selo(x.ticker) : "") + '<small>' + esc(x.nome) + '</small><small class="fii-segmento">' +
        esc(segmento(x.segmento)) + (x.cotistas ? " · " + X.nf(0).format(x.cotistas) + L(" cotistas"," unitholders") : "") +
        '</small></a></div></td><td>' + moeda(x.preco) +
        '</td><td>' + volume(x.volume) + '</td><td>' + X.vezes(x.pvp) + '</td><td>' +
        (D12 ? pct(x.dy12, 1) + '</td><td>' + D12.celulaVac(x.ticker) : dy(x.dy_mes) + '<small>' + periodo(x.competencia) + '</small>') +
        '</td><td class="fii-variacao">' + variacaoFmt(x.variacao) + '</td></tr>').join("") ||
        '<tr><td colspan="' + (D12 ? 7 : 6) + '">' + L("Nenhum fundo encontrado.","No matching funds.") + '</td></tr>';
      for (const linha of app.querySelectorAll(".fii-lista tbody tr")) {
        for (let i=1; i<linha.cells.length; i++) linha.cells[i].dataset.rotulo = rotulos[i];
      }
    }
    const busca = app.querySelector("#fii-busca"), select = app.querySelector("#fii-ordem"), prazo = app.querySelector("#fii-prazo");
    const grupo = app.querySelector("#fii-segmento");
    grupo.value = filtros.segmento;
    grupo.onchange = () => { filtros.segmento = grupo.value; atualizar(); };
    const tipo = app.querySelector("#fii-tipo");
    if (tipo) {
      tipo.value = filtros.tipo;
      if (tipo.value !== filtros.tipo) filtros.tipo = "";
      tipo.onchange = () => { filtros.tipo = tipo.value; atualizar(); };
    }
    select.value = filtros.ordem;
    for (const opcao of prazo.options) {
      opcao.disabled = !D.fundos.some(x => janela(x.historico, +opcao.value).length > 1);
    }
    prazo.value = filtros.prazo;
    busca.oninput = () => { filtros.busca = busca.value; atualizar(); };
    select.onchange = () => { filtros.ordem = select.value; atualizar(); };
    prazo.onchange = () => { filtros.prazo = +prazo.value; atualizar(); };
    atualizar();
  }

  window.RealTermsFiis = {render, janela, variacao};
})();
