# Auditoria da base

Gerada em 23/12/2026 sobre `data/empresas.js` de 2026-12-23 03:24 (balanços até 2025, cotações até 2026-12-22). Refaça com `python3 scripts/auditar.py --externo`.

## 1. Cobertura

| Etapa | Quantidade |
|---|---|
| Emissores com ação ON/PN/unit negociada na B3 nos últimos 21 pregões (raiz do ticker) | 299 |
| Tickers de ação negociados nesse período | 384 |
| Emissores de ações na lista oficial da B3 (tipo 1) | 564 |
| Companhias ativas na CVM com ação na B3 (FCA + lista da B3) | 344 |
| Empresas na base | 74 |
| … das quais negociaram no período | 74 |
| Emissores negociados na B3 que estão na base | 74 de 299 (25%) |

Referências externas:

- FGV, jan/2026: empresas listadas na B3: **pouco mais de 370**
- Bpmoney, 2026: companhias listadas na B3: **393**
- CVM, Boletim Econômico 111 (3º tri/2026): companhias abertas, estrangeiras e incentivadas com registro ativo: **684**

Leitura: a B3 conta como "listada" toda empresa com registro, inclusive as que quase não negociam e as de balcão organizado; a CVM soma companhias sem ação em bolsa (só dívida), estrangeiras e incentivadas. O número comparável é o de emissores com ação negociada, acima.

### Negociadas na B3 e ausentes da base

Ordenadas por volume médio diário. Cada linha diz em que etapa a empresa caiu.

| Ticker | Nome na B3 | Volume/dia | Motivo |
|---|---|---|---|

### Na base sem negócio na B3 no período

nenhuma

## 2. Consistência

| Severidade | Regra | Ocorrências |
|---|---|---|
| alta | LPA divergente | 1 |
| média | DY acima de 30% | 2 |
| média | ações B3 × DFP | 2 |
| média | receita não positiva | 1 |
| média | margem líquida extrema | 1 |
| baixa | receita salta | 6 |
| baixa | LPA com sinal trocado na DRE | 2 |
| baixa | controladora × consolidado | 2 |
| baixa | LPA divergente | 1 |
| baixa | unit sem composição | 1 |
| baixa | dividendos > 3× lucro | 1 |
| baixa | preço mudou de escala | 1 |
| baixa | fluxo de caixa não fecha | 1 |
| info | DY 12m × DY do exercício | 25 |
| info | evento pelo LPA reapresentado | 16 |
| info | quebra de base | 14 |
| info | ajuste de base inferido | 7 |
| info | DY consolidado indisponível | 5 |
| info | só demonstração individual | 3 |
| info | caixa operacional > 2× EBITDA | 2 |

### Ocorrências de severidade alta e média

| Ticker | Empresa | Sev. | Regra | Detalhe |
|---|---|---|---|---|
| ENEV3 | ENEVA | alta | LPA divergente | 2025: calculado R$ 0.60 × declarado R$ 1.00 (razão 0.60) |
| DIRR3 | DIRECIONAL ENGENHARIA | média | DY acima de 30% | 30% (dividendo extraordinário ou valor de mercado subestimado) |
| POMO4 | MARCOPOLO | média | DY acima de 30% | 38% (dividendo extraordinário ou valor de mercado subestimado) |
| NATU3 | NATURA COSMÉTICOS | média | ações B3 × DFP | valor de mercado com ações da B3 hoje é 0.78× o calculado com as da DFP de 2025 (emissão, recompra, grupamento depois do balanço, ou DFP errada); prevalece a B3 |
| SBSP3 | CIA SANEAMENTO BASICO EST SAO PAULO | média | ações B3 × DFP | valor de mercado com ações da B3 hoje é 5.04× o calculado com as da DFP de 2025 (emissão, recompra, grupamento depois do balanço, ou DFP errada); prevalece a B3 |
| ITSA4 | ITAÚSA | média | margem líquida extrema | +201% em 2025 (holding, ganho não recorrente ou receita mal identificada) |
| BRAP4 | BRADESPAR | média | receita não positiva | receita 0 em 2025 |

As de severidade baixa e informativas ficam em `auditoria.json`.

## 3. Conferência externa (brapi.dev)

| Ticker | Cotação base | Cotação brapi | Valor de mercado base | brapi | Diferença |
|---|---|---|---|---|---|
| PETR4 | 40.8 | 40.8 | 566.4 bi | 569.1 bi | -0.5% |
| VALE3 | 54.94 | 54.94 | 229.0 bi | 222.2 bi | +3.1% |
| ITUB4 | 38.86 | 38.86 | 455.5 bi | 456.4 bi | -0.2% |
| MGLU3 | 8.68 | 8.68 | 6.7 bi | 6.8 bi | -1.8% |

A base usa a quantidade de ações atual informada pela B3, menos as ações em tesouraria do último balanço (mesmo critério do LPA). Fontes de mercado variam: algumas usam o total emitido, outras uma contagem defasada. A cotação é o teste mais direto, e deve bater exatamente.
