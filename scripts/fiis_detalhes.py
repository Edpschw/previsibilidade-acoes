"""Rendimentos, imóveis e avisos dos FIIs da aba FIIs (#/fiis), para a lista e a página de cada fundo.

    python3 scripts/fiis_detalhes.py      # depois de scripts/fiis.py (lê os fundos e os preços de data/fiis.js)

Completa o que scripts/fiis.py publica (preço, histórico da cota, valor patrimonial e DY mensal do informe):
    data/fiis_detalhes.js     window.FIIS_DET: por fundo, os números da lista (rendimento de 12 meses, vacância,
                              tipo, composição, avisos)
    data/fiis/<TICKER>.js     window.FII[<TICKER>]: séries e detalhes da página do fundo, carregados só quando ela abre

Fontes:
  - os fundos e os preços: data/fiis.js (cesta do IFIX e COTAHIST, de scripts/fiis.py); o peso de cada um no IFIX de
    hoje vem da B3 (GetPortfolioDay), guardado em scripts/sources/fiis/ifix.json para o dia em que ela não responder;
  - informes mensal e trimestral dos FIIs: CVM (dados abertos, um ZIP por ano desde 2016): valor patrimonial da
    cota, patrimônio, cotistas, composição do ativo, taxa de administração, imóveis com vacância e inadimplência,
    setor dos inquilinos, CRIs e cotas de outros fundos, resultado do trimestre e rendimentos declarados;
  - rendimentos e amortizações: ficha do fundo na B3 (últimos 12 meses) e os "Informes de Rendimentos"
    estruturados que o administrador entrega no Fundos.NET (B3), um documento por anúncio. Cada documento é lido
    uma vez: o que já foi lido fica no próprio arquivo do fundo (campo "fnet"), e o histórico de rendimentos sai
    do arquivo anterior mais os documentos novos;
  - desdobramentos e grupamentos: ficha da B3 e, quando ela não traz, o salto do valor patrimonial e das cotas no
    informe mensal.

O código do fundo na bolsa (HGLG11) chega ao CNPJ pelo ISIN da cota: data/fiis.js traz o ISIN de cada código e o
informe mensal da CVM traz o ISIN de cada fundo. Números como o fundo informou; os avisos de cada fundo apontam o
que não fecha (vacância que parece ser a ocupação, rendimento acima do resultado, fundo que parou de pagar), sem
juízo sobre o fundo. Não é recomendação de investimento.
"""

import base64
import csv
import io
import json
import math
import os
import re
import statistics
import sys
import time
import urllib.parse
import urllib.request
import zipfile
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import processar as P  # noqa: E402

RAIZ = P.RAIZ
CACHE = P.FONTES / "fiis"
LISTA_ABA = RAIZ / "data" / "fiis.js"      # de scripts/fiis.py
SAIDA_LISTA = RAIZ / "data" / "fiis_detalhes.js"
SAIDA = RAIZ / "data" / "fiis"
URL_IFIX = "https://sistemaswebb3-listados.b3.com.br/indexProxy/indexCall/GetPortfolioDay/"
URL_FICHA = "https://sistemaswebb3-listados.b3.com.br/fundsProxy/fundsCall/GetListedSupplementFunds/"
URL_CVM = "https://dados.cvm.gov.br/dados/FII/DOC/INF_{tipo}/DADOS/inf_{tipo_min}_fii_{ano}.zip"
URL_FNET_LISTA = "https://fnet.bmfbovespa.com.br/fnet/publico/pesquisarGerenciadorDocumentosDados?"
URL_FNET_DOC = "https://fnet.bmfbovespa.com.br/fnet/publico/downloadDocumento?id={id}"
PAGINA_FNET = "https://fnet.bmfbovespa.com.br/fnet/publico/abrirGerenciadorDocumentosCVM?cnpjFundo={cnpj}"
ANO_CVM = 2016               # primeiro ano dos informes estruturados de FII nos dados abertos da CVM
FNET_SEGUNDOS = float(os.environ.get("FIIS_FNET_SEGUNDOS", "240"))  # teto de tempo por execução para documentos novos
FNET_FIOS = int(os.environ.get("FIIS_FNET_FIOS", "4"))
UA = {"User-Agent": "Mozilla/5.0"}
LEITOR_FNET = 2              # versão da leitura dos documentos do Fundos.NET: mudou, lê tudo de novo uma vez

# Composição do ativo (informe mensal, R$): imóveis inclui terrenos, direitos reais e participação em
# sociedades de propósito específico que só têm imóveis; recebíveis são CRI, LCI, LIG e outros títulos de crédito.
IMOVEIS = ("Direitos_Bens_Imoveis", "Acoes_Sociedades_Atividades_FII", "Cotas_Sociedades_Atividades_FII")
RECEBIVEIS = ("CRI", "CRI_CRA", "LCI", "LCI_LCA", "LIG", "Letras_Hipotecarias", "Debentures", "Cedulas_Debentures",
              "Notas_Promissorias", "Certificados_Deposito_Valores_Mobiliarios", "Outros_Valores_Mobliarios")
FUNDOS = ("FII", "Outras_Cotas_FI", "FDIC", "FIP", "Fundo_Acoes", "Acoes", "Bonus_Subscricao", "CEPAC")
PREDOMINIO = 2 / 3           # tipo do fundo: o que tiver pelo menos 2/3 do ativo; senão, híbrido
IMOVEIS_RELEVANTES = 0.1     # vacância só conta (lista e avisos) com imóveis em pelo menos 10% do ativo aplicado
SEGMENTOS_VAGOS = ("", "Outros", "Multicategoria", "Híbrido")
SETOR_GENERICO = re.compile(r"^setor\s*(\d+|n)?$", re.I)   # "Setor2", "SetorN": modelo do formulário sem preencher
# Fundos que trocaram de código na bolsa e cujo informe à CVM ainda traz o ISIN do código antigo (BBRC11 → TVRI11,
# MALL11 → PMLL11): o ISIN de hoje não casa com nenhum fundo da CVM. Só vale quando o ISIN não casa. CNPJ conferido
# no informe da CVM (nome do fundo) e no Fundos.NET.
CNPJ_POR_CODIGO = {
    "PCIP11": "28729197000113",   # Pátria Crédito Imobiliário Índice de Preços
    "PMLL11": "26499833000132",   # Pátria Malls
    "PSEC11": "35507457000171",   # Pátria Securities
    "TVRI11": "14410722000129",   # Tivio Renda Imobiliária
}
TIPOS_CREDITO = ("CRI", "CRA", "LCI", "LCA", "LIG", "DEBENT", "NOTA PROMISS", "CCI", "CCB")   # começo do "Tipo", em maiúsculas
TIPOS_FUNDO = ("FII", "FIDC", "FIP", "FIA")   # "Outras Cotas de FI" são quase sempre fundos de caixa: ficam de fora


# ---------------------------------------------------------------- utilidades

def num(x):
    """Número dos CSVs da CVM (ponto decimal, às vezes notação científica); None se vazio ou inválido."""
    if x is None:
        return None
    s = str(x).strip()
    if not s:
        return None
    try:
        v = float(s.replace(",", "."))
    except ValueError:
        return None
    return v if v == v and abs(v) != float("inf") else None


def so_digitos(x):
    return re.sub(r"\D", "", str(x or "")).zfill(14)


def ler_csv(zf, nome):
    """Linhas de um CSV do ZIP da CVM (separador ";"; UTF-8 ou Latin-1, conforme o arquivo)."""
    with zf.open(nome) as f:
        bruto = f.read()
    try:
        txt = bruto.decode("utf-8")
    except UnicodeDecodeError:
        txt = bruto.decode("latin-1")
    return csv.DictReader(io.StringIO(txt), delimiter=";")


def cnpj_da_linha(r):
    return so_digitos(r.get("CNPJ_Fundo_Classe") or r.get("CNPJ_Fundo") or "")


def versao(r):
    try:
        return int(r.get("Versao") or 0)
    except ValueError:
        return 0


def mes(ref):
    """'2026-10-01' ou '2026-10-31' → '2026-10'."""
    return str(ref)[:7]


def soma_meses(m, n):
    a, b = int(m[:4]), int(m[5:7]) - 1 + n
    return f"{a + b // 12:04d}-{b % 12 + 1:02d}"


def nome_curto(nome):
    """'PÁTRIA LOG - FUNDO DE INVESTIMENTO IMOBILIÁRIO - RESPONSABILIDADE LIMITADA' → 'Pátria Log'."""
    s = re.sub(r"\s+", " ", str(nome or "")).strip()
    s = re.sub(r"\b(FUNDO DE INVESTIMENTO IMOBILI[AÁ]RIO|FUNDO DE INVESTIMENTOS? IMOBILI[AÁ]RIOS?|FI IMOBILI[AÁ]RIO|"
               r"RESPONSABILIDADE LIMITADA|RESP\.? LIMITADA|FII|RL)\b", " ", s, flags=re.I)
    s = re.sub(r"\s*[-–]\s*(?=[-–]|$)", " ", s)
    s = re.sub(r"^\s*[-–]\s*|\s*[-–]\s*$", "", s)
    s = re.sub(r"\s+", " ", s).strip(" -–,")
    pequenas = {"DE", "DA", "DO", "DAS", "DOS", "E", "EM"}
    palavras = {"LOG", "SUL", "MIX", "SOL", "MAR", "RIO", "LAR", "BOX", "TOP", "ONE", "NET", "PAX", "VIA", "BEM", "OFF"}
    out = []
    for i, p in enumerate(s.split(" ")):
        sem = re.sub(r"[^A-Za-zÀ-ÿ]", "", p)
        if i and p.upper() in pequenas:
            out.append(p.lower())
        elif sem and p.isupper() and p.upper() not in palavras and (len(sem) <= 3 or not re.search(r"[AEIOUÁÉÍÓÚÂÊÔÃÕ]", sem)):
            out.append(p)            # siglas: XP, BTG, RBR, VBI
        else:
            out.append(p[:1].upper() + p[1:].lower())
    return " ".join(out) or str(nome or "")


def baixar_json(url, timeout=60):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)


def b3(base, params):
    return baixar_json(base + base64.b64encode(json.dumps(params).encode()).decode())


def ler_js(caminho, prefixo):
    """Objeto JSON de um arquivo data/*.js gerado por este script; None se não existe ou não lê."""
    try:
        txt = caminho.read_text(encoding="utf-8")
        return json.loads(txt[txt.index(prefixo) + len(prefixo):txt.rindex(";")])
    except (OSError, ValueError):
        return None


# ---------------------------------------------------------------- carteira do IFIX

def data_iso(txt):
    """'14/12/26' ou '14/12/2026' (como a B3 escreve a data da carteira) → '2026-12-14'; ISO fica como está."""
    txt = (txt or "").strip()
    m = re.match(r"^(\d{2})/(\d{2})/(\d{2}|\d{4})$", txt)
    if m:
        ano = m.group(3) if len(m.group(3)) == 4 else "20" + m.group(3)
        return f"{ano}-{m.group(2)}-{m.group(1)}"
    return txt if re.match(r"^\d{4}-\d{2}-\d{2}$", txt) else None


def carteira_ifix():
    """[{t, nome, peso (%), tipo}] da carteira do dia do IFIX; se a B3 não responder, a última guardada."""
    destino = CACHE / "ifix.json"
    try:
        d = b3(URL_IFIX, {"language": "pt-br", "pageNumber": 1, "pageSize": 300, "index": "IFIX", "segment": "1"})
        fundos = [{"t": r["cod"].strip(), "nome": (r.get("asset") or "").strip(), "tipo": re.sub(r"\s+", " ", r.get("type") or "").strip(),
                   "peso": P.num_br(r.get("part"))} for r in d.get("results") or [] if r.get("cod")]
        if len(fundos) >= 50:
            data = (d.get("header") or {}).get("date") or ""
            dados = {"data": data, "fundos": fundos}
            destino.parent.mkdir(parents=True, exist_ok=True)
            destino.write_text(json.dumps(dados, ensure_ascii=False), encoding="utf-8")
            print(f"  carteira do IFIX ({data}): {len(fundos)} fundos")
            return dados
        print(f"  carteira do IFIX veio com {len(fundos)} fundos; usando a guardada")
    except Exception as e:  # noqa: BLE001
        print(f"  carteira do IFIX indisponível ({e}); usando a guardada")
    return json.loads(destino.read_text(encoding="utf-8")) if destino.exists() else {"data": "", "fundos": []}


# ---------------------------------------------------------------- CVM

def zip_cvm(tipo, ano, hoje):
    """ZIP do informe (tipo 'mensal' ou 'trimestral') de um ano. Os dois anos mais recentes são baixados de novo
    a cada dia (os fundos entregam e reapresentam informes); os anteriores, uma vez por mês."""
    nome = f"inf_{tipo}_fii_{ano}.zip"
    destino = CACHE / nome   # a mesma pasta de scripts/fiis.py: o ZIP mensal serve aos dois
    try:
        P.baixar(URL_CVM.format(tipo=tipo.upper(), tipo_min=tipo, ano=ano), destino, max_dias=0.5 if ano >= hoje.year - 1 else 30)
    except Exception as e:  # noqa: BLE001
        print(f"  {nome} indisponível ({e})" + ("; usando o guardado" if destino.exists() else ""))
    if not destino.exists():
        return None
    try:
        return zipfile.ZipFile(destino)
    except zipfile.BadZipFile:
        print(f"  {nome} corrompido; fica de fora")
        return None


def arquivo(zf, parte):
    """Nome do CSV da parte pedida: inf_trimestral_fii_<parte>_<ano>.csv. O nome inteiro da parte, para "imovel"
    não pegar "aquisicao_imovel" nem "alienacao_imovel"."""
    for n in zf.namelist():
        if re.search(rf"(^|/)inf_[a-z]+_fii_{parte}_\d{{4}}\.csv$", n):
            return n
    return None


def ultima_versao(linhas_por_chave):
    """{chave: [linhas]} só com as linhas da maior versão de cada chave (cnpj, data)."""
    out = {}
    for k, ls in linhas_por_chave.items():
        v = max(versao(r) for r in ls)
        out[k] = [r for r in ls if versao(r) == v]
    return out


def ler_geral(zips):
    """Cadastro do informe mensal: {cnpj: {mês: linha}} (a maior versão de cada mês)."""
    out = {}
    for zf in zips:
        nome = arquivo(zf, "geral")
        if not nome:
            continue
        for r in ler_csv(zf, nome):
            c, m = cnpj_da_linha(r), mes(r.get("Data_Referencia"))
            atual = out.setdefault(c, {}).get(m)
            if atual is None or versao(r) >= versao(atual):
                out[c][m] = {k: (r.get(k) or "").strip() for k in (
                    "Versao", "Data_Entrega", "Nome_Fundo_Classe", "Nome_Fundo", "Codigo_ISIN", "Segmento_Atuacao", "Mandato",
                    "Tipo_Gestao", "Publico_Alvo", "Mercado_Negociacao_Bolsa", "Nome_Administrador", "CNPJ_Administrador",
                    "Data_Funcionamento", "Prazo_Duracao", "Encerramento_Exercicio_Social", "Site", "Fundo_Exclusivo")}
    return out


def ler_mensal(zips, cnpjs):
    """Complemento e ativo/passivo do informe mensal, só dos fundos pedidos: {cnpj: {mês: {campo: valor}}}."""
    out = {}
    for parte in ("complemento", "ativo_passivo"):
        for zf in zips:
            nome = arquivo(zf, parte)
            if not nome:
                continue
            for r in ler_csv(zf, nome):
                c = cnpj_da_linha(r)
                if c not in cnpjs:
                    continue
                m = mes(r.get("Data_Referencia"))
                reg = out.setdefault(c, {}).setdefault(m, {})
                if versao(r) < reg.get("_v_" + parte, -1):
                    continue
                reg["_v_" + parte] = versao(r)
                for k, v in r.items():
                    if k not in ("CNPJ_Fundo_Classe", "CNPJ_Fundo", "Data_Referencia", "Versao"):
                        reg[k] = num(v) if parte == "ativo_passivo" or k != "Data_Informacao_Numero_Cotistas" else v
    return out


def ler_trimestral(zips, cnpjs):
    """Informe trimestral dos fundos pedidos: {parte: {(cnpj, data): [linhas da maior versão]}}."""
    partes = ("resultado_contabil_financeiro", "imovel", "imovel_renda_acabado_inquilino", "ativo")
    bruto = {p: {} for p in partes}
    for zf in zips:
        for p in partes:
            nome = arquivo(zf, p)
            if not nome:
                continue
            for r in ler_csv(zf, nome):
                c = cnpj_da_linha(r)
                if c in cnpjs:
                    bruto[p].setdefault((c, r.get("Data_Referencia") or ""), []).append(dict(r))
    return {p: ultima_versao(v) for p, v in bruto.items()}


# ---------------------------------------------------------------- cotações (COTAHIST)

# ---------------------------------------------------------------- código → CNPJ

def casar(cods, cot, geral):
    """{código: cnpj} pelo ISIN da cota. O ISIN igual primeiro; se nenhum fundo da CVM tem o mesmo ISIN, o mesmo
    começo (BR + raiz + CTF: muda só o número da distribuição). Mais de um CNPJ com o ISIN (fundo antigo e classe nova,
    ou outro fundo que repetiu o ISIN no informe): o que tem informe nos últimos 6 meses e mais cotistas."""
    por_isin, por_prefixo, ultimo = {}, {}, {}
    for c, meses in geral.items():
        ultimo[c] = max(meses)
        for m, r in meses.items():
            isin = (r.get("Codigo_ISIN") or "").strip().upper()
            if len(isin) == 12 and isin.startswith("BR"):
                por_isin.setdefault(isin, set()).add(c)
                por_prefixo.setdefault(isin[:9], set()).add(c)
    mais_recente = max(ultimo.values()) if ultimo else ""
    out = {}
    for cod in cods:
        isin = (cot.get(cod) or {}).get("isin", "")
        cands = por_isin.get(isin) or por_prefixo.get(isin[:9]) or set()
        if not cands:
            if CNPJ_POR_CODIGO.get(cod) in geral:
                out[cod] = CNPJ_POR_CODIGO[cod]
            continue
        recentes = [c for c in cands if ultimo[c] >= soma_meses(mais_recente, -6)] or list(cands)
        out[cod] = max(recentes, key=lambda c: (cotistas_no_ultimo(c, geral), ultimo[c]))
    return out


COTISTAS = {}   # {cnpj: cotistas no último informe}, preenchido depois de ler o complemento


def cotistas_no_ultimo(c, geral):
    return COTISTAS.get(c, 0)


# ---------------------------------------------------------------- rendimentos (B3 e Fundos.NET)

def ficha_b3(cnpj, raiz):
    """Ficha do fundo na B3 (rendimentos dos últimos 12 meses, desdobramentos, quantidade de cotas). Cache de 1 dia."""
    destino = CACHE / "b3" / f"{raiz}.json"
    idade = (time.time() - destino.stat().st_mtime) / 86400 if destino.exists() else 999
    if idade > 0.5:
        try:
            d = b3(URL_FICHA, {"cnpj": cnpj, "identifierFund": raiz, "typeFund": 7})
            if isinstance(d, dict) and d:
                destino.parent.mkdir(parents=True, exist_ok=True)
                destino.write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")
        except Exception as e:  # noqa: BLE001
            print(f"  ficha da B3 de {raiz} indisponível ({e})" + ("; usando a guardada" if destino.exists() else ""))
    try:
        return json.loads(destino.read_text(encoding="utf-8")) if destino.exists() else {}
    except ValueError:
        return {}


def da_cota(isin_item, isins, cod_item=None, codigo=None):
    """O item é da cota negociada (não de recibo de subscrição nem de outra classe)? Mesmo começo de ISIN
    (BR + raiz + CTF) que a cota de hoje ou que um ISIN que o fundo já informou à CVM (o código muda quando o fundo
    troca de nome: MALL11 → PMLL11), e, quando o item traz o código de negociação, o código de hoje, só a raiz ou o
    código principal (raiz + 11) do próprio ISIN do item."""
    prefixos = {isins[:9]} if isinstance(isins, str) else set(isins or ())
    isin_item = (isin_item or "").strip().upper()
    if len(isin_item) != 12 or isin_item[:9] not in prefixos or isin_item[6:9] != "CTF":
        return False
    cod_item = (cod_item or "").strip().upper()
    return (not cod_item or not codigo or cod_item == codigo or (len(cod_item) == 4 and codigo.startswith(cod_item))
            or cod_item == isin_item[2:6] + "11")


def linhas_da_cota(linhas, isins, isin_cota=None):
    """As linhas da ficha da B3 (rendimentos ou desdobramentos) da cota negociada. A ficha também traz as de outra
    classe com o mesmo começo de ISIN (GZIT11 em 2026: BRGZITCTF005 e BRGZITCTF013, que somadas inflavam o
    rendimento): com o ISIN da cota (isin_cota) presente na ficha, só as dele; senão, pelo começo (da_cota)."""
    isin_de = lambda x: (x.get("isinCode") or x.get("assetIssued") or "").strip().upper()  # noqa: E731
    isin_cota = (isin_cota or "").strip().upper()
    if len(isin_cota) == 12 and any(isin_de(x) == isin_cota for x in linhas or ()):
        return [x for x in linhas if isin_de(x) == isin_cota]
    return [x for x in linhas or () if da_cota(isin_de(x), isins)]


def rendimentos_b3(ficha, isins, isin_cota=None):
    """[(data-com, R$ por cota, tipo 'r' ou 'a', pagamento)] da ficha da B3, só da cota negociada."""
    out = []
    for x in linhas_da_cota(ficha.get("cashDividends") or [], isins, isin_cota):
        rot = (x.get("label") or "").strip().upper()
        tipo = "r" if rot.startswith("REND") else "a" if rot.startswith("AMORT") else None
        com, pag = P.data_br(x.get("lastDatePrior")), P.data_br(x.get("paymentDate"))
        try:
            v = P.num_br(x.get("rate"))
        except ValueError:
            continue
        if not tipo or not com or v <= 0:
            continue
        out.append((com.isoformat(), round(v, 8), tipo, pag.isoformat() if pag and pag.year < 9999 else None))
    return sorted(out)


def fnet_lista(cnpj):
    """Documentos "Rendimentos e Amortizações" (Aviso aos Cotistas estruturado) do fundo no Fundos.NET:
    [{id, entrega 'AAAA-MM-DD HH:MM', ativo}], do mais novo para o mais antigo."""
    docs, inicio = [], 0
    while True:
        q = {"d": 1, "s": inicio, "l": 200, "o[0][dataEntrega]": "desc", "cnpjFundo": cnpj,
             "idCategoriaDocumento": 14, "idTipoDocumento": 41, "idEspecieDocumento": 0}
        req = urllib.request.Request(URL_FNET_LISTA + urllib.parse.urlencode(q),
                                     headers={**UA, "Accept": "application/json", "X-Requested-With": "XMLHttpRequest"})
        with urllib.request.urlopen(req, timeout=60) as r:
            d = json.load(r)
        for x in d.get("data") or []:
            try:
                entrega = datetime.strptime(x.get("dataEntrega") or "", "%d/%m/%Y %H:%M").strftime("%Y-%m-%d %H:%M")
            except ValueError:
                entrega = ""
            docs.append({"id": int(x["id"]), "entrega": entrega,
                         "ativo": "ativo" in (x.get("descricaoStatus") or "").lower() or (x.get("status") or "") == "AC"})
        total = int(d.get("recordsFiltered") or 0)
        inicio += 200
        if inicio >= total or not d.get("data") or inicio >= 2000:
            break
    return docs


def ler_informe_rendimentos(xml_bytes):
    """Proventos de um Informe de Rendimentos estruturado (XML do Fundos.NET):
    [{isin, codigo, tipo 'r'/'a', com, valor, pagamento}]. Documento com DOCTYPE/ENTITY é recusado."""
    if b"<!DOCTYPE" in xml_bytes.upper() or b"<!ENTITY" in xml_bytes.upper():
        return []
    try:
        raiz = ET.fromstring(xml_bytes)
    except ET.ParseError:
        try:  # alguns documentos vêm em base64
            raiz = ET.fromstring(base64.b64decode(xml_bytes.strip(b'"')))
        except Exception:  # noqa: BLE001
            return []
    out = []
    blocos = [(p, p.findtext("CodISIN"), p.findtext("CodNegociacao")) for p in raiz.iter("Provento")]
    if not blocos:  # formato até 2022: o ISIN e o código da cota ficam nos dados gerais, um bloco só
        isin, cod = raiz.findtext(".//CodISINCota") or raiz.findtext(".//CodISIN"), raiz.findtext(".//CodNegociacaoCota") or raiz.findtext(".//CodNegociacao")
        blocos = [(b, isin, cod) for b in raiz.iter("InformeRendimentos")]
    for prov, isin, cod in blocos:
        isin, cod = (isin or "").strip().upper(), (cod or "").strip().upper()
        for tag, tipo in (("Rendimento", "r"), ("Amortizacao", "a")):
            for el in prov.findall(tag):
                com, pag = (el.findtext("DataBase") or "").strip()[:10], (el.findtext("DataPagamento") or "").strip()[:10]
                v = num(el.findtext("ValorProvento") or el.findtext("ValorProventoCota"))
                if re.fullmatch(r"\d{4}-\d{2}-\d{2}", com) and v and v > 0:
                    out.append({"isin": isin, "codigo": cod, "tipo": tipo, "com": com, "valor": round(v, 8),
                                "pagamento": pag if re.fullmatch(r"\d{4}-\d{2}-\d{2}", pag) else None})
    return out


def baixar_fnet(pendentes, prazo):
    """{id: [proventos]} dos documentos pedidos, do mais novo ao mais antigo, até o prazo (time.time())."""
    out = {}

    def um(doc_id):
        req = urllib.request.Request(URL_FNET_DOC.format(id=doc_id), headers=UA)
        with urllib.request.urlopen(req, timeout=30) as r:
            return doc_id, ler_informe_rendimentos(r.read())

    with ThreadPoolExecutor(max_workers=FNET_FIOS) as ex:
        futuros, fila = set(), list(pendentes)
        while fila or futuros:
            while fila and len(futuros) < FNET_FIOS * 2 and time.time() < prazo:
                futuros.add(ex.submit(um, fila.pop(0)))
            if not futuros:
                break
            pronto = next(as_completed(futuros))
            futuros.discard(pronto)
            try:
                doc_id, provs = pronto.result()
                out[doc_id] = provs
            except Exception:  # noqa: BLE001
                pass  # fica para a próxima execução
    return out


def juntar_rendimentos(anteriores, fnet, b3_12m):
    """Histórico de rendimentos e amortizações: [(data-com, R$ por cota, tipo, pagamento, fonte[, valor no Fundos.NET])].

    - anteriores: o histórico do arquivo do fundo na execução passada (fonte e valor do Fundos.NET preservados);
    - fnet: {(data-com, tipo): (valor, pagamento, entrega)} dos documentos do Fundos.NET lidos agora (o mais novo
      vale quando o fundo reapresenta o informe);
    - b3_12m: os da ficha da B3 (últimos 12 meses), que valem sobre os do Fundos.NET para a mesma data-com e tipo.
    Mais de um item com a mesma data-com e tipo na ficha: somados (rendimento e complementar no mesmo dia).
    fonte: "f" só Fundos.NET, "b" só B3, "fb" as duas com o mesmo valor, "b!" valores diferentes (fica o da B3 e o do
    Fundos.NET vai junto, para a conferência)."""
    por = {}
    for x in anteriores:
        com, v, tipo, pag = x[0], x[1], x[2], x[3]
        fonte = x[4] if len(x) > 4 else "?"
        v_fnet = x[5] if len(x) > 5 else (v if "f" in fonte else None)
        por[(com, tipo)] = [v, pag, fonte, v_fnet]
    for (com, tipo), (v, pag, _) in fnet.items():
        atual = por.get((com, tipo))
        if atual and "b" in atual[2]:
            atual[2] = "fb" if abs(atual[0] - v) < 1e-6 else "b!"
            atual[3] = v
            atual[1] = atual[1] or pag
        else:
            por[(com, tipo)] = [v, pag, "f", v]
    somados = {}
    for com, v, tipo, pag in b3_12m:
        s0 = somados.get((com, tipo))
        somados[(com, tipo)] = (round((s0[0] if s0 else 0) + v, 8), pag or (s0[1] if s0 else None))
    for k, (v, pag) in somados.items():
        atual = por.get(k)
        v_fnet = atual[3] if atual else None
        fonte = "b" if v_fnet is None else ("fb" if abs(v_fnet - v) < 1e-6 else "b!")
        por[k] = [v, pag or (atual[1] if atual else None), fonte, v_fnet]
    out = []
    for (com, tipo), (v, pag, fonte, v_fnet) in sorted(por.items()):
        out.append((com, v, tipo, pag, fonte, v_fnet) if fonte == "b!" else (com, v, tipo, pag, fonte))
    return sem_repeticao(out)


def sem_repeticao(rends):
    """Um aviso reapresentado com a data-com corrigida, ou com a data digitada errado (pagamento antes da data-com,
    ano 2108), vira duas linhas com o mesmo pagamento, tipo e valor. Ficam as que a B3 confirma; sem nenhuma da B3,
    fica uma: a de data-com possível (até o pagamento) mais perto dele. Sem data de pagamento, nada sai."""
    grupos = {}
    for x in rends:
        chave = (x[3], x[2], round(x[1], 6)) if x[3] else (None, x[0], x[2], x[1])
        grupos.setdefault(chave, []).append(x)
    out = []
    for xs in grupos.values():
        da_b3 = [x for x in xs if "b" in x[4]]
        if da_b3 or len(xs) == 1:
            out += da_b3 or xs
        else:
            out.append(max(xs, key=lambda x: (x[0] <= x[3], x[0] if x[0] <= x[3] else "")))
    return sorted(out, key=lambda x: (x[0], x[2]))


def fnet_por_chave(docs_lidos, entregas, isins, codigo):
    """{(data-com, tipo): (valor, pagamento, entrega)} dos documentos do Fundos.NET, só da cota negociada; quando dois
    documentos falam da mesma data-com e tipo, vale o entregue por último (reapresentação)."""
    out = {}
    for doc_id, provs in docs_lidos.items():
        entrega = entregas.get(doc_id, "")
        no_doc = {}
        for p in provs:
            if not da_cota(p["isin"], isins, p["codigo"], codigo):
                continue
            k = (p["com"], p["tipo"])
            v0, pag0 = no_doc.get(k, (0, None))
            no_doc[k] = (round(v0 + p["valor"], 8), pag0 or p["pagamento"])
        for k, (v, pag) in no_doc.items():
            if k not in out or entrega >= out[k][2]:
                out[k] = (v, pag, entrega)
    return out


# ---------------------------------------------------------------- contas

def composicao(reg):
    """(imóveis, recebíveis, fundos, liquidez) como fração do ativo aplicado (investido + liquidez); None sem dados."""
    if not reg:
        return None
    soma = lambda ks: sum(reg.get(k) or 0 for k in ks)  # noqa: E731
    liq, inv = reg.get("Total_Necessidades_Liquidez") or 0, reg.get("Total_Investido") or 0
    total = liq + inv
    if total <= 0:
        return None
    i, r, f = soma(IMOVEIS), soma(RECEBIVEIS), soma(FUNDOS)
    return tuple(round(max(x, 0) / total, 4) for x in (i, r, f, liq))


def tipo_fundo(comp):
    """'imoveis' (tijolo), 'recebiveis' (papel), 'fundos' (fundo de fundos) ou 'hibrido', pelo que tem pelo menos
    2/3 do ativo aplicado."""
    if not comp:
        return None
    i, r, f, liq = comp
    aplicado = i + r + f
    if aplicado <= 0:
        return None
    for nome, v in (("imoveis", i), ("recebiveis", r), ("fundos", f)):
        if v / aplicado >= PREDOMINIO:
            return nome
    return "hibrido"


def segmento(meses_geral):
    """(segmento do último informe, último segmento específico antes, se o atual é vago e havia outro)."""
    ms = sorted(meses_geral)
    atual = (meses_geral[ms[-1]].get("Segmento_Atuacao") or "").strip()
    antes = None
    if atual in SEGMENTOS_VAGOS:
        for m in reversed(ms):
            s = (meses_geral[m].get("Segmento_Atuacao") or "").strip()
            if s not in SEGMENTOS_VAGOS and s != atual:
                antes = s
                break
    return atual, antes


def fator_depois(ev, data):
    """Quantas cotas de hoje vale uma cota da data (aaaa-mm-dd): produto dos desdobramentos e grupamentos cujo último
    dia "com" é a data ou depois (a quantidade muda no dia seguinte ao último dia "com")."""
    f = 1.0
    for e in ev or ():
        if e["data"] >= data:
            f *= e["fator"]
    return f


FATORES = (2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 100)


def desdobramentos_cvm(mensal, rends, ev):
    """Desdobramentos e grupamentos que a ficha da B3 não traz (faltam os de anos atrás em vários fundos), achados no
    informe mensal: de um mês para o seguinte, o valor patrimonial por cota cai N vezes (sobe, no grupamento), as cotas
    sobem pelo menos isso (pode haver emissão junto) e o patrimônio fica no mesmo nível; o mês de antes e o de depois
    confirmam os dois níveis (um mês só fora do lugar é erro de digitação, não evento). N é um fator redondo (2, 5, 10,
    15, 100…) ou, sem emissão junto, a própria razão das cotas. Conta sobre os eventos que já se sabe (ev).
    A data é o último dia "com" na cota antiga: o fim do mês anterior ao salto ou, quando os rendimentos em volta
    mostram a troca de escala em outro dia, a data-com do último rendimento na escala antiga.
    [{data, tipo, fator, fonte: "cvm"}]"""
    meses = sorted(m for m, r in mensal.items() if (r.get("Valor_Patrimonial_Cotas") or 0) > 0 and (r.get("Cotas_Emitidas") or 0) > 0)
    vp, cotas, pl = {}, {}, {}
    for m in meses:
        f = fator_depois(ev, fim_do_mes(m))
        vp[m], cotas[m], pl[m] = mensal[m]["Valor_Patrimonial_Cotas"] / f, mensal[m]["Cotas_Emitidas"] * f, mensal[m].get("Patrimonio_Liquido")
    perto = lambda x, y, tol: x > 0 and y > 0 and abs(x / y - 1) <= tol  # noqa: E731
    out = []
    for k in range(2, len(meses) - 1):
        z, a, b, c = meses[k - 2], meses[k - 1], meses[k], meses[k + 1]
        if soma_meses(z, 3) < a or soma_meses(a, 3) < b or soma_meses(b, 3) < c:
            continue                     # informes faltando em volta: não dá para situar
        rv, rc = vp[a] / vp[b], cotas[b] / cotas[a]
        desd = rv >= 1.8
        if not desd and rv > 1 / 1.8:
            continue
        n, nc = (rv, rc) if desd else (1 / rv, 1 / rc)
        redondo = min(FATORES, key=lambda x: abs(n / x - 1))
        if perto(n, redondo, 0.06) and nc >= 0.9 * redondo:
            n = redondo
        elif perto(n, nc, 0.03):
            n = round(nc, 4)
        else:
            continue
        if not (perto(vp[a], vp[z], 0.25) and perto(vp[c], vp[b], 0.25)):
            continue
        if pl[a] and pl[b] and not 0.8 <= pl[b] / pl[a] <= 1.5:
            continue
        out.append({"data": data_do_evento(a, b, n, desd, rends), "tipo": "desdobramento" if desd else "grupamento",
                    "fator": float(n) if desd else round(1 / n, 8), "fonte": "cvm"})
    return out


def data_do_evento(a, b, n, desd, rends):
    """Último dia "com" na cota antiga de um evento visto entre os informes dos meses a e b (veja desdobramentos_cvm)."""
    fim_a = fim_do_mes(a)
    rs = sorted(x for x in rends if x[2] == "r" and x[1] > 0)
    antes = [x[1] for x in rs if soma_meses(a, -5) <= x[0][:7] <= soma_meses(a, -2)]
    depois = [x[1] for x in rs if soma_meses(b, 1) <= x[0][:7] <= soma_meses(b, 4)]
    if not antes or not depois:
        return fim_a
    pre, pos = statistics.median(antes), statistics.median(depois)
    if not 0.5 <= (pre / pos if desd else pos / pre) / n <= 1.5:
        return fim_a
    ult_pre = None
    for x in rs:
        if soma_meses(a, -1) <= x[0][:7] <= b and abs(math.log(x[1] / pre)) < abs(math.log(x[1] / pos)):
            ult_pre = x
    if ult_pre is None:
        return fim_a
    seguinte = next((x for x in rs if x[0] > ult_pre[0]), None)
    return max(ult_pre[0], fim_a) if seguinte is None or seguinte[0] > fim_a else ult_pre[0]


def janela_12m(rends, hoje):
    """Os 12 meses do DY: do mês atual, se já teve data-com de rendimento nele, senão do mês passado, para trás.
    Por mês de calendário, para um fundo que paga todo mês somar 12 rendimentos mesmo quando o dia da data-com
    muda de um mês para o outro. ('aaaa-mm' inicial, final)."""
    m = hoje.isoformat()[:7]
    fim = m if any(x[2] == "r" and x[0][:7] == m and x[0] <= hoje.isoformat() for x in rends) else soma_meses(m, -1)
    return soma_meses(fim, -11), fim


def dy_12m(rends, preco, hoje, ev=None):
    """(soma dos rendimentos com data-com nos 12 meses da janela, em R$ por cota de hoje; quantos; DY sobre o preço;
    janela)."""
    ini, fim = janela_12m(rends, hoje)
    vs = [x[1] / fator_depois(ev, x[0]) for x in rends if x[2] == "r" and ini <= x[0][:7] <= fim and x[0] <= hoje.isoformat()]
    soma = round(sum(vs), 8)
    return soma, len(vs), (soma / preco if preco and vs else None), [ini, fim]


def vacancia(imoveis):
    """Do informe trimestral, só imóveis para renda prontos: (vacância pela área, pela receita, inadimplência pela
    receita, nº de imóveis, área total). A receita é a fatia de cada imóvel nas receitas do fundo."""
    rs = [r for r in imoveis if "renda acabado" in (r.get("Classe") or "").lower()]
    if not rs:
        return None
    area = sum(num(r.get("Area")) or 0 for r in rs)
    vac_a = sum((num(r.get("Area")) or 0) * (num(r.get("Percentual_Vacancia")) or 0) for r in rs) / area if area > 0 else None
    rec = sum(num(r.get("Percentual_Receitas_FII")) or 0 for r in rs)
    vac_r = sum((num(r.get("Percentual_Receitas_FII")) or 0) * (num(r.get("Percentual_Vacancia")) or 0) for r in rs) / rec if rec > 0 else None
    inad = sum((num(r.get("Percentual_Receitas_FII")) or 0) * (num(r.get("Percentual_Inadimplencia")) or 0) for r in rs) / rec if rec > 0 else None
    r4 = lambda x: None if x is None else round(x, 4)  # noqa: E731
    return {"vac": r4(vac_a), "vac_rec": r4(vac_r), "inad": r4(inad), "n": len(rs), "area": round(area)}


def setores_inquilinos(inquilinos):
    """[(setor, fatia das receitas do fundo)] somando os inquilinos de cada setor; setores sem nome ("Setor2",
    "SetorN", modelo do formulário) ficam de fora. Também a maior fatia de um inquilino só."""
    por, maior, n = {}, None, 0
    for r in inquilinos:
        s = re.sub(r"\s+", " ", (r.get("Setor_Atuacao") or "").strip())
        v = num(r.get("Percentual_Receitas_FII"))
        if v is None or v <= 0:
            continue
        n += 1
        maior = v if maior is None else max(maior, v)
        if s and not SETOR_GENERICO.match(s):
            chave = s[:1].upper() + s[1:]
            por[chave] = por.get(chave, 0) + v
    return sorted(((s, round(v, 4)) for s, v in por.items()), key=lambda x: -x[1]), (round(maior, 4) if maior else None), n


def carteira_credito(ativos):
    """CRIs, CRAs, LCIs e outros títulos de crédito do informe trimestral: [(tipo, emissor, valor R$, vencimento)] do
    maior para o menor, e cotas de outros fundos imobiliários (e FIDC, FIP, FIA): [(nome, valor)]."""
    credito, fundos = [], []
    for r in ativos:
        tipo = re.sub(r"\s+", " ", (r.get("Tipo") or "").strip())
        v = num(r.get("Valor"))
        if not v or v <= 0:
            continue
        emissor = re.sub(r"\s+", " ", (r.get("Emissor") or r.get("Nome_Ativo") or "").strip())
        if tipo.upper() in TIPOS_FUNDO:
            fundos.append((emissor, round(v)))
        elif tipo.upper().startswith(TIPOS_CREDITO):
            credito.append((tipo, emissor, round(v), (r.get("Data_Vencimento") or "")[:10] or None))
    credito.sort(key=lambda x: -x[2])
    fundos.sort(key=lambda x: -x[1])
    return credito, fundos


def fim_do_mes(m):
    """'2026-09' → '2026-09-30'."""
    return (date(int(soma_meses(m, 1)[:4]), int(soma_meses(m, 1)[5:7]), 1) - timedelta(days=1)).isoformat()


def resultado_trimestres(resultados, cotas_por_mes, rends, ev):
    """Um por trimestre do informe trimestral: [trimestre 'aaaa-mm', resultado financeiro líquido do trimestre (R$),
    cotas no fim do trimestre, fatia do resultado que o fundo diz ter declarado como rendimento (como informou; no
    2º trimestre de cada semestre costuma ser a do semestre), resultado por cota, rendimentos por cota com data-com
    nos três meses]. Os dois por cota na base de cotas de hoje (desdobramentos e grupamentos depois descontados)."""
    por_mes = {}
    for (_, data), ls in sorted(resultados.items(), key=lambda x: x[0][1]):
        por_mes[mes(data)] = (data, ls[-1])   # duas datas no mesmo mês (30 e 31/03): vale a mais nova
    out = []
    for m, (data, r) in sorted(por_mes.items()):
        res = num(r.get("Resultado_Trimestral_Liquido_Financeiro"))
        cotas = cotas_por_mes.get(m) or cotas_por_mes.get(soma_meses(m, -1))
        f = fator_depois(ev, fim_do_mes(m))
        res_cota = res / cotas / f if res is not None and cotas else None
        meses = (soma_meses(m, -2), soma_meses(m, -1), m)
        rend = sum(x[1] / fator_depois(ev, x[0]) for x in rends if x[2] == "r" and x[0][:7] in meses)
        pct = num(r.get("Percentual_Resultado_Financeiro_Liquido_Declarado"))
        r6 = lambda v: None if v is None else round(v, 6)  # noqa: E731
        out.append([m, None if res is None else round(res), None if cotas is None else round(cotas), r6(pct), r6(res_cota), r6(rend)])
    return out


def payout_semestre(trimestres, hoje):
    """Rendimentos ÷ resultado, por cota, nos dois últimos trimestres do informe (os rendimentos de um mês às vezes
    saem com data-com no mês seguinte; seis meses diluem a diferença). None sem os dois trimestres, com resultado
    zero ou negativo, ou com o informe mais novo de mais de 9 meses atrás. (fração, trimestre mais novo)."""
    qs = [q for q in trimestres if q[4] is not None]
    if len(qs) < 2 or qs[-1][0] < soma_meses(hoje.isoformat()[:7], -9) or soma_meses(qs[-2][0], 3) != qs[-1][0]:
        return None, None
    res = qs[-1][4] + qs[-2][4]
    return (round((qs[-1][5] + qs[-2][5]) / res, 4) if res > 0 else None), qs[-1][0]


def taxa_adm_12m(mensal, m_ult):
    """Taxa de administração ao ano: a média dos meses informados nos 12 até m_ult (pelo menos 6) × 12; com menos, o
    último × 12. O campo do informe mensal é a despesa do mês com a taxa ÷ o patrimônio, e um mês com cobrança
    atrasada ou em dobro pesa pouco na média."""
    if not m_ult:
        return None
    vs = [mensal[m]["Percentual_Despesas_Taxa_Administracao"] for m in (soma_meses(m_ult, -k) for k in range(12))
          if mensal.get(m, {}).get("Percentual_Despesas_Taxa_Administracao") is not None]
    if len(vs) >= 6:
        return round(sum(vs) / len(vs) * 12, 6)
    ult = (mensal.get(m_ult) or {}).get("Percentual_Despesas_Taxa_Administracao")
    return round(ult * 12, 6) if ult is not None else None


def pausa_rendimentos(rends, hoje):
    """Mês do último rendimento de um fundo que pagava todo mês (8 meses ou mais com rendimento nos 12 até o último) e
    ficou pelo menos os dois últimos meses da janela sem pagar; None se não parou."""
    ms = sorted({x[0][:7] for x in rends if x[2] == "r" and x[0] <= hoje.isoformat()})
    if not ms:
        return None
    ult, fim = ms[-1], janela_12m(rends, hoje)[1]
    if soma_meses(ult, 2) > fim:
        return None
    return ult if sum(1 for m in ms if soma_meses(ult, -11) <= m <= ult) >= 8 else None


def conferencia_fontes(rends, hoje):
    """Rendimentos da janela de 12 meses conferidos entre a B3 e o Fundos.NET: {n, iguais, so_b3, so_fnet,
    diferentes: [[data-com, B3, Fundos.NET]]}."""
    ini, fim = janela_12m(rends, hoje)
    xs = [x for x in rends if ini <= x[0][:7] <= fim and x[0] <= hoje.isoformat()]
    return {"n": len(xs), "iguais": sum(1 for x in xs if x[4] == "fb"), "so_b3": sum(1 for x in xs if x[4] == "b"),
            "so_fnet": sum(1 for x in xs if x[4] == "f"),
            "diferentes": [[x[0], x[1], x[5]] for x in xs if x[4] == "b!"]}


def avisos(f, hoje):
    """Fatos que pedem atenção ao ler os números, sem juízo sobre o fundo: [{cod, ...}]."""
    out = []
    if f.get("ref") and f["ref"] < soma_meses(hoje.isoformat()[:7], -3):
        out.append({"cod": "vp_antigo", "ref": f["ref"]})
    if f.get("pvp") is not None and f["pvp"] < 0.5:
        out.append({"cod": "preco_metade_vp"})
    if f.get("vac") is not None and f["vac"] > 0.5 and (not f.get("comp") or f["comp"][0] >= IMOVEIS_RELEVANTES):
        if f.get("vac_rec") is not None and f["vac_rec"] > 0.5:
            # imóvel vago não gera receita: se os de vacância alta somam a maior parte da receita, o número é a ocupação
            out.append({"cod": "vacancia_parece_ocupacao", "v": f["vac"], "v_rec": f["vac_rec"]})
        else:
            out.append({"cod": "vacancia_alta", "v": f["vac"]})
    if f.get("inad") is not None and f["inad"] > 1:
        out.append({"cod": "inadimplencia_invalida", "v": f["inad"]})
    if f.get("payout") is not None and f["payout"] > 1.2:
        out.append({"cod": "rendimento_acima_resultado", "v": f["payout"], "ref": f.get("payout_ref")})
    if f.get("pausa"):
        out.append({"cod": "sem_rendimento_recente", "desde": f["pausa"]})
    if f.get("pico") is not None:
        out.append({"cod": "rendimento_fora_padrao", "com": f["pico"][0], "v": f["pico"][1], "mediana": f["pico"][2]})
    if f.get("cotistas") is not None and f["cotistas"] < 100:
        out.append({"cod": "menos_100_cotistas", "v": f["cotistas"]})
    c = f.get("conf") or {}
    if c.get("diferentes"):
        out.append({"cod": "fontes_diferentes", "n": len(c["diferentes"])})
    return out


def pico_rendimento(rends, hoje, ev=None):
    """Último rendimento acima de 1,5× a mediana dos 12 meses (pode ser ganho de venda de imóvel ou outro não
    recorrente): (data-com, valor, mediana), em R$ por cota de hoje, ou None. Só com pelo menos 6 rendimentos."""
    ini, fim = janela_12m(rends, hoje)
    vs = [(x[0], round(x[1] / fator_depois(ev, x[0]), 8)) for x in rends if x[2] == "r" and ini <= x[0][:7] <= fim and x[0] <= hoje.isoformat()]
    if len(vs) < 6:
        return None
    med = statistics.median(v for _, v in vs)
    com, v = vs[-1]
    return (com, v, round(med, 8)) if med > 0 and v > 1.5 * med else None


# ---------------------------------------------------------------- saída

def escrever_fundo(t, corpo):
    SAIDA.mkdir(parents=True, exist_ok=True)
    js = json.dumps(corpo, ensure_ascii=False, separators=(",", ":"))
    (SAIDA / f"{t}.js").write_text(f"// Gerado por scripts/fiis_detalhes.py — não edite à mão.\n"
                                   f"(window.FII=window.FII||{{}})[{json.dumps(t)}]={js};\n", encoding="utf-8")


def para_carteira(corpo):
    """Só a janela com preços diários preservados, sem estimar eventos."""
    return {**{k: corpo[k] for k in ("cnpj", "isin")},
            "rd": [r for r in corpo["rd"] if r[0] >= "2026-01-01"],
            "ev": [e for e in corpo["ev"] if not e.get("data") or e["data"] >= "2026-01-01"]}


def escrever_lista(dados):
    js = json.dumps(dados, ensure_ascii=False, separators=(",", ":"))
    SAIDA_LISTA.write_text("// Gerado por scripts/fiis_detalhes.py — não edite à mão.\nwindow.FIIS_DET=" + js + ";\n", encoding="utf-8")


def fora_da_curva(vs, janela=3, limite=0.5):
    """Índices dos valores que se afastam mais de 50% da mediana dos vizinhos (3 meses para cada lado): erro de
    digitação no informe (valor patrimonial em milhares, cotas trocadas). Precisa de pelo menos 3 vizinhos."""
    out = set()
    for k, v in enumerate(vs):
        viz = [vs[j] for j in range(max(0, k - janela), min(len(vs), k + janela + 1)) if j != k and vs[j]]
        if v and len(viz) >= 3:
            med = statistics.median(viz)
            if med > 0 and abs(v / med - 1) > limite:
                out.add(k)
    return out


def serie_mensal(mensal, m0, m1, ev=None):
    """Séries mensais alinhadas de m0 a m1 (inclusive): {m0, vp, pl, cotas, cotistas, tx, comp, fora}. Valor
    patrimonial e cotas na base de cotas de hoje (desdobramentos e grupamentos descontados); valor patrimonial fora
    da curva vira null e o mês vai para "fora"."""
    meses, m = [], m0
    while m <= m1:
        meses.append(m)
        m = soma_meses(m, 1)
    r = lambda v, n: None if v is None else (round(v) if n == 0 else round(v, n))  # noqa: E731
    pega = lambda m, k: (mensal.get(m) or {}).get(k)  # noqa: E731
    fat = [fator_depois(ev, fim_do_mes(m)) for m in meses]
    vp = [None if pega(m, "Valor_Patrimonial_Cotas") is None else pega(m, "Valor_Patrimonial_Cotas") / f for m, f in zip(meses, fat)]
    fora = fora_da_curva(vp)
    return {
        "m0": m0,
        "vp": [None if k in fora else r(v, 4) for k, v in enumerate(vp)],
        "pl": [r(pega(m, "Patrimonio_Liquido"), 0) for m in meses],
        "cotas": [None if pega(m, "Cotas_Emitidas") is None else round(pega(m, "Cotas_Emitidas") * f) for m, f in zip(meses, fat)],
        "cotistas": [r(pega(m, "Total_Numero_Cotistas"), 0) for m in meses],
        "tx": [r(pega(m, "Percentual_Despesas_Taxa_Administracao"), 6) for m in meses],
        "comp": [list(composicao(mensal.get(m)) or []) or None for m in meses],
        "fora": [meses[k] for k in sorted(fora)],
    }


# ---------------------------------------------------------------- principal

def fundos_da_aba():
    """{código: {isin, preco, data, nome}} dos fundos que a aba mostra, em data/fiis.js (de scripts/fiis.py)."""
    d = ler_js(LISTA_ABA, "window.FIIS=") or {}
    return {f["ticker"]: {"isin": (f.get("isin") or "").strip().upper(), "preco": f.get("preco"), "data": f.get("data"),
                          "nome": f.get("nome"), "cnpj": so_digitos(f["cnpj"]) if f.get("cnpj") else None}
            for f in d.get("fundos") or [] if f.get("ticker")}


def main():
    hoje = date.today()
    inicio_execucao = time.time()
    print("Fundos da aba (data/fiis.js)…")
    cot = fundos_da_aba()
    cods = sorted(cot)
    if not cods:
        print("  data/fiis.js sem fundos: nada a fazer (fica a base anterior)")
        return
    print(f"  {len(cods)} fundos")
    print("Carteira do IFIX (B3), para o peso de cada fundo…")
    ifix = carteira_ifix()
    peso = {f["t"]: f.get("peso") for f in ifix["fundos"]}

    print("Informes da CVM…")
    anos = range(ANO_CVM, hoje.year + 1)
    zm = [z for z in (zip_cvm("mensal", a, hoje) for a in anos) if z]
    zt = [z for z in (zip_cvm("trimestral", a, hoje) for a in anos) if z]
    geral = ler_geral(zm)
    if not geral:   # sem informe nenhum (nem o guardado): melhor a base de ontem do que todos os fundos sem dados
        print("  informes da CVM indisponíveis: fica a base anterior")
        return
    # cotistas do último informe de cada candidato, para desempatar fundos com o mesmo ISIN
    candidatos = set()
    isins = {(cot.get(c) or {}).get("isin", "")[:9] for c in cods}
    for c, meses in geral.items():
        if any((r.get("Codigo_ISIN") or "")[:9] in isins for r in meses.values()):
            candidatos.add(c)
    mensal_cand = ler_mensal(zm[-2:], candidatos)
    for c, ms in mensal_cand.items():
        COTISTAS[c] = (ms[max(ms)].get("Total_Numero_Cotistas") or 0) if ms else 0
    cnpj = casar(cods, cot, geral)
    for cod in cods:   # o CNPJ que scripts/fiis.py conferiu (ISIN declarado por mais de um fundo) vale sobre o daqui
        c_aba = cot[cod].get("cnpj")
        if c_aba and c_aba in geral and cnpj.get(cod) != c_aba:
            print(f"  {cod}: CNPJ {c_aba} de data/fiis.js no lugar de {cnpj.get(cod)}")
            cnpj[cod] = c_aba
    sem = [c for c in cods if c not in cnpj]
    print(f"  {len(cnpj)} de {len(cods)} fundos casados com o informe da CVM" + (f"; sem informe: {', '.join(sem)}" if sem else ""))
    alvo = set(cnpj.values())
    mensal = ler_mensal(zm, alvo)
    tri = ler_trimestral(zt, alvo)

    print("Rendimentos (B3 e Fundos.NET)…")
    fichas = {}
    for cod in cods:
        if cod in cnpj:
            fichas[cod] = ficha_b3(cnpj[cod], cod[:4])
            time.sleep(0.05)
    anteriores = {cod: ler_js(SAIDA / f"{cod}.js", f'["{cod}"]=') or {} for cod in cods}
    listas, pendentes, entregas = {}, [], {}
    for cod in cods:
        if cod not in cnpj:
            continue
        try:
            listas[cod] = fnet_lista(cnpj[cod])
        except Exception as e:  # noqa: BLE001
            print(f"  Fundos.NET de {cod} indisponível ({e})")
            continue
        # leitura nova dos documentos (LEITOR_FNET mudou): lê todos de novo, aos poucos, sem perder o histórico
        lidos = set(anteriores[cod].get("fnet") or []) if anteriores[cod].get("leitor") == LEITOR_FNET else set()
        for d in listas[cod]:
            entregas[d["id"]] = d["entrega"]
            if d["ativo"] and d["id"] not in lidos:
                pendentes.append((d["entrega"], d["id"], cod))
    pendentes.sort(reverse=True)  # os mais novos primeiro, de todos os fundos
    prazo = time.time() + FNET_SEGUNDOS
    docs = baixar_fnet([i for _, i, _ in pendentes], prazo)
    dono = {i: cod for _, i, cod in pendentes}
    faltam = len(pendentes) - len(docs)
    vazios = sum(1 for p in docs.values() if not p)
    print(f"  Fundos.NET: {len(docs)} documentos novos lidos" + (f" ({vazios} sem rendimento ou amortização legível)" if vazios else "") +
          (f"; {faltam} ficam para as próximas execuções" if faltam else ""))

    print("Fundos…")
    lista = {}
    for cod in cods:
        c = cnpj.get(cod)
        q = cot.get(cod) or {}
        isin = q.get("isin", "")
        ant = anteriores.get(cod) or {}
        reg = {"peso": peso.get(cod)}
        if not c:
            reg["sem_cvm"] = True
            reg["avisos"] = [{"cod": "sem_informe"}]
            lista[cod] = reg
            continue
        g = geral[c]
        mg = max(g)
        cad = g[mg]
        ms = mensal.get(c) or {}
        m_ult = max(ms) if ms else None
        ult = ms.get(m_ult) or {}
        seg, seg_ant = segmento(g)
        comp = composicao(ult)
        # rendimentos: arquivo anterior + Fundos.NET (documentos novos) + ficha da B3 (12 meses)
        meus = {i: p for i, p in docs.items() if dono.get(i) == cod}
        prefixos = {isin[:9]} | {r["Codigo_ISIN"].strip().upper()[:9] for r in g.values()
                                 if len((r.get("Codigo_ISIN") or "").strip()) == 12}
        ficha = fichas.get(cod) or {}
        fnet = fnet_por_chave(meus, entregas, prefixos, cod)
        b3_12m = rendimentos_b3(ficha, prefixos, isin)
        rends = juntar_rendimentos([tuple(x) for x in ant.get("rd") or []], fnet, b3_12m)
        # desdobramentos e grupamentos da cota (a ficha da B3 traz todos os anos); sem ficha, os da execução passada
        ev = P.eventos_acoes({"stockDividends": [x for x in ficha.get("stockDividends") or [] if not (x.get("isinCode") or x.get("assetIssued"))] +
                                                linhas_da_cota([x for x in ficha.get("stockDividends") or [] if x.get("isinCode") or x.get("assetIssued")],
                                                               prefixos, isin)})
        ev = ev or [e for e in ant.get("ev") or [] if e.get("fonte") != "cvm"]
        ev = sorted(ev + desdobramentos_cvm(ms, rends, ev), key=lambda e: e["data"])
        soma12, n12, dy12, jan12 = dy_12m(rends, q.get("preco"), hoje, ev)
        vp = ult.get("Valor_Patrimonial_Cotas")
        if vp:   # desdobramento depois do último informe: valor patrimonial na cota de hoje, como o preço
            vp = vp / fator_depois(ev, fim_do_mes(m_ult))
        # informe trimestral: o mais recente de cada parte; imóveis, inquilinos e ativos só se forem do último ano
        res = {k: v for k, v in tri["resultado_contabil_financeiro"].items() if k[0] == c}
        cotas_mes = {m: (ms[m].get("Cotas_Emitidas")) for m in ms}
        trimestres = resultado_trimestres(res, cotas_mes, rends, ev)
        payout, payout_ref = payout_semestre(trimestres, hoje)
        recente = soma_meses(hoje.isoformat()[:7], -12)
        ultimo_de = lambda parte: (lambda d: max(d) if d and mes(max(d)) >= recente else None)(  # noqa: E731
            {k[1]: v for k, v in tri[parte].items() if k[0] == c})
        imov = {k[1]: v for k, v in tri["imovel"].items() if k[0] == c}
        inq = {k[1]: v for k, v in tri["imovel_renda_acabado_inquilino"].items() if k[0] == c}
        atv = {k[1]: v for k, v in tri["ativo"].items() if k[0] == c}
        ref_imov, ref_inq, ref_atv = ultimo_de("imovel"), ultimo_de("imovel_renda_acabado_inquilino"), ultimo_de("ativo")
        vac = vacancia(imov[ref_imov]) if ref_imov else None
        setores, maior, n_inq = setores_inquilinos(inq[ref_inq]) if ref_inq else ([], None, 0)
        credito, outros_fundos = carteira_credito(atv[ref_atv]) if ref_atv else ([], [])
        conf = conferencia_fontes(rends, hoje)
        r_ult = [x for x in rends if x[2] == "r" and x[0] <= hoje.isoformat()]
        listagem = P.data_br((fichas.get(cod) or {}).get("quotedPer"))
        reg.update({
            "nome": nome_curto(cad.get("Nome_Fundo_Classe") or cad.get("Nome_Fundo") or q.get("nome") or cod),
            "cnpj": c, "tipo": tipo_fundo(comp), "seg": seg or None, "seg_ant": seg_ant, "gestao": cad.get("Tipo_Gestao") or None,
            "vp": round(vp, 4) if vp else None, "ref": m_ult, "pvp": round(q["preco"] / vp, 4) if vp and q.get("preco") else None,
            "r12": soma12 if n12 else None, "n12": n12, "dy12": round(dy12, 6) if dy12 is not None else None, "jan12": jan12,
            "ult": [r_ult[-1][0], round(r_ult[-1][1] / fator_depois(ev, r_ult[-1][0]), 8), r_ult[-1][2], r_ult[-1][3]] if r_ult else None,
            "cotistas": int(ult["Total_Numero_Cotistas"]) if ult.get("Total_Numero_Cotistas") else None,
            "pl": round(ult["Patrimonio_Liquido"]) if ult.get("Patrimonio_Liquido") else None,
            "tx_adm": taxa_adm_12m(ms, m_ult),
            "comp": list(comp) if comp else None,
            "vac": vac["vac"] if vac else None, "vac_rec": vac["vac_rec"] if vac else None, "inad": vac["inad"] if vac else None,
            "n_imoveis": vac["n"] if vac else None, "vac_ref": ref_imov[:10] if vac else None,
            "payout": payout, "payout_ref": payout_ref,
            "pico": pico_rendimento(rends, hoje, ev), "pausa": pausa_rendimentos(rends, hoje),
            "conf": {k: (len(v) if k == "diferentes" else v) for k, v in conf.items()},
        })
        reg["avisos"] = avisos(dict(reg, conf=conf), hoje)
        reg.pop("pico", None)
        reg.pop("pausa", None)
        lista[cod] = reg

        lidos = sorted(set(ant.get("fnet") or []) | set(meus))
        m0 = min(ms) if ms else mg
        corpo = {
            "t": cod, "nome": reg["nome"], "nome_cvm": cad.get("Nome_Fundo_Classe") or cad.get("Nome_Fundo"), "cnpj": c, "isin": isin,
            "adm": cad.get("Nome_Administrador") or None, "cnpj_adm": cad.get("CNPJ_Administrador") or None,
            "inicio": cad.get("Data_Funcionamento") or None, "publico": cad.get("Publico_Alvo") or None,
            "prazo": cad.get("Prazo_Duracao") or None, "exercicio": cad.get("Encerramento_Exercicio_Social") or None,
            "site": cad.get("Site") or None, "listagem": listagem.isoformat() if listagem else None,
            "fnet_url": PAGINA_FNET.format(cnpj=c),
            "rd": [list(x) for x in rends], "ev": ev, "fnet": lidos, "leitor": LEITOR_FNET, "conf": conf,
            "m": serie_mensal(ms, m0, m_ult, ev) if ms else None,
            "q": trimestres,
            "imoveis": {"ref": ref_imov[:10], "lista": [[re.sub(r"\s+", " ", (r.get("Nome_Imovel") or "").strip()), (r.get("Classe") or "").strip(),
                                                          num(r.get("Area")), num(r.get("Percentual_Vacancia")), num(r.get("Percentual_Inadimplencia")),
                                                          num(r.get("Percentual_Receitas_FII"))] for r in imov[ref_imov]]} if ref_imov else None,
            "inquilinos": {"ref": ref_inq[:10], "setores": setores, "maior": maior, "n": n_inq} if ref_inq else None,
            "credito": {"ref": ref_atv[:10], "lista": credito[:15], "n": len(credito), "total": sum(x[2] for x in credito)} if ref_atv else None,
            "outros_fundos": {"ref": ref_atv[:10], "lista": outros_fundos[:10], "n": len(outros_fundos), "total": sum(x[1] for x in outros_fundos)} if ref_atv else None,
        }
        reg["carteira"] = para_carteira(corpo)
        escrever_fundo(cod, corpo)

    escrever_lista({
        "gerado_em": hoje.isoformat(), "cotacoes_em": max((q["data"] for q in cot.values() if q.get("data")), default=None),
        "ifix_em": data_iso(ifix.get("data")), "fundos": lista,
    })
    print(f"  {len(lista)} fundos em data/fiis_detalhes.js ({time.time() - inicio_execucao:.0f}s)")


if __name__ == "__main__":
    main()
