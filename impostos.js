/* Real Terms — regras de imposto e custos que entram nas contas do site, num lugar só e com a data em que cada uma
 * passou a valer: o IR retido na fonte sobre o JCP (abas Simular e Carteira), o IR sobre o ganho na venda de ações
 * (aba Simular) e, no Tesouro Direto (abas Tesouro e Simular), o IR regressivo, o IOF de resgate antes de 30 dias e a
 * taxa de custódia da B3. Quando a lei mudar, acrescente uma linha com a data nova: as contas de antes dela continuam
 * com a regra antiga.
 *
 * JCP: a lei manda reter o imposto "na data do pagamento ou do crédito ao beneficiário" (Lei 9.249/1995, art. 9º,
 * § 2º). A base do site não tem a data do crédito, então as contas usam a data-com, perto da qual o crédito costuma
 * sair. Exceção conhecida: JCP com data-com no fim de 2025 e crédito só em 2026 (como o mensal do Itaú de
 * janeiro de 2026) reteve 17,5%, mas aqui sai com 15%.
 *
 * Pessoa física residente no Brasil. Não é cálculo de imposto: vale o informe da corretora. */
(function () {
  "use strict";

  /** IR retido na fonte sobre o JCP, pessoa física residente; `desde` é a data-com (aaaa-mm-dd) */
  var JCP = [
    { desde: "1996-01-01", aliquota: 0.15, fonte: "Lei 9.249/1995, art. 9º, § 2º" },
    { desde: "2026-01-01", aliquota: 0.175, fonte: "Lei Complementar 224/2025, art. 8º" },
  ];

  /** a regra em vigor na data (aaaa-mm-dd); antes da primeira, a primeira */
  function vigente(regras, data) {
    var r = regras[0];
    for (var i = 1; i < regras.length; i++) if (regras[i].desde <= data) r = regras[i];
    return r;
  }

  function hoje() { return new Date().toISOString().slice(0, 10); }

  /** alíquota do IR sobre o JCP com data-com em `data` (sem data: a de hoje) */
  function jcp(data) { return vigente(JCP, data || hoje()).aliquota; }

  /** as alíquotas por período, para os textos: "15% até 2025 e 17,5% desde 2026" (en: "15% through 2025 and
   *  17.5% since 2026"). Regra que começa fora de 1º de janeiro aparece com a data inteira. */
  function textoJcp(en) {
    var pct = function (v) { var s = String(Math.round(v * 1000) / 10); return (en ? s : s.replace(".", ",")) + "%"; };
    var dia = function (d) { return en ? d : d.slice(8) + "/" + d.slice(5, 7) + "/" + d.slice(0, 4); };
    var inicio = function (d) { return d.slice(5) === "01-01" ? d.slice(0, 4) : dia(d); };
    var fim = function (d) {   // o dia anterior ao começo da regra seguinte
      if (d.slice(5) === "01-01") return String(+d.slice(0, 4) - 1);
      return dia(new Date(Date.parse(d + "T00:00:00Z") - 864e5).toISOString().slice(0, 10));
    };
    var partes = JCP.map(function (r, i) {
      var prox = JCP[i + 1];
      if (!prox) return pct(r.aliquota) + (en ? " since " : " desde ") + inicio(r.desde);
      if (i === 0) return pct(r.aliquota) + (en ? " through " : " até ") + fim(prox.desde);
      return pct(r.aliquota) + (en ? " from " : " de ") + inicio(r.desde) + (en ? " to " : " a ") + fim(prox.desde);
    });
    var e = en ? " and " : " e ";
    return partes.length > 1 ? partes.slice(0, -1).join(", ") + e + partes[partes.length - 1] : partes[0];
  }

  // ---------------------------------------------------------------- renda fixa (Tesouro Direto)

  /** IR sobre o rendimento da renda fixa, pessoa física, pelos dias corridos entre a compra e o resgate
   *  (Lei 11.033/2004, art. 1º): 22,5% até 180 dias, 20% até 360, 17,5% até 720 e 15% depois */
  var RENDA_FIXA = [
    { ate: 180, aliquota: 0.225 }, { ate: 360, aliquota: 0.2 }, { ate: 720, aliquota: 0.175 }, { ate: Infinity, aliquota: 0.15 },
  ];
  function irRendaFixa(dias) {
    for (var i = 0; i < RENDA_FIXA.length; i++) if (dias <= RENDA_FIXA[i].ate) return RENDA_FIXA[i].aliquota;
    return RENDA_FIXA[RENDA_FIXA.length - 1].aliquota;
  }

  /** IOF sobre o rendimento no resgate antes de 30 dias (Decreto 6.306/2007, anexo): % do rendimento no 1º, 2º, …,
   *  29º dia; do 30º em diante, zero */
  var IOF = [96, 93, 90, 86, 83, 80, 76, 73, 70, 66, 63, 60, 56, 53, 50, 46, 43, 40, 36, 33, 30, 26, 23, 20, 16, 13, 10, 6, 3];
  function iof(dias) { return dias >= 30 ? 0 : IOF[Math.max(1, Math.floor(dias)) - 1] / 100; }

  /** Taxa de custódia da B3 no Tesouro Direto, ao ano sobre o valor dos títulos; hoje provisionada todo dia e descontada
   *  no resgate, no vencimento e nos cupons. No Tesouro Selic (e no Tesouro Reserva), desde 1º/8/2020 só sobre o que
   *  passa de R$ 10 mil por CPF (`isencaoSelic`). Educa+ e Renda+ têm regra própria (isentos até o vencimento). Fontes:
   *  B3, tarifas do Tesouro Direto; Agência Brasil (0,30% → 0,25% em 1º/1/2019, isenção do Selic em 1º/8/2020, 0,25%
   *  → 0,20% em 1º/1/2022). */
  var CUSTODIA = [
    { desde: "2010-01-01", aliquota: 0.003, isencaoSelic: 0, fonte: "B3 (0,30% ao ano até 2018)" },
    { desde: "2019-01-01", aliquota: 0.0025, isencaoSelic: 0, fonte: "B3, a partir de 1º/1/2019" },
    { desde: "2020-08-01", aliquota: 0.0025, isencaoSelic: 10000, fonte: "B3 e Tesouro Nacional, a partir de 1º/8/2020" },
    { desde: "2022-01-01", aliquota: 0.002, isencaoSelic: 10000, fonte: "B3, a partir de 1º/1/2022" },
  ];
  /** custódia efetiva ao ano para `valor` reais no título do tipo dado (chaves de scripts/tesouro.py), pela regra em
   *  vigor em `data` (aaaa-mm-dd; sem data: a de hoje) */
  function custodia(tipo, valor, data) {
    var r = vigente(CUSTODIA, data || hoje());
    if (tipo === "educa" || tipo === "renda") return 0;
    if (tipo === "selic" || tipo === "reserva") {
      return valor > r.isencaoSelic ? r.aliquota * (valor - r.isencaoSelic) / valor : 0;
    }
    return r.aliquota;
  }

  // ---------------------------------------------------------------- ações

  /** IR sobre o ganho líquido do mês na venda de ações no mercado à vista, pessoa física (Lei 11.033/2004, art. 2º e
   *  3º, I): 15%, com isenção quando as vendas de ações do mês somam até R$ 20 mil. Day trade (20%) fica de fora. */
  var ACOES = [
    { desde: "2005-01-01", aliquota: 0.15, isencaoVendasMes: 20000, fonte: "Lei 11.033/2004, art. 2º e 3º, I" },
  ];
  /** IR da venda de ações no mês: `vendas` é o total vendido no mês e `ganho`, o resultado (venda menos preço médio)
   *  somado entre as ações, em reais. { aliquota, isento, ir } */
  function irAcoes(vendas, ganho, data) {
    var r = vigente(ACOES, data || hoje()), isento = vendas <= r.isencaoVendasMes;
    return { aliquota: r.aliquota, isento: isento, ir: isento || ganho <= 0 ? 0 : r.aliquota * ganho };
  }

  window.RealTermsImpostos = {
    JCP: JCP, vigente: vigente, jcp: jcp, textoJcp: textoJcp,
    RENDA_FIXA: RENDA_FIXA, irRendaFixa: irRendaFixa, IOF: IOF, iof: iof, CUSTODIA: CUSTODIA, custodia: custodia,
    ACOES: ACOES, irAcoes: irAcoes,
  };
})();
