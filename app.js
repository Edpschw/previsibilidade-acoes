/* Real Terms — ranking e página da empresa a partir de window.DADOS (gerado por scripts/processar.py).
 * Valores na base estão em R$ mil. Em US$, fluxos usam a PTAX média do ano e saldos de balanço a PTAX do fim do ano.
 * Textos em i18n.js (PT/EN); rótulos curtos dos cards usam L(pt, en) aqui mesmo. */
(function () {
  "use strict";

  var D = window.DADOS, produto = window.RealTermsProduto;
  var MET = window.RealTermsMetricas;  // metricas.js: ROIC, mediana do setor, faixa histórica
  var EMPRESAS = D.empresas;
  var POR_TICKER = {};
  EMPRESAS.forEach(function (e) { e.tickers.forEach(function (t) { POR_TICKER[t] = e; }); });

  var SALDOS = { ativo_total: 1, pl: 1, pl_controladora: 1, divida_bruta: 1, caixa: 1, divida_liquida: 1, valor_mercado: 1 };

  var estado = {
    moeda: ler("moeda") || "brl",
    lingua: ler("lingua") || (/^pt/i.test(navigator.language || "") ? "pt" : "en"),
    ord: { col: "score", dir: -1 },
    filtros: { controle: "", segmento: "", exterior: false, semFin: false, faixas: {} },  // faixas: filtro por indicadores
    setor: "",  // filtro global de setor (chave = nome em português), vale para todas as abas
    periodo: 10,
  };

  // preferências do visitante; lê também as chaves da marca anterior (lastro-*) para ninguém perdê-las
  function ler(k) {
    try { return localStorage.getItem("realterms-" + k) || localStorage.getItem("lastro-" + k); } catch (e) { return null; }
  }
  function gravar(k, v) { try { localStorage.setItem("realterms-" + k, v); } catch (e) { /* sem storage */ } }

  // ---------------------------------------------------------------- idioma

  function t(k) {
    var d = window.I18N[estado.lingua] || window.I18N.pt;
    return d[k] != null ? d[k] : (window.I18N.pt[k] != null ? window.I18N.pt[k] : k);
  }
  function tf(k) {
    var args = arguments;
    return t(k).replace(/\{(\d)\}/g, function (m, n) { return args[+n + 1]; });
  }
  function L(pt, en) { return estado.lingua === "en" ? en : pt; }
  function mapa(tipo, v) { return estado.lingua === "en" ? (window.I18N_MAPAS[tipo][v] || v) : v; }
  function locale() { return estado.lingua === "en" ? "en-US" : "pt-BR"; }

  // ---------------------------------------------------------------- números

  function serie(e, chave) {
    var bruto = e.series[chave];
    if (estado.moeda === "brl" || chave === "acoes") return bruto;
    var tipo = SALDOS[chave] ? "fim" : "media";
    return bruto.map(function (v, i) {
      var p = D.ptax[String(e.anos[i])];
      return v == null || !p ? null : v / p[tipo];
    });
  }
  /** valor atual (cotação de hoje) em R$ → moeda da tela, pela PTAX mais recente */
  function hoje(v) { return v == null || estado.moeda === "brl" ? v : v / D.ptax_atual.valor; }
  /** fechamentos de fim de ano de um ticker na moeda da tela */
  function precosAno(e, tk) {
    var p = e.precos_ano[tk];
    if (!p) return null;
    return p.map(function (v, i) {
      if (v == null || estado.moeda === "brl") return v;
      var x = D.ptax[String(e.anos[i])];
      return x ? v / x.fim : null;
    });
  }
  function cotacaoDe(e, tk) { return e.cotacao[tk] || e.cotacao[e.ticker] || null; }
  function ultimo(arr) { return arr[arr.length - 1]; }
  function div(a, b) { return a == null || b == null || b === 0 ? null : a / b; }
  function simbolo() { return estado.moeda === "usd" ? "US$" : "R$"; }

  var NF = {};
  function nf(casas) {
    var k = locale() + casas;
    if (!NF[k]) NF[k] = new Intl.NumberFormat(locale(), { minimumFractionDigits: casas, maximumFractionDigits: casas });
    return NF[k];
  }

  /** valor em milhares → "R$ 12,3 bi" / "R$ 12.3 bn" */
  function dinheiro(vMil, curto) {
    if (vMil == null || isNaN(vMil)) return "–";
    if (vMil === 0) return curto ? "0" : simbolo() + " 0";
    var v = vMil * 1000, a = Math.abs(v), s, suf;
    var SUF = estado.lingua === "en" ? [" tn", " bn", " M", " k"] : [" tri", " bi", " mi", " mil"];
    if (a >= 1e12) { s = v / 1e12; suf = SUF[0]; }
    else if (a >= 1e9) { s = v / 1e9; suf = SUF[1]; }
    else if (a >= 1e6) { s = v / 1e6; suf = SUF[2]; }
    else if (a >= 1e3) { s = v / 1e3; suf = SUF[3]; }
    else { s = v; suf = ""; }
    var casas = Math.abs(s) >= 100 ? 0 : Math.abs(s) >= 10 ? 1 : 2;
    return (curto ? "" : simbolo() + " ") + nf(casas).format(s) + suf;
  }
  function porAcao(v) { return v == null || !isFinite(v) ? "–" : simbolo() + " " + nf(2).format(v); }
  function pct(v, casas) { return v == null || !isFinite(v) ? "–" : nf(casas == null ? 1 : casas).format(v * 100) + "%"; }
  function vezes(v) { return v == null || !isFinite(v) ? "–" : nf(2).format(v) + "x"; }
  function classe(v) { return v == null ? "" : v < 0 ? "neg" : ""; }
  function data(iso) {
    if (!iso) return "–";
    if (estado.lingua === "en") {
      var dt = new Date(iso + "T12:00:00Z");
      return dt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
    }
    return iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4);
  }

  /** quantidade de ações em formato curto: 12,89 bi · 345,2 mi · 18,6 mil */
  function qtd(v) {
    if (v == null) return "–";
    var a = Math.abs(v);
    if (a >= 1e9) return nf(2).format(v / 1e9) + L(" bi", " bn");
    if (a >= 1e6) return nf(1).format(v / 1e6) + L(" mi", " m");
    if (a >= 1e3) return nf(1).format(v / 1e3) + L(" mil", "k");
    return nf(0).format(v);
  }

  /** fator que leva a quantidade do fim do exercício k para a base de ações de hoje: produto dos
   *  eventos que vieram depois (e.eventos_acoes: ficha da B3, LPA reapresentado na DFP seguinte ou
   *  ajuste inferido da contagem). null antes de uma quebra de base (tipo "base"): mudança de base
   *  sem fator conhecido, como na abertura de capital; esses anos ficam sem valor por ação. */
  function fatorAjuste(e, k) {
    var f = 1, ano = e.anos[k];
    (e.eventos_acoes || []).forEach(function (ev) {
      if (f != null && ev.ano > ano) f = ev.tipo === "base" ? null : f * ev.fator;
    });
    return f;
  }
  /** o mesmo para a cotação do fim do exercício k: o evento vale a partir de ev.ano_preco, o
   *  primeiro fim de ano cotado na base nova (pode diferir do ano da contagem); ajuste sem
   *  ano_preco corrige só a contagem (erro de estimativa, não evento) e não mexe na cotação */
  function fatorPreco(e, k) {
    var f = 1, ano = e.anos[k];
    (e.eventos_acoes || []).forEach(function (ev) {
      var ap = ev.ano_preco === undefined ? ev.ano : ev.ano_preco;
      if (ev.tipo !== "base" && ap != null && ap > ano) f *= ev.fator;
    });
    return f;
  }
  var NOME_EVENTO = { desdobramento: ["Desdobramento", "Split"], grupamento: ["Grupamento", "Reverse split"],
    bonificacao: ["Bonificação", "Bonus shares"], ajuste: ["Ajuste de base", "Share basis adjustment"] };
  /** "Desdobramento 1:2" · "Grupamento 10:1" · "Bonificação 10%" · "Ajuste de base 1:3 (inferido)" */
  function textoEvento(ev) {
    if (ev.tipo === "base") return L("Quebra de base", "Share basis break");
    var nm = NOME_EVENTO[ev.tipo] || [ev.tipo, ev.tipo], nome = L(nm[0], nm[1]), f = ev.fator, txt;
    if (ev.tipo === "bonificacao") txt = nome + " " + nf(f - 1 < 0.1 ? 1 : 0).format((f - 1) * 100) + "%";
    else txt = nome + " " + (f >= 1 ? "1:" + nf(f % 1 ? 2 : 0).format(f) : nf(1 / f % 1 ? 2 : 0).format(1 / f) + ":1");
    if (ev.origem === "lpa") txt += L(" (pelo LPA reapresentado)", " (from restated EPS)");
    else if (ev.origem === "contagem") txt += L(" (inferido)", " (inferred)");
    return txt;
  }

  /** séries por ação, ano a ano, na moeda da tela (valores da DFP em R$ mil × 1000 / ações).
   *  A quantidade vai para a base de hoje: desdobramento, grupamento e bonificação não viram
   *  falso salto de diluição nem derrubam o lucro por ação dos anos anteriores. */
  function porAcaoAnual(e) {
    var s = e.series, bruta = s.acoes;
    var fatores = bruta.map(function (x, k) { return fatorAjuste(e, k); });
    var ac = bruta.map(function (x, k) { return x && fatores[k] != null ? x * fatores[k] : null; });
    var pa = function (chave) {
      var v = serie(e, chave);
      return v.map(function (x, k) { return x != null && ac[k] ? x * 1000 / ac[k] : null; });
    };
    var fco = serie(e, "fco"), capex = serie(e, "capex");
    return {
      acoes: ac, acoesBrutas: bruta, fatores: fatores,
      eventos: e.anos.map(function (a) { return (e.eventos_acoes || []).filter(function (ev) { return ev.ano === a; }); }),
      variacao: ac.map(function (x, k) { return k && x && ac[k - 1] ? x / ac[k - 1] - 1 : null; }),
      lpa: pa("lucro_controladora"),
      vpa: pa("pl_controladora"),
      dpa: pa("dividendos_pagos"),
      fclpa: e.financeiro ? ac.map(function () { return null; }) :
        fco.map(function (x, k) { return x != null && ac[k] ? (x - (capex[k] || 0)) * 1000 / ac[k] : null; }),
    };
  }

  function cagr(arr, n) {
    var fim = arr.length - 1, ini = fim - n;
    if (ini < 0) return null;
    var a = arr[ini], b = arr[fim];
    if (a == null || b == null || a <= 0 || b <= 0) return null;
    return Math.pow(b / a, 1 / n) - 1;
  }

  /** múltiplos: sempre calculados em R$ (razões não dependem da moeda) */
  function multiplos(e, vm, k) {
    var s = e.series, at = function (c) { return s[c][k]; };
    var lc = at("lucro_controladora"), pl = at("pl_controladora"), ebitda = at("ebitda"), dl = at("divida_liquida");
    var dvd = at("dividendos_pagos");
    return {
      pl: vm && lc > 0 ? vm / lc : null,
      pvp: vm && pl > 0 ? vm / pl : null,
      dy: vm && dvd != null ? dvd / vm : null,
      evEbitda: !e.financeiro && vm && ebitda > 0 && dl != null ? (vm + dl) / ebitda : null,
      psr: !e.financeiro && vm && at("receita") > 0 ? vm / at("receita") : null,
    };
  }

  /** múltiplos e retornos dos últimos 12 meses (DFP + ITR); null se a empresa não tem ITR recente */
  function doze(e) {
    var x = e.ttm, vm = e.valor_mercado;
    if (!x) return null;
    var lc = x.lucro_controladora, plc = x.pl_controladora, eb = x.ebitda, dl = x.divida_liquida, rec = x.receita;
    var conv = function (v) {
      if (v == null || estado.moeda === "brl") return v;
      var p = D.ptax[x.ate.slice(0, 4)];
      return p ? v / p.media : null;
    };
    return {
      ate: x.ate,
      pl: vm && lc > 0 ? vm / lc : null,
      pvp: vm && plc > 0 ? vm / plc : null,
      evEbitda: !e.financeiro && vm && eb > 0 && dl != null ? (vm + dl) / eb : null,
      psr: !e.financeiro && vm && rec > 0 ? vm / rec : null,
      roe: plc > 0 && lc != null ? lc / plc : null,
      mLiq: rec > 0 && x.lucro_liquido != null ? x.lucro_liquido / rec : null,
      dlEbitda: e.financeiro || !(eb > 0) || dl == null ? null : dl / eb,
      roic: e.financeiro ? null : MET.roic(x.ebit, plc, dl),
      lucroC: lc,
      receita: conv(rec), lucro: conv(x.lucro_liquido), dividendos: conv(x.dividendos_pagos),
    };
  }

  function dyPapel(e, tk) {
    return e.dy12m && e.dy12m[tk] != null ? e.dy12m[tk] : null;
  }

  /** Indicadores na moeda atual. Sem seleção, usa o papel principal. */
  function indicadores(e, tk) {
    var r = serie(e, "receita"), ll = serie(e, "lucro_liquido"), lc = serie(e, "lucro_controladora");
    var pl = serie(e, "pl_controladora"), ebitda = serie(e, "ebitda"), dl = serie(e, "divida_liquida");
    var acoes = ultimo(e.series.acoes);
    var fco = ultimo(serie(e, "fco")), capex = ultimo(serie(e, "capex")), dvd = ultimo(serie(e, "dividendos_pagos"));
    var m = multiplos(e, e.valor_mercado, e.anos.length - 1), cot = cotacaoDe(e, tk || e.ticker), d12 = doze(e);
    var base = d12 || m;
    return {
      preco: cot ? hoje(cot.preco) : null,
      vm: hoje(e.valor_mercado),
      liquidez: hoje(e.liquidez),
      d12: d12,
      pl: base.pl, pvp: base.pvp, evEbitda: base.evEbitda, psr: base.psr,
      roe12: d12 ? d12.roe : null, mLiq12: d12 ? d12.mLiq : null, dlEbitda12: d12 ? d12.dlEbitda : null,
      roic12: d12 ? d12.roic : null,
      // DY do papel na base do fechamento. A DFP é outra medida, não substitui o histórico.
      dy: dyPapel(e, tk || e.ticker),
      dyExercicio: m.dy,
      ano: ultimo(e.anos),
      receita: ultimo(r),
      lucro: ultimo(ll),
      lpa: acoes ? div(ultimo(lc) * 1000, acoes) : null,
      vpa: acoes ? div(ultimo(pl) * 1000, acoes) : null,
      dpa: acoes && dvd != null ? dvd * 1000 / acoes : null,
      roe: ultimo(pl) > 0 ? div(ultimo(lc), ultimo(pl)) : null,
      roa: div(ultimo(ll), ultimo(serie(e, "ativo_total"))),
      // em R$ (razão entre fluxo e saldo não deve depender da PTAX de cada um), a mesma conta do ranking
      roic: e.financeiro ? null : MET.roic(ultimo(e.series.ebit), ultimo(e.series.pl_controladora), ultimo(e.series.divida_liquida)),
      mBruta: e.financeiro ? null : div(ultimo(serie(e, "lucro_bruto")), ultimo(r)),
      mEbit: e.financeiro ? null : div(ultimo(serie(e, "ebit")), ultimo(r)),
      mEbitda: e.financeiro ? null : div(ultimo(ebitda), ultimo(r)),
      mLiq: div(ultimo(ll), ultimo(r)),
      dlEbitda: e.financeiro || !(ultimo(ebitda) > 0) ? null : div(ultimo(dl), ultimo(ebitda)),
      dlPl: e.financeiro || !(ultimo(pl) > 0) ? null : div(ultimo(dl), ultimo(pl)),
      dividaLiq: e.financeiro ? null : ultimo(dl),
      payout: ultimo(lc) > 0 && dvd != null ? dvd / ultimo(lc) : null,
      fcl: !e.financeiro && fco != null ? fco - (capex || 0) : null, // caixa operacional de banco mistura depósitos e crédito
      cagrRec: cagr(r, 5),
      cagrLuc: cagr(lc, 5),
      // métricas que dependem da quantidade de ações ao longo dos anos
      acoesCagr: cagr(porAcaoAnual(e).acoes, 5),        // < 0: recompras; > 0: emissões (diluição)
      lpaCagr: cagr(porAcaoAnual(e).lpa, 5),
      dpaCagr: cagr(porAcaoAnual(e).dpa, 5),
      fclpa: ultimo(porAcaoAnual(e).fclpa),
    };
  }

  function score(e) { return e.score[estado.moeda]; }
  function nivelScore(v) {
    if (v == null) return { txt: t("nivel_sem"), cor: "var(--muted)" };
    if (v >= 75) return { txt: t("nivel_alta"), cor: "var(--pos)" };
    if (v >= 50) return { txt: t("nivel_media"), cor: "var(--warn)" };
    return { txt: t("nivel_baixa"), cor: "var(--neg)" };
  }

  // ---------------------------------------------------------------- utilidades de DOM

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function $(sel, raiz) { return (raiz || document).querySelector(sel); }
  function $$(sel, raiz) { return Array.prototype.slice.call((raiz || document).querySelectorAll(sel)); }
  function nomeCurto(n) {
    return n.replace(/\s+(S\.?\/?A\.?|S\/A|SA)\b.*$/i, "").replace(/\s+-\s+em Recupera.*$/i, "")
      .toLowerCase().replace(/(^|[\s.(/-])([a-zà-ú])/g, function (m, a, b) { return a + b.toUpperCase(); })
      .replace(/\b(De|Da|Do|Das|Dos|E)\b/g, function (m) { return m.toLowerCase(); });
  }
  /** setor: classificação da B3 no idioma da tela; sem ela, a da CVM (em português) */
  function setor(e) {
    if (e.setor_b3) return e.setor_b3[estado.lingua] || e.setor_b3.pt;
    return e.setor.replace(/^Emp\. Adm\. Part\. ?- ?/, "");
  }

  // ---------------------------------------------------------------- filtro global de setor
  // Escolhido na barra sob o cabeçalho, vale para todas as abas e fica gravado no navegador. Mostra os
  // grupos de setores.js (os perfis setoriais do Ranking), não os 59 segmentos da B3: a chave é o id do
  // grupo, que não muda com o idioma; a tela mostra o nome no idioma atual.

  var GRUPOS = window.RealTermsSetores;
  function setorChave(e) { return GRUPOS.grupoDe(e).id; }
  function nomeGrupo(g, curto) { var par = curto ? g.curto : g.nome; return estado.lingua === "en" ? par[1] : par[0]; }

  function setores() {
    var por = {};
    EMPRESAS.forEach(function (e) {
      var g = GRUPOS.grupoDe(e);
      if (!por[g.id]) por[g.id] = { chave: g.id, nome: nomeGrupo(g), n: 0 };
      por[g.id].n++;
    });
    return Object.keys(por).map(function (k) { return por[k]; })
      .sort(function (a, b) { return a.nome.localeCompare(b.nome, locale()); });
  }

  /** empresas que as abas mostram: todas, ou só as do setor escolhido */
  function visiveis() {
    return estado.setor ? EMPRESAS.filter(function (e) { return setorChave(e) === estado.setor; }) : EMPRESAS;
  }

  /** grupo escolhido, como {chave, nome e nome curto no idioma da tela, n}; null sem filtro */
  function setorAtivo() {
    var g = estado.setor && GRUPOS.POR_ID[estado.setor];
    if (!g) return null;
    var lista = visiveis();
    return lista.length ? { chave: g.id, nome: nomeGrupo(g), curto: nomeGrupo(g, true), n: lista.length } : null;
  }

  let setorAnterior;
  function definirSetor(chave) {
    if (setorAnterior !== undefined) {
      const [rota, parametros] = location.hash.split("?");
      const opcoes = new URLSearchParams(parametros);
      opcoes.delete("selecao");
      history.replaceState(null, "", rota + (opcoes.toString() ? "?" + opcoes : ""));
      setorAnterior = undefined;
    }
    estado.setor = chave || "";
    gravar("setor", estado.setor);
    desenharFiltroSetor();
    redesenhar();
  }

  function desenharFiltroSetor() {
    var sel = $("#setor-global"), ativo = setorAtivo();
    sel.innerHTML = '<option value="">' + esc(t("todos_setores")) + " (" + EMPRESAS.length + ")</option>" + setores().map(function (s) {
      return '<option value="' + esc(s.chave) + '">' + esc(s.nome) + " (" + s.n + ")</option>";
    }).join("");
    sel.value = estado.setor;
    $("#filtro-setor").classList.toggle("ativo", !!ativo);
    $("#setor-limpar").hidden = !ativo;
    $("#setor-info").textContent = ativo ? tf("setor_ativo", ativo.n) : t("setor_dica");
    medirTopo();
  }
  function maiuscula(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  // ---------------------------------------------------------------- ranking

  function colunas() {
    return [
      { id: "ticker", rot: t("col_acao"), esq: true, val: function (e, i) { return i.ticker; } },
      { id: "setor", rot: t("col_setor"), esq: true, val: function (e) { return setor(e); } },
      { id: "score", rot: t("col_score"), val: function (e) { var s = score(e); return s ? s.total : null; } },
      { id: "preco", rot: t("col_preco"), val: function (e, i) { return i.preco; }, fmt: porAcao },
      { id: "vm", rot: t("col_vm"), val: function (e, i) { return i.vm; }, fmt: function (v) { return dinheiro(v); } },
      { id: "pl", rot: t("col_pl"), val: function (e, i) { return i.pl; }, fmt: vezes },
      { id: "plAjustado", rot: L("P/L ajust. ", "Adj. P/E ") + D.ano_final,
        val: function (e) { return produto.indice(e)?.plAjustado; }, fmt: vezes },
      { id: "pvp", rot: t("col_pvp"), val: function (e, i) { return i.pvp; }, fmt: vezes },
      { id: "dy", rot: t("col_dy"), val: function (e, i) { return i.dy; }, fmt: function (v) { return pct(v); } },
      { id: "roe", rot: t("col_roe"), val: function (e, i) { return i.d12 ? i.roe12 : i.roe; }, fmt: function (v) { return pct(v); } },
      { id: "roic", rot: t("col_roic"), val: function (e, i) { return i.d12 ? i.roic12 : i.roic; }, fmt: function (v) { return pct(v); } },
      { id: "mLiq", rot: t("col_mliq"), val: function (e, i) { return i.d12 ? i.mLiq12 : i.mLiq; }, fmt: function (v) { return pct(v); } },
      { id: "dlEbitda", rot: t("col_dlebitda"), val: function (e, i) { return i.d12 ? i.dlEbitda12 : i.dlEbitda; }, fmt: vezes },
      { id: "liquidez", rot: t("col_liq"), val: function (e, i) { return i.liquidez; }, fmt: function (v) { return v ? dinheiro(v / 1000) : "–"; } },
    ];
  }

  // ---------------------------------------------------------------- filtro por indicadores (lista #/acoes)
  // A pessoa digita "de" e "até" em cada indicador; o valor de cada empresa é o da coluna da tabela, na unidade
  // em que ela aparece: % como %, múltiplos em x, valor de mercado em bilhões e liquidez em milhões por dia,
  // na moeda da tela. Ferramenta de busca, sem recomendação (CVM 20): não há filtro pronto do tipo "baratas".
  var FAIXAS = [
    { col: "score", un: function () { return "0–100"; }, escala: 1 },
    { col: "pl", un: function () { return "x"; }, escala: 1 },
    { col: "plAjustado", un: function () { return "x"; }, escala: 1 },
    { col: "pvp", un: function () { return "x"; }, escala: 1 },
    { col: "dy", un: function () { return "%"; }, escala: 100 },
    { col: "roe", un: function () { return "%"; }, escala: 100 },
    { col: "roic", un: function () { return "%"; }, escala: 100 },
    { col: "mLiq", un: function () { return "%"; }, escala: 100 },
    { col: "dlEbitda", un: function () { return "x"; }, escala: 1 },
    { col: "vm", un: function () { return simbolo() + " " + L("bi", "bn"); }, escala: 1e-6 },        // R$ mil → bi
    { col: "liquidez", un: function () { return simbolo() + " " + L("mi", "m"); }, escala: 1e-6 },  // R$ → mi
  ];

  /** faixas com alguma ponta digitada: [{val(e, i) na unidade digitada, faixa {min, max}}] */
  function faixasAtivas() {
    var cols = {}, fx = estado.filtros.faixas;
    colunas().forEach(function (c) { cols[c.id] = c; });
    return FAIXAS.filter(function (f) { var v = fx[f.col]; return v && (v.min != null || v.max != null); }).map(function (f) {
      return { faixa: fx[f.col], val: function (e, i) { var v = cols[f.col].val(e, i); return v == null ? null : v * f.escala; } };
    });
  }

  function painelFaixas(cols) {
    var por = {}, fx = estado.filtros.faixas;
    cols.forEach(function (c) { por[c.id] = c; });
    var aberto = Object.keys(fx).some(function (k) { return fx[k].tmin || fx[k].tmax; });
    return '<details class="faixas cartao" id="f-faixas"' + (aberto ? " open" : "") + "><summary>" +
      L("Filtrar por indicadores", "Filter by metrics") + ' <span class="n-faixas" id="n-faixas"></span></summary>' +
      '<div class="faixas-grade">' + FAIXAS.map(function (f) {
        var c = por[f.col], v = fx[f.col] || {};
        var campo = function (ponta, ph, rot) {
          var txt = v["t" + ponta] || "";
          return '<input type="text" inputmode="decimal" autocomplete="off" data-ponta="' + ponta + '" placeholder="' + ph + '" value="' + esc(txt) + '"' +
            (txt && v[ponta] == null ? ' class="invalido"' : "") + ' aria-label="' + esc(c.rot + ", " + rot + " (" + f.un() + ")") + '">';
        };
        return '<div class="faixa" data-faixa="' + f.col + '"><span class="faixa-rot">' + c.rot + "</span>" +
          campo("min", L("de", "from"), L("mínimo", "minimum")) + campo("max", L("até", "to"), L("máximo", "maximum")) +
          '<span class="faixa-un">' + esc(f.un()) + "</span></div>";
      }).join("") + "</div>" +
      '<p class="mudo faixas-nota">' + L(
        "As pontas entram no filtro. Com um limite num indicador, saem as empresas sem esse número: bancos e seguradoras não têm ROIC nem Dív.líq./EBITDA. P/L negativo é prejuízo; para deixá-lo de fora, use 0 como mínimo. Os números são os da tabela (12 meses quando há). É uma ferramenta de busca, não uma recomendação.",
        "Bounds are inclusive. With a limit on a metric, companies without that number drop out: banks and insurers have no ROIC or net debt/EBITDA. A negative P/E means a loss; to leave it out, use 0 as the minimum. Numbers are the table's (trailing 12 months when available). This is a search tool, not a recommendation.") +
      ' <button type="button" class="filtro-setor-limpar" id="f-limpar">' + L("Limpar indicadores", "Clear metrics") + "</button></p></details>";
  }

  function opcoes(campo, rotulo) {
    var vals = {};
    visiveis().forEach(function (e) { var v = campo === "setor" ? setor(e) : e[campo]; vals[v] = (vals[v] || 0) + 1; });
    var nome = function (v) { return campo === "setor" ? v : mapa(campo, v); };
    return '<option value="">' + rotulo + "</option>" + Object.keys(vals)
      .sort(function (a, b) { return nome(a).localeCompare(nome(b), locale()); })
      .map(function (v) { return '<option value="' + esc(v) + '">' + esc(nome(v)) + " (" + vals[v] + ")</option>"; }).join("");
  }

  function telaRanking() {
    document.title = t("titulo");
    var app = $("#app"), cols = colunas();
    var anoIni = Math.min.apply(null, EMPRESAS.map(function (e) { return e.anos[0]; }));
    app.innerHTML =
      '<section class="intro"><h1>' + t("h1") + "</h1><p>" + esc(tf("intro", EMPRESAS.length, anoIni, D.ano_final)) + "</p></section>" +
      '<div class="filtros">' +
      '<select id="f-segmento" aria-label="' + t("rot_segmento") + '">' + opcoes("segmento", t("todos_segmentos")) + "</select>" +
      '<select id="f-controle" aria-label="' + t("rot_controle") + '">' + opcoes("controle", t("qualquer_controle")) + "</select>" +
      '<label class="check"><input type="checkbox" id="f-exterior"> ' + t("f_exterior") + "</label>" +
      '<label class="check"><input type="checkbox" id="f-semfin"> ' + t("f_semfin") + "</label>" +
      '<span class="contagem" id="contagem"></span></div>' +
      painelFaixas(cols) + produto.barraFiltros() +
      '<div class="tabela-wrap"><table id="ranking"><thead><tr>' +
      cols.map(function (c) { return '<th data-ord="' + c.id + '"' + (c.esq ? ' class="esq"' : "") + ">" + c.rot + "</th>"; }).join("") +
      "</tr></thead><tbody></tbody></table></div>";

    var f = estado.filtros;
    $("#f-segmento").value = f.segmento; $("#f-controle").value = f.controle;
    // valor que não existe no setor escolhido volta para "todos"
    if ($("#f-segmento").value !== f.segmento) f.segmento = "";
    if ($("#f-controle").value !== f.controle) f.controle = "";
    $("#f-exterior").checked = f.exterior; $("#f-semfin").checked = f.semFin;
    ["segmento", "controle"].forEach(function (k) {
      $("#f-" + k).addEventListener("change", function (ev) { f[k] = ev.target.value; corpoRanking(); });
    });
    $("#f-exterior").addEventListener("change", function (ev) { f.exterior = ev.target.checked; corpoRanking(); });
    $("#f-semfin").addEventListener("change", function (ev) { f.semFin = ev.target.checked; corpoRanking(); });
    $("#f-faixas").addEventListener("input", function (ev) {
      var inp = ev.target, linha = inp.closest && inp.closest("[data-faixa]");
      if (!linha || !inp.hasAttribute("data-ponta")) return;
      var col = linha.getAttribute("data-faixa"), ponta = inp.getAttribute("data-ponta");
      var v = f.faixas[col] || (f.faixas[col] = {});
      v["t" + ponta] = inp.value;
      v[ponta] = MET.numeroDigitado(inp.value);
      inp.classList.toggle("invalido", inp.value.trim() !== "" && v[ponta] == null);
      corpoRanking();
    });
    $("#f-limpar").addEventListener("click", function () {
      f.faixas = {};
      $$("#f-faixas input[data-ponta]").forEach(function (inp) { inp.value = ""; inp.classList.toggle("invalido", false); });
      corpoRanking();
    });
    $$("#ranking th[data-ord]").forEach(function (th) {
      th.addEventListener("click", function () {
        var col = th.getAttribute("data-ord");
        estado.ord = { col: col, dir: estado.ord.col === col ? -estado.ord.dir : (col === "ticker" || col === "setor" ? 1 : -1) };
        corpoRanking();
      });
    });
    $("#ranking tbody").addEventListener("click", function (ev) {
      if (ev.target.closest("button, a")) return;
      var tr = ev.target.closest("tr[data-t]");
      if (tr) location.hash = "#/" + tr.getAttribute("data-t");
    });
    produto.ligarFiltros(telaRanking);
    corpoRanking();
  }

  function corpoRanking() {
    var f = estado.filtros, cols = colunas();
    var ativas = faixasAtivas();
    var linhas = visiveis().filter(function (e) {
      return (!f.segmento || e.segmento === f.segmento) &&
        (!f.controle || e.controle === f.controle) && (!f.exterior || e.exterior.length) && (!f.semFin || !e.financeiro);
    }).flatMap(function (e) {
      return produto.papeisDaLista(e, f.favoritos).map(function (tk) {
        var i = indicadores(e, tk);
        i.ticker = tk;
        if (!e.cotacao[tk]) i.preco = null;
        return {e: e, i: i};
      });
    }).filter(function (l) {
      return ativas.every(function (a) { return MET.dentro(a.val(l.e, l.i), a.faixa); });
    });
    var nf = $("#n-faixas");
    if (nf) nf.textContent = ativas.length ? "· " + (ativas.length === 1 ? L("1 indicador", "1 metric") : ativas.length + " " + L("indicadores", "metrics")) : "";

    var col = cols.filter(function (c) { return c.id === estado.ord.col; })[0];
    linhas.sort(function (a, b) {
      var va = col.val(a.e, a.i), vb = col.val(b.e, b.i);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      if (typeof va === "string") return estado.ord.dir * va.localeCompare(vb, locale());
      return estado.ord.dir * (va - vb);
    });

    $$("#ranking th").forEach(function (th) {
      th.setAttribute("aria-sort", th.getAttribute("data-ord") === estado.ord.col ? (estado.ord.dir > 0 ? "ascending" : "descending") : "none");
    });
    var unidade = f.favoritos
      ? (linhas.length === 1 ? L("papel", "stock") : L("papéis", "stocks"))
      : (linhas.length === 1 ? L("empresa", "company") : L("empresas", "companies"));
    $("#contagem").textContent = tf("contagem", linhas.length + " " + unidade, data(D.cotacoes_em), D.ano_final, simbolo());

    $("#ranking tbody").innerHTML = linhas.length ? linhas.map(function (l) {
      var e = l.e, i = l.i, s = score(e), nv = nivelScore(s && s.total);
      var ext = e.exterior.length ? ' <span class="selo" title="' + esc(tf("tambem_em", e.exterior.map(function (p) { return mapa("pais", p); }).join(", "))) + '">ADR</span>' : "";
      if (produto.alerta(e)) ext += ' <a class="selo neg" href="#/qualidade/' + e.ticker + '">' + L("Revisão", "Review") + '</a>';
      var ano = i.ano < D.ano_final ? ' <span class="selo" title="' + esc(t("ultimo_exercicio")) + '">' + i.ano + "</span>" : "";
      return '<tr data-t="' + i.ticker + '">' +
        '<td><div class="tk"><b>' + produto.estrela(i.ticker) + '<a href="#/' + i.ticker + '">' + i.ticker + '</a>' + ext + ano + "</b><span>" + esc(nomeCurto(e.nome)) + "</span></div></td>" +
        '<td class="esq setor-cel" title="' + esc(setor(e)) + '">' + esc(setor(e)) + "</td>" +
        "<td>" + (s ? '<span class="barra-score" title="' + nv.txt + '"><i style="--w:' + s.total + "%;--cor:" + nv.cor + '"></i><b>' + s.total + "</b></span>" : '<span class="mudo">–</span>') + "</td>" +
        cols.slice(3).map(function (c) { var v = c.val(e, i); return '<td class="num ' + classe(v) + '">' + c.fmt(v) + (c.id === "plAjustado" && v != null && produto.indice(e).estimado ? "*" : "") + "</td>"; }).join("") +
        "</tr>";
    }).join("") : '<tr><td colspan="' + cols.length + '" class="vazio">' + t("nenhuma") + "</td></tr>";
  }

  // ---------------------------------------------------------------- empresa: resumo e selos

  /** Frase de resumo gerada a partir dos números (lucro, dívida, dividendos, tendência de 12 meses). */
  function resumo(e, i) {
    var s = e.series, partes = [];
    var idx = e.anos.map(function (a, k) { return k; }).filter(function (k) { return s.receita[k] != null && s.lucro_liquido[k] != null; }).slice(-10);
    var n = idx.length;
    if (n >= 3) {
      var pos = idx.filter(function (k) { return s.lucro_liquido[k] > 0; }).length;
      partes.push(pos === n ? tf("r_lucro_todos", n) : pos === 0 ? tf("r_lucro_nunca", n) : tf("r_lucro", pos, n));
    }
    if (!e.financeiro) {
      var dl = i.d12 ? e.ttm.divida_liquida : ultimo(s.divida_liquida);
      var eb = i.d12 ? e.ttm.ebitda : ultimo(s.ebitda);
      if (dl != null) {
        if (dl < 0) partes.push(t("r_caixa"));
        else if (eb != null && eb <= 0) partes.push(t("r_div_ebitda_neg"));
        else if (eb) {
          var x = dl / eb, txt = vezes(x);
          partes.push(tf(x < 1 ? "r_div_baixa" : x < 3 ? "r_div_mod" : "r_div_alta", txt));
        }
      }
    }
    var comDvd = idx.filter(function (k) { return s.dividendos_pagos[k] != null; });
    if (comDvd.length >= 3) {
      var pagou = comDvd.filter(function (k) { return s.dividendos_pagos[k] > 0; }).length;
      partes.push(pagou === comDvd.length ? t("r_dvd_todos") : pagou === 0 ? t("r_dvd_nunca") : tf("r_dvd", pagou, comDvd.length));
    }
    var fy = ultimo(s.lucro_controladora);
    if (i.d12 && i.d12.lucroC != null && fy > 0) {
      if (i.d12.lucroC < 0) partes.push(t("r_12m_prej"));
      else {
        var v = i.d12.lucroC / fy - 1;
        if (v > 0.2) partes.push(tf("r_12m_acima", pct(v, 0), i.ano));
        else if (v < -0.2) partes.push(tf("r_12m_abaixo", pct(-v, 0), i.ano));
      }
    }
    if (!partes.length) return "";
    var frase = partes.slice(0, -1).join(", ") + (partes.length > 1 ? L("; ", "; ") : "") + ultimo(partes);
    return maiuscula(frase) + ".";
  }

  function selos(e) {
    var out = [];
    var add = function (txt, cls, dica) { out.push('<span class="selo-h ' + (cls || "") + '"' + (dica ? ' title="' + esc(dica) + '"' : "") + ">" + esc(txt) + "</span>"); };
    add(setor(e), "forte");
    if (e.segmento && e.segmento !== "Não informado") add(mapa("segmento", e.segmento));
    if (/^Estatal/.test(e.controle)) add(t("selo_estatal"), "aviso");
    if (/^Estrangeiro/.test(e.controle)) add(t("selo_estrangeiro"));
    if (e.exterior.length) add(tf("selo_adr", e.exterior.map(function (p) { return mapa("pais", p); }).join(", ")));
    if (e.financeiro) add(t("selo_financeira"), "", t("dica_financeira"));
    if (e.individual) add(t("selo_individual"), "", t("dica_individual"));
    if (e.anos.length < 3) add(t("selo_ipo"), "", t("dica_ipo"));
    return out.join("");
  }

  /** Número de ações do formulário mais recente entregue à CVM (composição do capital da DFP ou do ITR). */
  function acoesEmpresa(e) {
    var c = e.acoes_cvm;
    if (!c) return "";
    var n = function (v) { return nf(0).format(v); };
    var tes = c.tesouraria_on + c.tesouraria_pn, circ = c.on + c.pn - tes;
    var itens = [
      [L("Ações em circulação", "Shares outstanding"), n(circ), L("Emitidas menos as em tesouraria", "Issued minus treasury shares")],
      [L("Ordinárias (ON)", "Common (ON)"), n(c.on), L("Ações com direito a voto, emitidas", "Voting shares issued")],
    ];
    if (c.pn) itens.push([L("Preferenciais (PN)", "Preferred (PN)"), n(c.pn), L("Ações com prioridade nos dividendos, emitidas", "Shares with dividend priority, issued")]);
    itens.push([L("Em tesouraria", "Treasury shares"), n(tes), L("Recompradas pela própria empresa; não recebem dividendos", "Bought back by the company; they receive no dividends")]);
    var fonte = (c.fonte === "ITR" ? L("formulário trimestral (ITR)", "quarterly filing (ITR)") : L("formulário anual (DFP)", "annual filing (DFP)")) + L(" de ", " of ") + data(c.data);
    // a B3 informa a quantidade de hoje: diferença grande costuma ser grupamento, desdobramento ou emissão depois do formulário
    var b = e.acoes_b3, aviso = "";
    if (b && b.on + b.pn > 0) {
      var razao = circ / (b.on + b.pn);
      if (razao < 0.95 || razao > 1.05) {
        aviso = '<p class="aviso">' + esc(L(
          "A B3 informa hoje " + n(b.on + b.pn) + " ações em circulação. A diferença costuma vir de grupamento, desdobramento ou emissão de ações depois do formulário, ou de erro no próprio formulário. O valor de mercado usa a contagem da B3.",
          "B3 reports " + n(b.on + b.pn) + " shares outstanding today. The gap usually comes from a reverse split, split or share issue after the filing, or from an error in the filing itself. Market cap uses the B3 count.")) + "</p>";
      }
    }
    return '<h3 style="margin:18px 0 8px">' + L("Número de ações", "Share count") + ' <span class="mudo sub" style="font-weight:400">· CVM, ' + esc(fonte) + "</span></h3>" +
      '<div class="grade-ind">' + itens.map(function (x) {
        return '<div class="ind"><div class="r"><abbr title="' + esc(x[2]) + '">' + x[0] + '</abbr></div><div class="v num">' + x[1] + "</div></div>";
      }).join("") + "</div>" + aviso;
  }

  /** Pagamentos aprovados e ainda por fazer (fichas da B3), dentro da seção de valuation. */
  function pagamentosEmpresa(e) {
    var hoje = new Date().toISOString().slice(0, 10);
    var itens = ((window.AGENDA && window.AGENDA.empresas[e.cnpj]) || []).filter(function (x) { return x.pag && x.pag >= hoje; }).slice(0, 6);
    if (!itens.length) return "";
    var moeda = function (v) { return (estado.moeda === "usd" ? "US$ " : "R$ ") + nf(4).format(estado.moeda === "usd" ? v / D.ptax_atual.valor : v); };
    return '<h3 style="margin:18px 0 8px">' + L("Pagamentos a receber", "Upcoming payments") + ' <a class="mini" href="#/agenda">' + L("agenda completa →", "full calendar →") + "</a></h3>" +
      '<div class="tabela-wrap"><table><thead><tr><th>Ticker</th><th class="esq">' + L("Tipo", "Type") + "</th><th>" +
      L("Por ação", "Per share") + "</th><th>Yield</th><th>" + L("Data-com", "Record date") + "</th><th>" + L("Pagamento", "Payment") + "</th></tr></thead><tbody>" +
      itens.map(function (x) {
        var p = (e.cotacao[x.t] || {}).preco;
        return "<tr><td>" + x.t + '</td><td class="esq">' + (x.tipo === "jcp" ? L("JCP", "Interest on equity") : x.tipo === "dividendo" ? L("Dividendo", "Dividend") : esc(x.tipo)) +
          '</td><td class="num">' + moeda(x.valor) + '</td><td class="num">' + (p ? pct(x.valor / p, 2) : "–") + "</td><td>" + data(x.com) + "</td><td>" + data(x.pag) + "</td></tr>";
      }).join("") + "</tbody></table></div>";
  }

  /** Caixa operacional inflado por capital de giro (Sanepar 2025): o fluxo de caixa livre não é recorrente. */
  function avisoCaixa(e, i) {
    var s = e.series, k = e.anos.length - 1;
    var fco = s.fco[k], eb = s.ebitda[k], giro = s.fco_giro ? s.fco_giro[k] : null;
    if (e.financeiro || !fco || !eb || eb <= 0 || fco <= 2 * eb || giro == null || giro < 0.5 * (fco - eb)) return "";
    var g = serie(e, "fco_giro")[k], f = serie(e, "fco")[k];
    return '<p class="aviso">' + esc(L(
      "O caixa operacional de " + i.ano + " (" + dinheiro(f) + ") inclui " + dinheiro(g) + " de variação de capital de giro, um efeito em geral pontual: o fluxo de caixa livre do ano não deve ser tomado como recorrente.",
      "Operating cash flow in " + i.ano + " (" + dinheiro(f) + ") includes " + dinheiro(g) + " from working-capital changes, usually a one-off: the year's free cash flow should not be taken as recurring.")) + "</p>";
  }

  // ---------------------------------------------------------------- empresa: comparação com o setor e com o próprio histórico
  // Referência de cada indicador = mediana das outras empresas do mesmo grupo setorial do ranking (setores.js); com
  // menos de 3 delas com valor, a mediana das outras empresas do site (metricas.js). Como numa tabela de comparáveis,
  // a própria empresa fica de fora: num grupo pequeno, ela mesma puxaria a mediana. Os indicadores de todas as
  // empresas saem da mesma função da página (indicadores) e são calculados uma vez por moeda.

  var INDICADORES = {};
  function todosIndicadores() {
    var k = estado.moeda;
    if (!INDICADORES[k]) INDICADORES[k] = EMPRESAS.map(function (x) { return { e: x, g: setorChave(x), i: indicadores(x) }; });
    return INDICADORES[k];
  }
  function valorDe(i, campo) { return typeof campo === "function" ? campo(i) : i[campo]; }
  /** dos 12 meses quando a empresa tem ITR depois do último balanço; senão, do último exercício */
  function recente(chave) { return function (i) { return i.d12 ? i.d12[chave] : i[chave]; }; }
  function aspas(s) { return "“" + s + "”"; }

  /** as outras empresas: do mesmo grupo setorial e do site */
  function outras(e) {
    var g = setorChave(e), todas = todosIndicadores().filter(function (x) { return x.e !== e; });
    return { grupo: todas.filter(function (x) { return x.g === g; }), todas: todas };
  }
  function referencia(e, campo) {
    var o = outras(e), v = function (x) { return valorDe(x.i, campo); };
    return MET.referencia(o.grupo.map(v), o.todas.map(v));
  }

  /** linha "Setor 7,2x" sob o valor de um card. ref = { campo, fmt, nfin }; nfin: não vale para bancos e seguradoras */
  function refHtml(e, ref) {
    if (!ref || (ref.nfin && e.financeiro)) return "";
    var r = referencia(e, ref.campo);
    if (!r) return "";
    var g = aspas(nomeGrupo(GRUPOS.grupoDe(e)));
    var tit = r.setor
      ? L("Mediana das outras " + r.n + " empresas do setor " + g + " acompanhadas pelo site, com a mesma conta",
          "Median of the other " + r.n + " companies in " + g + " covered by the site, same calculation")
      : L("Mediana das outras " + r.n + " empresas do site com este indicador: o setor " + g + " tem menos de 3 outras empresas com valor para comparar",
          "Median of the other " + r.n + " companies on the site with this metric: " + g + " has fewer than 3 other companies with a value to compare");
    return '<div class="ref" title="' + esc(tit) + '">' + (r.setor ? L("Setor ", "Sector ") : L("Geral ", "All companies ")) +
      '<b class="num">' + ref.fmt(r.v) + "</b></div>";
  }

  /** Tabela de comparáveis: a empresa, as outras do mesmo grupo setorial e as medianas das outras (do grupo e do site). */
  function comparacaoSetor(e, cap, ticker, indicadoresPapel) {
    var g = GRUPOS.grupoDe(e), o = outras(e);
    var eu = [{ e: e, i: indicadoresPapel }];
    var pares = o.grupo.slice().sort(function (a, b) { return (b.e.valor_mercado || 0) - (a.e.valor_mercado || 0); });
    var grupo = eu.concat(pares);
    var p0 = function (v) { return pct(v, 0); };
    var cols = [
      { rot: L("Valor de mercado", "Market cap"), campo: "vm", fmt: dinheiro, dica: L("Ações ON e PN × cotação de cada classe", "Common and preferred shares × each class's price") },
      { rot: L("P/L", "P/E"), campo: "pl", fmt: vezes, dica: L("Valor de mercado / lucro da controladora", "Market cap / net income to shareholders") },
      { rot: L("P/VP", "P/B"), campo: "pvp", fmt: vezes, dica: L("Valor de mercado / patrimônio da controladora", "Market cap / shareholders' equity") },
      { rot: L("DY 12m", "Yield 12m"), campo: "dy", fmt: pct, dica: L("Proventos brutos ajustados por papel nos 12 meses até o fechamento / preço do papel", "Adjusted gross payouts per security over 12 months through the close / closing price") },
      { rot: "EV/EBITDA", campo: "evEbitda", fmt: vezes, dica: L("(Valor de mercado + dívida líquida) / EBITDA", "(Market cap + net debt) / EBITDA") },
      { rot: "ROE", campo: recente("roe"), fmt: p0, dica: L("Lucro da controladora / patrimônio da controladora", "Net income to shareholders / shareholders' equity") },
      { rot: "ROIC", campo: recente("roic"), fmt: p0, dica: L("EBIT depois de 34% de IR e CSLL / (patrimônio da controladora + dívida líquida)", "EBIT after 34% income tax / (shareholders' equity + net debt)") },
      { rot: L("Margem líq.", "Net margin"), campo: recente("mLiq"), fmt: p0, dica: L("Lucro líquido / receita", "Net income / revenue") },
      { rot: L("Dív./EBITDA", "Debt/EBITDA"), campo: recente("dlEbitda"), fmt: vezes, dica: L("Dívida líquida / EBITDA", "Net debt / EBITDA") },
    ].filter(function (c) { return grupo.some(function (x) { return valorDe(x.i, c.campo) != null; }); });
    var cel = function (c, v) { return '<td class="num' + (v != null && v < 0 ? " neg" : "") + '">' + c.fmt(v) + "</td>"; };
    var corpo = grupo.map(function (x) {
      var nome = nomeCurto(x.e.nome), tk = x.e === e ? ticker : x.e.ticker;
      return "<tr" + (x.e === e ? ' class="atual"' : "") + '><td class="esq"><a href="#/' + esc(tk) + '">' + esc(tk) + "</a>" +
        '<span class="nome" title="' + esc(nome) + '">' + esc(nome) + "</span></td>" +
        cols.map(function (c) { return cel(c, valorDe(x.i, c.campo)); }).join("") + "</tr>";
    }).join("");
    var mediana = function (rot, dica, linhas, minimo) {
      return '<tr class="mediana"><td class="esq"><abbr title="' + esc(dica) + '">' + rot + "</abbr></td>" + cols.map(function (c) {
        var v = linhas.map(function (x) { return valorDe(x.i, c.campo); }).filter(function (v) { return v != null && isFinite(v); });
        return cel(c, v.length >= minimo ? MET.mediana(v) : null);
      }).join("") + "</tr>";
    };
    var rodape = (pares.length >= MET.MIN_GRUPO ? mediana(L("Mediana do setor", "Sector median"),
        L("Mediana das outras empresas do setor, sem a " + e.ticker + "; só com 3 ou mais valores na coluna", "Median of the other companies in the sector, excluding " + e.ticker + "; only with 3 or more values in the column"), pares, MET.MIN_GRUPO) : "") +
      mediana(L("Mediana geral", "Overall median"), L("Mediana das outras " + o.todas.length + " empresas acompanhadas pelo site", "Median of the other " + o.todas.length + " companies covered by the site"), o.todas, 1);
    var sub = nomeGrupo(g) + " · " + grupo.length + (grupo.length === 1 ? L(" empresa", " company") : L(" empresas", " companies"));
    return '<section class="cartao secao" id="s-setor"><div class="cab-secao"><h2>' + cap("s-setor") + L("Comparação com o setor", "Sector comparison") + "</h2>" +
      '<span class="mudo sub">' + esc(sub) + "</span></div>" +
      '<div class="tabela-wrap"><table class="tab-setor"><thead><tr><th class="esq">' + L("Empresa", "Company") + "</th>" +
      cols.map(function (c) { return '<th><abbr title="' + esc(c.dica) + '">' + c.rot + "</abbr></th>"; }).join("") + "</tr></thead><tbody>" +
      corpo + rodape + "</tbody></table></div>" +
      '<p class="aviso">' + esc(L(
        "Grupos de setores do ranking, com as empresas acompanhadas pelo site. Múltiplos sobre a cotação de hoje; ROE, ROIC, margem e dívida dos últimos 12 meses (do último exercício para quem não tem balanço trimestral mais novo). As medianas deixam esta empresa de fora, como numa tabela de comparáveis. Nos cards acima, \"Setor\" é a mediana das outras empresas do grupo quando 3 ou mais delas têm valor; com menos, \"Geral\" é a mediana das outras empresas do site. Bancos e seguradoras não têm EV/EBITDA, ROIC nem dívida líquida/EBITDA.",
        "Ranking sector groups, with the companies covered by the site. Multiples on today's price; ROE, ROIC, margin and debt over the last 12 months (latest fiscal year for companies without a newer quarterly filing). Medians leave this company out, as in a comparables table. In the cards above, \"Sector\" is the median of the group's other companies when 3 or more of them have a value; otherwise, \"All companies\" is the median of the other companies on the site. Banks and insurers have no EV/EBITDA, ROIC or net debt/EBITDA.")) + "</p></section>";
  }

  /** uma linha de "Múltiplos na história": rótulo, valor de hoje, trilho com os fins de ano e o texto; "" sem faixa */
  function linhaFaixa(it, pts) {
    var f = MET.faixa(pts, it.hoje);
    if (!f) return "";
    var ponto = function (v, cls, tit) {
      return '<i class="' + cls + (f.fora(v) ? " fora" : "") + '" style="left:' + (f.pos(v) * 100).toFixed(2) + '%" title="' + esc(tit) + '"></i>';
    };
    var trilho = '<div class="fx-trilho"><span class="fx-linha"></span>' +
      pts.filter(function (p) { return p.v != null && isFinite(p.v); }).map(function (p) { return ponto(p.v, "fx-ano", p.ano + ": " + it.fmt(p.v)); }).join("") +
      ponto(f.mediana, "fx-med", L("Mediana: ", "Median: ") + it.fmt(f.mediana)) +
      (f.hoje != null ? ponto(f.hoje, "fx-hoje", L("Hoje: ", "Today: ") + it.fmt(f.hoje)) : "") + "</div>";
    var anosTxt = function (k) { return k + (k === 1 ? L(" ano", " year") : L(" anos", " years")); };
    var iguais = f.hoje == null ? 0 : f.n - f.maiores - f.menores;
    var hojeTxt = f.hoje == null ? L("sem valor hoje", "no value today")
      : f.menores === f.n ? L("hoje maior que em todos os ", "today higher than in all ") + anosTxt(f.n)
      : f.maiores === f.n ? L("hoje menor que em todos os ", "today lower than in all ") + anosTxt(f.n)
      : L("hoje maior que em ", "today higher than in ") + f.menores + L(" de ", " of ") + anosTxt(f.n) + (iguais ? L(", igual em ", ", equal in ") + iguais : "");
    var txt = L("De ", "From ") + it.fmt(f.min.v) + " (" + f.min.ano + ")" + L(" a ", " to ") + it.fmt(f.max.v) + " (" + f.max.ano + ")" +
      L(" · mediana ", " · median ") + it.fmt(f.mediana) + " · " + hojeTxt;
    return '<div class="fx"><div class="fx-rot">' + it.rot + '</div><div class="fx-hoje-v num" title="' + esc(L("Hoje", "Today")) + '">' + it.fmt(it.hoje) + "</div>" +
      trilho + '<div class="fx-txt">' + esc(txt) + "</div></div>";
  }

  /** Onde cada múltiplo de hoje fica entre os fins de ano dos últimos 10 exercícios (dentro do valuation). */
  function historiaMultiplos(e, i) {
    var n = e.anos.length, ini = Math.max(0, n - 10), anos = e.anos.slice(ini);
    var mult = anos.map(function (a, j) { return multiplos(e, e.series.valor_mercado[ini + j], ini + j); });
    var itens = [
      { rot: L("P/L", "P/E"), campo: "pl", fmt: vezes, hoje: i.pl },
      { rot: L("P/VP", "P/B"), campo: "pvp", fmt: vezes, hoje: i.pvp },
      { rot: "EV/EBITDA", campo: "evEbitda", fmt: vezes, hoje: i.evEbitda },
      { rot: L("P/Receita", "P/Sales"), campo: "psr", fmt: vezes, hoje: i.psr },
    ];
    var primeiro = null, ultimoAno = null;
    var corpo = itens.map(function (it) {
      var pts = anos.map(function (a, j) { return { ano: a, v: mult[j][it.campo] }; });
      var html = linhaFaixa(it, pts);
      if (html) pts.forEach(function (p) {
        if (p.v == null || !isFinite(p.v)) return;
        if (primeiro == null || p.ano < primeiro) primeiro = p.ano;
        if (ultimoAno == null || p.ano > ultimoAno) ultimoAno = p.ano;
      });
      return html;
    }).join("");
    if (!corpo) return "";
    return '<h3 class="sub-bloco">' + L("Múltiplos na história", "Multiples over time") + ' <span class="mudo sub" style="font-weight:400">· ' +
      esc(L("fins de ano de " + primeiro + " a " + ultimoAno + " e hoje", "year-ends " + primeiro + " to " + ultimoAno + " and today")) + "</span></h3>" +
      '<div class="fx-legenda mudo" aria-hidden="true"><span><i class="fx-ano"></i>' + L("fim de ano", "year-end") + '</span><span><i class="fx-med"></i>' + L("mediana", "median") +
      '</span><span><i class="fx-hoje"></i>' + L("hoje", "today") + "</span></div>" +
      '<div class="fx-lista">' + corpo + "</div>" +
      '<p class="aviso">' + esc(L(
        "Cada ponto é um fim de ano: valor de mercado no último pregão do ano sobre o resultado do exercício (DFP). Hoje: os múltiplos dos cards acima, sobre a cotação de hoje e os últimos 12 meses. Anos com prejuízo, patrimônio ou EBITDA negativo ficam sem P/L, P/VP ou EV/EBITDA; valores acima de 3 vezes a mediana vão para a ponta da escala. Ficar acima ou abaixo do próprio histórico não diz se o preço está certo: juros, lucros e perspectivas mudam de um ano para outro.",
        "Each dot is a year-end: market cap on the year's last trading day over that fiscal year's results (annual filing). Today: the multiples in the cards above, on today's price and the last 12 months. Years with a loss, negative equity or negative EBITDA have no P/E, P/B or EV/EBITDA; values above 3 times the median sit at the edge of the scale. Being above or below its own history doesn't say whether the price is right: rates, earnings and prospects change from year to year.")) +
      '<span id="fx-nota-dy"></span></p>';
  }

  // ---------------------------------------------------------------- empresa: retorno e risco (histórico diário)
  // O histórico diário do ticker (data/historico/<TICKER>.js) e os índices do BCB (_indices.js) vêm sob demanda,
  // pelos mesmos arquivos e contas da aba Gráficos (graficos.js: carregar e diario). Retorno com os proventos
  // reinvestidos; volatilidade e maior queda sobre ele; mínima e máxima sobre a cotação na base de ações de hoje.

  var PERIODOS = [
    { meses: 1, rot: ["1 mês", "1 month"] }, { meses: 3, rot: ["3 meses", "3 months"] }, { meses: 6, rot: ["6 meses", "6 months"] },
    { ano: 1, rot: ["No ano", "Year to date"] }, { meses: 12, rot: ["12 meses", "12 months"] },
    { meses: 36, rot: ["3 anos", "3 years"] }, { meses: 60, rot: ["5 anos", "5 years"] }, { meses: 120, rot: ["10 anos", "10 years"] },
  ];
  var SEM_HISTORICO = function () { return '<p class="mudo">' + L("Sem histórico diário de cotações para este ticker.", "No daily price history for this ticker.") + "</p>"; };

  /** "Inclui as cotações de ELET3, código anterior da mesma ação": os códigos antigos que scripts/historico.py
   *  costurou ao histórico diário do ticker (h.cod, conferidos pelo preço contínuo na troca). São os mesmos
   *  que dão os fins de ano antes da troca em empresas.js (processar.py, precos_de_codigos_antigos). */
  function textoCodigosAntigos(tk) {
    var h = window.HIST && window.HIST[tk];
    var c = h && h.cod ? h.cod.map(function (x) { return x[0]; }) : [];
    if (!c.length) return "";
    var lista = c.length === 1 ? c[0] : c.slice(0, -1).join(", ") + L(" e ", " and ") + c[c.length - 1];
    return c.length === 1 ?
      L("Inclui as cotações de " + lista + ", código anterior da mesma ação.", "Includes prices of " + lista + ", the same share's previous ticker.") :
      L("Inclui as cotações de " + lista + ", códigos anteriores da mesma ação.", "Includes prices of " + lista + ", the same share's previous tickers.");
  }
  /** nota sob o gráfico de cotação de fim de ano: só quando o histórico do ticker do gráfico já chegou */
  function notaCodigosGrafico() {
    var el = document.getElementById("g-cotacao-cod"), tk = el && el.getAttribute("data-tk");
    if (!el) return;
    var txt = tk ? textoCodigosAntigos(tk) : "";
    el.textContent = txt ? " " + txt : "";
  }

  function secaoRisco(cap) {
    return '<section class="cartao secao" id="s-risco"><div class="cab-secao"><h2>' + cap("s-risco") + L("Retorno e risco", "Return and risk") + "</h2>" +
      '<span class="mudo sub" id="risco-sub"></span></div><div id="risco-corpo"><p class="mudo">' +
      L("Carregando o histórico diário…", "Loading daily history…") + "</p></div></section>";
  }

  /** app.js desenha a página antes de os outros scripts carregarem: espera o graficos.js */
  function quandoPronto(fn) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn, { once: true });
    else fn();
  }

  /** Carrega o histórico do ticker da página e os índices e desenha a seção. Com tudo já
   *  carregado, desenha na hora (a troca de moeda ou de idioma não faz a página pular) */
  function preencherRisco(e, tk) {
    var corpo = document.getElementById("risco-corpo"), G = window.RealTermsGraficos;
    if (!corpo) return;
    if (!G || !G.carregar) { corpo.innerHTML = SEM_HISTORICO(); return; }
    // Um principal já em cache não pode trocar o DY nem o risco da classe escolhida.
    if (window.HIST && window.HIST[tk] && window.INDICES) { desenharRisco(e, tk, corpo); return; }
    Promise.all([G.carregar(tk), G.carregar("_indices").catch(function () { return null; })]).then(function () {
      if (document.getElementById("risco-corpo") === corpo) desenharRisco(e, tk, corpo);
    }, function () {
      if (document.getElementById("risco-corpo") === corpo) corpo.innerHTML = SEM_HISTORICO();
    });
  }

  function desenharRisco(e, tk, corpo) {
    var d = window.RealTermsGraficos.diario(tk);
    if (!d || d.datas.length < 2) { corpo.innerHTML = SEM_HISTORICO(); return; }
    var I = window.INDICES, usd = estado.moeda === "usd";
    var datas = d.datas, fim = datas[datas.length - 1], anoFim = +fim.slice(0, 4);
    // em US$, cada dia pela PTAX do dia (a última publicada até ali)
    var ptax = I && I.ptax ? { datas: MET.datasDe(I.ptax.d0, I.ptax.dd), v: I.ptax.v } : null;
    var conv = function (dts, v) {
      if (!usd) return v;
      return v.map(function (x, i) { var k = ptax ? MET.ate(ptax.datas, dts[i]) : -1; return k >= 0 && x != null ? x / ptax.v[k] : null; });
    };
    var tr = conv(datas, d.tr), aj = conv(datas, d.aj);
    var cdi = null;
    if (I && I.cdi) { var dc = MET.datasDe(I.cdi.d0, I.cdi.dd); cdi = { datas: dc, v: conv(dc, I.cdi.i) }; }
    var comIpca = !usd && I && I.ipca;
    var aa = function (r, anos) { return r == null || !anos || r <= -1 ? null : Math.pow(1 + r, 1 / anos) - 1; };
    var sinal = function (v) { return v == null || !isFinite(v) ? "–" : (v > 0 ? "+" : "") + pct(v); };
    var cel = function (v, anos) {
      var x = aa(v, anos);
      return '<td class="num' + (v != null && v < 0 ? " neg" : "") + '">' + sinal(v) +
        (x != null ? '<span class="aa">' + pct(x) + L(" ao ano", " a year") + "</span>" : "") + "</td>";
    };
    var corpoTab = PERIODOS.map(function (p) {
      var desde = p.ano ? (anoFim - 1) + "-12-31" : MET.mesesAntes(fim, p.meses), anos = p.meses >= 36 ? p.meses / 12 : 0;
      var ipca = comIpca ? (p.ano ? MET.ipcaAno(I.ipca, anoFim) : MET.ipcaMeses(I.ipca, p.meses)) : null;
      return '<tr><td class="esq">' + L(p.rot[0], p.rot[1]) + "</td>" + cel(MET.variacao(datas, tr, desde), anos) + cel(MET.variacao(datas, aj, desde), anos) +
        (cdi ? cel(MET.variacao(cdi.datas, cdi.v, desde, fim), anos) : "") + (comIpca ? cel(ipca, anos) : "") + "</tr>";
    }).join("");
    var ipcaAte = comIpca ? MET.ipcaUltimo(I.ipca) : null;
    var mesAno = function (m) { return m ? (estado.lingua === "en" ? m.slice(5, 7) + "/" + m.slice(0, 4) : m.slice(5, 7) + "/" + m.slice(0, 4)) : ""; };
    var th = function (rot, dica) { return '<th><abbr title="' + esc(dica) + '">' + rot + "</abbr></th>"; };
    var tabela = '<div class="tabela-wrap"><table class="tab-retorno"><thead><tr><th class="esq">' + L("Período", "Period") + "</th>" +
      th(L("Com proventos", "Total return"), L("Cotação mais os proventos reinvestidos no pregão seguinte à data-com, sem impostos nem custos", "Price plus payouts reinvested on the trading day after the record date, before taxes and costs")) +
      th(L("Só cotação", "Price only"), L("Variação da cotação, na base de ações de hoje (desdobramentos e grupamentos ajustados)", "Price change, in today's share basis (splits and reverse splits adjusted)")) +
      (cdi ? th("CDI", usd ? L("CDI acumulado no período, convertido pela PTAX do começo e do fim", "CDI accumulated over the period, converted at the start and end PTAX rates") : L("CDI acumulado no período (Banco Central)", "CDI accumulated over the period (Central Bank)")) : "") +
      (comIpca ? th("IPCA", L("Inflação dos últimos meses publicados pelo IBGE, até ", "Inflation over the latest months published by IBGE, through ") + mesAno(ipcaAte)) : "") +
      "</tr></thead><tbody>" + corpoTab + "</tbody></table></div>";

    // risco
    var umAno = MET.mesesAntes(fim, 12), cinco = MET.mesesAntes(fim, 60), dez = MET.mesesAntes(fim, 120);
    var quedaSub = function (q) {
      if (!q || !(q.queda < 0)) return [];
      return [L("De ", "From ") + data(q.pico) + L(" a ", " to ") + data(q.fundo),
        q.volta ? L("Voltou ao pico em ", "Back to the peak on ") + data(q.volta) : L("Ainda abaixo do pico", "Still below the peak")];
    };
    // sub: texto ou lista de linhas sob o valor
    var cartao = function (rot, val, dica, sub) {
      var linhas = [].concat(sub || []).filter(Boolean);
      return '<div class="ind"><div class="r"><abbr title="' + esc(dica) + '">' + rot + '</abbr></div><div class="v' + (/^-/.test(val) ? " neg" : "") + '">' + val + "</div>" +
        linhas.map(function (x) { return '<div class="sub">' + esc(x) + "</div>"; }).join("") + "</div>";
    };
    var vol = function (desde, rot, txt) {
      var v = MET.volatilidade(datas, tr, desde);
      return cartao(rot, pct(v), L("Desvio-padrão dos retornos diários com proventos " + txt + ", anualizado (× √252): mede o tamanho das oscilações, não a direção.",
        "Standard deviation of daily total returns " + txt + ", annualized (× √252): measures how large the swings are, not their direction."), v != null ? L("ao ano", "a year") : "");
    };
    var queda = function (desde, rot, txt) {
      var q = MET.quedaMaxima(datas, tr, desde);
      return cartao(rot, q ? pct(q.queda) : "–", L("Maior perda do pico ao fundo " + txt + ", com os proventos reinvestidos.", "Largest peak-to-trough loss " + txt + ", with payouts reinvested."), quedaSub(q));
    };
    var ex = MET.extremos(datas, aj, umAno), ult = aj[aj.length - 1];
    var cards = '<div class="grade-ind">' +
      vol(umAno, L("Volatilidade 12m", "Volatility 12m"), L("dos últimos 12 meses", "over the last 12 months")) +
      vol(cinco, L("Volatilidade 5 anos", "Volatility 5y"), L("dos últimos 5 anos", "over the last 5 years")) +
      queda(cinco, L("Maior queda em 5 anos", "Max drawdown 5y"), L("nos últimos 5 anos", "over the last 5 years")) +
      queda(dez, L("Maior queda em 10 anos", "Max drawdown 10y"), L("nos últimos 10 anos", "over the last 10 years")) +
      (ex ? cartao(L("Mínima de 12 meses", "12-month low"), porAcao(ex.min.v), L("Menor fechamento dos últimos 12 meses, na base de ações de hoje", "Lowest close over the last 12 months, in today's share basis"), data(ex.min.d)) +
        cartao(L("Máxima de 12 meses", "12-month high"), porAcao(ex.max.v), L("Maior fechamento dos últimos 12 meses, na base de ações de hoje", "Highest close over the last 12 months, in today's share basis"), data(ex.max.d)) +
        cartao(L("Hoje vs. máxima 12m", "Today vs 12m high"), pct(ult / ex.max.v - 1), L("Último fechamento em relação ao maior fechamento dos últimos 12 meses", "Latest close relative to the highest close over the last 12 months"), porAcao(ult)) : "") +
      "</div>";

    var sub = document.getElementById("risco-sub");
    if (sub) sub.textContent = tk + L(" · até ", " · through ") + data(fim) + (usd ? L(" · em US$", " · in US$") : "");
    corpo.innerHTML = tabela + '<h3 class="sub-bloco">' + L("Risco", "Risk") + "</h3>" + cards +
      '<p class="aviso">' + esc(L(
        "Retorno com proventos: dividendos, JCP (bruto) e rendimentos reinvestidos no fechamento do pregão seguinte à data-com, sem impostos nem custos. " +
        (comIpca ? "IPCA: os últimos 1, 3, 6, 12, 36, 60 e 120 meses publicados (até " + mesAno(ipcaAte) + ") e, no ano, de janeiro até lá. " : "") +
        (usd ? "Em US$, cada fechamento pela PTAX do dia. " : "") +
        "Volatilidade e maior queda sobre o retorno com proventos; mínima e máxima sobre a cotação. Retorno passado não garante retorno futuro.",
        "Total return: dividends, interest on equity (gross) and other payouts reinvested at the close of the trading day after the record date, before taxes and costs. " +
        (comIpca ? "IPCA: the latest 1, 3, 6, 12, 36, 60 and 120 months published (through " + mesAno(ipcaAte) + ") and, year to date, from January through then. " : "") +
        (usd ? "In US$, each close at that day's PTAX rate. " : "") +
        "Volatility and drawdown use total return; low and high use the price. Past returns don't guarantee future returns.")) +
      (textoCodigosAntigos(tk) ? " " + esc(textoCodigosAntigos(tk)) : "") + "</p>";
    notaCodigosGrafico();
    linhaDividendos(e, tk, d);
  }

  /** linha de dividend yield nos múltiplos na história, com os proventos do ticker (B3) e a cotação do fim de cada ano */
  function linhaDividendos(e, tk, d) {
    var lista = document.querySelector(".fx-lista");
    if (!lista || lista.getAttribute("data-dy")) return;
    var pts = MET.dyAnual(d.datas, d.aj, d.prov, e.anos.slice(-10));
    var html = linhaFaixa({ rot: L("DY ", "Yield ") + tk, fmt: function (v) { return pct(v, 2); }, hoje: dyPapel(e, tk) }, pts);
    if (!html) return;
    lista.setAttribute("data-dy", "1");
    lista.insertAdjacentHTML("beforeend", html);
    var nota = document.getElementById("fx-nota-dy");
    if (nota) nota.textContent = L(" No DY, os proventos em dinheiro de " + tk + " com data-com no ano sobre a cotação do último pregão do ano; hoje, os dos últimos 12 meses sobre a cotação de hoje.",
      " For the yield, " + tk + "'s cash payouts with record date in the year over the year's last close; today, those of the last 12 months over today's price.");
  }

  // ---------------------------------------------------------------- empresa

  function componentes() {
    return [
      { id: "lucro", peso: 30, nome: L("Lucro positivo", "Positive earnings"), desc: L("Fração dos anos com lucro líquido acima de zero.", "Share of years with net income above zero.") },
      { id: "margem", peso: 25, nome: L("Margem estável", "Stable margin"), desc: L("Quanto menos a margem líquida oscila, maior a nota. Desvio de 15 p.p. ou mais zera.", "The less the net margin swings, the higher the score. A 15-point standard deviation or more scores zero.") },
      { id: "receita", peso: 15, nome: L("Receita estável", "Stable revenue"), desc: L("Oscilação do crescimento anual da receita. Desvio de 30 p.p. ou mais zera.", "Volatility of annual revenue growth. A 30-point standard deviation or more scores zero.") },
      { id: "tendencia", peso: 15, nome: L("Crescimento constante", "Steady growth"), desc: L("Quanto a receita segue uma reta ascendente (R²). Tendência de queda zera.", "How closely revenue follows a rising straight line (R²). A falling trend scores zero.") },
      { id: "dividendos", peso: 15, nome: L("Dividendos regulares", "Regular dividends"), desc: L("Fração dos anos com dividendos ou JCP pagos.", "Share of years with dividends or interest on equity paid.") },
    ];
  }

  /** seções da página: [id, chave do rótulo] na ordem em que aparecem */
  function secoesDe(i, e) {
    var s = [["s-valuation", "sec_valuation"], ["s-risco", "sec_risco"]];
    if (i.d12) s.push(["s-12m", "sec_12m"]);
    s.push(["s-fund", "sec_fund"], ["s-setor", "sec_setor"]);
    // dados conferidos da base-dfp (dfp.js), só nas empresas do piloto
    if (e && window.RealTermsDFP) s.push.apply(s, window.RealTermsDFP.secoes(e));
    s.push(["s-hist", "sec_hist"], ["s-indice", "sec_indice"], ["s-dem", "sec_dem"], ["s-metodo", "sec_metodo"]);
    return s;
  }
  function capitulo(secs, id) {
    var k = secs.map(function (x) { return x[0]; }).indexOf(id);
    return '<span class="capitulo">' + (k < 9 ? "0" : "") + (k + 1) + "</span>";
  }

  function telaEmpresa(ticker) {
    var e = POR_TICKER[ticker];
    var app = $("#app");
    if (!e) {
      app.innerHTML = '<a class="voltar" href="#/acoes">' + t("voltar") + '</a><div class="cartao vazio">' + tf("nao_encontrado", esc(ticker)) + "</div>";
      return;
    }
    document.title = ticker + " · " + nomeCurto(e.nome) + " · Real Terms";
    estado.ticker = ticker;
    var i = indicadores(e, ticker), s = score(e), nv = nivelScore(s && s.total), cot = cotacaoDe(e, ticker);
    var secs = secoesDe(i, e);
    var raio = 44, circ = 2 * Math.PI * raio;
    var arco = s ? circ * s.total / 100 : 0;
    var frase = resumo(e, i);

    // --- cabeçalho
    var stat = function (rot, val) { return '<div class="stat"><span>' + rot + '</span><b class="num">' + val + "</b></div>"; };
    var cab =
      '<a class="voltar" href="#/acoes">' + t("voltar") + "</a>" +
      '<section class="cartao hero">' +
      '<div class="hero-principal">' +
      "<h1>" + esc(nomeCurto(e.nome)) + " " + produto.estrela(ticker) + "</h1>" +
      '<div class="tickers">' + e.tickers.map(function (tk) { return '<a class="chip' + (tk === ticker ? " ativo" : "") + '" href="#/' + tk + '">' + tk + "</a>"; }).join("") + "</div>" +
      (window.REALTERMS_ATALHOS === false ? "" :
        '<div class="cart-atalhos"><a class="botao botao-p" href="#/carteira/' + ticker + '/compra">' + L("Registrar compra","Record purchase") +
        '</a><a class="botao botao-p sec" href="#/simular/' + ticker + '">' + L("Simular","Simulate") +
        '</a><a class="botao botao-p sec" href="#/comparar/' + ticker + '">' + L("Comparar","Compare") + "</a></div>" +
        '<p class="cart-favorito mudo">' + L("A estrela salva nos favoritos. Para incluir na carteira, registre a compra.",
        "The star saves a favorite. Record a purchase to add a holding.") + "</p>") +
      (cot ? '<div class="hero-preco"><span class="preco num">' + porAcao(hoje(cot.preco)) + "</span>" +
        '<span class="mudo">' + esc(tf("fechamento", ticker, data(cot.data))) + (e.cotacao[ticker] ? "" : esc(tf("sem_negocio_ticker", e.ticker))) + "</span></div>"
        : '<div class="hero-preco mudo">' + t("sem_negocios") + "</div>") +
      (frase ? '<p class="resumo">' + esc(frase) + "</p>" : "") +
      '<div class="selos">' + selos(e) + "</div>" +
      '<div class="stats">' +
      stat(t("st_vm"), dinheiro(i.vm)) + stat(t("st_pl"), vezes(i.pl)) + stat(t("st_dy") + " · " + esc(ticker), pct(i.dy, 2)) +
      stat(t("st_liq"), i.liquidez ? dinheiro(i.liquidez / 1000) + t("por_dia") : "–") +
      "</div>" +
      produto.destaque(e) +
      (e.site ? '<a class="site" href="' + esc(/^https?:/.test(e.site) ? e.site : "https://" + e.site) + '" target="_blank" rel="noopener">' + esc(e.site.replace(/^https?:\/\//, "")) + " ↗</a>" : "") +
      "</div>" +
      '<div class="score-box"><svg class="anel" viewBox="0 0 104 104" aria-hidden="true"><circle class="fundo" cx="52" cy="52" r="' + raio + '"/>' +
      (s ? '<circle cx="52" cy="52" r="' + raio + '" stroke="' + nv.cor + '" style="--arco:' + arco + '" stroke-dasharray="' + arco + " " + circ + '" stroke-linecap="round" transform="rotate(-90 52 52)"/>' : "") +
      '<text x="52" y="53">' + (s ? s.total : "–") + "</text></svg>" +
      '<div><div class="rot">' + t("previsibilidade") + '</div><div class="nivel" style="color:' + nv.cor + '">' + nv.txt + "</div>" +
      '<div class="mudo janela">' + (s ? esc(tf("janela_score", s.anos[0], s.anos[1], simbolo())) : t("menos_5")) + "</div>" +
      '<a class="mini" href="#" data-ir="s-indice">' + L("Como sai o índice ↓", "How it is built ↓") + "</a></div></div>" +
      "</section>";

    // --- navegação por seções
    var nav = '<nav class="secoes lateral" aria-label="' + esc(t("secoes")) + '"><div class="secoes-trilho"><i></i></div><ol>' +
      secs.map(function (x, k) {
        return '<li><a href="#" data-ir="' + x[0] + '"><span class="n">' + (k < 9 ? "0" : "") + (k + 1) + '</span><span class="r">' + t(x[1]) + "</span></a></li>";
      }).join("") + "</ol></nav>";

    // --- cards
    // 5º item: referência do setor sob o valor (refHtml); nfin = não vale para bancos e seguradoras
    var ref = function (campo, fmt, nfin) { return { campo: campo, fmt: fmt, nfin: nfin }; };
    var p0 = function (v) { return pct(v, 0); };
    var valuation = [
      [L("P/L", "P/E"), vezes(i.pl), L("Valor de mercado / lucro da controladora ", "Market cap / net income attributable to shareholders ") + (i.d12 ? L("dos 12 meses até ", "over the 12 months to ") + data(i.d12.ate) : L("de ", "for ") + i.ano), null, ref("pl", vezes)],
      [L("P/VP", "P/B"), vezes(i.pvp), L("Valor de mercado / patrimônio da controladora ", "Market cap / shareholders' equity ") + (i.d12 ? L("em ", "on ") + data(i.d12.ate) : L("no fim de ", "at year-end ") + i.ano), null, ref("pvp", vezes)],
      [L("DY 12 meses", "Yield, 12 months") + " · " + esc(ticker), pct(i.dy, 2), i.dy == null ?
        L("Sem histórico completo e conciliado para este papel.", "No complete matching history for this security.") :
        L("Proventos brutos por papel com data-com nos 12 meses até ", "Gross payouts per security with record date in the 12 months through ") +
        data(cot.data) + L(", ajustados por eventos societários e divididos pelo fechamento.", ", adjusted for corporate actions and divided by the closing price."), null, ref("dy", pct)],
      [L("DY do exercício", "Yield, fiscal year"), pct(i.dyExercicio), L("Dividendos e JCP pagos em ", "Dividends and interest on equity paid in ") + i.ano + L(" (fluxo de caixa da DFP) / valor de mercado atual", " (cash flow statement) / current market cap"), null, ref("dyExercicio", pct)],
      ["EV/EBITDA", vezes(i.evEbitda), L("(Valor de mercado + dívida líquida) / EBITDA", "(Market cap + net debt) / EBITDA") + (i.d12 ? L(" dos últimos 12 meses", ", trailing 12 months") : ""), null, ref("evEbitda", vezes, 1)],
      [L("P/Receita", "P/Sales"), vezes(i.psr), L("Valor de mercado / receita", "Market cap / revenue") + (i.d12 ? L(" dos últimos 12 meses", ", trailing 12 months") : ""), null, ref("psr", vezes, 1)],
      [L("Valor de mercado", "Market cap"), dinheiro(i.vm), e.acoes_b3 ? L("Ações ON e PN atuais segundo a B3, sem tesouraria, × cotação de cada classe", "Current common and preferred shares per B3, ex-treasury, × each class's price") : L("Ações ON e PN da DFP × cotação de cada classe", "Common and preferred shares from the annual filing × each class's price")],
    ];
    var doze12 = i.d12 ? [
      [L("Receita 12m", "Revenue TTM"), dinheiro(i.d12.receita), L("Receita dos 12 meses até ", "Revenue over the 12 months to ") + data(i.d12.ate)],
      [L("Lucro 12m", "Net income TTM"), dinheiro(i.d12.lucro), L("Lucro líquido dos 12 meses até ", "Net income over the 12 months to ") + data(i.d12.ate)],
      [L("Margem líquida 12m", "Net margin TTM"), pct(i.d12.mLiq), L("Lucro / receita dos últimos 12 meses", "Net income / revenue, trailing 12 months"), null, ref(recente("mLiq"), pct)],
      [L("ROE 12m", "ROE TTM"), pct(i.d12.roe), L("Lucro da controladora 12m / patrimônio em ", "Trailing net income to shareholders / equity on ") + data(i.d12.ate), null, ref(recente("roe"), pct)],
      [L("ROIC 12m", "ROIC TTM"), pct(i.d12.roic), L("EBIT dos 12 meses depois de 34% de IR e CSLL / (patrimônio da controladora + dívida líquida) em ", "Trailing EBIT after 34% income tax / (shareholders' equity + net debt) on ") + data(i.d12.ate) +
        L(": quanto o negócio rende sobre todo o capital aplicado, dos sócios e dos credores. Não se aplica a bancos e seguradoras.", ": what the business earns on all the capital invested, by shareholders and lenders. Not applicable to banks and insurers."), null, ref(recente("roic"), pct, 1)],
      [L("Dív. líq./EBITDA 12m", "Net debt/EBITDA TTM"), vezes(i.d12.dlEbitda), L("Dívida líquida em ", "Net debt on ") + data(i.d12.ate) + L(" / EBITDA dos últimos 12 meses", " / trailing 12-month EBITDA"), null, ref(recente("dlEbitda"), vezes, 1)],
      [L("Dividendos pagos 12m", "Dividends paid TTM"), dinheiro(i.d12.dividendos), L("Dividendos e JCP pagos nos 12 meses (fluxo de caixa)", "Dividends and interest on equity paid over 12 months (cash flow)")],
    ] : null;
    var cards = [
      [L("Receita", "Revenue"), dinheiro(i.receita), L("Receita líquida do exercício", "Net revenue for the fiscal year")],
      [L("Lucro líquido", "Net income"), dinheiro(i.lucro), L("Lucro consolidado, inclui minoritários", "Consolidated, includes minority interests")],
      [L("LPA", "EPS"), porAcao(i.lpa), L("Lucro da controladora por ação em circulação", "Net income to shareholders per share outstanding")],
      [L("VPA", "Book value/share"), porAcao(i.vpa), L("Patrimônio da controladora por ação", "Shareholders' equity per share")],
      ["ROE", pct(i.roe), L("Lucro da controladora / patrimônio da controladora", "Net income to shareholders / shareholders' equity"), null, ref("roe", pct)],
      ["ROA", pct(i.roa), L("Lucro líquido / ativo total", "Net income / total assets"), null, ref("roa", pct)],
      ["ROIC", pct(i.roic), L("EBIT depois de 34% de IR e CSLL / (patrimônio da controladora + dívida líquida): quanto o negócio rende sobre todo o capital aplicado, dos sócios e dos credores. Não se aplica a bancos e seguradoras.",
        "EBIT after 34% income tax / (shareholders' equity + net debt): what the business earns on all the capital invested, by shareholders and lenders. Not applicable to banks and insurers."), null, ref("roic", pct, 1)],
      [L("Margem bruta", "Gross margin"), pct(i.mBruta), L("Resultado bruto / receita", "Gross profit / revenue"), null, ref("mBruta", pct, 1)],
      [L("Margem EBIT", "EBIT margin"), pct(i.mEbit), L("Resultado antes do financeiro / receita", "Operating income / revenue"), null, ref("mEbit", pct, 1)],
      [L("Margem EBITDA", "EBITDA margin"), pct(i.mEbitda), L("EBIT + depreciação e amortização do fluxo de caixa", "EBIT + depreciation and amortization from the cash flow statement"), null, ref("mEbitda", pct, 1)],
      [L("Margem líquida", "Net margin"), pct(i.mLiq), L("Lucro líquido / receita", "Net income / revenue"), null, ref("mLiq", pct)],
      [L("Dív. líquida", "Net debt"), dinheiro(i.dividaLiq), L("Empréstimos e financiamentos − caixa e aplicações", "Loans and financing − cash and investments"), "divida"],
      [L("Dív. líq./EBITDA", "Net debt/EBITDA"), vezes(i.dlEbitda), L("Anos de geração operacional para quitar a dívida líquida", "Years of operating cash generation to repay net debt"), "divida", ref("dlEbitda", vezes, 1)],
      [L("Dív. líq./PL", "Net debt/equity"), vezes(i.dlPl), L("Dívida líquida / patrimônio da controladora", "Net debt / shareholders' equity"), "divida", ref("dlPl", vezes, 1)],
      [L("Dividendos pagos", "Dividends paid"), dinheiro(ultimo(serie(e, "dividendos_pagos"))), L("Dividendos e JCP pagos no ano (caixa)", "Dividends and interest on equity paid in the year (cash)")],
      [L("Dividendo/ação", "Dividend/share"), porAcao(i.dpa), L("Dividendos e JCP pagos no ano / ações em circulação", "Dividends and interest on equity paid / shares outstanding")],
      [L("Payout (caixa)", "Payout (cash)"), pct(i.payout, 0), L("Dividendos pagos no ano / lucro da controladora do ano", "Dividends paid in the year / net income to shareholders"), null, ref("payout", p0)],
      [L("Fluxo de caixa livre", "Free cash flow"), dinheiro(i.fcl), L("Caixa operacional − investimento em imobilizado e intangível", "Operating cash flow − capital expenditure")],
      [L("CAGR receita 5a", "Revenue CAGR 5y"), pct(i.cagrRec), L("Crescimento anual composto da receita em 5 anos", "Compound annual revenue growth over 5 years"), null, ref("cagrRec", pct)],
      [L("CAGR lucro 5a", "Earnings CAGR 5y"), pct(i.cagrLuc), L("Crescimento anual composto do lucro em 5 anos", "Compound annual earnings growth over 5 years"), null, ref("cagrLuc", pct)],
      [L("CAGR LPA 5a", "EPS CAGR 5y"), pct(i.lpaCagr), L("Crescimento anual composto do lucro por ação em 5 anos: o lucro descontada a diluição", "Compound annual growth of earnings per share over 5 years: earnings net of dilution"), null, ref("lpaCagr", pct)],
      [L("CAGR dividendo/ação 5a", "DPS CAGR 5y"), pct(i.dpaCagr), L("Crescimento anual composto do dividendo por ação em 5 anos", "Compound annual growth of dividends per share over 5 years"), null, ref("dpaCagr", pct)],
      [L("Variação de ações 5a", "Share count change 5y"), pct(i.acoesCagr), L("Variação anual composta das ações em circulação em 5 anos; negativa = recompras", "Compound annual change in shares outstanding over 5 years; negative = buybacks"), "divida", ref("acoesCagr", pct)],
      [L("FCL por ação", "FCF per share"), porAcao(i.fclpa), L("Fluxo de caixa livre do ano / ações em circulação", "Free cash flow for the year / shares outstanding")],
    ];
    var cartoes = function (lista) {
      return '<div class="grade-ind">' + lista.map(function (c) {
        var negativo = c[3] !== "divida" && /^-|^R\$ -|^US\$ -/.test(c[1]);
        return '<div class="ind"><div class="r"><abbr title="' + esc(c[2]) + '">' + c[0] + '</abbr></div><div class="v ' + (negativo ? "neg" : "") + '">' + c[1] + "</div>" + refHtml(e, c[4]) + "</div>";
      }).join("") + "</div>";
    };
    var titulo = function (id, chave, extra) { return '<div class="cab-secao"><h2>' + capitulo(secs, id) + (extra || t(chave)) + "</h2>"; };

    var blocos =
      '<section class="cartao secao" id="s-valuation">' + titulo("s-valuation", "sec_valuation") +
      '<span class="mudo sub">' + esc(tf("valuation_sub", data(cot && cot.data), i.d12 ? tf("sobre_12m", data(i.d12.ate)) : tf("sobre_balanco", i.ano))) + "</span></div>" +
      cartoes(valuation) + historiaMultiplos(e, i) + acoesEmpresa(e) + pagamentosEmpresa(e) + "</section>" +
      secaoRisco(function (id) { return capitulo(secs, id); }) +
      (doze12 ? '<section class="cartao secao" id="s-12m">' + titulo("s-12m", "sec_12m") +
        '<span class="mudo sub">' + L("Até ", "To ") + data(i.d12.ate) + " · DFP + ITR</span></div>" + cartoes(doze12) + "</section>" : "") +
      '<section class="cartao secao" id="s-fund">' + titulo("s-fund", "", tf("fund_titulo", i.ano)) +
      '<span class="mudo sub">' + (estado.moeda === "usd" ? t("convertidos") : t("em_reais")) + "</span></div>" + cartoes(cards) +
      (e.financeiro ? '<p class="aviso">' + t("aviso_fin") + "</p>" : "") + avisoCaixa(e, i) + "</section>" +
      comparacaoSetor(e, function (id) { return capitulo(secs, id); }, ticker, i) +
      (window.RealTermsDFP ? window.RealTermsDFP.html(e, function (id) { return capitulo(secs, id); }) : "");

    var comp = '<section class="cartao secao" id="s-indice"><h2>' + capitulo(secs, "s-indice") + t("indice_titulo") + '</h2><div class="comp">' + (s ? componentes().map(function (c) {
      var v = s.componentes[c.id];
      if (v == null) {
        return '<div class="comp-item"><span class="nome">' + c.nome + '</span><span class="peso">' + t("sem_dado_peso") + "</span>" +
          '<span class="trilho"></span><span class="desc">' + t("sem_fin_detalhado") + "</span></div>";
      }
      return '<div class="comp-item"><span class="nome">' + c.nome + '</span><span class="peso num">' + v + "/100 · " + t("peso") + " " + c.peso + "</span>" +
        '<span class="trilho"><i style="width:' + v + '%"></i></span><span class="desc">' + c.desc + "</span></div>";
    }).join("") : '<p class="mudo">' + t("precisa_5") + "</p>") + "</div></section>";

    var periodo = '<div class="seg" role="group" aria-label="' + t("periodo") + '">' + [[5, t("a5")], [10, t("a10")], [0, t("tudo")]].map(function (p) {
      return '<button data-periodo="' + p[0] + '" aria-pressed="' + (estado.periodo === p[0]) + '">' + p[1] + "</button>";
    }).join("") + "</div>";

    var graficos =
      '<div class="duas bloco">' +
      '<section class="cartao"><h2>' + esc(tf("g_cotacao", ticker)) + '</h2><div class="grafico" id="g-cotacao"></div>' +
      '<p class="aviso">' + t("g_cotacao_aviso") + '<span id="g-cotacao-cod"></span></p></section>' +
      '<section class="cartao"><h2>' + t("g_mult") + '</h2><div class="grafico" id="g-multiplos"></div>' +
      '<p class="aviso">' + t("g_mult_aviso") + "</p></section></div>" +
      '<div class="duas bloco">' +
      '<section class="cartao"><h2>' + t("g_resultado") + '</h2><div class="grafico" id="g-resultado"></div></section>' +
      '<section class="cartao"><h2>' + t("g_margens") + '</h2><div class="grafico" id="g-margens"></div></section></div>' +
      '<div class="duas bloco">' +
      '<section class="cartao"><h2>' + (e.financeiro ? t("g_pl") : t("g_divida")) + '</h2><div class="grafico" id="g-divida"></div></section>' +
      '<section class="cartao"><h2>' + t("g_caixa") + '</h2><div class="grafico" id="g-caixa"></div></section></div>' +
      '<div class="duas bloco">' +
      '<section class="cartao"><h2>' + t("g_dividendos") + '</h2><div class="grafico" id="g-dividendos"></div></section>' + comp + "</div>" +
      '<div class="duas bloco">' +
      '<section class="cartao"><h2>' + L("Ações em circulação", "Shares outstanding") + '</h2><div class="grafico" id="g-acoes"></div>' +
      '<p class="aviso">' + esc(L("No fim de cada exercício, sem tesouraria (DFP), na base de ações de hoje: desdobramentos, grupamentos e bonificações já aplicados aos anos anteriores. Barras apagadas: anos antes de 2020, estimados pelo LPA declarado. Caindo = recompras; subindo = emissões que diluem o acionista.",
        "At each fiscal year-end, ex-treasury (annual filing), in today's share basis: splits, reverse splits and bonus shares applied to earlier years. Faded bars: years before 2020, estimated from reported EPS. Falling = buybacks; rising = issues that dilute shareholders.")) + "</p></section>" +
      '<section class="cartao"><h2>' + L("Lucro, dividendo e caixa por ação", "Earnings, dividends and cash per share") + '</h2><div class="grafico" id="g-poracao"></div>' +
      '<p class="aviso">' + esc(L("Com a quantidade de ações de cada ano: mostra o crescimento que chega a cada ação, já descontada a diluição.",
        "Using each year's share count: shows the growth that reaches each share, net of dilution.")) + "</p></section></div>";

    // capítulos numa coluna lateral que acompanha a rolagem (no celular, barra no topo)
    app.innerHTML = cab + '<div class="pagina-lateral">' + nav +
      '<div class="corpo-empresa">' + blocos +
      '<div class="cab-secao bloco secao" id="s-hist" style="margin-top:28px"><h2>' + capitulo(secs, "s-hist") + t("sec_hist") + "</h2>" + periodo + "</div>" + graficos +
      '<section class="cartao bloco secao" id="s-dem"><h2>' + capitulo(secs, "s-dem") + t("dem_titulo") + '</h2><div class="tabela-wrap" id="t-dem"></div></section>' +
      '<section class="cartao bloco metodo secao" id="s-metodo"><details><summary>' + capitulo(secs, "s-metodo") + t("metodo_titulo") + "</summary><ul>" +
      window.I18N_METODO[estado.lingua].map(function (li) { return "<li>" + esc(li) + "</li>"; }).join("") +
      "</ul></details></section></div></div>";

    $$("[data-periodo]", app).forEach(function (b) {
      b.addEventListener("click", function () {
        estado.periodo = +b.getAttribute("data-periodo");
        $$("[data-periodo]", app).forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
        desenharEmpresa(e);
      });
    });
    $$("[data-ir]", app).forEach(function (a) {
      a.addEventListener("click", function (ev) {
        ev.preventDefault();
        var alvo = document.getElementById(a.getAttribute("data-ir"));
        if (!alvo) return;
        var det = alvo.querySelector("details");
        if (det) det.open = true;
        alvo.scrollIntoView({ behavior: window.RealTermsPalco.rolagem(), block: "start" });
      });
    });
    desenharEmpresa(e);
    observarSecoes();
    if (window.RealTermsDFP) window.RealTermsDFP.preencher(e);
    quandoPronto(function () { preencherRisco(e, ticker); });
  }

  // ---------------------------------------------------------------- navegação por seções

  // seção ativa = a última cujo topo já passou de um terço da tela. Por posição, não por interseção:
  // títulos curtos (Histórico) e a última seção (que não chega ao alto da tela) também são marcados.
  var espiao = null;
  function observarSecoes() {
    espiao = null;
    var nav = $(".secoes");
    if (!nav) return;
    var links = $$("a[data-ir]", nav), atual = null;
    var alvos = links.map(function (a) { return document.getElementById(a.getAttribute("data-ir")); });
    var marcar = function (id) {
      if (id === atual) return;
      atual = id;
      links.forEach(function (a) { a.classList.toggle("ativa", a.getAttribute("data-ir") === id); });
      var ativo = $("a.ativa", nav), ol = $("ol", nav);
      if (ativo && ol.scrollWidth > ol.clientWidth) {  // barra horizontal: mantém o item ativo visível
        ol.scrollTo({ left: Math.max(0, ativo.parentNode.offsetLeft - ol.offsetLeft - 24), behavior: window.RealTermsPalco.rolagem() });
      }
    };
    espiao = function () {
      var linha = window.innerHeight / 3, escolhido = links.length ? links[0].getAttribute("data-ir") : null;
      alvos.forEach(function (el, k) {
        if (el && el.getBoundingClientRect().top <= linha) escolhido = links[k].getAttribute("data-ir");
      });
      var h = document.documentElement.scrollHeight - window.innerHeight;
      if (h > 0 && window.scrollY >= h - 2 && links.length) escolhido = links[links.length - 1].getAttribute("data-ir");
      marcar(escolhido);
    };
    progresso();
  }

  /** fração da página já rolada (trilho de progresso) e seção ativa */
  function progresso() {
    var nav = $(".secoes");
    if (!nav) return;
    var h = document.documentElement.scrollHeight - window.innerHeight;
    nav.style.setProperty("--progresso", h > 0 ? Math.min(1, window.scrollY / h) : 0);
    if (espiao) espiao();
  }

  function recorte(e) {
    var n = estado.periodo ? Math.min(estado.periodo, e.anos.length) : e.anos.length;
    var ini = e.anos.length - n;
    return {
      anos: e.anos.slice(ini),
      s: function (k) { return serie(e, k).slice(ini); },
    };
  }

  function desenharEmpresa(e) {
    var r = recorte(e), anos = r.anos, ini = e.anos.length - anos.length;

    var tk = e.precos_ano[estado.ticker] ? estado.ticker : e.ticker;
    var px = precosAno(e, tk);
    var nc = document.getElementById("g-cotacao-cod");
    if (nc) { nc.setAttribute("data-tk", px ? tk : ""); notaCodigosGrafico(); }
    if (px) {
      // na base de ações de hoje: desdobramento ou grupamento não viram falsa queda ou alta
      var pxAj = px.map(function (v, k) { return v == null ? null : v / fatorPreco(e, k); });
      linhas($("#g-cotacao"), anos, [{ nome: tk, cor: "var(--c1)", v: pxAj.slice(ini) }], porAcao,
        { eixo: function (v) { return nf(v >= 100 ? 0 : 2).format(v); }, limites: null });
    } else {
      $("#g-cotacao").innerHTML = '<p class="mudo">' + esc(tf("sem_cot_ano", tk)) + "</p>";
    }
    var mult = anos.map(function (a, k) { return multiplos(e, e.series.valor_mercado[ini + k], ini + k); });
    linhas($("#g-multiplos"), anos, [
      { nome: L("P/L", "P/E"), cor: "var(--c3)", v: mult.map(function (m) { return m.pl; }) },
      { nome: L("P/VP", "P/B"), cor: "var(--c4)", v: mult.map(function (m) { return m.pvp; }) },
    ], vezes, { eixo: function (v) { return nf(0).format(v) + "x"; }, limites: [0, 60] });
    var rec = r.s("receita"), ll = r.s("lucro_liquido");
    barras($("#g-resultado"), anos, [
      { nome: t("s_receita"), cor: "var(--c1)", v: rec },
      { nome: t("s_lucro"), cor: "var(--c2)", v: ll },
    ], dinheiro);

    var margem = function (num) { return num.map(function (v, k) { return div(v, rec[k]); }); };
    var linhasM = [{ nome: t("s_mliq"), cor: "var(--c2)", v: margem(ll) }];
    if (!e.financeiro) {
      linhasM.unshift({ nome: t("s_mebit"), cor: "var(--c3)", v: margem(r.s("ebit")) });
      linhasM.unshift({ nome: t("s_mbruta"), cor: "var(--c1)", v: margem(r.s("lucro_bruto")) });
    }
    linhas($("#g-margens"), anos, linhasM, function (v) { return pct(v); });

    if (e.financeiro) {
      barras($("#g-divida"), anos, [{ nome: t("s_pl"), cor: "var(--c4)", v: r.s("pl") }], dinheiro);
    } else {
      barras($("#g-divida"), anos, [
        { nome: t("s_dl"), cor: "var(--c5)", v: r.s("divida_liquida") },
        { nome: t("s_ebitda"), cor: "var(--c3)", v: r.s("ebitda") },
      ], dinheiro);
    }

    var neg = function (arr) { return arr.map(function (v) { return v == null ? null : -v; }); };
    barras($("#g-caixa"), anos, [
      { nome: t("s_fco"), cor: "var(--c2)", v: r.s("fco") },
      { nome: t("s_capex"), cor: "var(--c5)", v: neg(r.s("capex")) },
      { nome: t("s_dividendos"), cor: "var(--c4)", v: neg(r.s("dividendos_pagos")) },
    ], dinheiro);

    var acoes = porAcaoAnual(e).acoes.slice(ini);  // base de hoje, como a tabela por ação
    var dvd = r.s("dividendos_pagos");
    barras($("#g-dividendos"), anos, [{ nome: t("s_total_pago"), cor: "var(--c4)", v: dvd }], dinheiro, {
      extra: function (k) {
        var out = [];
        if (acoes[k] && dvd[k] != null) out.push([t("s_por_acao"), porAcao(dvd[k] * 1000 / acoes[k])]);
        if (mult[k].dy != null) out.push([t("s_yield_ano"), pct(mult[k].dy)]);
        return out;
      },
    });

    // ações por ano e métricas por ação
    var pa = porAcaoAnual(e), corta = function (v) { return v.slice(ini); };
    var est = e.series.acoes_estimadas || [];
    var acoesV = corta(pa.acoes), varV = corta(pa.variacao);
    barras($("#g-acoes"), anos, [{ nome: L("Ações", "Shares"), cor: "var(--c1)", v: acoesV,
      claro: corta(est) }], qtd, {
      eixo: qtd,
      extra: function (k) {
        var out = [];
        if (varV[k] != null) out.push([L("Variação no ano", "Change in year"), (varV[k] > 0 ? "+" : "") + pct(varV[k], 1)]);
        pa.eventos[ini + k].forEach(function (ev) { out.push([L("Evento", "Event"), textoEvento(ev)]); });
        if (pa.fatores[ini + k] !== 1) out.push([L("Como divulgado", "As reported"), qtd(pa.acoesBrutas[ini + k])]);
        if (pa.fatores[ini + k] == null) out.push([L("Por ação", "Per share"), L("sem base comparável", "no comparable basis")]);
        if (est[ini + k]) out.push([L("Origem", "Source"), L("estimada pelo LPA", "estimated from EPS")]);
        return out;
      },
    });
    var seriesPa = [
      { nome: L("LPA", "EPS"), cor: "var(--c2)", v: corta(pa.lpa) },
      { nome: L("Dividendo/ação", "Dividend/share"), cor: "var(--c4)", v: corta(pa.dpa) },
    ];
    if (!e.financeiro) seriesPa.push({ nome: L("FCL/ação", "FCF/share"), cor: "var(--c3)", v: corta(pa.fclpa) });
    linhas($("#g-poracao"), anos, seriesPa, porAcao, { eixo: function (v) { return nf(Math.abs(v) >= 100 ? 0 : 2).format(v); }, limites: null });

    tabelaDemonstracoes(e, r);
  }

  function tabelaDemonstracoes(e, r) {
    var anos = r.anos;
    var lin = [
      ["d_receita", "receita"], ["d_bruto", "lucro_bruto", 1], ["d_ebit", "ebit", 1], ["d_ebitda", "ebitda", 1],
      ["d_lucro", "lucro_liquido"], ["d_controladora", "lucro_controladora", 1],
      ["d_ativo", "ativo_total"], ["d_pl", "pl"], ["d_div_bruta", "divida_bruta", 1], ["d_caixa", "caixa", 1],
      ["d_dl", "divida_liquida", 1], ["d_fco", "fco"], ["d_capex", "capex", 1], ["d_dvd", "dividendos_pagos", 1],
    ];
    $("#t-dem").innerHTML = '<table class="tabela-dem"><thead><tr><th>' + simbolo() + "</th>" +
      anos.map(function (a) { return "<th>" + a + "</th>"; }).join("") + "</tr></thead><tbody>" +
      lin.map(function (l) {
        var v = r.s(l[1]);
        if (v.every(function (x) { return x == null; })) return "";
        return '<tr class="' + (l[2] ? "sub" : "") + '"><td>' + t(l[0]) + "</td>" +
          v.map(function (x) { return '<td class="num ' + classe(x) + '">' + dinheiro(x, true) + "</td>"; }).join("") + "</tr>";
      }).join("") + "</tbody></table>" + tabelaPorAcao(e, r);
  }

  /** ações por ano e as métricas que dependem delas, na mesma janela de anos das demonstrações */
  function tabelaPorAcao(e, r) {
    var anos = r.anos, ini = e.anos.length - anos.length;
    var pa = porAcaoAnual(e), est = e.series.acoes_estimadas || [];
    var tk = e.precos_ano[estado.ticker] ? estado.ticker : e.ticker, px = precosAno(e, tk);
    var mult = anos.map(function (a, k) { return multiplos(e, e.series.valor_mercado[ini + k], ini + k); });
    var cel = function (v, txt, neg) { return '<td class="num' + (neg && v < 0 ? " neg" : "") + '">' + (v == null ? "–" : txt) + "</td>"; };
    var lin = [
      [L("Ações em circulação", "Shares outstanding"), function (k) { var v = pa.acoesBrutas[ini + k]; return cel(v, (est[ini + k] ? "≈ " : "") + qtd(v)); }],
      [L("Na base de ações de hoje", "In today's share basis"), function (k) { var v = pa.acoes[ini + k]; return cel(v, (est[ini + k] ? "≈ " : "") + qtd(v)); }, 1, "ajuste"],
      [L("Desdobramento, grupamento, bonificação", "Split, reverse split, bonus"), function (k) {
        var evs = pa.eventos[ini + k];
        return '<td class="num">' + (evs.length ? evs.map(textoEvento).join("<br>") : '<span class="mudo">–</span>') + "</td>"; }, 1, "ajuste"],
      [L("Variação no ano", "Change in year"), function (k) { var v = pa.variacao[ini + k]; return cel(v, (v > 0 ? "+" : "") + pct(v, 1)); }, 1],
      [L("LPA", "EPS"), function (k) { var v = pa.lpa[ini + k]; return cel(v, porAcao(v), 1); }],
      [L("VPA", "Book value/share"), function (k) { var v = pa.vpa[ini + k]; return cel(v, porAcao(v), 1); }],
      [L("Dividendo/ação", "Dividend/share"), function (k) { var v = pa.dpa[ini + k]; return cel(v, porAcao(v)); }],
      [L("FCL por ação", "FCF per share"), function (k) { var v = pa.fclpa[ini + k]; return cel(v, porAcao(v), 1); }],
      [L("Cotação ", "Price ") + tk + L(" (ajustada)", " (adjusted)"), function (k) { var v = px && px[ini + k] != null ? px[ini + k] / fatorPreco(e, ini + k) : null; return cel(v, porAcao(v)); }],
      [L("P/L", "P/E"), function (k) { var v = mult[k].pl; return cel(v, vezes(v)); }, 1],
      [L("P/VP", "P/B"), function (k) { var v = mult[k].pvp; return cel(v, vezes(v)); }, 1],
      [L("Dividend yield", "Dividend yield"), function (k) { var v = mult[k].dy; return cel(v, pct(v, 1)); }, 1],
    ];
    var temAjuste = anos.some(function (a, k) { return pa.fatores[ini + k] !== 1 || pa.eventos[ini + k].length; });
    lin = lin.filter(function (l) { return (l[3] !== "ajuste" || temAjuste) && !(e.financeiro && l[0] === L("FCL por ação", "FCF per share")); });
    var temEst = anos.some(function (a, k) { return est[ini + k]; });
    var temQuebra = anos.some(function (a, k) { return pa.fatores[ini + k] == null; });
    var temInferido = (e.eventos_acoes || []).some(function (ev) { return ev.origem && ev.tipo !== "base" && ev.ano > anos[0]; });
    return '<h3 style="margin:22px 0 8px">' + L("Por ação, ano a ano", "Per share, year by year") + "</h3>" +
      '<table class="tabela-dem"><thead><tr><th>' + simbolo() + "</th>" +
      anos.map(function (a) { return "<th>" + a + "</th>"; }).join("") + "</tr></thead><tbody>" +
      lin.map(function (l) {
        return '<tr class="' + (l[2] ? "sub" : "") + '"><td>' + l[0] + "</td>" + anos.map(function (a, k) { return l[1](k); }).join("") + "</tr>";
      }).join("") + "</tbody></table>" +
      '<p class="aviso">' + esc(L("Ações no fim de cada exercício, sem tesouraria. Valores por ação, variação e cotação usam a quantidade na base de hoje: desdobramentos, grupamentos e bonificações confirmados pela contagem da CVM (datas e fatores da B3) são aplicados aos anos anteriores, para os anos serem comparáveis. Múltiplos usam o valor de mercado no último pregão do ano.",
        "Shares at each fiscal year-end, ex-treasury. Per-share figures, changes and prices use today's share basis: splits, reverse splits and bonus shares confirmed by the CVM count (dates and factors from B3) are applied to earlier years so they are comparable. Multiples use market cap on the year's last trading day.")) +
      (temInferido ? esc(L(" Eventos que a B3 não lista entram pelo LPA reapresentado na DFP seguinte (exato) ou inferidos da contagem: salto da quantidade por um fator usual (1:2, 1:3, 10:1…) que a cotação não desmente.",
        " Events B3 does not list come from EPS restated in the following filing (exact) or are inferred from the count: a jump by a usual factor (1:2, 1:3, 10:1…) that the price does not contradict.")) : "") +
      (temQuebra ? esc(L(" Antes de uma quebra de base (salto da quantidade sem fator conhecido, como na abertura de capital), os valores por ação ficam em branco: não há como pô-los na base de hoje.",
        " Before a share basis break (a jump in the count with no known factor, as at an IPO), per-share figures are left blank: they cannot be put on today's basis.")) : "") +
      (temEst ? esc(L(" ≈ estimado pelo LPA declarado: a DFP só informa a quantidade de ações a partir de 2020.", " ≈ estimated from reported EPS: annual filings only report the share count from 2020 on.")) : "") + "</p>";
  }

  // ---------------------------------------------------------------- gráficos SVG

  var ALTURA = 230, M = { t: 10, r: 8, b: 26, l: 58 };

  function escala(min, max) {
    if (min === max) { max = min + 1; }
    var bruto = (max - min) / 4, mag = Math.pow(10, Math.floor(Math.log10(bruto))), f = bruto / mag;
    var passo = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
    var lo = Math.floor(min / passo) * passo, hi = Math.ceil(max / passo) * passo, ticks = [];
    for (var x = lo; x <= hi + passo / 2; x += passo) ticks.push(Math.abs(x) < passo / 1e6 ? 0 : x);
    return { lo: lo, hi: hi, ticks: ticks };
  }

  /** rotX(rótulo, k): texto do eixo x (vazio pula); sem ele, o eixo mostra os rótulos espaçados */
  function base(el, anos, todos, fmtEixo, rotX) {
    var w = Math.max(280, el.clientWidth), h = ALTURA;
    var vals = todos.filter(function (v) { return v != null && isFinite(v); });
    var min = Math.min(0, Math.min.apply(null, vals.length ? vals : [0]));
    var max = Math.max(0, Math.max.apply(null, vals.length ? vals : [1]));
    var esc_ = escala(min, max);
    var iw = w - M.l - M.r, ih = h - M.t - M.b;
    var y = function (v) { return M.t + ih - (v - esc_.lo) / (esc_.hi - esc_.lo) * ih; };
    var bw = iw / anos.length;
    var x = function (k) { return M.l + bw * k + bw / 2; };
    var passoRot = Math.ceil(anos.length / Math.max(1, Math.floor(iw / 44)));
    var svg = '<svg viewBox="0 0 ' + w + " " + h + '" height="' + h + '" role="img">' +
      esc_.ticks.map(function (tk) {
        return '<line class="' + (tk === 0 ? "zero" : "grade") + '" x1="' + M.l + '" x2="' + (w - M.r) + '" y1="' + y(tk) + '" y2="' + y(tk) + '"/>' +
          '<text class="eixo" x="' + (M.l - 8) + '" y="' + (y(tk) + 4) + '" text-anchor="end">' + fmtEixo(tk) + "</text>";
      }).join("") +
      anos.map(function (a, k) {
        var txt = rotX ? rotX(a, k) : k % passoRot === (anos.length - 1) % passoRot ? a : "";
        return txt ? '<text class="eixo" x="' + x(k) + '" y="' + (h - 6) + '" text-anchor="middle">' + txt + "</text>" : "";
      }).join("");
    return { w: w, h: h, x: x, y: y, bw: bw, svg: svg, ih: ih };
  }

  /** s.rotulo, quando há, vale só para a legenda (a dica usa s.nome) */
  function legenda(series, linha) {
    return '<div class="legenda">' + series.map(function (s) {
      return '<span><i class="' + (linha ? "linha" : "") + '" style="--c:' + s.cor + '"></i>' + esc(s.rotulo || s.nome) + "</span>";
    }).join("") + "</div>";
  }

  function interagir(el, g, anos, series, fmt, extra) {
    var svg = el.querySelector("svg"), dica = $("#dica"), foco = el.querySelector(".foco");
    function mostrar(ev) {
      var rect = svg.getBoundingClientRect();
      var px = (ev.clientX - rect.left) * (g.w / rect.width);
      var k = Math.floor((px - M.l) / g.bw);
      if (k < 0 || k >= anos.length) { esconder(); return; }
      foco.setAttribute("x", M.l + g.bw * k); foco.removeAttribute("hidden");
      var html = "<b>" + anos[k] + "</b>" + series.map(function (s) {
        return '<div><span><i style="--c:' + s.cor + '"></i>' + esc(s.nome) + '</span><span class="num">' + fmt(s.v[k]) + "</span></div>";
      }).join("");
      var x = extra && extra(k);
      if (x && x.length) (Array.isArray(x[0]) ? x : [x]).forEach(function (p) {
        html += '<div><span class="mudo">' + p[0] + '</span><span class="num">' + p[1] + "</span></div>";
      });
      dica.innerHTML = html; dica.hidden = false;
      var dx = ev.clientX + 14, dw = dica.offsetWidth;
      if (dx + dw > window.innerWidth - 8) dx = ev.clientX - dw - 14;
      dica.style.left = dx + "px"; dica.style.top = Math.max(8, ev.clientY - dica.offsetHeight - 10) + "px";
    }
    function esconder() { dica.hidden = true; foco.setAttribute("hidden", ""); }
    svg.addEventListener("mousemove", mostrar);
    svg.addEventListener("mouseleave", esconder);
    svg.addEventListener("touchstart", function (ev) { mostrar(ev.touches[0]); }, { passive: true });
  }

  function focoRect(g) { return '<rect class="foco" hidden x="0" y="' + M.t + '" width="' + g.bw + '" height="' + g.ih + '"/>'; }

  function barras(el, anos, series, fmt, opts) {
    if (!el) return;
    var todos = [].concat.apply([], series.map(function (s) { return s.v; }));
    if (!todos.some(function (v) { return v != null; })) { el.innerHTML = '<p class="mudo">' + t("sem_dados") + "</p>"; return; }
    var g = base(el, anos, todos, (opts && opts.eixo) || function (v) { return dinheiro(v, true); });
    var n = series.length, gap = Math.max(2, g.bw * 0.22), larg = Math.max(2, (g.bw - gap) / n - 1);
    var corpo = focoRect(g);
    series.forEach(function (s, j) {
      s.v.forEach(function (v, k) {
        if (v == null) return;
        var x0 = M.l + g.bw * k + gap / 2 + j * (larg + 1), y0 = g.y(Math.max(0, v)), y1 = g.y(Math.min(0, v));
        // s.claro[k]: valor estimado, desenhado mais claro
        corpo += '<rect class="palco-coluna' + (v < 0 ? ' abaixo' : '') + '" x="' + x0 + '" y="' + y0 + '" width="' + larg + '" height="' + Math.max(1, y1 - y0) + '" rx="' + Math.min(3, larg / 3) + '" fill="' + s.cor + '"' +
          (s.claro && s.claro[k] ? ' fill-opacity="0.4"' : "") + "/>";
      });
    });
    el.innerHTML = g.svg.replace("</svg>", "") + corpo + "</svg>" + legenda(series);
    interagir(el, g, anos, series, fmt, opts && opts.extra);
  }

  /** opts.eixo formata o eixo (padrão: %); opts.limites recorta valores extremos ([min, max] ou null). */
  function linhas(el, anos, series, fmt, opts) {
    if (!el) return;
    opts = opts || {};
    var lim = opts.limites === undefined ? [-1, 1.5] : opts.limites;
    var corta = function (v) { return v == null || !lim ? v : Math.max(lim[0], Math.min(lim[1], v)); };
    var todos = [].concat.apply([], series.map(function (s) { return s.v; })).map(corta);
    if (!todos.some(function (v) { return v != null; })) { el.innerHTML = '<p class="mudo">' + t("sem_dados") + "</p>"; return; }
    var g = base(el, anos, todos, opts.eixo || function (v) { return nf(0).format(v * 100) + "%"; }, opts.rotX);
    var corpo = focoRect(g);
    // opts.faixas: [{ de, ate, cor }] área entre duas séries (leque de cenários do simulador)
    (opts.faixas || []).forEach(function (f) {
      var pts = [];
      f.de.forEach(function (v, k) { if (v != null && f.ate[k] != null) pts.push([g.x(k), g.y(corta(f.ate[k])), g.y(corta(v))]); });
      if (pts.length < 2) return;
      corpo += '<path d="M' + pts.map(function (p) { return p[0].toFixed(1) + " " + p[1].toFixed(1); }).join("L") +
        "L" + pts.slice().reverse().map(function (p) { return p[0].toFixed(1) + " " + p[2].toFixed(1); }).join("L") +
        'Z" fill="' + f.cor + '" fill-opacity="0.12" stroke="none"/>';
    });
    series.forEach(function (s) {
      var d = "", aberto = false;
      s.v.forEach(function (v, k) {
        if (v == null) { aberto = false; return; }
        var vv = corta(v);
        d += (aberto ? "L" : "M") + g.x(k).toFixed(1) + " " + g.y(vv).toFixed(1);
        aberto = true;
        // opts.pontos === false: série longa (mensal de 15 anos), só a linha
        if (opts.pontos !== false) corpo += '<circle cx="' + g.x(k) + '" cy="' + g.y(vv) + '" r="2.6" fill="' + s.cor + '"/>';
      });
      corpo += '<path class="palco-traco" pathLength="1" d="' + d + '" fill="none" stroke="' + s.cor + '" stroke-width="2.2" stroke-linejoin="round"/>';
    });
    el.innerHTML = g.svg.replace("</svg>", "") + corpo + "</svg>" + legenda(series, true);
    interagir(el, g, anos, series, fmt);
  }

  // ---------------------------------------------------------------- busca

  function busca(input, lista) {
    var sel = -1, achados = [];
    function norm(s) { return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }
    function render() {
      var q = norm(input.value.trim());
      if (!q) { lista.hidden = true; return; }
      achados = EMPRESAS.filter(function (e) {
        return e.tickers.some(function (tk) { return norm(tk).indexOf(q) === 0; }) || norm(e.nome).indexOf(q) >= 0;
      }).concat(produto.buscarFundos(q, norm)).slice(0, 8);
      sel = achados.length ? 0 : -1;
      lista.innerHTML = achados.map(function (e, k) {
        var tk = e.tickers.filter(function (x) { return norm(x).indexOf(q) === 0; })[0] || e.ticker;
        return '<li role="option" data-t="' + tk + '" aria-selected="' + (k === sel) + '"><b>' + tk + "</b><span>" + esc(nomeCurto(e.nome)) + "</span></li>";
      }).join("") || '<li class="mudo">' + t("nada_encontrado") + "</li>";
      lista.hidden = false;
    }
    function ir(tk) { produto.medir("busca"); location.hash = produto.link(tk); input.value = ""; lista.hidden = true; input.blur(); }
    input.addEventListener("input", render);
    input.addEventListener("keydown", function (ev) {
      var itens = $$("li[data-t]", lista);
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
        ev.preventDefault();
        if (!itens.length) return;
        sel = (sel + (ev.key === "ArrowDown" ? 1 : -1) + itens.length) % itens.length;
        itens.forEach(function (li, k) { li.setAttribute("aria-selected", String(k === sel)); });
      } else if (ev.key === "Enter" && itens[sel]) {
        ir(itens[sel].getAttribute("data-t"));
      } else if (ev.key === "Escape") {
        lista.hidden = true;
      }
    });
    lista.addEventListener("mousedown", function (ev) {
      var li = ev.target.closest("li[data-t]");
      if (li) { ev.preventDefault(); ir(li.getAttribute("data-t")); }
    });
    input.addEventListener("blur", function () { setTimeout(function () { lista.hidden = true; }, 100); });
  }

  // ---------------------------------------------------------------- roteamento e controles

  /** "#/" início · "#/acoes" lista de ações · "#/ranking/PETR4" ranking por fundamentos · "#/comparar/PETR4,VALE3" comparar (#/teia e #/mapa antigos caem nela) · "#/graficos/PETR4,VALE3/cotacao,pl" gráficos · "#/simular/PETR4,VALE3/2020-01-02/10000" simulador · "#/tesouro" Tesouro Direto como régua · "#/carteira/PETR4" carteira do usuário · "#/qualidade/PETR4" qualidade · "#/revisar/PETR4" revisão dos dados · "#/PETR4" empresa */
  function rota() {
    var m = location.hash.match(/^#\/([A-Za-z0-9]+)/);
    var alvo = m ? m[1] : "";
    $("#dica").hidden = true;
    espiao = null;
    if (window.RealTermsTeia) window.RealTermsTeia.parar();
    var pagina = alvo === "mercado" ? "inicio" : ["","ativos","desempenho","movimentacoes"].includes(alvo) ? "carteira" : alvo === "acoes" ? "acoes" : alvo === "comparar" || alvo === "teia" || alvo === "mapa" ? "teia" :
      alvo === "agenda" ? "agenda" : alvo === "ranking" ? "ranking" : alvo === "simular" ? "simular" : alvo === "tesouro" ? "tesouro" :
      alvo === "qualidade" ? "qualidade" : alvo === "graficos" ? "graficos" : alvo === "revisar" ? "revisar" : alvo === "carteira" ? "carteira" :
      ["curso", "resumo", "fiis", "favoritos", "classes", "uso"].includes(alvo) ? alvo : "empresa";
    // Início e Ativos compartilham a visão geral, inclusive nos links de compra antigos.
    const aba = pagina === "carteira" ? (["desempenho","movimentacoes"].includes(alvo) ? alvo : "inicio") :
      pagina === "inicio" ? "lucros" : pagina === "empresa" ? "acoes" : pagina;
    const atual = $('[data-nav="' + aba + '"]');
    const grupo = atual?.closest("[data-area-nav]");
    $$("[data-area-nav]").forEach(nav => { nav.hidden = nav !== grupo; });
    $$("[data-nav]").forEach(a => {
      const ativo = a === atual ? "page" : a.dataset.nav === grupo?.dataset.areaNav ? "true" : "false";
      a.setAttribute("aria-current", ativo);
    });
    document.body.setAttribute("data-pagina", pagina);
    document.body.dataset.aba = aba;
    $("#atalho-busca").setAttribute("aria-expanded","false");
    produto.menu(pagina);
    medirTopo();
    if (pagina === "inicio") produto.capa($("#app"), busca);
    else if (pagina === "resumo") window.RealTermsDiario.render($("#app"));
    else if (pagina === "favoritos") produto.lista($("#app"));
    else if (pagina === "uso") produto.uso($("#app"));
    else if (pagina === "fiis") window.RealTermsFiis.render($("#app"));
    else if (pagina === "classes") window.RealTermsClasses.render($("#app"));
    else if (pagina === "curso") window.RealTermsInicio.render($("#app"));
    else if (pagina === "acoes") telaRanking();
    else if (pagina === "teia") { if (window.RealTermsTeia) window.RealTermsTeia.render($("#app")); }
    else if (pagina === "agenda") { if (window.RealTermsAgenda) window.RealTermsAgenda.render($("#app")); }
    else if (pagina === "ranking") { if (window.RealTermsRanking) window.RealTermsRanking.render($("#app")); }
    else if (pagina === "simular") { if (window.RealTermsSimular) window.RealTermsSimular.render($("#app")); }
    else if (pagina === "tesouro") { if (window.RealTermsTesouro) window.RealTermsTesouro.render($("#app")); }
    else if (pagina === "qualidade") { if (window.RealTermsQualidade) window.RealTermsQualidade.render($("#app")); }
    else if (pagina === "graficos") { if (window.RealTermsGraficos) window.RealTermsGraficos.render($("#app")); }
    else if (pagina === "revisar") { if (window.RealTermsRevisar) window.RealTermsRevisar.render($("#app")); }
    else if (pagina === "carteira") { if (window.RealTermsCarteira) window.RealTermsCarteira.render($("#app")); }
    else telaEmpresa(alvo.toUpperCase());
    produto.aposRota(pagina);
  }

  // Lê as opções uma vez por navegação. Um clique posterior em R$ ou PT deve prevalecer.
  function opcoesEndereco() {
    var q = new URLSearchParams(location.hash.split("?")[1]);
    if (["pt","en"].includes(q.get("lang"))) estado.lingua = q.get("lang");
    if (["brl","usd"].includes(q.get("moeda"))) estado.moeda = q.get("moeda");
    // Os atalhos da carteira e dos favoritos comparam as ações escolhidas mesmo com filtro global ativo.
    if (setorAnterior !== undefined) {
      estado.setor = setorAnterior;
      setorAnterior = undefined;
    }
    if (location.hash.startsWith("#/comparar/") && q.get("selecao") === "1") {
      setorAnterior = estado.setor;
      estado.setor = "";
    }
    if (location.hash.startsWith("#/acoes?")) produto.importarFiltros(q, FAIXAS, colunas());
    aplicarLingua();
    aplicarMoeda();
  }

  /** textos fixos do index.html (data-i18n, data-i18n-html, data-i18n-ph, data-i18n-aria) */
  function aplicarLingua() {
    document.documentElement.lang = estado.lingua === "en" ? "en" : "pt-BR";
    $$("[data-i18n]").forEach(function (el) { el.textContent = t(el.getAttribute("data-i18n")); });
    $$("[data-i18n-html]").forEach(function (el) { el.innerHTML = t(el.getAttribute("data-i18n-html")); });
    $$("[data-i18n-ph]").forEach(function (el) { el.placeholder = t(el.getAttribute("data-i18n-ph")); });
    $$("[data-i18n-aria]").forEach(function (el) { el.setAttribute("aria-label", t(el.getAttribute("data-i18n-aria"))); });
    $$("[data-lingua]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-lingua") === estado.lingua)); });
    desenharFiltroSetor();
    $("#gerado").textContent = tf("rodape_gerado", D.gerado_em, D.ano_final, nf(4).format(D.ptax[String(D.ano_final)].media));
  }

  function aplicarMoeda() {
    $$("[data-moeda]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-moeda") === estado.moeda)); });
  }

  /** altura do cabeçalho fixo, para a barra de seções grudar logo abaixo dele */
  function medirTopo() {
    document.documentElement.style.setProperty("--topo-h", $(".topo").offsetHeight + "px");
  }

  function redesenhar() {
    if (location.hash.includes("?")) {
      var partes = location.hash.split("?"), q = new URLSearchParams(partes[1]);
      q.set("lang",estado.lingua); q.set("moeda",estado.moeda);
      history.replaceState(null,"",partes[0] + "?" + q);
    }
    var rolagem = window.scrollY; rota(); window.scrollTo(0, rolagem);
  }

  function iniciar() {
    $$("[data-moeda]").forEach(function (b) {
      b.addEventListener("click", function () {
        estado.moeda = b.getAttribute("data-moeda"); gravar("moeda", estado.moeda); aplicarMoeda(); redesenhar();
      });
    });
    $$("[data-lingua]").forEach(function (b) {
      b.addEventListener("click", function () {
        estado.lingua = b.getAttribute("data-lingua"); gravar("lingua", estado.lingua); aplicarLingua(); redesenhar();
      });
    });
    var guardado = ler("setor");
    if (guardado && !GRUPOS.POR_ID[guardado]) {
      // escolha gravada antes dos grupos: o nome de um segmento da B3 vira o grupo dele
      var antigo = EMPRESAS.filter(function (e) { return GRUPOS.segmentoDe(e) === guardado; })[0];
      guardado = antigo ? setorChave(antigo) : "";
      gravar("setor", guardado);
    }
    if (guardado && EMPRESAS.some(function (e) { return setorChave(e) === guardado; })) estado.setor = guardado;
    $("#setor-global").addEventListener("change", function (ev) { definirSetor(ev.target.value); });
    $("#setor-limpar").addEventListener("click", function () { definirSetor(""); });
    var tema = ler("tema");
    if (tema) document.documentElement.setAttribute("data-theme", tema);
    $("#tema").addEventListener("click", function () {
      var atual = document.documentElement.getAttribute("data-theme") || "dark";
      var novo = atual === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", novo); gravar("tema", novo);
    });

    var tm;
    window.addEventListener("resize", function () {
      clearTimeout(tm);
      tm = setTimeout(function () {
        medirTopo();
        var m = location.hash.match(/^#\/([A-Z0-9]+)/i);
        if (m && POR_TICKER[m[1].toUpperCase()]) desenharEmpresa(POR_TICKER[m[1].toUpperCase()]);
      }, 150);
    });
    window.addEventListener("scroll", progresso, { passive: true });
    window.addEventListener("hashchange", function () { opcoesEndereco(); rota(); window.scrollTo(0, 0); });
    medirTopo();
    const atalho = $("#atalho-busca");
    const campo = $("#busca");
    atalho.onclick = () => {
      const abrir = atalho.getAttribute("aria-expanded") !== "true";
      atalho.setAttribute("aria-expanded", String(abrir));
      medirTopo();
      if (abrir) campo.focus();
    };
    campo.addEventListener("keydown", ev => {
      if (ev.key==="Escape" && atalho.getAttribute("aria-expanded")==="true") {
        atalho.click();
        atalho.focus();
      }
    });
    busca(campo, $("#sugestoes"));
    produto.iniciar();
    opcoesEndereco();
    rota();
  }

  // API para inicio.js e teia.js (mesmos números, formatos e textos da página)
  window.RealTerms = {
    D: D, EMPRESAS: EMPRESAS, POR_TICKER: POR_TICKER, estado: estado,
    t: t, tf: tf, L: L, mapa: mapa, locale: locale,
    dinheiro: dinheiro, porAcao: porAcao, pct: pct, vezes: vezes, nf: nf, data: data, esc: esc,
    nomeCurto: nomeCurto, setor: setor, setorChave: setorChave, grupoSetor: GRUPOS.grupoDe, visiveis: visiveis, setorAtivo: setorAtivo, definirSetor: definirSetor, score: score, nivelScore: nivelScore, indicadores: indicadores,
    linhas: linhas, barras: barras, observarSecoes: observarSecoes, componentes: componentes,
    // séries para o curso da página inicial (inicio.js)
    serie: serie, porAcaoAnual: porAcaoAnual, qtd: qtd, multiplos: multiplos, precosAno: precosAno, cotacaoDe: cotacaoDe,
  };

  document.addEventListener("DOMContentLoaded", iniciar, { once: true });
})();
