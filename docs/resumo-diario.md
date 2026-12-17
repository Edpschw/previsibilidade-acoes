# Resumo diário do Real Terms

A aba `#/resumo` mostra o último pregão da base. Ela usa o papel principal de cada empresa e respeita o filtro global de setor. A busca, o sinal e a ordenação afetam apenas a tabela. A pasta `resumo/` continua servindo ao arquivo de boletins em inglês.

## Leitura de um sinal

O painel compara o P/L e o P/VP da empresa com duas medianas próprias. Cada uma considera valores positivos dos últimos dez exercícios, com pelo menos cinco anos válidos por múltiplo. O desvio é o múltiplo atual dividido pela mediana, menos um. As comparações antecedem o arredondamento.

| Resultado | Critério com o limite inicial de 20% |
| --- | --- |
| Avaliar compra | P/L e P/VP de até 80% das respectivas medianas e ROE de pelo menos 10% |
| Avaliar venda | P/L e P/VP de pelo menos 120% das respectivas medianas |
| Neutro | Dados suficientes, sem cumprir uma das duas regras por inteiro |
| Sem base | Histórico curto, fechamento sem comparação, múltiplo não positivo ou ausente, ROE indisponível, resultado de 12 meses indisponível ou com mais de 180 dias, alerta médio ou alto, conferência ausente, demonstrativo anual em revisão ou ajuste incompleto |

O leitor pode escolher uma distância de 10%, 20%, 30% ou 40%. O piso de ROE permanece em 10% na compra. Por exemplo, P/L de 8 vezes e P/VP de 1,6 vez, com medianas de 10 e 2 vezes, atingem o corte de 20% nos dois múltiplos. ROE de 9% deixa esse exemplo neutro.

A [comparação histórica de múltiplos](https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/market-based-valuation-price-enterprise-value-multiples) é uma referência relativa. Os limites são hipóteses do painel, sem validação de retorno futuro. Os anos encerrados usam as demonstrações do próprio exercício, que podem ter sido publicadas depois do fechamento. Seria necessário reconstruir o conjunto de informações conhecido em cada data para avaliar desempenho histórico. Mudanças de juros, riscos, perspectivas e itens extraordinários podem justificar os desvios.

## Dados e atualização

- `scripts/destaques.py` roda depois da auditoria no fluxo diário. Grava em `data/destaques.js` o campo `fechamento`, com data, pregão anterior observado, PTAX, conferência dos dados e variações por ticker. Uma divergência entre as datas de geração ou de fechamento da auditoria e da base suspende a triagem.
- O dia anterior é a data mais recente observada nas séries dos papéis principais antes do pregão. Uma ação precisa de preço coerente com a base e negócios nas duas datas. A função `variacao` do boletim ajusta desdobramentos, grupamentos e bonificações, sem reinvestir proventos. A variação em dólares usa o fator de retorno em reais multiplicado pela PTAX anterior e dividido pela atual, menos um. A falta de qualquer uma das duas taxas deixa a variação em dólares vazia.
- `diario.js` usa `RealTerms.indicadores` e `RealTerms.multiplos` da ficha. P/L, P/VP e ROE usam o lucro e o patrimônio atribuíveis à controladora. O P/L e o ROE atuais consideram os últimos 12 meses e o P/VP usa o último patrimônio. O DY é específico do papel. A troca de moeda preserva os múltiplos e o sinal. Variação do dia, DY e EV/EBITDA são informativos.
- A regra de seleção é aplicada no navegador. A página não dispara boletins, ordens ou mensagens.

Para reproduzir o painel depois de atualizar os dados e a auditoria, rode na raiz do projeto as etapas abaixo.

```sh
python3 scripts/destaques.py
python3 scripts/versionar.py
python3 -m unittest tests.test_fechamento tests.test_diario tests.test_produto
```
