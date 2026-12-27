# Negociações da B3 em Excel

Na Área do Investidor, exporte o relatório de Negociação em XLSX. Em Carteira,
escolha Importar Excel B3 ou CSV. O navegador descompacta o arquivo e lê os
dados das operações. A planilha, instituição e outras colunas ficam de fora do
lote. O site pode baixar séries públicas dos códigos cobertos para a prévia.
Depois da confirmação, as operações são gravadas no navegador ou na conta.
A confirmação de custo zero só se aplica às linhas pendentes válidas. Uma
repetição com custo diferente também exige seleção explícita. A reversão usa o
mesmo fluxo do CSV.

A leitura exige uma única folha visível compatível com Data do Negócio, Tipo
de Movimentação, Mercado, Código de Negociação, Quantidade e Preço. Valor,
quando presente, confere o produto com tolerância de um centavo. Custos ou
Taxas são opcionais no arquivo. Aceitamos o calendário de 1900, texto
dd/mm/aaaa ou ISO, negócios à vista e fracionários de ações e FIIs cobertos.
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

## Conferência de posições

Em Carteira, abra **Conferir posição da B3** e selecione o relatório de
Posição em XLSX. A conferência é local e independente da importação e da
pesquisa. Não cria transações, não altera custos e não envia dados da
planilha ao servidor. O painel lê as abas visíveis de ações e fundos
compatíveis. Exige Produto, Instituição, Código de Negociação e Quantidade.
Usa a quantidade total, sem somar novamente as disponíveis e indisponíveis.
Um ticker pode aparecer em várias contas. Repetições na mesma instituição e
conta ou em mais de uma aba exigem revisão. Posições vendidas e fracionárias
menores que uma unidade não são tratadas. Tesouro e outras abas são ignorados.

Use o fechamento indicado no relatório. Se houver coluna de referência, as
datas devem ser válidas e iguais. Caso contrário, preencha a data da posição.
O corte considera compras, vendas e eventos de quantidade até esse dia. A
diferença em unidades é a quantidade do site menos a da B3. Ausência em
uma das fontes aparece separada de saldo zero. Histórico insuficiente ou
venda sem saldo exige revisão. Liquidações, empréstimos e filtros do relatório
podem explicar diferenças. O resultado não comprova custo ou rentabilidade.
