/* Orientações de consulta. Nenhum link recebe dados da carteira. */
(function(){
  "use strict";

  function bancos(L){
    return [
      {
        nome:"Itaú", site:"https://www.itau.com.br/", link:L("Abrir Itaú","Open Itaú"),
        passos:[
          L("No computador, procure Extrato mensal consolidado em Conta corrente → Consultas ou em Documentos. Escolha o ano, abra o mês em Visualizar e salve o PDF.",
            "On a computer, find Extrato mensal consolidado under Conta corrente → Consultas or Documentos. Choose the year, open the month under Visualizar and save the PDF."),
          L("Para CDBs e fundos, vá a Investimentos → Serviços → Extrato de investimentos. Selecione o produto e confira as aplicações e os resgates.",
            "For CDBs and funds, go to Investimentos → Serviços → Extrato de investimentos. Select the product to review deposits and redemptions."),
          L("Se tiver o Relatório de Investimentos, veja Desempenho dos Produtos. Use o saldo bruto de cada posição aberta na data do relatório. Ignore os itens marcados como resgatados.",
            "If you have the Relatório de Investimentos, see Desempenho dos Produtos. Use the gross balance for each open holding as of the report date. Skip products marked as resgatado.")
        ],
        extra:["https://ww5.itaucorretora.com.br/explore/carteira/nota-corretagem.aspx",L("Como localizar notas na Itaú Corretora","Find Itaú trade confirmations")]
      },
      {
        nome:"Banco do Brasil", site:"https://investimentos.bb.com.br/", link:L("Abrir Investimentos BB","Open Investimentos BB"),
        passos:[
          L("No portal, abra Renda Variável → Financeiro. Selecione o período e clique em Consultar. Use o ícone N ao lado da operação para abrir e salvar a nota de corretagem.",
            "On the website, open Renda Variável → Financeiro. Choose the period and click Consultar. Use the N icon next to the trade to open and save its confirmation."),
          L("No app Investimentos BB, abra Renda Variável → Financeiro → Movimentação. Escolha o período e toque na compra ou venda para ver a nota.",
            "In the Investimentos BB app, open Renda Variável → Financeiro → Movimentação. Select the period and tap a buy or sell transaction to view the confirmation.")
        ]
      },
      {
        nome:"Bradesco / Ágora", site:"https://agorainvestimentos.com.br/home/atendimento/perguntas-frequentes", link:L("Ver orientações da Ágora","Read Ágora’s guide"),
        passos:[
          L("No site da Ágora, abra Minha conta → Meus investimentos. Confira a quantidade e o preço médio de cada ativo.",
            "On Ágora’s website, open Minha conta → Meus investimentos to check units and average cost per holding."),
          L("Em Minha conta → Nota de corretagem, confira os custos. Para extratos de fundos e renda fixa, consulte Conta / Documentos e extratos na ajuda da Ágora.",
            "Check fees in Minha conta → Nota de corretagem. For fund and fixed income statements, see Conta / Documentos e extratos in Ágora’s help center.")
        ]
      },
      {
        nome:"BTG Pactual", site:"https://app.btgpactual.com/", link:L("Abrir BTG Pactual","Open BTG Pactual"),
        passos:[
          L("No computador, acesse Perfil → Documentos → Extrato de investimentos → Consultar. Em Extrato personalizado, escolha Solicitar.",
            "On a computer, go to Perfil → Documentos → Extrato de investimentos → Consultar. Under Extrato personalizado, select Solicitar."),
          L("Se disponível, escolha o período, Consolidado e Excel (.xlsx). Confirme e baixe em Histórico de extratos. Essa planilha tem formato próprio e serve para conferência.",
            "If available, choose the period, Consolidado and Excel (.xlsx). Confirm and download from Histórico de extratos. Use this bank-specific spreadsheet for reference only.")
        ]
      },
      {
        nome:"Caixa", site:"https://www.caixa.gov.br/Downloads/aplicacao-financeira-acoes-online/MO37757024.pdf#page=34", link:L("Ver manual da Caixa (PDF)","Read Caixa’s manual (PDF)"),
        passos:[
          L("No Home Broker da Caixa, abra Minha Conta → Notas de Corretagem. Localize as operações do período.",
            "In Caixa’s Home Broker, open Minha Conta → Notas de Corretagem. Find the trades for the period."),
          L("Confira a posição em custódia com o extrato de Posição da B3 e use as notas para revisar as taxas das operações.",
            "Compare your holdings with B3’s Posição report and check fees against the trade confirmations.")
        ]
      },
      {
        nome:"Inter", site:"https://blog.inter.co/nova-home-de-investimentos", link:L("Ver guia do Inter","Read Inter’s guide"),
        passos:[
          L("Na tela de investimentos do app, toque na engrenagem → Funcionalidades. Consulte os extratos de posições e de movimentações.",
            "From the app’s investments screen, tap the gear icon → Funcionalidades. Review your holdings and activity statements."),
          L("Para conferir o desempenho no Brasil, toque em Total investido → Exportar último relatório.",
            "For performance in Brazil, tap Total investido → Exportar último relatório.")
        ]
      },
      {
        nome:"Nubank", site:"https://blog.nubank.com.br/nota-de-corretagem/", link:L("Ver guia do Nubank","Read Nubank’s guide"),
        passos:[
          L("No app, toque no perfil e abra Configurações → Documentos → Notas de Negociação.",
            "In the app, tap your profile, then Configurações → Documentos → Notas de Negociação."),
          L("Selecione até 12 meses por vez. Confira os preços e as taxas de cada operação antes de aprovar o Excel da B3.",
            "Select up to 12 months at a time. Check prices and fees for each trade before approving your B3 workbook.")
        ]
      },
      {
        nome:"Santander", site:"https://cms.santander.com.br/sites/WPS/documentos/url-arq-guir-ir-2026-v2-17.04/26-04-20_161551_guia-ir-2026-v2-cgpp-17.04.pdf#page=22", link:L("Ver guia do Santander (PDF)","Read Santander’s guide (PDF)"),
        passos:[
          L("No site da Santander Corretora, abra Relatórios → Minha Conta → Extrato Mensal → Extrato Anual. Baixe a posição e o histórico de proventos.",
            "On Santander Corretora’s website, open Relatórios → Minha Conta → Extrato Mensal → Extrato Anual. Download holdings and payout history."),
          L("Para conferir custos, escolha Nota de Corretagem em Minha Conta. Na nova corretora, use o app Santander em Bolsa → Carteira → Notas de Negociação.",
            "For costs, select Nota de Corretagem in Minha Conta. For the new broker, use the Santander app under Bolsa → Carteira → Notas de Negociação.")
        ]
      }
    ];
  }

  function montar(alvo,{L,esc}){
    const opcoes=bancos(L);
    alvo.innerHTML=`<summary>${L("Como usar extratos do Itaú, BB e outros bancos","How to use statements from Itaú, BB and other banks")}</summary>
      <p>${L("PDF, OFX e planilhas bancárias servem para conferência. Para importar, use o Excel da B3 ou o CSV de operações no modelo abaixo.",
        "Use PDFs, OFX files and bank spreadsheets for reference. To import, use a B3 workbook or a trade CSV in the format below.")}</p>
      <div class="guia-banco">
        <label>${L("Banco ou corretora","Bank or broker")}
          <select>${opcoes.map(b=>'<option>'+esc(b.nome)+'</option>').join("")}</select>
        </label>
        <div aria-live="polite" aria-atomic="true"></div>
      </div>
      <p><strong>${L("Faltou algum investimento?","Missing a holding?")}</strong>
        ${L("Confira primeiro a posição da B3. Adicione apenas o que falta, com a data do extrato. Para alterar um saldo manual, use Atualizar. Os saldos ficam neste navegador.",
          "Check B3 holdings first. Add only missing balances with the statement date. Use Update to edit a manual balance. These balances stay in this browser.")}</p>
      <a href="#/movimentacoes/saldos">${L("Abrir saldos manuais","Open manual balances")}</a>`;
    const seletor=alvo.querySelector("select"), instrucoes=alvo.querySelector("[aria-live]");
    const link=(url,rotulo)=>`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(rotulo+L(" (abre em nova aba)"," (opens in a new tab)"))}">${esc(rotulo)}<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3H3v10h10v-3M9 2h5v5M14 2 7 9"/></svg></a>`;
    function exibir(){
      const b=opcoes[seletor.selectedIndex];
      instrucoes.innerHTML='<ol>'+b.passos.map(p=>'<li>'+esc(p)+'</li>').join("")+'</ol>'+
        '<div class="guia-links">'+link(b.site,b.link)+(b.extra?link(...b.extra):"")+'</div>';
    }
    seletor.onchange=exibir;
    exibir();
  }
  window.RealTermsGuia={bancos,montar};
})();
