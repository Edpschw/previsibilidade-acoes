/* Situações hipotéticas. As taxas dos controles não são cotações nem previsões. */
(function(){
  "use strict";
  const antes="https://www.gov.br/investidor/pt-br/investir/antes-de-investir/";
  const objetivo=["CVM",antes+"defina-seus-objetivos/qual-o-melhor-investimento"];
  const liquidez=["CVM",antes+"entenda-as-caracteristicas-dos-investimentos/liquidez"];
  const risco=["CVM",antes+"entenda-as-caracteristicas-dos-investimentos/risco-e-a-relacao-risco-x-retorno"];
  const susep=["SUSEP","https://www.gov.br/susep/pt-br/assuntos/meu-futuro-seguro/seguros-previdencia-e-capitalizacao/providencia-complementar-aberta/pgbl-vgbl"];
  window.AulasPlanejamento=[
    {id:"decisoes",nome:["Como decidir","Making a decision"],temas:["Objetivo, retorno real e diversificação","Goals, real returns and diversification"],link:"#/classes",aulas:[
      {
        titulo:["Quando você vai precisar do dinheiro?","When will you need the money?"],
        conceito:["Imagine uma matrícula para pagar em seis meses. O dinheiro precisa estar disponível naquele dia. Liquidez é a facilidade de transformar um investimento em dinheiro a um preço aceitável.",
          "Imagine a tuition bill due in six months. You need the cash on that date. Liquidity is the ease of turning an investment into cash at an acceptable price."],
        fatores:["Carência limita quando você pode pedir o resgate. A liquidação determina quando o dinheiro chega. Se precisar vender antes do vencimento, o preço pode estar abaixo do que você pagou.",
          "A lockup limits when you can request a withdrawal. Settlement determines when cash arrives. If you sell before maturity, you may receive less than you paid."],
        decisao:["Anote o valor, a data e quanto pode faltar sem comprometer a meta. Descarte opções que só liberem o dinheiro depois dessa data. Entre as demais, compare o valor líquido em um cenário ruim.",
          "Write down the amount, the date and the shortfall you can afford. Rule out investments that release cash too late. Compare what the others would pay after costs in a bad scenario."],
        fontes:[objetivo,["CVM · Perfil",antes+"respeite-o-seu-perfil-de-investidor/entenda-o-suitability"]],
        exemplo:{texto:["A matrícula custa 5.000. Você terá de vender o investimento no dia do pagamento. Quanto sobra ou falta se o preço cair?",
          "Tuition costs 5,000. You must sell the investment on the due date. What is the surplus or shortfall if the price falls?"],
          campos:[[["Valor aplicado","Amount invested"],4000,7000,100,5200,"un"],[["Queda até a venda","Loss before sale"],0,30,1,5,"%"]],
          rotulo:["Saldo após a matrícula","Surplus or shortfall"],calcular:(valor,queda)=>valor*(1-queda/100)-5000,unidade:"un",
          conta:["Aplicação × (1 − queda) − 5.000","Investment × (1 − loss) − 5,000"],
          leitura:["Mantenha a queda em 5% e aumente o valor inicial até cobrir a matrícula. Você conseguiria guardar essa diferença a tempo?",
            "Keep the loss at 5% and increase the initial amount until tuition is covered. Could you save the difference in time?"]}
      },{
        titulo:["Seu dinheiro passou a comprar mais?","Can your money buy more?"],
        conceito:["O retorno nominal mostra quanto o saldo cresceu sem novos aportes. O retorno real desconta a alta dos preços. Se o investimento e o custo do seu objetivo subirem na mesma proporção, seu poder de compra fica igual.",
          "Nominal return measures growth without new contributions. Real return accounts for rising prices. If the investment and your goal's cost rise by the same percentage, purchasing power is unchanged."],
        fatores:["Desconte custos e impostos antes da comparação. O IPCA acompanha uma cesta de consumo. A mensalidade de uma escola ou o aluguel da sua cidade podem seguir outro ritmo.",
          "Deduct fees and taxes before comparing. Brazil's IPCA tracks a basket of consumer prices. Tuition or local rents may rise at a different pace."],
        decisao:["Compare alternativas no mesmo prazo e na moeda da futura despesa. Para uma meta em dólares, refaça a conta em dólares antes de concluir que a maior taxa em reais é melhor.",
          "Use the same time horizon and the currency of the future expense. For a goal in dollars, compare dollar returns before choosing the higher rate quoted in reais."],
        fontes:[objetivo,["CVM · Rentabilidade real","https://www.gov.br/investidor/pt-br/itens-glossario/q-r"]],
        exemplo:{texto:["Compare a alta líquida do investimento e a do preço de uma mesma cesta em um ano.","Compare a year's net investment return with the price increase of the same basket."],
          campos:[[["Retorno líquido","Net return"],-10,25,.5,10,"%"],[["Inflação","Inflation"],0,20,.5,6,"%"]],
          rotulo:["Ganho real","Real return"],calcular:(retorno,inflacao)=>100*((100+retorno)/(100+inflacao)-1),unidade:"%",
          conta:["(1 + retorno líquido) ÷ (1 + inflação) − 1","(1 + net return) ÷ (1 + inflation) − 1"],
          leitura:["Aproxime a inflação do retorno. Quando os dois se igualam, o saldo subiu, mas compra a mesma cesta.","Move inflation toward the return. At the same positive rate, a larger balance buys the same basket."]}
      },{
        titulo:["Quantos riscos diferentes você tem?","How many different risks do you own?"],
        conceito:["Uma ação de banco, um ETF que contém essa ação e um título do mesmo banco são três produtos expostos ao mesmo grupo. Diversificar exige olhar o que existe dentro de cada um.",
          "A bank stock, an ETF holding it and a bond issued by the bank are three products linked to the same group. Look inside each product to check diversification."],
        fatores:["O impacto de uma perda depende do peso da posição. Juros, câmbio e atividade econômica podem afetar vários ativos ao mesmo tempo. As perdas de acionistas e credores podem ser diferentes.",
          "Position size determines the impact of a loss. Rates, currencies and the economy can affect many holdings at once. Shareholders and creditors may face different losses."],
        decisao:["Some as exposições diretas e indiretas a cada emissor e setor. Se uma queda conjunta ameaçar sua meta, refaça a conta com um peso menor e veja quanto risco ainda sobra.",
          "Add direct and indirect exposure to each issuer and sector. If a joint fall threatens your goal, try a smaller weight and see how much risk remains."],
        fontes:[risco,["CVM · ETFs","https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/etfs/como-reduzir-o-risco"]],
        exemplo:{texto:["Um setor sofre uma queda. Os demais investimentos ficam estáveis. Qual é a variação da carteira?",
          "One sector falls while the rest of the portfolio stays flat. How much does the whole portfolio change?"],
          campos:[[["Peso do setor","Sector weight"],0,100,1,25,"%"],[["Queda no setor","Sector loss"],0,100,1,40,"%"]],
          rotulo:["Variação da carteira","Portfolio return"],calcular:(peso,queda)=>-peso*queda/100,unidade:"%",
          conta:["− peso × queda","− weight × loss"],
          leitura:["Reduza o peso pela metade. Repita o exercício para outro setor que possa cair junto.","Halve the weight. Repeat for a second sector that could fall at the same time."]}
      }
    ]},
    {id:"caixa",nome:["Caixa e poupança","Cash and savings"],temas:["Reserva, liquidez e aniversário da poupança","Reserves, access to cash and savings interest"],link:"#/carteira",aulas:[
      {
        titulo:["Quanto tempo a reserva cobre?","How long will your reserve last?"],
        conceito:["Caixa é dinheiro disponível para pagar contas. Um saldo parado pode perder poder de compra. Uma reserva aplicada também precisa estar acessível quando surgir uma emergência.",
          "Cash is money available to pay bills. Idle balances can lose purchasing power. An invested reserve needs to be accessible when an emergency arises."],
        fatores:["Considere gastos essenciais e a estabilidade da sua renda. Confira horários de resgate, fins de semana, prazos e o valor líquido que chegaria à conta.",
          "Consider essential expenses and income stability. Check withdrawal windows, weekend access, settlement delays and how much cash would reach your account."],
        decisao:["Simule uma despesa hoje à noite. Separe o que conseguiria pagar imediatamente da parcela que depende de uma venda ou de um resgate futuro.",
          "Imagine a bill due tonight. Separate what you could pay immediately from amounts that depend on a sale or a future withdrawal."],
        fontes:[liquidez],exemplo:{texto:["Sem novas entradas ou juros, divida o dinheiro acessível pelos gastos mensais.","With no income or interest, divide accessible cash by monthly expenses."],
          campos:[[["Dinheiro disponível","Available cash"],0,60000,500,18000,"un"],[["Gasto essencial mensal","Monthly essentials"],500,12000,250,3000,"un"]],
          rotulo:["Tempo de cobertura","Time covered"],unidade:"meses",calcular:(caixa,gasto)=>caixa/gasto,
          conta:["Caixa disponível ÷ gasto mensal","Available cash ÷ monthly expenses"],
          leitura:["Aumente os gastos para prever uma despesa médica. O prazo que sobrou é suficiente para recompor sua renda?","Raise expenses to include a medical bill. Is the remaining time enough to replace your income?"]}
      },{
        titulo:["Quando a poupança rende?","When does a savings deposit earn interest?"],
        conceito:["Na poupança brasileira de pessoa física, a remuneração é creditada no aniversário de cada depósito. O cálculo considera o menor saldo do período mensal.",
          "Brazilian savings deposits held by individuals earn interest on each deposit's monthly anniversary. The lowest balance during the period determines the interest base."],
        fatores:["A remuneração depende da regra aplicável ao depósito, da taxa referencial (TR) e, para depósitos novos, da meta Selic. Um saque antes do aniversário reduz a base que recebe juros.",
          "Interest depends on the deposit rules, Brazil's TR reference rate and, for newer deposits, the Selic target. An early withdrawal reduces the balance that earns interest."],
        decisao:["Confira a data de aniversário de cada depósito e o prazo da conta a pagar. Compare o juro que perderia ao sacar agora com a multa de um possível atraso.",
          "Check each anniversary and the bill's due date. Compare the interest lost by withdrawing now with any late payment penalty."],
        fontes:[["BCB","https://www.bcb.gov.br/estatisticas/remuneradepositospoupanca"]],
        exemplo:{texto:["Depósito único de R$ 5.000, com um saque antes do aniversário. A taxa mensal é hipotética.","A single R$5,000 deposit with one withdrawal before the anniversary. The monthly rate is hypothetical."],
          campos:[[["Saque antecipado","Early withdrawal"],0,5000,100,1000,"brl"],[["Taxa mensal","Monthly rate"],0,1,.05,.5,"%"]],
          rotulo:["Juros no aniversário","Interest on the anniversary"],unidade:"brl",calcular:(saque,taxa)=>(5000-saque)*taxa/100,
          conta:["(R$ 5.000 − saque) × taxa do mês","(R$5,000 − withdrawal) × monthly rate"],
          leitura:["Leve o saque ao valor total. Não sobra saldo desse depósito para receber juros no aniversário.","Withdraw the full deposit. No balance remains to earn interest on its anniversary."]}
      }
    ]},
    {id:"previdencia",nome:["Previdência privada","Private retirement plans"],temas:["PGBL, VGBL, taxas e resgate","PGBL, VGBL, fees and withdrawals"],link:"#/carteira",aulas:[
      {
        titulo:["Que parte do resgate paga imposto?","How much of a withdrawal is taxable?"],
        conceito:["O PGBL é um plano de previdência aberta. O VGBL é um seguro de pessoas com cobertura por sobrevivência. Ambos permitem acumular recursos e, conforme o contrato, resgatar ou receber renda.",
          "PGBL is an open pension plan. VGBL is a form of life insurance with a survival benefit. Both allow you to accumulate assets and take withdrawals or income under the contract."],
        fatores:["No PGBL, o IR incide sobre o total resgatado e as contribuições podem ser dedutíveis sob condições. No VGBL, o IR incide sobre os rendimentos e os aportes não dão essa dedução.",
          "PGBL withdrawals are taxed on the full amount, and contributions may qualify for a deduction. With VGBL, only gains are taxed and payments do not qualify for that deduction."],
        decisao:["Verifique se você consegue aproveitar a dedução, o regime tributário, a carência e a data prevista do resgate. Compare o resultado líquido ao longo de todo o plano.",
          "Check whether you qualify for deductions, the tax regime, the lockup and the withdrawal date. Compare the after-tax result over the full life of the plan."],
        fontes:[susep],exemplo:{texto:["No resgate total de um VGBL com ganho, quanto entra na base do IR? Para um PGBL, a base seria o saldo total.","If you withdraw a profitable VGBL in full, how much is taxable? The PGBL tax base would be the entire balance."],
          campos:[[["Total aportado","Total paid in"],1000,20000,500,10000,"brl"],[["Saldo no resgate","Balance at withdrawal"],20000,50000,500,25000,"brl"]],
          rotulo:["Base de IR do VGBL","VGBL tax base"],unidade:"brl",calcular:(aporte,saldo)=>saldo-aporte,
          conta:["Saldo − aportes","Balance − contributions"],
          leitura:["Esta é a base de cálculo. Para chegar ao imposto a pagar, ainda é preciso aplicar as regras tributárias do plano.","This is the taxable amount. The actual tax depends on the plan's tax rules."]}
      },{
        titulo:["Quanto uma taxa pesa em vinte anos?","What does a fee cost over twenty years?"],
        conceito:["O saldo na fase de acumulação acompanha o fundo escolhido. A carteira pode ter títulos, ações ou uma combinação. Dois planos do mesmo tipo podem correr riscos bem diferentes.",
          "During accumulation, your balance follows the chosen fund. It can hold bonds, stocks or both. Two plans of the same type can take very different risks."],
        fatores:["A taxa de administração reduz a rentabilidade. O carregamento pode consumir parte do aporte ou incidir na saída. Cada valor descontado deixa de render no futuro.",
          "Management fees reduce returns. A load may take part of your contribution or be charged at withdrawal. Money paid in fees stops compounding."],
        decisao:["Compare fundos de risco parecido e confira o custo total, a portabilidade e as regras de conversão em renda. Evite descontar de novo uma taxa já refletida no valor da cota.",
          "Compare similar risks and check total cost, transfer terms and income conversion rules. Avoid subtracting a fee already reflected in the unit price."],
        fontes:[susep],exemplo:{texto:["Dois planos recebem 10.000 uma única vez. Um rende 7% ao ano. No outro, os custos reduzem esse retorno em alguns pontos percentuais. Sem impostos.",
          "Two plans start with 10,000. One earns 7% a year. In the other, costs reduce this return by a few percentage points. Taxes excluded."],
          campos:[[["Redução anual","Annual drag"],0,3,.1,1,"pp"],[["Prazo","Time horizon"],1,40,1,20,"anos"]],
          rotulo:["Diferença de saldo","Balance gap"],unidade:"un",calcular:(custo,prazo)=>10000*(1.07**prazo-(1.07-custo/100)**prazo),
          conta:["Saldo a 7% − saldo à taxa menor, com juros compostos","Balance at 7% − balance at the lower rate, compounded annually"],
          leitura:["Compare dez e vinte anos. A diferença inclui os juros que o dinheiro gasto em taxas teria gerado.","Compare ten and twenty years. The gap includes the earnings that money spent on fees could have generated."]}
      }
    ]},
    {id:"outros",nome:["Outros bens e direitos","Other assets and claims"],temas:["Saldos manuais, custos e valor de venda","Manual balances, costs and resale value"],link:"#/carteira",aulas:[{
      titulo:["Quanto sobraria se você vendesse hoje?","How much would a sale leave you today?"],
      conceito:["Um saldo manual registra o valor estimado de um bem ou direito em uma data. Guarde o custo, a fonte e a data da avaliação. Um único saldo é insuficiente para calcular o retorno histórico.",
        "A manual balance records the estimated value of an asset or claim on a date. Keep its cost, valuation source and date. A single balance cannot establish past returns."],
      fatores:["Em um imóvel, por exemplo, aluguel recebido, manutenção, tempo sem inquilino e comissão de venda alteram o ganho. O preço de anúncio pode ficar longe da oferta de um comprador.",
        "For property, rent, maintenance, vacancy and selling fees change your gain. Asking prices can differ considerably from actual offers."],
      decisao:["Compare propostas reais, estime custos de saída e registre rendas e novos aportes separadamente. Se a venda demorar, que outra fonte cobriria a despesa?",
        "Compare actual offers, estimate exit costs and track income separately from new investments. If a sale takes time, what else could cover the expense?"],
      fontes:[liquidez,risco],exemplo:{texto:["Bem comprado por 100.000, sem renda, impostos ou gastos de manutenção neste exemplo. A venda tem uma comissão.","An asset cost 100,000. Assume no income, taxes or maintenance in this example. A commission applies on sale."],
        campos:[[["Oferta recebida","Offer received"],60000,150000,1000,105000,"un"],[["Comissão de venda","Selling commission"],0,10,.5,5,"%"]],
        rotulo:["Ganho após comissão","Return after commission"],unidade:"%",calcular:(oferta,comissao)=>(oferta*(1-comissao/100)/100000-1)*100,
        conta:["Venda líquida ÷ custo de compra − 1","Net proceeds ÷ purchase cost − 1"],
        leitura:["Quanto o comprador teria de oferecer para você recuperar o custo de compra depois de pagar a comissão?","How much would a buyer need to offer for you to recover the purchase cost after commission?"]}
    }]}
  ];
})();
