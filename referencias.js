/* Mesma moeda e mesmas datas em Carteira e Simular. Nenhuma extrapolação. */
(function () {
  "use strict";
  const cache = new WeakMap();
  function ler(serie, data) {
    if (!serie?.d0 || !Array.isArray(serie.dd)) return null;
    if (!cache.has(serie)) {
      const v = serie.v || serie.i;
      if (!v || v.length !== serie.dd.length + 1) return null;
      const mapa = new Map([[serie.d0,v[0]]]);
      let tempo = Date.parse(serie.d0);
      serie.dd.forEach((n,k) => {
        tempo += n * 86400000;
        mapa.set(new Date(tempo).toISOString().slice(0,10),v[k+1]);
      });
      cache.set(serie,mapa);
    }
    const x = cache.get(serie).get(data);
    return Number.isFinite(x) && x > 0 ? x : null;
  }
  const ptaxEm = (I,data) => ler(I?.ptax,data);
  const cdiEm = (I,data) => ler(I?.cdi,data);
  const cambio = I => I?.ptax ? data => ptaxEm(I,data) : null;
  const nomeCdi = (usd,en) => en ? (usd ? "CDI in USD" : "CDI in BRL") : (usd ? "CDI em US$" : "CDI em R$");
  function cdi(I,inicio,fim,usd) {
    const a = cdiEm(I,inicio), b = cdiEm(I,fim);
    const x = usd ? ptaxEm(I,inicio) : 1, y = usd ? ptaxEm(I,fim) : 1;
    if (fim < inicio || !a || !b || !x || !y) return null;
    return b/a * x/y - 1;
  }
  function ordem(m) {
    return /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? +m.slice(0,4)*12 + +m.slice(5) : NaN;
  }
  function ipca(I,inicio,fim,usd) {
    if (usd || !I?.ipca?.i || !I.ipca_ate || fim > I.ipca_ate || fim < inicio) return null;
    const serie = I.ipca, a = ordem(inicio) - ordem(serie.m0), b = ordem(fim) - ordem(serie.m0);
    if (!(a >= 0 && b >= a && b < serie.i.length)) return null;
    const base = a ? serie.i[a-1] : 1;
    return base > 0 && serie.i[b] > 0 ? serie.i[b]/base-1 : null;
  }
  window.RealTermsReferencias = {cambio,ptaxEm,cdiEm,cdi,ipca,nomeCdi,ibovEm:ler};
})();
