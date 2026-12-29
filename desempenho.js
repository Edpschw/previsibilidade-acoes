/* Carteira: janelas inclusivas sobre os fluxos, sem reprocessar os lançamentos.
 * O fechamento anterior ao primeiro dia selecionado é a base. No primeiro dia
 * de toda a série a base é o custo de entrada, com cota inicial igual a 1. */
(function () {
  "use strict";
  const M = window.RealTermsMetricas;
  const R = window.RealTermsReferencias;
  const mes = data => data.slice(0, 7);
  const soma = (v, a, b) => v.slice(a, b + 1).reduce((x,y) => x+y, 0);

  function variacao(d, a, b) {
    const base = d.datas[Math.max(0, a - 1)], fim = d.datas[b];
    const inicial = a ? d.valor[a - 1] : (d.saldoInicial || 0), cota = a ? d.cota[a - 1] : 1;
    const saldo = d.valor[b], compras = soma(d.entradas, a, b), vendas = soma(d.saidas, a, b);
    const distribuido = soma(d.distribuicoes, a, b), liquido = compras - vendas;
    const retorno = (inicial > 0 || compras > 0) && cota > 0 ? d.cota[b] / cota - 1 : null;
    return {base, fim, inicial, saldo, compras, vendas, liquido, distribuido, ganho: saldo - inicial - liquido + distribuido, retorno};
  }

  function trecho(d, a, b, indices, usd) {
    const p = variacao(d, a, b);
    const cdi = R.cdi(indices, p.base, p.fim, usd);
    return {...p, cdi, diferenca: p.retorno == null || cdi == null ? null : p.retorno - cdi};
  }

  // Uma competência só entra no retorno real com o fechamento do mês anterior,
  // o fechamento do próprio mês e o IPCA correspondente. Não anualizar frações.
  function inflacao(meses, indices, usd) {
    if (usd || !indices?.ipca_ate) return null;
    const completos = meses.filter(m => !m.parcial && m.mes <= indices.ipca_ate);
    if (!completos.length || completos.some(m => m.retorno == null)) return null;
    const inicio = completos[0].mes, fim = completos.at(-1).mes;
    const ipca = R.ipca(indices, inicio, fim, false);
    if (ipca == null || ipca <= -1) return null;
    const fator = completos.reduce((f,m) => f * (1 + m.retorno), 1);
    return {inicio, fim, ipca, real: fator / (1 + ipca) - 1};
  }

  function periodo(d, escolha, indices, usd) {
    if (!d?.datas.length) return null;
    const datas = d.datas, ultimo = datas.at(-1);
    const {modo, inicio, fim} = escolha;
    let a = 0, b = datas.length - 1, curto = false;
    if (modo === "livre") {
      if (!inicio || !fim || inicio > fim) return null;
      a = datas.findIndex(x => x >= inicio);
      b = M.ate(datas, fim);
      if (a < 0 || b < a) return null;
      curto = inicio < datas[0] || fim > ultimo;
    } else if (modo !== "inicio") {
      const corte = modo === "ano" ? (+ultimo.slice(0,4)-1) + "-12-31" : M.mesesAntes(ultimo,parseInt(modo,10));
      a = M.ate(datas,corte) + 1;
      curto = a === 0;
    }
    const p = trecho(d,a,b,indices,usd);
    p.saldoInicial = d.saldoInicial;
    p.inicio = datas[a];
    p.curto = curto;
    const i = Math.max(0, a-1);
    const inicial = a ? d.cota[a-1] : 1;
    p.datas = datas.slice(i,b+1);
    p.valor = d.valor.slice(i,b+1);
    p.custo = d.custo.slice(i,b+1);
    p.cotas = d.cota.slice(i,b+1).map(c => p.retorno == null ? null : c / inicial - 1);
    p.referencia = p.datas.map(data => R.cdi(indices,p.base,data,usd));
    // Inclui o custo inicial no pico, inclusive na perda do dia da primeira compra.
    let pico = 0, queda = 0;
    for (const r of p.cotas) {
      if (r == null) continue;
      pico = Math.max(pico,r);
      queda = Math.min(queda,(1+r)/(1+pico)-1);
    }
    p.queda = p.retorno == null ? null : queda;
    p.meses = [];
    for (let j = a; j <= b;) {
      const chave = mes(datas[j]);
      let k = j;
      while (k < b && mes(datas[k+1]) === chave) k++;
      const parcial = !j || mes(datas[j-1]) === chave ||
        (k+1 < datas.length ? mes(datas[k+1]) === chave :
          mes(new Date(Date.parse(datas[k])+86400000).toISOString()) === chave);
      p.meses.push({mes:chave, parcial, ...trecho(d,j,k,indices,usd)});
      j = k+1;
    }
    const ordemMes = m => +m.slice(0,4)*12 + +m.slice(5);
    p.lacuna = p.meses.some((m,k) => k > 0 && ordemMes(m.mes)-ordemMes(p.meses[k-1].mes)>1);
    p.inflacao = p.lacuna ? null : inflacao(p.meses,indices,usd);
    p.zerou = p.reentrou = false;
    for (let k = a; k <= b; k++) {
      if (!d.valor[k] && d.saidas[k] > 0) p.zerou = true;
      if (p.zerou && d.valor[k] > 0 && d.entradas[k] > 0) p.reentrou = true;
    }
    return p;
  }

  function compararIbov(p,serie,indices,usd,sp=false) {
    function retorno(a,b) {
      const converter = sp ? !usd : usd;
      const x=converter ? R.ptaxEm(indices,a) : 1, y=converter ? R.ptaxEm(indices,b) : 1;
      const inicio=R.ibovEm(serie,a), fim=R.ibovEm(serie,b);
      return inicio && fim && x && y ? fim/inicio*(sp ? y/x : x/y)-1 : null;
    }
    for (const m of [p,...p.meses]) {
      m.indice=retorno(m.base,m.fim);
      m.diferenca=m.indice==null || m.retorno==null ? null : m.retorno-m.indice;
    }
    const curva=p.datas.map(d=>retorno(p.base,d));
    // Um atraso no fim pode encurtar a linha, sem mudar as datas dos indicadores.
    // Uma lacuna interna não pode virar um segmento interpolado no gráfico.
    const falta=curva.findIndex(v=>v==null);
    p.incompleto=falta!==-1;
    p.ateComum=falta>1 && curva.slice(falta).every(v=>v==null) ? p.datas[falta-1] : null;
    p.referencia=p.incompleto && !p.ateComum ? curva.map(()=>null) : curva;
    if(sp) {
      // Feriados dos EUA e da B3 podem divergir. Usar apenas fechamentos disponíveis.
      p.referencia=curva;
      p.sp=true;
    }
    p.ibov=!sp;
    return p;
  }

  function montar(c, op) {
    const {X, d, indices, usd, ui, grafico, din, pct, sinal, classe, cobertura} = op;
    const {L, esc} = X, en = X.estado.lingua === "en";
    const escolha = ui.periodo || (ui.periodo = {modo:"inicio"});
    if (ui.ibov == null) ui.ibov = true;
    let ref = R.nomeCdi(usd,en);
    const rotMes = m => new Intl.DateTimeFormat(X.locale(),{month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(m+"-01"));
    const pp = v => v == null ? "–" : (v > 0.00005 ? "+" : "") + X.nf(2).format(100*v) + L(" p.p."," pp");
    const modos = [["1m","1M"],["3m","3M"],["ano",L("Ano","YTD")],["12m","12M"],
      ["inicio",d.saldoInicial?L("Desde a posição","Since snapshot"):L("Desde a compra","Since purchase")],["livre",L("Datas","Dates")]];
    const graficos = [["rentabilidade",L("Rentabilidade","Return")],["patrimonio",L("Patrimônio","Value")]];
    const botoes = (lista,grupo) => lista.map(([id,rot]) =>
      `<button type="button" data-${grupo}="${id}">${rot}</button>`).join("");
    const campo = (rot,nome,valor) => `<label class="cart-campo">${rot}
      <input name="${nome}" type="date" required min="${d.datas[0]}" max="${d.datas.at(-1)}" value="${esc(valor)}"></label>`;

    c.innerHTML = `<div class="cart-titulo des-escolha">
      <div class="des-periodos" role="group" aria-label="${L("Referência","Benchmark")}">${botoes([["ibov","Ibovespa"],["cdi","CDI"],["sp","S&P 500"]],"ref")}</div>
      <div class="des-periodos" role="group" aria-label="${L("Período do desempenho","Performance period")}">${botoes(modos,"periodo")}</div></div>
      <form class="des-datas" hidden>${campo(L("De","From"),"inicio",escolha.inicio||d.datas[0])}
        ${campo(L("Até","To"),"fim",escolha.fim||d.datas.at(-1))}
        <button class="botao botao-p" type="submit">${L("Aplicar","Apply")}</button></form>
      <p class="des-sp cart-nota mudo" hidden>${window.SP500?.ate ? L("S&P 500 sem dividendos · Yahoo Finance · até ","S&P 500 price index · Yahoo Finance · through ")+X.data(window.SP500.ate) : L("S&P 500 indisponível.","S&P 500 unavailable.")}</p>
      <p class="des-ibov cart-nota mudo" hidden>
        <a href="https://sistemaswebb3-listados.b3.com.br/indexStatisticsPage/daily-evolution/IBOVESPA?language=${en?"en-us":"pt-br"}" target="_blank" rel="noopener noreferrer">B3 ↗</a>
        · ${window.IBOV?.ate ? L("Ibovespa atualizado até ","Ibovespa through ")+X.data(window.IBOV.ate) :
          L("Ibovespa indisponível no momento.","Ibovespa currently unavailable.")}</p>
      <p class="cart-erro" role="alert"></p>
      ${cobertura}<div class="des-dados" aria-live="polite"></div>
      <div class="des-curva">
        <div class="seg" role="group" aria-label="${L("Tipo de gráfico","Chart type")}">${botoes(graficos,"curva")}</div>
        <div class="grafico-lwc cart-grafico" data-graf-evolucao></div>
        <div class="legenda" data-leg-evolucao></div>
      </div><div class="des-saldos"></div><div class="des-extra"></div>`;
    const form = c.querySelector("form");
    const titulo = (rot,valor,cor="",sub="") =>
      `<div><span>${rot}</span><strong class="${cor}">${valor}</strong><small>${sub}</small></div>`;

    function mensal(p) {
      const coluna = (v,fmt) => `<td class="num ${classe(v)}">${fmt(v)}</td>`;
      return `<details class="des-mensal"><summary>${L("Resultados mensais","Monthly results")} · ${p.meses.length}</summary>
        <div class="tabela-wrap cart-tabela" role="region" tabindex="0" aria-label="${L("Resultados mensais","Monthly results")}">
        <table><thead><tr><th>${L("Mês","Month")}</th><th>${L("Carteira","Portfolio")}</th><th>${ref}</th>
        <th>${L("Diferença","Difference")}</th><th>${L("Resultado","Gain")}</th>
        <th>${L("Compras − vendas","Buys − sells")}</th><th>${L("Saldo final","End value")}</th></tr></thead>
        <tbody>${p.meses.slice().reverse().map(m => `<tr><th scope="row">${rotMes(m.mes)}${m.parcial?" *":""}</th>
          ${coluna(m.retorno,pct)}${coluna(ui.ibov||ui.sp?m.indice:m.cdi,pct)}${coluna(m.diferenca,pp)}${coluna(m.ganho,v=>sinal(v,din))}
          <td class="num">${sinal(m.liquido,din)}</td><td class="num">${din(m.saldo)}</td></tr>`).join("")}</tbody></table></div>
        <p class="cart-nota mudo">${L("* Mês parcial. Sem capital investido, o retorno do mês fica em branco.",
        "* Partial month. Months without invested capital have no return.")}</p></details>`;
    }

    let atual;
    const painel=c.querySelector(".des-ibov");
    function atualizarIndice(p) {
      painel.hidden=!ui.ibov;
      c.querySelector(".des-sp").hidden=!ui.sp;
      c.querySelectorAll("[data-ref]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.ref===(ui.sp?"sp":ui.ibov?"ibov":"cdi"))));
      ref=ui.sp ? "S&P 500 · "+(usd?"US$":"R$") : ui.ibov ? "Ibovespa · "+(usd?"US$":"R$") : R.nomeCdi(usd,en);
      if (ui.sp && p) compararIbov(p,window.SP500,indices,usd,true);
      else if (ui.ibov && p) compararIbov(p,window.IBOV,indices,usd);
    }
    function mostrarCurva() {
      const graf = c.querySelector(".des-curva");
      const rent = ui.evolucao === "rentabilidade";
      graf.hidden = !atual || atual.datas.length < 2 || (atual.retorno == null && !atual.saldo && !atual.inicial);
      c.querySelectorAll("[data-curva]").forEach(b => b.setAttribute("aria-pressed",b.dataset.curva === ui.evolucao));
      grafico(graf.hidden ? null : atual, rent);
    }
    function mostrar() {
      form.hidden = escolha.modo !== "livre";
      c.querySelectorAll("[data-periodo]").forEach(b => b.setAttribute("aria-pressed",b.dataset.periodo === escolha.modo));
      const p = atual = periodo(d,escolha,indices,usd);
      atualizarIndice(p);
      const dados = c.querySelector(".des-dados"), extra = c.querySelector(".des-extra");
      c.querySelector(".cart-erro").textContent = p ? "" : L("Escolha um intervalo que contenha pelo menos um pregão, com a data inicial antes ou igual à final.",
        "Choose at least one trading day. The start date must be on or before the end date.");
      mostrarCurva();
      const saldos=c.querySelector(".des-saldos");
      if (!p) { dados.innerHTML = saldos.innerHTML = extra.innerHTML = ""; return; }
      const faixa = X.data(p.inicio) + " – " + X.data(p.fim);
      const juros = p.inflacao;
      const ausente = p.referencia.some(x => x == null);
      dados.innerHTML = `<p class="mudo des-legenda">${faixa} · ${usd ? "US$":"R$"}${p.curto ? L(" · histórico mais curto que o período"," · shorter history than requested"):""}</p>
        <div class="des-indicadores">
        ${titulo(L("Retorno por cotas","Time-weighted return"),pct(p.retorno),classe(p.retorno),L("Proventos disponíveis","Available payouts"))}
        ${titulo(ref,pct(ui.ibov||ui.sp?p.indice:p.cdi),"",L("Mesmas datas","Same dates"))}
        ${titulo(ui.sp?L("Diferença para o S&P 500","Spread vs S&P 500"):ui.ibov?L("Diferença para o Ibovespa","Spread vs Ibovespa"):L("Diferença para o CDI","Spread vs CDI"),pp(p.diferenca),classe(p.diferenca),L("Pontos percentuais","Percentage points"))}
        ${titulo(L("Maior queda","Max drawdown"),pct(p.queda),classe(p.queda),L("Desde um pico","From a peak"))}</div>
        ${p.ateComum ? `<p class="des-cobertura">${L("A referência termina antes da carteira. A diferença exige a mesma data final.","The benchmark ends earlier. Both returns need the same end date to calculate the spread.")}
          <button type="button" class="link" data-comum>${L("Comparar até ","Compare through ")}${X.data(p.ateComum)}</button></p>` :
          ausente ? `<p class="cart-nota mudo">${ui.sp ? L("A referência só usa fechamentos disponíveis. Confira as datas e o câmbio.","Only available closes are used. Check dates and exchange rates.") : ui.ibov ? L("Faltam dados do Ibovespa ou do câmbio no intervalo. Os valores sem cobertura ficam em branco.","Missing index or exchange rate data for this period. Unavailable values are left blank.") : L("CDI indisponível em parte do intervalo. Confira as datas da referência.","CDI unavailable for part of the range. Check the benchmark dates.")}</p>`:""}
        ${p.lacuna ? '<p class="des-cobertura">'+L("Há meses sem cotação no intervalo. O IPCA foi omitido.",
            "There are months with no quotes in this period. IPCA was omitted.")+"</p>" : ""}
        ${p.zerou ? '<p class="cart-nota mudo">'+(p.reentrou ?
          L("A carteira foi zerada e teve nova compra. A cota ficou estável enquanto não havia posição.",
            "All positions were closed and a new purchase followed. The unit value stayed flat while empty.") :
          L("Todas as posições foram encerradas no período. A referência segue variando.",
            "All positions were closed during this period. The benchmark continues to change."))+"</p>" : ""}
        ${p.retorno==null ? `<p>${L("Sem capital investido nesse período.","No capital invested in this period.")}</p>`:""}`;
      saldos.innerHTML = `<dl class="des-fluxos">
          <div><dt>${L("Posição inicial","Opening value")}</dt><dd>${din(p.inicial)}</dd></div>
          <div><dt>${L("Compras − vendas","Buys − sells")}</dt><dd>${sinal(p.liquido,din)}</dd></div>
          <div><dt>${L("Posição final","Closing value")}</dt><dd>${din(p.saldo)}</dd></div>
          <div><dt>${L("Proventos líquidos","Net payouts")}</dt><dd>${din(p.distribuido)}</dd></div>
          <div><dt>${L("Resultado no período","Period gain")}</dt><dd class="${classe(p.ganho)}">${sinal(p.ganho,din)}</dd></div>
        </dl>`;
      extra.innerHTML = `${!usd ? `<p class="des-ipca">${juros ?
        L("IPCA de ","IPCA from ") + rotMes(juros.inicio) + L(" até "," to ") + rotMes(juros.fim) + " · " + pct(juros.ipca) +
        L(" &nbsp; Retorno real nos mesmos meses "," &nbsp; Inflation-adjusted return over the same months ") + "<b>" + pct(juros.real) + "</b>" :
        L("IPCA disponível apenas para meses inteiros com índice publicado e posição investida.","IPCA requires full invested months with published data.")}</p>` : ""}
        ${mensal(p)}
        <details class="des-metodo"><summary>${L("Como calculamos","How it works")}</summary>
        <p>${L("A cota parte de ","The unit value starts on ")}${X.data(p.base)}${L(". A primeira compra entra pelo custo. Nas demais datas, usamos o fechamento anterior. Entradas e saídas de dinheiro não viram rendimento.",
        ". The first purchase uses actual cost. Other windows use the prior close. Cash flows do not count as returns.")}</p>
        <p>${L("O resultado é a posição final menos a inicial, menos as compras líquidas de vendas e resgates, mais os proventos líquidos. A cota reconhece o provento no pregão seguinte à data-com. O resumo acumulado usa a data-com e converte pela data de pagamento ou pelo último fechamento. Os dois valores podem diferir.",
        "Gain equals closing minus opening value, less purchases net of sales and redemptions, plus net payouts. Daily returns recognize payouts on the trading day after the record date. The lifetime summary uses the record date and converts at payment or the last close, so the two amounts may differ.")}</p>
        <p>${L("A cota fica constante enquanto não há posição. A referência segue variando. A maior queda mede a perda entre um pico da cota e o ponto mais baixo posterior na janela.",
        "Unit value stays flat while the portfolio is empty. The benchmark continues to change. Drawdown measures the largest peak-to-trough decline in the period.")}</p></details>`;
    }
    function aplicarDatas() {
      escolha.inicio = form.elements.inicio.value;
      escolha.fim = form.elements.fim.value;
    }
    form.addEventListener("submit", ev => { ev.preventDefault(); aplicarDatas(); mostrar(); });
    c.addEventListener("click",ev => {
      const b = ev.target.closest("button");
      if (b?.hasAttribute("data-comum") && atual?.ateComum) {
        form.elements.inicio.value=atual.inicio;
        form.elements.fim.value=atual.ateComum;
        escolha.modo="livre";
        aplicarDatas();
        mostrar();
        form.elements.fim.focus();
      } else if (b?.dataset.ref) {
        ui.sp = b.dataset.ref === "sp";
        ui.ibov = b.dataset.ref === "ibov";
        mostrar();
      } else if (b?.dataset.periodo) {
        escolha.modo = b.dataset.periodo;
        if (escolha.modo === "livre") aplicarDatas();
        mostrar();
      } else if (b?.dataset.curva) {
        ui.evolucao = b.dataset.curva;
        mostrarCurva();
      }
    });
    mostrar();
  }

  window.RealTermsDesempenho = {periodo, montar, compararIbov, variacao};
})();
