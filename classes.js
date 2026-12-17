/* Comparação de séries observadas. Não mistura yield, taxa contratada e retorno realizado. */
(function () {
  "use strict";
  const M = window.RealTermsMetricas;
  const C = window.RealTermsCarteira;
  const G = window.RealTermsGraficos;

  // Nos dias sem PTAX publicada, a comparação em dólar não usa o câmbio de outra data.
  function cambioDoDia(ptax) {
    if (!ptax || !ptax.v || ptax.dd.length + 1 !== ptax.v.length) return null;
    const diario = new Map(M.datasDe(ptax.d0, ptax.dd).map((d, i) => [d, ptax.v[i]]));
    return d => diario.get(d);
  }

  function alinhar(series, meses, ptax) {
    if (series.length < 2 || series.some(s => !s.dados.length)) return null;
    const mapas = series.map(s => new Map(s.dados.filter(([d,v]) => Number.isFinite(v) && v > 0)));
    let datas = [...mapas[0].keys()].filter(d => mapas.every(m => m.has(d)) && (!ptax || (Number.isFinite(ptax(d)) && ptax(d) > 0))).sort();
    if (datas.length < 2) return null;
    const inicio = M.mesesAntes(datas.at(-1), meses);
    const base = datas.filter(d => d <= inicio).at(-1);
    if (base) datas = datas.filter(d => d >= base);
    if (datas.length < 2) return null;
    const linhas = series.map((s,k) => {
      const valores = datas.map(d => mapas[k].get(d) / (ptax ? ptax(d) : 1));
      const v = valores.map(n => n / valores[0] - 1);
      return {nome:s.nome, cor:s.cor, v, variacao:v.at(-1), queda:M.quedaMaxima(datas,valores,datas[0]).queda};
    });
    return {datas, parcial:!base, linhas:linhas.sort((a,b) => b.variacao - a.variacao)};
  }

  let rodada = 0;
  async function render(app) {
    const atual = ++rodada;
    const X = window.RealTerms, {L,esc} = X;
    const P = window.RealTermsProduto;
    document.title = X.t("nav_classes") + " · Real Terms";
    app.innerHTML = `<h1>${L("Compare investimentos", "Compare investments")}</h1>
      <p class="mudo">${L("Compare a evolução no mesmo período, em reais ou dólares.", "Compare performance over the same period in reais or US dollars.")}</p>
      <a href="#/comparar">${L("Comparar fundamentos de ações", "Compare stock fundamentals")}</a>
      <section class="cartao rt-classes"><div id="cl-controles" class="rt-ferramentas"></div>
      <div role="status" id="cl-saida">${L("Carregando históricos…","Loading history…")}</div></section>`;
    const saida = document.getElementById("cl-saida");
    const erro = () => { saida.textContent = L("Histórico indisponível. Tente outro ativo ou período.", "History unavailable. Try another asset or period."); };
    try {
      await Promise.all([C.carregarListaTitulos(), G.carregar("_indices")]);
      if (!saida.isConnected || rodada !== atual) return;
      const titulos = window.TESOURO_TITULOS.titulos.filter(t => t.a_venda && ["selic","ipca","prefixado"].includes(t.tipo));
      const fundos = P.fundos().filter(f => f.historico?.length > 1);
      const tks = Object.keys(X.POR_TICKER).filter(t => X.POR_TICKER[t].cotacao[t]).sort();
      const q = new URLSearchParams(location.hash.split("?")[1]);
      const controle = document.getElementById("cl-controles");
      function campo(id,titulo,pares,padrao) {
        const opcoes = pares.map(([v,n]) => `<option value="${esc(v)}">${esc(n)}</option>`).join("");
        controle.insertAdjacentHTML("beforeend", `<label>${titulo}<select id="cl-${id}">${opcoes}</select></label>`);
        const el = document.getElementById("cl-" + id);
        el.value = pares.some(([v]) => v === q.get(id)) ? q.get(id) : padrao;
        return el;
      }
      if (!titulos.length) return erro();
      const acao = campo("acao",L("Ação","Stock"),tks.map(t => [t,t]),tks.includes("PETR4") ? "PETR4" : tks[0]);
      const titulo = campo("titulo","Tesouro",titulos.map(t => [t.t,t.curto]),titulos[0].t);
      const fii = campo("fii","FII",[["",L("Sem FII","Without FII")],...fundos.map(f=>[f.ticker,f.ticker])],"");
      const prazo = campo("meses",L("Período","Period"),[["1","1M"],["6","6M"],["12","12M"],["36","36M"],["60","60M"]],"12");
      let versao = 0;
      async function atualizar() {
        const v = ++versao, tk = acao.value, tt = titulo.value, meses = +prazo.value;
        const f = fundos.find(f => f.ticker === fii.value);
        const params = new URLSearchParams({acao:tk,titulo:tt,fii:fii.value,meses,moeda:X.estado.moeda,lang:X.estado.lingua});
        history.replaceState(null,"","#/classes?" + params);
        saida.textContent = L("Carregando históricos…","Loading history…");
        try {
          const [,t] = await Promise.all([G.carregar(tk),C.carregarSerie(tt)]);
          if (!saida.isConnected || v !== versao) return;
          const a = G.diario(tk);
          const total = Array.isArray(a.h.pv) && !f;
          const series = [
            {nome:tk, cor:"var(--c1)", dados:a.datas.map((d,i)=>[d, total ? a.tr[i] : a.aj[i]])},
            {nome:t.curto, cor:"var(--accent)", dados:t.datas.map((d,i)=>[d,t.precos[i]])}
          ];
          if (f) series.push({nome:f.ticker, cor:"var(--c3)", dados:f.historico});
          const usd = X.estado.moeda === "usd", ptax = usd && cambioDoDia(window.INDICES?.ptax);
          if (usd && !ptax) return erro();
          const res = alinhar(series,meses,ptax);
          if (!res) return erro();
          const {datas,linhas} = res;
          saida.innerHTML = `<h2>${total ? L("Retorno bruto acumulado","Cumulative gross return") : L("Variação das cotações sem proventos","Price changes excluding distributions")}</h2>
            <p>${X.data(datas[0])} – ${X.data(datas.at(-1))} · ${usd ? "US$" : "R$"} · ${datas.length} ${L("datas em comum","common dates")} ${res.parcial ? L(" · histórico parcial"," · partial history") : ""}</p>
            <div class="tabela-wrap"><table><thead><tr><th>${L("Ativo","Asset")}</th><th>${L("Variação","Change")}</th><th>${L("Maior queda","Max drawdown")}</th></tr></thead><tbody>
            ${linhas.map(l=>`<tr><td>${esc(l.nome)}</td><td class="num">${X.pct(l.variacao,2)}</td><td class="num">${X.pct(l.queda,2)}</td></tr>`).join("")}</tbody></table></div>
            <div id="cl-grafico" class="grafico"></div><p class="aviso">${total ?
              L("Ação com proventos brutos reinvestidos. Tesouro sem cupom pelo preço de recompra, sem impostos ou custos.", "Stock with gross payouts reinvested. Zero-coupon Treasury at its repurchase price, before taxes and costs.") :
              L("Faltam dados de proventos para o período. A comparação usa preços, sem distribuições, custos ou impostos. As ações têm ajuste por eventos societários. Confira eventuais desdobramentos dos fundos. O Tesouro sem cupom usa o preço de recompra.", "Distribution data is incomplete. All series exclude distributions, fees and taxes. Equity prices are adjusted for splits. Check fund splits separately. Zero-coupon Treasuries use repurchase prices.")}
            ${usd ? L("Somente datas com PTAX publicada.","Only dates with published PTAX.") : ""} ${L("Maior queda nas datas em comum. Fontes B3 e Tesouro Transparente.", "Drawdown on common dates. Sources B3 and Tesouro Transparente.")}</p>`;
          const el = document.getElementById("cl-grafico");
          const rotulos = datas.map(X.data);
          const desenhar = () => {
            const passo = Math.ceil(datas.length / Math.max(1,Math.floor(el.clientWidth / 85)));
            X.linhas(el,rotulos,linhas,X.pct,{limites:null,pontos:false,rotX:(_,i)=> (datas.length-1-i)%passo ? "" : datas[i].slice(2,7).replace("-","/")});
          };
          desenhar();
          if (window.ResizeObserver) {
            let largura = el.clientWidth;
            const obs = new ResizeObserver(() => {
              if (!el.isConnected) { obs.disconnect(); return; }
              if (largura === el.clientWidth) return;
              largura = el.clientWidth;
              desenhar();
            });
            obs.observe(el);
          }
        } catch { if(v === versao) erro(); }
      }
      controle.onchange = atualizar;
      atualizar();
    } catch { erro(); }
  }
  window.RealTermsClasses = {render,alinhar,cambioDoDia};
})();
