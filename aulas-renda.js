/* Aulas do Aprenda. Taxas e valores dos exercícios são hipotéticos. */
(function(){
  "use strict";
  window.AulasRenda=[
    {id:"fiis",nome:["Fundos imobiliários (FIIs)","Real estate funds (FIIs)"],temas:["Aluguéis, vacância, recebíveis e retorno total","Rent, vacancy, receivables and total return"],link:"#/fiis",aulas:[
      {
        titulo:["O FII pagou rendimentos. Você ganhou dinheiro?","Did you profit from the FII’s distributions?"],
        conceito:["Ao comprar uma cota de um fundo de investimento imobiliário, você participa do resultado de uma carteira de imóveis ou de títulos ligados ao setor. Pode receber rendimentos e vender a cota na bolsa se houver comprador.","A Brazilian real estate fund unit gives you a share in a portfolio of properties or real estate securities. You may collect distributions and sell your unit on the exchange if you find a buyer."],
        fatores:["Some ao valor de venda o que recebeu no período e desconte o custo da compra. Uma queda da cota pode consumir toda a renda. O percentual distribuído sozinho deixa essa queda de fora.","Add distributions to sale proceeds, then subtract the purchase cost. A fall in the unit price can wipe out all your income. Distribution yield alone misses this loss."],
        decisao:["Confira no relatório do gestor quanto veio de receitas recorrentes e quanto veio de vendas pontuais. Compare fundos de estratégia parecida no mesmo período e veja se há volume para vender sua posição.","Use the fund report to separate recurring income from one-off sales. Compare similar strategies over the same period and check whether trading volume can accommodate your sale."],
        fontes:[["CVM","https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/fundos-de-investimentos-imobiliarios-fii"],["CVM · FII","https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/fundos-de-investimentos-imobiliarios-fii/principais-riscos"]],
        exemplo:{texto:["Uma cota custou R$ 100. Você guardou os rendimentos sem reinvestir e vendeu a cota um ano depois. Ignore taxas e impostos.","You paid R$100 for one unit, kept distributions in cash and sold after a year. Ignore fees and taxes."],
          campos:[[["Preço de venda","Sale price"],60,140,1,90,"brl"],[["Renda recebida no ano","Income received this year"],0,20,0.5,8,"brl"]],
          rotulo:["Retorno total bruto","Gross total return"],unidade:"%",calcular:(venda,renda)=>venda+renda-100,
          conta:["(Venda + renda − 100) ÷ 100","(Sale price + income − 100) ÷ 100"],
          leitura:["Com R$ 8 de renda, a venda por R$ 92 recupera o valor pago. Experimente um preço menor.","With R$8 in income, a sale at R$92 breaks even. Try a lower price."]}
      },
      {
        titulo:["Como a vacância afeta o aluguel?","How does vacancy affect rent?"],
        conceito:["Um FII de tijolo pode alugar galpões, escritórios ou lojas. Vacância física mede a parcela de área vazia. Aqui usamos a vacância financeira, a parcela da receita potencial que os espaços vazios deixam de gerar.","A property FII may rent out warehouses, offices or stores. Physical vacancy measures empty space. Financial vacancy measures rent lost due to unoccupied units."],
        fatores:["Mesmo vazio, um imóvel pode gerar despesas. Contratos perto do vencimento e inquilinos que ocupam boa parte do prédio aumentam o impacto de uma saída.","An empty property may still incur expenses. Expiring leases and tenants occupying much of a building increase the impact of a departure."],
        decisao:["Leia os maiores contratos, os vencimentos e os aluguéis da região. Quanto tempo o fundo poderia ficar sem o principal inquilino antes de precisar de caixa?","Review the main leases, expiration dates and local rents. How long could the fund manage without its largest tenant before needing cash?"],
        fontes:[["CVM · FII","https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/fundos-de-investimentos-imobiliarios-fii/principais-riscos"]],
        exemplo:{texto:["Um imóvel poderia gerar R$ 100 mil mensais com ocupação plena. Só variam a vacância e as despesas do proprietário.","At full occupancy a building could generate R$100,000 per month. Change only vacancy and landlord expenses."],
          campos:[[["Vacância financeira","Financial vacancy"],0,100,5,15,"%"],[["Despesas mensais","Monthly expenses"],0,40000,1000,20000,"brl"]],
          rotulo:["Aluguel menos despesas","Rent less expenses"],unidade:"brl",calcular:(v,d)=>100000*(1-v/100)-d,
          conta:["100.000 × (1 − vacância) − despesas","100,000 × (1 − vacancy) − expenses"],
          leitura:["Eleve a vacância até o aluguel cobrir apenas as despesas. Este valor se refere ao imóvel, antes dos demais custos do fundo.","Increase vacancy until rent just covers expenses. This is a property-level result before other fund costs."]}
      },
      {
        titulo:["De onde vem a renda do FII de papel?","How does a debt FII earn income?"],
        conceito:["Um FII de papel investe em títulos como os certificados de recebíveis imobiliários (CRI). O pagamento depende do dinheiro que chega de contratos imobiliários, como financiamentos ou aluguéis.","A debt FII can hold real estate receivables certificates (CRIs). Payments depend on cash from underlying contracts such as mortgages or leases."],
        fatores:["Inflação e juros podem mudar os pagamentos. Atrasos, renegociações e perdas de crédito também afetam o resultado. A devolução de principal é diferente da receita de juros.","Inflation and interest rates can change payments. Delays, restructuring and credit losses also affect returns. A principal repayment is distinct from interest income."],
        decisao:["Veja quem deve o dinheiro, o peso de cada devedor e quais garantias existem. Leia os relatórios sobre pagamentos em atraso e avalie quanto seria recuperável após custos.","Identify borrowers, exposures and collateral. Read reports on late payments and estimate how much might be recovered after expenses."],
        fontes:[["CVM · Ativos","https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/fundos-de-investimentos-imobiliarios-fii/politica-de-investimentos-ativos-em-que-os-fii-investem"],["CVM · Riscos","https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/fundos-de-investimentos-imobiliarios-fii/principais-riscos"]],
        exemplo:{texto:["Um devedor não paga e parte da dívida é recuperada. Isole o efeito sobre o patrimônio do fundo, sem juros ou outras mudanças.","One borrower defaults and some principal is recovered. Isolate the effect on fund assets, ignoring interest and other changes."],
          campos:[[["Peso da dívida","Debt weight"],0,50,1,20,"%"],[["Parcela recuperada","Recovery rate"],0,100,5,60,"%"]],
          rotulo:["Impacto no patrimônio","Impact on net assets"],unidade:"%",calcular:(peso,rec)=>-peso*(1-rec/100),
          conta:["−Peso × (1 − recuperação)","−Weight × (1 − recovery)"],
          leitura:["Compare a mesma perda em duas carteiras, uma com 10% nesse devedor e outra com 30%.","Compare the same default in portfolios with 10% and 30% exposure."]}
      },
    ]},
    {id:"tesouro",nome:["Tesouro Direto","Brazilian Treasury bonds"],temas:["Selic, Prefixado, IPCA+, RendA+ e Educa+","Selic, fixed rate, IPCA+, RendA+ and Educa+"],link:"#/tesouro",aulas:[
      {
        titulo:["O Tesouro Selic rende quanto?","How much does Tesouro Selic earn?"],
        conceito:["Comprar um título do Tesouro Direto é emprestar ao governo federal. No Tesouro Selic, o valor acompanha a acumulação diária da taxa Selic, com um ajuste de preço na compra e na venda.","Buying a Treasury bond means lending to Brazil’s federal government. Tesouro Selic follows the compounded daily Selic rate, with price adjustments on purchase and sale."],
        fatores:["A taxa futura pode mudar. A venda antecipada ocorre a preço de mercado. Mesmo um título de baixa oscilação pode cair no curto prazo. Impostos e custódia, quando devidos, reduzem o ganho.","Future rates can change. Early sales use the market price. Even a low-volatility bond can decline briefly. Applicable taxes and custody fees reduce gains."],
        decisao:["Para uma reserva, veja quando o dinheiro chega à conta, inclusive perto de feriados. Compare o resgate líquido na data da despesa e deixe uma margem para atrasos.","For a reserve, check settlement around holidays. Compare net proceeds on the date of your expense and allow for delays."],
        fontes:[["Tesouro Direto","https://tesourodireto.com.br/sobre-o-tesouro/regras-e-regulamento"],["Tesouro · Custos","https://www.tesourodireto.com.br/b/impostos-e-taxas-no-tesouro-direto"]],
        exemplo:{texto:["Estime um ano com a Selic acumulada indicada. Desconsidere ajustes de preço, tributos e taxas para isolar o efeito do indexador.","Model one year at the indicated accumulated Selic rate. Ignore price adjustments, taxes and fees to isolate the benchmark."],
          campos:[[["Aplicação","Investment"],1000,50000,500,10000,"brl"],[["Selic acumulada","Accumulated Selic rate"],0,20,0.5,10,"%"]],
          rotulo:["Juros brutos estimados","Estimated gross interest"],unidade:"brl",calcular:(valor,taxa)=>valor*taxa/100,
          conta:["Aplicação × Selic acumulada","Investment × accumulated Selic rate"],
          leitura:["Baixe a taxa pela metade. Quanto da despesa planejada os juros ainda cobririam?","Halve the rate. How much of the planned expense could the interest still cover?"]}
      },
      {
        titulo:["Por que o Prefixado cai quando os juros sobem?","Why can fixed-rate prices fall when rates rise?"],
        conceito:["No Tesouro Prefixado sem cupons, uma unidade inteira paga R$ 1.000 brutos no vencimento. A diferença entre esse pagamento e o preço de compra determina o ganho até lá.","A whole zero-coupon Tesouro Prefixado bond pays R$1,000 gross at maturity. Your gain to maturity is that amount less the price paid."],
        fatores:["Se o mercado passar a exigir juros maiores, pagará menos hoje pelos mesmos R$ 1.000 futuros. Quanto mais distante o pagamento, maior tende a ser a oscilação. A inflação reduz o poder de compra.","When markets demand higher yields, they pay less today for the same future R$1,000. Longer maturities tend to fluctuate more. Inflation erodes purchasing power."],
        decisao:["Faça coincidir o vencimento com a data do gasto. Se precisar vender antes, simule uma taxa maior e compare o preço resultante com o que pagou.","Match maturity to your spending date. If you might sell early, test a higher yield and compare the resulting price with your purchase price."],
        fontes:[["Tesouro · Preços","https://www.tesourodireto.com.br/produtos/dados-sobre-titulos/rendimento-dos-titulos"],["Tesouro Direto","https://tesourodireto.com.br/sobre-o-tesouro/regras-e-regulamento"]],
        exemplo:{texto:["Calcule o preço teórico de R$ 1.000 no vencimento. Anos inteiros, sem impostos, custos ou diferença entre compra e venda.","Price R$1,000 due at maturity using whole years and ignoring taxes, fees and trading spreads."],
          campos:[[["Taxa exigida ao ano","Required annual yield"],1,25,0.5,10,"%"],[["Tempo até vencer","Time to maturity"],1,15,1,5,"anos"]],
          rotulo:["Preço teórico hoje","Theoretical price today"],unidade:"brl",calcular:(taxa,anos)=>1000/(1+taxa/100)**anos,
          conta:["1.000 ÷ (1 + taxa) elevado ao prazo","1,000 ÷ (1 + yield) raised to the number of years"],
          leitura:["Compare 10% e 12% com um ano até o pagamento. Repita com dez anos.","Compare 10% and 12% with one year to maturity. Repeat with ten years."]}
      },
      {
        titulo:["O que o IPCA+ protege?","What does IPCA+ protect?"],
        conceito:["O Tesouro IPCA+ combina a variação de um índice de preços com uma taxa real contratada. Na versão sem juros semestrais, o pagamento ocorre no vencimento.","Tesouro IPCA+ combines inflation measured by the IPCA index with a contracted real yield. The version without coupons pays at maturity."],
        fatores:["A taxa real de mercado afeta o preço na venda antecipada. Mesmo com inflação positiva, você pode ter prejuízo ao vender. O imposto sobre o ganho nominal reduz o ganho real líquido.","Market real yields affect early sale prices. You can lose money even during inflation if you sell. Taxes on nominal gains reduce net real returns."],
        decisao:["Confira se o prazo combina com a meta. Compare a inflação do seu gasto, como uma mensalidade, com o IPCA e estime o resultado após impostos e taxas.","Match maturity to your goal. Compare inflation in your specific expense, such as tuition, to IPCA and estimate returns after taxes and fees."],
        fontes:[["Tesouro Direto","https://tesourodireto.com.br/sobre-o-tesouro/regras-e-regulamento"],["Tesouro · Preços","https://www.tesourodireto.com.br/produtos/dados-sobre-titulos/rendimento-dos-titulos"]],
        exemplo:{texto:["Um ano de remuneração contratada, sem venda antecipada, tributos ou custos. As duas taxas se combinam por multiplicação.","One year of contracted accrual without early sale, taxes or costs. The two factors multiply."],
          campos:[[["IPCA no ano","Annual IPCA inflation"],0,15,0.5,5,"%"],[["Taxa real anual","Annual real yield"],0,10,0.5,6,"%"]],
          rotulo:["Retorno nominal bruto","Gross nominal return"],unidade:"%",calcular:(ipca,real)=>((1+ipca/100)*(1+real/100)-1)*100,
          conta:["(1 + IPCA) × (1 + taxa real) − 1","(1 + inflation) × (1 + real yield) − 1"],
          leitura:["A inflação de 5% com taxa real de 6% dá 11,3% brutos. Quanto disso é ganho de poder de compra antes de impostos?","With 5% inflation and a 6% real yield, gross return is 11.3%. How much represents purchasing power before tax?"]}
      },
      {
        titulo:["Quando escolher juros semestrais?","When do semiannual coupons fit?"],
        conceito:["Algumas versões do Tesouro Prefixado e do IPCA+ pagam juros a cada seis meses. O principal é devolvido no vencimento. A taxa do cupom e a rentabilidade da compra são medidas diferentes.","Some fixed-rate and IPCA+ bonds pay interest every six months. Principal is repaid at maturity. Coupon rate and yield at purchase are different measures."],
        fatores:["Cada pagamento pode ter impostos. Se você reinveste, a taxa disponível na data do cupom afeta o saldo final. Se gastar o dinheiro, ele deixa de render.","Coupons can be taxable. Reinvestment rates at each payment date affect final wealth. Spent coupons stop compounding."],
        decisao:["Compare as datas dos cupons às suas despesas e o valor líquido total no fim do prazo. Se o objetivo é acumular, teste o risco de ter de reinvestir a taxas menores.","Match payment dates to expenses and compare total after-tax wealth. For long-term savings, consider the risk of reinvesting at lower rates."],
        fontes:[["Tesouro Direto","https://tesourodireto.com.br/sobre-o-tesouro/regras-e-regulamento"],["Tesouro · Custos","https://www.tesourodireto.com.br/b/impostos-e-taxas-no-tesouro-direto"]],
        exemplo:{texto:["Você já recebeu um cupom líquido e pode reinvesti-lo por um ano. Calcule só o juro do reinvestimento.","You received one net coupon and can reinvest it for one year. Calculate just the extra interest."],
          campos:[[["Cupom líquido","Net coupon"],50,1000,50,500,"brl"],[["Taxa líquida anual","Net annual rate"],0,20,0.5,8,"%"]],
          rotulo:["Juro adicional","Extra interest"],unidade:"brl",calcular:(cupom,taxa)=>cupom*taxa/100,
          conta:["Cupom × taxa líquida","Coupon × net rate"],
          leitura:["Quanto deixaria de acumular se gastasse o cupom inteiro hoje?","How much extra interest would you give up by spending the whole coupon now?"]}
      },
      {
        titulo:["Como planejar a renda do RendA+ e do Educa+?","How do RendA+ and Educa+ payments work?"],
        conceito:["O RendA+ paga 240 parcelas mensais ao longo de 20 anos. O Educa+ paga 60 ao longo de 5 anos. O ano no nome indica o começo dos pagamentos. Cada parcela inclui parte do principal.","RendA+ pays 240 monthly installments over 20 years. Educa+ pays 60 over 5 years. The year in the name indicates when payments begin. Each includes part of the principal."],
        fatores:["Os fluxos são corrigidos pelo IPCA e remunerados pela taxa real. A taxa contratada, o prazo até a conversão e a quantidade comprada afetam a renda. A venda antecipada depende das regras de carência e do preço de mercado.","Payments reflect IPCA inflation and real interest. Purchase yield, time until payments and units held affect income. Early sales depend on lockups and market prices."],
        decisao:["Escolha o primeiro ano de recebimento, confira até quando a renda dura e estime a diferença para a sua despesa. Como vai pagar o que faltar depois da última parcela?","Choose when payments should begin, check when they end and estimate any shortfall. How will you cover expenses after the last installment?"],
        fontes:[["Tesouro Direto","https://tesourodireto.com.br/sobre-o-tesouro/regras-e-regulamento"],["Tesouro Educa+","https://tesourodireto.com.br/produtos/titulos/educa-mais"]],
        exemplo:{texto:["Compare a parcela líquida estimada e sua despesa mensal, ambas em reais de hoje. O exercício mede a cobertura, sem projetar o preço de compra do título.","Compare estimated net payments with expenses, both in today’s reais. This measures coverage without pricing the bond."],
          campos:[[["Parcela mensal","Monthly payment"],0,8000,100,1500,"brl"],[["Despesa mensal","Monthly expense"],100,8000,100,2000,"brl"]],
          rotulo:["Saldo mensal durante os pagamentos","Monthly balance during payouts"],unidade:"brl",calcular:(renda,gasto)=>renda-gasto,
          conta:["Parcela − despesa","Payment − expense"],
          leitura:["Aumente a despesa. Quanto precisaria vir de outra fonte até o fim dos pagamentos?","Raise expenses. How much would have to come from another source until the payments end?"]}
      },
    ]},
    {id:"credito",nome:["Renda fixa privada","Private fixed income"],temas:["CDB, RDB, LCI, LCA, debêntures, CRI e CRA","Bank deposits, corporate bonds and receivables"],link:"#/carteira",aulas:[
      {
        titulo:["Quanto rende um CDB ligado ao CDI?","How much can a CDI-linked CDB earn?"],
        conceito:["Um CDB ou RDB representa dinheiro emprestado a uma instituição financeira. O contrato pode fixar a taxa ou vinculá-la a um índice. O CDI é uma referência de juros entre bancos.","A CDB or RDB represents a loan to a financial institution. Its rate may be fixed or linked to a benchmark. CDI reflects interbank rates in Brazil."],
        fatores:["Um CDB de 110% do CDI aplica esse percentual sobre a taxa diária. Se os juros caem, o ganho futuro pode diminuir. Impostos e risco de crédito também importam.","A CDB paying 110% of CDI applies that factor to the daily rate. Falling rates can reduce future earnings. Taxes and credit risk also matter."],
        decisao:["Compare instituições, prazos, condições de resgate e regras do Fundo Garantidor de Créditos (FGC). Confira a exposição total ao mesmo conglomerado e se o dinheiro estará disponível quando precisar.","Compare issuers, maturities, withdrawal terms and deposit protection rules under Brazil’s FGC. Check total exposure to the same group and when cash becomes available."],
        fontes:[["CVM","https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/titulos-bancarios"]],
        exemplo:{texto:["Suponha CDI anual constante e 252 dias úteis iguais. Calcule o ganho bruto com capitalização diária.","Assume a constant annual CDI and 252 identical business days. Compute gross returns with daily compounding."],
          campos:[[["CDI anual","Annual CDI"],0,20,0.5,10,"%"],[["Percentual do CDI","Percentage of CDI"],70,140,1,110,"%"]],
          rotulo:["Retorno bruto em um ano","Gross one-year return"],unidade:"%",calcular:(cdi,p)=>100*((1+((1+cdi/100)**(1/252)-1)*p/100)**252-1),
          conta:["Aplique o percentual à taxa diária equivalente e acumule os 252 fatores diários.","Multiply the equivalent daily rate by the agreed percentage and compound for 252 business days."],
          leitura:["Teste 100% do CDI. O resultado deve coincidir com a taxa anual usada no exemplo.","Try 100% of CDI. The result should match the annual benchmark."]}
      },
      {
        titulo:["Como comparar LCI, LCA e CDB?","How do LCI, LCA and CDB offers compare?"],
        conceito:["LCI e LCA são letras de crédito emitidas por instituições financeiras, com lastro ligado ao setor imobiliário e ao agronegócio, respectivamente. O pagamento é obrigação do emissor.","LCIs and LCAs are issued by financial institutions and backed by real estate and agricultural credit, respectively. The issuer owes the payment."],
        fatores:["Carência, vencimento, indexador e impostos mudam o resultado. Uma taxa bruta maior pode render menos depois dos impostos.","Lockups, maturity, benchmarks and taxes affect proceeds. A higher gross rate may leave less after tax on earnings."],
        decisao:["Compare propostas no mesmo prazo e com risco semelhante. Verifique tributação e cobertura do FGC para cada uma. Antecipe como pagaria uma despesa durante a carência.","Compare similar risks over the same period. Check applicable taxes and FGC coverage for each product. Plan how to meet expenses during the lockup."],
        fontes:[["CVM","https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/titulos-bancarios"]],
        exemplo:{texto:["Que taxa líquida uma letra precisaria igualar? Aplique ao ganho de um CDB uma alíquota hipotética. Sem outros custos.","What net rate would the other product need to match? Apply a hypothetical tax rate to CDB earnings. Ignore other costs."],
          campos:[[["Retorno bruto do CDB","Gross CDB return"],0,25,0.5,12,"%"],[["Imposto sobre o ganho","Tax on earnings"],0,30,0.5,15,"%"]],
          rotulo:["Retorno líquido no período","Net return over the period"],unidade:"%",calcular:(taxa,ir)=>taxa*(1-ir/100),
          conta:["Retorno bruto × (1 − imposto)","Gross return × (1 − tax rate)"],
          leitura:["Uma letra com ganho líquido de 10% supera o resultado? Mude a taxa do CDB para achar o ponto de equilíbrio.","Would a net 10% beat this? Adjust the CDB rate to find the break-even point."]}
      },
      {
        titulo:["Quem paga a debênture?","Who pays a corporate bond?"],
        conceito:["Comprar uma debênture é emprestar a uma empresa. A escritura define juros, devolução do principal, garantias e condições para vencimento antecipado.","Buying a debenture means lending to a company. The bond terms set interest, principal repayment, collateral and early maturity conditions."],
        fatores:["Uma piora no risco da empresa pode derrubar o preço antes do vencimento. Atrasos ou inadimplência podem comprometer o pagamento. Debêntures não têm cobertura do FGC.","Deteriorating credit can lower the market price before maturity. Late payments or default may reduce proceeds. Debentures have no FGC protection."],
        decisao:["Examine geração de caixa, dívidas a vencer e garantias. Compare com um título público de prazo e indexador semelhantes. O ganho adicional compensa o risco e a dificuldade de venda?","Review cash generation, debt maturities and collateral. Compare with a government bond of similar term and benchmark. Is the extra yield enough for credit and liquidity risks?"],
        fontes:[["CVM","https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/debentures"]],
        exemplo:{texto:["Compare duas taxas anuais brutas com o mesmo indexador, prazo e fluxo de pagamentos. A diferença é o prêmio oferecido.","Compare two annual gross yields with the same benchmark, maturity and payment schedule. The difference is the offered spread."],
          campos:[[["Taxa da empresa","Corporate yield"],1,25,0.5,14,"%"],[["Taxa pública","Treasury yield"],1,20,0.5,12,"%"]],
          rotulo:["Prêmio anual oferecido","Offered annual spread"],unidade:"pp",calcular:(a,b)=>a-b,
          conta:["Taxa da empresa − taxa pública","Corporate yield − government yield"],
          leitura:["O prêmio é uma diferença de taxas. Uma perda de crédito pode ultrapassar vários anos desse prêmio.","This spread is a difference in yields. A credit loss can exceed several years of spread."]}
      },
      {
        titulo:["O que sustenta um CRI ou CRA?","What backs a CRI or CRA?"],
        conceito:["Uma securitizadora reúne direitos de receber pagamentos e emite certificados ligados a esses fluxos. O CRI tem origem imobiliária. O CRA está ligado ao agronegócio.","A securitization company pools payment rights and issues certificates linked to that cash flow. CRIs are tied to real estate and CRAs to agribusiness."],
        fatores:["Atrasos dos devedores, liquidação antecipada e a ordem de prioridade dos pagamentos alteram o que chega ao investidor. Não há cobertura do FGC.","Late payments, prepayments and the priority of claims affect proceeds. FGC protection does not apply."],
        decisao:["Leia o termo de securitização. Confira devedores, concentração, garantias e quem absorve a primeira perda. Simule uma recuperação parcial antes de comparar taxas.","Read the offering terms. Identify borrowers, concentration, collateral and who absorbs the first loss. Test partial recovery before comparing yields."],
        fontes:[["CVM · Recebíveis","https://www.gov.br/investidor/pt-br/educacional/publicacoes-educacionais/livros-cvm/livro-top-planejamento-financeiro-pessoal/%40%40display-file/file#page=107"]],
        exemplo:{texto:["De R$ 10 mil em recebíveis, uma parte atrasa. Estime a perda após recuperação parcial, sem garantias extras nem juros.","A share of R$10,000 in receivables falls overdue. Estimate the loss after partial recovery with no extra collateral or interest."],
          campos:[[["Parcela atrasada","Overdue share"],0,100,5,20,"%"],[["Recuperação","Recovery"],0,100,5,50,"%"]],
          rotulo:["Impacto no principal","Impact on principal"],unidade:"brl",calcular:(a,r)=>-100*a*(1-r/100),
          conta:["−10.000 × atraso × (1 − recuperação)","−10,000 × overdue share × (1 − recovery)"],
          leitura:["Se todo o atraso for recuperado, o principal volta. Ainda resta o custo de ter esperado.","Full recovery restores principal, but waiting still has a cost."]}
      },
    ]},
    {id:"fiagro",nome:["Fiagros","Fiagros"],temas:["Crédito rural, terras e riscos da safra","Rural credit, farmland and harvest risk"],link:"#/movimentacoes",aulas:[
      {
        titulo:["Como a safra chega ao resultado do Fiagro?","How can harvests affect a Fiagro?"],
        conceito:["O Fiagro reúne investimentos na cadeia do agronegócio. Conforme o regulamento, a carteira pode ter recebíveis, imóveis rurais, participações e cotas de outros fundos.","Fiagros invest in Brazil’s agricultural supply chains. Depending on fund rules, holdings can include receivables, farmland, equity stakes and units in other funds."],
        fatores:["Uma safra ruim pode reduzir a capacidade de pagamento dos produtores. A concentração numa região ou cultura amplia o impacto. Juros, arrendamentos e preço da cota também contam.","Poor harvests can impair borrowers’ ability to pay. Concentration in one region or crop magnifies this risk. Interest rates, lease payments and unit prices also matter."],
        decisao:["Identifique a fonte dos pagamentos e o risco compartilhado entre os devedores. Compare regiões, culturas, seguros, garantias e prazos de dívida com as épocas de colheita.","Identify income sources and common risks across borrowers. Compare regions, crops, insurance, collateral and debt maturities against harvest dates."],
        fontes:[["CVM","https://www.gov.br/cvm/pt-br/assuntos/noticias/2024/cvm-publica-norma-dos-fundos-de-investimento-nas-cadeias-produtivas-do-agronegocio-fiagro"]],
        exemplo:{texto:["Um conjunto de produtores de uma região sofre uma perda. Considere o restante da carteira estável, sem alavancagem.","A group of borrowers in one region incurs a loss. Assume no leverage and no change elsewhere."],
          campos:[[["Peso da região","Regional exposure"],0,100,5,40,"%"],[["Perda nessas operações","Loss on these assets"],0,100,5,25,"%"]],
          rotulo:["Impacto no fundo","Fund impact"],unidade:"%",calcular:(peso,perda)=>-peso*perda/100,
          conta:["−Peso da região × perda local","−Regional weight × local loss"],
          leitura:["Reduza a exposição à região e compare os resultados. Vários devedores podem sofrer com a mesma seca.","Cut the regional exposure and compare. Several borrowers can be hit by the same drought."]}
      },
    ]},
  ];
})();
