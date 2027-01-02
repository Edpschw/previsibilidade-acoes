/* Leitura local do extrato de negociações da B3. Só folhas visíveis, sem
 * executar fórmulas ou resolver referências externas. */
(function(){
  "use strict";
  function exigir(ok,m="formato"){ if(!ok) throw Error(m); }
  const norm=v=>String(v??"").trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/\s+/g," ");
  const aliases={
    data:["data do negocio","data de negociacao","data da negociacao"],
    tipo:["tipo de movimentacao","compra/venda","tipo de operacao"],
    mercado:["mercado","tipo de mercado"], ticker:["codigo de negociacao","codigo do ativo"],
    quantidade:["quantidade"], preco:["preco","preco unitario"], total:["valor","valor da operacao","valor total"],
    custos:["custos","taxas"]
  };
  function numero(v,q=false){
    if(typeof v==="number") return v;
    let s=String(v??"").trim().replace(/^R\$\s*/i,"");
    if((q||s.includes(","))&&/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s=s.replace(/\./g,"");
    return /^\d+([.,]\d+)?$/.test(s)?Number(s.replace(",",".")):NaN;
  }
  function custo(v){
    const n=numero(v);
    return n<=1e7&&Math.round(n*100)/100===n?n:NaN;
  }
  function data(v){
    if(Number.isInteger(v)&&v>60&&v<100000) return new Date((v-25569)*86400000).toISOString().slice(0,10);
    const t=String(v??"").trim().replace(/^(\d\d)\/(\d\d)\/(\d{4})$/,"$3-$2-$1");
    return window.RealTermsCarteira.dataValida(t)?t:"";
  }
  function converter(linhas){
    let mapa;
    const out=[];
    for(const [linha,cel] of linhas){
      if(!cel.some(v=>String(v??"").trim())) continue;
      if(!mapa){
        const m={};
        cel.forEach((v,i)=>{
          const k=Object.keys(aliases).find(k=>aliases[k].includes(norm(v)));
          if(k){exigir(!(k in m));m[k]=i;}
        });
        if(["data","tipo","mercado","ticker","quantidade","preco"].every(k=>k in m)) mapa=m;
        else exigir(linha<=20,"layout");
        continue;
      }
      const get=k=>cel[mapa[k]];
      const mercado=norm(get("mercado")).replace(/^mercado /,"");
      const fracao=["fracionario","fracao","fracionado","a vista fracionario"].includes(mercado);
      const tipo=norm(get("tipo"));
      let ticker=String(get("ticker")??"").trim().toUpperCase();
      if(fracao) ticker=ticker.replace(/(\d)F$/,"$1");
      const original=ticker;
      ticker=window.RealTermsCarteira.codigoAtual(ticker);
      const x={ticker,tipo:["compra","c"].includes(tipo)?"compra":["venda","v"].includes(tipo)?"venda":"",
        data:data(get("data")),quantidade:numero(get("quantidade"),true),preco:numero(get("preco")),
        custos:norm(get("custos"))?custo(get("custos")):null};
      let falha="";
      if(!fracao&&!["a vista","vista"].includes(mercado)) falha="mercado";
      else if(!/^[A-Z0-9]{4}\d{1,2}$/.test(ticker)) falha="ticker";
      else if(!Number.isSafeInteger(x.quantidade)) falha="quantidade";
      else if(norm(get("total"))&&!(Math.abs(numero(get("total"))-x.preco*x.quantidade)<=0.010001)) falha="total";
      else if(x.custos!==null&&!Number.isFinite(x.custos)) falha="custos";
      out.push({linha,x,falha,original:original===ticker?null:original,excel:true,pendente:x.custos===null});
      exigir(out.length<=5000,"limite");
    }
    exigir(out.length,"layout");
    return out;
  }
  const texto=new TextDecoder("utf-8",{fatal:true});
  const tabela=Array.from({length:256},(_,i)=>{
    for(let k=0;k<8;k++) i=(i>>>1)^((i&1)?0xedb88320:0);
    return i;
  });
  function zip(buf){
    const b=new Uint8Array(buf),v=new DataView(buf),u=i=>v.getUint16(i,true),l=i=>v.getUint32(i,true);
    let fim=b.length-22;
    while(fim>=0&&fim>=b.length-65557&&l(fim)!==0x06054b50) fim--;
    exigir(fim>=0&&fim+22+u(fim+20)===b.length&&l(fim)===0x06054b50&&l(fim+4)===0);
    const arqs=new Map(),n=u(fim+10);
    exigir(n<=256,"limite");
    let p=l(fim+16),total=0;
    for(let i=0;i<n;i++){
      exigir(l(p)===0x02014b50&&!(u(p+8)&1));
      const nome=texto.decode(b.subarray(p+46,p+46+u(p+28)));
      exigir(!arqs.has(nome)&&!nome.includes("..")&&!/vbaProject|externalLinks\//i.test(nome));
      arqs.set(nome,p);
      p+=46+u(p+28)+u(p+30)+u(p+32);
    }
    exigir(p===fim);
    return async nome=>{
      const p=arqs.get(nome);
      if(p===undefined) return null;
      const pos=l(p+42),metodo=u(p+10),tam=l(p+24),ini=pos+30+u(pos+26)+u(pos+28);
      exigir(l(pos)===0x04034b50&&[0,8].includes(metodo)&&ini+l(p+20)<=fim);
      exigir(tam<=12e6&&(total+=tam)<=24e6,"limite");
      const dados=b.subarray(ini,ini+l(p+20));
      let bytes=dados;
      if(metodo===8){
        bytes=new Uint8Array(tam);
        let k=0;
        const stream=new Blob([dados]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
        for await(const bloco of stream){
          exigir(k+bloco.length<=tam,"limite");bytes.set(bloco,k);k+=bloco.length;
        }
        exigir(k===tam);
      }
      let crc=-1;
      for(const valor of bytes) crc=(crc>>>8)^tabela[(crc^valor)&255];
      exigir(bytes.length===tam&&((~crc)>>>0)===l(p+16));
      const xml=texto.decode(bytes);
      exigir(!/<!DOCTYPE|<!ENTITY/i.test(xml));
      const doc=new DOMParser().parseFromString(xml,"application/xml");
      exigir(!doc.querySelector("parsererror"));
      return doc;
    };
  }
  const elementos=(e,n)=>Array.from(e.getElementsByTagNameNS("*",n));
  const textoCel=e=>elementos(e,"t").map(t=>t.textContent).join("");
  // Identificar pelo conteúdo, sem depender do nome escolhido ao baixar.
  function identificar(linhas){
    const tipos=new Set();
    for(const [n,cel] of linhas){
      if(n>21) break;
      const c=cel.map(v=>norm(v).replace(/\s*\/\s*/g,"/"));
      const tem=grupo=>grupo.some(k=>c.includes(k));
      if(["data","tipo","mercado","ticker","quantidade","preco"].every(k=>tem(aliases[k]))) tipos.add("negociacao");
      if(tem(aliases.ticker)&&["periodo (inicial)","periodo (final)","quantidade (compra)","quantidade (venda)"].every(k=>c.includes(k))) tipos.add("resumo");
      if(["entrada/saida","data","movimentacao","produto","valor da operacao"].every(k=>c.includes(k))) tipos.add("movimentacao");
      const bolsa=tem(aliases.ticker)&&tem(["instituicao","corretora"]);
      const titulo=tem(["valor atualizado mtm","valor atualizado curva","valor atualizado fechamento"])||
        c.includes("codigo isin")&&c.includes("vencimento")&&c.includes("valor atualizado");
      if(c.includes("produto")&&(bolsa||titulo)&&tem(["quantidade","quantidade total","qtd. total"])) tipos.add("posicao");
    }
    exigir(tipos.size<=1,"ambiguo");
    return [...tipos][0];
  }
  const abaCustodia=nome=>/^(bdrs?|fiagros?|etfs?|acoes|acao|fiis?|fundos?( imobiliarios?| de investimento(s)?( imobiliarios?)?)?)( - .*| \(.*\))?$/.test(norm(nome).replace(/^posicao\s*[-–]\s*/,""));
  const referencias=["data da posicao","data de posicao","data de referencia","data base","data-base"];
  async function ler(arquivo){
    exigir(arquivo.size<=8e6,"limite");
    const abrir=zip(await arquivo.arrayBuffer());
    const livro=await abrir("xl/workbook.xml"),rel=await abrir("xl/_rels/workbook.xml.rels");
    exigir(livro&&rel&&!/^(true|1)$/i.test(elementos(livro,"workbookPr")[0]?.getAttribute("date1904")));
    const folhas=elementos(livro,"sheet").filter(s=>!s.hasAttribute("state")||s.getAttribute("state")==="visible");
    exigir(folhas.length<=12,"limite");
    const ref=await abrir("xl/sharedStrings.xml");
    const textos=ref?elementos(ref,"si").map(textoCel):[];
    let itens,tipo,abaInvalida=false;
    const resumos=[];
    const foto={saldos:new Map(),dia:null,abas:0,ignoradas:0};
    const anual=window.RealTermsConsolidado;
    const nomes=folhas.map(f=>f.getAttribute("name"));
    const consolidado=anual&&anual.reconhecer(nomes,arquivo.name);
    const comTitulos=anual&&nomes.some(n=>["fixa","tesouro"].includes(anual.classe(n)));
    const abas=[];
    for(const folha of folhas){
      const custodia=abaCustodia(folha.getAttribute("name"));
      const id=folha.getAttribute("r:id")||folha.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id");
      const r=elementos(rel,"Relationship").find(r=>r.getAttribute("Id")===id);
      const alvo=r?.getAttribute("Target")||"";
      exigir(!r?.getAttribute("TargetMode")&&/^(\/xl\/)?worksheets\/sheet\d+\.xml$/.test(alvo));
      const doc=await abrir(alvo.startsWith("/")?alvo.slice(1):"xl/"+alvo);
      exigir(doc);
      const linhas=[],rows=elementos(doc,"row");
      exigir(rows.length<=5050,"limite");
      for(const row of rows){
        const n=Number(row.getAttribute("r")),cel=[];
        exigir(Number.isInteger(n)&&n>(linhas.at(-1)?.[0]||0));
        for(const c of elementos(row,"c")){
          const coord=/^([A-Z]{1,2})(\d+)$/.exec(c.getAttribute("r"));
          exigir(coord&&+coord[2]===n);
          const i=[...coord[1]].reduce((a,x)=>a*26+x.charCodeAt(0)-64,0)-1;
          exigir(i<128&&!(i in cel),"limite");
          const t=c.getAttribute("t"),v=elementos(c,"v")[0]?.textContent;
          if(t==="s") exigir(/^\d+$/.test(v)&&+v<textos.length);
          cel[i]=t==="inlineStr"?textoCel(c):t==="s"?textos[+v]:!v?"":!t||t==="n"?Number(v):v;
        }
        linhas.push([n,cel]);
      }
      const detectado=identificar(linhas);
      if(consolidado||comTitulos){
        exigir(!detectado||detectado==="posicao"||detectado==="resumo","ambiguo");
        abas.push({nome:folha.getAttribute("name"),linhas,formula:!!elementos(doc,"f").length});
        continue;
      }
      // Uma aba de totais pode acompanhar os negócios detalhados.
      if(detectado==="resumo"){
        resumos.push({linhas,formula:!!elementos(doc,"f").length});
        foto.ignoradas++;continue;
      }
      if(!detectado&&custodia&&linhas.some(([,cel])=>cel.some(v=>norm(v)))) abaInvalida=true;
      if(!detectado || (detectado==="posicao"&&!custodia)){
        foto.ignoradas++;continue;
      }
      exigir(!tipo||tipo===detectado,"ambiguo");
      tipo=detectado;
      if(tipo==="posicao"){
        exigir(!elementos(doc,"f").length,"formula");
        if(!linhas.some(([,cel])=>cel.some(v=>norm(v)))){foto.ignoradas++;continue;}
        const parte=posicoes(linhas);
        if(!parte.saldos.size){foto.ignoradas++;continue;}
        exigir(!foto.dia||!parte.dia||foto.dia===parte.dia,"data");
        foto.dia=parte.dia||foto.dia;
        foto.abas++;
        for(const [t,q] of parte.saldos){
          exigir(!foto.saldos.has(t),"ambiguo");
          foto.saldos.set(t,q);
        }
        continue;
      }

      exigir(!elementos(doc,"f").length,"formula");
      exigir(!itens,"ambiguo");
      itens=tipo==="negociacao"?converter(linhas):window.RealTermsProventosB3.extrair(linhas);
    }
    if(consolidado)return {tipo:"anual",dados:anual.extrair(abas,arquivo.name)};
    if(comTitulos)return {tipo:"posicao",dados:anual.extrairPosicao(abas)};
    exigir(tipo!=="posicao"||!abaInvalida,"layout");
    if(tipo==="posicao"&&foto.abas) itens=foto;
    // A folha detalhada sempre tem prioridade. Nunca somar um resumo ao lote.
    if(!tipo&&resumos.length){
      exigir(resumos.length===1,"ambiguo");
      exigir(!resumos[0].formula,"formula");
      return {tipo:"resumo",dados:lerResumo(resumos[0].linhas)};
    }
    exigir(itens,"layout");
    return {tipo,dados:itens};
  }
  // Totais por período, sem data de execução de cada negócio nem posição inicial.
  // Preserve o código da planilha e a ordem das linhas, inclusive entre instituições.
  function lerResumo(linhas){
    const colunas={ticker:aliases.ticker,inicio:["periodo (inicial)"],fim:["periodo (final)"],
      compras:["quantidade (compra)"],vendas:["quantidade (venda)"],liquida:["quantidade (liquida)"],
      precoCompra:["preco medio (compra)"],precoVenda:["preco medio (venda)"]};
    const vazio=v=>["","-","–","—"].includes(norm(v));
    const preco=(v,q)=>{
      if(vazio(v)) return null;
      const n=numero(v);
      exigir(Number.isFinite(n)&&(q>0?n>0:n===0),"resumo");
      return q>0?n:null;
    };
    const itens=[];
    let mapa;
    for(const [linha,cel] of linhas){
      if(!cel.some(v=>norm(v))) continue;
      if(!mapa||cel.some(v=>aliases.ticker.includes(norm(v)))){
        const m={};
        cel.forEach((v,i)=>{
          const k=Object.keys(colunas).find(k=>colunas[k].includes(norm(v)));
          if(k){exigir(!(k in m),"ambiguo");m[k]=i;}
        });
        if(["ticker","inicio","fim","compras","vendas"].every(k=>k in m)) mapa=m;
        else exigir(!mapa&&linha<=20,"resumo");
        continue;
      }
      const get=k=>cel[mapa[k]];
      const ticker=String(get("ticker")??"").trim().toUpperCase();
      if(/^(total|total geral):?$/i.test(ticker)) continue;
      exigir(/^[A-Z0-9][A-Z0-9._-]{0,31}$/.test(ticker),"resumo");
      const inicio=data(get("inicio")),fim=vazio(get("fim"))?null:data(get("fim"));
      exigir(inicio&&(fim===null||fim&&fim>=inicio),"data");
      const compras=numero(get("compras"),true),vendas=numero(get("vendas"),true);
      exigir([compras,vendas].every(q=>Number.isSafeInteger(q)&&q>=0),"resumo");
      const liquida=compras-vendas;
      if(!vazio(get("liquida"))){
        const s=String(get("liquida")).trim();
        const n=typeof get("liquida")==="number"?get("liquida"):
          (s.startsWith("-")?-1:1)*numero(s.replace(/^[+-]/,""),true);
        exigir(n===liquida,"liquida");
      }
      itens.push({linha,ticker,inicio,fim,compras,vendas,liquida,
        precoCompra:preco(get("precoCompra"),compras),precoVenda:preco(get("precoVenda"),vendas)});
      exigir(itens.length<=5000,"limite");
    }
    exigir(itens.length,"resumo");
    return itens;
  }
  // A custódia é só uma referência para leitura. Não gerar negócios nem
  // transportar contas ou nomes das instituições para o resultado.
  function posicoes(linhas){
    const saldos=new Map(),vistos=new Set();
    let mapa,dia=null;
    // Algumas exportações da B3 trazem o total financeiro abaixo de
    // “Total”, ambos isolados na coluna Valor Atualizado no fim da aba.
    const registros=linhas.filter(([,cel])=>cel.some(v=>norm(v)));
    const isolado=(cel,i)=>cel.every((v,j)=>j===i||!norm(v));
    for(const [n,cel] of registros){
      if(!mapa){
        const campos=cel.map(norm);
        if(campos.some(c=>aliases.tipo.includes(c)||aliases.data.includes(c)||c==="movimentacao")) throw Error("layout");
        const indice=nomes=>{
          const i=campos.findIndex(c=>nomes.includes(c));
          if(i>=0) exigir(!campos.slice(i+1).some(c=>nomes.includes(c)),"ambiguo");
          return i;
        };
        const t=indice(aliases.ticker),q=indice(["quantidade","quantidade total","qtd. total"]);
        const inst=indice(["instituicao","corretora"]),conta=indice(["conta","conta de investimento"]);
        const ref=indice(referencias);
        if(t>=0&&q>=0&&inst>=0&&campos.includes("produto")){
          mapa={t,q,inst,conta,ref};
          const i=campos.indexOf("valor atualizado");
          if(i>=0&&registros.length>=3){
            const titulo=registros.at(-2)[1],valor=registros.at(-1)[1];
            if(norm(titulo[i])==="total"&&isolado(titulo,i)&&isolado(valor,i)&&Number.isFinite(numero(valor[i]))){
              registros.splice(-2);
            }
          }
        }
        else exigir(n<=20,"layout");
        continue;
      }
      const t=window.RealTermsCarteira.codigoAtual(String(cel[mapa.t]??"").trim().toUpperCase());
      if(!t&&/^total( geral)?$/.test(norm(cel[0]))) continue;
      const q=numero(cel[mapa.q],true);
      exigir(/^[A-Z0-9]{4}\d{1,2}$/.test(t)&&Number.isSafeInteger(q)&&q>=0&&q<=1e10,"saldo");
      const k=JSON.stringify([t,norm(cel[mapa.inst]),norm(cel[mapa.conta])]);
      exigir(!vistos.has(k),"duplicada");
      vistos.add(k);
      if(mapa.ref>=0){
        const d=data(cel[mapa.ref]);
        exigir(d&&(!dia||dia===d),"data");
        dia=d;
      }
      saldos.set(t,(saldos.get(t)||0)+q);
    }
    exigir(mapa,"layout");
    return {saldos,dia};
  }

  function comparar(foto,dia,lista,series,conhecidos,fim){
    const C=window.RealTermsCarteira;
    exigir(C.dataValida(dia)&&dia>="1990-01-01"&&dia<=fim&&(!foto.dia||dia===foto.dia),"data");
    const grupos=new Map(),resultado=[];
    for(const x of lista){
      if(C.ehTitulo(x.ticker)||window.RealTermsMundo?.externo(x.ticker)||x.data>dia) continue;
      if(!grupos.has(x.ticker)) grupos.set(x.ticker,[]);
      grupos.get(x.ticker).push(x);
    }
    for(const t of new Set([...foto.saldos.keys(),...grupos.keys()])){
      const b3=foto.saldos.get(t)??null,ops=grupos.get(t),s=series[t];
      let site=null,estado,dif=null;
      if(!Object.hasOwn(conhecidos,t)) estado="fora";
      else if(!ops) estado="soB3";
      else if(!s||!s.datas.length||ops.some(x=>x.data<s.datas[0])) estado="parcial";
      else{
        const p=C.posicao(s,ops,{ate:dia,recusarExcesso:true});
        if((s.datas.at(-1)<dia&&(!s.encerrado||p.qtd>1e-8))||p.avisos.length||!Number.isFinite(p.qtd)) estado="parcial";
        else{
          site=p.qtd;
          if(b3===null) estado="soSite";
          else{
            dif=+(site-b3).toFixed(6);
            estado=dif===0?"igual":"diverge";
          }
        }
      }
      if(!b3&&!site&&estado!=="parcial") continue;
      resultado.push({t,b3,site,dif,estado});
    }
    return resultado.sort((a,b)=>Math.abs(b.dif||0)-Math.abs(a.dif||0)||
      Math.max(b.b3,b.site)-Math.max(a.b3,a.site)||a.t.localeCompare(b.t));
  }
  function montar(c,op,foto){
    const {X,lista,series,conhecidos,fim,vigente}=op,{L,esc}=X;
    const nomes={igual:L("Confere","Match"),diverge:L("Divergência","Mismatch"),fora:L("Fora da cobertura","Outside coverage"),
      parcial:L("Revisar histórico","Review history"),soB3:L("Só no arquivo","File only"),soSite:L("Só na carteira","Portfolio only")};
    exigir(!foto.dia||foto.dia<=fim&&foto.dia>="1990-01-01","data");
    const inicial=!!op.oferecer;
    const nota=op.fotoSalva?L("Já existe uma posição inicial local. A conferência abaixo considera apenas as negociações registradas. Para trocar a base, remova a posição inicial em Ativos.","A local opening balance already exists. Reconciliation uses recorded trades only. To replace the snapshot, remove it under Holdings."):"";
    c.hidden=false;
    c.innerHTML=`<h3>${inicial?L("Começar pela posição da B3","Start from B3 holdings"):L("Conferir posição da B3","Reconcile B3 holdings")}</h3>
      <p class="mudo">${L("Confira ações, BDRs, ETFs, Fiagros e FIIs de todas as instituições. A leitura é local e não altera seus lançamentos.","Compare stocks, BDRs, ETFs, Fiagros and FIIs across institutions. Files stay on this device and your trades stay unchanged.")}</p>
      ${nota?'<p class="des-cobertura">'+nota+'</p>':""}
      <form class="cx-form">
      <label>${L("Data da posição","Holdings date")}<input required type="date" min="1990-01-01" max="${fim}"></label>
      <button type="submit" class="botao" disabled>${inicial?L("Ver posição","Show holdings"):L("Comparar quantidades","Compare quantities")}</button>
      <button type="reset" class="link">${L("Limpar","Clear")}</button></form>
      <p role="status"></p><div class="b3-resultado"></div>`;
    const form=c.querySelector("form"),[dia,botao]=form.elements;
    const aviso=c.querySelector("[role=status]"),area=c.querySelector(".b3-resultado");
    form.onreset=()=>{op.limparArquivo?.();c.hidden=true;c.replaceChildren();document.getElementById("cart-csv").focus();};
    dia.oninput=()=>{area.replaceChildren();aviso.textContent="";};
    if(foto.dia){dia.value=foto.dia;dia.readOnly=true;}
    botao.disabled=false;
    aviso.textContent=L("Abas lidas","Sheets read")+" "+foto.abas+" · "+L("Ignoradas","Skipped")+" "+foto.ignoradas+
      " · "+L("Informe a data de referência do relatório.","Enter the report date.");
    form.onsubmit=e=>{
      e.preventDefault();
      if(!foto||!vigente()) return;
      const linhas=comparar(foto,dia.value,lista,series,conhecidos,fim);
      const iguais=linhas.filter(l=>l.estado==="igual").length;
      const fmt=new Intl.NumberFormat(X.locale(),{maximumFractionDigits:6});
      const valor=v=>v==null?"–":fmt.format(v);
      aviso.textContent=X.data(dia.value)+" · "+L("Conferem","Matched")+" "+iguais+" · "+L("Revisar","Review")+" "+(linhas.length-iguais)+
        " · "+L("Abas lidas","Sheets read")+" "+foto.abas+" · "+L("Ignoradas","Skipped")+" "+foto.ignoradas;
      area.innerHTML=`<p class="mudo">${L("Diferença = carteira menos B3. Usamos a data do negócio e os eventos até o dia informado. Liquidações em aberto, empréstimos ou filtros do extrato podem explicar divergências. O traço indica dado ausente.","Difference = portfolio minus B3. Trade dates and events through the selected date are used. Pending settlements, lending or report filters can cause discrepancies. A dash means missing data.")}</p>
      <div class="tabela-wrap" tabindex="0"><table><thead><tr><th>${L("Ativo","Asset")}</th><th class="num">B3</th>
      <th class="num">${L("Carteira","Portfolio")}</th><th class="num">${L("Diferença","Difference")}</th><th>${L("Situação","Status")}</th></tr></thead>
      <tbody>${linhas.map(x=>`<tr><td>${esc(x.t)}</td><td class="num">${valor(x.b3)}</td><td class="num">${valor(x.site)}</td>
      <td class="num">${x.dif>0?"+":""}${valor(x.dif)}</td><td>${nomes[x.estado]}</td></tr>`).join("")}</tbody></table></div>`;
      if(inicial){
        aviso.textContent=X.data(dia.value)+" · "+L("Abas lidas","Sheets read")+" "+foto.abas+" · "+L("Ignoradas","Skipped")+" "+foto.ignoradas;
        area.replaceChildren();
        op.oferecer(area,dia.value,linhas);
      }
    };
    if(foto.dia) form.requestSubmit();
  }
  function mostrarResumo(c,X,itens){
    const {L,esc}=X;
    const qtd=X.nf(0),preco=new Intl.NumberFormat(X.locale(),{minimumFractionDigits:2,maximumFractionDigits:8});
    const {agruparMovimentacoes,cabecalhoMovimentos}=window.RealTermsCarteira;
    const grupos=agruparMovimentacoes(itens,true);
    const lado=(n,p)=>qtd.format(n)+(n?"<small>"+(p===null?L("Sem preço","No price"):"R$ "+preco.format(p))+"</small>":"");
    const compras=L("Compras","Buys"),vendas=L("Vendas","Sells"),liquida=L("Qtd. líquida","Net units");
    c.hidden=false;
    c.innerHTML=`<div class="b3-periodos">
      <h3 tabindex="-1">${L("Resumo de negociações","Trading summary")}</h3>
      <p class="b3-contagem">${qtd.format(itens.length)} ${itens.length===1?L("linha","row"):L("linhas","rows")} · ${qtd.format(grupos.length)} ${grupos.length===1?L("ativo","asset"):L("ativos","assets")}</p>
      <p><strong>${L("Este resumo serve só para conferência.","This summary is for review only.")}</strong>
        ${L("Ele agrupa compras e vendas por período. Para calcular o rendimento, a carteira precisa da data de cada operação.",
          "It groups trades by period. Your portfolio needs individual trade dates to calculate returns.")}</p>
      <p>${L("Na B3, abra Extrato → Negociação e baixe o Excel detalhado com a coluna Data do Negócio. Ao escolher esse arquivo, procure Aprovar importação abaixo da tabela. Para carregar a carteira atual, use Posição.",
        "In B3, open Extrato → Negociação and download the detailed Excel file with the Data do Negócio column. After choosing that file, look for Approve import below the table. To load current holdings, use the Posição report.")}</p>
      <div class="cart-acoes"><button type="button" class="botao sec" data-acao="trocar-resumo">${L("Escolher outro arquivo","Choose another file")}</button>
        <button type="button" class="link" data-acao="fechar-importacao">${L("Fechar","Close")}</button></div>
      <p class="mudo">${L("O preço médio aparece abaixo da quantidade. A quantidade líquida desconta as vendas das compras do período e exclui o saldo anterior.",
        "Average prices appear below quantities. Net units are buys minus sells for the period, excluding the opening balance.")}</p>
      <p class="mudo">${L("Abra cada ativo para conferir os períodos e códigos originais, inclusive os do mercado fracionário (F).","Open each asset to check the original periods and symbols, including odd lots (F).")}</p>
      ${grupos.map(g=>`<details class="cart-grupo">
      ${cabecalhoMovimentos(X,g,g.ticker,p=>"R$ "+preco.format(p))}
      <div class="tabela-wrap" tabindex="0" role="region" aria-label="${L("Quantidades e preços médios da B3","B3 quantities and average prices")}">
        <table><thead><tr><th>${L("Código","Symbol")}</th><th class="esq">${L("Período","Period")}</th>
          <th>${compras}</th><th>${vendas}</th><th>${liquida}</th></tr></thead>
        <tbody>${g.itens.map(x=>`<tr>
          <th scope="row">${esc(x.ticker)}</th>
          <td class="esq">${X.data(x.inicio)} – ${x.fim?X.data(x.fim):L("Sem data final","No end date")}</td>
          <td data-campo="${compras}">${lado(x.compras,x.precoCompra)}</td>
          <td data-campo="${vendas}">${lado(x.vendas,x.precoVenda)}</td>
          <td data-campo="${liquida}">${x.liquida>0?"+":""}${qtd.format(x.liquida)}</td>
        </tr>`).join("")}</tbody></table>
      </div></details>`).join("")}</div>`;
    const titulo=c.querySelector("h3");
    titulo.focus({preventScroll:true});
    titulo.scrollIntoView({block:"start"});
  }
  window.RealTermsExcel={ler,lerResumo,mostrarResumo,abaCustodia,identificar,converter,custo,posicoes,comparar,montar,norm,numero,data,referencias};
})();
