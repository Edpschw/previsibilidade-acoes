/* Aulas do Aprenda. Taxas e valores dos exercícios são hipotéticos. */
(function(){
  "use strict";
  window.AulasMercados=[
    {id:"etfs",nome:["ETFs no Brasil e nos EUA","Brazilian and US ETFs"],temas:["Índices, custos, diversificação e moeda","Indexes, costs, diversification and currencies"],link:"#/movimentacoes",aulas:[
      {
        titulo:["O que você compra em um ETF?","What do you hold through an ETF?"],
        conceito:["Um ETF é um fundo com cotas negociadas em bolsa. Um ETF de índice procura acompanhar uma carteira de referência, que pode incluir ações, títulos de renda fixa ou outros ativos.","An exchange-traded fund has units traded on an exchange. An index ETF seeks to track a benchmark portfolio that may contain stocks, bonds or other assets."],
        fatores:["Os pesos importam. Um índice com muitas empresas pode depender de poucas delas. Em ETFs de renda fixa, a mudança nas taxas de juros afeta os preços dos títulos e da cota.","Weights matter. An index with many stocks can depend heavily on a few. In bond ETFs, interest rate changes affect bond prices and the fund’s market price."],
        decisao:["Leia a metodologia, veja os maiores pesos e compare com os ativos que você já tem. Para renda fixa, confira indexador e sensibilidade a juros. O fundo pode renovar os títulos da carteira.","Review index rules and compare the largest weights to your holdings. For fixed income, check benchmarks and interest rate sensitivity. Funds can replace maturing bonds."],
        fontes:[["CVM · ETFs","https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/etfs"],["CVM · Riscos","https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/etfs/riscos"]],
        exemplo:{texto:["Divida o índice em dois blocos. O maior setor oscila e o restante fica estável, sem taxas.","Split the index in two. The largest sector moves while the rest stays flat. Ignore fees."],
          campos:[[["Peso do setor","Sector weight"],5,100,5,35,"%"],[["Variação do setor","Sector return"],-50,50,1,-20,"%"]],
          rotulo:["Variação do índice","Index return"],unidade:"%",calcular:(p,r)=>p*r/100,
          conta:["Peso × variação do setor","Weight × sector return"],
          leitura:["Quanto mudaria se dois ETFs da sua carteira concentrassem o mesmo setor?","What if two ETFs in your portfolio both favored the same sector?"]}
      },
      {
        titulo:["Por que o ETF ficou atrás do índice?","Why did the ETF lag its index?"],
        conceito:["Um índice é uma referência calculada. O fundo compra e vende ativos para acompanhá-lo. O investidor também negocia a cota a um preço que pode diferir do valor patrimonial.","An index is a calculated benchmark. The fund trades to track it. Investors buy and sell units at market prices that can differ from net asset value."],
        fatores:["Taxas, caixa, impostos e diferenças na composição afetam a distância para o índice. Para quem compra e vende, a diferença entre as ofertas de compra e venda também pesa.","Fees, cash, taxes and holdings affect the gap to the index. The gap between bid and ask prices also matters when trading."],
        decisao:["Compare o retorno da cota com o índice certo na mesma moeda e no mesmo período. Use o mesmo tratamento para dividendos. Confira se os preços do catálogo incluem proventos.","Compare the fund with its own benchmark over the same period and in the same currency. Treat dividends consistently. Check whether the catalog price includes distributions."],
        fontes:[["CVM · ETFs","https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/etfs"],["CVM · Riscos","https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/etfs/riscos"]],
        exemplo:{texto:["Use retornos totais do fundo e do índice para o mesmo ano. A taxa de gestão já está refletida na cota.","Use total returns over the same year. Fund management fees are already reflected in unit value."],
          campos:[[["Retorno do fundo","Fund return"],-30,40,0.1,9.5,"%"],[["Retorno do índice","Index return"],-30,40,0.1,10,"%"]],
          rotulo:["Diferença de retorno","Tracking difference"],unidade:"pp",calcular:(f,i)=>f-i,
          conta:["Fundo − índice","Fund − index"],
          leitura:["Se o índice cair 10% e o ETF cair 9%, a diferença é positiva mesmo com perda.","If the index falls 10% and the ETF loses 9%, the difference is positive despite a loss."]}
      },
      {
        titulo:["O ETF em reais também sente o dólar?","Can an ETF traded in reais carry dollar risk?"],
        conceito:["Um ETF na B3 pode investir no exterior. Um ETF nos EUA pode investir em vários países. A bolsa em que a cota é negociada e a moeda dos ativos são informações diferentes.","An ETF on B3 can hold foreign assets. A US ETF can invest across countries. Its listing venue and exposure to currencies are separate questions."],
        fatores:["Sem proteção cambial, o retorno em reais de uma carteira em dólar combina o resultado em dólar com a mudança no câmbio. A proteção pode reduzir a exposição e tem custos.","Without hedging, a dollar portfolio’s return in reais combines dollar performance and the exchange-rate move. Hedging can reduce exposure and involves costs."],
        decisao:["Compare os índices e leia a política de proteção cambial. Para uma despesa futura em reais, teste um dólar mais fraco. Para uma despesa em dólar, faça também a conta nessa moeda.","Compare benchmarks and read the hedging policy. Test a weaker dollar for a future expense in reais. For a dollar expense, calculate the return in dollars too."],
        fontes:[["CVM · Riscos","https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/etfs/riscos"],["SEC","https://www.investor.gov/introduction-investing/investing-basics/investment-products/international-investing"]],
        exemplo:{texto:["Um ETF americano sem proteção cambial. O segundo controle mede quanto mudou o preço de um dólar em reais. Ignore custos.","An unhedged US ETF. The second slider measures the change in reais per dollar. Ignore costs."],
          campos:[[["Retorno em dólar","USD return"],-50,50,1,10,"%"],[["Dólar em reais","BRL per USD change"],-40,40,1,-10,"%"]],
          rotulo:["Retorno em reais","Return in BRL"],unidade:"%",calcular:(r,c)=>100*((1+r/100)*(1+c/100)-1),
          conta:["(1 + retorno em dólar) × (1 + câmbio) − 1","(1 + USD return) × (1 + FX change) − 1"],
          leitura:["Teste uma alta de 10% com queda de 10% do dólar. As duas mudanças incidem sobre bases diferentes.","Try a 10% gain alongside a 10% fall in the dollar. The changes apply to different bases."]}
      },
    ]},
    {id:"exterior",nome:["Investimentos no exterior","International investing"],temas:["Ações nos EUA, BDRs, ADRs e câmbio","US stocks, BDRs, ADRs and exchange rates"],link:"#/movimentacoes",aulas:[
      {
        titulo:["Como medir o retorno de uma ação nos EUA?","How do you measure a US stock’s return?"],
        conceito:["A ação representa uma participação na empresa. Para acompanhar o investimento no exterior, separe a variação do negócio, os dividendos e a conversão para a moeda da sua meta.","A share represents part ownership of a company. Separate business performance, dividends and translation into your goal’s currency."],
        fatores:["Lucros, preço pago e dívida influenciam o retorno em dólar. Em reais também entram câmbio, custos de remessa e tributos. A série marcada como “Só preço” pode omitir proventos e eventos societários.","Earnings, valuation and debt influence dollar returns. Exchange rates, transfers and taxes also affect the result in reais. Price-only data may omit payouts and corporate actions."],
        decisao:["Compare com um índice amplo na mesma moeda. Leia o relatório da empresa e estime quanto da carteira depende do mesmo setor, inclusive via BDRs e ETFs.","Compare to a broad index in the same currency. Read company filings and measure overlapping sector exposure through BDRs and ETFs."],
        fontes:[["SEC","https://www.investor.gov/introduction-investing/investing-basics/investment-products/international-investing"]],
        exemplo:{texto:["Compra por US$ 100. Os dividendos permanecem em dólar, sem reinvestimento, custos ou impostos. Mantenha o câmbio constante.","Purchase at US$100. Keep dividends in dollars without reinvesting. Assume no costs, taxes or currency changes."],
          campos:[[["Variação do preço","Price return"],-50,60,1,-5,"%"],[["Dividendos sobre o custo","Dividends on cost"],0,15,0.5,3,"%"]],
          rotulo:["Retorno total em dólar","USD total return"],unidade:"%",calcular:(r,d)=>r+d,
          conta:["Variação do preço + dividendos sobre o custo","Price return + dividends on original cost"],
          leitura:["Quanto da queda foi compensado pelos dividendos? Agora compare com o valor se a série mostrasse só o preço.","How much of the decline did dividends offset? Compare with a price-only return."]}
      },
      {
        titulo:["Como um BDR acompanha a ação estrangeira?","How does a BDR track a foreign share?"],
        conceito:["Um BDR é um certificado negociado no Brasil e lastreado em ativos no exterior. Cada certificado pode representar uma fração de ação. A instituição depositária divulga essa proporção.","A BDR is a certificate traded in Brazil and backed by foreign securities. One receipt can represent a fraction of a share. The depositary discloses the ratio."],
        fatores:["O preço de referência depende do ativo estrangeiro, do câmbio e da proporção. Fuso horário, liquidez e custos podem afastar a cotação desse cálculo.","The underlying price, exchange rate and ratio determine reference value. Trading hours, liquidity and costs can cause deviations."],
        decisao:["Confirme o código, a proporção vigente e as taxas sobre proventos. Antes de comparar preços, verifique se os dois mercados estão abertos e se houve mudança na proporção.","Check the ticker, current ratio and payout fees. Before comparing prices, check market hours and any changes to the ratio."],
        fontes:[["CVM","https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/brazilian-depositary-receipts-bdrs"]],
        exemplo:{texto:["Uma ação vale US$ 100. Altere o câmbio e o número de BDRs que representam uma ação inteira. Sem custos.","A share costs US$100. Change the exchange rate and the number of BDRs per full share. Ignore costs."],
          campos:[[["Reais por dólar","Reais per US dollar"],3,8,0.1,5,"brl"],[["BDRs por ação","BDRs per share"],1,50,1,10,"unidades"]],
          rotulo:["Valor teórico de um BDR","Reference value per BDR"],unidade:"brl",calcular:(c,n)=>100*c/n,
          conta:["US$ 100 × câmbio ÷ quantidade de BDRs","US$100 × exchange rate ÷ BDR count"],
          leitura:["Dobrar a quantidade de recibos por ação reduz o valor unitário pela metade, mantendo o mesmo lastro total.","Twice as many receipts per share halve the unit price for the same total backing."]}
      },
      {
        titulo:["O que muda em um ADR?","How is an ADR different?"],
        conceito:["Um ADR representa ações de uma empresa de fora dos EUA depositadas por meio de um banco. O recibo é negociado em dólar e pode representar uma ou mais ações ou uma fração.","An American depositary receipt represents shares of a non-US company held through a bank. It trades in dollars and can represent one, several or a fraction of a share."],
        fatores:["O resultado depende da empresa, do câmbio, da proporção do recibo e das tarifas da depositária. Uma ação brasileira e seu ADR podem representar exposição à mesma companhia.","Returns depend on the company, exchange rates, receipt ratio and depositary fees. A Brazilian stock and its ADR may represent the same company."],
        decisao:["Leia o contrato de depósito e as regras de dividendos. Converta os recibos em ações equivalentes antes de somar posições e avaliar sua concentração.","Read the deposit agreement and dividend rules. Convert receipts into equivalent shares before measuring your exposure."],
        fontes:[["SEC","https://www.investor.gov/introduction-investing/investing-basics/glossary/american-depositary-receipts-adrs"]],
        exemplo:{texto:["Some uma posição direta de 100 ações aos recibos da mesma empresa. Ignore câmbio e custos.","Add receipts to 100 shares held directly in the same company. Ignore FX and costs."],
          campos:[[["Número de ADRs","ADR count"],0,200,5,50,"unidades"],[["Ações por ADR","Shares per ADR"],1,10,1,2,"unidades"]],
          rotulo:["Ações equivalentes","Equivalent shares"],unidade:"unidades",calcular:(n,p)=>100+n*p,
          conta:["100 + ADRs × ações por recibo","100 + ADRs × shares per receipt"],
          leitura:["Se a empresa cair, os dois caminhos de investimento tendem a sentir o efeito.","If the company declines, both positions are likely to feel the impact."]}
      },
    ]},
    {id:"cripto",nome:["Criptoativos","Crypto assets"],temas:["Bitcoin, volatilidade, custódia e custos","Bitcoin, volatility, custody and fees"],link:"#/movimentacoes",aulas:[
      {
        titulo:["Quanto é preciso subir após uma queda?","How much does it take to recover from a loss?"],
        conceito:["Criptoativos são registros digitais com funções que dependem da rede. No caso do bitcoin, o comprador depende do preço de revenda para obter ganho. A simples posse não gera juros contratuais.","Crypto assets are digital records whose functions depend on the network. A bitcoin buyer relies on resale value for gains. Merely holding bitcoin earns no contractual interest."],
        fatores:["Demanda, oferta e liquidez podem mudar abruptamente. Nos ativos cotados em dólar, o câmbio também afeta o valor em reais. Depois de uma perda, a recuperação começa de uma base menor.","Supply, demand and liquidity can change abruptly. For assets quoted in dollars, exchange rates also affect value in reais. Recovery after a loss starts from a smaller base."],
        decisao:["Defina o valor que poderia perder sem comprometer despesas e teste uma queda severa. Entenda o que dá utilidade ao ativo e desconfie de promessas de retorno garantido.","Identify how much you could lose without jeopardizing expenses. Test a steep decline, understand the asset’s use and question guaranteed returns."],
        fontes:[["CVM","https://www.gov.br/investidor/pt-br/educacional/publicacoes-educacionais/alertas/alerta_cvm_criptoativos_10052018.pdf"],["BCB","https://www.bcb.gov.br/meubc/faqs/p/bitcoin-moedas-virtuais-etc-sao-moedas-ou-investimentos"]],
        exemplo:{texto:["Aplique uma queda, seguida por uma alta, ao mesmo saldo. Câmbio constante e sem custos.","Apply a decline and then a rally to the same balance. Keep exchange rates constant and ignore fees."],
          campos:[[["Queda inicial","Initial drop"],0,90,5,50,"%"],[["Alta posterior","Subsequent gain"],0,200,5,50,"%"]],
          rotulo:["Retorno acumulado","Cumulative return"],unidade:"%",calcular:(queda,alta)=>100*((1-queda/100)*(1+alta/100)-1),
          conta:["(1 − queda) × (1 + alta) − 1","(1 − loss) × (1 + gain) − 1"],
          leitura:["Depois de perder 50%, uma alta de 100% recupera o valor de partida. Teste uma queda maior.","After a 50% loss it takes a 100% gain to break even. Try a larger drop."]}
      },
      {
        titulo:["Quanto custa sair de uma posição?","What does it cost to exit?"],
        conceito:["Na custódia por uma plataforma, o acesso depende de seus serviços. Na autocustódia, você assume a guarda das chaves de acesso. Perder o acesso pode impedir a movimentação do saldo.","On a custodial platform you rely on the provider for access. With self-custody you safeguard the keys. Losing access may prevent you from moving funds."],
        fatores:["Além da cotação, considere a diferença entre preços de compra e venda, a tarifa de negociação e o custo de transferência. Em valores pequenos, um custo fixo pode consumir boa parte do saldo.","Alongside market price, consider the bid-ask spread, trading fees and transfer costs. A fixed fee can absorb a large share of small balances."],
        decisao:["Confira as condições de saque, a segurança do custodiante e como recuperar o acesso. Verifique a rede de destino e o montante líquido antes de autorizar uma transferência.","Check withdrawal conditions, provider security and account recovery. Verify the destination network and net amount before authorizing a transfer."],
        fontes:[["CVM","https://www.gov.br/investidor/pt-br/educacional/publicacoes-educacionais/alertas/alerta_cvm_criptoativos_10052018.pdf"]],
        exemplo:{texto:["Venda pelo valor indicado, já com a diferença entre compra e venda. Além de uma tarifa de 0,5%, há um custo fixo hipotético de retirada. Sem tributos.","Sell at the stated proceeds, already reflecting the spread. Assume a 0.5% trading fee plus a flat withdrawal cost. Ignore taxes."],
          campos:[[["Valor da venda","Sale proceeds"],100,5000,100,1000,"un"],[["Custo de retirada","Withdrawal fee"],0,80,1,20,"un"]],
          rotulo:["Custo sobre a venda","Cost as a share of proceeds"],unidade:"%",calcular:(valor,fixo)=>.5+100*fixo/valor,
          conta:["0,5% + custo fixo ÷ venda","0.5% + flat fee ÷ proceeds"],
          leitura:["Reduza o valor vendido e mantenha o custo fixo. Qual parcela se perde em taxas?","Lower the amount sold, keeping the fee constant. What share goes to fees?"]}
      },
    ]},
    {id:"fundos",nome:["Fundos e outras cotas","Funds and other units"],temas:["Estratégia, taxas, prazos de resgate e FIDCs","Strategy, fees, redemption and receivables funds"],link:"#/carteira",aulas:[
      {
        titulo:["O que faz uma cota subir ou cair?","What moves a fund’s unit value?"],
        conceito:["Um fundo reúne recursos de cotistas. A política define o que o gestor pode comprar. Fundos de renda fixa, ações, cambiais e multimercados podem assumir riscos bem diferentes.","A fund pools investors’ money. Its policy sets what the manager can buy. Bond, equity, currency and multi-asset funds can carry very different risks."],
        fatores:["O valor da cota reflete a carteira e as despesas do fundo. Uma taxa de performance pode reduzir parte do ganho conforme o regulamento. Aportes compram novas cotas e aumentam seu saldo sem serem rendimento.","Unit value reflects holdings and fund expenses. Performance fees may reduce gains under the fund rules. Deposits buy more units and increase your balance without being earnings."],
        decisao:["Leia o regulamento e a composição da carteira. Compare fundos de risco semelhante com a referência adequada. Evite descontar de novo taxas já incorporadas à cota.","Read the fund rules and holdings. Compare funds of similar risk against an appropriate benchmark. Avoid deducting fees already reflected in unit value."],
        fontes:[["CVM","https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/fundos-de-investimentos"],["CVM · Fundos","https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/fundos-de-investimentos/antes-de-investir"]],
        exemplo:{texto:["Sem aportes, resgates, distribuições ou impostos, compare duas cotas do mesmo fundo em datas diferentes.","Compare unit values on two dates with no contributions, withdrawals, distributions or taxes."],
          campos:[[["Cota inicial","Starting unit value"],5,20,0.5,10,"un"],[["Cota final","Ending unit value"],1,30,0.5,11,"un"]],
          rotulo:["Rentabilidade da cota","Unit return"],unidade:"%",calcular:(a,b)=>(b/a-1)*100,
          conta:["Cota final ÷ cota inicial − 1","Ending unit value ÷ starting value − 1"],
          leitura:["Dobre os dois preços. A rentabilidade muda? O preço unitário isolado diz pouco sobre o fundo.","Double both prices. Does the return change? Unit price alone says little about the fund."]}
      },
      {
        titulo:["Quando o dinheiro do resgate chega?","When will redemption proceeds arrive?"],
        conceito:["Em um fundo aberto, a cotização define o valor das cotas resgatadas e a liquidação é o pagamento. Em fundos fechados, a saída pode exigir venda a outro investidor ou espera até o encerramento.","In an open-end fund, the pricing date sets redemption value and settlement delivers cash. Closed-end funds may require a sale to another investor or waiting until termination."],
        fatores:["Até a cotização, a cota pode variar. Horários de corte, feriados e prazos em dias úteis ou corridos também afetam a disponibilidade. Ao vender em bolsa, uma oferta baixa pode reduzir o ganho.","Unit prices may change until pricing. Cutoffs, holidays and how days are counted affect availability. A low bid on an exchange can reduce gains."],
        decisao:["Confirme de qual data se conta cada prazo. Planeje o pedido a partir da data em que precisa pagar a despesa e reserve margem para imprevistos.","Check when each waiting period starts. Work backward from the bill’s due date and allow time for delays."],
        fontes:[["CVM","https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/fundos-de-investimentos"],["CVM · Fundos","https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/fundos-de-investimentos/antes-de-investir"]],
        exemplo:{texto:["Pedido dentro do horário. Neste exemplo, os dois prazos são consecutivos, em dias úteis, e o segundo começa na cotização.","Order before cutoff. Both intervals are consecutive business-day periods. The second starts at pricing."],
          campos:[[["Até cotizar","Until pricing"],0,60,1,5,"dias"],[["Da cotização ao pagamento","Pricing to payment"],0,10,1,2,"dias"]],
          rotulo:["Espera em dias úteis","Business days to payment"],unidade:"dias",calcular:(a,b)=>a+b,
          conta:["Prazo para cotizar + prazo para pagar","Time to pricing + time to settlement"],
          leitura:["Se faltam cinco dias úteis para a despesa, você receberia a tempo?","If a bill is due in five business days, would you have cash in time?"]}
      },
      {
        titulo:["Quem absorve a primeira perda em um FIDC?","Who absorbs the first loss in a FIDC?"],
        conceito:["Um Fundo de Investimento em Direitos Creditórios compra direitos de receber dinheiro, como parcelas de vendas. Pode ter cotas seniores e subordinadas, com prioridades diferentes.","A Brazilian receivables fund buys payment rights such as installments from sales. It can have senior and subordinated units with different priorities."],
        fatores:["Se os devedores não pagarem, as cotas subordinadas podem absorver perdas primeiro. Ultrapassada essa proteção, a perda chega às seniores. A ordem exata depende das regras do fundo.","If borrowers default, subordinated units can take losses first. Once that cushion is exhausted, senior units can lose money too. The exact order depends on fund terms."],
        decisao:["Confira qual cota você tem, o atraso da carteira, a concentração por devedor e o tamanho da proteção. Compare as perdas possíveis com o retorno adicional oferecido.","Identify your unit type, past-due loans, borrower concentration and cushion size. Compare possible losses to the additional yield offered."],
        fontes:[["CVM · FIDC","https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/fidcs"],["CVM · Cotas","https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/fidcs/tipos-de-cotas-do-fidc"]],
        exemplo:{texto:["Fundo com duas camadas. As cotas subordinadas absorvem toda a perda até esgotar seu saldo. Calcule o prejuízo em relação ao capital sênior inicial.","Two layers only. Subordinated capital absorbs losses until exhausted. Measure losses relative to initial senior capital."],
          campos:[[["Perda da carteira","Portfolio loss"],0,100,1,25,"%"],[["Parcela subordinada","Subordinated share"],0,60,1,20,"%"]],
          rotulo:["Impacto nas cotas seniores","Senior unit impact"],unidade:"%",calcular:(perda,sub)=>-100*Math.max(0,perda-sub)/(100-sub),
          conta:["−Perda além da proteção ÷ capital sênior inicial","−Loss beyond the cushion ÷ initial senior capital"],
          leitura:["Com 20% de proteção e perda total de 25%, sobram 5 de perda para 80 de capital sênior.","A 20% cushion and 25% portfolio loss leave 5 of loss on 80 of senior capital."]}
      },
    ]},
  ];
})();
