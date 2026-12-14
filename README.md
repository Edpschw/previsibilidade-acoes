# Real Terms — ações brasileiras, em termos reais

*Brazilian stocks, in real terms.* (Nome anterior: Lastro.)

Fundamentos, cotações, múltiplos (P/L, P/VP, DY, EV/EBITDA) e um índice de previsibilidade (0–100) das empresas listadas na B3, em reais ou em dólar, pensado para o investidor estrangeiro. Usa só dados públicos: CVM, B3 e Banco Central.

## Rodando

```bash
python3 scripts/processar.py      # baixa o que faltar da CVM, B3 e BCB e gera data/empresas.js
python3 ../dev-server.py 8750
```

Abra http://localhost:8750. Como `data/empresas.js` é um script clássico, o `index.html` também abre direto pelo arquivo (`file://`).

A CVM regera os ZIPs dos últimos anos quando há reapresentação. Use `python3 scripts/processar.py --rebaixar` para buscar de novo os anos recentes.

## Estrutura

| Caminho | O que é |
|---|---|
| `scripts/processar.py` | Lê DFP e FCA da CVM, cotações e fichas de emissores da B3 e a PTAX do BCB e gera `data/empresas.js`. Na mesma leitura guarda as demonstrações como entregues (`data/brutos/`, para a aba Revisar). A docstring explica os cuidados com a base. |
| `scripts/auditar.py` | Audita a base contra as fontes e gera `auditoria.md` (resumo) e `auditoria.json` (todas as ocorrências). Com `--trava`, sai com código 2 se a base piorou em relação a `auditoria_resumo.json`. |
| `scripts/qualidade.py` | Cruzamentos entre fontes, chamados no fim de `auditar.py`: o mesmo número lido em duas fontes, ou por dois programas, tem de bater (identidades das demonstrações da CVM, LPA calculado × declarado, ações CVM × B3, valor de mercado B3 × DFP, cotação e preço de fim de ano × histórico diário, agenda × eventos corporativos da B3, desdobramento × salto do preço, PTAX × série do Banco Central, corte de liquidez). Cada caso conta para a empresa (ticker principal) e fica guardado inteiro, os que batem e os que falham: `[1 ou 0, ano ou data, valor A, valor B]`, mais o ticker quando é de outra classe. Escreve `data/qualidade.js` (totais de cada cruzamento, `casos` por empresa e cruzamento, `gerais` com a PTAX, ocorrências da auditoria e nota por empresa; cerca de 470 KB, 145 KB comprimido) e `data/qualidade_historico.json` (um resumo por pregão, como registro). |
| `qualidade.js` | Aba Qualidade (`#/qualidade`; `#/qualidade/PETR4` abre só uma empresa), empresa a empresa: resumo das empresas em análise e uma linha por empresa, da melhor para a pior nota, com um quadradinho por cruzamento (todos batem, algum falha, não se aplica), os cruzamentos que falharam e as ocorrências. Aberta, a empresa mostra cada cruzamento com todos os casos (ano ou data, os dois valores, a comparação e se bate), a referência externa (brapi.dev, quando há) e as ocorrências das regras de plausibilidade. Busca, filtro "com falha" ou "sem falha" e "abrir todas". No fim, o que vale para toda a base: PTAX × Banco Central, cobertura da B3 até a base e data de cada fonte. Respeita o filtro de setor (a empresa do endereço vence o setor); valores em reais, como nas fontes. Carrega `data/qualidade.js` só quando abre. |
| `revisar.js` | Aba Revisar (`#/revisar/PETR4`): os dados de uma empresa por vez para conferir à mão. Identificação com links para os documentos na CVM e a página na B3; a base do site ano a ano com a origem de cada linha, a célula que não bate com as linhas da CVM de onde vem em amarelo e a que falhou num cruzamento em vermelho; a DRE, o balanço e o fluxo de caixa como entregues à CVM, com a série que cada linha alimenta em cada ano; ações, cotações, proventos, 12 meses e conferência automática. A revisão (situação de cada empresa, anotação e linhas marcadas) fica no navegador, com arquivo para baixar e importar; CSV dos dados de cada empresa. Não muda os dados publicados. |
| `graficos.js` | Aba Gráficos (`#/graficos/PETR4,VALE3/cotacao,pl`): até cinco empresas e os indicadores que a pessoa escolher, um gráfico por indicador e uma linha por empresa, legenda do maior para o menor último valor. Cotação diária ajustada por desdobramentos (em R$ ou base 100) e retorno total com proventos reinvestidos, do histórico diário (`data/historico/`, sob demanda); múltiplos no fim de cada ano, rentabilidade e margens, resultado e caixa, dívida e números por ação, com as contas da página da empresa. Período de 5 anos, 10 anos ou tudo; R$ ou US$ (PTAX do dia na cotação); respeita o filtro de setor. A escolha fica no endereço. Cotação e retorno total são desenhados com a Lightweight Charts (todos os pregões do período; arrastar move, arrastar o eixo das datas ou dois dedos aproximam, dois cliques ou dois toques voltam ao período todo; no celular, segurar o dedo mostra a dica; a roda do mouse fica com a página; o texto de ajuda muda entre mouse e toque); se a biblioteca não carregar, caem no SVG próprio com a série semanal acima de 800 pregões. Os anuais ficam no SVG. |
| `scripts/mudancas.py` | Compara a base nova com a commitada e escreve `mudancas.md` (entradas e saídas, balanços novos, cotações que mudaram mais de 15% em papéis com liquidez de pelo menos R$ 1 mi/dia, índice que mudou 5 pontos ou mais). |
| `scripts/historico.py` | Histórico diário da aba Simular: fechamento de cada ticker desde 2010 (COTAHIST, com códigos antigos colados pelo FCA), desdobramentos com data (ficha da B3 conferida pelo preço; os achados pelo LPA ou pela contagem ganham a data do salto do preço), proventos em dinheiro desde 2010 (página de eventos corporativos da B3, com a ficha por cima nos últimos 12 meses), CDI, IPCA e PTAX do Banco Central. Grava `data/historico/<TICKER>.js` e `data/historico/_indices.js`. No fim, chama `tesouro.py`. Roda depois de `processar.py`. |
| `scripts/tesouro.py` | Taxas do Tesouro Direto para a aba Tesouro: o arquivo diário "Taxas dos Títulos Ofertados pelo Tesouro Direto" do Tesouro Nacional (portal Tesouro Transparente, licença ODbL), com as taxas e preços do último dia de cada título e, no último dia de cada mês desde 2005, o juro real do Tesouro IPCA+ de cerca de 10 anos, a taxa do Tesouro Prefixado de cerca de 5 anos e a inflação implícita entre os dois; e a Selic do Banco Central (meta, SGS 432, e efetiva, SGS 1178). Grava `data/historico/_tesouro.js`. Para a aba Simular, grava também `data/historico/_tesouro_simular.js`: dia a dia desde 2010, o Tesouro Selic como índice e o Tesouro Prefixado (~5 anos) e o Tesouro IPCA+ (~10 anos) sem cupom que dava para comprar em cada dia, com preço e taxa, e o preço de venda de hoje ou o resgate de cada um. Para a aba Carteira, grava `data/historico/tesouro/<CÓDIGO>.js` (um por título desde 31/12/2004, menos o IGP-M+, que precisaria do IGP-M: preço de venda, preço e taxa de compra de cada dia e o que o título pagou, com juros semestrais, parcelas do Renda+ e do Educa+ e vencimento, cada pagamento no primeiro dia útil em ou depois da data marcada) e a lista `data/historico/_tesouro_titulos.js`. O código cabe na regra da tabela `transacao` (`^[A-Z0-9]{4,8}$`): T, a letra do tipo (S Selic, P Prefixado, F Prefixado com Juros, I IPCA+, B IPCA+ com Juros, R Renda+, E Educa+) e o vencimento em aammdd, como TB350515. O valor nominal atualizado do IPCA+ (pagamentos dos títulos de IPCA) sai do número-índice do IPCA do IBGE (SIDRA, tabela 1737), com o truncamento do Tesouro. Roda no fim de `historico.py`; se a fonte falhar, fica o arquivo da véspera. |
| `vendor/lightweight-charts/` | TradingView Lightweight Charts 5.4.0 (`lightweight-charts.standalone.production.js` do pacote do npm, com `LICENSE` e `NOTICE`; Apache-2.0). Só a aba Gráficos carrega, quando desenha um gráfico diário. A licença pede o aviso do `NOTICE` e um link para tradingview.com na página que usa a biblioteca: estão no rodapé da aba. Para trocar de versão, substitua o arquivo e suba o `?v=` de `LWC` em `graficos.js` (o teste confere que os dois batem). |
| `vendor/supabase/` | supabase-js 2.120.0 (`supabase.js`, o build UMD do pacote do npm, com `LICENSE` e `NOTICE`; MIT), o cliente do login e da tabela da aba Carteira. Só carrega quando a conta está configurada e a pessoa entra ou já entrou. Para trocar de versão, substitua o arquivo, atualize o `NOTICE` e suba o `?v=` de `SUPABASE_JS` em `carteira.js` (o teste confere que os dois batem). |
| `scripts/versionar.py` | Atualiza o `?v=` dos assets no `index.html` com o hash do conteúdo. Roda sozinho no fim do processamento. |
| `docs/arquitetura-comercial.md` | Proposta de arquitetura para vender acesso: formato da base (bruto → staging → Postgres), modelo de dados, API, planos, bloqueios jurídicos e fases. |
| `docs/metodologia-simulacao.md` | Metodologia do simulador: dados e tratamento, regras da simulação do passado (proventos, reinvestimento, IR do JCP, CDI e IPCA), modelo de blocos do retorno de referência, volatilidade e correlações, cenários e probabilidades, limites e referências. |
| `docs/metodologia-ranking.md` | Análise teórica do que olhar antes de comprar uma ação, setor a setor, e a metodologia completa da nota da aba Ranking: pilares, indicadores e fórmulas, indicadores futuros, perfis setoriais com pesos e travas, exemplos trabalhados, limites e referências. |
| `tests/` | `test_regras.py` (regras com dados sintéticos), `test_historico.py` (histórico diário com dados sintéticos), `test_simular.py` (contas do simulador em `simular_contas.js`, com a comparação com o Tesouro e o IR na venda das ações conferidos à mão; precisa do Node), `test_impostos.py` (regras de IR do JCP, IR e IOF da renda fixa e custódia do Tesouro em `impostos_contas.js`; precisa do Node), `test_tesouro.py` (leitura do arquivo do Tesouro, escolha dos títulos de referência, série mensal, Selic e os dados do Simular: índice do Tesouro Selic, título comprado em cada dia, preço de hoje e resgate; e as contas da aba em `tesouro_contas.js`: dias úteis conferidos contra os preços publicados, líquido até o vencimento, inflação implícita e lucro sobre preço; e os títulos da Carteira: código, preços, juros, parcelas, vencimento e o IPCA do IBGE com a volta ao arquivo guardado; precisa do Node), `test_graficos.py` (contas da aba Gráficos em `graficos_contas.js`: ajuste por desdobramento, retorno total, eixo comum, PTAX do dia, série semanal do SVG de reserva, marcas do eixo das datas e arquivo da biblioteca; precisa do Node), `test_qualidade.py` (cruzamentos com dados sintéticos e invariantes de `data/qualidade.js`), `test_setores.py` (grupos de setores em `setores_grupos.js`; precisa do Node), `test_metricas.py` (contas da página da empresa em `metricas_contas.js`: ROIC igual ao do ranking em todas as empresas da base, mediana do setor, faixa histórica dos múltiplos, retorno e risco com séries sintéticas e o filtro da lista de ações; precisa do Node), `test_revisar.py` (base × linhas da CVM e importação da revisão em `revisar_contas.js`; precisa do Node), `test_resumo.py` (resumo diário com dados sintéticos e invariantes das edições publicadas), `test_carteira.py` (contas da carteira em `carteira_contas.js`: preço médio, vendas, desdobramentos, proventos, US$, rentabilidade por cotas, marcas, CSV e armazenamento local e no Supabase com um cliente falso; e títulos do Tesouro: lotes, juros pela data de liquidação, IR do primeiro cupom, IOF, custódia com a isenção do Selic somada na carteira, parcela do Educa+, vencimento e série diária; e as regras de acesso de `db/carteira.sql`, a chave publicável e a ligação com `index.html`; precisa do Node), `test_carteira_vivo.py` (as mesmas chamadas do site contra o Supabase de verdade, com duas contas de teste que se apagam no fim: quem não entrou não lê nada e cada conta só vê e muda as próprias linhas; só com `CARTEIRA_VIVO=1`), `test_dados.py` (invariantes da base gerada) e `test_base.py` (base em Postgres; precisa de `DATABASE_URL_TESTE`). `python3 -m unittest discover -s tests` |
| `db/schema.sql` | Esquema da base em PostgreSQL (histórico por intervalo de cargas, retratos diários, catálogo de métricas). |
| `db/carteira.sql` | Tabela `transacao` das carteiras no projeto do Supabase das contas, com regras de acesso por linha (cada pessoa só lê e muda as próprias linhas), limite de 5.000 lançamentos por conta e `apagar_minha_conta()`. Idempotente. |
| `scripts/carregar_base.py` | Carrega `data/empresas.js` no Postgres numa transação, remonta a base a partir do banco e compara campo a campo; se divergir, desfaz tudo. |
| `requirements.txt` | Única dependência externa: `psycopg` (só para a base em Postgres; o processamento continua só com a biblioteca padrão). |
| `.github/workflows/atualizar.yml` | Atualização diária no GitHub Actions |
| `scripts/sources/` | ZIPs e JSON brutos baixados (fora do git, ~300 MB) |
| `auditoria.md`, `auditoria.json` | Saída da auditoria (regerada a cada execução) |
| `data/empresas.js` | `window.DADOS` com séries anuais em R$ mil, PTAX e índice. Gerado, não edite. |
| `data/brutos/` | Um arquivo por empresa (`window.BRUTOS`): as linhas da DRE, do balanço e do fluxo de caixa de cada DFP até o segundo nível (mais LPA e ajustes do caixa operacional), em R$ mil, com a série do site que cada linha alimentou em cada ano e a composição do capital de cada formulário. Gerados por `processar.py`; a aba Revisar baixa um de cada vez. |
| `data/historico/` | Um arquivo por ticker (`window.HIST`: datas e fechamentos compactos, eventos e proventos) e `_indices.js` (`window.INDICES`: CDI e PTAX diários, IPCA mensal), gerados por `historico.py`; e `_tesouro.js` (`window.TESOURO`: taxas do Tesouro Direto e Selic) e `_tesouro_simular.js` (`window.TESOURO_SIM`: o Tesouro comprado em cada dia, para a aba Simular), `_tesouro_titulos.js` (`window.TESOURO_TITULOS`: os títulos que dá para lançar na Carteira) e `tesouro/<CÓDIGO>.js` (`window.TITULOS`: preços e pagamentos de cada título), gerados por `tesouro.py`. O navegador só baixa os que a aba aberta usa. |
| `index.html`, `app.js`, `style.css` | Rotas: entrada (`#/`), lista de ações (`#/acoes`), ranking por fundamentos (`#/ranking`), agenda de proventos (`#/agenda`), comparar (`#/comparar/PETR4,VALE3`; os antigos `#/teia` e `#/mapa` caem nela), gráficos (`#/graficos`), simulador (`#/simular`), carteira (`#/carteira`), qualidade dos dados (`#/qualidade`) e página da empresa (`#/PETR4`), com cabeçalho-resumo, selos e navegação por seções. A lista de ações tem um filtro por indicadores (de/até em previsibilidade, P/L, P/VP, DY, ROE, ROIC, margem líquida, Dív.líq./EBITDA, valor de mercado e liquidez, nos números e unidades da tabela; com um limite, quem não tem o indicador sai). Na página da empresa, os cards de razão (múltiplos, ROE, ROIC, margens, dívida, CAGRs) trazem a mediana das outras empresas do mesmo grupo setorial ("Setor", com 3 ou mais delas com valor; senão "Geral", das outras empresas do site), o valuation mostra onde P/L, P/VP, EV/EBITDA e P/Receita de hoje ficam entre os fins de ano dos últimos 10 exercícios, e a seção Setor traz a tabela de comparáveis do grupo. A seção Retorno e risco carrega sob demanda o histórico diário do ticker e os índices (os mesmos arquivos da aba Gráficos): retorno com e sem proventos de 1 mês a 10 anos ao lado do CDI e do IPCA, volatilidade, maior queda e mínima e máxima de 12 meses; o mesmo histórico acrescenta o dividend yield aos múltiplos na história. Gráficos em SVG próprio, menos os diários da aba Gráficos (Lightweight Charts, em `vendor/`). Filtro de setor numa faixa sob o cabeçalho: vale para todas as abas (início, ranking, agenda e comparar, que passa a comparar o setor inteiro), fica gravado no navegador e mostra os 14 grupos de `setores.js` (os perfis setoriais do Ranking), não os 59 segmentos da B3; a escolha gravada antes dos grupos (nome de um segmento) vira o grupo dele. `app.js` expõe `window.RealTerms` (dados, formatos, textos, `visiveis()`, `setorAtivo()` e `grupoSetor()`) para os módulos abaixo. |
| `metricas.js` | Contas sem DOM da página da empresa, carregado antes de `app.js`: ROIC (a mesma conta do `q_roic` do ranking), referência do setor (mediana das outras empresas do grupo, com a troca para a de todo o site quando o grupo tem menos de 3 valores) e faixa histórica dos múltiplos (mínimo, máximo, mediana, posição de hoje e escala que manda para a borda os anos acima de 3× a mediana); e, sobre a série diária, variação no período, volatilidade anualizada, maior queda com as datas, mínima e máxima, dividend yield por ano e de 12 meses (pela data-com) e IPCA dos últimos meses publicados. Também lê o número que a pessoa digita no filtro da lista de ações ("6,5", "1.234,5") e confere se um valor cai na faixa. |
| `setores.js` | Grupos de setores, carregado antes de `app.js`: os perfis setoriais do Ranking (nome, nome curto e as grafias de cada segmento da B3 e da CVM), as holdings que seguem o negócio principal (ITSA, SIMH) e `grupoDe(empresa)`. Um só agrupamento para o filtro de setor e para os pares do Ranking; segmento desconhecido cai em "Holdings e outros" (`tests/setores_grupos.js` avisa). |
| `inicio.js` | Página de entrada (`#/`, `#/curso/7`): curso do básico ao avançado em 18 aulas e uma capa, em telas, num palco escuro inspirado em experiências de slides (grade fina, partículas de traços, título que se decodifica, contador, setas circulares e menu de aulas). Três níveis: o básico (empresa, ação, bolsa, preço, dividendos), ler a empresa (balanço, resultado, patrimônio, caixa, múltiplos, retorno, dívida) e avançado (diluição, ciclo, câmbio, governança, valor, método). Cada aula mostra "na prática" os números reais de uma empresa que o usuário escolhe no seletor Exemplo, com um desenho em SVG que se traça na entrada. Setas, teclado (← →), deslizar no celular; aulas vistas ficam marcadas no navegador. |
| `teia.js` | Aba Comparar (`#/comparar/PETR4,VALE3`; os antigos `#/teia` e `#/mapa` caem nela): até quatro empresas lado a lado. Placar (indicadores × empresas, valor real e cor pela posição entre as ações líquidas), régua do mercado (valor real contra a faixa do meio, a mediana e os extremos do mercado), previsibilidade por componente em barras, qualidade × preço (ROE × P/VP), receita em base 100, margem líquida por ano e tamanho/liquidez. Tudo em posição ou comprimento numa escala comum; o radar saiu porque ângulo e área enganam. As empresas escolhidas ficam no endereço. |
| `agenda.js` | Agenda de proventos (`#/agenda`): dividendos e JCP aprovados e ainda por pagar, das fichas da B3 (`e.agenda`, gravado pelo processamento). A página da empresa mostra os pagamentos dela. |
| `ranking.js` | Aba Ranking (`#/ranking`, `#/ranking/PETR4` abre a explicação da empresa): nota de fundamentos de 0 a 100 por empresa, em quatro pilares (qualidade, preço, solidez e futuro). Cada indicador vira percentil (metade contra os pares do mesmo perfil setorial, metade contra o mercado); 14 perfis setoriais cobrem os 59 segmentos da B3 (os grupos de `setores.js`, os mesmos do filtro de setor), com pesos, limite de dívida e pontos de análise próprios; travas para recuperação judicial, patrimônio negativo, prejuízo e dívida alta. Explicação por empresa (fatores a favor e contra, pilares, indicadores futuros) e metodologia na própria aba. Respeita o filtro de setor. Detalhes em `docs/metodologia-ranking.md`. Métrica quantitativa, não é recomendação. |
| `simular.js` | Aba Simular (`#/simular/PETR4,VALE3/2020-01-02/10000`): compra de uma ou mais ações num dia ou ano, com valorização, desdobramentos, dividendos e JCP (com ou sem reinvestimento e IR) até o último pregão, contra o CDI, o IPCA e o Tesouro Direto comprado no mesmo dia (Selic, Prefixado e IPCA+, antes e depois do IR e da custódia; as ações, antes e depois do IR sobre o ganho na venda); projeção de 5 anos da carteira de hoje em três cenários (percentis 10, 50 e 90), com retorno de referência pelos fundamentos (dividend yield sustentável + crescimento do lucro por ação + reprecificação parcial do P/L), volatilidade e correlações semanais de 3 anos e os pressupostos por ação à mostra. Detalhes em `docs/metodologia-simulacao.md`. Não é recomendação. |
| `impostos.js` | Regras de imposto das contas do site, num lugar só e com a data em que cada uma passou a valer: o IR retido na fonte sobre o JCP (15% até 2025, 17,5% desde 2026, pela data-com), usado pelas abas Simular e Carteira; o IR sobre o ganho na venda de ações (15%, isento com vendas de até R$ 20 mil no mês), usado pela comparação com o Tesouro no Simular; e, para as abas Tesouro, Simular e Carteira, o IR regressivo da renda fixa, o IOF dos primeiros 29 dias e a custódia da B3 pela data (0,30% ao ano até 2018, 0,25% de 2019 a 2021 e 0,20% desde 2022; no Tesouro Selic, desde agosto de 2020, só acima de R$ 10 mil). Quando a lei mudar, acrescente uma linha com a data nova. Expõe `window.RealTermsImpostos`; carrega antes de `simular.js`, `tesouro.js` e `carteira.js`. |
| `tesouro.js` | Aba Tesouro (`#/tesouro`), o Tesouro Direto como régua: Selic, juro real de ~10 anos, inflação implícita de ~5 anos e lucro sobre preço das ações do site; para cada título sem cupom, o rendimento até o vencimento bruto e líquido de IR, IOF e custódia, por ano corrido, e quanto fica acima da inflação que a pessoa escolher (para começar, o IPCA de 12 meses), com os dias úteis do calendário da ANBIMA como o Tesouro conta no preço; inflação implícita de cada prefixado; lucro sobre preço das ações (soma e mediana) contra o juro real no fim de cada ano e hoje; série mensal desde 2005. Carrega `data/historico/_tesouro.js` e `_indices.js` só quando abre. Não é recomendação. |
| `carteira.js` | Aba Carteira (`#/carteira`, `#/carteira/PETR4` abre o gráfico de uma ação): a pessoa registra compras e vendas (ação, data, quantidade, preço e custos; o site sugere o fechamento do dia e, na venda, mostra quantas ações havia) e vê o resultado: preço médio com custos (regra do IR), lucro das vendas pelo preço médio, desdobramentos, grupamentos e bonificações na quantidade, dividendos e JCP (líquido do IR retido: 15% até 2025, 17,5% desde 2026) pela data-com, a receber até o pagamento, resultado total e rentabilidade por cotas contra o CDI; em US$, pela PTAX de cada dia. Gráfico de cada ação com as compras e vendas marcadas (quantidade) e o preço médio, evolução do patrimônio contra o custo e da rentabilidade contra o CDI, posições encerradas, lista de lançamentos com edição, CSV para exportar e importar. Também recebe títulos do Tesouro Direto (escolhidos pelo nome, como "Tesouro IPCA+ 2035"; gravados pelo código de `tesouro.py`): cada compra é um lote e a venda sai dos mais antigos; o valor de cada dia é o preço de venda do Tesouro; juros semestrais para quem tinha o título liquidado antes do pagamento (a compra liquida no dia útil seguinte, a venda no mesmo dia); parcelas do Renda+ e do Educa+ e o vencimento entram como resgates; custódia da B3 provisionada dia a dia sobre o valor de cada lote e cobrada nos juros, na venda e no vencimento (no Selic, só sobre o que passa de R$ 10 mil, somados os títulos Selic da carteira); IR regressivo e IOF retidos como o Tesouro faz, com o IR do primeiro cupom de um lote comprado no meio do semestre só sobre a parte desde a liquidação (o resto entra no ganho da venda ou do resgate); e "se vender hoje", com custódia, IR e IOF. Na venda e no resgate, o IR vai sobre o ganho depois da custódia, como nas abas Tesouro e Simular (o manual do Tesouro calcula sobre o ganho bruto; a diferença fica perto de 0,03 ponto ao ano). Sem login, os lançamentos ficam no navegador; com login, na conta da pessoa no Supabase (veja Carteira e login). Expõe `window.RealTermsCarteira`; a aba Gráficos usa `transacoes()` e `marcadores()` para marcar compras e vendas no gráfico de cotação. Não é recomendação nem cálculo de imposto. |
| `termos.js` | Glossário PT/EN com dica ao passar o mouse (no celular, ao tocar): o que o termo é, como ler, exemplo de valor bom e ruim e a mediana atual das ações líquidas. Os termos são achados pelo texto depois de cada renderização (`MutationObserver` em `#app`); termo novo é uma linha em `LISTA`, com os nomes em PT e EN (texto exato ou expressão regular, para rótulos com números como "Desdobramento 1:2"). Termo que só vale numa aba leva um seletor de escopo: "Price" é o pilar no Ranking e a cotação na lista de ações. Cobre indicadores, demonstrações, eventos de ações, a nota e os pilares do Ranking e os termos do Simular. |
| `scripts/gerar_paginas.py` | Páginas estáticas indexáveis por empresa (`acao/PETR4/`), índice por setor (`acao/`), `sitemap.xml` e `robots.txt`, em inglês, com título, descrição, Open Graph e schema.org. Roda todo dia no Actions. O endereço público fica em `SITE_URL`. |
| `scripts/resumo.py` | Resumo diário em inglês (Real Terms Daily) em `resumo/`: uma edição por pregão (`resumo/2026-11-24/`), o arquivo com a mais recente (`resumo/index.html`) e o feed RSS 2.0 (`resumo/feed.xml`), com cada edição completa em HTML de e-mail. Cada edição traz o câmbio do dia, quantas ações subiram e caíram, as cinco maiores altas e quedas em dólares, os proventos do pregão seguinte, o que mudou desde a edição anterior (proventos anunciados, balanços entregues, índice que mudou 3 pontos ou mais, quem entrou ou saiu da base) e uma aula do curso. O conteúdo fica em `resumo.json` e o retrato da base, em `estado.json`, que a edição seguinte compara; as páginas e o feed são redesenhados a partir deles. A edição sai na primeira execução que traz o pregão novo (`cotacoes_em`), até 4 dias depois dele, e espera se o histórico diário ainda não tem o fechamento do dia; `--data AAAA-MM-DD` gera um pregão específico, `--refazer` refaz a edição que já existe e `--enviar` manda a mais recente pelo Buttondown (veja Newsletter). A primeira edição (2026-11-20) é semanal, de quando a newsletter era semanal; `semana/` só redireciona para `resumo/`. |
| `scripts/gerar_imagens.swift` | Gera `og.png` (imagem de compartilhamento 1200×630) e os ícones `icon-180.png`/`icon-512.png` com AppKit: `swift scripts/gerar_imagens.swift`. `favicon.svg` e `manifest.webmanifest` são escritos à mão. |
| `i18n.js` | Textos da interface em português e inglês (seletor PT/EN no topo; o padrão segue o idioma do navegador). Setor em inglês vem da B3; controle, segmento e país têm tradução em `I18N_MAPAS`. |

Depois de editar `app.js` ou `style.css`, rode `python3 scripts/versionar.py` (o processamento já faz isso).

## Dados conferidos da base-dfp (piloto, 11 empresas)

Na página da empresa (`#/TICKER`) de PETR4, VALE3, ITUB4, BBDC4, BBAS3, BBSE3, PSSA3, WEGE3, EGIE3, RENT3 e PRIO3,
`dfp.js` acrescenta duas seções: "Lucro ajustado e não recorrentes" (lucro dos controladores × lucro ajustado por
ano, e a lista de eventos com o link da prova) e "Política de dividendos" (mínimo, proventos declarados, payout e
aderência ano a ano). Os arquivos `data/dfp/<TICKER>.js` vêm do repositório `base-dfp` (`python3 exportar.py`,
não edite à mão) e só trazem itens conferidos; cada número leva documento, página, trecho e link da CVM. Sem
conversão, itens em US$ ficam fora da soma. A citação principal é a DFP auditada (notas e demonstrações) sempre que o
número está lá (regra `confere_dfp` da base-dfp, com o release como link secundário); número que só está no release
ou no Relatório da Administração leva o selo "não auditado". Variação cambial (inclusive hedge cambial e conversão) não é não recorrente: fica no lucro ajustado e aparece em cada ano à parte, como "Efeito cambial no ano, não ajustado". Testes: `tests/test_dfp.py` (contas em `tests/dfp_contas.js` e
invariantes dos arquivos).

## Automação

O GitHub Actions roda `.github/workflows/atualizar.yml` em todo dia útil, às 20h17 de Brasília (e sob demanda pela aba Actions):

1. `processar.py` baixa só o que falta ou venceu: pregões novos todo dia; fichas e lista da B3, DFP e ITR recentes a cada 7 dias. As fontes ficam no cache do Actions.
2. `historico.py` atualiza o histórico diário da aba Simular. Se falhar, a base sai do mesmo jeito, com o histórico da véspera, e um issue avisa.
3. `resumo.py` publica a edição do resumo em inglês quando um pregão novo entra na base; sem pregão novo, só redesenha `resumo/`. O agendamento do GitHub atrasa umas cinco horas, então o pregão de cada dia sai na madrugada seguinte.
4. `gerar_paginas.py` reescreve as páginas indexáveis (`acao/`) e o sitemap, com as edições do resumo.
5. Testes de regressão.
6. `auditar.py --externo --trava`: se a cobertura cair abaixo de 97%, a base encolher mais de 5% ou surgirem mais de 5 ocorrências graves novas, o job falha e nada é publicado.
7. `mudancas.py` resume o que mudou desde o último commit.
8. Commit de `data/empresas.js`, `data/brutos/`, `data/historico/`, `index.html`, das páginas indexáveis, de `resumo/` e da auditoria; o GitHub Pages publica o commit.
9. Um issue avisa quando há mudanças relevantes ou quando a atualização falha (o GitHub manda por e-mail).
10. Se o segredo `DATABASE_URL` existir, `carregar_base.py` grava a mesma base no Postgres. Se a carga falhar, o site já foi publicado e um issue próprio avisa; nada fica gravado pela metade.
11. Se o segredo `BUTTONDOWN_API_KEY` existir, `resumo.py --enviar` confere a chave e cria a edição nova no Buttondown e commita o registro do envio (veja Newsletter). Roda mesmo se a carga no Postgres falhar; se o envio falhar, um issue avisa.

Os dados trimestrais (ITR) entram nos indicadores de 12 meses: último exercício + acumulado do ano − acumulado do mesmo período do ano anterior.

## Newsletter (Buttondown)

O resumo diário também sai por e-mail pelo [Buttondown](https://buttondown.com) (newsletter `RealTerms`, "Real Terms Daily"), sem script de terceiros no site.

- **Inscrição.** Formulário em HTML puro no fim das páginas de empresa (`acao/`), no arquivo (`resumo/`) e em cada edição. O endereço usa `BUTTONDOWN` em `scripts/gerar_paginas.py`, o nome da newsletter no Buttondown; vazio, as páginas ficam só com o RSS. O campo oculto `metadata__origem` guarda de que página veio a inscrição.
- **Envio.** O passo "Resumo diário por e-mail" do Actions roda `resumo.py --enviar` depois da publicação. Ele confere a chave a cada execução (chave recusada abre um issue no mesmo dia). Ele cria a edição mais recente pela API (`POST /v1/emails`, com a versão da API fixa em `VERSAO_API`) e grava `resumo/<pregão>/envio.json`. Com `ENVIO_AUTOMATICO = True` (o padrão desde 26/11/2026), sai direto para os inscritos; com `False`, entra como rascunho, para conferir no Buttondown, e um issue avisa.
- **Uma vez só.** Não manda se já existe `envio.json`, se o Buttondown já tem um e-mail com o mesmo assunto (o registro pode não ter chegado ao git) ou se a edição tem mais de 4 dias.
- **Chave.** `BUTTONDOWN_API_KEY` fica nos segredos do repositório (Settings → Secrets and variables → Actions). Sem ela, o passo não roda.

## Carteira e login (Supabase)

A aba Carteira funciona sem login: os lançamentos ficam no navegador (`localStorage`) e podem ser exportados em CSV. Com login (e-mail e senha), ficam na conta da pessoa e aparecem em qualquer aparelho; ao entrar, o que já estava no navegador pode ser levado para a conta. A pessoa pode apagar a conta, e os lançamentos vão junto.

- **Projeto separado.** As contas ficam num projeto do Supabase só para elas (`real-terms-contas`, região São Paulo, plano grátis), não no projeto da base de dados (`DATABASE_URL`). A chave publicável vai no site, à vista de todos; quem protege os dados são as regras de acesso por linha de `db/carteira.sql`.
- **Ligar e desligar.** `CONTA.url` e `CONTA.chave` (chave publicável, `sb_publishable_…`) no começo de `carteira.js`. Vazios, o site não mostra login e a carteira fica só no navegador. Nunca use a chave secreta (`sb_secret_…`) nem a `service_role`: o teste falha.
- **Confirmação de e-mail desligada.** O envio de e-mail padrão do Supabase só entrega para a equipe do projeto (e 2 por hora), então *Authentication → Sign In / Providers → Email → Confirm email* fica desligado e a conta vale na hora. Por isso o site não confere se o e-mail é da pessoa e não há "Esqueci a senha". Para ligar os dois: configure um SMTP próprio (*Authentication → Emails → SMTP Settings*; uma senha de app do Gmail serve), religue *Confirm email*, ponha o endereço do site em *Authentication → URL Configuration* (Site URL e Redirect URLs, `https://edpschw.github.io/previsibilidade-acoes/`) e mude `CONTA.recuperarSenha` para `true`. O botão "Entrar com Google" (`CONTA.google`) pede o provedor Google ligado no Supabase.
- **Para recriar o projeto.** Crie o projeto, rode `db/carteira.sql` no SQL Editor (ou pelo conector do Supabase), desligue *Confirm email* e copie o endereço e a chave publicável (*Project Settings → API Keys*) para `CONTA`. Para conferir as regras de acesso de ponta a ponta: `CARTEIRA_VIVO=1 python3 -m unittest tests.test_carteira_vivo -v`.
- **Pausa do plano grátis.** O Supabase pausa projetos grátis depois de uma semana sem uso. Pausado, entrar e ler a carteira da conta falham com o aviso "sem conexão com o servidor"; nada se perde, e tudo volta com *Restore project* no painel. Sem login, a carteira do navegador continua funcionando.
- **Privacidade.** O banco guarda só o e-mail, a senha (com hash, no Supabase Auth) e os lançamentos. As contas da carteira (resultado, proventos, rentabilidade) rodam no navegador.

## Base em PostgreSQL

Primeiro passo da Fase 1 de [`docs/arquitetura-comercial.md`](docs/arquitetura-comercial.md): a mesma base do site, agora num Postgres com histórico. O site continua lendo `data/empresas.js`; nada muda para quem usa.

- **Histórico por carga.** Cada atualização é uma carga. Cadastro, tickers, fundamentos, ajustes, preços de fim de exercício e PTAX têm `carga_de`/`carga_ate`: só ganha linha nova o que mudou (uma reapresentação, por exemplo), e qualquer carga passada pode ser remontada. Cotação, valor de mercado e índice ficam em retratos por carga (`retrato_empresa`, `retrato_papel`, `indice`), o que guarda o histórico diário desde a primeira carga.
- **Correções como dado.** Ações estimadas pelo LPA e ações com escala corrigida viram linhas da tabela `ajuste`.
- **Reais, não R$ mil.** Valores monetários são gravados em reais. O catálogo `metrica` diz unidade, natureza (fluxo ou saldo, que decide a PTAX) e nome em português e inglês.
- **Conferência.** Antes de confirmar, o script remonta o JSON a partir do banco e compara campo a campo (188 empresas depois do corte de liquidez). Qualquer diferença desfaz a transação.

Para ligar em produção:

1. Crie um Postgres gerenciado (Supabase ou Neon têm plano grátis) e copie a string de conexão.
2. No GitHub: *Settings → Secrets and variables → Actions → New repository secret*, nome `DATABASE_URL`.
3. A próxima atualização diária cria as tabelas e faz a primeira carga. Para carregar já:

```bash
DATABASE_URL='postgresql://…' python3 scripts/carregar_base.py
```

Consultas de exemplo:

```sql
-- maiores empresas hoje
select ticker_principal, nome, valor_mercado, indice_brl from empresa_atual order by valor_mercado desc nulls last limit 10;

-- receita anual da WEGE, em reais
select f.exercicio, f.valor from fundamento_anual_atual f join empresa_atual e using (empresa_id)
where e.ticker_principal = 'WEGE3' and f.metrica = 'receita' order by 1;

-- valores reapresentados: o que mudou e em que carga
select * from fundamento_anual where carga_ate is not null order by carga_ate desc limit 20;
```

O esquema é idempotente (`create … if not exists`) e roda a cada carga. Mudança em tabela que já existe pede um `alter table` à mão até a base ganhar uma ferramenta de migração.

## Escopo: só a carteira do Ibovespa

Desde 2026-12-08, a pedido do usuário, o site mostra só as companhias da carteira teórica do Ibovespa (`scripts/ibovespa.json`, 74 companhias em dez/2026, copiada de `base-dfp/config/ibovespa.json`). O filtro fica num ponto só: `processar.py` chama `aplicar_universo` logo depois do corte de liquidez, e tudo o que lê `data/empresas.js` passa a ver só o índice (abas, ranking, páginas `acao/`, sitemap, resumo diário, auditoria). A chave é `SOMENTE_IBOVESPA` em `scripts/universo.py`; com `False`, volta o universo pelo corte de liquidez (os textos de `i18n.js`, `inicio.js` e `ranking.js` que citam o Ibovespa voltam a ser trocados à mão).

- **Ranking:** os percentis passam a ser calculados dentro do Ibovespa. Na primeira aplicação, a nota média das 74 caiu de 57,7 para 55,4 (mediana da mudança: 2 pontos; a maior, −8, VAMO3 e NATU3), porque a comparação deixou de incluir as empresas menores.
- **Auditoria:** a cobertura é medida contra os emissores do índice acima do corte, e a trava de encolhimento (5%) não compara bases de universos diferentes (`universo` em `auditoria_resumo.json`).
- **Resumo diário:** a edição que pega a troca diz quantas empresas saíram, sem listá-las uma a uma.
- **Postgres:** `carregar_base.py` não apaga quem saiu só por estar fora do índice; as linhas dela são encerradas (`carga_ate`) e o histórico fica. Os dados brutos em `scripts/sources/` também ficam.
- **Carteira nova:** a B3 refaz a carteira a cada quatro meses. Atualize `scripts/ibovespa.json` pela API `GetPortfolioDay` (índice IBOV) e confira o `cd_cvm` de quem entrar.

## Escopo: corte de liquidez

Só entram empresas com volume médio diário (todas as classes, últimos 21 pregões) de **R$ 1 mi ou mais**. Quem já está na base só sai abaixo de **R$ 500 mil**, para não entrar e sair a cada mês por oscilação de volume. Em nov/2026 o corte deixou 188 de 345 empresas, com 99,95% do volume negociado e 96,9% do valor de mercado; abaixo dele ficam papéis que quase não negociam (em geral, ações de controladas e estatais com free float mínimo, como MRSA3B e REDE3), em que preço e múltiplos não são confiáveis e que um investidor estrangeiro não consegue comprar nem vender.

Abaixo do corte, a empresa fica fora de tudo: `processar.py` aplica o corte logo depois do cadastro (`aplicar_corte`, antes de fichas da B3, DFP e ITR), o site e as páginas de `acao/` não a mostram, `auditar.py` mede a cobertura só contra os emissores acima do corte e `carregar_base.py` apaga do Postgres, com o histórico, toda empresa que não está no JSON (`expurgar`). Para aplicar o corte sem a folga (como na primeira vez): `python3 scripts/processar.py --corte-estrito`.

## Fontes

- DFP: https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC/DFP/DADOS/
- FCA (tickers, setor, segmento, controle, negociação no exterior): https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC/FCA/DADOS/
- Cotações: série histórica da B3 (COTAHIST), https://bvmf.bmfbovespa.com.br/InstDados/SerHist/. Arquivos diários a partir de 2018 (último pregão de cada ano e os 21 pregões mais recentes, para preço atual e liquidez); anuais de 2009 a 2017.
- Lista de emissores da B3 (CNPJ, código CVM, raiz do ticker) e ficha de cada emissor (ações ON/PN atuais, proventos com data-com): API pública `sistemaswebb3-listados.b3.com.br`
- PTAX venda diária: API SGS do Banco Central, série 1
- CDI diário (série 12) e IPCA mensal (série 433): API SGS do Banco Central, para a aba Simular
- Proventos em dinheiro desde 2010, para a aba Simular: página de eventos corporativos de cada emissor na mesma API da B3 (`GetListedCashDividends`); a ficha só traz os últimos 12 meses
- Cotações diárias desde 2010 para a aba Simular: arquivos anuais da COTAHIST (os de 2018 em diante são lidos uma vez e guardados resumidos no cache) e os diários recentes

## Índice de previsibilidade

Calculado sobre os últimos 10 exercícios (mínimo de 5), em R$ e em US$:

| Componente | Peso | Regra |
|---|---|---|
| Lucro positivo | 30 | fração dos anos com lucro > 0 |
| Margem estável | 25 | 1 − desvio-padrão da margem líquida / 15 p.p. |
| Receita estável | 15 | 1 − desvio-padrão do crescimento anual / 30 p.p. |
| Crescimento constante | 15 | R² da tendência linear da receita (0 se cai) |
| Dividendos regulares | 15 | fração dos anos com dividendos/JCP pagos |

## Validação

```bash
python3 scripts/auditar.py --externo
```

A auditoria tem três camadas:

1. **Cobertura.** Parte do que a B3 negocia de fato (ações ON/PN/units com negócio nos últimos 21 pregões) e diz, para cada emissor ausente, em que etapa ele caiu. Também lista o caminho inverso: empresas da base sem negócio.
2. **Consistência interna.** Cada empresa passa por regras que comparam números entre si: identidade do fluxo de caixa (operacional + investimento + financiamento + câmbio = variação do caixa), LPA calculado × LPA declarado na DRE (pelas ações do fim do ano e pela média do ano), ações B3 × DFP, PL × ativo, saltos de ações e receita, margens e múltiplos fora de faixa, DY de 12 meses × DY do exercício, cotação parada, preço que muda de escala depois do balanço.
3. **Referência externa.** Contagens públicas de empresas listadas e, com `--externo`, cotação e valor de mercado de PETR4, VALE3, ITUB4 e MGLU3 na brapi.dev (os únicos liberados sem chave).
4. **Cruzamentos entre fontes** (`scripts/qualidade.py`). O mesmo número, lido em duas fontes ou por dois programas, tem de bater; cada cruzamento diz quantos casos testou, quantos passaram e quais falharam, com os dois valores. O resultado fica na aba Qualidade (`#/qualidade`), empresa a empresa: cada caso de cada cruzamento com os dois valores, a nota de confiabilidade e as ocorrências da empresa; no fim, a PTAX, a cobertura e a data de cada fonte.

5. **Revisão à mão** (aba Revisar, `#/revisar`). Empresa por empresa, a base do site ao lado das linhas da DFP de onde ela vem; cada célula da base que não bate com a soma dessas linhas fica em amarelo. `test_dados.py` confere o mesmo nas séries de uma linha só (receita, lucros, ativo, patrimônio e fluxos de caixa): mais de 26 mil células batem.

A comparação da base com as linhas da CVM achou dois erros do processamento nas séries que somam linhas (capex, dividendos pagos e a depreciação que entra no EBITDA), já corrigidos com teste em `test_regras.py`: o arquivo da CVM repetia linhas idênticas de algumas empresas (AMOB3, AUAU3, BRST3 e SAUD3 em 2022–2023), e o valor saía em dobro ou em triplo; e trazia dois documentos de uma mesma empresa (Tenda em 2023, que entregou o 1º trimestre como DFP; Cosan em 2013, que mudou o exercício social), e os dois entravam na soma. Achou também valores diferentes para a mesma linha no mesmo arquivo (AMOB3, BRST3 e SAUD3): a base fica com o último, e a aba Revisar marca a célula com os valores na dica.

O cruzamento do preço de fim de exercício com o histórico diário achou um erro do processamento: em 2020 e 2024 a base guardava o fechamento do pregão anterior ao último do ano, porque a B3 tinha respondido 404 ao arquivo diário do último pregão e a marca do 404 nunca mais deixava pedir de novo. No fim do ano a marca agora é ignorada (`baixar_dia(insistir=True)`), com teste em `test_regras.py`.

Problemas que a auditoria revelou e que o processamento já trata:

| Problema | Exemplo | Tratamento |
|---|---|---|
| Empresa sem controladas só publica a demonstração individual | Sanepar, TIM (consolidado zerado) | consolidado quando existe e não está zerado; senão individual |
| Código de negociação errado ou ausente no FCA | BTG ("000000"), CSN Mineração ("25585"), CSN ("4030"), Marfrig ("ADR"), B3 (sem linha) | tickers pela lista de emissores da B3, casada por código CVM; do FCA só entra código com raiz começando por letra e classe de ação (3 a 8 ou 11) |
| B3 cadastra o CNPJ de uma filial | Tupy | casamento pelo código CVM |
| Linha repetida no arquivo da DFP | União Pet, Automob, BRST3 e SAUD3 em 2022–2023 (capex, dividendos e depreciação em dobro ou triplo) | a linha idêntica conta uma vez |
| Dois documentos da empresa no arquivo anual | Tenda 2023 (1º trimestre entregue como DFP), Cosan 2013 (troca do exercício social) | fica o documento mais recente, nas demonstrações e na contagem de ações |
| Ações declaradas em escala errada | CSN Mineração 2025 (×10), Vivo 2020–21 (em milhares), IMC 2025 (×20) | continuidade do valor de mercado + LPA declarado + mediana da série |
| Lucro da controladora preenchido com zero | CSN Mineração 2023–24 | usa o lucro consolidado |
| Ações mudaram depois do balanço | Gafisa, Azul, Light, Toky | valor de mercado com a quantidade atual da B3 |
| Raiz de ticker com dígito | B3SA3 | classe pelo número após os 4 primeiros caracteres |
| Caixa operacional muito acima do EBITDA | Sanepar 2025 (R$ 7,1 bi × EBITDA de R$ 3,0 bi) | auditoria explica a diferença por capital de giro ou por itens sem efeito no caixa (impairment, provisões); a página da empresa avisa quando o capital de giro infla o fluxo de caixa livre |

O que sobra no relatório são, em geral, erros de preenchimento das próprias empresas (LPA com sinal trocado ou por lote de mil ações) ou situações reais (holdings com receita zero, empresas em recuperação com múltiplos extremos).

## Limitações conhecidas

- Preços guardados sem ajuste (`precos_ano`). O gráfico e a tabela por ação ajustam pelos eventos de `eventos_acoes` a partir do `ano_preco`; evento que nenhuma fonte mostra, ou ajuste que só corrige a contagem, deixa salto no gráfico. Os múltiplos históricos usam preço e ações na mesma base.
- Valor de mercado atual = ações ON e PN da B3, menos a tesouraria do último balanço, × cotação de cada classe (units divididas pela composição). No histórico, ações da DFP; antes de 2020 a DFP não traz a quantidade e ela é estimada pelo LPA declarado.
- Número de ações (`acoes_cvm`): composição do capital do formulário mais recente entregue à CVM (ITR do trimestre ou DFP), com ON e PN emitidas e as em tesouraria. Usa a mesma correção de escala da série anual; quando DFP e B3 concordam e o ITR difere delas por potência exata de 10, é escala trocada no formulário e é corrigida (BGIP4 e FIEI3 em 2026). Diferença maior que 5% para a B3 aparece na página como aviso: em geral é grupamento, desdobramento ou emissão depois do formulário.
- Ações por ano e métricas por ação: a série `acoes` (fim de cada exercício, sem tesouraria; antes de 2020 estimada pelo LPA declarado, na escala do ano seguinte com quantidade) vai para a base de ações de hoje com `eventos_acoes`, em três fontes, nesta ordem:
  1. ficha da B3 (data "com" e fator), mantido só quando a contagem anual da CVM confirma o salto: folga de 15% de recompra e de emissão no mesmo ano (até 2,5×, ou qualquer tamanho se a contagem andou 2× ou mais no sentido do evento, como na Americanas em 2024). Nos anos estimados pelo LPA o salto pode vir no exercício seguinte; evento de janeiro a abril pode já estar na DFP do ano anterior (IRB, 2023). A ficha também lista eventos que a contagem não mostra (o Itaú tem um grupamento 100:1 em 2011), por isso a confirmação;
  2. LPA reapresentado (`origem: "lpa"`): cada DFP repete o LPA do ano anterior, refeito na base nova quando há desdobramento, grupamento ou bonificação (CPC 41), e emissão não muda esse número. Razão a 1% de um fator usual, confirmada pela contagem, vira evento com o fator exato;
  3. inferência pela contagem (`origem: "contagem"`): salto a 3% de um fator usual (1:2, 1:3… 10:1) que a cotação não desmente vira `ajuste` (Vivo em 2025, CSN Mineração em 2021); salto de 3× ou mais sem explicação, sem cotação ou com ano estimado e valor de mercado impossível, vira `base`: os anos anteriores ficam sem valor por ação (GPS na abertura de capital). Emissão com cotação (Casas Bahia, 2025) fica como está; ano que já tem evento da B3 ou do LPA não é inferido, e o LPA reapresentado igual veta a inferência.
  Cada evento tem `ano` (contagem) e `ano_preco` (primeiro fim de ano cotado na base nova); quando diferem, o valor de mercado daquele ano é refeito com as duas na mesma base. Ajuste sem `ano_preco` corrige só a contagem (erro na estimativa pelo LPA, como a Vale em 2009). Com a quantidade ajustada saem LPA, VPA, dividendo e FCL por ação ano a ano, a variação anual de ações (recompra × diluição), os CAGR de 5 anos de LPA, dividendo por ação e quantidade de ações, e a cotação histórica ajustada. Os eventos que não vieram da B3 aparecem na auditoria como `info`, para conferir.
- Últimos 12 meses só para empresas com exercício de janeiro a dezembro e ITR posterior ao último balanço anual.
- DY 12 meses = proventos com data-com nos últimos 12 meses segundo a ficha da B3. Para quem paga uma vez por ano perto da virada do período, a janela pode pegar zero ou dois pagamentos; o DY do exercício (DFP) fica ao lado para comparar.
- Empresas sem negócio na B3 no último mês ficam sem cotação e múltiplos.
- Bancos e seguradoras têm outro plano de contas, então margens operacionais e dívida ficam em branco.
- O ticker principal é o de maior volume no último mês.
- A quantidade de ações vem sem escala na CVM. O script corrige pelo LPA e pela continuidade entre anos, mas empresas pequenas podem ter erro.

Ferramenta de dados, não recomendação de investimento.
