# Fundos imobiliários

A rota `#/fiis` lista as cotas da carteira de referência do IFIX que foram negociadas no pregão indicado. Cada linha dá acesso à ficha do fundo, por exemplo `#/fiis/HGLG11`. A ficha combina o preço e o volume do pregão com os dados do informe mensal da CVM. A lista permite filtrar por segmento e por tipo (imóveis, recebíveis, fundo de fundos ou híbrido) e ordenar por P/VP, número de cotistas, DY de 12 meses ou vacância. Sem `data/fiis_detalhes.js`, a lista volta ao DY mensal do informe e o filtro de tipo some. A ficha também traz o gráfico, os fechamentos em tabela e o atalho para comparar com ação e Tesouro. A estrela guarda o ticker em Favoritos no navegador.

## Fontes e cálculo

- A cesta de referência vem do [Boletim Diário do Mercado da B3 de 30/10/2026, nº 208, páginas 21 e 22](https://arquivos.b3.com.br/bdi/download/bdi/2026-10-30/BDI_02_20261030.pdf#page=21). A composição é histórica. Em cada revisão deve-se confrontar os nomes de pregão e os códigos da lista `CESTA` com os da nova carteira, inclusive incorporações e mudanças de ticker.
- O preço e o volume vêm do [COTAHIST da B3](https://www.b3.com.br/pt_br/market-data-e-indices/servicos-de-dados/market-data/historico/mercado-a-vista/series-historicas/), mercado à vista 010, código BDI 12. O preço é o fechamento dividido pelo fator de cotação. O volume é o total financeiro do pregão.
- A janela mensal parte do último fechamento até a data inicial. Checa-se a existência de histórico anterior para evitar mostrar como anual uma variação de poucos meses. O gráfico e a variação da ficha estão em reais. Na visão em dólares, os cartões de preço, VP por cota e volume usam a PTAX indicada. O comparador converte os pontos pela PTAX de cada data.
- As séries usam preços observados. Razões entre fechamentos consecutivos inferiores a 0,65 ou superiores a 1,50 interrompem a série antes do salto. É uma proteção contra quebras de escala sem documentação. Pode retirar uma variação econômica real e deixar passar eventos menores. A série mede apenas a variação da cota. O DY mensal fica separado do gráfico.

## Informes mensais da CVM

O programa lê os arquivos Geral e Complemento dos [informes mensais estruturados da CVM](https://dados.cvm.gov.br/dataset/fii-doc-inf_mensal). Para cada `CNPJ_Fundo_Classe`, escolhe a competência mais recente entregue até o pregão, limitada aos 120 dias anteriores. Dentro dessa competência, prevalece a maior versão e, em caso de empate, a entrega mais recente. O complemento precisa ter o mesmo CNPJ, competência e versão. Conflitos na mesma chave impedem a publicação dos indicadores.

O vínculo exige o ISIN completo de 12 caracteres do COTAHIST e do campo `Codigo_ISIN`. Quando houver mais de um CNPJ para um ISIN, o código só aceita uma correspondência documentada em `CNPJ_CONFERIDO`. Para os três casos revistos, os documentos da B3 confirmam [XPML11](https://www.b3.com.br/data/files/EE/F1/F5/0A/5CC5E810D34843E8AC094EA8/Anuncio%20de%20Inicio%20-%20XP%20Malls%20FII%20-%2011%20Emissao.pdf#page=1), [HSAF11](https://www.b3.com.br/data/files/88/C1/FF/DA/8EB0F8100E866AE8AC094EA8/Anuncio%20de%20Inicio%20-%20HSI%20Ativos%20Financeiros%20FII%20-%204%20Emissao.pdf#page=1) e [TRXF11](https://www.b3.com.br/data/files/2E/C0/A7/6C/EE00B810E9C1AAA8AC094EA8/Prospecto%20Definitivo%20-%20TRX%20Real%20Estate%20FII%20-%209%20Emissao.pdf#page=1).

- **VP por cota** vem do informe. As quantidades emitidas devem coincidir nos dois arquivos. O valor declarado precisa conferir com o patrimônio líquido dividido pelas cotas, com tolerância de meio centavo ou 0,01%, a maior das duas.
- **P/VP** divide a cotação do pregão pelo VP da competência indicada. Uma quebra de escala em mês posterior ao informe impede o cálculo até surgir um VP compatível. A razão permanece a mesma ao trocar de moeda.
- **DY mensal** usa a fração `Percentual_Dividend_Yield_Mes` da competência, sem anualização. O valor precisa estar entre 0 e 10% e coincidir com a diferença entre rentabilidade efetiva e patrimonial do mês, com tolerância de 0,002 ponto percentual. A ficha mostra um traço se algum campo faltar ou os três vierem zerados simultaneamente. Esses critérios são filtros de plausibilidade. O DY declarado não comprova um pagamento em uma data específica.
- **Cotistas** usa `Total_Numero_Cotistas` e a data informada para essa contagem. A ficha identifica ainda a razão social, o segmento declarado, o CNPJ da classe, o ISIN, a competência, a versão e a data de entrega.

### Conferência da base de 15/12/2026

Dos 99 códigos da cesta de referência, 92 tinham negociação no pregão. Houve 86 informes conciliados com VP e P/VP, 85 contagens de cotistas e 66 valores de DY mensal. A competência foi setembro para 1 fundo, outubro para 65 e novembro para 20. BTCI11, FATN11, PCIP11, PMLL11, PSEC11 e TVRI11 ficaram só com dados de mercado por falta de correspondência exata de ISIN na janela. WHGR11 ficou sem contagem válida de cotistas. Entre os 86 informes, 19 tinham o bloco de rentabilidade todo zerado e CACR11 estava sem DY declarado.

| Fundo | Preço em 15/12 | VP de outubro | P/VP | DY de outubro | Cotistas | Entrega |
|---|---:|---:|---:|---:|---:|---|
| KNCR11 | R$ 100,19 | R$ 102,19 | 0,98 | 0,9468% | 601.937 | 13/11/2026 |
| HGLG11 | R$ 142,70 | R$ 165,02 | 0,86 | 0,6943% | 633.787 | 13/11/2026 |
| XPML11 | R$ 85,58 | R$ 104,56 | 0,82 | 0,4624% | 800.705 | 18/11/2026 |

### Fechamento de 16/12/2026

Dos 92 fundos com negociação, 90 têm histórico contínuo de pelo menos 12 meses. O gráfico de CACR11 e MFII11 começa depois da quebra de escala. A cobertura do VP e do DY mensal permaneceu em 86 e 66 fundos, respectivamente. Os fechamentos desse pregão foram R$ 99,98 em KNCR11, R$ 141,00 em HGLG11 e R$ 85,95 em XPML11. A aba Qualidade lista os fundos com lacunas e leva à ficha de cada um.

## Conferência externa

Os fechamentos lidos do COTAHIST em 07/12/2026 coincidiram com os publicados no Clube FII para [KNCR11](https://www.clubefii.com.br/ativos/fii/KNCR11/kinea-rendimentos-imobiliarios-fii-resp-lim) (R$ 102,44), [HGLG11](https://www.clubefii.com.br/ativos/fii/HGLG11/patria-log-fdo-inv-imob-responsabilidade-ltda) (R$ 142,00) e [XPML11](https://www.clubefii.com.br/ativos/fii/XPML11/xp-malls-fdo-inv-imob-fii-resp-lim) (R$ 89,00). A conferência cobre apenas os três fechamentos nessa data.

## Rendimentos, vacância e avisos

`scripts/fiis_detalhes.py` completa os fundos de `data/fiis.js`. Grava `data/fiis_detalhes.js` (`window.FIIS_DET`, um registro curto por fundo, para a lista) e `data/fiis/<CÓDIGO>.js` (`window.FII`, o histórico de cada fundo, baixado só quando a ficha abre). `fiis-detalhes.js` faz as contas no navegador e desenha a parte "Rendimentos e o fundo" da ficha. Os números ficam em reais também na visão em dólares.

- **Fundo e CNPJ.** Vale o CNPJ que `scripts/fiis.py` conciliou. Sem ele, o vínculo usa o ISIN do pregão contra o `Codigo_ISIN` dos informes, com desempate pelo número de cotistas. Códigos trocados por incorporação ou mudança de nome ficam em `CNPJ_POR_CODIGO`.
- **Rendimentos.** Dos avisos estruturados de rendimentos e amortizações do [Fundos.NET](https://fnet.bmfbovespa.com.br/fnet/publico/abrirGerenciadorDocumentosCVM), desde o primeiro de cada fundo, nos formatos antigo e novo do XML, cada documento lido uma vez. Os 12 meses mais recentes vêm também da ficha do fundo na B3. O mesmo pagamento nas duas fontes (mesma data de pagamento, tipo e valor) fica uma vez só, e vale o valor da B3 quando as duas diferem. Amortização fica separada de rendimento.
- **DY de 12 meses** soma os rendimentos com data-com nos 12 meses de calendário mais recentes (contando o mês atual só se já teve data-com) e divide pelo preço da lista. Não inclui amortização. Os valores antes de desdobramento ou grupamento são divididos pelo fator, para ficarem na cota de hoje.
- **Desdobramentos e grupamentos** vêm da ficha da B3. Os que ela não traz são achados no informe mensal: o VP por cota cai (ou sobe) por um fator redondo de um mês para o outro, as cotas mudam na mesma proporção, o patrimônio fica no mesmo nível e os meses de antes e de depois confirmam os dois patamares. Um mês fora da curva não basta. A ficha marca esses eventos como vistos no informe, com data aproximada.
- **Composição e tipo.** Do informe mensal: imóveis, recebíveis (CRI, LCI, LIG e afins), cotas de outros fundos e liquidez, sobre o ativo aplicado. O tipo é o que tem pelo menos 2/3 do aplicado; senão, híbrido.
- **Vacância** vem do informe trimestral (`imovel`), só dos imóveis para renda prontos, ponderada pela área. Só aparece quando os imóveis são pelo menos 10% do ativo. Quando a vacância pela área passa de 50% e os imóveis com esse número respondem pela maior parte da receita, o número parece ser a ocupação: a lista mostra "?" e a ficha explica. A inadimplência é ponderada pela receita, e valores acima de 100% ficam de fora.
- **Resultado por trimestre** é o resultado financeiro do informe trimestral por cota. A fatia distribuída compara os rendimentos com o resultado dos dois últimos trimestres.
- **Inquilinos e crédito.** Setores dos inquilinos com a fatia de cada um na receita e o maior inquilino; carteira de CRI e outros títulos e cotas de outros fundos, do último informe trimestral com menos de um ano.
- **Avisos** são fatos que pedem atenção ao ler os números, sem juízo sobre o fundo: informe antigo, preço abaixo da metade do VP, vacância alta ou que parece ocupação, inadimplência impossível, rendimentos acima do resultado, fundo que parou de pagar, último rendimento acima de 1,5 vez a mediana, menos de 100 cotistas e diferença entre B3 e Fundos.NET.
- **Taxa de administração** é a média dos últimos 12 meses (pelo menos 6) do campo `Percentual_Despesas_Taxa_Administracao` do informe mensal, vezes 12. Desde a Resolução CVM 175, o regulamento pode separar a taxa de administração da de gestão, e o campo passa a trazer só a primeira. Abaixo de 0,1% ao ano, a ficha mostra traço e o valor informado.
- O peso de cada fundo no IFIX vem da carteira teórica do dia na B3.

Se a B3 ou o Fundos.NET não responderem, ficam os rendimentos do arquivo anterior de cada fundo. Sem nenhum informe da CVM, nem o guardado, o script não grava nada e fica a base do dia anterior. Na atualização diária, a etapa roda depois de `scripts/fiis.py` e, se falhar, um issue avisa sem parar a publicação.

### Conferência

Em 14/12/2026, VP por cota, soma dos rendimentos de 12 meses, P/VP e cotistas de KNCR11, HGLG11 e XPML11 coincidiram com os do Investidor10. A ficha mostra, para cada fundo, quantos rendimentos dos últimos 12 meses as duas fontes trazem iguais e quais diferem.

## Atualização

1. Depois da rotina das ações, rode `python3 scripts/fiis.py --atualizar`. Essa opção atualiza os ZIPs de informes mensais do ano do pregão e do anterior em `scripts/sources/fiis/`. Se o download falhar, tenta usar o cache. Para rodar só com os dados locais, omita `--atualizar`. O script usa os ZIPs anuais e diários já baixados em `scripts/sources/cotahist/` e reaproveita o histórico de `data/fiis.js`. Cotações diárias substituem uma observação anual do mesmo dia. A saída é `window.FIIS`, com datas ISO e valores originais em reais.
2. Confira a data do pregão, a quantidade de fundos e eventuais quebras de escala. A geração rejeita recuo de data, cobertura inferior a 80% da cesta ou menos de 80% dos fundos negociados com VP conciliado.
3. Rode `python3 scripts/fiis_detalhes.py`. Ele lê `data/fiis.js` e baixa a carteira do IFIX, os informes da CVM desde 2016, a ficha de cada fundo na B3 e os avisos novos do Fundos.NET (até `FIIS_FNET_SEGUNDOS` segundos por execução, 240 por padrão; o que faltar fica para a próxima).
4. Rode `python3 -m unittest discover -s tests -p 'test_fiis*.py'`, `node tests/fiis_detalhes_contas.js` e `python3 scripts/versionar.py`.

## Ampliação das fontes

Os rendimentos e a vacância já entram pela seção acima. O gráfico da ficha e o comparador ainda usam só a variação do preço: o retorno total com os rendimentos reinvestidos depende de levar o histórico de `data/fiis/<CÓDIGO>.js` para essas contas.

## FIIs na Carteira

A ficha continua mostrando a variação de preço. A Carteira usa os preços
diários desde janeiro de 2026 e exige correspondência de CNPJ e ISIN,
calendário completo da cesta, fechamento atual e nenhuma quebra ou variação
diária superior a 25% em módulo. A janela é preservada no processamento.
Exigimos ao menos 12 rendimentos conciliados na conferência das fontes,
sem divergências, e um por mês completo na janela, com valor confirmado
pela B3 e Fundos.NET, data-com e pagamento válido em até 62 dias.
O código fb comprova concordância de valores. A data de pagamento segue
a consolidação descrita acima. Amortizações e eventos de quantidade na
janela impedem a inclusão. Aceitam-se apenas cotas inteiras em pregões
cobertos. A falta de cobertura retira o fundo das opções e deixa a
posição existente sem série, com alerta de cobertura parcial.
