# Como conferir o dividend yield

A ficha, a lista de ações, a comparação, a revisão e a simulação usam o mesmo DY bruto de 12 meses do papel. A lista usa o ticker principal de cada empresa. Com o filtro Só favoritos, cada papel marcado tem sua própria linha e seu próprio DY. Na ficha e na comparação, vale a classe selecionada. A troca de reais para dólares preserva a razão.

## Cálculo por papel

1. O último fechamento do histórico precisa coincidir com o preço e a data da cotação daquele ticker. O código também precisa coincidir. A referência é o pregão, mesmo quando a carga só roda na manhã seguinte.
2. A janela começa no mesmo dia do ano anterior (28 de fevereiro para uma referência em 29 de fevereiro). Inclui as duas pontas. Um provento com data-com no fechamento já entra, mesmo que o pagamento seja futuro. O gráfico de retorno total só reinveste no pregão seguinte.
3. O histórico combina a ficha e a página de eventos da B3. Preserva parcelas de mesmo valor com pagamentos distintos. A unit usa a linha própria ou a composição do histórico. A soma inclui dividendos, JCP bruto, rendimentos e restituições em dinheiro.
4. Cada valor é dividido pelo produto dos fatores de desdobramento, grupamento e bonificação posteriores à data-com até o fechamento. Os fatores têm a data do primeiro pregão na base nova.
5. Divide-se a soma pela cotação do papel. O campo `dy12m[ticker]` guarda a razão com oito casas decimais. O valor zero significa que havia ao menos uma fonte de proventos da B3 e nenhum pagamento com data-com na janela. Se faltarem tanto a ficha com a lista de proventos quanto o histórico da página de eventos, o arquivo do papel guarda `pv: null` e o DY fica ausente. Sem ano completo de preços, sem série ou com fechamento divergente, o campo do papel fica ausente. Quando falta o DY, a simulação explicita a hipótese de renda zero, inclusive para empresas com prejuízo nos últimos 12 meses e nos cinco exercícios anteriores. A proporção de JCP usada na projeção também considera os eventos societários.

## Consolidado e exercício

O ranking fundamentalista é por empresa. Multiplica os proventos ajustados de cada classe pelas respectivas ações em circulação e soma ON e PN, sem repetir as units. A base guarda o resultado em R$ mil em `proventos_12m`. A razão usa o valor de mercado da empresa. A pontuação conserva o limite de 40% que já existia no ranking.

Se uma classe com ações em circulação estiver sem histórico suficiente ou sem cotação no pregão da base, o consolidado fica ausente. O mesmo vale para séries preferenciais com proventos diferentes quando só se conhece a quantidade total de PN. A aba Qualidade sinaliza a ausência. O DY do exercício usa dividendos e JCP pagos segundo o fluxo de caixa da DFP dividido pelo valor de mercado. Trata-se de outra medida.

## Regressão de 15/12/2026

| Papel | DY bruto | O que confere |
|---|---:|---|
| SBSP3 | 5,20% | Duas bonificações e um desdobramento de 1 para 5 |
| KLBN11 | 6,64% | Quatro parcelas com data-com em 15/12/2025 e bonificação de 1% |
| BEEF3 | 4,99% | Data-com no primeiro dia da janela |
| CMIG4 | 10,26% | Parcelas repetidas com pagamentos distintos e preço PN |
| PETR3 | 11,11% | Fechamento ON de R$ 43,79 |
| PETR4 | 12,46% | Fechamento PN de R$ 39,04 |

Na carga de 16/12/2026, o histórico permitiu calcular o DY dos 74 papéis principais e de 97 dos 100 papéis cotados. AXIA7, CYRE4 e RENT4 tinham menos de 12 meses de histórico. Além dessas três empresas, IGTI tinha classes com pregões diferentes e CPLE e VALE tinham PN sem cotação. Houve 68 consolidados.

## Mudança de pregão em 16/12/2026

As quatro parcelas de KLBN11 têm data-com em 15/12/2025, com pagamentos diferentes ao longo de 2026. Em 16/12/2026 as quatro saíram juntas da janela de 12 meses. O DY pela data-com passou para zero. As datas de pagamento continuam no histórico.

O fechamento de 16/12 manteve 97 dos 100 papéis e os 74 principais com DY conciliado. Houve 69 consolidados. AXIA3, CPLE3, CYRE3, RENT3 e VALE3 ficaram sem o consolidado por falta de cobertura integral das classes.

## Reprodução

`python3 scripts/dividendos.py` reconcilia somente os arquivos locais de `data/empresas.js` e `data/historico/`. A rotina diária faz a mesma conta em `processar.py` e a refaz em `historico.py` quando a nova série chega. Se o histórico estiver atrasado, o dado que não confere fica indisponível. A rotina preserva as chaves e unidades da carga no Postgres.

`python3 -m unittest discover -s tests -p test_dividendos.py -v` cobre os casos acima, compara a base salva com o recálculo e, com Node instalado, confere as fórmulas usadas nas telas.
