/* Real Terms — rendimentos, imóveis e avisos dos FIIs, para a aba FIIs (fiis.js).
 *
 * Lista: rendimento de 12 meses sobre o preço da lista, vacância, tipo do fundo e avisos.
 * Fundo: rendimentos desde o primeiro aviso estruturado no Fundos.NET, resultado contra rendimento por trimestre,
 * valor patrimonial por cota e cotistas mês a mês, o que o fundo tem (imóveis com vacância, inquilinos por setor,
 * CRIs, cotas de outros fundos) e a conferência dos rendimentos entre a B3 e o Fundos.NET.
 *
 * Dados: data/fiis_detalhes.js (window.FIIS_DET, com a página: os números da lista por fundo) e data/fiis/<TICKER>.js
 * (window.FII, só quando a página do fundo abre), de scripts/fiis_detalhes.py: ficha da B3, avisos de rendimento no
 * Fundos.NET e informes mensal e trimestral da CVM. Números como cada fundo informou, sem juízo sobre o fundo.
 * Não é recomendação de investimento. */
(function () {
  "use strict";

  var TIPOS = {
    imoveis: ["Imóveis (tijolo)", "Property (brick)"], recebiveis: ["Recebíveis (papel)", "Receivables (paper)"],
    fundos: ["Fundo de fundos", "Fund of funds"], hibrido: ["Híbrido", "Hybrid"],
  };
  var TIPOS_CURTOS = { imoveis: ["Imóveis", "Property"], recebiveis: ["Recebíveis", "Receivables"], fundos: ["Fundos", "Funds"], hibrido: ["Híbrido", "Hybrid"] };
  var IMOVEIS_RELEVANTES = 0.1;   // como em scripts/fiis_detalhes.py: vacância só com imóveis em pelo menos 10% do ativo
  // abaixo de 0,1% ao ano, a taxa informada à CVM costuma ser só a do administrador (a CVM 175 separa a de gestão)
  var TAXA_MINIMA = 0.001;

  // ---------------------------------------------------------------- dados

  /** os números de um fundo em data/fiis_detalhes.js, ou null */
  function det(t) { var D = typeof window !== "undefined" && window.FIIS_DET; return (D && D.fundos && D.fundos[t]) || null; }

  var promessas = {};
  /** data/fiis/<TICKER>.js, uma vez (tag script: funciona também abrindo o arquivo local) */
  function fundo(t) {
    if (window.FII && window.FII[t]) return Promise.resolve(window.FII[t]);
    var caminho = "data/fiis/" + t + ".js";
    if (!promessas[caminho]) {
      promessas[caminho] = new Promise(function (ok, falha) {
        var s = document.createElement("script");
        s.src = caminho + "?v=" + String((window.FIIS_DET || {}).gerado_em || "").replace(/\D/g, "");
        s.onload = function () { ok(window.FII && window.FII[t]); };
        s.onerror = function () { delete promessas[caminho]; falha(new Error(caminho)); };
        document.head.appendChild(s);
      });
    }
    return promessas[caminho];
  }

  // ---------------------------------------------------------------- contas

  function somaMeses(m, n) {
    var a = +m.slice(0, 4), b = +m.slice(5, 7) - 1 + n;
    var ano = a + Math.floor(b / 12), mes = ((b % 12) + 12) % 12 + 1;
    return ano + "-" + (mes < 10 ? "0" : "") + mes;
  }
  /** quantas cotas de hoje vale uma cota da data: desdobramentos e grupamentos cujo último dia "com" é a data ou
   *  depois (o mesmo de scripts/fiis_detalhes.py fator_depois) */
  function fatorDepois(ev, data) {
    var f = 1;
    (ev || []).forEach(function (e) { if (e.data >= data) f *= e.fator; });
    return f;
  }
  /** rendimentos e amortizações por mês da data-com, em R$ por cota de hoje: { 'aaaa-mm': { r, a } } */
  function porMes(rd, ev) {
    var out = {};
    (rd || []).forEach(function (x) {
      var m = x[0].slice(0, 7), o = out[m] || (out[m] = { r: 0, a: 0 });
      o[x[2] === "a" ? "a" : "r"] += x[1] / fatorDepois(ev, x[0]);
    });
    return out;
  }
  function mediana(arr) {
    var a = arr.filter(function (v) { return v != null && isFinite(v); }).sort(function (x, y) { return x - y; });
    if (!a.length) return null;
    var m = a.length >> 1;
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }
  /** DY de 12 meses: os rendimentos com data-com nos 12 meses ÷ o preço da lista (o mesmo da coluna Cota) */
  function dy12(d, preco) { return d && d.r12 != null && d.n12 && preco > 0 ? d.r12 / preco : null; }
  function temAviso(d, cod) { return !!(d && (d.avisos || []).some(function (a) { return a.cod === cod; })); }
  /** vacância para a lista, a ordem e os filtros: só com imóveis em pelo menos 10% do ativo, e sem a que parece
   *  ser a ocupação (fica com "?" e o aviso) */
  function vacLista(d) {
    if (!d || d.vac == null) return null;
    if (d.comp && d.comp[0] < IMOVEIS_RELEVANTES) return null;
    return temAviso(d, "vacancia_parece_ocupacao") ? null : d.vac;
  }
  /** inadimplência acima de 100% não é percentual possível: fica de fora */
  function inad(d) { return d.inad != null && d.inad <= 1 ? d.inad : null; }
  function tipos() { return Object.keys(TIPOS); }

  // ---------------------------------------------------------------- formatos

  function F() {
    var X = window.RealTerms, L = X.L, nf = X.nf;
    var reais = function (v, casas) { return v == null || !isFinite(v) ? "–" : "R$ " + nf(casas == null ? 2 : casas).format(v); };
    var grande = function (v) {
      if (v == null || !isFinite(v)) return "–";
      var a = Math.abs(v), suf = L([" tri", " bi", " mi", " mil"], [" tn", " bn", " M", " k"]), s, k;
      if (a >= 1e12) { s = v / 1e12; k = 0; } else if (a >= 1e9) { s = v / 1e9; k = 1; } else if (a >= 1e6) { s = v / 1e6; k = 2; } else if (a >= 1e3) { s = v / 1e3; k = 3; } else return "R$ " + nf(0).format(v);
      return "R$ " + nf(Math.abs(s) >= 100 ? 0 : Math.abs(s) >= 10 ? 1 : 2).format(s) + suf[k];
    };
    var qtd = function (v) {
      if (v == null || !isFinite(v)) return "–";
      return v >= 1e6 ? nf(2).format(v / 1e6) + L(" mi", " M") : v >= 1e3 ? nf(1).format(v / 1e3) + L(" mil", " k") : nf(0).format(v);
    };
    var pct = function (v, c) { return v == null || !isFinite(v) ? "–" : X.pct(v, c == null ? 1 : c); };
    var mesTxt = function (m) {
      if (!m) return "–";
      var nomes = L(["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"], ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);
      return nomes[+m.slice(5, 7) - 1] + "/" + m.slice(2, 4);
    };
    var tipo = function (k) { return TIPOS[k] ? L(TIPOS[k][0], TIPOS[k][1]) : "–"; };
    var tipoCurto = function (k) { return TIPOS_CURTOS[k] ? L(TIPOS_CURTOS[k][0], TIPOS_CURTOS[k][1]) : "–"; };
    return { X: X, L: L, esc: X.esc, nf: nf, reais: reais, grande: grande, qtd: qtd, pct: pct, mesTxt: mesTxt, tipo: tipo, tipoCurto: tipoCurto, data: X.data };
  }

  /** texto de cada aviso, sem juízo sobre o fundo */
  function textoAviso(a) {
    var o = F(), L = o.L, pct = o.pct, reais = o.reais;
    switch (a.cod) {
      case "sem_informe": return L("Não encontramos o informe deste fundo na CVM: rendimentos, vacância e composição ficam de fora.", "We could not find this fund's CVM filings: payouts, vacancy and holdings are left out.");
      case "vp_antigo": return L("O último informe mensal à CVM é de " + o.mesTxt(a.ref) + ": o valor patrimonial pode estar desatualizado.", "The latest monthly CVM filing is from " + o.mesTxt(a.ref) + ": book value may be out of date.");
      case "preco_metade_vp": return L("Preço abaixo da metade do valor patrimonial por cota. Os fatos relevantes do fundo ficam no Fundos.NET.", "Price below half the book value per unit. The fund's material facts are on Fundos.NET.");
      case "vacancia_alta": return L("Vacância de " + pct(a.v) + " pela área nos imóveis prontos para renda, como o fundo informou à CVM.", "Vacancy of " + pct(a.v) + " by area in completed rental properties, as the fund reported to CVM.");
      case "vacancia_parece_ocupacao": return L("A vacância informada à CVM (" + pct(a.v) + " pela área) parece ser a ocupação: os imóveis com esse número alto respondem por " + pct(a.v_rec) + " da receita do fundo, e imóvel vago não gera receita. Por isso a lista mostra \"?\". O relatório gerencial do fundo traz a vacância.",
        "The vacancy reported to CVM (" + pct(a.v) + " by area) looks like occupancy: the properties with that high figure account for " + pct(a.v_rec) + " of the fund's revenue, and vacant space earns no rent. That is why the list shows \"?\". The fund's management report has the vacancy.");
      case "inadimplencia_invalida": return L("A inadimplência informada à CVM (" + pct(a.v, 0) + ") não é um percentual possível e fica de fora.", "The default rate reported to CVM (" + pct(a.v, 0) + ") is not a possible percentage and is left out.");
      case "rendimento_acima_resultado": return L("Nos dois últimos trimestres do informe (até " + o.mesTxt(a.ref) + "), os rendimentos foram " + pct(a.v, 0) + " do resultado financeiro. Acima de 100%, o fundo distribuiu mais do que o resultado do período, em geral com resultado guardado de semestres anteriores; o relatório gerencial explica.",
        "In the last two quarters on file (through " + o.mesTxt(a.ref) + "), payouts were " + pct(a.v, 0) + " of cash earnings. Above 100%, the fund paid out more than the period's earnings, usually from earnings retained in earlier half-years; the management report explains.");
      case "sem_rendimento_recente": return L("Nenhum rendimento com data-com depois de " + o.mesTxt(a.desde) + " nos avisos da B3 e do Fundos.NET; antes, o fundo pagava quase todo mês. O DY de 12 meses ainda soma os pagamentos de antes. Os fatos relevantes do fundo ficam no Fundos.NET.",
        "No payout with a record date after " + o.mesTxt(a.desde) + " in B3's and Fundos.NET's notices; before that, the fund paid almost every month. The 12-month yield still adds up the earlier payouts. The fund's material facts are on Fundos.NET.");
      case "rendimento_fora_padrao": return L("O último rendimento (" + reais(a.v) + ", data-com " + o.data(a.com) + ") ficou acima de 1,5 vez a mediana dos 12 meses (" + reais(a.mediana) + "). Pode ser um pagamento que não se repete, como ganho na venda de imóvel.", "The latest payout (" + reais(a.v) + ", record date " + o.data(a.com) + ") was more than 1.5× the 12-month median (" + reais(a.mediana) + "). It may be a one-off, such as a gain on a property sale.");
      case "menos_100_cotistas": return L("Menos de 100 cotistas: a isenção de IR dos rendimentos para pessoa física exige pelo menos 100.", "Fewer than 100 unitholders: the income-tax exemption for individuals requires at least 100.");
      case "fontes_diferentes": return L((a.n === 1 ? "Em 1 rendimento" : "Em " + a.n + " rendimentos") + " dos últimos 12 meses, o valor da B3 difere do aviso do fundo no Fundos.NET. As contas usam o da B3.", (a.n === 1 ? "For 1 payout" : "For " + a.n + " payouts") + " in the last 12 months, B3's amount differs from the fund's notice on Fundos.NET. Figures use B3's.");
      default: return a.cod;
    }
  }

  // ---------------------------------------------------------------- lista (usado por fiis.js)

  /** selo "1 aviso" ao lado do código, com os textos no title */
  function selo(t) {
    var d = det(t), o = F(), L = o.L, avs = d ? (d.avisos || []).length : 0;
    if (!avs) return "";
    return ' <span class="selo fii-selo" title="' + o.esc(d.avisos.map(textoAviso).join("\n")) + '">' + (avs === 1 ? L("1 aviso", "1 note") : avs + L(" avisos", " notes")) + "</span>";
  }
  /** célula da vacância: número, "?" quando parece ser a ocupação, traço sem imóveis que pesem */
  function celulaVac(t) {
    var d = det(t), o = F(), v = vacLista(d);
    if (v != null) return o.pct(v);
    if (temAviso(d, "vacancia_parece_ocupacao")) {
      var a = d.avisos.filter(function (x) { return x.cod === "vacancia_parece_ocupacao"; })[0];
      return '<span class="fii-incerto" title="' + o.esc(textoAviso(a)) + '">?</span>';
    }
    return "–";
  }

  // ---------------------------------------------------------------- página do fundo

  /** acrescenta à página do fundo (fiis.js) os rendimentos, o que o fundo tem e a conferência; f é o registro de
   *  data/fiis.js (preço do último pregão) */
  function secoes(alvo, f) {
    var d = det(f.ticker);
    if (!alvo || !d) return Promise.resolve();
    var o = F(), L = o.L, esc = o.esc;
    alvo.innerHTML = cabecalho(o, f, d, null);
    if (d.sem_cvm) return Promise.resolve();
    return fundo(f.ticker).then(function (x) {
      if (x && document.body.contains(alvo)) desenhar(alvo, f, d, x);
    }).catch(function () {
      if (document.body.contains(alvo)) alvo.insertAdjacentHTML("beforeend", '<p class="mudo">' + esc(L("Não foi possível carregar o histórico de rendimentos deste fundo. Tente de novo mais tarde.", "Could not load this fund's payout history. Please try again later.")) + "</p>");
    });
  }

  function kpi(o, rot, val, sub, cls) {
    return '<div class="sim-kpi"><span class="sim-kpi-rot">' + o.esc(rot) + '</span><b class="' + (cls || "") + '">' + val + "</b>" + (sub ? "<small>" + sub + "</small>" : "") + "</div>";
  }

  function cabecalho(o, f, d, x) {
    var L = o.L, esc = o.esc, pct = o.pct, reais = o.reais, dy = dy12(d, f.preco);
    var html = '<section class="cartao sim-bloco"><h2>' + esc(L("Rendimentos e o fundo", "Payouts and the fund")) + "</h2>";
    if (!d.sem_cvm) {
      html += '<div class="sim-kpis">' +
        kpi(o, L("DY de 12 meses", "12-month yield"), pct(dy), esc(d.r12 != null ? reais(d.r12) + L(" por cota em " + d.n12 + " rendimentos, de ", " per unit in " + d.n12 + " payouts, ") + o.mesTxt(d.jan12 && d.jan12[0]) + L(" a ", " to ") + o.mesTxt(d.jan12 && d.jan12[1]) : "")) +
        kpi(o, L("Último rendimento", "Latest payout"), d.ult ? reais(d.ult[1], d.ult[1] < 1 ? 3 : 2) : "–", d.ult ? esc(L("data-com ", "record date ") + o.data(d.ult[0]) + (d.ult[3] ? L(", pago em ", ", paid ") + o.data(d.ult[3]) : "")) : "") +
        kpi(o, L("Tipo", "Type"), esc(o.tipo(d.tipo)), esc(L("pelo que tem no informe de ", "by holdings in the filing for ") + o.mesTxt(d.ref))) +
        kpi(o, L("Patrimônio", "Net assets"), o.grande(d.pl), esc(d.cotistas != null ? o.qtd(d.cotistas) + L(" cotistas", " unitholders") : "")) +
        kpi(o, L("Taxa de administração", "Administration fee"), d.tx_adm != null && d.tx_adm >= TAXA_MINIMA ? pct(d.tx_adm, 2) : "–",
          esc(d.tx_adm != null && d.tx_adm < TAXA_MINIMA
            ? L("o fundo informa à CVM " + pct(d.tx_adm, 2) + " ao ano, o que pode ser só a parte do administrador; a taxa completa está no regulamento",
                "the fund reports " + pct(d.tx_adm, 2) + " a year to CVM, which may be the administrator's share only; the full fee is in the bylaws")
            : L("ao ano, média dos últimos 12 meses informados à CVM", "a year, average of the latest 12 months reported to CVM"))) +
        (d.peso != null ? kpi(o, L("Peso no IFIX", "IFIX weight"), pct(d.peso / 100, 2), esc(L("carteira teórica de ", "theoretical portfolio for ") + o.data((window.FIIS_DET || {}).ifix_em))) : "") +
        "</div>" +
        '<p class="mudo sim-sub">' + esc(L("DY de 12 meses: os rendimentos com data-com nos últimos 12 meses ÷ o preço de " + o.data(f.data) + ". É o que o fundo pagou, não o retorno total: o preço da cota também sobe e desce. Rendimentos de FII são isentos de IR para pessoa física quando as cotas são negociadas em bolsa, o fundo tem pelo menos 100 cotistas e a pessoa tem menos de 10% das cotas.",
          "12-month yield: payouts with record date in the last 12 months ÷ the price on " + o.data(f.data) + ". It is what the fund paid, not total return: the unit price also moves. FII payouts are tax-free for individuals when units trade on the exchange, the fund has at least 100 unitholders and the person holds under 10% of the units.")) +
        (o.X.estado && o.X.estado.moeda === "usd" ? esc(L(" Os valores desta parte ficam em reais, como pagos e informados.", " Amounts in this part stay in reais, as paid and reported.")) : "") + "</p>";
    }
    if ((d.avisos || []).length) {
      html += "<h3>" + esc(L("Para ler com atenção", "Worth a closer look")) + '</h3><ul class="sim-lista fii-avisos">' +
        d.avisos.map(function (a) { return "<li>" + esc(textoAviso(a)) + "</li>"; }).join("") + "</ul>";
    }
    if (x && x.fnet_url) html += '<p class="fii-links"><a href="' + esc(x.fnet_url) + '" target="_blank" rel="noopener">' + esc(L("Documentos do fundo no Fundos.NET", "Fund documents on Fundos.NET")) + "</a></p>";
    return html + "</section>";
  }

  function desenhar(alvo, f, d, x) {
    var o = F(), L = o.L, esc = o.esc, X = o.X, pct = o.pct, reais = o.reais, ev = x.ev || [];
    var html = cabecalho(o, f, d, x);

    // ------------------------------------------------------------ rendimentos
    var pm = porMes(x.rd, ev), meses = Object.keys(pm).sort();
    if (meses.length) {
      var porAno = {}, nAno = {};
      (x.rd || []).forEach(function (r) {
        if (r[2] !== "r") return;
        var a = r[0].slice(0, 4);
        porAno[a] = (porAno[a] || 0) + r[1] / fatorDepois(ev, r[0]);
        nAno[a] = (nAno[a] || 0) + 1;
      });
      html += '<section class="cartao sim-bloco"><h2>' + esc(L("Rendimentos por cota", "Payouts per unit")) + "</h2>" +
        '<p class="mudo sim-sub">' + esc(L("Por mês da data-com, em reais por cota" + (ev.length ? " de hoje (os valores antes de desdobramento ou grupamento foram divididos pelo fator)" : "") + ". Desde o primeiro aviso estruturado do fundo no Fundos.NET; os 12 meses mais recentes também na B3.",
          "By record-date month, in reais per unit" + (ev.length ? " on today's basis (amounts before a split or reverse split are divided by its factor)" : "") + ". From the fund's first structured notice on Fundos.NET; the latest 12 months also from B3.")) + "</p>" +
        '<div class="grafico sim-graf" id="fii-graf-rend"></div>' +
        '<div class="tabela-wrap"><table class="tabela-dem sim-tabela"><thead><tr><th>' + esc(L("Ano", "Year")) + "</th><th>" + esc(L("Rendimentos por cota", "Payouts per unit")) + "</th><th>" + esc(L("Quantos", "How many")) + "</th></tr></thead><tbody>" +
        Object.keys(porAno).sort().reverse().map(function (a) {
          return "<tr><td><b>" + a + '</b></td><td class="num">' + reais(porAno[a]) + '</td><td class="num">' + nAno[a] + "</td></tr>";
        }).join("") + "</tbody></table></div>";
      var fonteTxt = function (r) {
        return r[4] === "fb" ? L("B3 e Fundos.NET", "B3 and Fundos.NET") : r[4] === "b" ? "B3" : r[4] === "f" ? "Fundos.NET" :
          r[4] === "b!" ? L("B3 (Fundos.NET: ", "B3 (Fundos.NET: ") + reais(r[5], 4) + ")" : "–";
      };
      html += "<h3>" + esc(L("Os mais recentes", "Most recent")) + '</h3><div class="tabela-wrap"><table class="tabela-dem sim-tabela"><thead><tr><th>' + esc(L("Data-com", "Record date")) + "</th><th>" +
        esc(L("Pagamento", "Payment")) + "</th><th>" + esc(L("Valor por cota", "Per unit")) + "</th><th>" + esc(L("Tipo", "Kind")) + '</th><th class="esq">' + esc(L("Fonte", "Source")) + "</th></tr></thead><tbody>" +
        (x.rd || []).slice(-13).reverse().map(function (r) {
          var fa = fatorDepois(ev, r[0]);
          return "<tr><td><b>" + o.data(r[0]) + '</b></td><td class="num">' + o.data(r[3]) + '</td><td class="num">' + reais(r[1], 4) +
            (fa !== 1 ? '<br><small class="mudo">' + reais(r[1] / fa, 4) + L(" na cota de hoje", " on today's basis") + "</small>" : "") + "</td><td>" +
            esc(r[2] === "a" ? L("amortização", "capital return") : L("rendimento", "income")) + '</td><td class="esq">' + esc(fonteTxt(r)) + "</td></tr>";
        }).join("") + "</tbody></table></div>";
      if (ev.length) {
        html += '<p class="mudo sim-sub" style="margin-top:10px">' + esc(L("Desdobramentos e grupamentos da cota: ", "Unit splits and reverse splits: ")) +
          ev.map(function (e) {
            var n = e.fator >= 1 ? e.fator : 1 / e.fator, casas = Math.abs(n - Math.round(n)) < 1e-6 ? 0 : 2;
            return esc(o.data(e.data) + " (" + (e.fator >= 1 ? L("cada cota virou ", "each unit became ") + o.nf(casas).format(n) : L("cada ", "every ") + o.nf(casas).format(n) + L(" cotas viraram 1", " units became 1")) +
              (e.fonte === "cvm" ? L("; a B3 não lista: visto no informe mensal à CVM, data aproximada", "; not listed by B3: seen in the monthly CVM filing, approximate date") : "") + ")");
          }).join("; ") + ".</p>";
      }
      html += "</section>";
    }

    // ------------------------------------------------------------ resultado × rendimento por trimestre
    var qs = (x.q || []).filter(function (q) { return q[4] != null || q[5]; }).slice(-8);
    if (qs.length) {
      html += '<section class="cartao sim-bloco"><h2>' + esc(L("Resultado e rendimentos por trimestre", "Earnings and payouts by quarter")) + "</h2>" +
        '<p class="mudo sim-sub">' + esc(L("Resultado financeiro líquido do trimestre (o caixa que sobrou, como o fundo informa à CVM) e rendimentos com data-com nos três meses, os dois por cota de hoje. Quando o rendimento passa do resultado por muito tempo, sai de reservas ou de ganhos que não se repetem.",
          "Net cash earnings for the quarter (as the fund reports to CVM) and payouts with record date in those three months, both per unit on today's basis. When payouts exceed earnings for long, the difference comes from reserves or one-off gains.")) + "</p>" +
        (d.payout != null ? '<div class="sim-kpis">' + kpi(o, L("Rendimento ÷ resultado", "Payout ÷ earnings"), pct(d.payout, 0), esc(L("dois últimos trimestres, até ", "last two quarters, through ") + o.mesTxt(d.payout_ref))) + "</div>" : "") +
        '<div class="grafico sim-graf" id="fii-graf-tri"></div>' +
        '<div class="tabela-wrap"><table class="tabela-dem sim-tabela"><thead><tr><th>' + esc(L("Trimestre até", "Quarter to")) + "</th><th>" + esc(L("Resultado", "Earnings")) + "</th><th>" + esc(L("Resultado por cota", "Earnings per unit")) +
        "</th><th>" + esc(L("Rendimentos por cota", "Payouts per unit")) + "</th><th>" + esc(L("Declarado ÷ resultado, como informado", "Declared ÷ earnings, as reported")) + "</th></tr></thead><tbody>" +
        qs.slice().reverse().map(function (q) {
          return "<tr><td><b>" + o.mesTxt(q[0]) + '</b></td><td class="num">' + o.grande(q[1]) + '</td><td class="num">' + reais(q[4], 3) + '</td><td class="num">' + reais(q[5], 3) + '</td><td class="num">' + pct(q[3], 0) + "</td></tr>";
        }).join("") + "</tbody></table></div>" +
        '<p class="mudo sim-sub" style="margin-top:10px">' + esc(L("A última coluna é a do informe; no segundo trimestre de cada semestre, muitos fundos informam a soma do semestre.", "The last column is as filed; in the second quarter of each half-year, many funds report the half-year total.")) + "</p></section>";
    }

    // ------------------------------------------------------------ valor patrimonial e cotistas
    var M = x.m, temVp = !!(M && M.vp && M.vp.some(function (v) { return v != null; }));
    if (temVp) {
      html += '<section class="cartao sim-bloco"><h2>' + esc(L("Valor patrimonial por cota e cotistas", "Book value per unit and unitholders")) + "</h2>" +
        '<p class="mudo sim-sub">' + esc(L("No fim de cada mês, como o fundo informa à CVM" + (ev.length ? ", na cota de hoje" : "") + ". O valor patrimonial muda com a reavaliação dos imóveis, a marcação dos títulos e as emissões de cotas." + ((M.fora || []).length ? " Meses com valor fora da curva, provável erro no informe, ficam de fora: " + M.fora.map(o.mesTxt).join(", ") + "." : ""),
          "At each month end, as the fund reports to CVM" + (ev.length ? ", on today's unit basis" : "") + ". Book value moves with property appraisals, securities marked to market and unit issues." + ((M.fora || []).length ? " Months with an outlier value, likely a filing error, are left out: " + M.fora.map(o.mesTxt).join(", ") + "." : ""))) + "</p>" +
        '<div class="grafico sim-graf" id="fii-graf-vp"></div><div class="grafico sim-graf" id="fii-graf-cotistas"></div></section>';
    }

    // ------------------------------------------------------------ o que o fundo tem
    if (d.comp) {
      var partes = [[L("Imóveis", "Property"), d.comp[0], "var(--c1)"], [L("Recebíveis (CRI, LCI)", "Receivables (CRI, LCI)"), d.comp[1], "var(--c3)"],
        [L("Cotas de outros fundos", "Units of other funds"), d.comp[2], "var(--c4)"], [L("Caixa e liquidez", "Cash and liquid assets"), d.comp[3], "var(--muted)"]];
      html += '<section class="cartao sim-bloco"><h2>' + esc(L("O que o fundo tem", "What the fund owns")) + "</h2>" +
        '<p class="mudo sim-sub">' + esc(L("Pelo informe mensal de " + o.mesTxt(d.ref) + ", como parte do que está aplicado. Imóveis incluem terrenos e participações em empresas que só têm imóveis.", "From the " + o.mesTxt(d.ref) + " monthly filing, as a share of invested assets. Property includes land and stakes in property-only companies.")) + "</p>" +
        '<div class="fii-comp" role="img" aria-label="' + esc(partes.map(function (p) { return p[0] + " " + pct(p[1]); }).join(", ")) + '">' +
        partes.filter(function (p) { return p[1] > 0.004; }).map(function (p) { return '<i style="width:' + (p[1] * 100).toFixed(2) + "%;background:" + p[2] + '" title="' + esc(p[0] + " " + pct(p[1])) + '"></i>'; }).join("") + "</div>" +
        '<div class="legenda">' + partes.map(function (p) { return '<span><i style="--c:' + p[2] + '"></i>' + esc(p[0]) + " " + pct(p[1]) + "</span>"; }).join("") + "</div>";

      var im = x.imoveis;
      if (im && im.lista && im.lista.length) {
        var renda = im.lista.filter(function (r) { return /renda acabado/i.test(r[1] || ""); }).sort(function (a, b) { return (b[5] || 0) - (a[5] || 0); });
        var outrosIm = im.lista.length - renda.length, ocup = temAviso(d, "vacancia_parece_ocupacao");
        html += "<h3>" + esc(L("Imóveis", "Properties")) + "</h3>" +
          '<p class="mudo sim-sub">' + esc(L("Informe trimestral de " + o.data(im.ref) + ": " + renda.length + " imóveis prontos para renda" + (outrosIm ? " e " + outrosIm + " para venda ou em obras" : "") + ". Vacância pela área " + pct(d.vac) + "; pela receita " + pct(d.vac_rec) + (ocup ? " (como informada; parece ser a ocupação, veja o aviso acima)" : "") + "; inadimplência " + (inad(d) != null ? pct(inad(d)) : "–") + ".",
            "Quarterly filing of " + o.data(im.ref) + ": " + renda.length + " completed rental properties" + (outrosIm ? " and " + outrosIm + " for sale or under construction" : "") + ". Vacancy by area " + pct(d.vac) + "; by revenue " + pct(d.vac_rec) + (ocup ? " (as reported; it looks like occupancy, see the note above)" : "") + "; defaults " + (inad(d) != null ? pct(inad(d)) : "–") + ".")) + "</p>";
        if (renda.length) {
          html += '<div class="tabela-wrap"><table class="tabela-dem sim-tabela"><thead><tr><th>' + esc(L("Imóvel", "Property")) + "</th><th>" + esc(L("Área (m²)", "Area (m²)")) + "</th><th>" + esc(L(ocup ? "Vacância, como informada" : "Vacância", ocup ? "Vacancy, as reported" : "Vacancy")) + "</th><th>" +
            esc(L("Inadimplência", "Defaults")) + "</th><th>" + esc(L("Parte da receita do fundo", "Share of fund revenue")) + "</th></tr></thead><tbody>" +
            renda.slice(0, 25).map(function (r) {
              return "<tr><td>" + esc(r[0] || "–") + '</td><td class="num">' + (r[2] != null ? o.nf(0).format(r[2]) : "–") + '</td><td class="num">' + pct(r[3]) + '</td><td class="num">' + (r[4] != null && r[4] <= 1 ? pct(r[4]) : "–") + '</td><td class="num">' + pct(r[5]) + "</td></tr>";
            }).join("") + "</tbody></table></div>" +
            (renda.length > 25 ? '<p class="mudo sim-sub" style="margin-top:8px">' + esc(L("E mais " + (renda.length - 25) + " imóveis com parte menor da receita.", "Plus " + (renda.length - 25) + " more properties with a smaller share of revenue.")) + "</p>" : "");
        }
      }
      var iq = x.inquilinos;
      if (iq && iq.setores && iq.setores.length) {
        html += "<h3>" + esc(L("Inquilinos por setor", "Tenants by sector")) + "</h3>" +
          '<p class="mudo sim-sub">' + esc(L("Parte da receita do fundo por setor dos inquilinos, como o fundo informou (" + o.data(iq.ref) + "). " + iq.n + " inquilinos; o maior responde por " + pct(iq.maior) + " da receita.",
            "Share of fund revenue by tenant sector, as the fund reported (" + o.data(iq.ref) + "). " + iq.n + " tenants; the largest accounts for " + pct(iq.maior) + " of revenue.")) + "</p>" +
          '<div class="fii-barras">' + iq.setores.slice(0, 12).map(function (s) {
            return '<div class="fii-barra"><span>' + esc(s[0]) + '</span><i style="--w:' + Math.min(100, s[1] * 100).toFixed(1) + '%"></i><b class="num">' + pct(s[1]) + "</b></div>";
          }).join("") + "</div>";
      }
      var cr = x.credito;
      if (cr && cr.n) {
        html += "<h3>" + esc(L("Carteira de crédito", "Credit portfolio")) + "</h3>" +
          '<p class="mudo sim-sub">' + esc(L(cr.n + " títulos de crédito imobiliário (CRI, LCI e outros), " + o.grande(cr.total) + " no informe trimestral de " + o.data(cr.ref) + ". Os maiores:",
            cr.n + " real estate credit securities (CRI, LCI and others), " + o.grande(cr.total) + " in the quarterly filing of " + o.data(cr.ref) + ". The largest:")) + "</p>" +
          '<div class="tabela-wrap"><table class="tabela-dem sim-tabela"><thead><tr><th>' + esc(L("Emissor", "Issuer")) + "</th><th>" + esc(L("Tipo", "Type")) + "</th><th>" + esc(L("Valor", "Value")) + "</th><th>" + esc(L("Parte da carteira", "Share")) + "</th><th>" + esc(L("Vencimento", "Maturity")) + "</th></tr></thead><tbody>" +
          cr.lista.map(function (c) {
            return "<tr><td>" + esc(c[1] || "–") + "</td><td>" + esc(c[0]) + '</td><td class="num">' + o.grande(c[2]) + '</td><td class="num">' + pct(cr.total ? c[2] / cr.total : null) + '</td><td class="num">' + (c[3] ? o.data(c[3]) : "–") + "</td></tr>";
          }).join("") + "</tbody></table></div>";
      }
      var of = x.outros_fundos;
      if (of && of.n) {
        html += "<h3>" + esc(L("Cotas de outros fundos", "Units of other funds")) + "</h3>" +
          '<p class="mudo sim-sub">' + esc(L(of.n + " fundos, " + o.grande(of.total) + " (" + o.data(of.ref) + "). Os maiores:", of.n + " funds, " + o.grande(of.total) + " (" + o.data(of.ref) + "). The largest:")) + "</p>" +
          '<div class="tabela-wrap"><table class="tabela-dem sim-tabela"><thead><tr><th>' + esc(L("Fundo", "Fund")) + "</th><th>" + esc(L("Valor", "Value")) + "</th><th>" + esc(L("Parte", "Share")) + "</th></tr></thead><tbody>" +
          of.lista.map(function (c) { return "<tr><td>" + esc(c[0] || "–") + '</td><td class="num">' + o.grande(c[1]) + '</td><td class="num">' + pct(of.total ? c[1] / of.total : null) + "</td></tr>"; }).join("") + "</tbody></table></div>";
      }
      html += "</section>";
    }

    // ------------------------------------------------------------ conferência
    var c = x.conf;
    if (c && c.n) {
      html += '<section class="cartao sim-bloco"><h2>' + esc(L("Conferência dos rendimentos", "Payout cross-check")) + "</h2>" +
        '<p class="mudo sim-sub">' + esc(L("Os rendimentos dos últimos 12 meses, conferidos entre duas fontes independentes: a lista de proventos da B3 e o aviso que o administrador entrega no Fundos.NET.",
          "Payouts in the last 12 months, checked between two independent sources: B3's list of distributions and the notice the administrator files on Fundos.NET.")) + "</p>" +
        '<ul class="sim-lista">' +
        "<li>" + esc(L(c.iguais + " de " + c.n + " com o mesmo valor nas duas.", c.iguais + " of " + c.n + " match in both.")) + "</li>" +
        (c.so_b3 ? "<li>" + esc(L(c.so_b3 + " só na B3 (o aviso estruturado não veio ou ainda não foi lido).", c.so_b3 + " only at B3 (no structured notice, or not read yet).")) + "</li>" : "") +
        (c.so_fnet ? "<li>" + esc(L(c.so_fnet + " só no Fundos.NET.", c.so_fnet + " only on Fundos.NET.")) + "</li>" : "") +
        (c.diferentes || []).map(function (r) { return "<li>" + esc(L("Data-com " + o.data(r[0]) + ": B3 " + reais(r[1], 4) + ", Fundos.NET " + reais(r[2], 4) + "; as contas usam o da B3.", "Record date " + o.data(r[0]) + ": B3 " + reais(r[1], 4) + ", Fundos.NET " + reais(r[2], 4) + "; figures use B3's.")) + "</li>"; }).join("") +
        "</ul></section>";
    }

    html += '<p class="aviso">' + esc(L(
      "Rendimentos, desdobramentos e o que o fundo tem: ficha do fundo na B3, avisos de rendimento no Fundos.NET e informes mensal e trimestral na CVM (dados abertos). Números como o fundo informou, para comparar; não é recomendação de investimento.",
      "Payouts, splits and holdings: the fund's page at B3, payout notices on Fundos.NET and monthly and quarterly CVM filings (open data). Figures as the fund reported them, for comparison; not investment advice.")) + "</p>";
    alvo.innerHTML = html;

    // ------------------------------------------------------------ gráficos
    if (meses.length) {
      var ini5 = somaMeses(meses[meses.length - 1], -59), eixoG = [];
      for (var mm = meses[0] > ini5 ? meses[0] : ini5; mm <= meses[meses.length - 1]; mm = somaMeses(mm, 1)) eixoG.push(mm);
      var series = [{ nome: L("Rendimento", "Income"), cor: "var(--c2)", v: eixoG.map(function (m) { return pm[m] ? Math.round(pm[m].r * 1e4) / 1e4 : null; }) }];
      if (eixoG.some(function (m) { return pm[m] && pm[m].a > 0; })) series.push({ nome: L("Amortização", "Capital return"), cor: "var(--c3)", v: eixoG.map(function (m) { return pm[m] && pm[m].a ? Math.round(pm[m].a * 1e4) / 1e4 : null; }) });
      X.barras(document.getElementById("fii-graf-rend"), eixoG.map(o.mesTxt), series, function (v) { return reais(v, 3); }, { eixo: function (v) { return o.nf(2).format(v); } });
    }
    if (qs.length) {
      X.barras(document.getElementById("fii-graf-tri"), qs.map(function (q) { return o.mesTxt(q[0]); }), [
        { nome: L("Resultado por cota", "Earnings per unit"), cor: "var(--c1)", v: qs.map(function (q) { return q[4]; }) },
        { nome: L("Rendimentos por cota", "Payouts per unit"), cor: "var(--c2)", v: qs.map(function (q) { return q[5]; }) },
      ], function (v) { return reais(v, 3); }, { eixo: function (v) { return o.nf(2).format(v); } });
    }
    if (temVp) {
      var mesesM = M.vp.map(function (_, k) { return somaMeses(M.m0, k); });
      var passo = mesesM.length > 96 ? 2 : 1;
      var rotX = function (rt, k) { var m = mesesM[k]; return m.slice(5) === "01" && (+m.slice(0, 4)) % passo === 0 ? m.slice(0, 4) : ""; };
      X.linhas(document.getElementById("fii-graf-vp"), mesesM.map(o.mesTxt), [
        { nome: L("Valor patrimonial por cota", "Book value per unit"), cor: "var(--c1)", v: M.vp },
      ], function (v) { return reais(v); }, { limites: null, pontos: false, eixo: function (v) { return o.nf(0).format(v); }, rotX: rotX });
      X.linhas(document.getElementById("fii-graf-cotistas"), mesesM.map(o.mesTxt), [
        { nome: L("Cotistas", "Unitholders"), cor: "var(--c2)", v: M.cotistas },
      ], function (v) { return o.qtd(v); }, { limites: null, pontos: false, eixo: function (v) { return o.qtd(v); }, rotX: rotX });
    }
  }

  var api = { det: det, dy12: dy12, vacLista: vacLista, celulaVac: celulaVac, selo: selo, tipos: tipos, textoAviso: textoAviso, secoes: secoes,
    fatorDepois: fatorDepois, porMes: porMes, somaMeses: somaMeses, mediana: mediana, F: F };
  if (typeof window !== "undefined") window.RealTermsFiisDetalhes = api;
  if (typeof module !== "undefined") module.exports = api;
})();
