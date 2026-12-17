/* Panorama das listas, antes dos filtros da tabela. O setor global vale para as ações. */
(function () {
  "use strict";

  function previsibilidade(X) {
    const empresas = X.visiveis(), setor = X.setorAtivo();
    if (!empresas.length) return;
    const faixas = [
      { nome: X.t("nivel_alta"), limite: "≥ 75" },
      { nome: X.t("nivel_media"), limite: "50–74" },
      { nome: X.t("nivel_baixa"), limite: "< 50" },
    ].map(f => ({ ...f, valor: 0 }));
    let n = 0;
    for (const e of empresas) {
      const total = X.score(e)?.total;
      if (!Number.isFinite(total)) continue;
      const nivel = X.nivelScore(total);
      const linha = faixas.find(f => f.nome === nivel.txt);
      if (linha) { linha.valor++; n++; }
    }
    const quantidade = n === empresas.length ? n : n + "/" + empresas.length;
    const unidade = empresas.length === 1 ? X.L("empresa", "company") : X.L("empresas", "companies");
    return {
      titulo: X.L("Previsibilidade", "Predictability"),
      escopo: (setor?.curto || X.L("Todos os setores", "All sectors")) + " · " + quantidade + " " + unidade,
      linhas: faixas,
    };
  }

  function volumes(X) {
    const D = window.FIIS;
    const cambio = X.estado.moeda === "usd" ? X.D.ptax_atual?.valor : 1;
    if (!D?.cotacoes_em || !D.fundos?.length || !Number.isFinite(cambio) || cambio <= 0) return;
    // Mesmo pregão e mesma conversão da tabela. Ordenar uma cópia sem alterar a base.
    const fundos = D.fundos.filter(f => f.data === D.cotacoes_em && Number.isFinite(f.volume) && f.volume >= 0);
    if (!fundos.length) return;
    fundos.sort((a, b) => b.volume - a.volume);
    return {
      titulo: X.L("Maiores volumes", "Highest turnover"),
      escopo: X.L("Base de ", "Across ") + fundos.length + " FIIs · " + X.data(D.cotacoes_em),
      linhas: fundos.slice(0, 3).map(f => ({
        nome: f.ticker, valor: f.volume, texto: X.dinheiro(f.volume / cambio / 1000),
      })),
    };
  }

  function montar(pagina, intro) {
    const X = window.RealTerms;
    if (!X || !intro || (pagina !== "acoes" && pagina !== "fiis")) return;
    const dados = pagina === "acoes" ? previsibilidade(X) : volumes(X);
    intro.querySelector(".rt-faixa")?.remove();
    intro.classList.toggle("rt-com-faixa", !!dados);
    if (!dados) return;

    const figura = document.createElement("figure");
    figura.className = "rt-faixa rt-faixa-" + pagina;
    const max = Math.max(1, ...dados.linhas.map(l => l.valor));
    figura.innerHTML = `<figcaption><b>${X.esc(dados.titulo)}</b><span>${X.esc(dados.escopo)}</span></figcaption>
      <ul>${dados.linhas.map(l => {
        const rotulo = pagina === "fiis"
          ? `<a href="#/fiis/${encodeURIComponent(l.nome)}">${X.esc(l.nome)}</a>`
          : `<span>${X.esc(l.nome)} <small>${X.esc(l.limite)}</small></span>`;
        return `<li>${rotulo}<span class="rt-trilho" aria-hidden="true"><i style="width:${100*l.valor/max}%"></i></span>
          <b>${X.esc(l.texto ?? l.valor)}</b></li>`;
      }).join("")}</ul>`;
    intro.appendChild(figura);
  }

  window.RealTermsFaixa = { montar };
})();
