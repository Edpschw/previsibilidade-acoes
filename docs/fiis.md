# Fundos imobiliários

A rota `#/fiis` lista as cotas da carteira de referência do IFIX que foram negociadas no pregão indicado. Cada linha dá acesso à ficha do fundo, por exemplo `#/fiis/HGLG11`. A ficha combina o preço e o volume do pregão com os dados do informe mensal da CVM. A lista permite filtrar por segmento e ordenar por P/VP, número de cotistas ou DY mensal. A ficha também traz o gráfico, os fechamentos em tabela e o atalho para comparar com ação e Tesouro. A estrela guarda o ticker em Favoritos no navegador.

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

## Atualização

1. Depois da rotina das ações, rode `python3 scripts/fiis.py --atualizar`. Essa opção atualiza os ZIPs de informes mensais do ano do pregão e do anterior em `scripts/sources/fiis/`. Se o download falhar, tenta usar o cache. Para rodar só com os dados locais, omita `--atualizar`. O script usa os ZIPs anuais e diários já baixados em `scripts/sources/cotahist/` e reaproveita o histórico de `data/fiis.js`. Cotações diárias substituem uma observação anual do mesmo dia. A saída é `window.FIIS`, com datas ISO e valores originais em reais.
2. Confira a data do pregão, a quantidade de fundos e eventuais quebras de escala. A geração rejeita recuo de data, cobertura inferior a 80% da cesta ou menos de 80% dos fundos negociados com VP conciliado.
3. Rode `python3 -m unittest discover -s tests -p 'test_fiis.py'` e `python3 scripts/versionar.py`.

## Ampliação das fontes

O retorno total com rendimentos e a vacância ainda dependem da conciliação de eventos da B3 com avisos do Fundos.NET e [informes trimestrais da CVM](https://dados.cvm.gov.br/dataset/fii-doc-inf_trimestral). Retificações, parcelas legítimas, suspensão de pagamentos e a distinção entre ocupação e vacância exigem conferência antes da publicação.
