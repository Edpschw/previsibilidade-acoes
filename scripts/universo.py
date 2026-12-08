"""Universo de empresas do site.

Desde 2026-12-08 (pedido do usuário), o site mostra só as companhias da carteira do Ibovespa
(scripts/ibovespa.json). O filtro é aplicado num ponto só, em processar.py, depois do corte de
liquidez: tudo o que lê data/empresas.js (abas, ranking, páginas acao/, sitemap, resumo diário,
auditoria) passa a ver só essas empresas. Os dados brutos continuam em scripts/sources/, e
carregar_base.py não apaga do Postgres quem saiu por causa do filtro.

Para voltar ao universo pelo corte de liquidez, troque SOMENTE_IBOVESPA para False.
"""

import json
from pathlib import Path

SOMENTE_IBOVESPA = True
ARQUIVO = Path(__file__).resolve().parent / "ibovespa.json"


def carteira() -> list[dict]:
    return json.loads(ARQUIVO.read_text(encoding="utf-8"))["empresas"]


def cd_cvms_ibovespa() -> set[str]:
    """cd_cvm sem zeros à esquerda, como em processar.carregar_cadastro."""
    return {e["cd_cvm"].lstrip("0") for e in carteira()}


def raizes_ibovespa() -> set[str]:
    """Os 4 primeiros caracteres dos tickers da carteira (todas as classes)."""
    return {t[:4] for e in carteira() for t in [e["ticker"], *e["outros_tickers"]]}


def escopo() -> str:
    return "ibovespa" if SOMENTE_IBOVESPA else "liquidez"


def no_universo(cd_cvm) -> bool:
    return not SOMENTE_IBOVESPA or str(cd_cvm).lstrip("0") in cd_cvms_ibovespa()
