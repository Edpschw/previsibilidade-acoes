# Central de importação

Abra **Carteira → Importar B3 ou CSV → Abrir Área do Investidor da B3**.
A [Área do Investidor](https://www.investidor.b3.com.br/) abre em outra aba.
Entre na B3 e escolha Excel (.xlsx). Para a posição de fim de ano, siga
[Relatórios → Relatório Consolidado → Anual](https://www.b3.com.br/pt_br/noticias/ir-2026-conheca-ferramentas-gratuitas-da-b3-que-ajudam-o-investidor-a-declarar-seus-investimentos.htm).
Volte ao Real Terms e clique em **Escolher arquivo**.

Em Carteira, selecione um arquivo por vez. Os quatro relatórios XLSX da B3
usam a mesma entrada. A identificação depende das colunas das abas visíveis,
independentemente do nome do arquivo. Para posição, mantenha os nomes das
abas de ações, ETFs e fundos. Relatórios de tipos diferentes no mesmo arquivo
são recusados. O CSV continua reservado a operações. Selecionar outro
arquivo substitui a prévia sem confirmar o lote.

Para validar uma exportação real anonimizada, preserve os cabeçalhos,
tipos das células e abas. Remova dados pessoais, substitua contas e
instituições por identificadores fictícios distintos e confira os metadados.
Em um perfil local separado, compare os negócios e custos com a planilha,
as quantidades totais por ativo e os créditos por data e tipo. Confira se
uma segunda leitura marca repetições e se as conferências preservam o caixa.
Não adicione extratos reais ao repositório.

## Negociações da B3 em Excel

Na Área do Investidor, exporte o relatório detalhado de Negociação em XLSX
com Data do Negócio e uma linha por operação. A aba Negociação - Resumo
contém totais e preços médios por período. Se vier sozinha, a central mostra
uma conferência local com cada linha do arquivo, inclusive códigos repetidos
ou fracionários. Um traço no fim do período indica data final ausente. A
quantidade líquida é a diferença entre compras e vendas desse período e
exclui o saldo anterior. A consulta não grava operações nem altera a posição
ou os rendimentos. Use **Escolher outro arquivo** para carregar o histórico
detalhado ou a **Posição** para conferir a carteira atual. Se o resumo acompanhar
os negócios, só a aba detalhada gera o lote para evitar contagem dupla. Em Carteira,
escolha Importar B3 ou CSV. O navegador descompacta o arquivo e lê os
dados das operações. A planilha, instituição e outras colunas ficam de fora do
lote. O site pode baixar séries públicas dos códigos cobertos para a prévia.
A prévia mostra período, compras, vendas, custos e destino do lote. Ao
desmarcar uma linha, o site recalcula os totais e valida novamente as vendas.
Só **Aprovar importação** grava as operações selecionadas no navegador ou na
conta indicada. Cancelar descarta a prévia.
A confirmação de custo zero só se aplica às linhas pendentes válidas. Uma
repetição com custo diferente também exige seleção explícita. A reversão usa o
mesmo fluxo do CSV.

A leitura exige uma única folha visível compatível com Data do Negócio, Tipo
de Movimentação, Mercado, Código de Negociação, Quantidade e Preço. Valor,
quando presente, confere o produto com tolerância de um centavo. Custos ou
Taxas são opcionais no arquivo. Aceitamos o calendário de 1900, texto
dd/mm/aaaa ou ISO, negócios à vista e fracionários de ações, ETFs e FIIs cobertos.
Operações com F final em mercado fracionário voltam ao ticker da posição.
Não converter saldos de Posição, eventos de Movimentação, derivativos ou
Tesouro em compras. Limites de 8 MB, 5.000 negócios e 24 MB descompactados
nos XML lidos. Fórmulas na folha de negócios são recusadas. Sem dependência
externa. Testar com node tests/excel_b3.js e node tests/importacao_contas.js.

## Medição voluntária

De 27/12/2026 a 25/01/2027 inclusive, no calendário de São Paulo. O primeiro
dia começa na publicação. Apenas contas que optam por participar ao confirmar
uma importação Excel bem-sucedida enviam a resposta. Uma linha por conta e dia
com interesse declarado. Sem arquivo, valor, ativo, IP ou corretora na tabela.
Desfazer o lote mantém a resposta. Há retirada separada na Carteira. Excluir
a conta remove suas respostas. A consulta abaixo é só para o operador e traz
totais. Não consulta os lançamentos.

```sql
with participantes as (
 select user_id, count(*) dias, bool_or(interesse) interesse
 from public.pesquisa_excel
 where dia between date '2026-12-27' and date '2027-01-25'
 group by user_id
)
select count(*) participantes, count(*) filter(where interesse) interessados,
 count(*) filter(where dias>=2) recorrentes,
 count(*) filter(where dias>=2 and interesse) recorrentes_interessados,
 coalesce(sum(dias),0) dias_de_uso
from participantes;
```

Amostra autoselecionada de usuários com conta. Não mede visitantes, prévias
abandonadas, uso exclusivamente local ou todos os usuários ativos. Interesse
em pelo menos uma resposta e participação em dias distintos são indicadores
para estudo, sem constituir autorização de conexão ou compromisso comercial.
Ao encerrar, revisar a retenção das respostas e manter apenas os agregados
necessários. A decisão de contratar exige orçamento e autorização separados.

## Consolidado anual

Em **Importar B3 ou CSV**, escolha o consolidado original e confira o
ano sugerido pelo nome do arquivo. A aba Proventos Recebidos identifica
o consolidado. Se ela estiver ausente, mantenha “consolidado-anual” no nome
do arquivo para diferenciá-lo de um extrato de Posição. A prévia mostra as abas reconhecidas e
as ignoradas. Abra os itens de cada classe e marque as que deseja guardar.
**Aprovar consolidado** substitui apenas as classes selecionadas do mesmo
ano e preserva os outros anos. Cancelar descarta a prévia.

A carteira consolida as posições do relatório, os lançamentos, a posição
inicial e os saldos manuais. Para cada classe do relatório vale o ano mais
recente aprovado. O Tesouro é identificado pelo tipo e vencimento, ativos
de bolsa pelo código e renda fixa privada pelo código do título quando
disponível. Quando a quantidade do extrato coincide com a dos lançamentos
naquela data, preservamos o histórico e o custo dos lançamentos. Quando
diverge, usamos a quantidade aprovada no extrato e aplicamos as operações
registradas depois da data de referência.

A composição e a tabela usam a mesma posição por instrumento. Os saldos
manuais podem identificar um título pelo código para atualizar um saldo da
B3. Para posições cotadas, a carteira usa a cotação disponível e as unidades
conhecidas. Títulos sem cotações e saldos manuais usam o último valor
conhecido, com sua data. O gráfico destaca os dias com cobertura parcial
antes da primeira data em comum. O retorno por cotas e o comparativo
com benchmarks exigem cobertura de posições e fluxos. As bases do extrato
não são tratadas como compras nem como custo de aquisição.

Em **Movimentações → Saldos manuais e extratos da B3**, é possível revisar os itens do
relatório, corrigir custos e remover um ano. Na renda fixa usamos o primeiro
valor disponível entre MTM, curva e fechamento. Quando ainda vale a posição
do relatório, mostramos o ganho sobre o custo informado e, para o Tesouro,
o ganho pelo valor líquido quando disponível. Proventos agregados são
identificados pelo ano e ficam fora do saldo consolidado.

## Conferência de posições

Em Carteira, abra **Importar B3 ou CSV** e selecione o relatório de
Posição em XLSX. A leitura é local, sem enviar a planilha ao servidor ou
criar operações. O painel lê abas visíveis, inclusive com o prefixo “Posição - ”.

Quando há **Renda Fixa** ou **Tesouro Direto**, a prévia mostra as classes
encontradas, inclusive as de bolsa, e identifica as abas ignoradas. Abra
**Ver itens** para conferir quantidades e valores. Os totais no rodapé
são usados para conferência. Um fechamento vazio pode repetir o total
da curva no rodapé, sem somá-lo novamente. O Tesouro admite quantidades
fracionárias e usa Valor Atualizado. Aplicado, bruto e líquido são exibidos
à parte.

Informe a data de referência até hoje. **Aprovar posição** guarda neste
navegador somente as classes marcadas e substitui a posição anterior dessas
classes. A composição usa o extrato mais recente de cada classe e mantém
o saldo informado até haver cotação posterior. Os relatórios anuais
continuam disponíveis. Em **Movimentações → Saldos manuais e extratos da B3**
é possível conferir ou remover as posições salvas.

Para as abas de bolsa, a leitura exige Produto, Instituição, Código de
Negociação e Quantidade. Usa a quantidade total, sem somar novamente as
disponíveis e indisponíveis. Um ticker pode aparecer em várias contas.
Repetições na mesma instituição e conta ou em mais de uma aba exigem
revisão. Quantidades de bolsa devem ser inteiras e não negativas.

Use o fechamento indicado no relatório. Se houver coluna de referência, as
datas devem ser válidas e iguais. Caso contrário, preencha a data da posição.
O corte considera compras, vendas e eventos de quantidade até esse dia. A
diferença em unidades é a quantidade do site menos a da B3. Ausência em
uma das fontes aparece separada de saldo zero. Histórico insuficiente ou
venda sem saldo exige revisão. Liquidações, empréstimos e filtros do relatório
podem explicar diferenças. O resultado não comprova custo ou rentabilidade.

## Posição inicial e outros saldos

Para arquivos só de bolsa, sem operações ou posição inicial salva, é possível selecionar
até 500 ativos com preço de fechamento na data exata. **Aprovar saldo inicial**
guarda localmente a data, os códigos e as quantidades, separados por conta.
As curvas começam nesse fechamento, sem aporte, ganho retroativo ou custo fiscal.
A posição serve de base para as operações posteriores e considera os eventos
disponíveis. Remova-a em **Movimentações → Saldos manuais e extratos da B3** para
escolher outra base. Saldos manuais são registrados em reais e entram no
patrimônio pelo último valor informado.

A referência S&P 500 usa o índice de preços em dólar (^GSPC, Yahoo Finance).
Em reais, o fator de retorno multiplica a razão de fechamentos pela razão
entre a PTAX final e a inicial. Períodos sem referência em uma das pontas
ficam sem diferença calculada. A atualização preserva a última série válida.

## Conferência de proventos

Em Carteira, abra **Importar B3 ou CSV** e selecione o relatório de
Movimentação em XLSX. A aba deve conter Entrada/Saída, Data, Movimentação,
Produto e Valor da Operação. O produto deve começar pelo ticker. A comparação
inicial usa as datas extremas das linhas até o fechamento disponível.
Se o relatório cobrir dias sem movimentos, ajuste as datas para conferir
também esses dias. Use o relatório completo de todas as instituições.

A leitura é local e não participa da pesquisa. O painel compara créditos
com os valores líquidos da agenda em reais, mesmo na visão em dólares.
A chave é ativo, tipo e dia do pagamento. Dividendos, JCP e rendimentos
de ações e FIIs são somados em centavos por parcela. A posição na data-com
vale mesmo quando a venda antecede o pagamento. Débitos ficam fora do total
e sinalizam revisão. Linhas idênticas entram na soma com aviso. A diferença
é extrato menos agenda. Um lançamento ausente não é mostrado como zero.
Um JCP que só coincide com o bruto exige revisão da retenção.

O calendário incerto fica separado. Créditos sem código reconhecido e
outros tipos de movimento são contados entre as linhas ignoradas. Tesouro,
amortizações, ajustes manuais e estornos não são conciliados automaticamente.
A conferência não grava dados, não baixa direitos e não modifica o retorno.
O teste de referência usa o formato ilustrado no
[exemplo público de Movimentação](https://github.com/JulioCesar82/gerar-IR-de-renda-variavel/blob/main/documentation/example-b3-files/movimentacao-exemplo.json).
Execute `node tests/excel_b3.js` e `node tests/agenda_carteira.js`.

## Cobertura adicional da carteira

O arquivo data/historico/_carteira.js tem apenas séries públicas, separadas
do ranking e das páginas de empresas. Cotações à vista da B3 com fator de
cotação, incluindo BDI 14 e 58. BOVA11 e IVVB11 começam em 2024. As ações
começam em 2020. AZUL4 e GOLL4 terminam no último negócio do código em 2025.
Não se presume conversão em novos papéis. Se restar saldo, a posição fica
marcada como histórica e o valor usa o último fechamento disponível.

BTOW3 é consolidado em AMER3. VVAR3 e VIIA3 são consolidados em BHIA3.
A prévia Excel mostra as substituições. Os negócios conservam preços e
quantidades originais. Os grupamentos entram na data do evento. Não há
ajuste automático de frações vendidas em leilão. A série inicial usa
as cotações COTAHIST de 2020 a 2026, a costura e os eventos da revisão
ec801a07 do histórico público de AMER3 e BHIA3. Os preços adicionais são
atualizados por scripts/series_carteira.py no processamento diário. Eventos
societários e novos proventos desses ativos precisam de revisão separada.

## Catálogo por classe

A Carteira inclui ações, BDRs, FIIs, ETFs, Fiagros e outras cotas do mercado
à vista em reais. O Tesouro Direto mantém a fonte própria. O catálogo usa
COTAHIST desde 2024 e preserva os códigos com histórico mesmo que não tenham
negociado no último dia. A data em cada opção corresponde à última cotação
disponível quando informada. O grupo Outras cotas inclui fundos sem
classificação mais específica, pois o BDI 14 não identifica apenas ETFs.

As séries de empresas, os FIIs com rendimentos conferidos e as séries de
_carteira.js têm prioridade. Nas demais, a indicação Só preço sinaliza que
o resultado ignora proventos e eventos societários. A TIR pessoal fica
indisponível se houver cobertura parcial. O leitor exige pregão com preço
para o código informado. Mudanças de ISIN ou classe e razões entre preços
consecutivos fora do intervalo aberto de 0,58 a 1,75 reiniciam a série
disponível. É um filtro de descontinuidades e não detecta todos os eventos.

scripts/catalogo_carteira.py atualiza o índice e os blocos por inicial durante
a geração do histórico. Para reconstruir a partir dos anuais, passe os ZIPs
COTAHIST a gerar(arquivos, fim, inicial=True) com a data de corte ISO.
A classificação, os blocos e os limites de importação são verificados por
node tests/catalogo_carteira.js.

## Ações e ADRs nos EUA, ETFs nos EUA e criptoativos

A seleção inicial de símbolos fica em scripts/mundo_carteira.py. Na carteira,
procure pelo símbolo ou pelo nome. AAPL e VOO são registrados como USAAPL
e USVOO. Símbolos de uma letra recebem o prefixo USA. BTC e BTC-USD usam
BTCUSD. São diferentes dos BDRs. Os arquivos de posição e movimentação da
B3 não conciliam operações feitas fora da B3.

O formulário aceita R$ e US$. O CSV aceita a coluna opcional moeda ou
currency (BRL por padrão, USD para os ativos externos). Preço e custos usam
a mesma moeda. Os registros e as exportações são em reais. A quantidade
aceita seis casas decimais. O valor em dólares é convertido pela PTAX da
base do projeto na data, ou pela última anterior em até cinco dias corridos.
O site mostra o dia efetivo da taxa. Sem taxa, não há conversão. Custos são
arredondados para centavos e preços para seis casas na conversão.

Preços diários em dólar do Yahoo Finance (chart, close e splits) a partir
de 2024 conforme disponibilidade. A base original do preço anterior a
cada split é recomposta antes de aplicar o fator na quantidade. Fechamentos
dos EUA usam o calendário de Nova York, e cripto usa UTC, inclusive fins de
semana. O processamento em dias úteis incorpora dias já concluídos, não
cotações em tempo real. O histórico anterior fica disponível quando uma
consulta falha. O catálogo mostra a última data por ativo.
Retorno parcial sem dividendos, staking, taxas não lançadas nem impostos.
Preços em dólar são convertidos na data de avaliação de cada posição.
Testes em tests/mundo_carteira.js.

## Rendimento por ano e ativo

Na visão geral da Carteira, selecione um ano nas barras ou na lista acima dos ativos.
O saldo e o peso mostram a composição atual. O resultado do ano inclui também
posições encerradas. A conta de cada dia usa a variação do saldo mais vendas
e proventos reconhecidos, menos compras, com os custos já aplicados aos fluxos.
O percentual encadeia os retornos diários sobre o saldo anterior mais as compras.
O acumulado soma os ganhos em dinheiro, arredondados por ativo e ano.

Um saldo de fechamento abre a medição. Sozinho, não informa o rendimento
daquele ano. O painel sinaliza a cobertura parcial e permite completar valores
em reais pelo informe da instituição, com percentual opcional. Esses dados
ficam no navegador, por conta. A apuração automática tem prioridade. Os
proventos agregados da B3 servem para conferência e não entram em duplicidade.

## Saúde da carteira

Na visão geral, abra cada indicador para ver os ativos e a origem do aviso.
A conferência de quantidades usa o saldo aprovado da B3 e os lançamentos do
mesmo ativo até a data desse saldo, considerando eventos. Sem pares
comparáveis, o painel mostra “A comparar”. Uma posição inicial isolada
não comprova o custo de aquisição. Caixa fica fora da contagem de custos.

As cotações em atraso incluem ativos sem série, com histórico encerrado ou
defasado e operações à espera de preço. Para a bolsa brasileira, também
vale a última data de cotações da base. Saldos manuais e renda fixa privada
não usam essa referência. Os proventos a conferir vêm da agenda pessoal,
inclusive para posições vendidas. Não confirmam o crédito na corretora.

Ao trocar o ano, a cobertura divide o saldo atual das posições com ganho e
retorno percentual completos naquele ano pelo patrimônio atual. Um informe
em reais com as duas medidas conta na visão em reais. Ganho zero e prejuízo
também contam. Posições encerradas não têm peso e resultados parciais ficam
fora do numerador. Sem patrimônio positivo ou com posição sem valor conhecido,
a cobertura é indeterminada. Os demais avisos independem do ano escolhido.

## Arquivos complementares do Itaú e do Banco do Brasil

Avaliação de 28/12/2026 para contas de pessoa física. O Real Terms lê os
relatórios XLSX da B3 e o CSV de operações no modelo da tela. A extensão
do arquivo, por si só, não torna uma planilha bancária compatível.

| Banco | O que as fontes públicas confirmam |
|---|---|
| Itaú | [Notas de corretagem](https://ww5.itaucorretora.com.br/explore/carteira/nota-corretagem.aspx) em Carteira → Nota de corretagem, com preços e tarifas. [Informe de rendimentos](https://feito.itau.com.br/ir-onde-encontrar-seus-informes-de-rendimentos-no-superapp-itau/) em PDF pelo aplicativo. |
| Banco do Brasil | [Posições e notas de corretagem](https://www.bb.com.br/site/investimentos/acoes/guia-do-investidor/) no Home Broker. [Informe de rendimentos](https://blog.bb.com.br/informe-de-rendimentos/) em PDF pelo aplicativo ou internet banking. |

Não foi confirmada uma exportação da carteira completa em XLSX ou CSV
para pessoa física nos dois bancos. Para avaliar um leitor, usar amostras
anonimizadas de cada banco, mantendo abas, cabeçalhos e tipos das células.

Ordem sugerida para testar os arquivos disponíveis:

1. **Extrato de investimentos por produto**, de preferência em XLSX ou CSV.
   Em fundos, renda fixa e previdência, procurar identificador, datas,
   saldo inicial e final, aplicações, resgates, impostos e taxas. Um saldo
   isolado só atualiza a posição. Cruzar com os saldos da B3 antes de somar.
2. **Nota de corretagem** para completar custos. Comparar data, ativo, lado,
   quantidade e preço com as negociações importadas. Pedir revisão se houver
   várias correspondências ou despesas agrupadas. Evitar recriar operações.
3. **Informe anual em PDF** para conferir saldos e rendimentos declarados.
   O informe fiscal não substitui a série de movimentações da carteira.
4. **Extrato da conta de investimentos** em OFX ou CSV, se disponível,
   para conferir caixa. Distinguir transferências externas de liquidações,
   resgates e créditos já registrados. Evitar importar a conta pessoal inteira.
