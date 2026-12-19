"""Temporário (branch de teste): linhas da ficha da B3 com a mesma data-com e tipo, e os ISINs de cada ficha."""
import collections
import json
import sys
import time

sys.path.insert(0, "scripts")
import fiis_detalhes as F  # noqa: E402

aba = F.fundos_da_aba()
for cod, q in sorted(aba.items()):
    if not q.get("cnpj"):
        continue
    ficha = F.ficha_b3(q["cnpj"], cod[:4])
    time.sleep(0.05)
    rows = ficha.get("cashDividends") or []
    grupos = collections.defaultdict(list)
    for x in rows:
        grupos[(x.get("lastDatePrior"), (x.get("label") or "").strip().upper()[:4])].append(x)
    isins = collections.Counter((x.get("isinCode"), x.get("assetIssued")) for x in rows)
    mult = {k: v for k, v in grupos.items() if len(v) > 1}
    if mult or len(isins) > 1:
        print(cod, q["isin"], "isins:", dict(isins))
        for k, v in mult.items():
            print("   ", k, [(x.get("isinCode"), x.get("assetIssued"), x.get("paymentDate"), x.get("rate"), x.get("label"),
                              x.get("relatedTo"), x.get("remarks")) for x in v])
    if cod in ("GZIT11", "HGLG11"):
        print(cod, "chaves da ficha:", list(ficha.keys()), "linhas:", len(rows))
        print(cod, "primeiras:", json.dumps(rows[:3], ensure_ascii=False))
        print(cod, "stockDividends:", json.dumps((ficha.get("stockDividends") or [])[:3], ensure_ascii=False))
