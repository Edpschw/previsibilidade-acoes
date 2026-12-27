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
      const x={ticker,tipo:["compra","c"].includes(tipo)?"compra":["venda","v"].includes(tipo)?"venda":"",
        data:data(get("data")),quantidade:numero(get("quantidade"),true),preco:numero(get("preco")),
        custos:norm(get("custos"))?custo(get("custos")):null};
      let falha="";
      if(!fracao&&!["a vista","vista"].includes(mercado)) falha="mercado";
      else if(!/^[A-Z0-9]{4}\d{1,2}$/.test(ticker)) falha="ticker";
      else if(!Number.isSafeInteger(x.quantidade)) falha="quantidade";
      else if(norm(get("total"))&&!(Math.abs(numero(get("total"))-x.preco*x.quantidade)<=0.010001)) falha="total";
      else if(x.custos!==null&&!Number.isFinite(x.custos)) falha="custos";
      out.push({linha,x,falha,excel:true,pendente:x.custos===null});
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
  async function ler(arquivo){
    exigir(arquivo.size<=8e6,"limite");
    const abrir=zip(await arquivo.arrayBuffer());
    const livro=await abrir("xl/workbook.xml"),rel=await abrir("xl/_rels/workbook.xml.rels");
    exigir(livro&&rel&&!/^(true|1)$/i.test(elementos(livro,"workbookPr")[0]?.getAttribute("date1904")));
    const folhas=elementos(livro,"sheet").filter(s=>!s.hasAttribute("state")||s.getAttribute("state")==="visible");
    exigir(folhas.length<=12,"limite");
    const ref=await abrir("xl/sharedStrings.xml");
    const textos=ref?elementos(ref,"si").map(textoCel):[];
    let itens;
    for(const folha of folhas){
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
      let lote;
      try{lote=converter(linhas);}catch(e){if(e.message==="layout") continue;throw e;}
      exigir(!elementos(doc,"f").length,"formula");
      exigir(!itens,"ambiguo");
      itens=lote;
    }
    exigir(itens,"layout");return itens;
  }
  window.RealTermsExcel={ler,converter,custo};
})();
