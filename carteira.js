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
 * Títulos do Tesouro Direto (código de scripts/tesouro.py, como TB350515; posicaoTitulo()): lotes, preço de venda do
 * Tesouro como valor do dia, juros e parcelas para quem tinha o título liquidado antes do pagamento, custódia da B3,
 * IR regressivo e IOF retidos como o Tesouro faz. Dados: data/historico/tesouro/<código>.js e _tesouro_titulos.js.
 *
 * Onde ficam os lançamentos: sem login, só neste navegador (localStorage); com login, na conta da pessoa no
 * Supabase (tabela transacao, db/carteira.sql), que só o dono lê e altera (regras de acesso por linha). O login usa o
 * supabase-js (vendor/supabase/, MIT), carregado só quando a conta está configurada e alguém abre o login.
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
    google: false,          // liberar só após revisar os cadastros antigos e configurar o provedor (README)
    recuperarSenha: false,  // "Esqueci a senha": o e-mail sai pelo SMTP próprio configurado no Supabase
  };
  var SUPABASE_JS = "vendor/supabase/supabase.js?v=2.120.0";
  var LWC = "vendor/lightweight-charts/lightweight-charts.standalone.production.js?v=5.4.0";
  var CHAVE_SESSAO = "realterms-conta";     // chave antiga, usada apenas para retirar a sessão persistente
  var CHAVE_LOCAL = "realterms-carteira";   // lançamentos sem login (localStorage)
  var TABELA = "transacao";
  var CAMPOS = "id,ticker,tipo,data,quantidade,preco,custos,criado_em";
  var MAX_LANCAMENTOS = 5000;  // o mesmo limite do banco (db/carteira.sql)
  var SENHA_MIN = 12;
  var EPS = 1e-9;
  const mundo=window.RealTermsMundo;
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
  // A carteira e o simulador usam a mesma fonte e exigem taxa válida na data.
  function cambio(I) { return window.RealTermsReferencias.cambio(I); }
  function cdiEm(I, d) { return window.RealTermsReferencias.cdiEm(I, d); }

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

  function vender(r, x, fx, recusarExcesso) {
    var q = x.quantidade;
    if (q > r.qtd + EPS) { r.avisos.push({ tipo: "venda_maior", data: x.data, quantidade: q, posicao: r.qtd, id: x.id }); if (recusarExcesso) return; q = r.qtd; }
    if (q <= EPS) return;
    var receita = (q * x.preco - (x.custos || 0) * q / x.quantidade) / fx(x.data);
    var custo = r.custo * q / r.qtd;
    r.vendas.push({ data: x.data, quantidade: q, receita: receita, custo: custo, resultado: receita - custo, id: x.id });
    r.realizado += receita - custo; r.vendido += receita;
    r.custo -= custo; r.qtd -= q;
    if (r.qtd < EPS) { r.qtd = 0; r.custo = 0; }
  }

  function provento(r, p, fx, ir, fim) {
    var tipo = p[2] === "dividendo" || p[2] === "jcp" ? p[2] : "outros";
    var bruto = r.qtd * p[1], imposto = p[2] === "jcp" ? bruto * ir(p[0]) : 0;
    var pago = !!(p[3] && p[3] <= fim), taxa = fx(pago ? p[3] : fim);
    // Um pagamento estimado pode cair no fim de semana. Não estimar a
    // taxa nem invalidar a cota, que reconhece o direito em outro pregão.
    if (!(taxa > 0)) {
      r.avisos.push({tipo:"pagamento_sem_ptax", data:pago ? p[3] : fim});
      r.proventos.push({com:p[0], pag:p[3] || null, tipo:tipo, quantidade:r.qtd,
        porAcao:p[1], bruto:null, ir:null, liquido:null, pago:pago});
      r.semCambioProvento = true;
      return;
    }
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
        vender(r, a.x, fx, op.recusarExcesso);
      } else if (r.qtd > EPS) {
        provento(r, a.p, op.fxPagamento || fx, ir, fim);
      }
    });
    if (op.ate) return r;
    var i = s ? s.datas.length - 1 : -1;
    r.preco = i >= 0 ? s.precos[i] / fx(op.dataConversao || s.datas[i]) : null;
    if(i>=0&&s.externo&&op.moeda&&op.dataConversao) r.preco=s.dolares[i]*op.moeda(op.dataConversao)/fx(op.dataConversao);
    r.dataPreco = i >= 0 ? s.datas[i] : null;
    r.aberta = r.qtd > EPS;
    r.pm = r.aberta ? r.custo / r.qtd : null;
    r.valor = r.preco == null ? r.custo : r.qtd * r.preco;   // sem cotação no site: fica pelo custo
    r.valorizacao = r.valor - r.custo;
    r.valorizacaoPct = r.custo > EPS ? r.valorizacao / r.custo : null;
    r.proventosRecebidos = r.recebido.dividendo + r.recebido.jcp + r.recebido.outros;
    r.resultado = r.valorizacao + r.realizado + r.proventosRecebidos + r.aReceber;
    if (r.semCambioProvento) r.resultado = r.proventosRecebidos = null;
    if (s?.catalogo) r.avisos.push({tipo:"soPreco"});
    if (!s) r.avisos.push({ tipo: "sem_historico" });
    else if (r.inicio < s.datas[0]) r.avisos.push({ tipo: "antes_do_historico", data: s.datas[0] });
    return r;
  }

  /** quantas ações (ou títulos) a pessoa tinha no fim do dia `data` (confere a venda antes de gravar) */
  function quantidadeEm(s, lancs, data) {
    var antes = lancs.filter(function (x) { return x.data <= data; });
    if (!antes.length) return 0;
    return s && s.titulo ? posicaoTitulo(s, antes, { ate: data, semCustodia: true }).qtd : posicao(s, antes, { ate: data }).qtd;
  }

  /** op com op.selic (o valor dos títulos Tesouro Selic da carteira em cada dia, para a isenção de custódia), sem mudar
   *  o de quem chamou; se op já traz selic (mesmo null), fica como está */
  function comSelic(op, series, por) {
    op = op || {};
    if ("selic" in op) return op;
    return Object.assign({}, op, { selic: totalSelic(series, por) });
  }
  function posicaoDe(s, lancs, op) { return s && s.titulo ? posicaoTitulo(s, lancs, op) : posicao(s, lancs, op); }

  /** a carteira inteira: uma posição por ação ou título, abertas (da maior para a menor) e encerradas, e os totais.
   *  series: { TICKER ou código: histórico decodificado (decodificar ou decodificarTitulo) } */
  function calcular(lancs, series, op) {
    var por = {};
    lancs.forEach(function (x) { (por[x.ticker] = por[x.ticker] || []).push(x); });
    var opT = comSelic(op, series, por);
    var todas = Object.keys(por).sort().map(function (tk) { return posicaoDe(series[tk] || null, por[tk], opT); });
    var abertas = todas.filter(function (p) { return p.aberta; }), encerradas = todas.filter(function (p) { return !p.aberta; });
    // A curva diária só inclui séries carregadas. O mesmo conjunto define
    // o saldo, os pesos e o resultado. O custo sem preço fica separado.
    var soma = function (lista, f) { return lista.reduce(function (a, p) { return p.semHistorico ? a : a + f(p); }, 0); };
    var titulos = todas.filter(function (p) { return ehTitulo(p.t); });
    var t = {
      valor: soma(abertas, function (p) { return p.valor; }),
      custo: soma(abertas, function (p) { return p.custo; }),
      realizado: soma(todas, function (p) { return p.realizado; }),
      proventos: soma(todas, function (p) { return p.proventosRecebidos; }),
      aReceber: soma(todas, function (p) { return p.aReceber; }),
      ir: soma(todas, function (p) { return p.recebido.ir; }),   // retido na fonte: JCP e juros dos títulos
      comprado: soma(todas, function (p) { return p.comprado; }),
      vendido: soma(todas, function (p) { return p.vendido; }),
      resultado: soma(todas, function (p) { return p.resultado; }),
      // Tesouro: IR e IOF (juros, vendas, parcelas e vencimentos) e custódia da B3, já descontados do que voltou
      irTitulos: soma(titulos, function (p) { return p.recebido.ir + (p.irVendas || 0); }),
      custodia: soma(titulos, function (p) { return p.custodia || 0; }),
      titulos: titulos.length > 0,
      acoes: titulos.length < todas.length,
    };
    t.semPreco = abertas.reduce(function (v, p) { return v + (p.semHistorico ? p.custo : 0); }, 0);
    t.parcial = todas.some(function (p) { return p.semHistorico || p.avisos.length > 0; });
    t.valorizacao = t.valor - t.custo;
    t.valorizacaoPct = t.custo > EPS ? t.valorizacao / t.custo : null;
    t.semCambioProvento = todas.some(function(p) { return p.semCambioProvento; });
    if (t.semCambioProvento) t.resultado = t.proventos = t.ir = null;
    t.resultadoPct = t.resultado != null && t.comprado > EPS ? t.resultado / t.comprado : null;
    abertas.forEach(function (p) { p.peso = !p.semHistorico && t.valor > EPS ? p.valor / t.valor : null; });
    abertas.sort(function (a, b) { return Number(!!a.semHistorico) - Number(!!b.semHistorico) || b.valor - a.valor; });
    encerradas.sort(function (a, b) { return b.resultado - a.resultado; });
    var avisos = [];
    todas.forEach(function (p) { p.avisos.forEach(function (a) { avisos.push(Object.assign({ t: p.t }, a)); }); });
    return { posicoes: abertas, encerradas: encerradas, total: t, avisos: avisos };
  }

  // Mesmo conjunto de posições e mesmo dia de conversão nas duas visões.
  // O que foi lançado depois do último preço continua editável, aguardando o pregão.
  function consolidar(lista, series, indices, usd, fxEscolhido, registrar) {
    var avisos = [], por = {}, semTaxa = null;
    const exterior=Object.values(series).some(s=>s?.externo);
    const moeda=d=>mundo?.taxa(indices,d)?.valor;
    var cotacao = usd ? (fxEscolhido||(exterior?moeda:cambio(indices))) : UM;
    function fx(d) {
      var taxa = cotacao && cotacao(d);
      if (!(taxa > 0)) { semTaxa = semTaxa || d; return NaN; }
      return taxa;
    }
    var efetivos = lista.filter(function(x) {
      var s = series[x.ticker];
      if (s && x.data > s.datas.at(-1)) {
        avisos.push({t:x.ticker, tipo:"pendente", data:x.data, id:x.id});
        return false;
      }
      (por[x.ticker] = por[x.ticker] || []).push(x);
      return true;
    });
    var op = { registrar, fx:fx, fxPagamento:cotacao, moeda:exterior?moeda:null, selic:totalSelic(series,por) };
    var itens = Object.keys(por).map(function(t) { return {s:series[t] || null, lancs:por[t]}; });
    var d = diaria(itens,op);
    op.dataConversao = d.datas.at(-1);
    var cart = calcular(efetivos,series,op);
    cart.posicoes.forEach(function(p) {
      const extra=series[p.t]?.extra||series[p.t]?.catalogo;
      if(extra&&series[p.t].encerrado) avisos.push({t:p.t,tipo:"historicoEncerrado",data:p.dataPreco});
      else if (p.dataPreco && (p.dataPreco < op.dataConversao || (extra&&p.dataPreco<window.DADOS?.cotacoes_em))) avisos.push({t:p.t,tipo:"defasado",data:p.dataPreco});
    });
    if (avisos.length) {
      cart.avisos.push.apply(cart.avisos,avisos);
      cart.total.parcial = true;
    }
    return {carteira:cart, diaria:d, semTaxa:semTaxa, fx:cotacao};
  }

  /** Série diária da carteira: valor das ações no fechamento, custo das posições e a cota. A cota anda com o retorno
   *  do dia, (valor de hoje − valor de ontem − compras + vendas + proventos) ÷ (valor de ontem + compras): a compra
   *  entra no começo do dia pelo preço pago, a venda sai no fim pelo preço recebido, e o provento entra no pregão
   *  seguinte à data-com, quando o preço cai. Título do Tesouro: o valor é o preço de venda do dia, e os juros líquidos
   *  entram no dia do pagamento, quando o preço cai (posicaoTitulo, op.dias). itens: [{ s, lancs }]; op como em
   *  posicao() e posicaoTitulo(). */
  function diaria(itens, op) {
    op = op || {};
    var fx = op.fx || UM, ir = op.irJcp === false ? SEM_IR : irJcp;
    var validos = itens.filter(function (it) { return it.s && it.lancs.length; }), series = {}, por = {};
    validos.forEach(function (it) { series[it.s.t] = it.s; por[it.s.t] = it.lancs; });
    var opT = comSelic(op, series, por);
    var porAcao = validos.map(function (it) {
      if (it.s.titulo) return posicaoTitulo(it.s, it.lancs, Object.assign({}, opT, { dias: true })).dias;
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
              if (qtd < EPS) { qtd = 0; custo = 0; }
            }
          } else if (qtd > EPS) {
            var b = qtd * a.p[1];
            pend.push({ com: a.d, v: b - (a.p[2] === "jcp" ? b * ir(a.p[0]) : 0) });
          }
        }
        // provento cuja data-com já passou: o preço caiu hoje, o dinheiro conta como retorno
        pend = pend.filter(function (p) { if (p.com < d) { dist += p.v / fx(d); return false; } return true; });
        dias.push({ d: d, qtd: qtd, preco: s.precos[i], dolar:s.dolares?.[i], custo: custo, entra: entra, sai: sai, dist: dist });
      }
      return dias;
    });
    var marca = {};
    porAcao.forEach(function (dias) { dias.forEach(function (x) { marca[x.d] = 1; }); });
    var datas = Object.keys(marca).sort(), ptr = porAcao.map(function () { return -1; });
    var out = { datas: datas, valor: [], custo: [], cota: [], entradas: [], saidas: [], distribuicoes: [] }, cota = 1, vAnt = 0;
    // Guarda apenas as duas últimas marcações para explicar o resultado do pregão.
    var anteriores = [];
    out.ultimo = [];
    datas.forEach(function (d, indice) {
      var V = 0, C = 0, E = 0, S = 0, P = 0, taxa = fx(d);
      porAcao.forEach(function (dias, j) {
        var p = ptr[j], entrada = 0, saida = 0, renda = 0;
        while (p + 1 < dias.length && dias[p + 1].d <= d) {
          p++; entrada += dias[p].entra; saida += dias[p].sai; renda += dias[p].dist;
        }
        ptr[j] = p;
        if (p < 0) return;
        E += entrada; S += saida; P += renda;
        const preco=dias[p].dolar!=null&&op.moeda ? dias[p].dolar*op.moeda(d) : dias[p].preco;
        var valor = dias[p].qtd * preco / taxa;
        if(op.registrar)op.registrar(validos[j].s.t,d,valor,entrada,saida,renda);
        V += valor; C += dias[p].custo;
        if (indice === datas.length - 2) anteriores[j] = valor;
        if (indice === datas.length - 1) {
          var antes = anteriores[j] ?? 0;
          if (antes || valor || entrada || saida || renda) {
            out.ultimo.push({t:validos[j].s.t, valor:valor, ganho:valor-antes-entrada+saida+renda});
          }
        }
      });
      var base = vAnt + E;
      if (base > EPS) cota = Math.max(0, cota * (1 + (V - vAnt - E + S + P) / base));
      out.valor.push(V); out.custo.push(C); out.cota.push(cota);
      out.entradas.push(E); out.saidas.push(S); out.distribuicoes.push(P);
      vAnt = V;
    });
    return out;
  }

  function impactos(d, grupo) {
    if (!d?.ultimo?.length) return null;
    const saldo = d.valor.at(-1), anterior = d.valor.at(-2) ?? 0;
    const base = anterior + d.entradas.at(-1);
    const resultado = saldo - base + d.saidas.at(-1) + d.distribuicoes.at(-1);
    const setores = new Map();
    for (const x of d.ultimo) {
      const t = grupo(x.t);
      if (!setores.has(t)) setores.set(t,{t,valor:0,ganho:0});
      const setor = setores.get(t);
      setor.valor += x.valor;
      setor.ganho += x.ganho;
    }
    const ordenarLinhas = lista => lista.map(x=>({...x,peso:saldo>EPS ? x.valor/saldo : null}))
      .sort((a,b)=>b.ganho-a.ganho || b.valor-a.valor || a.t.localeCompare(b.t));
    const ativos = ordenarLinhas(d.ultimo);
    if (!Number.isFinite(resultado) || ativos.some(x=>!Number.isFinite(x.ganho)) ||
        Math.abs(ativos.reduce((v,x)=>v+x.ganho,0)-resultado)>0.005) return null;
    return {data:d.datas.at(-1), resultado, retorno:base>EPS ? resultado/base : null,
      ativos, setores:ordenarLinhas([...setores.values()])};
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

  // ---------------------------------------------------------------- Tesouro Direto

  /** código de título do Tesouro na carteira (scripts/tesouro.py): T, a letra do tipo e o vencimento em aammdd */
  var RE_TITULO = /^T[SPFIBRE]\d{6}$/;
  function ehTitulo(t) { return RE_TITULO.test(String(t || "")); }
  function diasEntre(d0, d1) { return Math.round((Date.parse(d1) - Date.parse(d0)) / 864e5); }

  /** números em diferenças (scripts/tesouro.py, diferencas): o primeiro inteiro, depois a diferença para o último
   *  número; null fica null. Divididos por `esc`. */
  function acumular(lista, esc) {
    var out = new Array(lista.length), ult = 0;
    for (var i = 0; i < lista.length; i++) {
      if (lista[i] == null) out[i] = null;
      else { ult += lista[i]; out[i] = ult / esc; }
    }
    return out;
  }
  var titulosDecodificados = {};
  /** arquivo de um título (window.TITULOS[código]) → { titulo: true, t, tipo, nome, curto, venc, datas, precos (o preço
   *  de venda: o que o Tesouro paga para recomprar), compra (preço de compra; null fora de venda), taxa (de compra, em
   *  fração ao ano), fl: [{ data (pagamento), valor (por título), tipo (juros, amortizacao, vencimento), fracao (do
   *  principal que restava), marcada, anterior (a data marcada do cupom anterior) }] } */
  function decodificarTitulo(h) {
    if (!h) return null;
    var c = titulosDecodificados[h.t];
    if (c && c.h === h) return c;
    var datas = datasDe(h.d0, h.dd), precos = new Array(datas.length), p = h.p0;
    precos[0] = p / h.esc;
    for (var i = 0; i < h.dp.length; i++) { p += h.dp[i]; precos[i + 1] = p / h.esc; }
    c = { h: h, titulo: true, t: h.t, tipo: h.tipo, nome: h.nome, curto: h.curto, venc: h.venc, datas: datas, precos: precos,
      compra: acumular(h.pc || [], h.esc), taxa: acumular(h.tc || [], 10000),
      fl: (h.fl || []).map(function (f) { return { data: f[0], valor: f[1], tipo: f[2], fracao: f[3], marcada: f[4], anterior: f[5] || null }; }) };
    titulosDecodificados[h.t] = c;
    return c;
  }

  /** Posição num título do Tesouro Direto, pelas regras do Tesouro e da B3 (impostos.js):
   *  - cada compra é um lote, e a venda tira dos lotes mais antigos primeiro;
   *  - o valor de cada dia é o preço de venda da manhã (o que o Tesouro paga para recomprar o título);
   *  - custódia da B3 provisionada todo dia sobre o valor de cada lote, desde a liquidação da compra (o dia útil
   *    seguinte), e cobrada nos juros, na venda e no vencimento; no Tesouro Selic, só sobre o que passa de R$ 10 mil,
   *    somados os títulos Selic da carteira (op.selic: valor deles em cada dia);
   *  - juros semestrais para quem tinha o título liquidado antes do pagamento: a compra liquida no dia útil seguinte (a
   *    da véspera já sai sem os juros) e a venda no mesmo dia (a da véspera, com os juros no preço, também). IR pela
   *    tabela regressiva, contada da compra de cada lote; no primeiro cupom de um lote comprado no meio do semestre, o
   *    IR vai só sobre a parte proporcional aos dias desde a liquidação, e o resto entra no ganho da venda ou do resgate;
   *  - parcelas do Renda+ e do Educa+: devolvem uma parte do principal, com IR sobre o ganho dessa parte;
   *  - venda e vencimento: IOF antes de 30 dias e IR sobre o ganho depois da custódia, como nas abas Tesouro e Simular.
   *  Valores na moeda da tela (op.fx, como em posicao()); o imposto, em reais. op.ate: só até essa data (a quantidade
   *  para conferir uma venda); op.dias: também os dias para diaria(); op.semCustodia: sem custódia. */
  function posicaoTitulo(s, lancs, op) {
    op = op || {};
    var I = window.RealTermsImpostos, fx = op.fx || UM, lista = ordenar(lancs);
    var datas = s.datas, precos = s.precos, n = datas.length, fim = datas[n - 1];
    var r = { t: s.t, titulo: true, tipo: s.tipo, qtd: 0, custo: 0, realizado: 0, comprado: 0, vendido: 0, aReceber: 0,
      recebido: { dividendo: 0, jcp: 0, outros: 0, juros: 0, ir: 0 }, irVendas: 0, custodia: 0,
      proventos: [], eventos: [], vendas: [], avisos: [], lancamentos: lista, inicio: lista[0].data, semHistorico: false, venceu: null };
    var lotes = [], vencimento = null, dias = [], serie = [];
    s.fl.forEach(function (f) { if (f.tipo === "vencimento") vencimento = f; });
    var atos = lista.map(function (x, k) { return { d: x.data, o: x.tipo === "venda" ? 2 : 1, k: k, x: x }; });
    s.fl.forEach(function (f) { if (f.data > lista[0].data) atos.push({ d: f.data, o: 0, k: 0, f: f }); });
    atos.sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : a.o - b.o || a.k - b.k; });

    function precoEm(d) { var i = ate(datas, d); return precos[i < 0 ? 0 : i]; }
    function qtdTotal() { return lotes.reduce(function (a, l) { return a + l.qtd; }, 0); }
    function custoTotal() { return lotes.reduce(function (a, l) { return a + l.custoFx; }, 0); }
    function aliquotaCustodia(d) {
      if (s.tipo !== "selic") return I.custodia(s.tipo, 1, d);
      return I.custodia("selic", op.selic ? op.selic(d) : qtdTotal() * precoEm(d), d);
    }
    // custódia provisionada de `de` a `ate_` (dias corridos) sobre o valor em `de`, para cada lote já liquidado
    function provisionar(de, ate_) {
      if (op.semCustodia || !lotes.length || ate_ <= de) return;
      var pu = precoEm(de), a = aliquotaCustodia(de) * diasEntre(de, ate_) / 365.25;
      lotes.forEach(function (l) { if (l.liq <= de) l.custodia += l.qtd * pu * a; });
    }
    // conta de resgate de uma fração do lote (venda, parcela ou vencimento) por `bruto` reais, sem mexer nele
    function conta(l, frac, bruto, data) {
      var custo = l.custo * frac, cust = l.custodia * frac, d = diasEntre(l.data, data);
      var ganho = bruto - cust - custo, base = ganho + l.naoTributado * frac;
      var iof = base > 0 ? I.iof(d) * base : 0, ir = base - iof > 0 ? I.irRendaFixa(d) * (base - iof) : 0;
      return { bruto: bruto, custo: custo, custoFx: l.custoFx * frac, custodia: cust, iof: iof, ir: ir, liquido: bruto - cust - iof - ir };
    }
    function baixar(l, frac, bruto, data, tiraQtd) {
      var c = conta(l, frac, bruto, data);
      l.custo -= c.custo; l.custoFx -= c.custoFx; l.custodia -= c.custodia; l.naoTributado -= l.naoTributado * frac;
      if (tiraQtd) l.qtd -= l.qtd * frac;
      return c;
    }
    function somar(acc, c) { Object.keys(c).forEach(function (k) { acc[k] = (acc[k] || 0) + c[k]; }); return acc; }
    function realizar(tipo, data, quantidade, acc, extra) {
      var taxa = fx(data), receita = acc.liquido / taxa;
      var v = Object.assign({ tipo: tipo, data: data, quantidade: quantidade, bruto: acc.bruto / taxa, ir: (acc.ir + acc.iof) / taxa,
        custodia: acc.custodia / taxa, receita: receita, custo: acc.custoFx, resultado: receita - acc.custoFx }, extra || {});
      r.vendas.push(v);
      r.realizado += v.resultado; r.vendido += receita; r.irVendas += v.ir; r.custodia += v.custodia;
      return receita;
    }

    function comprar(x) {
      if (vencimento && x.data >= vencimento.marcada) { r.avisos.push({ tipo: "depois_do_vencimento", data: x.data, id: x.id }); return 0; }
      var i = desde(datas, x.data);
      if (i < n && datas[i] === x.data) i++;
      var brl = x.quantidade * x.preco + (x.custos || 0), v = brl / fx(x.data);
      lotes.push({ data: x.data, liq: i < n ? datas[i] : (vencimento ? vencimento.data : x.data), qtd: x.quantidade, custo: brl, custoFx: v,
        custodia: 0, naoTributado: 0, cupons: 0 });
      r.comprado += v;
      return v;
    }
    function vender(x) {
      if (vencimento && x.data >= vencimento.marcada) { r.avisos.push({ tipo: "depois_do_vencimento", data: x.data, id: x.id }); return 0; }
      var q = x.quantidade, tem = qtdTotal();
      if (q > tem + 1e-6) { r.avisos.push({ tipo: "venda_maior", data: x.data, quantidade: q, posicao: tem, id: x.id }); if (op.recusarExcesso) return 0; q = tem; }
      if (q <= EPS) return 0;
      var unit = x.preco - (x.custos || 0) / x.quantidade, resta = q, acc = {};
      while (resta > 1e-9 && lotes.length) {
        var l = lotes[0], tira = Math.min(resta, l.qtd);
        somar(acc, baixar(l, tira / l.qtd, tira * unit, x.data, true));
        resta -= tira;
        if (l.qtd < 1e-9) lotes.shift();
      }
      return realizar("venda", x.data, q, acc, { id: x.id });
    }
    function juros(f) {
      var bruto = 0, ir = 0, cust = 0, q = 0;
      lotes.forEach(function (l) { cust += l.custodia; l.custodia = 0; });   // a custódia provisionada sai dos juros
      lotes.forEach(function (l) {
        if (!(l.liq < f.data)) return;
        var b = l.qtd * f.valor, base = b;
        if (!l.cupons && f.anterior && l.liq > f.anterior) {   // primeiro cupom de um lote comprado no meio do semestre
          base = b * Math.min(1, diasEntre(l.liq, f.marcada) / diasEntre(f.anterior, f.marcada));
          l.naoTributado += b - base;
        }
        l.cupons++;
        ir += I.irRendaFixa(diasEntre(l.data, f.data)) * base;
        bruto += b; q += l.qtd;
      });
      if (q <= EPS && cust <= 0) return 0;
      var taxa = fx(f.data), liquido = (bruto - ir - cust) / taxa;
      r.proventos.push({ com: f.data, pag: f.data, tipo: "juros", quantidade: q, porAcao: f.valor, bruto: bruto / taxa, ir: ir / taxa,
        custodia: cust / taxa, liquido: liquido, pago: true });
      r.recebido.juros += liquido; r.recebido.ir += ir / taxa; r.custodia += cust / taxa;
      return liquido;
    }
    function resgatar(f) {   // parcela do Renda+ e do Educa+, ou o vencimento
      var venc = f.tipo === "vencimento", acc = {}, q = 0;
      lotes.forEach(function (l) {
        if (!venc && !(l.liq < f.data)) return;
        q += l.qtd;
        somar(acc, baixar(l, venc ? 1 : f.fracao, l.qtd * f.valor, f.data, venc));
      });
      if (venc) lotes = [];
      if (q <= EPS) return 0;
      var receita = realizar(f.tipo, f.data, q, acc, { porTitulo: f.valor, marcada: f.marcada });
      if (venc) r.venceu = { data: f.data, marcada: f.marcada, porTitulo: f.valor, quantidade: q, receita: receita };
      return receita;
    }
    function fazer(a) {
      if (a.o === 1) return { entra: comprar(a.x), sai: 0, dist: 0 };
      if (a.o === 2) return { entra: 0, sai: vender(a.x), dist: 0 };
      if (a.f.tipo === "juros") return { entra: 0, sai: 0, dist: juros(a.f) };
      return { entra: 0, sai: resgatar(a.f), dist: 0 };
    }

    // os dias com preço desde a primeira compra e, se venceu, o do pagamento do resgate (depois do último preço)
    for (var j = desde(datas, lista[0].data); j < n; j++) dias.push(datas[j]);
    if (vencimento && vencimento.data > fim) dias.push(vencimento.data);
    var k = 0, antes = null;
    for (var q = 0; q < dias.length; q++) {
      var d = dias[q];
      if (op.ate && d > op.ate) break;
      if (antes) provisionar(antes, d);
      var dia = { entra: 0, sai: 0, dist: 0 };
      while (k < atos.length && atos[k].d <= d) somar(dia, fazer(atos[k++]));
      antes = d;
      if (op.dias) serie.push({ d: d, qtd: qtdTotal(), preco: precoEm(d), custo: custoTotal(), entra: dia.entra, sai: dia.sai, dist: dia.dist });
    }
    // negócios depois do último preço (o arquivo é do dia útil anterior): entram na posição, sem custódia nova
    while (k < atos.length && (!op.ate || atos[k].d <= op.ate)) fazer(atos[k++]);
    r.qtd = qtdTotal();
    if (op.dias) r.dias = serie;
    if (op.ate) return r;
    var pu = precos[n - 1], taxaHoje = fx(op.dataConversao || fim);
    r.custo = custoTotal();
    r.preco = pu / taxaHoje;
    r.dataPreco = fim;
    r.aberta = r.qtd > EPS;
    r.pm = r.aberta ? r.custo / r.qtd : null;
    r.valor = r.qtd * r.preco;
    r.valorizacao = r.valor - r.custo;
    r.valorizacaoPct = r.custo > EPS ? r.valorizacao / r.custo : null;
    r.proventosRecebidos = r.recebido.juros;
    r.resultado = r.valorizacao + r.realizado + r.proventosRecebidos;
    if (r.aberta) {   // se vendesse no último preço: custódia provisionada, IOF e IR
      var h = {};
      lotes.forEach(function (l) { somar(h, conta(l, 1, l.qtd * pu, fim)); });
      r.hoje = { bruto: h.bruto / taxaHoje, custodia: h.custodia / taxaHoje, ir: (h.ir + h.iof) / taxaHoje, liquido: h.liquido / taxaHoje };
    }
    if (lista[0].data < datas[0]) r.avisos.push({ tipo: "antes_do_historico", data: datas[0] });
    return r;
  }

  /** valor dos títulos Tesouro Selic da carteira em cada dia (R$), para a isenção de custódia até R$ 10 mil por CPF;
   *  null se não há nenhum. series: { código: título decodificado }; por: { código: lançamentos } */
  function totalSelic(series, por) {
    var total = {}, algum = false;
    Object.keys(por).forEach(function (tk) {
      var s = series[tk];
      if (!s || !s.titulo || s.tipo !== "selic" || !por[tk].length) return;
      algum = true;
      posicaoTitulo(s, por[tk], { dias: true, semCustodia: true }).dias.forEach(function (x) { total[x.d] = (total[x.d] || 0) + x.qtd * x.preco; });
    });
    return algum ? function (d) { return total[d] || 0; } : null;
  }

  // ---------------------------------------------------------------- lançamentos: conferência e CSV

  /** o que há de errado num lançamento ("" se nada): tipo, ticker, data, data_futura, vencido (título do Tesouro no
   *  dia do vencimento ou depois), quantidade, preco, custos. conhecidos: { TICKER ou código: empresa ou título (com
   *  titulo: true e venc) } */
  function problema(x, conhecidos, hoje) {
    if (!x || (x.tipo !== "compra" && x.tipo !== "venda")) return "tipo";
    if (!conhecidos || !conhecidos[x.ticker]) return "ticker";
    if (!dataValida(x.data) || x.data < "1990-01-01") return "data";
    if (conhecidos[x.ticker].externo) {
      if (x.data>conhecidos[x.ticker].fim) return "serieExtra";
      if (Math.round(x.quantidade*1e6)/1e6!==x.quantidade) return "fracao";
    } else if (conhecidos[x.ticker].catalogo && (!Number.isInteger(x.quantidade)||x.data>conhecidos[x.ticker].fim)) return "serieExtra";
    if (conhecidos[x.ticker].extra && (!conhecidos[x.ticker].datas.includes(x.data)||!Number.isInteger(x.quantidade))) return "serieExtra";
    if (conhecidos[x.ticker].fii && (!conhecidos[x.ticker].datas.includes(x.data)||!Number.isInteger(x.quantidade))) return "fii";
    if (hoje && x.data > hoje) return "data_futura";
    if (conhecidos[x.ticker].titulo && x.data >= conhecidos[x.ticker].venc) return "vencido";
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
      custos: "custos", costs: "custos", taxas: "custos", fees: "custos", moeda:"moeda", currency:"moeda" };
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
      out.itens.push({ linha: n + 1, x: x, ...(r.moeda?{moeda:r.moeda.toUpperCase()}: {}) });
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
    apagarLote: async function (ids) {
      var apagar = new Set(ids);
      local.gravar(local.ler().filter(x => !apagar.has(x.id)));
    },
    apagarTudo: function () { return new Promise(function (ok) { local.gravar([]); ok(); }); },
  };

  function numeros(x) {
    return { id: x.id, ticker: x.ticker, tipo: x.tipo, data: x.data, quantidade: +x.quantidade, preco: +x.preco, custos: +(x.custos || 0), criado_em: x.criado_em };
  }
  /** com login: tabela transacao no Supabase; as regras do banco só deixam cada um ver e mudar as próprias linhas */
  function remoto(sb, uid) {
    function dados(r) { if (r.error) throw r.error; return r.data; }
    return {
      podeDesfazer: async function () {
        // O lote vazio é rejeitado antes de qualquer alteração.
        try {
          const r = await sb.rpc("desfazer_importacao", {ids:[], esperado:{}});
          return r.error?.message === "lote_invalido";
        } catch { return false; }
      },
      listar: function () {
        var todos = [], pagina = 1000;   // o Supabase devolve no máximo 1.000 linhas por vez
        function parte(de) {
          return sb.from(TABELA).select(CAMPOS).order("data").order("criado_em").order("id").range(de, de + pagina - 1).then(dados).then(function (d) {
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
      apagarLote: async function (ids, atuais) {
        const esperado = Object.fromEntries(atuais.map(x => [x.id,
          [x.ticker, x.tipo, x.data, x.quantidade, x.preco, x.custos || 0]]));
        const r = await sb.rpc("desfazer_importacao", {ids, esperado});
        if (r.error?.message === "carteira_alterada") throw new Error("alterada");
        if (dados(r) !== ids.length) throw new Error("reversao");
      },
      apagarTudo: function () { return sb.from(TABELA).delete().eq("user_id", uid).then(dados); },
    };
  }

  // ---------------------------------------------------------------- conta (Supabase)

  const seguro = window.RealTermsSeguranca;
  const google = window.RealTermsGoogle;
  // Antes da primeira rota. O código descartável não deve permanecer no histórico.
  let retornoGoogle = CONTA.google && typeof document !== "undefined" && google ? google.capturar() : null;
  var conta = { autenticando:false, sb:null, usuario:null, promessa:null, recuperando:false, fatores:[], encerrarRelogio:null, saindo:false };
  function configurada() { return !!(CONTA.url && CONTA.chave); }
  // A migração descarta somente a sessão antiga, nunca a carteira local.
  try { armazenamento()?.removeItem(CHAVE_SESSAO); } catch {}

  async function encerrar(motivo) {
    if (conta.saindo) return;
    conta.saindo = true;
    conta.encerrarRelogio?.();
    conta.usuario = null;
    rodada++;
    esquecer();
    window.RealTermsImportacao?.limpar();
    limparGraficos();
    const L = window.RealTerms.L;
    const aviso = document.createElement("p");
    aviso.className = "cartao";
    aviso.setAttribute("role","status");
    aviso.textContent = L("Encerrando sessão…","Signing out…");
    document.body.replaceChildren(aviso);
    const revogada = await seguro.sair(conta.sb);
    // Recarregar descarta também os dados ainda presentes em gráficos e formulários.
    try { sessionStorage.setItem("rt-saida", revogada || motivo === "excluida" ? motivo : "sem-confirmacao"); } catch {}
    history.replaceState(null, "", location.pathname + "#/carteira");
    location.reload();
  }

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

  /** O cliente não persiste a sessão nem a transmite a outras abas. */
  function iniciarConta() {
    if (!configurada()) return Promise.resolve(null);
    if (conta.promessa) return conta.promessa;
    conta.promessa = carregarScript(SUPABASE_JS, () => !!window.supabase?.createClient).then(() => {
      const sb = window.supabase.createClient(CONTA.url, CONTA.chave, {
        auth: { storageKey: CHAVE_SESSAO, flowType:"pkce", persistSession:false,
          autoRefreshToken:true, detectSessionInUrl:false }
      });
      conta.sb = sb;
      sb.auth.onAuthStateChange((evento, sessao) => {
        if (conta.usuario && (!sessao || sessao.user.id !== conta.usuario.id)) {
          setTimeout(() => encerrar("conexao"), 0);
        }
      });
      return sb;
    }).catch(e => { conta.promessa = null; throw e; });
    return conta.promessa;
  }
  var cache = { promessa: null, origem: "local" };
  function esquecer() { cache.promessa = null; }
  function armazem() {
    return Promise.resolve(conta.usuario ?
      {tipo:"conta", api:remoto(conta.sb, conta.usuario.id)} : {tipo:"local", api:local});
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
    if (nome === "_resultados") {
      const base = window.DADOS.gerado_em;
      return carregarScript("data/historico/_resultados.js?v="+encodeURIComponent(base),()=>window.RESULTADOS_ITR?.base===base);
    }
    return carregarScript("data/historico/" + nome + ".js?v=" + versao(), function () {
      if (nome === "_sp500") return !!window.SP500;
      if (nome === "_ibov") return !!window.IBOV;
      return nome === "_indices" ? !!window.INDICES : !!(window.HIST && window.HIST[nome]);
    });
  }
  /** os títulos do Tesouro que dá para lançar (scripts/tesouro.py): window.TESOURO_TITULOS */
  function carregarListaTitulos() {
    return carregarScript("data/historico/_tesouro_titulos.js?v=" + versao(), function () { return !!window.TESOURO_TITULOS; });
  }
  /** preços e pagamentos de um título (data/historico/tesouro/<código>.js): window.TITULOS[código] */
  function carregarTitulo(codigo) {
    return carregarScript("data/historico/tesouro/" + codigo + ".js?v=" + versao(), function () { return !!(window.TITULOS && window.TITULOS[codigo]); });
  }
  /** o histórico decodificado de uma ação ou de um título, carregando o arquivo se preciso */
  let cacheFundos;
  function fundosCarteira(){
    if(!cacheFundos) cacheFundos=window.RealTermsEstrategias?.fundos(window.FIIS,window.FIIS_DET,window.DADOS?.cotacoes_em)||{};
    return cacheFundos;
  }
  // Só para a carteira. Não inserir estes papéis no universo do ranking.
  const antigos={BTOW3:"AMER3",VVAR3:"BHIA3",VIIA3:"BHIA3"};
  const codigoAtual=t=>Object.hasOwn(antigos,t)?antigos[t]:t;
  const nomesExtras={AMER3:"Americanas · BTOW3",BHIA3:"Casas Bahia · VVAR3 / VIIA3",
    AZUL4:"Azul PN · 2020–2025",GOLL4:"Gol PN · 2020–2025",
    BOVA11:"ETF · iShares Ibovespa",IVVB11:"ETF · iShares S&P 500"};
  let cacheExtras;
  function extrasCarteira(){
    if(cacheExtras) return cacheExtras;
    const extras=Object.create(null);
    const base=new Set((window.DADOS?.empresas||[]).flatMap(e=>e.tickers));
    for(const [t,h] of Object.entries(window.SERIES_CARTEIRA||{})){
      if(base.has(t)||!Object.hasOwn(nomesExtras,t)) continue;
      extras[t]=Object.assign(decodificar(h),{extra:true,nome:nomesExtras[t],
        etf:t==="BOVA11"||t==="IVVB11",encerrado:t==="AZUL4"||t==="GOLL4"});
    }
    return cacheExtras=extras;
  }
  function carregarSerie(tk) {
    if(mundo?.externo(tk)) return mundo.carregar(tk,carregarScript,window.RealTermsCarteira);
    if(extrasCarteira()[tk]) return Promise.resolve(extrasCarteira()[tk]);
    if(fundosCarteira()[tk]) return Promise.resolve(fundosCarteira()[tk]);
    if(Object.hasOwn(window.CATALOGO_B3?.ativos||{},tk)&&!window.DADOS?.empresas?.some(e=>e.tickers.includes(tk)))
      return window.RealTermsCatalogo.carregar(tk,carregarScript,window.RealTermsCarteira);
    if (ehTitulo(tk)) return carregarTitulo(tk).then(function () { return decodificarTitulo(window.TITULOS[tk]); });
    return carregarHist(tk).then(function () { return decodificar(window.HIST[tk]); });
  }
  function carregarLwc() {
    var G = window.RealTermsGraficos;
    return carregarScript(G && G.lwc ? G.lwc : LWC, function () { return !!window.LightweightCharts; }).then(function () { return window.LightweightCharts; });
  }

  // ---------------------------------------------------------------- tela

  var ui = { sel: "", desde: "compra", evolucao: "rentabilidade", editando: null, tipo: "compra", login: { aberto: false, modo: "entrar" }, confirmar: "", msg: null };
  var painelExemplo = null;
  var rodada = 0;
  var vivos = [];   // gráficos na tela: soltos ao redesenhar ou sair da aba
  function limparGraficos() { vivos.forEach(function (c) { try { c.remove(); } catch (e) { /* já solto */ } }); vivos = []; }
  function cor(nome) { return getComputedStyle(document.documentElement).getPropertyValue(nome).trim(); }

  function render(app) {
    var X = window.RealTerms, L = X.L, esc = X.esc, en = X.estado.lingua === "en";
    var usd = X.estado.moeda === "usd", simbolo = usd ? "US$" : "R$";
    limparGraficos();
    var minha = ++rodada;
    if (retornoGoogle && configurada() && CONTA.google) {
      const retorno = retornoGoogle;
      retornoGoogle = null;
      conta.autenticando = true;
      const aviso = document.createElement("p");
      aviso.className = "cartao";
      aviso.setAttribute("role", "status");
      aviso.textContent = L("Verificando a entrada com o Google…", "Verifying Google sign-in…");
      app.replaceChildren(aviso);
      const vigente = () => minha === rodada && aviso.isConnected;
      (async () => {
        try {
          if (retorno.erro) throw Error(retorno.erro);
          const sessao = await google.concluir(CONTA, retorno, await iniciarConta());
          await validarEntrada(sessao, vigente, false);
        } catch (e) {
          if (conta.sb && !conta.usuario) await seguro.sair(conta.sb);
          if (vigente()) {
            ui.login.aberto = true;
            ui.msg = {texto: avisoGoogle(e), tipo:"erro"};
            render(app);
          }
        } finally { conta.autenticando = false; }
      })();
      return;
    }
    retornoGoogle = null;
    var m = location.hash.match(/^#\/carteira\/([A-Za-z0-9]+)/);
    const area = document.body.dataset.aba || "inicio";
    const tituloArea = {inicio:L("Minha carteira","My portfolio"),
      desempenho:L("Desempenho","Performance"),movimentacoes:L("Movimentações","Activity")}[area];
    document.title = tituloArea + " · Real Terms";
    if (m) ui.sel = m[1].toUpperCase();
    var compraDireta = m && /^#\/carteira\/[A-Za-z0-9]+\/compra(?:\?|$)/.test(location.hash) &&
      X.POR_TICKER[ui.sel] ? ui.sel : "";
    if (compraDireta) { ui.editando = null; ui.tipo = "compra"; }
    var hoje = hojeLocal();
    var CONHECIDOS = {}, TICKERS = [], PELO_NOME = {};
    X.EMPRESAS.forEach(function (e) { e.tickers.forEach(function (t) { CONHECIDOS[t] = e; TICKERS.push({ t: t, e: e }); }); });
    const extras=extrasCarteira();
    for(const [t,e] of Object.entries(extras)){CONHECIDOS[t]=e;TICKERS.push({t,e});}
    const fundos=fundosCarteira();
    for(const [t,e] of Object.entries(fundos)){CONHECIDOS[t]=e;TICKERS.push({t,e});}
    const catalogo=window.RealTermsCatalogo;
    catalogo?.incluir(CONHECIDOS,TICKERS);
    const cota=t=>fundos[t]||extras[t]?.etf||catalogo?.unidades(CONHECIDOS[t]?.grupo);
    function norm(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); }
    // títulos do Tesouro: entram na lista (e nos nomes que o campo aceita) quando o arquivo chega
    var comTitulos = false;
    function juntarTitulos() {
      var T = window.TESOURO_TITULOS;
      if (!T || comTitulos) return;
      comTitulos = true;
      T.titulos.forEach(function (y, k) {
        var info = Object.assign({ titulo: true, ordem: k }, y);
        CONHECIDOS[y.t] = info; TICKERS.push({ t: y.t, e: info, titulo: true });
        [y.nome, y.curto, "Tesouro " + y.curto].forEach(function (n) { PELO_NOME[norm(n)] = y.t; });
      });
    }
    juntarTitulos();
    var listaTitulos = carregarListaTitulos().then(juntarTitulos, function () { /* sem a lista: só ações */ });
    /** o que a pessoa escreveu no campo do ativo → ticker ou código do título ("Tesouro IPCA+ 2035" → TI350515) */
    function resolver(texto) {
      var u = String(texto || "").trim().toUpperCase();
      u=codigoAtual(mundo?.resolver(u)||u);
      return CONHECIDOS[u] ? u : PELO_NOME[norm(texto)] || u;
    }
    function infoTitulo(tk) {
      if (CONHECIDOS[tk] && CONHECIDOS[tk].titulo) return CONHECIDOS[tk];
      var s = estado && estado.series[tk];
      return s && s.titulo ? s : null;
    }
    /** como o ativo aparece: o ticker da ação ou o nome curto do título ("IPCA+ 2035") */
    function rotulo(tk) { var i = ehTitulo(tk) && infoTitulo(tk); return i ? i.curto : tk; }
    /** o que vai no campo: o ticker ou o nome do título como o Tesouro escreve */
    function textoCampo(tk) { var i = ehTitulo(tk) && infoTitulo(tk); return i ? i.nome : tk; }
    function vencTexto(i) { return (i.venc <= hoje ? L("venceu em ", "matured on ") : L("vence em ", "matures on ")) + X.data(i.venc); }
    function nomeDe(tk) {
      if (ehTitulo(tk)) { var i = infoTitulo(tk); return i ? "Tesouro · " + vencTexto(i) : "Tesouro Direto"; }
      if(extras[tk]) return extras[tk].nome;
      if(CONHECIDOS[tk]?.catalogo) return CONHECIDOS[tk].nome+" · "+L("Só preço","Price only");
      return CONHECIDOS[tk] ? X.nomeCurto(CONHECIDOS[tk].nome) : "";
    }
    function tkHtml(tk) {
      return '<div class="tk"><b' + (ehTitulo(tk) ? ' class="tt"' : "") + ">" + esc(rotulo(tk)) + "</b><span>" + esc(nomeDe(tk)) + "</span></div>";
    }
    /** "ações" ou "títulos" (no singular para 1), para os textos */
    function unidades(tk, n) {
      var um = Math.abs(n - 1) < 1e-9;
      if(CONHECIDOS[tk]?.grupo==="cripto") return CONHECIDOS[tk].simbolo;
      if(cota(tk)) return um?L("cota","unit"):L("cotas","units");
      return ehTitulo(tk) ? (um ? L("título", "bond") : L("títulos", "bonds")) : (um ? L("ação", "share") : L("ações", "shares"));
    }
    /** taxa de compra como o Tesouro mostra: "IPCA + 7,53%", "14,36%" ou "Selic + 0,05%" */
    function textoTaxa(tipo, tx) {
      var v = X.nf(2).format(Math.abs(tx) * 100) + "%";
      if (tipo === "selic") return "Selic " + (tx < 0 ? "− " : "+ ") + v;
      if (tipo === "prefixado" || tipo === "prefixado_juros") return (tx < 0 ? "−" : "") + v + L(" ao ano", " a year");
      return "IPCA " + (tx < 0 ? "− " : "+ ") + v;
    }

    // ------------------------------------------------------------ formatos
    var NFQ = new Intl.NumberFormat(X.locale(), { maximumFractionDigits: 6 });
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
      ticker: L("Escolha um ativo disponível na lista da carteira.","Choose an available asset from the portfolio list."),
      serieExtra: L("Confira a data da cotação. Na B3, use quantidades inteiras.","Check the trading date. Use whole units for B3 assets."),
      fracao:L("Use até seis casas decimais na quantidade.","Use up to six decimal places for quantity."),
      moeda:L("Confira a moeda e a PTAX disponível para a data.","Check the currency and PTAX availability for the date."),
      fii: L("Use cotas inteiras e um pregão disponível desde janeiro de 2026.","Use whole units and a covered trading day from January 2026 onward."),
      data: L("Data inválida.", "Invalid date."),
      data_futura: L("A data não pode ser depois de hoje.", "The date can't be in the future."),
      vencido: L("O título já tinha vencido nessa data: no vencimento, o Tesouro resgata tudo sozinho.", "The bond had already matured on that date: at maturity, the Tesouro redeems it automatically."),
      quantidade: L("Informe a quantidade.", "Enter the quantity."),
      preco: L("Informe o preço unitário.", "Enter the unit price."),
      custos: L("Custos inválidos.", "Invalid costs."),
      limite: L("Limite de " + X.nf(0).format(MAX_LANCAMENTOS) + " lançamentos atingido.", "Limit of " + X.nf(0).format(MAX_LANCAMENTOS) + " entries reached."),
      armazenamento: L("Este navegador não deixou gravar (modo privado ou armazenamento cheio).", "This browser didn't allow saving (private mode or storage full)."),
    };
    function mensagemErro(e) {
      var s = String((e && (e.message || e.error_description)) || e || "");
      if (ERROS[s]) return ERROS[s];
      if (/invalid login credentials/i.test(s)) return L("E-mail ou senha incorretos.", "Wrong email or password.");
      if (/already registered|already exists/i.test(s)) return L("Não foi possível criar a conta. Confira o e-mail ou use Entrar.", "Could not create the account. Check your email or sign in.");
      if (/email not confirmed/i.test(s)) return L("Confirme o e-mail pelo link que enviamos antes de entrar.", "Confirm your email through the link we sent before signing in.");
      if (/password/i.test(s) && /(least|short|weak)/i.test(s)) return L("Senha fraca: use ao menos " + SENHA_MIN + " caracteres, com letras e números.", "Weak password: use at least " + SENHA_MIN + " characters, with letters and numbers.");
      if (/rate limit|too many/i.test(s)) return L("Muitas tentativas. Espere alguns minutos e tente de novo.", "Too many attempts. Wait a few minutes and try again.");
      if (/limite de lan/i.test(s)) return ERROS.limite;
      if (/failed to fetch|network|load failed/i.test(s)) return L("Sem conexão com o servidor. Confira a internet e tente de novo.", "Couldn't reach the server. Check your connection and try again.");
      return L("Não deu certo: ", "That didn't work: ") + s;
    }

    function avisoGoogle(e) {
      if (e.message === "google_cancelado" || e.message === "cancelado")
        return L("Entrada cancelada. Você pode tentar de novo.", "Sign-in cancelled. You can try again.");
      if (e.message === "google_armazenamento")
        return L("Para entrar com o Google, permita o armazenamento desta aba ou use e-mail e senha.",
          "Allow storage in this tab for Google sign-in or use email and password.");
      return L("Não foi possível concluir a entrada com o Google. Tente de novo nesta aba ou use e-mail e senha.",
        "Could not finish Google sign-in. Try again in this tab or use email and password.");
    }

    // Senha e Google só abrem a carteira após o segundo fator e a validação no banco.
    async function validarEntrada(sessao, vigente, criar) {
      if (!vigente()) { await seguro.sair(conta.sb); return; }
      if (!sessao?.user?.id) throw Error("sessao_invalida");
      const fatores = await seguro.autenticar(conta.sb, L);
      if (!vigente()) { await seguro.sair(conta.sb); return; }
      conta.fatores = fatores;
      conta.usuario = sessao.user;
      conta.encerrarRelogio = seguro.observar(conta.sb, encerrar);
      window.RealTermsImportacao?.limpar();
      ui.confirmar = ""; ui.editando = null;
      ui.login.aberto = false; ui.login.modo = "entrar";
      ui.msg = { texto: criar ? L("Conta criada. Bem-vindo!", "Account created. Welcome!") : L("Você entrou.", "You're signed in."), tipo: "ok" };
      esquecer(); render(app);
    }

    // ------------------------------------------------------------ esqueleto
    // tudo dentro de um invólucro novo a cada desenho: os ouvintes de clique vão nele e somem junto com ele
    app.innerHTML = '<div class="cart-pagina" id="cart-pagina">' +
      `<section class="cart-entrada">
        <div class="cart-intro"><h1>${esc(tituloArea)}</h1>
          <p class="mudo">${L("Importe um extrato ou registre uma compra para acompanhar seu patrimônio, seus rendimentos e o desempenho frente aos índices.",
          "Import a statement or record a purchase to track your holdings, gains and performance against benchmarks.")}</p></div>
        <div class="cart-atalhos">
          <button type="button" class="botao" id="cart-csv" data-acao="csv" aria-controls="cart-importacao" aria-expanded="false" disabled>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5"/></svg>
            ${L("Importar B3 ou CSV","Import B3 or CSV")}</button>
          <button type="button" class="botao sec" data-acao="comprar" aria-controls="cart-novo" aria-expanded="false">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M4 12h16"/></svg>
            ${L("Registrar operação","Record trade")}</button>
          <button type="button" class="link" data-acao="exemplo" aria-expanded="false" aria-controls="cart-exemplo">${L("Ver exemplo fictício","View fictional example")}</button>
        </div>
      </section>` +
      '<section class="cartao cart-caixa" id="cart-catalogo"></section>'+
      '<section class="cartao cart-central" id="cart-importacao" aria-labelledby="cart-central-titulo">' +
      `<div class="b3-titulo"><h2 id="cart-central-titulo" tabindex="-1">${L("Importar investimentos","Import investments")}</h2>
        <span>${L("Escolher arquivo → Revisar → Aprovar","Choose a file → Review → Approve")}</span></div>
      <div class="b3-origem">
        <a href="https://www.investidor.b3.com.br/" target="_blank" rel="noopener noreferrer"
          aria-label="${L("Abrir Área do Investidor da B3 em nova aba","Open B3’s Investor Area in a new tab")}">
          ${L("Abrir Área do Investidor da B3","Open B3’s Investor Area")}
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3H3v10h10v-3M9 2h5v5M14 2 7 9"/></svg>
        </a>
        <span class="mudo">${L("Baixe o Excel (.xlsx) da B3. Volte aqui, escolha o arquivo e confira a prévia antes de aprovar.","Download B3’s Excel file (.xlsx). Return here, choose the file and review the preview before approving.")}</span>
      </div>
      <details class="cart-ajuda"><summary>${L("Qual relatório da B3 usar?","Which B3 report should I use?")}</summary>
      <p class="mudo">${L("Para começar com o saldo atual, use Posição. Para reconstruir o histórico, comece por Negociação. Escolha um arquivo por vez e confira os itens repetidos antes de aprovar.",
        "Start with Posição for current holdings or Negociação for trade history. Choose one file at a time and review duplicates before approving.")}</p>
      <div class="cart-relatorios">
        <div><strong>${L("Posição","Holdings")}</strong>${L("Em Minha carteira → Investimentos, baixe a posição. Confira a data e as quantidades. Se houver renda fixa ou Tesouro Direto, escolha as classes que deseja salvar neste navegador.","Download holdings from Minha carteira → Investimentos. Check dates and units. For reports with fixed income or Treasury bonds, select the classes to save in this browser.")}</div>
        <div><strong>${L("Negociação","Trades")}</strong>${L("Em Extratos → Negociação, filtre o período e baixe a versão detalhada, com uma linha por compra ou venda. Confira as taxas na nota de corretagem.","In Extratos → Negociação, filter by date and download the detailed list with one row per trade. Check fees on the trade confirmation.")}</div>
        <div><strong>${L("Consolidado anual","Annual statement")}</strong>${L("Relatórios → Relatório Consolidado → Anual. Escolha as classes que deseja incluir no fechamento do ano. Os proventos ficam separados.","Relatórios → Relatório Consolidado → Anual. Choose the asset classes to include at year-end. Payouts are shown separately.")}</div>
        <div><strong>${L("Movimentação","Activity")}</strong>${L("Em Extratos → Movimentação, escolha o período. Compare dividendos, JCP e rendimentos com a agenda sem lançar pagamentos.","Choose the period in Extratos → Movimentação. Compare payouts with your calendar without recording payments.")}</div>
      </div></details>
      <details class="cart-ajuda cart-guia"></details>
      <div class="b3-arquivo">
        <button type="button" class="botao" data-acao="csv" id="cart-escolher" disabled>${L("Escolher arquivo","Choose file")}</button>
        <span>${L("Excel da B3 (.xlsx) ou CSV de operações","B3 Excel (.xlsx) or trade CSV")} · 8 MB</span>
        <details><summary>${L("Como preparar o CSV","CSV format")}</summary><code>data;tipo;ticker;quantidade;preco;custos;moeda<br>2026-01-05;compra;PETR4;10;30,20;0;BRL</code>
        <p>${L("Use compra ou venda. A moeda é opcional. Use USD para preços e custos do exterior ou cripto em dólares.","Use compra or venda. Currency is optional. Use USD for international or crypto prices and fees in dollars.")}</p></details>
      </div>
      <p class="mudo">${L("O arquivo fica neste dispositivo. Só salvamos os dados que você aprovar.","Your file stays on this device. Only approved data is saved.")}</p>
      <button type="button" class="link" data-acao="fechar-importacao">${L("Fechar importação","Close import")}</button>
      <div id="cart-arquivo" hidden></div>`+
      '<input type="file" id="cart-importar" accept=".xlsx,.csv,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden>'+
      '<div role="status" id="cart-leitura"></div>'+
      '<section class="cart-caixa anual-b3" id="cart-anual" hidden></section>'+
      '<section class="cart-caixa" id="cart-conciliar" hidden></section>' +
      '<section class="cart-caixa" id="cart-proventos-b3" hidden></section></section>' +
      '<section class="cartao" id="cart-exemplo" tabindex="-1" hidden></section>' +
      '<section class="cartao" id="cart-previa" tabindex="-1" hidden></section>' +
      '<section class="cartao cart-conta" id="cart-conta" aria-live="polite"></section>' +
      '<div id="cart-msg" class="cart-msg" role="status" hidden></div>' +
      '<section class="cartao cart-caixa" id="cart-estrategias" hidden></section>' +
      '<section class="cartao cart-caixa" id="cart-caixa" hidden></section>' +
      '<div id="cart-resumo"><section class="cartao"><p class="mudo">' + esc(L("Carregando a carteira…", "Loading the portfolio…")) + "</p></section></div>" +
      '<section class="cartao cart-dre" id="cart-dre" hidden></section>' +
      '<section class="cartao cart-novo" id="cart-novo"></section>' +
      '<section class="cartao" id="cart-lista" hidden></section>' +
      '<details class="aviso cart-metodo"><summary>'+L("Fontes e critérios de cálculo","Sources and calculation methods")+'</summary><p>' + esc(L(
        "Contas sobre o fechamento de cada pregão (B3), com os proventos e eventos que a B3 publica. Preço médio com os custos, como na regra do IR, e JCP com o IR retido na fonte pela data-com (" + window.RealTermsImpostos.textoJcp() + "). Títulos do Tesouro Direto pelo preço de venda de cada dia (Tesouro Transparente), com o que o Tesouro e a B3 descontam: custódia (hoje 0,20% ao ano; no Selic, só acima de R$ 10 mil), IR regressivo e IOF; juros e parcelas para quem tinha o título antes do pagamento. O cálculo não substitui o extrato da corretora nem a apuração do imposto. Não é recomendação de investimento.",
        "Calculated on each trading day's close (B3), with the payouts and corporate events B3 publishes. Average cost includes fees, as Brazil's tax rules require, and interest on equity is net of the tax withheld at source by record date (" + window.RealTermsImpostos.textoJcp(true) + "). Tesouro Direto bonds are valued at each day's Tesouro buyback price (Tesouro Transparente), net of what the Tesouro and B3 deduct: custody (0.20% a year today; on Selic bonds, only above R$ 10,000), regressive income tax and IOF; coupons and installments go to whoever held the bond before the payment. This doesn't replace your broker's statement or your tax calculation. Not investment advice.")) + "</p></details></div>";

    var el = function (id) { return document.getElementById(id); };
    var raiz = el("cart-pagina");
    raiz.dataset.area = area;
    const guiaBancos=raiz.querySelector(".cart-guia");
    if(window.RealTermsGuia)window.RealTermsGuia.montar(guiaBancos,X);
    else guiaBancos.hidden=true;
    const entrada = raiz.querySelector(".cart-entrada");
    const atalhos = entrada.querySelector(".cart-atalhos");
    const botaoOperacao = atalhos.querySelector('[data-acao="comprar"]');
    function alternarPainel(classe,botao,aberto) {
      raiz.classList.toggle(classe,aberto);
      botao.setAttribute("aria-expanded",String(aberto));
    }
    // As ferramentas de cadastro ficam junto aos botões que as abrem.
    entrada.after(el("cart-msg"),el("cart-novo"));
    el("cart-resumo").after(el("cart-caixa"),el("cart-dre"),el("cart-estrategias"),el("cart-lista"),el("cart-conta"));
    el("cart-conta").before(el("cart-catalogo"));
    const privacidade = document.createElement("button");
    privacidade.type = "button";
    privacidade.className = "link cart-privacidade";
    function ocultar(ativo) {
      raiz.classList.toggle("reservado",ativo);
      const texto = ativo ? L("Mostrar valores","Show values") : L("Ocultar valores","Hide values");
      privacidade.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/>'+
        (ativo?'<path d="m3 3 18 18"/>':"")+'</svg><span>'+texto+'</span>';
      privacidade.title = texto;
      privacidade.setAttribute("aria-pressed",String(ativo));
      for(const b of atalhos.children) if(b!==privacidade) b.hidden=ativo;
    }
    atalhos.append(privacidade);
    try { ocultar(sessionStorage.getItem("rt-reservado")==="1"); } catch { ocultar(false); }
    privacidade.onclick=()=>{
      const ativo=!raiz.classList.contains("reservado");
      ocultar(ativo);
      try {sessionStorage.setItem("rt-reservado",ativo?"1":"0");} catch {}
      if(!ativo) window.dispatchEvent(new Event("resize"));
    };
    var estado = { lista: [], origem: "local", series: {}, I: null, carteira: null, fx: UM, locais: 0 };

    function mostrarMsg(texto, tipo) {
      var c = el("cart-msg");
      if (!c) return;
      c.hidden = !texto; c.className = "cart-msg" + (tipo ? " " + tipo : "");
      c.textContent = texto || "";
    }
    try {
      const motivo = sessionStorage.getItem("rt-saida");
      sessionStorage.removeItem("rt-saida");
      const avisos = {
        tempo:L("Sessão encerrada após 30 minutos de inatividade. Entre de novo.","Signed out after 30 minutes of inactivity. Sign in again."),
        conexao:L("Não foi possível confirmar a sessão. Entre novamente.","Could not verify your session. Sign in again."),
        "sem-confirmacao":L("A sessão foi removida desta aba. O servidor não confirmou a saída.","This tab was signed out. The server did not confirm sign-out."),
        excluida:L("Conta excluída. Dados locais foram preservados.","Account deleted. Local data was kept."),
        alterada:L("Verificação em duas etapas atualizada. Entre novamente.","Two-step verification updated. Sign in again."),
        saiu:L("Você saiu desta aba.","Signed out of this tab.")
      };
      if (motivo && avisos[motivo]) mostrarMsg(avisos[motivo], ["conexao","sem-confirmacao"].includes(motivo) ? "erro" : "ok");
    } catch {}
    if (ui.msg) { mostrarMsg(ui.msg.texto, ui.msg.tipo); ui.msg = null; }

    // ------------------------------------------------------------ conta
    function protecao(c) {
      const uid = conta.usuario?.id;
      let temDados = false;
      try { temDados = seguro.chaves(uid).some(k => armazenamento()?.getItem(k) != null); } catch {}
      if (!uid && !temDados) return;
      const texto = uid ? L("A sessão termina ao recarregar, fechar a aba ou após 30 minutos sem atividade. Saldos manuais e posições locais permanecem neste navegador.",
        "Reloading, closing this tab or 30 minutes of inactivity ends your session. Manual balances and local holdings stay in this browser.") :
        L("Os dados locais ficam disponíveis para quem usar este perfil do navegador.","Local data is available to anyone using this browser profile.");
      const fator = conta.fatores.length ? L("Desativar segundo fator","Disable two-step verification") : L("Ativar segundo fator","Enable two-step verification");
      c.insertAdjacentHTML("beforeend", '<details class="rt-protecao"><summary>'+L("Segurança e dados locais","Security and local data")+'</summary><p>'+texto+'</p><div class="cart-acoes">'+
        (uid ? '<button type="button" class="botao sec botao-p" data-acao="segundo-fator">'+fator+'</button>' : '')+
        (temDados ? '<button type="button" class="link perigo" data-acao="limpar-dados">'+L("Apagar dados deste aparelho","Delete data on this device")+'</button>' : '')+
        '</div><p class="cart-erro" role="alert"></p></details>');
    }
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
          esc(L("Operações sincronizadas. Saldos locais ficam neste navegador.", "Trades sync to your account. Local balances stay in this browser.")) + "</span>" +
          '<span class="cart-acoes">' + (ui.confirmar === "conta" ?
            '<button type="button" class="link perigo" data-acao="apagar-conta-sim">' + esc(L("Confirmar exclusão da conta e operações. Dados locais serão mantidos.", "Confirm account and trade deletion. Local data will be kept.")) + '</button><button type="button" class="link" data-acao="nao">' + esc(L("Não", "No")) + "</button>" :
            '<button type="button" class="link" data-acao="apagar-conta">' + esc(L("Apagar minha conta", "Delete my account")) + "</button>") +
          '<button type="button" class="botao sec botao-p" data-acao="sair">' + esc(L("Sair", "Sign out")) + "</button></span></div>" +
          (estado.locais ? '<div class="cart-conta-linha cart-migrar"><span>' + esc(L(
            "Este navegador tem " + estado.locais + " lançamento(s) de antes do login.", "This browser has " + estado.locais + " entr" + (estado.locais === 1 ? "y" : "ies") + " from before you signed in.")) + "</span>" +
            '<button type="button" class="botao botao-p" data-acao="migrar">' + esc(L("Revisar cópia para a conta", "Review copy to account")) + "</button>" +
            (ui.confirmar === "descartar" ?
              '<button type="button" class="botao sec botao-p perigo" data-acao="descartar-sim">' + esc(L("Confirmar: apagar deste navegador", "Confirm: delete from this browser")) + "</button>" :
              '<button type="button" class="botao sec botao-p" data-acao="descartar">' + esc(L("Apagar cópia local", "Delete local copy")) + "</button>") + "</div>" : "");
        protecao(c);
        return;
      }
      var modo = ui.login.modo;
      c.innerHTML = '<div class="cart-conta-linha"><span>' + esc(L(
        "Entre para sincronizar operações. Sem login, a carteira fica neste navegador. Evite aparelhos compartilhados.",
        "Sign in to sync trades. Without signing in, data stays in this browser. Avoid shared devices.")) + "</span>" +
        (ui.login.aberto ? "" : '<button type="button" class="botao sec botao-p" data-acao="abrir-login">' + esc(L("Entrar ou criar conta", "Sign in or create account")) + "</button>") + "</div>" +
        (ui.login.aberto ?
          '<form class="cart-login" id="cart-login" novalidate>' +
          '<div class="pilulas" role="group" data-grupo="modo-login"><button type="button" data-valor="entrar" aria-pressed="' + (modo === "entrar") + '">' + esc(L("Entrar", "Sign in")) + "</button>" +
          '<button type="button" data-valor="criar" aria-pressed="' + (modo === "criar") + '">' + esc(L("Criar conta", "Create account")) + "</button></div>" +
          '<p class="mudo cart-nota">'+L("Ao recarregar, fechar a aba ou ficar 30 minutos sem atividade, entre novamente.","Sign in again after reloading, closing the tab or 30 minutes of inactivity.")+'</p>' +
          (CONTA.google && google ? '<div class="cart-google" hidden><button type="button" data-acao="google">' +
            L("Continuar com o Google","Continue with Google") + '</button><span class="mudo">' +
            L("ou use e-mail e senha","or use email and password") + '</span></div>' : "") +
          '<div class="cart-linha">' +
          '<label class="cart-campo"><span class="sim-rot">E-mail</span><input type="email" id="cart-email" autocomplete="email" required></label>' +
          '<label class="cart-campo"><span class="sim-rot">' + esc(L("Senha", "Password")) + '</span><input type="password" id="cart-senha" autocomplete="' + (modo === "criar" ? "new-password" : "current-password") + '" required' + (modo === "criar" ? ' minlength="' + SENHA_MIN + '"' : "") + "></label>" +
          '<div class="cart-acoes"><button type="submit" class="botao">' + esc(modo === "criar" ? L("Criar conta", "Create account") : L("Entrar", "Sign in")) + "</button>" +
          '<button type="button" class="botao sec" data-acao="fechar-login">' + esc(L("Agora não", "Not now")) + "</button></div></div>" +
          (modo === "criar" ? '<p class="mudo cart-nota">' + esc(L("Senha com ao menos " + SENHA_MIN + " caracteres. Usamos o e-mail só para o login.", "Password with at least " + SENHA_MIN + " characters. We use your email only to sign you in.")) + "</p>" :
            CONTA.recuperarSenha ? '<p class="cart-nota"><button type="button" class="link" data-acao="esqueci">' + esc(L("Esqueci a senha", "Forgot password")) + "</button></p>" : "") +
          '<p class="cart-erro" id="cart-login-erro" role="alert"></p></form>' : "");
      protecao(c);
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
        '<label class="cart-campo cart-campo-ticker"><span class="sim-rot">' + esc(L("Ativo", "Asset")) + "</span>" +
        '<input id="cart-ticker" type="text" spellcheck="false" placeholder="' + esc(L("PETR4, HGLG11 ou Tesouro IPCA+ 2035", "PETR4, HGLG11 or Tesouro IPCA+ 2035")) + '" value="' + (x ? esc(textoCampo(x.ticker)) : "") + '" role="combobox" aria-expanded="false" aria-controls="cart-sug">' +
        '<ul id="cart-sug" class="sugestoes" role="listbox" hidden></ul></label>' +
        '<label class="cart-campo"><span class="sim-rot">' + esc(L("Data", "Date")) + '</span><input type="date" id="cart-data" max="' + hoje + '" value="' + (x ? v("data") : "") + '"></label>' +
        '<label id="cart-divisa" hidden><span class="sim-rot">'+L("Moeda da operação","Trade currency")+'</span><select id="cart-moeda"><option value="BRL">R$</option><option value="USD">US$</option></select></label>'+
        '<label class="cart-campo"><span class="sim-rot" id="cart-rot-qtd"></span><input type="number" id="cart-qtd" min="0" step="any" inputmode="decimal" value="' + v("quantidade") + '"></label>' +
        '<label class="cart-campo"><span class="sim-rot" id="cart-rot-preco"></span><input type="number" id="cart-preco" min="0" step="any" inputmode="decimal" value="' + v("preco") + '"></label>' +
        '<label class="cart-campo"><span class="sim-rot" id="cart-rot-custos">' + esc(L("Custos (R$, opcional)", "Fees (R$, optional)")) + '</span><input type="number" id="cart-custos" min="0" step="any" inputmode="decimal" value="' + (x && x.custos ? v("custos") : "") + '"></label>' +
        '<div class="cart-acoes"><button type="submit" class="botao">' + esc(x ? L("Salvar", "Save") : L("Adicionar", "Add")) + "</button>" +
        '<button type="button" class="botao sec" data-acao="cancelar-edicao">' + esc(L("Cancelar", "Cancel")) + "</button></div>" +
        "</form>" +
        '<p class="mudo cart-dica" id="cart-dica"></p><p class="cart-erro" id="cart-erro" role="alert"></p>';
      ligarForm();
      rotulosForm();
      dica();
    }

    var precoAuto = true;   // o preço ainda é o que o site sugeriu (a pessoa não mexeu)
    function lerForm() {
      var tipo = (app.querySelector('[data-grupo="tipo"] [aria-pressed="true"]') || {}).getAttribute ? app.querySelector('[data-grupo="tipo"] [aria-pressed="true"]').getAttribute("data-valor") : ui.tipo;
      var custos = el("cart-custos").value;
      return { tipo: tipo, ticker: resolver(el("cart-ticker").value), data: el("cart-data").value,
        quantidade: el("cart-qtd").value === "" ? NaN : +el("cart-qtd").value, preco: el("cart-preco").value === "" ? NaN : +el("cart-preco").value,
        custos: custos === "" ? 0 : +custos };
    }
    /** quantidade e preço: de ações ou de títulos, pelo ativo escolhido */
    function rotulosForm() {
      var rq = el("cart-rot-qtd"), rp = el("cart-rot-preco");
      if (!rq || !rp) return;
      const info=CONHECIDOS[lerForm().ticker], externo=!!info?.externo;
      if(!externo&&el("cart-moeda").value==="USD"){
        el("cart-moeda").value="BRL";
        el("cart-preco").value=el("cart-custos").value="";
        precoAuto=true;
      }
      el("cart-divisa").hidden=!externo;
      const divisa=externo&&el("cart-moeda").value==="USD"?"US$":"R$";
      el("cart-rot-custos").textContent=L("Custos ("+divisa+", opcional)","Fees ("+divisa+", optional)");
      if(externo){
        rq.textContent=L("Quantidade","Quantity");
        rp.textContent=L("Preço unitário (","Unit price (")+divisa+")";
        return;
      }
      if(cota(lerForm().ticker)){
        rq.textContent=L("Quantidade de cotas","Units");rp.textContent=L("Preço por cota (R$)","Price per unit (R$)");return;
      }
      var t = ehTitulo(lerForm().ticker);
      rq.textContent = t ? L("Quantidade de títulos", "Number of bonds") : L("Quantidade", "Shares");
      rp.textContent = t ? L("Preço por título (R$)", "Price per bond (R$)") : L("Preço por ação (R$)", "Price per share (R$)");
    }
    /** a dica debaixo do formulário: fechamento do dia (e o preço sugerido) e, na venda, quantas ações havia; no título,
     *  os preços e a taxa do Tesouro nesse dia */
    function dica() {
      var alvo = el("cart-dica");
      if (!alvo) return;
      var x = lerForm();
      alvo.textContent = "";
      rotulosForm();
      if (!CONHECIDOS[x.ticker] || !dataValida(x.data)) return;
      var minha2 = rodada;
      carregarSerie(x.ticker).then(function (s) {
        if (minha2 !== rodada || !el("cart-dica")) return;
        var y = lerForm();
        if (y.ticker !== x.ticker || y.data !== x.data || y.tipo !== x.tipo) return;
        var partes = s.titulo ? dicaTitulo(s, x) : dicaAcao(s, x);
        if (x.tipo === "venda" && !(s.titulo && x.data >= s.venc)) {
          var outros = estado.lista.filter(function (z) { return z.ticker === x.ticker && (!ui.editando || z.id !== ui.editando.id); });
          var tinha = quantidadeEm(s, comSaldoInicial(x.ticker,s,outros,x.data), x.data);
          partes.push(L("Você tinha ", "You held ") + qtd(tinha) + " " + unidades(x.ticker, tinha) + L(" nesse dia.", " on that day."));
        }
        el("cart-dica").textContent = partes.join(" ");
      }, function () { /* sem histórico: sem dica */ });
    }
    function sugerir(p) { if (precoAuto && !ui.editando) el("cart-preco").value = p == null ? "" : String(Math.round(p * 100) / 100); }
    function dicaAcao(s, x) {
      var i = desde(s.datas, x.data), partes = [];
      if(s.catalogo){
        partes.push(L("Só preço. Proventos e eventos não conferidos.","Price only. Payouts and corporate actions unverified."));
        if(s.datas[i]!==x.data){
          sugerir(null);
          partes.push(L("Sem cotação nessa data. Histórico de ","No quote on this date. History from ")+X.data(s.datas[0])+L(" até "," through ")+X.data(s.datas.at(-1))+".");
          return partes;
        }
      }
      if (i < s.datas.length && x.data >= s.datas[0]) {
        if(s.externo){
          const f=mundo.taxa(window.INDICES,x.data);
          if(!f) return [ERROS.moeda];
          partes.push("US$ "+X.nf(6).format(s.dolares[i])+" · PTAX "+X.data(f.dia)+" × "+X.nf(4).format(f.valor)+" · "+L("registro em reais","saved in BRL"));
          if(precoAuto&&!ui.editando) el("cart-preco").value=String(+(el("cart-moeda").value==="USD"?s.dolares[i]:s.precos[i]).toFixed(6));
          return partes;
        }
        var p = s.precos[i];
        partes.push((s.datas[i] === x.data ? L("Fechamento em ", "Close on ") : L("Sem pregão nesse dia; fechamento seguinte, em ", "No trading that day; next close, on ")) + X.data(s.datas[i]) + ": " + reais(p) + ".");
        sugerir(p);
      } else if (x.data < s.datas[0]) {
        partes.push(L("O histórico do site começa em ", "The site's history starts on ") + X.data(s.datas[0]) + L(": proventos e desdobramentos de antes não entram.", ": earlier payouts and splits aren't included."));
      }
      return partes;
    }
    // título: na compra, o preço de compra do dia (com a taxa); na venda, o preço de venda (o Tesouro recompra)
    function dicaTitulo(s, x) {
      if (x.data >= s.venc) return [L("Este título venceu em ", "This bond matured on ") + X.data(s.venc) + "."];
      var i = desde(s.datas, x.data), partes = [];
      if (i < s.datas.length && x.data >= s.datas[0]) {
        var pc = s.compra[i], pv = s.precos[i], tx = s.taxa[i];
        var txt = (s.datas[i] === x.data ? L("Tesouro em ", "Tesouro on ") : L("Sem preço do Tesouro nesse dia; no dia útil seguinte, ", "No Tesouro price that day; next business day, ")) + X.data(s.datas[i]) + ": ";
        txt += pc != null ? L("compra ", "buy ") + reais(pc) + (tx != null ? " (" + textoTaxa(s.tipo, tx) + ")" : "") + L(", venda ", ", sell ") + reais(pv) + "." :
          L("venda ", "sell ") + reais(pv) + L(" (não estava à venda para compra nesse dia).", " (it wasn't on sale to buy that day).");
        partes.push(txt);
        sugerir(x.tipo === "compra" ? pc : pv);
      } else if (x.data < s.datas[0]) {
        partes.push(L("Os preços deste título no site começam em ", "This bond's prices on the site start on ") + X.data(s.datas[0]) + L(": a custódia e os juros contam a partir daí.", ": custody and coupons count from then on."));
      }
      if (x.tipo === "compra") partes.push(L("Custódia da B3, IR e IOF são calculados pelo site.", "B3 custody, income tax and IOF are calculated by the site."));
      return partes;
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

      el("cart-moeda").onchange=()=>{
        const seletor=el("cart-moeda"), taxa=mundo.taxa(window.INDICES,el("cart-data").value);
        if(!taxa&&(el("cart-preco").value||el("cart-custos").value)){
          seletor.value=seletor.value==="USD"?"BRL":"USD";el("cart-erro").textContent=ERROS.moeda;return;
        }
        if(taxa) for(const id of ["cart-preco","cart-custos"]){
          const campo=el(id);
          if(campo.value) campo.value=String(+(+campo.value*(seletor.value==="USD"?1/taxa.valor:taxa.valor)).toFixed(6));
        }
        el("cart-erro").textContent="";dica();
      };
      el("cart-preco").addEventListener("input", function () { precoAuto = false; });
      el("cart-data").addEventListener("change", dica);
      el("cart-qtd").addEventListener("change", dica);
      // ativos: as ações do site, por ticker ou nome, e os títulos do Tesouro, pelo nome (cada palavra em qualquer ordem:
      // "ipca 2035"); primeiro o que começa pelo que foi escrito, depois as ações mais negociadas e os títulos à venda
      var achados = [], sel = -1;
      function nota(y, q, partes) {
        if(y.e.simbolo&&norm(y.e.simbolo)===q) return 3;
        if (norm(y.t).indexOf(q) === 0 || (y.titulo && norm(y.e.curto).indexOf(q) === 0)) return 2;
        var n = norm(y.titulo ? y.e.nome + " " + y.e.curto + " tesouro direto" : y.e.nome);
        return partes.every(function (p) { return n.indexOf(p) >= 0; }) ? 1 : 0;
      }
      function listar() {
        var q = norm(inTk.value), partes = q.split(" ");
        rotulosForm();
        if (!q) { sug.hidden = true; inTk.setAttribute("aria-expanded", "false"); return; }
        achados = TICKERS.map(function (y) { return { y: y, n: nota(y, q, partes) }; }).filter(function (a) { return a.n > 0; })
          .sort(function (a, b) {
            return b.n - a.n || (a.y.titulo ? 1 : 0) - (b.y.titulo ? 1 : 0) ||
              (a.y.titulo ? a.y.e.ordem - b.y.e.ordem : (b.y.e.liquidez || 0) - (a.y.e.liquidez || 0));
          }).slice(0, 8).map(function (a) { return a.y; });
        sel = achados.length ? 0 : -1;
        sug.innerHTML = achados.map(function (y, k) {
          return '<li role="option" data-t="' + esc(y.t) + '" aria-selected="' + (k === sel) + '">' +
            (y.titulo ? '<b class="tt">' + esc(y.e.curto) + "</b><span>" + esc(nomeDe(y.t)) + "</span>" : "<b>" + esc(y.t) + "</b><span>" + esc(nomeDe(y.t)) + "</span>") + "</li>";
        }).join("") || '<li class="mudo">' + esc(X.t("nada_encontrado")) + "</li>";
        sug.hidden = false; inTk.setAttribute("aria-expanded", "true");
      }
      function escolher(t) { inTk.value = textoCampo(t); sug.hidden = true; inTk.setAttribute("aria-expanded", "false"); dica(); el("cart-data").focus(); }
      inTk.addEventListener("input", listar);
      inTk.addEventListener("focus", function () { listaTitulos.then(function () { if (document.activeElement === inTk && inTk.value.trim()) listar(); }); });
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
      inTk.addEventListener("blur", function () {
        setTimeout(function () {
          sug.hidden = true;
          var tk = resolver(inTk.value);   // o ticker em maiúsculas; o título, pelo nome do Tesouro
          inTk.value = CONHECIDOS[tk] ? textoCampo(tk) : inTk.value.trim();
          dica();
        }, 150);
      });
      form.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var erro = el("cart-erro"), botao = form.querySelector('button[type="submit"]');
        erro.textContent = ""; mostrarMsg("");
        const cancelar=form.querySelector('[data-acao="cancelar-edicao"]');
        cancelar.disabled = botao.disabled = true;
        // a lista de títulos pode ainda estar chegando: só confere depois dela
        listaTitulos.then(function () {
          var x = lerForm(), p = problema(x, CONHECIDOS, hoje);
          if(!p&&CONHECIDOS[x.ticker].externo&&el("cart-moeda").value==="USD"){
            x=mundo.emReais(x,window.INDICES);
            p=x?problema(x,CONHECIDOS,hoje):"moeda";
          }
          if (p) {
            cancelar.disabled = botao.disabled = false; erro.textContent = ERROS[p];
            var campo = el("cart-" + ({data_futura:"data",vencido:"data",quantidade:"qtd"}[p] || p));
            if (campo) { campo.setAttribute("aria-describedby","cart-erro"); campo.focus(); }
            return;
          }
          var api = estado.api, editando = ui.editando;
          var conferir = x.tipo === "venda" || CONHECIDOS[x.ticker].catalogo ? carregarSerie(x.ticker).then(function (s) {
            if(s.catalogo&&!s.datas.includes(x.data)) throw new Error(ERROS.serieExtra);
            if(x.tipo!=="venda") return;
            var outros = estado.lista.filter(function (z) { return z.ticker === x.ticker && (!editando || z.id !== editando.id); });
            var tinha = quantidadeEm(s, comSaldoInicial(x.ticker,s,outros,x.data), x.data);
            if (x.quantidade > tinha + (CONHECIDOS[x.ticker].externo?EPS:1e-6)) throw new Error(L("Venda maior que a posição: você tinha " + qtd(tinha) + " " + unidades(x.ticker, tinha) + " de " + rotulo(x.ticker) + " em " + X.data(x.data) + ".",
              "Sale larger than the position: you held " + qtd(tinha) + " " + unidades(x.ticker, tinha) + " of " + rotulo(x.ticker) + " on " + X.data(x.data) + "."));
          }, function () { if(CONHECIDOS[x.ticker].catalogo) throw new Error(ERROS.serieExtra); }) : Promise.resolve();
          return conferir.then(function () {
            return editando ? api.alterar(editando.id, x) : api.criar([x]);
          }).then(function () {
            ui.tipo = x.tipo; ui.editando = null; ui.sel = x.ticker;
            if (compraDireta) history.replaceState(null,"","#/carteira/"+x.ticker);
            ui.msg = { texto: editando ? L("Lançamento alterado.", "Entry updated.") : L(nomeTipo(x.tipo) + " de " + qtd(x.quantidade) + " " + rotulo(x.ticker) + " registrada.", nomeTipo(x.tipo) + " of " + qtd(x.quantidade) + " " + rotulo(x.ticker) + " recorded."), tipo: "ok" };
            esquecer(); render(app);
          });
        }).catch(function (e) {
          cancelar.disabled = botao.disabled = false;
          erro.textContent = e && e.message && (e.message===ERROS.serieExtra||/^(Venda|Sale)/.test(e.message)) ? e.message : mensagemErro(e);
        });
      });
    }

    function comSaldoInicial(t,s,xs,dia){
      return window.RealTermsCarteiraConsolidada.movimentos(estado.basePatrimonio,t,s,xs,
        window.TESOURO_TITULOS?.titulos||[],dia);
    }

    // ------------------------------------------------------------ resumo, posições e gráficos
    function kpi(rot, valor, cls, sub) {
      return '<div class="sim-kpi"><span class="sim-kpi-rot">' + esc(rot) + '</span><b class="' + (cls || "") + '">' + valor + "</b>" + (sub ? "<small>" + sub + "</small>" : "") + "</div>";
    }
    function desenharRenda(c,cart,series,preferencias,fim) {
      if (!cart.total.acoes) { c.hidden=true; return; }
      window.RealTermsAgendaCarteira.montar(c,{X,cart,series,usd,din,qtd,nomeProvento,preferencias,fim});
    }

    function desenharPregao(c,d,parcial,preferencias) {
      const dia = impactos(d,t=>{
        if (ehTitulo(t)) return "Tesouro Direto";
        if(CONHECIDOS[t]?.catalogo) return catalogo.rotulo(CONHECIDOS[t].grupo,L);
        if(extras[t]?.etf) return "ETFs";
        if(fundos[t]) return L("Fundos imobiliários","Real estate funds");
        const e = X.POR_TICKER[t];
        return e ? X.grupoSetor(e).curto[en?1:0] : L("Outros","Other");
      });
      c.hidden = !dia;
      if (!dia) return;
      const opcao = (id,rot) => '<button type="button" data-vista="'+id+'">'+rot+'</button>';
      const perdas = dia.ativos.filter(x=>x.ganho < -0.005);
      c.innerHTML = `<div class="cart-titulo"><h2>${L("Último pregão","Last trading day")} <span class="mudo">${X.data(dia.data)}</span></h2>
        <strong class="${classe(dia.resultado)}">${sinal(dia.resultado,din)} · ${pct(dia.retorno)}</strong></div>
        ${parcial ? '<p class="des-cobertura">'+L("Cobertura parcial. O resultado considera apenas os dados disponíveis.","Partial coverage. Results reflect available data only.")+'</p>' : ""}
        <div class="des-periodos" role="group" aria-label="${L("Impacto no resultado","Contribution to profit")}">
          ${opcao("ativos",L("Ativos","Assets"))}${opcao("setores",L("Setores","Sectors"))}
          ${perdas.length ? opcao("perdas",L("Perdas","Losses")+" ("+perdas.length+")") : ""}</div>
        <div class="dia-lista" aria-live="polite"></div>
        <details><summary>${L("Como ler o resultado","How to read this result")}</summary>
        <p>${L("O impacto é a mudança no valor da posição, menos compras, mais vendas e proventos líquidos reconhecidos no dia. Os custos entram nas operações. O peso usa o saldo no fechamento. Uma venda total pode gerar resultado com peso zero.",
        "Impact is the change in the position value minus purchases plus sales and net payouts recognized that day. Trades include fees. Weights use closing values. A fully sold asset can contribute with zero closing weight.")}</p></details>`;
      const lista = c.querySelector(".dia-lista");
      let vista = preferencias.vistaDia || "ativos", expandida = false;
      if (vista==="perdas" && !perdas.length) vista="ativos";
      function atualizar() {
        c.querySelectorAll("[data-vista]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.vista===vista)));
        const linhas = vista==="perdas" ? perdas : dia[vista];
        const limite = linhas.reduce((v,x)=>Math.max(v,Math.abs(x.ganho)),0) || 1;
        const nome = x=>vista==="setores" ? x.t : rotulo(x.t);
        const pior = perdas.at(-1);
        lista.innerHTML = (vista==="perdas" ? '<p>'+L("Maior perda","Largest loss")+" · "+esc(nome(pior))+" · "+sinal(pior.ganho,din)+"</p>" : "") +
          `<div class="dia-linha mudo"><span>${vista==="setores"?L("Setor","Sector"):L("Ativo","Asset")}</span><span>${L("Peso","Weight")}</span><span>${L("Impacto","Impact")}</span></div>` +
          linhas.slice(0,expandida ? linhas.length : 5).map(x=>
            `<div class="dia-linha"><b>${esc(nome(x))}</b><span>${x.peso==null?"–":X.pct(x.peso,1)}</span>
              <strong class="${classe(x.ganho)}">${sinal(x.ganho,din)}</strong>
              <i aria-hidden="true" class="${classe(x.ganho)}" style="width:${100*Math.abs(x.ganho)/limite}%"></i></div>`).join("") +
          (linhas.length>5 ? '<button type="button" class="link" data-expandir aria-expanded="'+expandida+'">'+
            (expandida ? L("Mostrar menos","Show less") : L("Mostrar todos","Show all")+" ("+linhas.length+")")+'</button>' : "");
      }
      c.onclick = ev=>{
        const b = ev.target.closest("button");
        if (b?.dataset.vista) { preferencias.vistaDia=vista=b.dataset.vista; expandida=false; atualizar(); }
        else if (b?.hasAttribute("data-expandir")) {
          expandida=!expandida;
          atualizar();
          lista.querySelector("[data-expandir]").focus({preventScroll:true});
        }
      };
      atualizar();
    }

    function desenharDetalhes(c) {
      var cart = estado.carteira, t = cart.total;
      const precosParciais=Object.values(estado.series).some(s=>s?.catalogo);
      var semSerie = !estado.diaria.datas.length;
      var avaliavel = !semSerie || !t.parcial;
      var cobertura = "";
      if (t.parcial) {
        var faltantes = cart.posicoes.concat(cart.encerradas).filter(function (p) { return p.semHistorico; });
        var texto = L("Cobertura parcial. ", "Partial coverage. ");
        if(Object.values(estado.series).some(s=>s?.externo)) texto+=L("Exterior e cripto usam a última PTAX disponível em até cinco dias. ","US and crypto assets use the last available PTAX up to five days earlier. ");
        if(precosParciais) texto+=L("O retorno dos ativos com só preço pode omitir proventos e ajustes societários. ","Price-only returns may omit payouts and corporate actions. ");
        if (faltantes.length) {
          texto += L("Posições cotadas ", "Priced holdings ") + (semSerie ? "–" : din(t.valor)) +
            L(" · Sem preço, ao custo ", " · Unpriced, at cost ") + din(t.semPreco) + " (" +
            faltantes.map(function(p) { return rotulo(p.t); }).join(", ") + "). " +
            L("Ativos sem histórico ficam fora do saldo e do retorno.", "Assets without history are excluded from the balance and return.");
        } else {
          texto += L("Confira os avisos dos lançamentos e as datas disponíveis.", "Check entry warnings and available dates.");
        }
        cobertura = '<p class="des-cobertura">' + esc(texto) + '</p>';
      }
      var temT = t.titulos, soT = temT && !t.acoes;
      var html = '<section class="cartao sim-bloco"><h2>' + esc(L("Posição atual e resultado acumulado", "Current holdings and lifetime result")) + "</h2>" +
        '<p class="mudo sim-sub">' + esc(soT ? L("Até os preços do Tesouro de ", "Up to the Tesouro prices of ") : L("Até o fechamento de ", "Up to the close of ")) + esc(X.data(estado.ultimoPregao)) +
        (usd ? esc(L(", em dólares pela PTAX de cada dia.", ", in US dollars at each day's PTAX rate.")) : ".") + "</p>" +
        cobertura + (avaliavel ? '<div class="sim-kpis">' +
        kpi(temT || cart.posicoes.some(p=>cota(p.t)||CONHECIDOS[p.t]?.catalogo) ? L("Patrimônio", "Holdings value") : L("Patrimônio em ações", "Holdings value"), din(t.valor), "", esc(L("custo ", "cost ") + din(t.custo))) +
        kpi(L("Valorização", "Price gain"), sinal(t.valorizacao, din), classe(t.valorizacao), esc(pct(t.valorizacaoPct) + L(" sobre o custo", " on cost"))) +
        kpi(soT ? L("Lucro nas vendas e resgates", "Realized gain") : L("Lucro nas vendas", "Realized gain"), sinal(t.realizado, din), classe(t.realizado),
          esc(soT ? L("líquido de IR e custódia", "net of tax and custody") : temT ? L("pelo preço médio; títulos, líquido de IR e custódia", "at average cost; bonds net of tax and custody") : L("pelo preço médio", "at average cost"))) +
        kpi(soT ? L("Juros", "Coupons") : temT ? L("Proventos e juros", "Payouts and coupons") : L("Proventos", "Payouts"), din(t.semCambioProvento || (precosParciais && !(t.proventos + t.aReceber)) ? null : t.proventos + t.aReceber), "",
          esc(t.semCambioProvento ? L("Falta PTAX", "Missing PTAX") : precosParciais ? L("cobertura parcial","partial coverage") : (t.aReceber > 0.005 ? din(t.aReceber) + L(" previstos", " expected") : L("direitos acumulados", "accrued entitlements")) + (t.ir > 0.005 ? (temT ? L(" · IR retido ", " · tax withheld ") : L(" · IR do JCP ", " · JCP tax ")) + din(t.ir) : ""))) +
        kpi(precosParciais ? L("Resultado parcial","Partial result") : L("Resultado total", "Total result"), sinal(t.resultado, din), classe(t.resultado), esc(t.semCambioProvento ? L("Falta PTAX", "Missing PTAX") : pct(t.resultadoPct) + L(" sobre o total comprado", " on total bought"))) +
        "</div>" : "") +
        (temT && t.irTitulos + t.custodia > 0.005 ? '<p class="mudo cart-nota cart-impostos">' + esc(L("Tesouro Direto: ", "Tesouro Direto: ") + din(t.irTitulos) + L(" de IR e IOF e ", " in income tax and IOF and ") +
          din(t.custodia) + L(" de custódia da B3, já descontados dos juros, das vendas e dos resgates.", " in B3 custody, already deducted from coupons, sales and redemptions.")) + "</p>" : "") +
        avisosHtml() + "</section>";
      // posições
      html += '<section class="cartao cart-posicoes"><div class="cart-titulo"><h2>' + esc(L("Posições","Holdings")) + ' <span class="mudo">' + cart.posicoes.length + "</span></h2>" +
        '<a href="#cart-novo" class="botao botao-p" data-acao="ir-form">+ ' + esc(L("Lançamento", "Entry")) + "</a></div>" +
        (cart.posicoes.length ? '<div class="tabela-wrap cart-tabela"><table><thead><tr>' +
          "<th>" + esc(L("Ativo", "Asset")) + "</th><th>" + esc(L("Quantidade", "Quantity")) + "</th><th>" + esc(L("Preço médio", "Avg. cost")) + "</th><th>" + esc(L("Cotação", "Price")) + "</th>" +
          "<th>" + esc(L("Valor", "Value")) + "</th><th>" + esc(L("Valorização", "Price gain")) + "</th><th>" + esc(L("Proventos", "Payouts")) + "</th><th>" + esc(L("Resultado", "Result")) + "</th><th>" + esc(L("Peso", "Weight")) + "</th>" +
          "</tr></thead><tbody>" + cart.posicoes.map(linhaPosicao).join("") + "</tbody></table></div>" :
          '<p class="mudo">' + esc(L("Nenhuma posição aberta até o último fechamento.", "No open positions as of the last close.")) + "</p>") +
        "</section>";
      html += '<section class="cartao" id="cart-acao"></section>';
      if (cart.encerradas.length) {
        html += '<section class="cartao cart-encerradas"><h2>' + esc(L("Posições encerradas", "Closed positions")) + "</h2>" +
          '<div class="tabela-wrap cart-tabela"><table><thead><tr><th>' + esc(L("Ativo", "Asset")) + "</th><th>" + esc(L("Comprado", "Bought")) + "</th><th>" + esc(temT ? L("Vendido e resgatado", "Sold and redeemed") : L("Vendido", "Sold")) + "</th><th>" + esc(L("Proventos", "Payouts")) + "</th><th>" + esc(L("Resultado", "Result")) + "</th></tr></thead><tbody>" +
          cart.encerradas.map(function (p) {
            return '<tr tabindex="0" data-sel="' + esc(p.t) + '"' + (p.t === ui.sel ? ' class="sel"' : "") + "><td>" + tkHtml(p.t) + "</td>" +
              '<td class="num">' + din(p.comprado) + '</td><td class="num">' + din(p.vendido) + '</td><td class="num">' + din(p.semCambioProvento || estado.series[p.t]?.catalogo ? null : p.proventosRecebidos + p.aReceber) + "</td>" +
              '<td class="num ' + classe(p.resultado) + '">' + sinal(p.resultado, din) + "</td></tr>";
          }).join("") + "</tbody></table></div></section>";
      }
      c.innerHTML = html;
      desenharAcao();
    }
    function linhaPosicao(p) {
      if (p.semHistorico) {
        return '<tr data-sel="' + esc(p.t) + '" tabindex="0"><td>' + tkHtml(p.t) + '</td><td class="num">' + qtd(p.qtd) +
          '</td><td class="num">' + din(p.pm) + '</td><td colspan="6">' +
          esc(L("Sem preço · custo ", "Unpriced · cost ") + din(p.custo)) + "</td></tr>";
      }
      return '<tr data-sel="' + esc(p.t) + '"' + (p.t === ui.sel ? ' class="sel"' : "") + ' tabindex="0"><td>' + tkHtml(p.t) + "</td>" +
        '<td class="num">' + qtd(p.qtd) + '</td><td class="num">' + din(p.pm) + '</td><td class="num">' + (p.preco == null ? "–" : din(p.preco)) + '</td><td class="num">' + din(p.valor) + "</td>" +
        '<td class="num ' + classe(p.valorizacao) + '">' + sinal(p.valorizacao, din) + '<small class="cart-sub">' + pct(p.valorizacaoPct) + "</small></td>" +
        '<td class="num">' + din(p.semCambioProvento || estado.series[p.t]?.catalogo ? null : p.proventosRecebidos + p.aReceber) + '</td><td class="num ' + classe(p.resultado) + '">' + sinal(p.resultado, din) + "</td>" +
        '<td class="num">' + (p.peso == null ? "–" : X.pct(p.peso, 1)) + "</td></tr>";
    }
    function avisosHtml() {
      var av = estado.carteira.avisos;
      if (!av.length) return "";
      return '<ul class="cart-avisos">' + av.map(function (a) {
        var nome = rotulo(a.t);
        if (a.tipo === "venda_maior") return "<li>" + esc(L("Venda de " + qtd(a.quantidade) + " " + nome + " em " + X.data(a.data) + " maior que a posição (" + qtd(a.posicao) + "): confira os lançamentos; a conta usa só o que havia.",
          "Sale of " + qtd(a.quantidade) + " " + nome + " on " + X.data(a.data) + " is larger than the position (" + qtd(a.posicao) + "): check your entries; the calculation uses only what you held.")) + "</li>";
        if (a.tipo === "depois_do_vencimento") return "<li>" + esc(L("Lançamento de " + nome + " em " + X.data(a.data) + ", no vencimento do título ou depois: fica de fora da conta.",
          "Entry for " + nome + " on " + X.data(a.data) + ", on or after the bond's maturity: left out of the calculation.")) + "</li>";
        if (a.tipo === "pagamento_sem_ptax") return "<li>" + esc(nome + L(" · Falta PTAX na data de pagamento de ", " · No PTAX on the payout date of ") + X.data(a.data) +
          L(". O total em dólares que inclui esse pagamento fica indisponível. A cota usa a data ex.", ". Totals including this payment are unavailable in USD. Returns use the ex-date.")) + "</li>";
        if (a.tipo === "antes_do_historico") return "<li>" + esc(nome + L(" tem operações anteriores à série que começa em ", " has entries before the series starts on ") + X.data(a.data) + ".") + "</li>";
        if (a.tipo === "pendente") return "<li>" + esc(nome + L(" tem lançamentos depois do último preço. Aguardando novo fechamento.", " has entries after its last quote. Waiting for a new close.")) + "</li>";
        if (a.tipo === "soPreco") return "<li>"+esc(nome+L(" · Só preço. Confira proventos, grupamentos e desdobramentos antes de usar o resultado parcial."," · Price only. Check payouts and share splits before using partial results."))+"</li>";
        if (a.tipo === "historicoEncerrado") return "<li>"+esc(nome+L(" · Série encerrada. Valor pelo último preço de "," · Discontinued series. Valued at the last price on ")+X.data(a.data)+L(". Confira a posição na B3.",". Check holdings with B3."))+"</li>";
        if (a.tipo === "defasado") return "<li>" + esc(nome + L(" usa a última cotação disponível de ", " uses the last available price from ") + X.data(a.data) + ".") + "</li>";
        if (a.tipo === "sem_historico") return "<li>" + esc(CONHECIDOS[a.t] || ehTitulo(a.t) ?
          L("Não foi possível carregar o histórico de ", "Could not load history for ") + nome + L(". Tente novamente.", ". Please retry.") :
          nome + L(" está fora da cobertura atual. Sem retorno total.", " is outside current coverage. Total return unavailable.")) + "</li>";
        return "";
      }).filter(function (li,i,lista) { return lista.indexOf(li) === i; }).join("") + "</ul>";
    }

    // gráfico da ação escolhida: cotação com as compras e vendas
    var graficoIndividual;
    function desenharAcao() {
      if (graficoIndividual) {
        vivos = vivos.filter(g => g !== graficoIndividual);
        graficoIndividual.remove();
        graficoIndividual = null;
      }
      var c = el("cart-acao"), cart = estado.carteira;
      if (!c) return;
      var todas = cart.posicoes.concat(cart.encerradas), p = todas.filter(function (y) { return y.t === ui.sel; })[0] || todas[0];
      if (!p) { c.hidden = true; return; }
      ui.sel = p.t;
      Array.prototype.forEach.call(app.querySelectorAll("tr[data-sel]"), function (tr) { tr.classList.toggle("sel", tr.getAttribute("data-sel") === p.t); });
      var s = estado.series[p.t], tit = ehTitulo(p.t);
      c.innerHTML = '<div class="cart-titulo"><h2>' + esc(rotulo(p.t)) + ' <span class="mudo">' + esc(nomeDe(p.t)) + "</span></h2>" +
        '<div class="seg" role="group" aria-label="' + esc(L("Período", "Period")) + '"><button type="button" data-desde="compra" aria-pressed="' + (ui.desde === "compra") + '">' + esc(L("Desde a compra", "Since purchase")) + "</button>" +
        '<button type="button" data-desde="tudo" aria-pressed="' + (ui.desde === "tudo") + '">' + esc(L("Tudo", "All")) + "</button></div></div>" +
        '<p class="mudo sim-sub">' + esc(tit ?
          L("Preço de venda de cada dia: o que o Tesouro paga para recomprar o título. Nos títulos com juros ou parcelas, o preço cai no dia do pagamento. ▲ compra e ▼ venda, com a quantidade; a linha tracejada é o preço médio.",
            "Each day's sell price: what the Tesouro pays to buy the bond back. On bonds with coupons or installments, the price drops on the payment day. ▲ buy and ▼ sell, with the quantity; the dashed line is your average cost.") :
          L("Cotação diária ajustada por desdobramentos e grupamentos (na base de ações de hoje). ▲ compra e ▼ venda, com a quantidade; a linha tracejada é o preço médio.",
            "Daily price adjusted for splits and reverse splits (in today's share basis). ▲ buy and ▼ sell, with the number of shares; the dashed line is your average cost.")) + "</p>" +
        '<div class="grafico-lwc cart-grafico" id="cart-graf-acao"></div>' +
        '<div class="cart-detalhe">' + (s && s.titulo ? detalheTitulo(p) : detalheAcao(p)) + "</div>";
      if (!s) { el("cart-graf-acao").innerHTML = '<p class="mudo">' + esc(tit ? L("Não deu para carregar os preços deste título.", "Couldn't load this bond's prices.") : L("Sem histórico de cotações desta ação no site.", "No price history for this stock on the site.")) + "</p>"; return; }
      var quadro = el("cart-graf-acao");
      carregarLwc().then(function (LC) {
        if (quadro.isConnected) graficoIndividual = graficoAcao(LC, quadro, p, s);
      }, function () { quadro.innerHTML = '<p class="mudo">' + esc(L("Não deu para carregar o gráfico.", "Couldn't load the chart.")) + "</p>"; });
    }
    function detalheAcao(p) {
      var linhas = [];
      p.eventos.forEach(function (ev) { linhas.push({ d: ev.data, html: "<span>" + esc(nomeEvento(ev)) + '</span><span class="mudo">' + esc(L("quantidade ajustada", "shares adjusted")) + "</span>" }); });
      p.proventos.forEach(function (x) {
        linhas.push({ d: x.com, html: "<span>" + esc(nomeProvento(x.tipo)) + " · " + esc(qtd(x.quantidade)) + (fundos[p.t]?L(" cotas × "," units × "):L(" ações × ", " shares × ")) + esc(reais(x.porAcao)) + "</span>" +
          '<span class="num">' + din(x.liquido) + (x.ir > 0.005 ? ' <small class="mudo">' + esc(L("líquido", "net")) + "</small>" : "") + "</span>" +
          '<span class="mudo">' + esc(window.RealTermsAgendaCarteira.dataIncerta(estado.series[p.t],x) ? L("data a conferir ","unverified date ")+X.data(x.pag) : x.pago ? L("pago em ", "paid on ") + X.data(x.pag) : x.pag ? L("a receber em ", "to be paid on ") + X.data(x.pag) : L("a receber", "to be paid")) + "</span>" });
      });
      p.vendas.forEach(function (v) {
        linhas.push({ d: v.data, html: "<span>" + esc(L("Venda de ", "Sale of ") + qtd(v.quantidade)) + '</span><span class="num ' + classe(v.resultado) + '">' + sinal(v.resultado, din) + '</span><span class="mudo">' + esc(L("lucro pelo preço médio", "gain at average cost")) + "</span>" });
      });
      if (!linhas.length) return "";
      linhas.sort(function (a, b) { return a.d < b.d ? 1 : a.d > b.d ? -1 : 0; });
      return "<h3>" + esc(L("Eventos, vendas e proventos", "Corporate events, sales and payouts")) + "</h3><ul class=\"cart-eventos\">" +
        linhas.map(function (l) { return '<li><span class="num mudo">' + esc(X.data(l.d)) + "</span>" + l.html + "</li>"; }).join("") + "</ul>";
    }
    // título: quanto sobraria vendendo hoje e o que ele pagou (juros, parcelas, vendas e o vencimento), já líquido
    function detalheTitulo(p) {
      var html = "", linhas = [], vezes = function (n, v) { return qtd(n) + " " + unidades(p.t, n) + " × " + reais(v); };
      if (p.hoje) {
        html += "<h3>" + esc(L("Se vender hoje", "If you sell today")) + '</h3><p class="cart-hoje">' + esc(
          L("Pelo preço de venda de ", "At the sell price of ") + X.data(p.dataPreco) + ": " + din(p.hoje.bruto) + L(" brutos, menos ", " gross, minus ") +
          (p.hoje.custodia > 0.005 ? din(p.hoje.custodia) + L(" de custódia e ", " custody and ") : "") + din(p.hoje.ir) + L(" de IR e IOF = ", " tax and IOF = ")) +
          "<b>" + esc(din(p.hoje.liquido)) + "</b>" + esc(L(" líquidos.", " net.")) + "</p>";
      }
      p.proventos.forEach(function (x) {
        linhas.push({ d: x.pag, html: "<span>" + esc(L("Juros · ", "Coupon · ") + vezes(x.quantidade, x.porAcao)) + "</span>" +
          '<span class="num">' + din(x.liquido) + ' <small class="mudo">' + esc(L("líquido", "net")) + "</small></span>" +
          '<span class="mudo">' + esc(L("IR ", "tax ") + din(x.ir) + (x.custodia > 0.005 ? L(" · custódia ", " · custody ") + din(x.custodia) : "")) + "</span>" });
      });
      p.vendas.forEach(function (v) {
        var nome = v.tipo === "venda" ? L("Venda de ", "Sale of ") + qtd(v.quantidade) :
          (v.tipo === "amortizacao" ? L("Parcela · ", "Installment · ") : L("Vencimento · ", "Maturity · ")) + vezes(v.quantidade, v.porTitulo);
        linhas.push({ d: v.data, html: "<span>" + esc(nome) + "</span>" +
          '<span class="num">' + din(v.receita) + ' <small class="mudo">' + esc(L("líquido", "net")) + "</small></span>" +
          '<span class="mudo">' + esc(L("ganho ", "gain ") + sinal(v.resultado, din) + (v.ir > 0.005 ? L(" · IR ", " · tax ") + din(v.ir) : "")) + "</span>" });
      });
      if (linhas.length) {
        linhas.sort(function (a, b) { return a.d < b.d ? 1 : a.d > b.d ? -1 : 0; });
        html += "<h3>" + esc(L("Juros, parcelas, vendas e vencimento", "Coupons, installments, sales and maturity")) + "</h3><ul class=\"cart-eventos cart-eventos-tt\">" +
          linhas.map(function (l) { return '<li><span class="num mudo">' + esc(X.data(l.d)) + "</span>" + l.html + "</li>"; }).join("") + "</ul>";
      }
      return html;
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
      var G = window.RealTermsGraficos, dd = !s.fii && G && G.diario ? G.diario(p.t) : null;
      var datas = dd ? dd.datas : s.datas, vals = dd ? dd.aj : s.precos, fx = estado.fx;
      var ini = ui.desde === "tudo" ? "" : iso(Date.parse(p.inicio) - 92 * 864e5);
      var pts = [];
      for (var i = 0; i < datas.length; i++) if (datas[i] >= ini) {
        var taxa = fx(datas[i]);
        if (taxa > 0) pts.push({ time: datas[i], value: vals[i] / taxa });
      }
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
      quadro.ondblclick = tudo;
      var dicaEl = document.getElementById("dica");
      chart.subscribeCrosshairMove(function (q) {
        if (!q.point || q.time === undefined) { dicaEl.hidden = true; return; }
        var dia = isoDe(q.time), v = q.seriesData.get(serie);
        var html = "<b>" + esc(X.data(dia)) + "</b>" + (v ? "<div><span>" + esc(rotulo(p.t)) + '</span><span class="num">' + din(v.value) + "</span></div>" : "");
        (porDia[dia] || []).forEach(function (m) {
          m.itens.forEach(function (x) {
            html += '<div><span><i style="--c:var(' + (x.tipo === "compra" ? "--pos" : "--neg") + ')"></i>' + esc(nomeTipo(x.tipo) + " " + qtd(x.quantidade)) + '</span><span class="num">' + esc(reais(x.preco)) + "</span></div>";
          });
        });
        dicaEl.innerHTML = html; dicaEl.hidden = false;
        posicionarDica(dicaEl, quadro, chart, q);
      });
      return chart;
    }

    // O painel usa uma única janela para indicadores, tabela e gráfico.
    function desenharEvolucao(c, d, indices, preferencias, cobertura) {
      if (!d || !d.datas.length) { c.hidden = true; return; }
      var atual, versaoGrafico = 0;
      function grafico(p, rent) {
        var pedido = ++versaoGrafico;
        if (atual) {
          vivos = vivos.filter(function(g) { return g !== atual; });
          atual.remove();
          atual = null;
        }
        if (!p) return;
        var quadro = c.querySelector("[data-graf-evolucao]"), legenda = c.querySelector("[data-leg-evolucao]");
        quadro.replaceChildren();
        legenda.replaceChildren();
        carregarLwc().then(function(LC) {
          if (pedido !== versaoGrafico || !quadro.isConnected) return;
          atual = graficoEvolucao(LC, quadro, legenda, p, rent);
        }, function() {
          if (pedido === versaoGrafico) quadro.textContent = L("Não deu para carregar o gráfico.", "Couldn't load the chart.");
        });
      }
      window.RealTermsDesempenho.montar(c, {X:X, d:d, indices:indices, usd:usd, ui:preferencias,
        grafico:grafico, din:din, pct:pct, sinal:sinal, classe:classe, cobertura:cobertura});
      return function () { grafico(null); };
    }
    function graficoEvolucao(LC, quadro, legenda, d, rent) {
      var percentual = function(v) { return v == null ? null : v * 100; };
      var linhas = rent ? [
        { nome:L("Carteira","Portfolio"), cor:"--c1", v:d.cotas.map(percentual) },
        { nome:d.sp ? (usd?"S&P 500 · US$":"S&P 500 · R$") : d.ibov ? (usd?"Ibovespa · US$":"Ibovespa · R$") : window.RealTermsReferencias.nomeCdi(usd,en), cor:"--c3", v:d.referencia.map(percentual) }
      ] : [
        { nome:L("Patrimônio","Value"), cor:"--c1", v:d.valor },
        { nome:d.saldoInicial?L("Base inicial","Initial value"):L("Custo","Cost"), cor:"--muted", v:d.custo, tracejada:true },
        { nome:L("Patrimônio com cobertura parcial","Value with partial coverage"), cor:"--muted", v:d.parcial||[], tracejada:true }
      ];
      linhas = linhas.filter(function(l) { return l.v.some(Number.isFinite); }).sort(function(a,b) {
        return (b.v.at(-1) ?? -Infinity) - (a.v.at(-1) ?? -Infinity);
      });
      var fmt = rent ? function (v) { return X.nf(1).format(v) + "%"; } : function (v) { return X.nf(0).format(v); };
      var chart = LC.createChart(quadro, opcoesGrafico(fmt));
      vivos.push(chart);
      var series = linhas.map(function (l) {
        var s = chart.addSeries(LC.LineSeries, { color: cor(l.cor), lineWidth: 2, lineStyle: l.tracejada ? 2 : 0, pointMarkersVisible:l.v.filter(Number.isFinite).length===1, priceScaleId: "left", priceLineVisible: false, lastValueVisible: false, crosshairMarkerRadius: 3, crosshairMarkerBorderWidth: 0 });
        var pts = [];
        l.v.forEach(function (v, k) { pts.push(Number.isFinite(v) ? {time:d.datas[k], value:v} : {time:d.datas[k]}); });
        s.setData(pts);
        return { s: s, l: l };
      });
      if (rent && series.length) series[0].s.createPriceLine({ price: 0, color: cor("--muted"), lineWidth: 1, lineStyle: 2, axisLabelVisible: false });
      chart.timeScale().fitContent();
      var tudo = function () { chart.timeScale().fitContent(); };
      chart.subscribeDblClick(tudo);
      quadro.ondblclick = tudo;
      var ult = function (v) { return v.findLast(Number.isFinite); };
      var fmtDica = rent ? function (v) { return v == null ? "–" : (v > 0 ? "+" : "") + X.nf(2).format(v) + "%"; } : din;
      legenda.innerHTML = linhas.map(function (l) {
        return '<span><i class="linha' + (l.tracejada ? " tracejada" : "") + '" style="--c:var(' + l.cor + ')"></i>' + esc(l.nome + " · " + fmtDica(ult(l.v))) + "</span>";
      }).join("");
      var dicaEl = document.getElementById("dica");
      chart.subscribeCrosshairMove(function (q) {
        if (!q.point || q.time === undefined) { dicaEl.hidden = true; return; }
        dicaEl.innerHTML = "<b>" + esc(X.data(isoDe(q.time))) + "</b>" + series.map(function (y) {
          var v = q.seriesData.get(y.s);
          return v && Number.isFinite(v.value) ? '<div><span><i style="--c:var(' + y.l.cor + ')"></i>' + esc(y.l.nome) + '</span><span class="num">' + fmtDica(v.value) + "</span></div>" : "";
        }).join("");
        dicaEl.hidden = false;
        posicionarDica(dicaEl, quadro, chart, q);
      });
      return chart;
    }

    // ------------------------------------------------------------ lista de lançamentos
    function desenharLista() {
      var c = el("cart-lista");
      if (!c || area!=="movimentacoes" || !estado.carteira) return;
      var avisos = {};
      estado.carteira.avisos.forEach(function (a) { if (a.id) avisos[a.id] = a; });
      var TITULO_AVISO = { venda_maior: L("Venda maior que a posição", "Sale larger than the position"),
        depois_do_vencimento: L("No vencimento do título ou depois: fica de fora da conta", "On or after the bond's maturity: left out of the calculation") };
      var lista = ordenar(estado.lista).reverse();
      c.hidden = false;
      c.innerHTML = '<div class="cart-titulo"><h2>' + esc(L("Lançamentos", "Entries")) + ' <span class="mudo">' + lista.length + "</span></h2>" +
        '<span class="cart-origem mudo">' + esc(estado.origem === "conta" ? L("na sua conta", "in your account") : L("neste navegador", "in this browser")) + "</span></div>" +
        (lista.length ? '<div class="tabela-wrap cart-tabela"><table><thead><tr><th>' + esc(L("Data", "Date")) + "</th><th class=\"esq\">" + esc(L("Tipo", "Type")) + "</th><th class=\"esq\">" + esc(L("Ativo", "Asset")) + "</th><th>" +
          esc(L("Quantidade", "Quantity")) + "</th><th>" + esc(L("Preço", "Price")) + "</th><th>" + esc(L("Custos", "Fees")) + "</th><th>" + esc(L("Total", "Total")) + "</th><th></th></tr></thead><tbody>" +
          lista.map(function (x) {
            var tot = x.quantidade * x.preco + (x.tipo === "compra" ? 1 : -1) * (x.custos || 0), av = avisos[x.id];
            return '<tr class="cart-lanc' + (av ? " alerta" : "") + '"' + (av ? ' title="' + esc(TITULO_AVISO[av.tipo] || "") + '"' : "") + ">" +
              '<td class="num">' + esc(X.data(x.data)) + '</td><td class="esq"><span class="cart-tipo ' + x.tipo + '">' + esc(nomeTipo(x.tipo)) + '</span></td><td class="esq"><b class="cart-tk' + (ehTitulo(x.ticker) ? " tt" : "") + '">' + esc(rotulo(x.ticker)) + "</b></td>" +
              '<td class="num">' + qtd(x.quantidade) + '</td><td class="num">' + reais(x.preco) + '</td><td class="num">' + (x.custos ? reais(x.custos) : "–") + '</td><td class="num">' + reais(tot) + "</td>" +
              '<td class="cart-botoes">' + (ui.confirmar === "apagar:" + x.id ?
                '<button type="button" class="link perigo" data-apagar-sim="' + esc(x.id) + '">' + esc(L("Confirmar", "Confirm")) + '</button> <button type="button" class="link" data-acao="nao">' + esc(L("Não", "No")) + "</button>" :
                '<button type="button" class="link" data-editar="' + esc(x.id) + '">' + esc(L("Editar", "Edit")) + '</button> <button type="button" class="link" data-apagar="' + esc(x.id) + '">' + esc(L("Apagar", "Delete")) + "</button>") + "</td></tr>";
          }).join("") + "</tbody></table></div>" : "") +
        '<div class="cart-arquivo">' +
        (lista.length ? '<button type="button" class="link" data-acao="exportar">' + esc(L("Exportar CSV", "Export CSV")) + "</button>" : "") +
        (lista.length ? (ui.confirmar === "tudo" ?
          '<button type="button" class="link perigo" data-acao="apagar-tudo-sim">' + esc(L("Confirmar: apagar todos os " + lista.length + " lançamentos de ativos e manter o caixa", "Confirm: delete all " + lista.length + " trades and keep the ledger")) + '</button> <button type="button" class="link" data-acao="nao">' + esc(L("Não", "No")) + "</button>" :
          '<button type="button" class="link perigo" data-acao="apagar-tudo">' + esc(L("Apagar compras e vendas", "Delete trades")) + "</button>") : "") +
        "</div>";
      // No celular, cada linha usa os mesmos títulos do cabeçalho da tabela.
      const rotulos=Array.from(c.querySelectorAll("th"),th=>th.textContent);
      for(const tr of c.querySelectorAll(".cart-lanc")){
        for(const i of [3,4,5,6]) tr.cells[i].dataset.campo=rotulos[i];
      }
    }

    function exportar() {
      var blob = new Blob(["﻿" + csv(estado.lista, en)], { type: "text/csv;charset=utf-8" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "carteira-realterms-" + hoje + ".csv";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    }
    var abrirPrevia,conferencia;
    function limparArquivo(){
      el("cart-arquivo").hidden=true;
      el("cart-arquivo").textContent="";
      el("cart-leitura").textContent="";
      el("cart-escolher").textContent=L("Escolher arquivo","Choose file");
      alternarPainel("importando",el("cart-csv"),false);
    }
    function ligarImportacao() {
      var destino = estado.origem === "conta" ? conta.usuario.id : "local";
      const dia=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo"}).format(new Date());
      const piloto=destino!=="local"&&dia>="2026-12-27"&&dia<="2027-01-25";
      abrirPrevia = window.RealTermsImportacao.ligar({
        pesquisa:piloto?async interesse=>{
          const r=await conta.sb.from("pesquisa_excel").insert({interesse});
          if(r.error && r.error.code!=="23505") throw r.error;
          return !r.error;
        }:null,
        limparArquivo,
        X:X, area:el("cart-previa"), entrada:el("cart-csv"), destino:destino, anterior:estado.lista,
        api:estado.api, limite:MAX_LANCAMENTOS, erros:ERROS, tipo:nomeTipo,reconciliar:comSaldoInicial,
        carregar:t => estado.series[t] || carregarSerie(t), validar:x => problema(x,CONHECIDOS,hoje),
        vigente:() => minha === rodada && raiz.isConnected && (conta.usuario?.id || "local") === destino,
        finalizar:function(texto,tipo) {
          esquecer();
          if (minha !== rodada || !raiz.isConnected || (conta.usuario?.id || "local") !== destino) return;
          ui.msg = {texto:texto,tipo:tipo};
          render(app);
          el("cart-msg").scrollIntoView({block:"center"});
        }
      });
      el("cart-csv").disabled = el("cart-escolher").disabled = false;
      const inp=el("cart-importar");
      inp.onchange=()=>{if(inp.files[0]) importar(inp.files[0]);inp.value="";};
      if(destino!=="local"){
        const b=document.createElement("button");
        b.className="link";b.type="button";
        b.textContent=L("Apagar minhas respostas à pesquisa Excel B3","Delete my B3 Excel survey responses");
        b.onclick=async()=>{
          if(conta.usuario?.id!==destino||!confirm(L("Apagar todas as respostas desta conta?","Delete all survey responses for this account?"))) return;
          b.disabled=true;
          try{
            const r=await conta.sb.from("pesquisa_excel").delete().eq("user_id",destino);
            if(r.error) throw r.error;
            b.textContent=L("Respostas apagadas","Responses deleted");
          }catch{b.disabled=false;mostrarMsg(L("Não foi possível confirmar a exclusão.","Could not confirm deletion."),"erro");}
        };
        el("cart-conta").append(b);
      }
    }
    let lendo=0;
    async function importar(arquivo) {
      if(!abrirPrevia?.cancelar()) return;
      alternarPainel("importando",el("cart-csv"),true);
      raiz.querySelector(".cart-central").after(el("cart-previa"));
      const pedido=++lendo;
      const aviso=el("cart-leitura");
      const arquivoAtual=el("cart-arquivo");
      arquivoAtual.hidden=false;
      arquivoAtual.textContent=arquivo.name;
      el("cart-escolher").textContent=L("Trocar arquivo","Change file");
      for(const id of ["cart-anual","cart-conciliar","cart-proventos-b3"]){
        el(id).oninput=null;
        el(id).hidden=true;el(id).replaceChildren();
      }
      aviso.textContent="";
      aviso.closest("section").scrollIntoView({block:"start"});
      if(/\.(pdf|ofx)$/i.test(arquivo.name)||arquivo.type==="application/pdf"){
        aviso.textContent=L("PDF e OFX servem para conferência. Veja o guia do seu banco ou escolha o Excel da B3 ou o CSV de operações.",
          "PDF and OFX files are for reference only. See your bank’s guide or choose a B3 Excel file or a trade CSV.");
        guiaBancos.open=true;
        guiaBancos.querySelector("summary")?.focus();
        return;
      }
      if(arquivo.size>8e6){aviso.textContent=L("Use um arquivo de até 8 MB.","Choose a file up to 8 MB.");return;}
      if(/\.xlsx$/i.test(arquivo.name)){
        aviso.textContent=L("Identificando relatório…","Identifying report…");
        const mensagens={
          anual:L("Confira os cabeçalhos e use o arquivo original de Posição ou Consolidado anual da B3.","Check the headers and use the original B3 holdings or annual statement."),
          subtotal:L("O total informado pela B3 não confere com a soma dos itens. Nenhum dado foi salvo.","A B3 subtotal does not match the sum of its items. Nothing saved."),
          resumo:L("Este é o resumo de negociações. Para importar, escolha o Excel detalhado da B3 com a coluna Data do Negócio e uma linha por operação. Nenhum lançamento foi salvo.","This is a trading summary. Choose the detailed B3 workbook with a Data do Negócio column and one row per trade. No trades were saved."),
          formula:L("Use o relatório original sem fórmulas.","Use the original report without formulas."),
          limite:L("Use até 8 MB e 5.000 linhas por aba.","Use up to 8 MB and 5,000 rows per sheet."),
          ambiguo:L("Confira se há relatórios misturados ou colunas repetidas. Use um relatório por arquivo.","Check for mixed reports or duplicate columns. Use one report per file."),
          valor:L("Há valor de operação ausente ou inválido.","Missing or invalid transaction amount."),
          data:L("Confira as datas do relatório e o último pregão disponível.","Check report dates and the latest available trading day."),
          duplicada:L("Mesmo ativo e conta repetidos. Confira a divisão da custódia.","Repeated asset and account. Check custody splits."),
          saldo:L("Confira os códigos e as quantidades da posição. Em bolsa, use quantidades inteiras.","Check holdings codes and quantities. Use whole units for listed assets."),
          lado:L("Não foi possível distinguir crédito e débito.","Could not identify credit or debit.")
        };
        try{
          const {tipo,dados}=await window.RealTermsExcel.ler(arquivo);
          if(minha!==rodada||pedido!==lendo) return;
          const relatorios={anual:L("Consolidado anual","Annual statement"),negociacao:L("Negociação","Trades"),posicao:L("Posição","Holdings"),movimentacao:L("Movimentação","Activity")};
          arquivoAtual.textContent=arquivo.name+" · B3 · "+relatorios[tipo];
          aviso.textContent=tipo==="movimentacao"?L("Somente conferência. Nenhum pagamento será adicionado.","Review only. No payments will be added."):
            L("Prévia. Nada foi salvo.","Preview. Nothing saved.");
          if(tipo==="negociacao") await abrirPrevia(dados,"B3 · "+relatorios[tipo]);
          else if(!conferencia?.vigente()) aviso.textContent=L("Reabra a carteira e tente novamente.","Reopen your portfolio and try again.");
          else if(tipo==="anual"||tipo==="posicao"&&dados.grupos){
            if(!conferencia[tipo])aviso.textContent=L("Armazenamento local indisponível. Confira o navegador.","Local storage unavailable. Check browser settings.");
            else window.RealTermsConsolidado.revisar(el("cart-anual"),{...conferencia,...conferencia[tipo]},dados);
          }
          else if(tipo==="posicao") window.RealTermsExcel.montar(el("cart-conciliar"),conferencia,dados);
          else window.RealTermsProventosB3.montar(el("cart-proventos-b3"),conferencia,dados);
        }catch(e){
          if(minha===rodada&&pedido===lendo) aviso.textContent=mensagens[e.message]||L("Não reconhecemos a planilha. Use o Excel original de Negociação, Posição ou Movimentação da B3.","Unrecognized workbook. Use a B3 Negociação, Posição or Movimentação export.");
        }
        return;
      }
      if(!/\.csv$/i.test(arquivo.name)&&!/^text\//.test(arquivo.type)){aviso.textContent=L("Escolha .xlsx ou CSV.","Choose .xlsx or CSV.");return;}
      var leitor = new FileReader();
      leitor.onerror = () => {if(minha===rodada && pedido===lendo) aviso.textContent=L("Não foi possível ler o CSV.","Could not read CSV.");};
      leitor.onload = function () {
        if (minha !== rodada || pedido!==lendo) return;
        var itens = lerCsv(leitor.result).itens;
        if(itens.length>MAX_LANCAMENTOS){aviso.textContent=ERROS.limite;return;}
        itens.forEach(it => {
          it.x.ticker=resolver(it.x.ticker);
          if(it.moeda&&it.moeda!=="BRL"){
            const real=it.moeda==="USD"&&mundo?.emReais(it.x,window.INDICES);
            if(real) it.x=real; else it.falha="moeda";
          }
        });
        if(!itens.length){aviso.textContent=L("Nenhuma operação encontrada. Confira o cabeçalho do CSV.","No trades found. Check the CSV header.");return;}
        abrirPrevia(itens,"CSV");
      };
      leitor.readAsText(arquivo);
    }
    function irCompra(ticker) {
      alternarPainel("lancando",botaoOperacao,true);
      ui.editando = null; ui.tipo = "compra";
      desenharForm();
      if (ticker) { el("cart-ticker").value = ticker; dica(); }
      el("cart-novo").scrollIntoView({block:"start"});
      el(ticker ? "cart-data" : "cart-ticker").focus({preventScroll:true});
    }

    // O exemplo só recebe uma série de preços públicos, sem tocar no armazenamento.
    var soltarExemplo, pedidoExemplo = 0;
    async function exemplo(restaurar) {
      var pedido = ++pedidoExemplo;
      var c = el("cart-exemplo"), b = raiz.querySelector('[data-acao="exemplo"]');
      c.hidden = !c.hidden;
      b.setAttribute("aria-expanded",String(!c.hidden));
      b.textContent = c.hidden ? L("Ver exemplo fictício","View fictional example") : L("Fechar exemplo","Close example");
      if (c.hidden) {
        painelExemplo = null;
        if (soltarExemplo) soltarExemplo();
        soltarExemplo = null;
        c.replaceChildren(); b.focus(); return;
      }
      painelExemplo = painelExemplo || {evolucao:"rentabilidade"};
      c.textContent = L("Carregando exemplo…","Loading example…");
      try {
        var r = await Promise.all([carregarSerie("PETR4"),carregarHist("_indices").catch(()=>null),carregarHist("_ibov").catch(()=>null),carregarHist("_sp500").catch(()=>null),carregarHist("_resultados").catch(()=>null)]);
        if (pedido !== pedidoExemplo || !c.isConnected || c.hidden) return;
        var s = r[0], k = Math.max(0,s.datas.length-253);
        var x = {ticker:s.t,tipo:"compra",quantidade:10,data:s.datas[k],preco:s.precos[k],custos:0};
        const unida=window.RealTermsCarteiraConsolidada;
        const ilustracao=unida.conferir({},[x],{PETR4:s},window.INDICES,usd,{
          hoje,classe:()=>"acoes",rotulo:t=>t,titulos:[],taxa:d=>mundo.taxa(window.INDICES,d)?.valor
        });
        const ex=ilustracao.calculo;
        c.innerHTML = "<h2>" + L("Exemplo fictício · 10 PETR4","Fictional example · 10 PETR4") + "</h2><p>" +
          L("Compra em ","Purchased on ") + X.data(x.data) + " · R$ " + X.nf(2).format(x.preco) +
          L(" por ação. Nada foi salvo."," per share. Nothing was saved.") + "</p>" +
          '<div class="cart-demo"></div><div class="cart-dia" hidden></div><div class="cart-renda"></div><div class="cart-dre"></div>' +
          '<button type="button" class="link" data-acao="exemplo">' + L("Descartar exemplo","Dismiss example") + "</button>";
        var demo = c.querySelector(".cart-demo");
        if (ex.semTaxa) demo.textContent = L("Sem PTAX. Consulte em R$.","PTAX unavailable. Switch to BRL.");
        else {
          if(area==="inicio"){
            unida.painel(demo,ilustracao,{X,din,sinal,pct,classe,area,hoje,usd,qtd,nomeProvento,
              anoSelecionado:painelExemplo.ano,selecionarAno:ano=>{painelExemplo.ano=ano;}});
            window.RealTermsFundamentos.montar(c.querySelector(".cart-dre"),{X,abertos:["PETR4"],preferencias:painelExemplo,exemplo:true});
          }else{
            desenharRenda(c.querySelector(".cart-renda"),ex.carteira,{PETR4:s},painelExemplo,ex.diaria.datas.at(-1));
            desenharPregao(c.querySelector(".cart-dia"),ex.diaria,ex.carteira.total.parcial,painelExemplo);
            soltarExemplo = desenharEvolucao(demo, ex.diaria, window.INDICES, painelExemplo, "");
          }
        }
        if (!restaurar) c.focus();
      } catch (_) {
        if (pedido === pedidoExemplo) c.textContent = L("Exemplo indisponível.","Example unavailable.");
      }
    }


    // ------------------------------------------------------------ eventos da página
    raiz.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-acao],[data-sel],[data-desde],[data-editar],[data-apagar],[data-apagar-sim],[data-grupo='modo-login'] button");
      if (!b || !raiz.contains(b)) return;
      var acao = b.getAttribute("data-acao");
      if (b.closest("[data-grupo='modo-login']")) { ui.login.modo = b.getAttribute("data-valor"); desenharConta(); ligarLogin(); return; }
      if (b.hasAttribute("data-sel") && !ev.target.closest("a,button")) {
        ui.sel = b.getAttribute("data-sel"); desenharAcao();
        el("cart-acao").scrollIntoView({ behavior: window.RealTermsPalco.rolagem(), block: "nearest" });
        return;
      }
      if (b.hasAttribute("data-desde")) { ui.desde = b.getAttribute("data-desde"); desenharAcao(); return; }
      if (b.hasAttribute("data-editar")) {
        alternarPainel("lancando",botaoOperacao,true);
        ui.editando = estado.lista.filter(function (x) { return x.id === b.getAttribute("data-editar"); })[0] || null;
        desenharForm(); el("cart-ticker").focus({preventScroll:true}); el("cart-novo").scrollIntoView({ behavior: window.RealTermsPalco.rolagem(), block: "start" });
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
      if (acao === "comprar") {
        if(raiz.classList.contains("lancando")) el("cart-ticker").focus();
        else irCompra(compraDireta);
        return;
      }
      if (acao === "csv") {
        if(b===el("cart-escolher")) el("cart-importar").click();
        else {
          alternarPainel("importando",el("cart-csv"),true);
          el("cart-central-titulo").focus({preventScroll:true});
          raiz.querySelector(".cart-central").scrollIntoView({block:"start",behavior:window.RealTermsPalco.rolagem()});
        }
        return;
      }
      if (acao === "fechar-importacao") {
        if(!abrirPrevia?.cancelar()) return;
        lendo++;
        for(const id of ["cart-anual","cart-conciliar","cart-proventos-b3"]){
          el(id).hidden=true;
          el(id).replaceChildren();
        }
        limparArquivo();
        el("cart-csv").focus();
        return;
      }
      if (acao === "exemplo") { exemplo(); return; }
      if (acao === "ir-form") { ev.preventDefault(); alternarPainel("lancando",botaoOperacao,true); el("cart-novo").scrollIntoView({ behavior: window.RealTermsPalco.rolagem(), block: "start" }); var t = el("cart-ticker"); if (t) t.focus({ preventScroll: true }); return; }
      if (acao === "nao") { ui.confirmar = ""; desenharLista(); desenharConta(); ligarLogin(); return; }
      if (acao === "cancelar-edicao") {
        ui.editando = null;
        if(compraDireta){
          history.replaceState(null,"",location.hash.replace(/\/compra(?=\?|$)/,""));
          compraDireta="";
        }
        alternarPainel("lancando",botaoOperacao,false);
        desenharForm();
        botaoOperacao.focus();
        return;
      }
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
      if (acao === "sair") { encerrar("saiu"); return; }
      if (acao === "segundo-fator" && conta.usuario) {
        b.disabled = true;
        const aviso = b.closest("details").querySelector('[role="alert"]');
        aviso.textContent = "";
        seguro.configurar(conta.sb,conta.fatores,L).then(alterou => {
          if (alterou) encerrar("alterada");
        }).catch(() => { aviso.textContent = L("Não foi possível configurar. Entre novamente e tente de novo.","Could not configure verification. Sign in again and retry."); })
          .finally(() => { b.disabled = false; });
        return;
      }
      if (acao === "limpar-dados") {
        const uid = conta.usuario?.id;
        const aviso = uid ? L("Apagar os saldos, posições e rendimentos locais desta conta? Dados que só existem aqui serão perdidos. As operações no servidor serão preservadas.",
          "Delete local balances, holdings and gains for this account? Data saved only here will be lost. Synced trades will be kept.") :
          L("Apagar a carteira sem login deste navegador, incluindo operações, saldos, caixa e estratégias? Esta ação é irreversível.",
            "Delete this browser’s signed-out portfolio, including trades, balances, cash and strategies? This cannot be undone.");
        if (!confirm(aviso)) return;
        try {
          seguro.limparDados(armazenamento(),uid);
          window.RealTermsImportacao?.limpar();
          esquecer(); render(app);
        } catch { mostrarMsg(mensagemErro(Error("armazenamento")), "erro"); }
        return;
      }
      if (acao === "migrar") {
        if (!abrirPrevia || estado.origem !== "conta") return;
        var locais = local.ler(), retrato = window.RealTermsImportacao.retrato;
        abrirPrevia(locais.map((x,k) => ({linha:k+1,x:limpo(x)})),L("Navegador","Browser"),
          () => retrato(local.ler()) === retrato(locais));
        return;
      }
      if (acao === "apagar-conta") { ui.confirmar = "conta"; desenharConta(); return; }
      if (acao === "apagar-conta-sim") {
        ui.confirmar = "";
        b.disabled = true;
        conta.sb.rpc("apagar_minha_conta").then(seguro.conferir).then(() => encerrar("excluida")).catch(e => {
          const msg = e.message === "login_recente_necessario" ?
            L("Saia e entre novamente. Confirme a exclusão nos primeiros 5 minutos.","Sign out and back in. Confirm deletion within 5 minutes.") :
            L("Não foi possível confirmar a exclusão. Confira sua conta.","Could not confirm deletion. Check your account.");
          b.textContent = msg;
          b.disabled = true;
          mostrarMsg(msg,"erro");
        });
        return;
      }
      if (acao === "descartar") { ui.confirmar = "descartar"; desenharConta(); return; }
      if (acao === "descartar-sim") { ui.confirmar = ""; local.apagarTudo().then(function () { estado.locais = 0; desenharConta(); }); return; }
      if (acao === "google") {
        if (!CONTA.google || !google || conta.autenticando || conta.usuario || b.closest("[hidden]")) return;
        conta.autenticando = true;
        b.disabled = true;
        erroLogin("");
        google.iniciar(CONTA).catch(function (e) {
          conta.autenticando = false;
          b.disabled = false;
          if (b.isConnected) erroLogin(avisoGoogle(e));
        });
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
      if (tr && ev.target===tr && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); ui.sel = tr.getAttribute("data-sel"); desenharAcao(); }
    });

    function erroLogin(t) { var e = el("cart-login-erro"); if (e) e.textContent = t; else mostrarMsg(t, "erro"); }
    function ligarLogin() {
      var f = el("cart-login");
      const opcao = f?.querySelector(".cart-google");
      if (opcao) google.disponivel(CONTA).then(ativo => {
        if (opcao.isConnected) opcao.hidden = !ativo;
      });
      if (f) f.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var email = el("cart-email").value.trim(), senha = el("cart-senha").value, criar = ui.login.modo === "criar";
        erroLogin("");
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { erroLogin(L("E-mail inválido.", "Invalid email.")); return; }
        if (!senha || (criar && senha.length < SENHA_MIN)) { erroLogin(criar ? L("A senha precisa de ao menos " + SENHA_MIN + " caracteres.", "The password needs at least " + SENHA_MIN + " characters.") : L("Escreva a senha.", "Type your password.")); return; }
        var botao = f.querySelector('button[type="submit"]');
        if (conta.autenticando) return;
        conta.autenticando = true;
        botao.disabled = true;
        iniciarConta().then(function (sb) {
          return criar ? sb.auth.signUp({ email: email, password: senha, options: { emailRedirectTo: location.origin + location.pathname + "#/carteira" } }) :
            sb.auth.signInWithPassword({ email: email, password: senha });
        }).then(async function (r) {
          if (r.error) throw r.error;
          if (criar && !r.data.session) {
            botao.disabled = false;
            ui.login.modo = "entrar";
            ui.msg = { texto: L("Conta criada. Abra o link que enviamos para " + email + " e depois entre aqui.", "Account created. Open the link we sent to " + email + ", then sign in here."), tipo: "ok" };
            render(app);
            return;
          }
          try {
            await validarEntrada(r.data.session, () => minha === rodada && f.isConnected, criar);
          } catch (e) {
            await seguro.sair(conta.sb);
            throw Error(e.message === "cancelado" ? L("Entrada cancelada.","Sign-in cancelled.") :
              L("Não foi possível validar a sessão. Verifique a conexão e entre de novo.","Could not validate session. Check your connection and sign in again."));
          }
        }).catch(function (e) { botao.disabled = false; erroLogin(mensagemErro(e)); })
          .finally(() => { conta.autenticando = false; });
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
      estado.api = a.api; estado.origem = a.tipo; estado.erroConta = a.erroConta;

      if (a.tipo === "conta") estado.locais = local.ler().length;
      if (a.erroConta) mostrarMsg(L("Não deu para falar com o servidor da conta; mostrando os lançamentos deste navegador.", "Couldn't reach the account server; showing the entries in this browser."), "erro");
      desenharConta(); ligarLogin();
      return transacoes();
    }).then(function (lista) {
      if (lista == null || minha !== rodada) return null;
      estado.lista = lista;
      var tks = {}, nada = function () { return null; };
      lista.forEach(function (x) { tks[x.ticker] = 1; });
      const adicionais=Object.keys(tks).filter(t=>CONHECIDOS[t]?.catalogo);
      var acoes = Object.keys(tks).filter(function (t) { return !ehTitulo(t) && !fundos[t] && !extras[t] && !CONHECIDOS[t]?.catalogo && CONHECIDOS[t]; }), titulos = Object.keys(tks).filter(ehTitulo);
      return Promise.all([carregarHist("_indices").catch(nada), listaTitulos, carregarHist("_ibov").catch(nada),carregarHist("_sp500").catch(nada),carregarHist("_resultados").catch(nada)]
        .concat(adicionais.map(t=>carregarSerie(t).catch(nada)))
        .concat(acoes.map(function (n) { return carregarHist(n).catch(nada); }))
        .concat(titulos.map(function (n) { return carregarTitulo(n).catch(nada); })));
    }).then(function (r) {
      if (r == null || minha !== rodada) return;
      estado.I = window.INDICES || null;
      estado.lista.forEach(function (x) {
        if (ehTitulo(x.ticker)) { if (window.TITULOS && window.TITULOS[x.ticker]) estado.series[x.ticker] = decodificarTitulo(window.TITULOS[x.ticker]); }
        else if (CONHECIDOS[x.ticker]?.externo) { if(mundo.cache[x.ticker]) estado.series[x.ticker]=mundo.cache[x.ticker]; }
        else if (CONHECIDOS[x.ticker]?.catalogo) { if(catalogo.cache[x.ticker]) estado.series[x.ticker]=catalogo.cache[x.ticker]; }
        else if (extras[x.ticker]) estado.series[x.ticker]=extras[x.ticker];
        else if (fundos[x.ticker]) estado.series[x.ticker]=fundos[x.ticker];
        else if (window.HIST && window.HIST[x.ticker]) estado.series[x.ticker] = decodificar(window.HIST[x.ticker]);
      });
      Object.assign(estado,consolidar(estado.lista,estado.series,estado.I,usd));
      estado.ultimoPregao = estado.diaria.datas.at(-1) || (window.DADOS && window.DADOS.cotacoes_em);
      catalogo?.montar(el("cart-catalogo"),TICKERS,X,irCompra);
      ligarImportacao();
      if(area!=="movimentacoes" && !ui.msg && !el("cart-msg").textContent) {
        el("cart-resumo").after(el("cart-previa"));
      }
      const uidCaixa = estado.origem === "conta" ? conta.usuario?.id : null;
      const painelCaixa = el("cart-caixa");
      if (window.RealTermsCaixa && !estado.erroConta && (estado.origem==="local" || uidCaixa)) {
        const fimCaixa = window.DADOS.cotacoes_em || estado.ultimoPregao;
        conferencia={X,lista:estado.lista,series:estado.series,conhecidos:CONHECIDOS,fim:fimCaixa,
          vigente:()=>minha===rodada && raiz.isConnected && (conta.usuario?.id||null)===uidCaixa};
        const patrimonio=document.createElement("div");
        patrimonio.className="patrimonio-local";
        el("cart-resumo").after(patrimonio);
        const contexto={...conferencia,uid:uidCaixa,area,hoje,carregar:carregarSerie,din,usd,I:estado.I,
          atualizar:(mensagem)=>{
            if(mensagem)ui.msg={texto:mensagem,tipo:"ok"};
            esquecer();render(app);
            if(mensagem)el("cart-msg").scrollIntoView({block:"center"});
          }};
        window.RealTermsPatrimonio?.montar(patrimonio,contexto);
        conferencia.anual=contexto.anual;
        conferencia.posicao=contexto.posicao;
        conferencia.oferecer=contexto.oferecer;
        conferencia.limparArquivo=limparArquivo;
        conferencia.fotoSalva=contexto.fotoSalva;
        estado.basePatrimonio=contexto.base;
        estado.complementos=contexto.complementos;
        estado.guardar=contexto.guardar;
        if(area==="desempenho") window.RealTermsCaixa.montar(painelCaixa,{X,uid:uidCaixa,sb:conta.sb,lista:estado.lista,
          series:estado.series,indices:estado.I,fim:fimCaixa,usd,exportar,consolidada:estado.complementos,
          vigente:()=>minha===rodada && raiz.isConnected && (conta.usuario?.id||null)===uidCaixa});
        painelCaixa.hidden=area!=="desempenho";
        if(area==="inicio"&&estado.lista.length&&!estado.semTaxa) window.RealTermsEstrategias?.montar(el("cart-estrategias"),{
          X,uid:uidCaixa,sb:conta.sb,cart:estado.carteira,usd,rotulo,
          vigente:()=>minha===rodada && raiz.isConnected && (conta.usuario?.id||null)===uidCaixa});
      }
      const vazia=!estado.complementos&&!estado.lista.length;
      raiz.classList.toggle("sem-ativos",vazia);
      if(vazia && area==="inicio") {
        el("cart-exemplo").after(el("cart-conta"));
        window.RealTermsAbertura.montar(entrada,X);
      }
      if(!vazia||compraDireta||area==="movimentacoes") painelExemplo=null;
      else if(painelExemplo) exemplo(true);
      if(!vazia&&area!=="movimentacoes"){
        const unida=window.RealTermsCarteiraConsolidada;
        const pr=el("cart-resumo");
        const classeAtivo=t=>{
          if(ehTitulo(t))return "tesouro";
          if(extras[t]?.etf)return "etf";
          if(fundos[t])return "fii";
          const g=CONHECIDOS[t]?.grupo;
          if(CONHECIDOS[t]?.externo)return g==="cripto"?"cripto":"exterior";
          return g==="acao"?"acoes":g||"acoes";
        };
        const op={
          hoje,lista:estado.lista,series:estado.series,conhecidos:CONHECIDOS,carregar:carregarSerie,I:estado.I,usd,
          titulos:window.TESOURO_TITULOS?.titulos||[],resolver,rotulo:t=>rotulo(t)+(nomeDe(t)?" · "+nomeDe(t):""),classe:classeAtivo,
          taxa:d=>mundo.taxa(estado.I,d)?.valor,
        };
        return unida.montar(estado.basePatrimonio||{},op).then(r=>{
          if(minha!==rodada||!pr.isConnected)return;
          if(r.calculo.semTaxa){
            pr.innerHTML='<section class="cartao">'+L("Falta PTAX para o período. Selecione R$ para ver os resultados.","Missing PTAX for the period. Choose BRL to see results.")+'</section>';
            desenharLista();
            return;
          }
          const anoSelecionado=ui.anoResultados;
          unida.painel(pr,r,{X,din,sinal,pct,classe,area,hoje,usd,qtd,nomeProvento,anoSelecionado,
            selecionarAno:ano=>{ui.anoResultados=ano;},
            guardar:estado.guardar,
            desempenho:(quadro,d)=>desenharEvolucao(quadro,d,estado.I,ui,""),
            grafico:(quadro,legenda,d)=>carregarLwc().then(LC=>{
              if(quadro.isConnected)graficoEvolucao(LC,quadro,legenda,d,false);
            }).catch(()=>{quadro.textContent=L("Não deu para carregar o gráfico.","Couldn't load the chart.");})});
          if(area==="inicio"){
            // A lista de empresas segue as posições consolidadas, inclusive as da B3.
            const abertos=r.posicoes.map(p=>p.t).filter(t=>Object.hasOwn(X.POR_TICKER,t));
            window.RealTermsFundamentos.montar(el("cart-dre"),{X,abertos,preferencias:ui});
            if(!estado.complementos){
              const detalhes=document.createElement("details");
              detalhes.className="cartao ren-extra";
              detalhes.innerHTML='<summary>'+L("Posições e histórico de operações","Holdings and trade history")+'</summary>';
              const bloco=document.createElement("div");
              detalhes.append(bloco);
              pr.append(detalhes);
              detalhes.ontoggle=()=>{
                if(detalhes.open&&!bloco.childElementCount)desenharDetalhes(bloco);
              };
              if(m&&!compraDireta)detalhes.open=true;
            }
          }else if(!estado.complementos){
            pr.insertAdjacentHTML("beforeend",'<section class="cartao cart-dia" id="cart-dia" hidden></section><section class="cartao cart-renda" id="cart-renda"></section>');
            desenharPregao(el("cart-dia"),estado.diaria,estado.carteira.total.parcial,ui);
            desenharRenda(el("cart-renda"),estado.carteira,estado.series,ui,estado.ultimoPregao);
          }
          if(compraDireta)irCompra(compraDireta);
        });
      }
      if (estado.semTaxa) {
        el("cart-resumo").innerHTML = '<section class="cartao"><p class="des-cobertura">' +
          esc(L("PTAX indisponível em ", "PTAX unavailable on ") + X.data(estado.semTaxa) +
              L(". Selecione R$ para consultar a carteira em reais. Os lançamentos estão preservados.",
                ". Select BRL to view your portfolio in reais. Your entries are safe.")) + "</p></section>";
        desenharLista();
        if (compraDireta) irCompra(compraDireta);
        return;
      }
      el("cart-resumo").replaceChildren();
      if(area==="movimentacoes") desenharLista();
      if(area==="inicio") window.RealTermsFundamentos.montar(el("cart-dre"),{X,abertos:[],preferencias:ui});
      if (compraDireta) irCompra(compraDireta);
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
    window.addEventListener("hashchange", function () { if (document.body.getAttribute("data-pagina") !== "carteira") { painelExemplo = null; limparGraficos(); rodada++; } });
    window.addEventListener("pagehide", () => {
      if (conta.usuario) document.body.hidden = true;
    });
    window.addEventListener("pageshow", ev => {
      if (ev.persisted && (document.body.hidden || conta.autenticando)) location.reload();
    });
  }

  window.RealTermsCarteira = {
    carregarHist, extrasCarteira, codigoAtual, fundosCarteira, carregarSerie: carregarSerie, carregarListaTitulos: carregarListaTitulos,
    render: render, transacoes: transacoes, marcadores: marcadores, ordenar: ordenar,
    // para os testes (tests/carteira_contas.js)
    decodificar: decodificar, posicao: posicao, quantidadeEm: quantidadeEm, calcular: calcular, consolidar: consolidar, diaria: diaria, impactos: impactos, anual: anual,
    ehTitulo: ehTitulo, decodificarTitulo: decodificarTitulo, posicaoTitulo: posicaoTitulo, totalSelic: totalSelic,
    problema: problema, csv: csv, lerCsv: lerCsv, lerNumero: lerNumero, dataValida: dataValida, cambio: cambio, cdiEm: cdiEm,
    local: local, remoto: remoto, conta: CONTA, supabaseJs: SUPABASE_JS, chaveSessao: CHAVE_SESSAO,
  };
  // app.js roteia antes deste arquivo carregar: se a página aberta já é a carteira, desenha agora
  if (typeof document !== "undefined" && document.body && document.body.getAttribute("data-pagina") === "carteira") render(document.getElementById("app"));
})();
