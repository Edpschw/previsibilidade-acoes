/* Real Terms — carteira (#/carteira, #/carteira/PETR4): as compras e vendas de cada pessoa e o resultado delas.
 *
 * Lançamento: compra ou venda, ação (as do site, todas com histórico diário), data, quantidade, preço por ação e
 * custos (corretagem, emolumentos). Cada ação é seguida da primeira compra até o último pregão:
 *   - preço médio com os custos, como na regra do IR; a venda realiza lucro ou prejuízo pelo preço médio;
 *   - desdobramento, grupamento e bonificação mudam a quantidade e mantêm o custo total (o preço médio se ajusta);
 *   - dividendos, JCP (com o IR retido na fonte da época, pela data-com: impostos.js) e rendimentos para quem
 *     terminou a data-com com a ação; até a data de pagamento ficam "a receber";
 *   - resultado = valorização das ações em carteira + lucro das vendas + proventos;
 *   - rentabilidade por cotas, como a de um fundo: comprar ou vender não muda o retorno, só o preço e os proventos.
 *     Comparada com o CDI do mesmo período.
 * Em US$, cada valor vai pela PTAX do dia em que aconteceu; o valor de hoje, pela PTAX mais recente.
 *
 * Onde ficam os lançamentos: sem login, só neste navegador (localStorage); com login, na conta da pessoa no
 * Supabase (tabela transacao, db/carteira.sql), que só o dono lê e altera (regras de acesso por linha). O login usa o
 * supabase-js (vendor/supabase/, MIT), carregado só quando a conta está configurada e alguém entra ou já entrou.
 *
 * Os pontos de compra e de venda, com a quantidade, aparecem no gráfico de cada ação aqui e na aba Gráficos
 * (marcadores()). Dados sob demanda: data/historico/<TICKER>.js e _indices.js (scripts/historico.py).
 * Não é recomendação de investimento nem cálculo de imposto. */
(function () {
  "use strict";

  // ---------------------------------------------------------------- configuração da conta

  // Endereço do projeto no Supabase e chave publicável (sb_publishable_…). Os dois são públicos por desenho: quem
  // protege a carteira de cada pessoa são as regras de acesso por linha do banco (db/carteira.sql). Vazios, o site
  // não mostra login e a carteira fica só no navegador.
  var CONTA = {
    url: "https://byezwuuwhjoorrmyacqo.supabase.co",   // projeto real-terms-contas (só as contas, separado da base)
    chave: "sb_publishable_KTMD43NdcPUzYet6gHMypw_WszYxgzu",
    google: false,          // botão "Entrar com Google" (provedor Google ligado no Supabase)
    recuperarSenha: false,  // "Esqueci a senha": o e-mail sai pelo SMTP próprio configurado no Supabase
  };
  var SUPABASE_JS = "vendor/supabase/supabase.js?v=2.120.0";
  var LWC = "vendor/lightweight-charts/lightweight-charts.standalone.production.js?v=5.4.0";
  var CHAVE_SESSAO = "realterms-conta";     // onde o supabase-js guarda a sessão (localStorage)
  var CHAVE_LOCAL = "realterms-carteira";   // lançamentos sem login (localStorage)
  var TABELA = "transacao";
  var CAMPOS = "id,ticker,tipo,data,quantidade,preco,custos,criado_em";
  var MAX_LANCAMENTOS = 5000;  // o mesmo limite do banco (db/carteira.sql)
  var SENHA_MIN = 8;
  var EPS = 1e-9;
  var UM = function () { return 1; };
  var SEM_IR = function () { return 0; };
  /** IR retido na fonte sobre o JCP com data-com em `data` (impostos.js: 15% até 2025, 17,5% desde 2026) */
  function irJcp(data) { return window.RealTermsImpostos.jcp(data); }

  // ---------------------------------------------------------------- datas e histórico

  function dois(n) { return (n < 10 ? "0" : "") + n; }
  function iso(ms) { return new Date(ms).toISOString().slice(0, 10); }
  /** hoje no relógio de quem usa (não em UTC: à noite no Brasil, o UTC já é amanhã) */
  function hojeLocal() { var d = new Date(); return d.getFullYear() + "-" + dois(d.getMonth() + 1) + "-" + dois(d.getDate()); }
  function dataValida(d) { return typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d + "T00:00:00Z")) && iso(Date.parse(d + "T00:00:00Z")) === d; }
  function datasDe(d0, dd) {
    var out = new Array(dd.length + 1), ms = Date.parse(d0 + "T00:00:00Z");
    out[0] = d0;
    for (var i = 0; i < dd.length; i++) { ms += dd[i] * 864e5; out[i + 1] = iso(ms); }
    return out;
  }
  /** última posição com datas[i] <= d (-1 se nenhuma) */
  function ate(datas, d) {
    var lo = 0, hi = datas.length;
    while (lo < hi) { var m = (lo + hi) >> 1; if (datas[m] <= d) lo = m + 1; else hi = m; }
    return lo - 1;
  }
  /** primeira posição com datas[i] >= d (datas.length se nenhuma) */
  function desde(datas, d) {
    var lo = 0, hi = datas.length;
    while (lo < hi) { var m = (lo + hi) >> 1; if (datas[m] < d) lo = m + 1; else hi = m; }
    return lo;
  }
  var porData = function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; };
  var decodificadas = {};
  /** histórico compacto (window.HIST[tk]) → { datas, precos (fechamento como negociado), ev, pv } */
  function decodificar(h) {
    if (!h) return null;
    var c = decodificadas[h.t];
    if (c && c.h === h) return c;
    var datas = datasDe(h.d0, h.dd), precos = new Array(datas.length), p = h.p0;
    precos[0] = p / h.esc;
    for (var i = 0; i < h.dp.length; i++) { p += h.dp[i]; precos[i + 1] = p / h.esc; }
    c = { h: h, t: h.t, datas: datas, precos: precos, ev: (h.ev || []).slice().sort(porData), pv: (h.pv || []).slice().sort(porData) };
    decodificadas[h.t] = c;
    return c;
  }
  /** câmbio: a PTAX do dia (ou a última antes dele) de _indices.js; serve de divisor (R$ → US$) */
  function cambio(I) {
    if (!I || !I.ptax) return null;
    var datas = datasDe(I.ptax.d0, I.ptax.dd), v = I.ptax.v;
    return function (d) { var i = ate(datas, d); return v[i < 0 ? 0 : i]; };
  }
  /** índice acumulado do CDI na data (ou no último dia antes dela) */
  function cdiEm(I, d) {
    if (!I || !I.cdi) return null;
    if (!I._cdiDatas) Object.defineProperty(I, "_cdiDatas", { value: datasDe(I.cdi.d0, I.cdi.dd) });
    var i = ate(I._cdiDatas, d);
    return i < 0 ? I.cdi.i[0] : I.cdi.i[i];
  }

  // ---------------------------------------------------------------- contas

  /** lançamentos em ordem: data, compra antes de venda no mesmo dia, depois a ordem em que foram registrados */
  function ordenar(lancs) {
    return lancs.map(function (x, k) { return { x: x, k: k }; }).sort(function (a, b) {
      var A = a.x, B = b.x;
      if (A.data !== B.data) return A.data < B.data ? -1 : 1;
      if (A.tipo !== B.tipo) return A.tipo === "compra" ? -1 : 1;
      var ca = A.criado_em || "", cb = B.criado_em || "";
      return ca < cb ? -1 : ca > cb ? 1 : a.k - b.k;
    }).map(function (y) { return y.x; });
  }

  /** linha do tempo de uma ação: eventos (o = 0), compras (1), vendas (2) e datas-com (3). No mesmo dia, o
   *  desdobramento vale antes dos negócios (a data dele já é a primeira na base nova) e a data-com depois deles
   *  (recebe quem terminou o dia com a ação). */
  function atosDe(s, lista) {
    var d0 = lista[0].data, fim = s ? s.datas[s.datas.length - 1] : "";
    var atos = lista.map(function (x, k) { return { d: x.data, o: x.tipo === "venda" ? 2 : 1, k: k, x: x }; });
    if (s) {
      s.ev.forEach(function (ev) { if (ev[0] > d0 && ev[0] <= fim && ev[1] > 0) atos.push({ d: ev[0], o: 0, k: 0, ev: ev }); });
      s.pv.forEach(function (p) { if (p[0] >= d0 && p[0] <= fim && p[1] > 0) atos.push({ d: p[0], o: 3, k: 0, p: p }); });
    }
    return atos.sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : a.o - b.o || a.k - b.k; });
  }

  function vender(r, x, fx) {
    var q = x.quantidade;
    if (q > r.qtd + 1e-6) { r.avisos.push({ tipo: "venda_maior", data: x.data, quantidade: q, posicao: r.qtd, id: x.id }); q = r.qtd; }
    if (q <= EPS) return;
    var receita = (q * x.preco - (x.custos || 0) * q / x.quantidade) / fx(x.data);
    var custo = r.custo * q / r.qtd;
    r.vendas.push({ data: x.data, quantidade: q, receita: receita, custo: custo, resultado: receita - custo, id: x.id });
    r.realizado += receita - custo; r.vendido += receita;
    r.custo -= custo; r.qtd -= q;
    if (r.qtd < 1e-6) { r.qtd = 0; r.custo = 0; }
  }

  function provento(r, p, fx, ir, fim) {
    var tipo = p[2] === "dividendo" || p[2] === "jcp" ? p[2] : "outros";
    var bruto = r.qtd * p[1], imposto = p[2] === "jcp" ? bruto * ir(p[0]) : 0;
    var pago = !!(p[3] && p[3] <= fim), taxa = fx(pago ? p[3] : fim);
    var item = { com: p[0], pag: p[3] || null, tipo: p[2], quantidade: r.qtd, porAcao: p[1], bruto: bruto / taxa,
      ir: imposto / taxa, liquido: (bruto - imposto) / taxa, pago: pago };
    r.proventos.push(item);
    if (pago) { r.recebido[tipo] += item.liquido; r.recebido.ir += item.ir; } else r.aReceber += item.liquido;
  }

  /** Posição numa ação. s: histórico decodificado (ou null, sem cotação); lancs: os lançamentos dela.
   *  op = { fx(data) → divisor da moeda (1 em reais), irJcp (padrão true), ate: "aaaa-mm-dd" (para antes, sem cotação) } */
  function posicao(s, lancs, op) {
    op = op || {};
    var fx = op.fx || UM, ir = op.irJcp === false ? SEM_IR : irJcp;
    var lista = ordenar(lancs), fim = s ? s.datas[s.datas.length - 1] : null;
    var r = { t: lista[0].ticker, qtd: 0, custo: 0, realizado: 0, comprado: 0, vendido: 0, aReceber: 0,
      recebido: { dividendo: 0, jcp: 0, outros: 0, ir: 0 }, proventos: [], eventos: [], vendas: [], avisos: [],
      lancamentos: lista, inicio: lista[0].data, semHistorico: !s };
    atosDe(s, lista).forEach(function (a) {
      if (op.ate && a.d > op.ate) return;
      if (a.o === 0) {
        if (r.qtd > EPS) { r.qtd *= a.ev[1]; r.eventos.push({ data: a.ev[0], fator: a.ev[1], tipo: a.ev[2] }); }
      } else if (a.o === 1) {
        var x = a.x, v = (x.quantidade * x.preco + (x.custos || 0)) / fx(x.data);
        r.qtd += x.quantidade; r.custo += v; r.comprado += v;
      } else if (a.o === 2) {
        vender(r, a.x, fx);
      } else if (r.qtd > EPS) {
        provento(r, a.p, fx, ir, fim);
      }
    });
    if (op.ate) return r;
    var i = s ? s.datas.length - 1 : -1;
    r.preco = i >= 0 ? s.precos[i] / fx(s.datas[i]) : null;
    r.dataPreco = i >= 0 ? s.datas[i] : null;
    r.aberta = r.qtd > EPS;
    r.pm = r.aberta ? r.custo / r.qtd : null;
    r.valor = r.preco == null ? r.custo : r.qtd * r.preco;   // sem cotação no site: fica pelo custo
    r.valorizacao = r.valor - r.custo;
    r.valorizacaoPct = r.custo > EPS ? r.valorizacao / r.custo : null;
    r.proventosRecebidos = r.recebido.dividendo + r.recebido.jcp + r.recebido.outros;
    r.resultado = r.valorizacao + r.realizado + r.proventosRecebidos + r.aReceber;
    if (!s) r.avisos.push({ tipo: "sem_historico" });
    else if (r.inicio < s.datas[0]) r.avisos.push({ tipo: "antes_do_historico", data: s.datas[0] });
    return r;
  }

  /** quantas ações a pessoa tinha no fim do dia `data` (confere a venda antes de gravar) */
  function quantidadeEm(s, lancs, data) {
    var antes = lancs.filter(function (x) { return x.data <= data; });
    return antes.length ? posicao(s, antes, { ate: data }).qtd : 0;
  }

  /** a carteira inteira: uma posição por ação, abertas (da maior para a menor) e encerradas, e os totais.
   *  series: { TICKER: histórico decodificado } */
  function calcular(lancs, series, op) {
    var por = {};
    lancs.forEach(function (x) { (por[x.ticker] = por[x.ticker] || []).push(x); });
    var todas = Object.keys(por).sort().map(function (tk) { return posicao(series[tk] || null, por[tk], op); });
    var abertas = todas.filter(function (p) { return p.aberta; }), encerradas = todas.filter(function (p) { return !p.aberta; });
    var soma = function (lista, f) { return lista.reduce(function (a, p) { return a + f(p); }, 0); };
    var t = {
      valor: soma(abertas, function (p) { return p.valor; }),
      custo: soma(abertas, function (p) { return p.custo; }),
      realizado: soma(todas, function (p) { return p.realizado; }),
      proventos: soma(todas, function (p) { return p.proventosRecebidos; }),
      aReceber: soma(todas, function (p) { return p.aReceber; }),
      ir: soma(todas, function (p) { return p.recebido.ir; }),
      comprado: soma(todas, function (p) { return p.comprado; }),
      vendido: soma(todas, function (p) { return p.vendido; }),
      resultado: soma(todas, function (p) { return p.resultado; }),
    };
    t.valorizacao = t.valor - t.custo;
    t.valorizacaoPct = t.custo > EPS ? t.valorizacao / t.custo : null;
    t.resultadoPct = t.comprado > EPS ? t.resultado / t.comprado : null;
    abertas.forEach(function (p) { p.peso = t.valor > EPS ? p.valor / t.valor : null; });
    abertas.sort(function (a, b) { return b.valor - a.valor; });
    encerradas.sort(function (a, b) { return b.resultado - a.resultado; });
    var avisos = [];
    todas.forEach(function (p) { p.avisos.forEach(function (a) { avisos.push(Object.assign({ t: p.t }, a)); }); });
    return { posicoes: abertas, encerradas: encerradas, total: t, avisos: avisos };
  }

  /** Série diária da carteira: valor das ações no fechamento, custo das posições e a cota. A cota anda com o retorno
   *  do dia, (valor de hoje − valor de ontem − compras + vendas + proventos) ÷ (valor de ontem + compras): a compra
   *  entra no começo do dia pelo preço pago, a venda sai no fim pelo preço recebido, e o provento entra no pregão
   *  seguinte à data-com, quando o preço cai. itens: [{ s, lancs }]; op como em posicao(). */
  function diaria(itens, op) {
    op = op || {};
    var fx = op.fx || UM, ir = op.irJcp === false ? SEM_IR : irJcp;
    var porAcao = itens.filter(function (it) { return it.s && it.lancs.length; }).map(function (it) {
      var s = it.s, lista = ordenar(it.lancs), atos = atosDe(s, lista), k = 0, qtd = 0, custo = 0, pend = [], dias = [];
      for (var i = desde(s.datas, lista[0].data); i < s.datas.length; i++) {
        var d = s.datas[i], entra = 0, sai = 0, dist = 0;
        while (k < atos.length && atos[k].d <= d) {
          var a = atos[k++], x = a.x;
          if (a.o === 0) {
            if (qtd > EPS) qtd *= a.ev[1];
          } else if (a.o === 1) {
            var v = (x.quantidade * x.preco + (x.custos || 0)) / fx(x.data);
            qtd += x.quantidade; custo += v; entra += v;
          } else if (a.o === 2) {
            var q = Math.min(x.quantidade, qtd);
            if (q > EPS) {
              sai += (q * x.preco - (x.custos || 0) * q / x.quantidade) / fx(x.data);
              custo -= custo * q / qtd; qtd -= q;
              if (qtd < 1e-6) { qtd = 0; custo = 0; }
            }
          } else if (qtd > EPS) {
            var b = qtd * a.p[1];
            pend.push({ com: a.d, v: b - (a.p[2] === "jcp" ? b * ir(a.p[0]) : 0) });
          }
        }
        // provento cuja data-com já passou: o preço caiu hoje, o dinheiro conta como retorno
        pend = pend.filter(function (p) { if (p.com < d) { dist += p.v / fx(d); return false; } return true; });
        dias.push({ d: d, qtd: qtd, preco: s.precos[i], custo: custo, entra: entra, sai: sai, dist: dist });
      }
      return dias;
    });
    var marca = {};
    porAcao.forEach(function (dias) { dias.forEach(function (x) { marca[x.d] = 1; }); });
    var datas = Object.keys(marca).sort(), ptr = porAcao.map(function () { return -1; });
    var out = { datas: datas, valor: [], custo: [], cota: [] }, cota = 1, vAnt = 0;
    datas.forEach(function (d) {
      var V = 0, C = 0, E = 0, S = 0, P = 0, taxa = fx(d);
      porAcao.forEach(function (dias, j) {
        var p = ptr[j];
        while (p + 1 < dias.length && dias[p + 1].d <= d) { p++; E += dias[p].entra; S += dias[p].sai; P += dias[p].dist; }
        ptr[j] = p;
        if (p >= 0) { V += dias[p].qtd * dias[p].preco / taxa; C += dias[p].custo; }
      });
      var base = vAnt + E;
      if (base > EPS) cota = Math.max(0, cota * (1 + (V - vAnt - E + S + P) / base));
      out.valor.push(V); out.custo.push(C); out.cota.push(cota);
      vAnt = V;
    });
    return out;
  }

  /** Marcas do gráfico de uma ação: uma por pregão e tipo, com a soma das quantidades. A data vai para o primeiro
   *  pregão em ou depois do lançamento, entre as `datas` do gráfico; o que cai fora do período fica de fora. */
  function marcadores(lancs, datas) {
    var por = {}, lista = [];
    if (!datas || !datas.length) return lista;
    ordenar(lancs).forEach(function (x) {
      if (x.data < datas[0]) return;
      var i = desde(datas, x.data);
      if (i >= datas.length) return;
      var d = datas[i], k = d + "|" + x.tipo;
      if (!por[k]) { por[k] = { data: d, tipo: x.tipo, quantidade: 0, valor: 0, itens: [] }; lista.push(por[k]); }
      por[k].quantidade += x.quantidade; por[k].valor += x.quantidade * x.preco; por[k].itens.push(x);
    });
    return lista.sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : a.tipo === "compra" ? -1 : 1; });
  }

  /** retorno total → ao ano, para períodos de um ano ou mais (null antes disso) */
  function anual(total, d0, d1) {
    var anos = (Date.parse(d1) - Date.parse(d0)) / (365.25 * 864e5);
    return total == null || anos < 1 || total <= -1 ? null : Math.pow(1 + total, 1 / anos) - 1;
  }

  // ---------------------------------------------------------------- lançamentos: conferência e CSV

  /** o que há de errado num lançamento ("" se nada): tipo, ticker, data, data_futura, quantidade, preco, custos */
  function problema(x, conhecidos, hoje) {
    if (!x || (x.tipo !== "compra" && x.tipo !== "venda")) return "tipo";
    if (!conhecidos || !conhecidos[x.ticker]) return "ticker";
    if (!dataValida(x.data) || x.data < "1990-01-01") return "data";
    if (hoje && x.data > hoje) return "data_futura";
    if (!(x.quantidade > 0) || x.quantidade > 1e10) return "quantidade";
    if (!(x.preco > 0) || x.preco > 1e7) return "preco";
    if (x.custos != null && (!(x.custos >= 0) || x.custos > 1e7)) return "custos";
    return "";
  }
  /** só os campos de um lançamento, com números de verdade */
  function limpo(x) {
    return { ticker: String(x.ticker || "").trim().toUpperCase(), tipo: x.tipo, data: x.data, quantidade: +x.quantidade,
      preco: +x.preco, custos: x.custos == null || x.custos === "" ? 0 : +x.custos };
  }

  function numeroCsv(v, en) { return en ? String(v) : String(v).replace(".", ","); }
  /** CSV com um lançamento por linha: em português separado por ";" e com vírgula decimal (abre direto no Excel em
   *  português); em inglês, "," e ponto */
  function csv(lancs, en) {
    var sep = en ? "," : ";";
    var linhas = [en ? ["date", "type", "ticker", "quantity", "price", "costs"] : ["data", "tipo", "ticker", "quantidade", "preco", "custos"]];
    ordenar(lancs).forEach(function (x) {
      linhas.push([x.data, en ? (x.tipo === "compra" ? "buy" : "sell") : x.tipo, x.ticker, numeroCsv(x.quantidade, en),
        numeroCsv(x.preco, en), numeroCsv(x.custos || 0, en)]);
    });
    return linhas.map(function (l) { return l.join(sep); }).join("\r\n") + "\r\n";
  }
  /** "1.234,56", "1234.56", "1,234.56", "R$ 10" → número (NaN se não for) */
  function lerNumero(v) {
    var s = String(v == null ? "" : v).replace(/[R$US\s]/g, "");
    if (!s) return NaN;
    if (s.indexOf(",") >= 0 && s.indexOf(".") >= 0) s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
    else if (s.indexOf(",") >= 0) s = s.replace(",", ".");
    return /^-?\d+(\.\d+)?$/.test(s) ? +s : NaN;
  }
  var TIPOS = { compra: "compra", c: "compra", buy: "compra", b: "compra", venda: "venda", v: "venda", sell: "venda", s: "venda" };
  /** Lê o CSV do próprio site (e planilhas no mesmo formato): separador ";", "," ou tabulação, data aaaa-mm-dd ou
   *  dd/mm/aaaa, cabeçalho opcional em português ou inglês. → { itens, erros: [{ linha, texto }] } */
  function lerCsv(texto) {
    var linhas = String(texto || "").replace(/^﻿/, "").split(/\r?\n/).filter(function (l) { return l.trim(); });
    var out = { itens: [], erros: [] };
    if (!linhas.length) return out;
    var sep = linhas[0].indexOf(";") >= 0 ? ";" : linhas[0].indexOf("\t") >= 0 ? "\t" : ",";
    var nomes = { data: "data", date: "data", tipo: "tipo", type: "tipo", ticker: "ticker", acao: "ticker", "ação": "ticker",
      quantidade: "quantidade", quantity: "quantidade", qtd: "quantidade", preco: "preco", "preço": "preco", price: "preco",
      custos: "custos", costs: "custos", taxas: "custos", fees: "custos" };
    var ordem = ["data", "tipo", "ticker", "quantidade", "preco", "custos"], ini = 0;
    var cab = linhas[0].split(sep).map(function (c) { return c.trim().toLowerCase().replace(/^"|"$/g, ""); });
    if (cab.some(function (c) { return nomes[c]; })) { ordem = cab.map(function (c) { return nomes[c] || ""; }); ini = 1; }
    for (var n = ini; n < linhas.length; n++) {
      var cel = linhas[n].split(sep).map(function (c) { return c.trim().replace(/^"|"$/g, ""); }), r = {};
      ordem.forEach(function (campo, k) { if (campo) r[campo] = cel[k]; });
      var d = String(r.data || ""), m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d);
      var x = { data: m ? m[3] + "-" + m[2] + "-" + m[1] : d, tipo: TIPOS[String(r.tipo || "").toLowerCase()] || "",
        ticker: String(r.ticker || "").toUpperCase(), quantidade: lerNumero(r.quantidade), preco: lerNumero(r.preco),
        custos: r.custos == null || r.custos === "" ? 0 : lerNumero(r.custos) };
      out.itens.push({ linha: n + 1, x: x });
    }
    return out;
  }

  // ---------------------------------------------------------------- onde ficam os lançamentos

  function novoId() {
    return window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID() : "l-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }
  function armazenamento() { try { return window.localStorage; } catch (e) { return null; } }

  /** sem login: neste navegador */
  var local = {
    ler: function () {
      var st = armazenamento();
      try {
        var v = JSON.parse((st && st.getItem(CHAVE_LOCAL)) || "[]");
        return Array.isArray(v) ? v.filter(function (x) { return x && x.id && x.ticker && x.data; }) : [];
      } catch (e) { return []; }
    },
    gravar: function (lista) {
      var st = armazenamento();
      if (!st) throw new Error("armazenamento");
      if (lista.length) st.setItem(CHAVE_LOCAL, JSON.stringify(lista)); else st.removeItem(CHAVE_LOCAL);
    },
    listar: function () { return Promise.resolve(local.ler()); },
    criar: function (itens) {
      return new Promise(function (ok) {
        var lista = local.ler();
        if (lista.length + itens.length > MAX_LANCAMENTOS) throw new Error("limite");
        var agora = Date.now();
        var novos = itens.map(function (x, k) { return Object.assign(limpo(x), { id: novoId(), criado_em: new Date(agora + k).toISOString() }); });
        local.gravar(lista.concat(novos));
        ok(novos);
      });
    },
    alterar: function (id, x) {
      return new Promise(function (ok) {
        local.gravar(local.ler().map(function (y) { return y.id === id ? Object.assign({}, y, limpo(x)) : y; }));
        ok();
      });
    },
    apagar: function (id) { return new Promise(function (ok) { local.gravar(local.ler().filter(function (y) { return y.id !== id; })); ok(); }); },
    apagarTudo: function () { return new Promise(function (ok) { local.gravar([]); ok(); }); },
  };

  function numeros(x) {
    return { id: x.id, ticker: x.ticker, tipo: x.tipo, data: x.data, quantidade: +x.quantidade, preco: +x.preco, custos: +(x.custos || 0), criado_em: x.criado_em };
  }
  /** com login: tabela transacao no Supabase; as regras do banco só deixam cada um ver e mudar as próprias linhas */
  function remoto(sb, uid) {
    function dados(r) { if (r.error) throw r.error; return r.data; }
    return {
      listar: function () {
        var todos = [], pagina = 1000;   // o Supabase devolve no máximo 1.000 linhas por vez
        function parte(de) {
          return sb.from(TABELA).select(CAMPOS).order("data").order("criado_em").range(de, de + pagina - 1).then(dados).then(function (d) {
            todos = todos.concat((d || []).map(numeros));
            return d && d.length === pagina ? parte(de + pagina) : todos;
          });
        }
        return parte(0);
      },
      criar: function (itens) {
        var linhas = itens.map(limpo), lotes = [];
        for (var i = 0; i < linhas.length; i += 500) lotes.push(linhas.slice(i, i + 500));
        return lotes.reduce(function (p, lote) {
          return p.then(function (acc) { return sb.from(TABELA).insert(lote).select(CAMPOS).then(dados).then(function (d) { return acc.concat(d.map(numeros)); }); });
        }, Promise.resolve([]));
      },
      alterar: function (id, x) { return sb.from(TABELA).update(limpo(x)).eq("id", id).then(dados); },
      apagar: function (id) { return sb.from(TABELA).delete().eq("id", id).then(dados); },
      apagarTudo: function () { return sb.from(TABELA).delete().eq("user_id", uid).then(dados); },
    };
  }

  // ---------------------------------------------------------------- conta (Supabase)

  var conta = { sb: null, usuario: null, promessa: null, recuperando: false, desenhada: undefined };
  function configurada() { return !!(CONTA.url && CONTA.chave); }
  function sessaoGuardada() { var st = armazenamento(); try { return !!(st && st.getItem(CHAVE_SESSAO)); } catch (e) { return false; } }

  var scripts = {};
  /** um script, uma vez (tag script: funciona também abrindo o arquivo local) */
  function carregarScript(src, pronto) {
    if (pronto()) return Promise.resolve();
    if (scripts[src]) return scripts[src];
    scripts[src] = new Promise(function (ok, falha) {
      var s = document.createElement("script");
      s.src = src;
      s.onload = function () { if (pronto()) ok(); else { delete scripts[src]; falha(new Error(src)); } };
      s.onerror = function () { delete scripts[src]; falha(new Error(src)); };
      document.head.appendChild(s);
    });
    return scripts[src];
  }

  /** liga o supabase-js e a sessão guardada; uma vez */
  function iniciarConta() {
    if (!configurada()) return Promise.resolve(null);
    if (conta.promessa) return conta.promessa;
    conta.promessa = carregarScript(SUPABASE_JS, function () { return !!(window.supabase && window.supabase.createClient); }).then(function () {
      var sb = window.supabase.createClient(CONTA.url, CONTA.chave, {
        auth: { storageKey: CHAVE_SESSAO, flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      });
      conta.sb = sb;
      sb.auth.onAuthStateChange(function (evento, sessao) {
        var antes = conta.usuario ? conta.usuario.id : null, agora = sessao && sessao.user ? sessao.user : null;
        conta.usuario = agora;
        if (evento === "PASSWORD_RECOVERY") conta.recuperando = true;
        // fora do retorno do evento: chamar o Supabase dentro dele pode travar (documentação do supabase-js)
        if (antes !== (agora ? agora.id : null) || evento === "PASSWORD_RECOVERY") setTimeout(function () { mudouConta(evento === "PASSWORD_RECOVERY"); }, 0);
      });
      return sb.auth.getSession().then(function (r) {
        conta.usuario = r.data && r.data.session ? r.data.session.user : null;
        return sb;
      });
    }).catch(function (e) { conta.promessa = null; throw e; });
    return conta.promessa;
  }

  var cache = { promessa: null, origem: "local" };
  function esquecer() { cache.promessa = null; }
  /** a sessão mudou (login, logout, outra aba, link de senha): redesenha se a tela ainda mostra outra conta */
  function mudouConta(forcar) {
    var agora = conta.usuario ? conta.usuario.id : null;
    if (!forcar && agora === conta.desenhada) return;
    esquecer();
    if (document.body.getAttribute("data-pagina") === "carteira") render(document.getElementById("app"));
  }
  /** de onde vêm os lançamentos agora: da conta (entrou) ou do navegador */
  function armazem() {
    if (!configurada() || (!conta.sb && !sessaoGuardada())) return Promise.resolve({ tipo: "local", api: local });
    return iniciarConta().then(function () {
      return conta.usuario ? { tipo: "conta", api: remoto(conta.sb, conta.usuario.id) } : { tipo: "local", api: local };
    }, function () { return { tipo: "local", api: local, erroConta: true }; });
  }
  /** os lançamentos de quem está usando, uma leitura por vez (a aba Gráficos usa para as marcas) */
  function transacoes() {
    if (!cache.promessa) {
      cache.promessa = armazem().then(function (a) {
        cache.origem = a.tipo; cache.erroConta = !!a.erroConta;
        return a.api.listar();
      });
      cache.promessa.catch(function () { cache.promessa = null; });
    }
    return cache.promessa;
  }

  // ---------------------------------------------------------------- dados sob demanda

  function versao() { var D = window.DADOS || {}; return String(D.cotacoes_em || D.gerado_em || "").replace(/\D/g, ""); }
  function carregarHist(nome) {
    return carregarScript("data/historico/" + nome + ".js?v=" + versao(), function () {
      return nome === "_indices" ? !!window.INDICES : !!(window.HIST && window.HIST[nome]);
    });
  }
  function carregarLwc() {
    var G = window.RealTermsGraficos;
    return carregarScript(G && G.lwc ? G.lwc : LWC, function () { return !!window.LightweightCharts; }).then(function () { return window.LightweightCharts; });
  }

  // ---------------------------------------------------------------- tela

  var ui = { sel: "", desde: "compra", evolucao: "patrimonio", editando: null, tipo: "compra", login: { aberto: false, modo: "entrar" }, confirmar: "", msg: null };
  var rodada = 0;
  var vivos = [];   // gráficos na tela: soltos ao redesenhar ou sair da aba
  function limparGraficos() { vivos.forEach(function (c) { try { c.remove(); } catch (e) { /* já solto */ } }); vivos = []; }
  function cor(nome) { return getComputedStyle(document.documentElement).getPropertyValue(nome).trim(); }

  function render(app) {
    var X = window.RealTerms, L = X.L, esc = X.esc, en = X.estado.lingua === "en";
    var usd = X.estado.moeda === "usd", simbolo = usd ? "US$" : "R$";
    document.title = L("Carteira", "Portfolio") + " · Real Terms";
    limparGraficos();
    var minha = ++rodada;
    var m = location.hash.match(/^#\/carteira\/([A-Za-z0-9]+)/);
    if (m) ui.sel = m[1].toUpperCase();
    var hoje = hojeLocal();
    var CONHECIDOS = {}, TICKERS = [];
    X.EMPRESAS.forEach(function (e) { e.tickers.forEach(function (t) { CONHECIDOS[t] = e; TICKERS.push({ t: t, e: e }); }); });

    // ------------------------------------------------------------ formatos
    var NFQ = new Intl.NumberFormat(X.locale(), { maximumFractionDigits: 4 });
    function qtd(v) { return v == null ? "–" : NFQ.format(v); }
    function din(v) { return v == null || !isFinite(v) ? "–" : (v < -0.005 ? "-" : "") + simbolo + " " + X.nf(2).format(Math.abs(v)); }
    function reais(v) { return v == null || !isFinite(v) ? "–" : "R$ " + X.nf(2).format(v); }
    function sinal(v, f) { return v == null || !isFinite(v) ? "–" : (v > 0.005 ? "+" : "") + f(v); }
    function pct(v) { return v == null || !isFinite(v) ? "–" : (v > 0.00005 ? "+" : "") + X.pct(v, 2); }
    function classe(v) { return v == null || Math.abs(v) < 0.005 ? "" : v > 0 ? "pos" : "neg"; }
    function nomeTipo(t) { return t === "compra" ? L("Compra", "Buy") : L("Venda", "Sell"); }
    function nomeProvento(t) {
      return t === "dividendo" ? L("Dividendo", "Dividend") : t === "jcp" ? L("JCP", "Interest on equity") :
        t === "rendimento" ? L("Rendimento", "Income") : t === "restituicao" ? L("Restituição de capital", "Capital return") : t;
    }
    function nomeEvento(ev) {
      var f = ev.fator, txt = ev.tipo === "bonificacao" ? L("Bonificação ", "Bonus shares ") + X.nf(0).format((f - 1) * 100) + "%" :
        f >= 1 ? L("Desdobramento 1:", "Split 1:") + NFQ.format(f) : L("Grupamento ", "Reverse split ") + NFQ.format(1 / f) + ":1";
      return txt;
    }
    var ERROS = {
      tipo: L("Escolha compra ou venda.", "Choose buy or sell."),
      ticker: L("Escolha uma ação da lista (as do Ibovespa, que o site acompanha).", "Pick a stock from the list (the Ibovespa stocks the site covers)."),
      data: L("Data inválida.", "Invalid date."),
      data_futura: L("A data não pode ser depois de hoje.", "The date can't be in the future."),
      quantidade: L("Informe a quantidade de ações.", "Enter the number of shares."),
      preco: L("Informe o preço por ação.", "Enter the price per share."),
      custos: L("Custos inválidos.", "Invalid costs."),
      limite: L("Limite de " + X.nf(0).format(MAX_LANCAMENTOS) + " lançamentos atingido.", "Limit of " + X.nf(0).format(MAX_LANCAMENTOS) + " entries reached."),
      armazenamento: L("Este navegador não deixou gravar (modo privado ou armazenamento cheio).", "This browser didn't allow saving (private mode or storage full)."),
    };
    function mensagemErro(e) {
      var s = String((e && (e.message || e.error_description)) || e || "");
      if (ERROS[s]) return ERROS[s];
      if (/invalid login credentials/i.test(s)) return L("E-mail ou senha incorretos.", "Wrong email or password.");
      if (/already registered|already exists/i.test(s)) return L("Já existe uma conta com esse e-mail. Use Entrar.", "There is already an account with this email. Use Sign in.");
      if (/email not confirmed/i.test(s)) return L("Confirme o e-mail pelo link que enviamos antes de entrar.", "Confirm your email through the link we sent before signing in.");
      if (/password/i.test(s) && /(least|short|weak)/i.test(s)) return L("Senha fraca: use ao menos " + SENHA_MIN + " caracteres, com letras e números.", "Weak password: use at least " + SENHA_MIN + " characters, with letters and numbers.");
      if (/rate limit|too many/i.test(s)) return L("Muitas tentativas. Espere alguns minutos e tente de novo.", "Too many attempts. Wait a few minutes and try again.");
      if (/limite de lan/i.test(s)) return ERROS.limite;
      if (/failed to fetch|network|load failed/i.test(s)) return L("Sem conexão com o servidor. Confira a internet e tente de novo.", "Couldn't reach the server. Check your connection and try again.");
      return L("Não deu certo: ", "That didn't work: ") + s;
    }

    // ------------------------------------------------------------ esqueleto
    // tudo dentro de um invólucro novo a cada desenho: os ouvintes de clique vão nele e somem junto com ele
    app.innerHTML = '<div class="cart-pagina" id="cart-pagina">' +
      '<section class="mapa-cab sim-cab"><span class="olho"><span class="capitulo">R$</span>' + esc(L("Carteira", "Portfolio")) + "</span>" +
      "<h1>" + esc(L("Sua carteira, compra a compra", "Your portfolio, trade by trade")) + "</h1>" +
      '<p class="mudo">' + esc(L(
        "Registre suas compras e vendas. O resultado soma a valorização, o lucro das vendas e os proventos (dividendos e JCP) desde a compra, com desdobramentos e grupamentos já considerados, e os pontos de compra e venda aparecem no gráfico de cada ação.",
        "Record your buys and sells. The result adds price gains, profit on sales and payouts (dividends and interest on equity) since each purchase, with splits and reverse splits already accounted for, and your buy and sell points show up on each stock's chart.")) + "</p></section>" +
      '<section class="cartao cart-conta" id="cart-conta" aria-live="polite"></section>' +
      '<div id="cart-msg" class="cart-msg" role="status" hidden></div>' +
      '<div id="cart-resumo"><section class="cartao"><p class="mudo">' + esc(L("Carregando a carteira…", "Loading the portfolio…")) + "</p></section></div>" +
      '<section class="cartao cart-novo" id="cart-novo"></section>' +
      '<section class="cartao" id="cart-lista" hidden></section>' +
      '<p class="aviso">' + esc(L(
        "Contas sobre o fechamento de cada pregão (B3), com os proventos e eventos que a B3 publica. Preço médio com os custos, como na regra do IR, e JCP com o IR retido na fonte pela data-com (" + window.RealTermsImpostos.textoJcp() + "); o cálculo não substitui o informe da corretora nem a apuração do imposto. Não é recomendação de investimento.",
        "Calculated on each trading day's close (B3), with the payouts and corporate events B3 publishes. Average cost includes fees, as Brazil's tax rules require, and interest on equity is net of the tax withheld at source by record date (" + window.RealTermsImpostos.textoJcp(true) + "). This doesn't replace your broker's statement or your tax calculation. Not investment advice.")) + "</p></div>";

    var el = function (id) { return document.getElementById(id); };
    var raiz = el("cart-pagina");
    var estado = { lista: [], origem: "local", series: {}, I: null, carteira: null, fx: UM, locais: 0 };

    function mostrarMsg(texto, tipo) {
      var c = el("cart-msg");
      if (!c) return;
      c.hidden = !texto; c.className = "cart-msg" + (tipo ? " " + tipo : "");
      c.textContent = texto || "";
    }
    if (ui.msg) { mostrarMsg(ui.msg.texto, ui.msg.tipo); ui.msg = null; }

    // ------------------------------------------------------------ conta
    function desenharConta() {
      var c = el("cart-conta");
      if (!c) return;
      if (!configurada()) {
        c.innerHTML = '<p class="cart-conta-linha mudo">' + esc(L(
          "A carteira fica salva só neste navegador. Para não perder os lançamentos, exporte o arquivo de vez em quando (no fim da lista).",
          "The portfolio is saved in this browser only. To keep your entries safe, export the file now and then (at the end of the list).")) + "</p>";
        return;
      }
      if (conta.recuperando && conta.usuario) {
        c.innerHTML = '<form class="cart-login" id="cart-nova-senha"><h2>' + esc(L("Defina a nova senha", "Set a new password")) + "</h2>" +
          '<label class="cart-campo"><span class="sim-rot">' + esc(L("Nova senha", "New password")) + '</span><input type="password" id="cart-senha-nova" autocomplete="new-password" minlength="' + SENHA_MIN + '" required></label>' +
          '<div class="cart-acoes"><button type="submit" class="botao">' + esc(L("Salvar senha", "Save password")) + "</button></div>" +
          '<p class="cart-erro" id="cart-login-erro" role="alert"></p></form>';
        return;
      }
      if (conta.usuario) {
        c.innerHTML = '<div class="cart-conta-linha"><span>' + esc(L("Conectado como ", "Signed in as ")) + "<b>" + esc(conta.usuario.email || "") + "</b>. " +
          esc(L("Os lançamentos ficam na sua conta e só você os vê.", "Your entries are stored in your account and only you can see them.")) + "</span>" +
          '<span class="cart-acoes">' + (ui.confirmar === "conta" ?
            '<button type="button" class="link perigo" data-acao="apagar-conta-sim">' + esc(L("Confirmar: apagar a conta e todos os lançamentos", "Confirm: delete my account and all entries")) + '</button><button type="button" class="link" data-acao="nao">' + esc(L("Não", "No")) + "</button>" :
            '<button type="button" class="link" data-acao="apagar-conta">' + esc(L("Apagar minha conta", "Delete my account")) + "</button>") +
          '<button type="button" class="botao sec botao-p" data-acao="sair">' + esc(L("Sair", "Sign out")) + "</button></span></div>" +
          (estado.locais ? '<div class="cart-conta-linha cart-migrar"><span>' + esc(L(
            "Este navegador tem " + estado.locais + " lançamento(s) de antes do login.", "This browser has " + estado.locais + " entr" + (estado.locais === 1 ? "y" : "ies") + " from before you signed in.")) + "</span>" +
            '<button type="button" class="botao botao-p" data-acao="migrar">' + esc(L("Levar para a conta", "Move to my account")) + "</button>" +
            (ui.confirmar === "descartar" ?
              '<button type="button" class="botao sec botao-p perigo" data-acao="descartar-sim">' + esc(L("Confirmar: apagar deste navegador", "Confirm: delete from this browser")) + "</button>" :
              '<button type="button" class="botao sec botao-p" data-acao="descartar">' + esc(L("Descartar", "Discard")) + "</button>") + "</div>" : "");
        return;
      }
      var modo = ui.login.modo;
      c.innerHTML = '<div class="cart-conta-linha"><span>' + esc(L(
        "Sem login, a carteira fica só neste navegador. Entre para guardá-la na sua conta e ver em qualquer aparelho.",
        "Without signing in, the portfolio stays in this browser only. Sign in to keep it in your account and see it on any device.")) + "</span>" +
        (ui.login.aberto ? "" : '<button type="button" class="botao botao-p" data-acao="abrir-login">' + esc(L("Entrar ou criar conta", "Sign in or create account")) + "</button>") + "</div>" +
        (ui.login.aberto ?
          '<form class="cart-login" id="cart-login" novalidate>' +
          '<div class="pilulas" role="group" data-grupo="modo-login"><button type="button" data-valor="entrar" aria-pressed="' + (modo === "entrar") + '">' + esc(L("Entrar", "Sign in")) + "</button>" +
          '<button type="button" data-valor="criar" aria-pressed="' + (modo === "criar") + '">' + esc(L("Criar conta", "Create account")) + "</button></div>" +
          '<div class="cart-linha">' +
          '<label class="cart-campo"><span class="sim-rot">E-mail</span><input type="email" id="cart-email" autocomplete="email" required></label>' +
          '<label class="cart-campo"><span class="sim-rot">' + esc(L("Senha", "Password")) + '</span><input type="password" id="cart-senha" autocomplete="' + (modo === "criar" ? "new-password" : "current-password") + '" required' + (modo === "criar" ? ' minlength="' + SENHA_MIN + '"' : "") + "></label>" +
          '<div class="cart-acoes"><button type="submit" class="botao">' + esc(modo === "criar" ? L("Criar conta", "Create account") : L("Entrar", "Sign in")) + "</button>" +
          (CONTA.google ? '<button type="button" class="botao sec" data-acao="google">' + esc(L("Entrar com Google", "Sign in with Google")) + "</button>" : "") +
          '<button type="button" class="botao sec" data-acao="fechar-login">' + esc(L("Agora não", "Not now")) + "</button></div></div>" +
          (modo === "criar" ? '<p class="mudo cart-nota">' + esc(L("Senha com ao menos " + SENHA_MIN + " caracteres. Usamos o e-mail só para o login.", "Password with at least " + SENHA_MIN + " characters. We use your email only to sign you in.")) + "</p>" :
            CONTA.recuperarSenha ? '<p class="cart-nota"><button type="button" class="link" data-acao="esqueci">' + esc(L("Esqueci a senha", "Forgot password")) + "</button></p>" : "") +
          '<p class="cart-erro" id="cart-login-erro" role="alert"></p></form>' : "");
    }

    // ------------------------------------------------------------ formulário
    function desenharForm() {
      var c = el("cart-novo");
      if (!c) return;
      var x = ui.editando;
      var v = function (campo) { return x && x[campo] != null ? esc(String(x[campo])) : ""; };
      var tipo = x ? x.tipo : ui.tipo;
      c.innerHTML = "<h2>" + esc(x ? L("Editar lançamento", "Edit entry") : L("Novo lançamento", "New entry")) + "</h2>" +
        '<form id="cart-form" class="cart-form" novalidate autocomplete="off">' +
        '<div class="cart-campo"><span class="sim-rot">' + esc(L("Tipo", "Type")) + '</span><div class="pilulas" role="group" data-grupo="tipo">' +
        '<button type="button" data-valor="compra" aria-pressed="' + (tipo === "compra") + '">' + esc(L("Compra", "Buy")) + "</button>" +
        '<button type="button" data-valor="venda" aria-pressed="' + (tipo === "venda") + '">' + esc(L("Venda", "Sell")) + "</button></div></div>" +
        '<label class="cart-campo cart-campo-ticker"><span class="sim-rot">' + esc(L("Ação", "Stock")) + "</span>" +
        '<input id="cart-ticker" type="text" spellcheck="false" autocapitalize="characters" placeholder="PETR4" value="' + v("ticker") + '" role="combobox" aria-expanded="false" aria-controls="cart-sug">' +
        '<ul id="cart-sug" class="sugestoes" role="listbox" hidden></ul></label>' +
        '<label class="cart-campo"><span class="sim-rot">' + esc(L("Data", "Date")) + '</span><input type="date" id="cart-data" max="' + hoje + '" value="' + (x ? v("data") : "") + '"></label>' +
        '<label class="cart-campo"><span class="sim-rot">' + esc(L("Quantidade", "Shares")) + '</span><input type="number" id="cart-qtd" min="0" step="any" inputmode="decimal" value="' + v("quantidade") + '"></label>' +
        '<label class="cart-campo"><span class="sim-rot">' + esc(L("Preço por ação (R$)", "Price per share (R$)")) + '</span><input type="number" id="cart-preco" min="0" step="any" inputmode="decimal" value="' + v("preco") + '"></label>' +
        '<label class="cart-campo"><span class="sim-rot">' + esc(L("Custos (R$, opcional)", "Fees (R$, optional)")) + '</span><input type="number" id="cart-custos" min="0" step="any" inputmode="decimal" value="' + (x && x.custos ? v("custos") : "") + '"></label>' +
        '<div class="cart-acoes"><button type="submit" class="botao">' + esc(x ? L("Salvar", "Save") : L("Adicionar", "Add")) + "</button>" +
        (x ? '<button type="button" class="botao sec" data-acao="cancelar-edicao">' + esc(L("Cancelar", "Cancel")) + "</button>" : "") + "</div>" +
        "</form>" +
        '<p class="mudo cart-dica" id="cart-dica"></p><p class="cart-erro" id="cart-erro" role="alert"></p>';
      ligarForm();
      dica();
    }

    var precoAuto = true;   // o preço ainda é o fechamento que o site sugeriu (a pessoa não mexeu)
    function lerForm() {
      var tipo = (app.querySelector('[data-grupo="tipo"] [aria-pressed="true"]') || {}).getAttribute ? app.querySelector('[data-grupo="tipo"] [aria-pressed="true"]').getAttribute("data-valor") : ui.tipo;
      var custos = el("cart-custos").value;
      return { tipo: tipo, ticker: el("cart-ticker").value.trim().toUpperCase(), data: el("cart-data").value,
        quantidade: el("cart-qtd").value === "" ? NaN : +el("cart-qtd").value, preco: el("cart-preco").value === "" ? NaN : +el("cart-preco").value,
        custos: custos === "" ? 0 : +custos };
    }
    /** a dica debaixo do formulário: fechamento do dia (e o preço sugerido) e, na venda, quantas ações havia */
    function dica() {
      var alvo = el("cart-dica");
      if (!alvo) return;
      var x = lerForm();
      alvo.textContent = "";
      if (!CONHECIDOS[x.ticker] || !dataValida(x.data)) return;
      var minha2 = rodada;
      carregarHist(x.ticker).then(function () {
        if (minha2 !== rodada || !el("cart-dica")) return;
        var y = lerForm();
        if (y.ticker !== x.ticker || y.data !== x.data) return;
        var s = decodificar(window.HIST[x.ticker]), i = desde(s.datas, x.data), partes = [];
        if (i < s.datas.length && x.data >= s.datas[0]) {
          var p = s.precos[i];
          partes.push((s.datas[i] === x.data ? L("Fechamento em ", "Close on ") : L("Sem pregão nesse dia; fechamento seguinte, em ", "No trading that day; next close, on ")) + X.data(s.datas[i]) + ": " + reais(p) + ".");
          if (precoAuto && !ui.editando) el("cart-preco").value = String(Math.round(p * 100) / 100);
        } else if (x.data < s.datas[0]) {
          partes.push(L("O histórico do site começa em ", "The site's history starts on ") + X.data(s.datas[0]) + L(": proventos e desdobramentos de antes não entram.", ": earlier payouts and splits aren't included."));
        }
        if (x.tipo === "venda") {
          var outros = estado.lista.filter(function (z) { return z.ticker === x.ticker && (!ui.editando || z.id !== ui.editando.id); });
          partes.push(L("Você tinha ", "You held ") + qtd(quantidadeEm(s, outros, x.data)) + L(" ações nesse dia.", " shares on that day."));
        }
        el("cart-dica").textContent = partes.join(" ");
      }, function () { /* sem histórico: sem dica */ });
    }

    function ligarForm() {
      var form = el("cart-form"), inTk = el("cart-ticker"), sug = el("cart-sug");
      precoAuto = !ui.editando;
      form.querySelector('[data-grupo="tipo"]').addEventListener("click", function (ev) {
        var b = ev.target.closest("button[data-valor]");
        if (!b) return;
        ui.tipo = b.getAttribute("data-valor");
        form.querySelectorAll('[data-grupo="tipo"] button').forEach(function (y) { y.setAttribute("aria-pressed", String(y === b)); });
        dica();
      });
      el("cart-preco").addEventListener("input", function () { precoAuto = false; });
      el("cart-data").addEventListener("change", dica);
      el("cart-qtd").addEventListener("change", dica);
      // ações: as do site, por ticker ou nome
      var achados = [], sel = -1;
      function norm(s) { return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }
      function listar() {
        var q = norm(inTk.value.trim());
        if (!q) { sug.hidden = true; inTk.setAttribute("aria-expanded", "false"); return; }
        achados = TICKERS.filter(function (y) { return norm(y.t).indexOf(q) === 0 || norm(y.e.nome).indexOf(q) >= 0; })
          .sort(function (a, b) { return (norm(b.t).indexOf(q) === 0) - (norm(a.t).indexOf(q) === 0) || (b.e.liquidez || 0) - (a.e.liquidez || 0); }).slice(0, 8);
        sel = achados.length ? 0 : -1;
        sug.innerHTML = achados.map(function (y, k) {
          return '<li role="option" data-t="' + esc(y.t) + '" aria-selected="' + (k === sel) + '"><b>' + esc(y.t) + "</b><span>" + esc(X.nomeCurto(y.e.nome)) + "</span></li>";
        }).join("") || '<li class="mudo">' + esc(X.t("nada_encontrado")) + "</li>";
        sug.hidden = false; inTk.setAttribute("aria-expanded", "true");
      }
      function escolher(t) { inTk.value = t; sug.hidden = true; inTk.setAttribute("aria-expanded", "false"); dica(); el("cart-data").focus(); }
      inTk.addEventListener("input", listar);
      inTk.addEventListener("keydown", function (ev) {
        if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
          ev.preventDefault();
          if (!achados.length) return;
          sel = (sel + (ev.key === "ArrowDown" ? 1 : achados.length - 1)) % achados.length;
          sug.querySelectorAll("li[data-t]").forEach(function (li, k) { li.setAttribute("aria-selected", String(k === sel)); });
        } else if (ev.key === "Enter" && !sug.hidden && sel >= 0) { ev.preventDefault(); escolher(achados[sel].t); }
        else if (ev.key === "Escape") { sug.hidden = true; }
      });
      sug.addEventListener("mousedown", function (ev) { var li = ev.target.closest("li[data-t]"); if (li) { ev.preventDefault(); escolher(li.getAttribute("data-t")); } });
      inTk.addEventListener("blur", function () { setTimeout(function () { sug.hidden = true; inTk.value = inTk.value.trim().toUpperCase(); dica(); }, 150); });
      form.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var x = lerForm(), erro = el("cart-erro"), p = problema(x, CONHECIDOS, hoje);
        erro.textContent = ""; mostrarMsg("");
        if (p) { erro.textContent = ERROS[p]; return; }
        var api = estado.api, editando = ui.editando;
        var conferir = x.tipo === "venda" ? carregarHist(x.ticker).then(function () {
          var outros = estado.lista.filter(function (z) { return z.ticker === x.ticker && (!editando || z.id !== editando.id); });
          var tinha = quantidadeEm(decodificar(window.HIST[x.ticker]), outros, x.data);
          if (x.quantidade > tinha + 1e-6) throw new Error(L("Venda maior que a posição: você tinha " + qtd(tinha) + " ações de " + x.ticker + " em " + X.data(x.data) + ".",
            "Sale larger than the position: you held " + qtd(tinha) + " shares of " + x.ticker + " on " + X.data(x.data) + "."));
        }, function () { /* sem histórico: confere sem desdobramentos */ }) : Promise.resolve();
        var botao = form.querySelector('button[type="submit"]');
        botao.disabled = true;
        conferir.then(function () {
          return editando ? api.alterar(editando.id, x) : api.criar([x]);
        }).then(function () {
          ui.tipo = x.tipo; ui.editando = null; ui.sel = x.ticker;
          ui.msg = { texto: editando ? L("Lançamento alterado.", "Entry updated.") : L(nomeTipo(x.tipo) + " de " + qtd(x.quantidade) + " " + x.ticker + " registrada.", nomeTipo(x.tipo) + " of " + qtd(x.quantidade) + " " + x.ticker + " recorded."), tipo: "ok" };
          esquecer(); render(app);
        }).catch(function (e) {
          botao.disabled = false;
          erro.textContent = e && e.message && /^(Venda|Sale)/.test(e.message) ? e.message : mensagemErro(e);
        });
      });
    }

    // ------------------------------------------------------------ resumo, posições e gráficos
    function kpi(rot, valor, cls, sub) {
      return '<div class="sim-kpi"><span class="sim-kpi-rot">' + esc(rot) + '</span><b class="' + (cls || "") + '">' + valor + "</b>" + (sub ? "<small>" + sub + "</small>" : "") + "</div>";
    }
    function desenharResumo() {
      var c = el("cart-resumo"), cart = estado.carteira, t = cart.total;
      if (!estado.lista.length) {
        c.innerHTML = '<section class="cartao vazio cart-vazio"><p>' + esc(L("Nenhum lançamento ainda.", "No entries yet.")) + "</p><p>" +
          esc(L("Comece pela primeira compra no formulário abaixo: ação, data, quantidade e preço. O site sugere o fechamento do dia.",
            "Start with your first purchase in the form below: stock, date, number of shares and price. The site suggests that day's close.")) + "</p></section>";
        return;
      }
      var d = estado.diaria, I = estado.I, rent = null, cdi = null, ini = null, fim = null;
      if (d && d.datas.length) {
        ini = d.datas[0]; fim = d.datas[d.datas.length - 1];
        rent = d.cota[d.cota.length - 1] - 1;
        var c0 = cdiEm(I, ini), c1 = cdiEm(I, fim);
        cdi = c0 && c1 ? c1 / c0 - 1 : null;
      }
      var aa = rent != null ? anual(rent, ini, fim) : null;
      var html = '<section class="cartao sim-bloco"><h2>' + esc(L("Resultado da carteira", "Portfolio result")) + "</h2>" +
        '<p class="mudo sim-sub">' + esc(L("Até o fechamento de ", "Up to the close of ")) + esc(X.data(estado.ultimoPregao)) +
        (usd ? esc(L(", em dólares pela PTAX de cada dia.", ", in US dollars at each day's PTAX rate.")) : ".") + "</p>" +
        '<div class="sim-kpis">' +
        kpi(L("Patrimônio em ações", "Holdings value"), din(t.valor), "", esc(L("custo ", "cost ") + din(t.custo))) +
        kpi(L("Valorização", "Price gain"), sinal(t.valorizacao, din), classe(t.valorizacao), esc(pct(t.valorizacaoPct) + L(" sobre o custo", " on cost"))) +
        kpi(L("Lucro nas vendas", "Realized gain"), sinal(t.realizado, din), classe(t.realizado), esc(L("pelo preço médio", "at average cost"))) +
        kpi(L("Proventos", "Payouts"), din(t.proventos + t.aReceber), "", esc((t.aReceber > 0.005 ? din(t.aReceber) + L(" a receber", " to be paid") : L("recebidos", "received")) + (t.ir > 0.005 ? L(" · IR do JCP ", " · JCP tax ") + din(t.ir) : ""))) +
        kpi(L("Resultado total", "Total result"), sinal(t.resultado, din), classe(t.resultado), esc(pct(t.resultadoPct) + L(" sobre o total comprado", " on total bought"))) +
        (rent != null ? kpi(L("Rentabilidade por cotas", "Time-weighted return"), pct(rent), classe(rent), esc((aa != null ? X.pct(aa, 1) + L(" ao ano · ", " a year · ") : "") + L("CDI no período: ", "CDI over the period: ") + (cdi != null ? (cdi > 0.00005 ? "+" : "") + X.pct(cdi, 1) : "–"))) : "") +
        "</div>" + avisosHtml() + "</section>";
      // posições
      html += '<section class="cartao"><div class="cart-titulo"><h2>' + esc(L("Posições", "Holdings")) + ' <span class="mudo">' + cart.posicoes.length + "</span></h2>" +
        '<a href="#cart-novo" class="botao botao-p" data-acao="ir-form">+ ' + esc(L("Lançamento", "Entry")) + "</a></div>" +
        (cart.posicoes.length ? '<div class="tabela-wrap cart-tabela"><table><thead><tr>' +
          "<th>" + esc(L("Ação", "Stock")) + "</th><th>" + esc(L("Quantidade", "Shares")) + "</th><th>" + esc(L("Preço médio", "Avg. cost")) + "</th><th>" + esc(L("Cotação", "Price")) + "</th>" +
          "<th>" + esc(L("Valor", "Value")) + "</th><th>" + esc(L("Valorização", "Price gain")) + "</th><th>" + esc(L("Proventos", "Payouts")) + "</th><th>" + esc(L("Resultado", "Result")) + "</th><th>" + esc(L("Peso", "Weight")) + "</th>" +
          "</tr></thead><tbody>" + cart.posicoes.map(linhaPosicao).join("") + "</tbody></table></div>" :
          '<p class="mudo">' + esc(L("Nenhuma posição aberta: tudo o que foi comprado já foi vendido.", "No open positions: everything bought has been sold.")) + "</p>") +
        "</section>";
      html += '<section class="cartao" id="cart-acao"></section>';
      html += '<section class="cartao" id="cart-evolucao"></section>';
      if (cart.encerradas.length) {
        html += '<section class="cartao"><h2>' + esc(L("Posições encerradas", "Closed positions")) + "</h2>" +
          '<div class="tabela-wrap cart-tabela"><table><thead><tr><th>' + esc(L("Ação", "Stock")) + "</th><th>" + esc(L("Comprado", "Bought")) + "</th><th>" + esc(L("Vendido", "Sold")) + "</th><th>" + esc(L("Proventos", "Payouts")) + "</th><th>" + esc(L("Resultado", "Result")) + "</th></tr></thead><tbody>" +
          cart.encerradas.map(function (p) {
            return '<tr data-sel="' + esc(p.t) + '"' + (p.t === ui.sel ? ' class="sel"' : "") + '><td><div class="tk"><b>' + esc(p.t) + "</b><span>" + esc(nomeDe(p.t)) + "</span></div></td>" +
              '<td class="num">' + din(p.comprado) + '</td><td class="num">' + din(p.vendido) + '</td><td class="num">' + din(p.proventosRecebidos + p.aReceber) + "</td>" +
              '<td class="num ' + classe(p.resultado) + '">' + sinal(p.resultado, din) + "</td></tr>";
          }).join("") + "</tbody></table></div></section>";
      }
      c.innerHTML = html;
      desenharAcao();
      desenharEvolucao();
    }
    function nomeDe(tk) { return CONHECIDOS[tk] ? X.nomeCurto(CONHECIDOS[tk].nome) : ""; }
    function linhaPosicao(p) {
      return '<tr data-sel="' + esc(p.t) + '"' + (p.t === ui.sel ? ' class="sel"' : "") + ' tabindex="0"><td><div class="tk"><b>' + esc(p.t) + "</b><span>" + esc(nomeDe(p.t)) + "</span></div></td>" +
        '<td class="num">' + qtd(p.qtd) + '</td><td class="num">' + din(p.pm) + '</td><td class="num">' + (p.preco == null ? "–" : din(p.preco)) + '</td><td class="num">' + din(p.valor) + "</td>" +
        '<td class="num ' + classe(p.valorizacao) + '">' + sinal(p.valorizacao, din) + '<small class="cart-sub">' + pct(p.valorizacaoPct) + "</small></td>" +
        '<td class="num">' + din(p.proventosRecebidos + p.aReceber) + '</td><td class="num ' + classe(p.resultado) + '">' + sinal(p.resultado, din) + "</td>" +
        '<td class="num">' + (p.peso == null ? "–" : X.pct(p.peso, 1)) + "</td></tr>";
    }
    function avisosHtml() {
      var av = estado.carteira.avisos.filter(function (a) { return a.tipo !== "antes_do_historico"; });
      if (!av.length) return "";
      return '<ul class="cart-avisos">' + av.map(function (a) {
        if (a.tipo === "venda_maior") return "<li>" + esc(L("Venda de " + qtd(a.quantidade) + " " + a.t + " em " + X.data(a.data) + " maior que a posição (" + qtd(a.posicao) + "): confira os lançamentos; a conta usa só o que havia.",
          "Sale of " + qtd(a.quantidade) + " " + a.t + " on " + X.data(a.data) + " is larger than the position (" + qtd(a.posicao) + "): check your entries; the calculation uses only what you held.")) + "</li>";
        if (a.tipo === "sem_historico") return "<li>" + esc(L(a.t + " não tem cotação no site (fora do Ibovespa): fica pelo custo.", a.t + " has no price on the site (not in the Ibovespa): valued at cost.")) + "</li>";
        return "";
      }).join("") + "</ul>";
    }

    // gráfico da ação escolhida: cotação com as compras e vendas
    function desenharAcao() {
      var c = el("cart-acao"), cart = estado.carteira;
      if (!c) return;
      var todas = cart.posicoes.concat(cart.encerradas), p = todas.filter(function (y) { return y.t === ui.sel; })[0] || todas[0];
      if (!p) { c.hidden = true; return; }
      ui.sel = p.t;
      Array.prototype.forEach.call(app.querySelectorAll("tr[data-sel]"), function (tr) { tr.classList.toggle("sel", tr.getAttribute("data-sel") === p.t); });
      var s = estado.series[p.t];
      c.innerHTML = '<div class="cart-titulo"><h2>' + esc(p.t) + ' <span class="mudo">' + esc(nomeDe(p.t)) + "</span></h2>" +
        '<div class="seg" role="group" aria-label="' + esc(L("Período", "Period")) + '"><button type="button" data-desde="compra" aria-pressed="' + (ui.desde === "compra") + '">' + esc(L("Desde a compra", "Since purchase")) + "</button>" +
        '<button type="button" data-desde="tudo" aria-pressed="' + (ui.desde === "tudo") + '">' + esc(L("Tudo", "All")) + "</button></div></div>" +
        '<p class="mudo sim-sub">' + esc(L("Cotação diária ajustada por desdobramentos e grupamentos (na base de ações de hoje). ▲ compra e ▼ venda, com a quantidade; a linha tracejada é o preço médio.",
          "Daily price adjusted for splits and reverse splits (in today's share basis). ▲ buy and ▼ sell, with the number of shares; the dashed line is your average cost.")) + "</p>" +
        '<div class="grafico-lwc cart-grafico" id="cart-graf-acao"></div>' +
        '<div class="cart-detalhe">' + detalheAcao(p) + "</div>";
      if (!s) { el("cart-graf-acao").innerHTML = '<p class="mudo">' + esc(L("Sem histórico de cotações desta ação no site.", "No price history for this stock on the site.")) + "</p>"; return; }
      carregarLwc().then(function (LC) {
        if (!el("cart-graf-acao")) return;
        graficoAcao(LC, el("cart-graf-acao"), p, s);
      }, function () { el("cart-graf-acao").innerHTML = '<p class="mudo">' + esc(L("Não deu para carregar o gráfico.", "Couldn't load the chart.")) + "</p>"; });
    }
    function detalheAcao(p) {
      var linhas = [];
      p.eventos.forEach(function (ev) { linhas.push({ d: ev.data, html: "<span>" + esc(nomeEvento(ev)) + '</span><span class="mudo">' + esc(L("quantidade ajustada", "shares adjusted")) + "</span>" }); });
      p.proventos.forEach(function (x) {
        linhas.push({ d: x.com, html: "<span>" + esc(nomeProvento(x.tipo)) + " · " + esc(qtd(x.quantidade)) + L(" ações × ", " shares × ") + esc(reais(x.porAcao)) + "</span>" +
          '<span class="num">' + din(x.liquido) + (x.ir > 0.005 ? ' <small class="mudo">' + esc(L("líquido", "net")) + "</small>" : "") + "</span>" +
          '<span class="mudo">' + esc(x.pago ? L("pago em ", "paid on ") + X.data(x.pag) : x.pag ? L("a receber em ", "to be paid on ") + X.data(x.pag) : L("a receber", "to be paid")) + "</span>" });
      });
      p.vendas.forEach(function (v) {
        linhas.push({ d: v.data, html: "<span>" + esc(L("Venda de ", "Sale of ") + qtd(v.quantidade)) + '</span><span class="num ' + classe(v.resultado) + '">' + sinal(v.resultado, din) + '</span><span class="mudo">' + esc(L("lucro pelo preço médio", "gain at average cost")) + "</span>" });
      });
      if (!linhas.length) return "";
      linhas.sort(function (a, b) { return a.d < b.d ? 1 : a.d > b.d ? -1 : 0; });
      return "<h3>" + esc(L("Eventos, vendas e proventos", "Corporate events, sales and payouts")) + "</h3><ul class=\"cart-eventos\">" +
        linhas.map(function (l) { return '<li><span class="num mudo">' + esc(X.data(l.d)) + "</span>" + l.html + "</li>"; }).join("") + "</ul>";
    }

    function opcoesGrafico(fmt) {
      var G = window.RealTermsGraficos;
      return {
        autoSize: true,
        layout: { background: { type: "solid", color: "transparent" }, textColor: cor("--muted"), fontFamily: cor("--font"), fontSize: 11, attributionLogo: false },
        grid: { vertLines: { visible: false }, horzLines: { color: cor("--grid") } },
        localization: { locale: en ? "en-US" : "pt-BR", priceFormatter: fmt, timeFormatter: function (t) { return X.data(isoDe(t)); } },
        leftPriceScale: { visible: true, borderVisible: false, scaleMargins: { top: 0.14, bottom: 0.12 } },
        rightPriceScale: { visible: false },
        timeScale: { borderVisible: false, fixLeftEdge: true, fixRightEdge: true, lockVisibleTimeRangeOnResize: true, minBarSpacing: 0.01,
          tickMarkFormatter: G && G.marcaData ? function (t, tipo) { return G.marcaData(t, tipo, en); } : undefined },
        crosshair: { mode: 0, horzLine: { visible: false, labelVisible: false }, vertLine: { width: 1, style: 2, color: cor("--muted"), labelBackgroundColor: cor("--text") } },
        handleScroll: { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
        handleScale: { mouseWheel: false, pinch: true, axisPressedMouseMove: { time: true, price: false }, axisDoubleClickReset: false },
      };
    }
    function isoDe(t) {
      if (typeof t === "string") return t;
      if (typeof t === "number") return iso(t * 1000);
      return t.year + "-" + dois(t.month) + "-" + dois(t.day);
    }
    function posicionarDica(dicaEl, quadro, chart, p) {
      var rect = quadro.getBoundingClientRect();
      var cx = rect.left + chart.priceScale("left").width() + p.point.x, cy = rect.top + p.point.y;
      var dx = cx + 14, dw = dicaEl.offsetWidth;
      if (dx + dw > window.innerWidth - 8) dx = cx - dw - 14;
      dicaEl.style.left = dx + "px"; dicaEl.style.top = Math.max(8, cy - dicaEl.offsetHeight - 10) + "px";
    }
    function textoMarca(m) { return (m.tipo === "compra" ? L("C ", "B ") : L("V ", "S ")) + qtd(m.quantidade); }

    function graficoAcao(LC, quadro, p, s) {
      var G = window.RealTermsGraficos, dd = G && G.diario ? G.diario(p.t) : null;
      var datas = dd ? dd.datas : s.datas, vals = dd ? dd.aj : s.precos, fx = estado.fx;
      var ini = ui.desde === "tudo" ? "" : iso(Date.parse(p.inicio) - 92 * 864e5);
      var pts = [];
      for (var i = 0; i < datas.length; i++) if (datas[i] >= ini) pts.push({ time: datas[i], value: vals[i] / fx(datas[i]) });
      if (!pts.length) return;
      var chart = LC.createChart(quadro, opcoesGrafico(function (v) { return X.nf(2).format(v); }));
      vivos.push(chart);
      var serie = chart.addSeries(LC.LineSeries, { color: cor("--c1"), lineWidth: 2, priceScaleId: "left", priceLineVisible: false, lastValueVisible: false, crosshairMarkerRadius: 3.5, crosshairMarkerBorderWidth: 0 });
      serie.setData(pts);
      var marcas = marcadores(p.lancamentos, pts.map(function (x) { return x.time; })), porDia = {};
      marcas.forEach(function (m) { (porDia[m.data] = porDia[m.data] || []).push(m); });
      if (LC.createSeriesMarkers) LC.createSeriesMarkers(serie, marcas.map(function (m) {
        return { time: m.data, position: m.tipo === "compra" ? "belowBar" : "aboveBar", shape: m.tipo === "compra" ? "arrowUp" : "arrowDown",
          color: cor(m.tipo === "compra" ? "--pos" : "--neg"), text: textoMarca(m) };
      }));
      if (p.aberta && p.pm) serie.createPriceLine({ price: p.pm, color: cor("--muted"), lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: L("preço médio", "avg. cost") });
      chart.timeScale().fitContent();
      var tudo = function () { chart.timeScale().fitContent(); };
      chart.subscribeDblClick(tudo);
      quadro.addEventListener("dblclick", tudo);
      var dicaEl = document.getElementById("dica");
      chart.subscribeCrosshairMove(function (q) {
        if (!q.point || q.time === undefined) { dicaEl.hidden = true; return; }
        var dia = isoDe(q.time), v = q.seriesData.get(serie);
        var html = "<b>" + esc(X.data(dia)) + "</b>" + (v ? "<div><span>" + esc(p.t) + '</span><span class="num">' + din(v.value) + "</span></div>" : "");
        (porDia[dia] || []).forEach(function (m) {
          m.itens.forEach(function (x) {
            html += '<div><span><i style="--c:var(' + (x.tipo === "compra" ? "--pos" : "--neg") + ')"></i>' + esc(nomeTipo(x.tipo) + " " + qtd(x.quantidade)) + '</span><span class="num">' + esc(reais(x.preco)) + "</span></div>";
          });
        });
        dicaEl.innerHTML = html; dicaEl.hidden = false;
        posicionarDica(dicaEl, quadro, chart, q);
      });
    }

    // evolução: patrimônio × custo, ou rentabilidade × CDI
    function desenharEvolucao() {
      var c = el("cart-evolucao"), d = estado.diaria;
      if (!c) return;
      if (!d || d.datas.length < 2) { c.hidden = true; return; }
      c.innerHTML = '<div class="cart-titulo"><h2>' + esc(L("Evolução", "Over time")) + "</h2>" +
        '<div class="seg" role="group" aria-label="' + esc(L("Mostrar", "Show")) + '"><button type="button" data-evolucao="patrimonio" aria-pressed="' + (ui.evolucao === "patrimonio") + '">' + esc(L("Patrimônio", "Value")) + "</button>" +
        '<button type="button" data-evolucao="rentabilidade" aria-pressed="' + (ui.evolucao === "rentabilidade") + '">' + esc(L("Rentabilidade", "Return")) + "</button></div></div>" +
        '<p class="mudo sim-sub">' + esc(ui.evolucao === "patrimonio" ?
          L("Valor das ações em carteira no fechamento de cada pregão e quanto elas custaram (preço médio × quantidade). A distância entre as linhas é a valorização.",
            "Value of the shares you held at each day's close and what they cost (average cost × shares). The gap between the lines is the price gain.") :
          L("Rentabilidade por cotas, como a de um fundo: valorização e proventos, sem o efeito do dinheiro que entrou ou saiu. Comparada com o CDI desde a primeira compra.",
            "Time-weighted return, like a fund's: price changes and payouts, without the effect of money moving in or out. Compared with the CDI since your first purchase.")) + "</p>" +
        '<div class="grafico-lwc cart-grafico" id="cart-graf-evolucao"></div><div class="legenda" id="cart-leg-evolucao"></div>';
      carregarLwc().then(function (LC) {
        var q = el("cart-graf-evolucao");
        if (!q) return;
        graficoEvolucao(LC, q, d);
      }, function () { el("cart-graf-evolucao").innerHTML = '<p class="mudo">' + esc(L("Não deu para carregar o gráfico.", "Couldn't load the chart.")) + "</p>"; });
    }
    function graficoEvolucao(LC, quadro, d) {
      var rent = ui.evolucao === "rentabilidade", I = estado.I;
      var linhas;
      if (rent) {
        var c0 = cdiEm(I, d.datas[0]);
        linhas = [
          { nome: L("Carteira", "Portfolio"), cor: "--c1", v: d.cota.map(function (x) { return (x - 1) * 100; }) },
          { nome: "CDI", cor: "--c3", v: d.datas.map(function (dia) { var c1 = cdiEm(I, dia); return c0 && c1 ? (c1 / c0 - 1) * 100 : null; }) },
        ];
      } else {
        linhas = [
          { nome: L("Patrimônio", "Value"), cor: "--c1", v: d.valor },
          { nome: L("Custo", "Cost"), cor: "--muted", v: d.custo, tracejada: true },
        ];
      }
      var fmt = rent ? function (v) { return X.nf(1).format(v) + "%"; } : function (v) { return X.nf(0).format(v); };
      var chart = LC.createChart(quadro, opcoesGrafico(fmt));
      vivos.push(chart);
      var series = linhas.map(function (l) {
        var s = chart.addSeries(LC.LineSeries, { color: cor(l.cor), lineWidth: 2, lineStyle: l.tracejada ? 2 : 0, priceScaleId: "left", priceLineVisible: false, lastValueVisible: false, crosshairMarkerRadius: 3, crosshairMarkerBorderWidth: 0 });
        var pts = [];
        l.v.forEach(function (v, k) { if (v != null && isFinite(v)) pts.push({ time: d.datas[k], value: v }); });
        s.setData(pts);
        return { s: s, l: l };
      });
      if (rent) series[0].s.createPriceLine({ price: 0, color: cor("--muted"), lineWidth: 1, lineStyle: 2, axisLabelVisible: false });
      chart.timeScale().fitContent();
      var tudo = function () { chart.timeScale().fitContent(); };
      chart.subscribeDblClick(tudo);
      quadro.addEventListener("dblclick", tudo);
      var ult = function (v) { for (var k = v.length - 1; k >= 0; k--) if (v[k] != null) return v[k]; return null; };
      var fmtDica = rent ? function (v) { return (v > 0 ? "+" : "") + X.nf(2).format(v) + "%"; } : din;
      el("cart-leg-evolucao").innerHTML = linhas.map(function (l) {
        return '<span><i class="linha' + (l.tracejada ? " tracejada" : "") + '" style="--c:var(' + l.cor + ')"></i>' + esc(l.nome + " · " + fmtDica(ult(l.v))) + "</span>";
      }).join("");
      var dicaEl = document.getElementById("dica");
      chart.subscribeCrosshairMove(function (q) {
        if (!q.point || q.time === undefined) { dicaEl.hidden = true; return; }
        dicaEl.innerHTML = "<b>" + esc(X.data(isoDe(q.time))) + "</b>" + series.map(function (y) {
          var v = q.seriesData.get(y.s);
          return v ? '<div><span><i style="--c:var(' + y.l.cor + ')"></i>' + esc(y.l.nome) + '</span><span class="num">' + fmtDica(v.value) + "</span></div>" : "";
        }).join("");
        dicaEl.hidden = false;
        posicionarDica(dicaEl, quadro, chart, q);
      });
    }

    // ------------------------------------------------------------ lista de lançamentos
    function desenharLista() {
      var c = el("cart-lista");
      if (!c) return;
      var avisos = {};
      estado.carteira.avisos.forEach(function (a) { if (a.id) avisos[a.id] = a; });
      var lista = ordenar(estado.lista).reverse();
      c.hidden = false;
      c.innerHTML = '<div class="cart-titulo"><h2>' + esc(L("Lançamentos", "Entries")) + ' <span class="mudo">' + lista.length + "</span></h2>" +
        '<span class="cart-origem mudo">' + esc(estado.origem === "conta" ? L("na sua conta", "in your account") : L("neste navegador", "in this browser")) + "</span></div>" +
        (lista.length ? '<div class="tabela-wrap cart-tabela"><table><thead><tr><th>' + esc(L("Data", "Date")) + "</th><th class=\"esq\">" + esc(L("Tipo", "Type")) + "</th><th class=\"esq\">" + esc(L("Ação", "Stock")) + "</th><th>" +
          esc(L("Quantidade", "Shares")) + "</th><th>" + esc(L("Preço", "Price")) + "</th><th>" + esc(L("Custos", "Fees")) + "</th><th>" + esc(L("Total", "Total")) + "</th><th></th></tr></thead><tbody>" +
          lista.map(function (x) {
            var tot = x.quantidade * x.preco + (x.tipo === "compra" ? 1 : -1) * (x.custos || 0), av = avisos[x.id];
            return '<tr class="cart-lanc' + (av ? " alerta" : "") + '"' + (av ? ' title="' + esc(L("Venda maior que a posição", "Sale larger than the position")) + '"' : "") + ">" +
              '<td class="num">' + esc(X.data(x.data)) + '</td><td class="esq"><span class="cart-tipo ' + x.tipo + '">' + esc(nomeTipo(x.tipo)) + '</span></td><td class="esq"><b class="cart-tk">' + esc(x.ticker) + "</b></td>" +
              '<td class="num">' + qtd(x.quantidade) + '</td><td class="num">' + reais(x.preco) + '</td><td class="num">' + (x.custos ? reais(x.custos) : "–") + '</td><td class="num">' + reais(tot) + "</td>" +
              '<td class="cart-botoes">' + (ui.confirmar === "apagar:" + x.id ?
                '<button type="button" class="link perigo" data-apagar-sim="' + esc(x.id) + '">' + esc(L("Confirmar", "Confirm")) + '</button> <button type="button" class="link" data-acao="nao">' + esc(L("Não", "No")) + "</button>" :
                '<button type="button" class="link" data-editar="' + esc(x.id) + '">' + esc(L("Editar", "Edit")) + '</button> <button type="button" class="link" data-apagar="' + esc(x.id) + '">' + esc(L("Apagar", "Delete")) + "</button>") + "</td></tr>";
          }).join("") + "</tbody></table></div>" : "") +
        '<div class="cart-arquivo">' +
        (lista.length ? '<button type="button" class="link" data-acao="exportar">' + esc(L("Exportar CSV", "Export CSV")) + "</button>" : "") +
        '<label class="link">' + esc(L("Importar CSV", "Import CSV")) + '<input type="file" id="cart-importar" accept=".csv,text/csv,text/plain" hidden></label>' +
        (lista.length ? (ui.confirmar === "tudo" ?
          '<button type="button" class="link perigo" data-acao="apagar-tudo-sim">' + esc(L("Confirmar: apagar todos os " + lista.length + " lançamentos", "Confirm: delete all " + lista.length + " entries")) + '</button> <button type="button" class="link" data-acao="nao">' + esc(L("Não", "No")) + "</button>" :
          '<button type="button" class="link perigo" data-acao="apagar-tudo">' + esc(L("Apagar todos", "Delete all")) + "</button>") : "") +
        "</div>" +
        '<p class="mudo cart-nota">' + esc(L("CSV: data;tipo;ticker;quantidade;preco;custos (compra ou venda; data aaaa-mm-dd ou dd/mm/aaaa).", "CSV: date,type,ticker,quantity,price,costs (buy or sell; date yyyy-mm-dd).")) + "</p>";
      var inp = el("cart-importar");
      if (inp) inp.addEventListener("change", function () { if (inp.files && inp.files[0]) importar(inp.files[0]); });
    }

    function exportar() {
      var blob = new Blob(["﻿" + csv(estado.lista, en)], { type: "text/csv;charset=utf-8" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "carteira-realterms-" + hoje + ".csv";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    }
    function importar(arquivo) {
      var leitor = new FileReader();
      leitor.onload = function () {
        var r = lerCsv(leitor.result), bons = [], ruins = [];
        r.itens.forEach(function (it) { var p = problema(it.x, CONHECIDOS, hoje); if (p) ruins.push(it.linha + " (" + ERROS[p].replace(/\.$/, "") + ")"); else bons.push(it.x); });
        if (!bons.length) { mostrarMsg(L("Nenhum lançamento válido no arquivo.", "No valid entries in the file.") + (ruins.length ? " " + L("Linhas com problema: ", "Lines with problems: ") + ruins.slice(0, 5).join("; ") : ""), "erro"); return; }
        estado.api.criar(bons).then(function () {
          ui.msg = { texto: L(bons.length + " lançamento(s) importado(s).", bons.length + " entr" + (bons.length === 1 ? "y" : "ies") + " imported.") +
            (ruins.length ? " " + L(ruins.length + " linha(s) ignorada(s): ", ruins.length + " line(s) skipped: ") + ruins.slice(0, 5).join("; ") : ""), tipo: ruins.length ? "erro" : "ok" };
          esquecer(); render(app);
        }, function (e) { mostrarMsg(mensagemErro(e), "erro"); });
      };
      leitor.readAsText(arquivo);
    }

    // ------------------------------------------------------------ eventos da página
    raiz.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-acao],[data-sel],[data-desde],[data-evolucao],[data-editar],[data-apagar],[data-apagar-sim],[data-grupo='modo-login'] button");
      if (!b || !raiz.contains(b)) return;
      var acao = b.getAttribute("data-acao");
      if (b.closest("[data-grupo='modo-login']")) { ui.login.modo = b.getAttribute("data-valor"); desenharConta(); ligarLogin(); return; }
      if (b.hasAttribute("data-sel") && !ev.target.closest("a,button")) {
        ui.sel = b.getAttribute("data-sel"); desenharAcao();
        el("cart-acao").scrollIntoView({ behavior: "smooth", block: "nearest" });
        return;
      }
      if (b.hasAttribute("data-desde")) { ui.desde = b.getAttribute("data-desde"); desenharAcao(); return; }
      if (b.hasAttribute("data-evolucao")) { ui.evolucao = b.getAttribute("data-evolucao"); desenharEvolucao(); return; }
      if (b.hasAttribute("data-editar")) {
        ui.editando = estado.lista.filter(function (x) { return x.id === b.getAttribute("data-editar"); })[0] || null;
        desenharForm(); el("cart-novo").scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      if (b.hasAttribute("data-apagar")) { ui.confirmar = "apagar:" + b.getAttribute("data-apagar"); desenharLista(); return; }
      if (b.hasAttribute("data-apagar-sim")) {
        var id = b.getAttribute("data-apagar-sim");
        ui.confirmar = "";
        estado.api.apagar(id).then(function () {
          if (ui.editando && ui.editando.id === id) ui.editando = null;
          ui.msg = { texto: L("Lançamento apagado.", "Entry deleted."), tipo: "ok" }; esquecer(); render(app);
        }, function (e) { mostrarMsg(mensagemErro(e), "erro"); });
        return;
      }
      if (acao === "ir-form") { ev.preventDefault(); el("cart-novo").scrollIntoView({ behavior: "smooth", block: "start" }); var t = el("cart-ticker"); if (t) t.focus({ preventScroll: true }); return; }
      if (acao === "nao") { ui.confirmar = ""; desenharLista(); desenharConta(); ligarLogin(); return; }
      if (acao === "cancelar-edicao") { ui.editando = null; desenharForm(); return; }
      if (acao === "exportar") { exportar(); return; }
      if (acao === "apagar-tudo") { ui.confirmar = "tudo"; desenharLista(); return; }
      if (acao === "apagar-tudo-sim") {
        ui.confirmar = "";
        estado.api.apagarTudo().then(function () { ui.msg = { texto: L("Todos os lançamentos foram apagados.", "All entries deleted."), tipo: "ok" }; esquecer(); render(app); },
          function (e) { mostrarMsg(mensagemErro(e), "erro"); });
        return;
      }
      if (acao === "abrir-login") { ui.login.aberto = true; desenharConta(); ligarLogin(); var em = el("cart-email"); if (em) em.focus(); iniciarConta().catch(function () {}); return; }
      if (acao === "fechar-login") { ui.login.aberto = false; desenharConta(); return; }
      if (acao === "sair") {
        iniciarConta().then(function (sb) { return sb.auth.signOut({ scope: "local" }); }).then(function () {
          conta.usuario = null; conta.recuperando = false; ui.msg = { texto: L("Você saiu da conta.", "You signed out."), tipo: "ok" }; esquecer(); render(app);
        }, function (e) { mostrarMsg(mensagemErro(e), "erro"); });
        return;
      }
      if (acao === "migrar") {
        var locais = local.ler();
        estado.api.criar(locais).then(function () {
          local.apagarTudo();
          ui.msg = { texto: L(locais.length + " lançamento(s) levado(s) para a sua conta.", locais.length + " entr" + (locais.length === 1 ? "y" : "ies") + " moved to your account."), tipo: "ok" };
          esquecer(); render(app);
        }, function (e) { mostrarMsg(mensagemErro(e), "erro"); });
        return;
      }
      if (acao === "apagar-conta") { ui.confirmar = "conta"; desenharConta(); return; }
      if (acao === "apagar-conta-sim") {
        ui.confirmar = "";
        iniciarConta().then(function (sb) {
          return sb.rpc("apagar_minha_conta").then(function (r) { if (r.error) throw r.error; return sb.auth.signOut({ scope: "local" }); });
        }).then(function () {
          conta.usuario = null; ui.msg = { texto: L("Sua conta e os lançamentos dela foram apagados.", "Your account and its entries were deleted."), tipo: "ok" }; esquecer(); render(app);
        }, function (e) { mostrarMsg(mensagemErro(e), "erro"); });
        return;
      }
      if (acao === "descartar") { ui.confirmar = "descartar"; desenharConta(); return; }
      if (acao === "descartar-sim") { ui.confirmar = ""; local.apagarTudo().then(function () { estado.locais = 0; desenharConta(); }); return; }
      if (acao === "google") {
        iniciarConta().then(function (sb) {
          return sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname + "#/carteira" } });
        }).then(function (r) { if (r && r.error) throw r.error; }).catch(function (e) { erroLogin(mensagemErro(e)); });
        return;
      }
      if (acao === "esqueci") {
        var email = (el("cart-email") || {}).value;
        if (!email) { erroLogin(L("Escreva o e-mail da conta e clique de novo.", "Type your account email and click again.")); return; }
        iniciarConta().then(function (sb) { return sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: location.origin + location.pathname + "#/carteira" }); })
          .then(function (r) { if (r && r.error) throw r.error; mostrarMsg(L("Se houver uma conta com esse e-mail, chega um link para criar a senha nova.", "If there is an account with this email, a link to set a new password is on its way."), "ok"); })
          .catch(function (e) { erroLogin(mensagemErro(e)); });
      }
    });
    raiz.addEventListener("keydown", function (ev) {
      var tr = ev.target.closest && ev.target.closest("tr[data-sel]");
      if (tr && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); ui.sel = tr.getAttribute("data-sel"); desenharAcao(); }
    });

    function erroLogin(t) { var e = el("cart-login-erro"); if (e) e.textContent = t; else mostrarMsg(t, "erro"); }
    function ligarLogin() {
      var f = el("cart-login");
      if (f) f.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var email = el("cart-email").value.trim(), senha = el("cart-senha").value, criar = ui.login.modo === "criar";
        erroLogin("");
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { erroLogin(L("E-mail inválido.", "Invalid email.")); return; }
        if (!senha || (criar && senha.length < SENHA_MIN)) { erroLogin(criar ? L("A senha precisa de ao menos " + SENHA_MIN + " caracteres.", "The password needs at least " + SENHA_MIN + " characters.") : L("Escreva a senha.", "Type your password.")); return; }
        var botao = f.querySelector('button[type="submit"]');
        botao.disabled = true;
        iniciarConta().then(function (sb) {
          return criar ? sb.auth.signUp({ email: email, password: senha, options: { emailRedirectTo: location.origin + location.pathname + "#/carteira" } }) :
            sb.auth.signInWithPassword({ email: email, password: senha });
        }).then(function (r) {
          if (r.error) throw r.error;
          if (criar && !r.data.session) {
            botao.disabled = false;
            ui.login.modo = "entrar";
            ui.msg = { texto: L("Conta criada. Abra o link que enviamos para " + email + " e depois entre aqui.", "Account created. Open the link we sent to " + email + ", then sign in here."), tipo: "ok" };
            render(app);
            return;
          }
          conta.usuario = r.data.user || (r.data.session && r.data.session.user);
          ui.login.aberto = false; ui.login.modo = "entrar";
          ui.msg = { texto: criar ? L("Conta criada. Bem-vindo!", "Account created. Welcome!") : L("Você entrou.", "You're signed in."), tipo: "ok" };
          esquecer(); render(app);
        }).catch(function (e) { botao.disabled = false; erroLogin(mensagemErro(e)); });
      });
      var ns = el("cart-nova-senha");
      if (ns) ns.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var senha = el("cart-senha-nova").value;
        if (!senha || senha.length < SENHA_MIN) { erroLogin(L("A senha precisa de ao menos " + SENHA_MIN + " caracteres.", "The password needs at least " + SENHA_MIN + " characters.")); return; }
        conta.sb.auth.updateUser({ password: senha }).then(function (r) {
          if (r.error) throw r.error;
          conta.recuperando = false;
          ui.msg = { texto: L("Senha nova salva.", "New password saved."), tipo: "ok" }; render(app);
        }).catch(function (e) { erroLogin(mensagemErro(e)); });
      });
    }

    // ------------------------------------------------------------ carga
    desenharForm();
    armazem().then(function (a) {
      if (minha !== rodada) return null;
      estado.api = a.api; estado.origem = a.tipo;
      conta.desenhada = a.tipo === "conta" ? conta.usuario.id : null;
      if (a.tipo === "conta") estado.locais = local.ler().length;
      if (a.erroConta) mostrarMsg(L("Não deu para falar com o servidor da conta; mostrando os lançamentos deste navegador.", "Couldn't reach the account server; showing the entries in this browser."), "erro");
      desenharConta(); ligarLogin();
      return transacoes();
    }).then(function (lista) {
      if (lista == null || minha !== rodada) return null;
      estado.lista = lista;
      var tks = {};
      lista.forEach(function (x) { tks[x.ticker] = 1; });
      var nomes = Object.keys(tks).filter(function (t) { return CONHECIDOS[t]; });
      return Promise.all([carregarHist("_indices").catch(function () { return null; })].concat(nomes.map(function (n) { return carregarHist(n).catch(function () { return null; }); })));
    }).then(function (r) {
      if (r == null || minha !== rodada) return;
      estado.I = window.INDICES || null;
      estado.fx = usd ? (cambio(estado.I) || UM) : UM;
      estado.lista.forEach(function (x) { if (window.HIST && window.HIST[x.ticker]) estado.series[x.ticker] = decodificar(window.HIST[x.ticker]); });
      var op = { fx: estado.fx };
      estado.carteira = calcular(estado.lista, estado.series, op);
      var por = {};
      estado.lista.forEach(function (x) { (por[x.ticker] = por[x.ticker] || []).push(x); });
      estado.diaria = diaria(Object.keys(por).map(function (tk) { return { s: estado.series[tk] || null, lancs: por[tk] }; }), op);
      var ult = "";
      Object.keys(estado.series).forEach(function (tk) { var ds = estado.series[tk].datas; if (ds[ds.length - 1] > ult) ult = ds[ds.length - 1]; });
      estado.ultimoPregao = ult || (window.DADOS && window.DADOS.cotacoes_em);
      desenharResumo();
      desenharLista();
    }).catch(function (e) {
      if (minha !== rodada) return;
      el("cart-resumo").innerHTML = '<section class="cartao"><p class="cart-erro">' + esc(mensagemErro(e)) + "</p></section>";
      desenharConta(); ligarLogin();
    });
  }

  // o tema troca só o atributo: os gráficos (canvas) são redesenhados com as cores novas; saindo da aba, são soltos
  if (typeof document !== "undefined" && typeof MutationObserver !== "undefined") {
    new MutationObserver(function () {
      if (vivos.length && document.body.getAttribute("data-pagina") === "carteira") render(document.getElementById("app"));
    }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    window.addEventListener("hashchange", function () { if (document.body.getAttribute("data-pagina") !== "carteira") { limparGraficos(); rodada++; } });
    // volta do login com Google ou do link de senha nova (?code=…): o supabase-js troca o código pela sessão
    if (configurada() && /[?&]code=/.test(location.search)) iniciarConta().catch(function () {});
  }

  window.RealTermsCarteira = {
    render: render, transacoes: transacoes, marcadores: marcadores, ordenar: ordenar,
    // para os testes (tests/carteira_contas.js)
    decodificar: decodificar, posicao: posicao, quantidadeEm: quantidadeEm, calcular: calcular, diaria: diaria, anual: anual,
    problema: problema, csv: csv, lerCsv: lerCsv, lerNumero: lerNumero, dataValida: dataValida, cambio: cambio, cdiEm: cdiEm,
    local: local, remoto: remoto, conta: CONTA, supabaseJs: SUPABASE_JS, chaveSessao: CHAVE_SESSAO,
  };
  // app.js roteia antes deste arquivo carregar: se a página aberta já é a carteira, desenha agora
  if (typeof document !== "undefined" && document.body && document.body.getAttribute("data-pagina") === "carteira") render(document.getElementById("app"));
})();
