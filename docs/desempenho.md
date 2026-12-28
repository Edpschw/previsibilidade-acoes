# Desempenho da carteira

## Onde acompanhar os investimentos

- **Carteira → Visão geral** (`#/`, `#/carteira` e o antigo `#/ativos`) reúne patrimônio, composição, rendimentos e balanços. O ano selecionado nas barras ou na lista muda o resultado por ativo. Saldo e peso continuam atuais. A comparação abre até cinco empresas diferentes, com as maiores posições em ações cobertas.
- **Desempenho** (`#/desempenho`) abre a evolução da carteira. A comparação com os índices depende de histórico e fluxos completos. O resultado do pregão e a agenda de proventos usam a carteira de operações.
- **Movimentações** (`#/movimentacoes`) concentra lançamentos, exportação, saldos manuais e extratos da B3. Os botões de importação e registro abrem os formulários. Escolher um arquivo abre a conferência. Só a aprovação grava os dados.
- **Mercado** abre o resumo diário e reúne ações, FIIs, Tesouro, agenda e lucros. **Análises** reúne comparadores, ranking, gráficos e simulador. **Favoritos** mantém a lista de acompanhamento separada das posições.

A rentabilidade por cotas acompanha a parcela investida. O saldo da conta corrente fica fora desse cálculo. Uma compra é uma entrada de capital na parcela investida. Uma venda ou um resgate é uma saída. Por isso as compras líquidas de vendas e resgates não substituem os depósitos e saques do extrato bancário.

## Da movimentação à cota

Para cada dia, use V para o saldo das posições no fechamento, A para o saldo anterior, E para compras com custos, S para vendas e resgates líquidos e P para os proventos líquidos.

- O resultado financeiro do dia é `V − A − E + S + P`.
- O retorno do dia é `(V − A − E + S + P) / (A + E)`. A compra entra no começo do dia pelo preço pago e a venda sai no fim.
- A cota começa em 1. Cada retorno diário multiplica a cota anterior por `1 + retorno`. A cota fica constante enquanto não há posição. O CDI continua a render. Se não houver capital em todo o intervalo, o retorno é indisponível.
- A maior queda mede o recuo percentual da cota em relação ao maior valor anterior na janela. Inclui a perda no dia da compra, caso o preço pago com custos seja maior que o fechamento.
- O resultado de um intervalo soma os resultados diários. Um mês de +10% seguido por outro de −10% dá −1% no conjunto. As contas usam a precisão da série e o arredondamento ocorre só na apresentação.

O resumo acumulado reconhece o provento de ações para quem terminou a data-com com posição. Até o pagamento ele fica a receber. A cota reconhece o direito líquido no pregão seguinte à data-com para acompanhar a queda ex-provento. Na visão em dólar, a cota usa o câmbio desse pregão e o resumo usa o dia de pagamento ou a última data disponível da posição enquanto o direito está em aberto. Por isso o resultado financeiro por período pode diferir do acumulado. Se a data informada ou estimada para pagamento cair em um dia sem PTAX, o total convertido que depende do pagamento fica indisponível. O saldo e o retorno permanecem quando há taxa para os pregões usados. Os juros dos títulos entram na data do pagamento. Não se presume uma compra automática com o provento.

## Janelas e índices

Em 1M, 3M e 12M, a base é o fechamento em ou antes da mesma data civil do mês de partida, limitada ao último dia desse mês. Em Ano, é o último fechamento do ano anterior. O intervalo livre inclui os pregões das duas datas informadas e usa o fechamento anterior como ponto de partida. Quando não há dia anterior, usa-se a cota 1 antes da primeira compra. O gráfico pode incluir esse ponto-base para explicar a primeira variação.

O CDI acumulado usa a razão entre os índices do fim e da base. Em dólares, o fator é multiplicado pela PTAX inicial e dividido pela PTAX final antes de subtrair 1. Se faltar a taxa necessária, a interface sinaliza a indisponibilidade. A diferença para o CDI é expressa em pontos percentuais.

O IPCA se aplica só aos reais. Entram competências fechadas com índice publicado e cobertura de carteira. O retorno real dessas competências é `(1 + retorno nominal) / (1 + IPCA) − 1`. Meses parciais recebem asterisco na tabela. A composição do Ibovespa define o universo de ações do projeto. Ela não serve para reconstruir uma série histórica de retorno do índice.

## Cobertura

Uma posição sem histórico fica identificada pelo custo e não entra no patrimônio cotado, nos pesos ou no retorno. O site distingue falha de carregamento e ativo fora do universo. Quando um ativo fica sem preço em um dia da série conjunta, o último preço conhecido é mantido em reais. A conversão usa a PTAX do dia da carteira. Uma cotação final defasada recebe aviso. Operações posteriores ao último preço do ativo continuam salvas e editáveis e aguardam a atualização da base para entrar no cálculo.

## Importação e reversão

O CSV segue o formato de exportação em português ou inglês. A prévia aceita datas ISO e dia/mês/ano. Cada linha é comparada com os registros existentes e os do arquivo usando ativo, tipo, data, quantidade, preço e custos. Marque uma repetição apenas se for uma segunda operação legítima. A conferência considera desdobramentos, compras antes das vendas no mesmo dia e o limite de 5.000 registros. Uma venda acima do saldo é descartada por inteiro. Se uma venda já salva ficar sem saldo, a confirmação é bloqueada.

A opção de copiar para a conta mantém os originais no navegador. A prévia indica a origem e o destino. O exemplo de PETR4 usa preços públicos e não grava lançamentos. A ficha e os atalhos de compra não incluem valores no endereço.

O botão de desfazer vale para o último lote confirmado enquanto a página continua carregada, na mesma conta e com os lançamentos inalterados. A reversão remove somente os identificadores devolvidos na confirmação. Não se grava metadado de lote no banco. Em cada confirmação e reversão o site relê a carteira e interrompe a operação se ela mudou.

O navegador serializa importações entre abas quando oferece a API Web Locks. Não há transação distribuída entre aparelhos. A conta recebe blocos de 500 registros na importação. Se a rede falhar, confira os registros após reconectar e refaça a prévia antes de continuar. Os blocos concluídos podem ter sido salvos.

Para desfazer na conta, aplique a atualização de db/carteira.sql antes do novo cliente. A função desfazer_importacao confere as operações e remove o lote em uma transação. Um ID ausente, repetido ou de outra conta provoca reversão integral da exclusão. Se a resposta se perder, o cliente relê a carteira. Se o lote já saiu, confirma a conclusão. Se nada mudou e houve falha de transporte, tenta novamente uma vez. Se a conexão continuar indisponível, o botão permanece para nova tentativa na página aberta. A recarga encerra a opção.

## Verificação

Para executar os casos fixos e conferir a base gerada, rode `python3 -m unittest discover -s tests -p 'test_desempenho.py'`. O teste da base compara os saldos e a composição mensal e reconstrói o CDI diretamente das séries compactas em cinco janelas e duas moedas. Os casos fixos incluem o pregão de 23/12/2026 e a diferença de unidade que alterava o sinal da comparação em ABEV3 e BBSE3.

## Ibovespa
A carteira abre com o Ibovespa como referência e permite alternar para o CDI.
O histórico diário da [B3](https://sistemaswebb3-listados.b3.com.br/indexStatisticsPage/daily-evolution/IBOVESPA?language=pt-br)
entra pela rotina de scripts/historico.py. Para atualizar só a referência, execute
`python3 scripts/retorno_ibov.py`. Os arquivos anuais encerrados ficam no cache local.
O gráfico usa o fator acumulado desde o primeiro pregão, com base 1. Os pontos brutos
não são enviados ao navegador. O índice já incorpora proventos.

O retorno é a razão dos fatores menos um. Em dólar, divide-se cada fator pela
PTAX da mesma data antes da razão. A diferença é exibida em pontos percentuais.
Uma falha preserva a versão anterior e sua data de cobertura. A carteira continua
disponível. Sem os extremos, o mês ou período fica em branco. Se faltarem apenas os últimos
pregões, o gráfico mantém o trecho confirmado e oferece comparar até a última
data comum. Só essa escolha explícita altera a janela. Uma lacuna interna
oculta a curva do índice para evitar interpolação. O exemplo fictício usa
o mesmo painel com filtros independentes dos lançamentos reais. Nenhum dado do visitante é enviado à B3.

A reversão de lotes na conta depende da função desfazer_importacao de db/carteira.sql.
Se a função estiver indisponível, a prévia avisa antes da confirmação.

## Último pregão

A janela é sempre o último dia disponível da carteira, independente do intervalo
do gráfico. O impacto de cada ativo é o valor final menos o anterior, menos as
compras, mais vendas, resgates e distribuições líquidas reconhecidas no dia.
A soma precisa bater com o resultado da janela de um dia a meio centavo.
Em dólares, cada saldo usa sua própria PTAX. O peso é a parcela do saldo final.
Sem saldo, o peso fica em branco. O painel mantém as posições vendidas no dia.

Os setores seguem o agrupamento do Ranking. O Tesouro Direto forma um grupo
separado. As linhas estão em ordem de impacto decrescente. As barras usam o
maior impacto absoluto da vista como escala. O filtro Perdas destaca a maior
perda e mantém no cabeçalho o resultado da carteira inteira.

## Proventos por mês

A agenda pessoal usa ações em aberto e encerradas. Para cada classe, o direito
vem da quantidade no fim da data-com, já ajustada por eventos e negócios do dia.
O primeiro pregão observado depois dela indica a data-ex. O calendário segue a
última cotação de cada papel. Não há conexão com o extrato da corretora.
Os juros de títulos continuam na posição de Tesouro e ficam fora desta agenda.

- A receber confere cada parcela futura com a agenda pública por código, tipo,
  valor por ação, data-com e pagamento. Uma venda posterior mantém o direito.
- Pagos agrupa os líquidos por mês de pagamento, em ordem cronológica inversa.
  O câmbio segue a PTAX do pagamento ou do último fechamento para valores futuros.
- Anunciados mostra o valor por ação para datas-com futuras de posições abertas.
- A conferir separa eventos sem data, câmbio, posição ou conciliação segura.
  O histórico antigo pode usar data-com mais 30 dias. Na ausência de outra
  confirmação, essa data fica fora dos totais mensais. A cada geração, pvFicha
  registra os índices das parcelas vindas da ficha da B3 no vetor pv.

Os totais mensais usam o pagamento. A cota reconhece proventos no pregão
seguinte à data-com. Não se deve somar os dois painéis.

## Resultados das empresas

O painel compara receita, lucro líquido e margem líquida desde janeiro até o
último ITR disponível com o mesmo intervalo do ano anterior. Os valores são
da empresa inteira. A quantidade de ações do investidor não altera o balanço.
As classes abertas da mesma empresa ocupam uma única linha. Só favoritos
inclui empresas marcadas neste navegador sem posição aberta. Essa lista fica
fora do patrimônio, dos proventos e do retorno.

O processamento gera data/historico/_resultados.js com os acumulados dos
dois exercícios disponíveis na CVM. A regra do restante do site dá preferência
ao dado do arquivo do próprio ano. Cada fluxo só entra quando o último valor
anual mais a diferença dos acumulados reproduz os 12 meses publicados, com o
arredondamento da base em milhares de reais. Sem dados comparáveis o painel
exibe um traço. Os alertas de revisão levam à tela Qualidade.

Em dólar, cada fluxo usa a PTAX média de seu próprio intervalo. Sem cobertura
cambial o valor fica em branco. A margem divide lucro por receita positiva
na moeda de origem. Sua variação é em pontos percentuais. Receita e lucro
só mostram variação percentual se a base anterior for positiva. A ordenação
segue a maior variação, com os casos sem percentual no fim.

## Caixa e rentabilidade pessoal

A abertura é opcional. O saldo inicial corresponde ao dinheiro disponível antes
da primeira compra. Não se criam aportes a partir de operações antigas. O caixa
local usa a chave realterms-caixa-v1. Com login, a tabela caixa_carteira de
db/carteira.sql isola o extrato de cada titular por RLS e revisão. Os extratos
não são mesclados na cópia de operações. Fechar o painel mantém os dados.
A exclusão de uma conta remove também seu caixa. O CSV de caixa é um relatório
separado do arquivo de operações e não oferece restauração automática.

O extrato é nominal em reais e usa centavos por movimento. Compras e vendas
usam a data de negociação até a confirmação de outra data de liquidação.
Incluem os custos registrados. A tarifa extra é apenas para despesas avulsas.
Transferências de dinheiro de fora ou para fora da carteira são fluxos externos.
Os direitos líquidos passam para o caixa na data de pagamento. A previsão
original permanece separada se o usuário ajustar a data efetiva. O acerto
vale apenas para o caixa. Um direito sem data ou com prazo incerto exige
confirmação de pagamento ou marcação explícita de que segue em aberto.

O patrimônio inclui posições marcadas ao preço disponível, caixa, direitos
líquidos e o saldo das operações a liquidar. Não supõe venda das posições.
A TIR exige conciliação do dinheiro com o saldo informado, sem déficit no
fechamento de cada dia, cobertura incompleta ou pagamentos incertos.
O valor do extrato informado para essa conferência não é armazenado.

Para a taxa anual, os fluxos do investidor são negativos nas entradas de
capital e positivos nas retiradas e no patrimônio final. A conta usa dias
corridos sobre 365. Em dólar, a PTAX é a de cada fluxo e a do fechamento
para o patrimônio final. A função agrupa por data e exige uma única troca
de sinal para garantir unicidade. Casos com várias trocas ficam sem taxa,
mesmo quando poderiam ter uma solução única. O retorno por cotas continua
independente, sobre os ativos investidos.

## Carteiras por estratégia

O painel divide as posições abertas por quantidade. A carteira padrão fica
com o saldo livre. Os grupos têm nome, instituição e meta opcional em pontos
base. Os pesos usam o valor investido com preço, sem caixa ou direitos.
O arredondamento acumulado preserva o total em centavos. Uma transferência
reclassifica a posição atual sem lançar compra, venda, saque ou aporte.
Custos, proventos, TIR e comparação por cotas são consolidados.

A quantidade reservada é fixa. Novas compras ficam na padrão. Depois de
vendas, eventos ou correções, reveja a divisão. Se a quantidade não bastar,
o painel suspende os pesos e permite devolver o ativo à padrão. A divisão
não é um histórico de custódia. O CSV das operações não transporta os grupos.
Sem login, a chave é realterms-estrategias-v1. Com login, a tabela
estrategias_carteira usa a versão da leitura para rejeitar conflitos.
