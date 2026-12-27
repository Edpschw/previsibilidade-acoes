/* Conferência local. O extrato não grava eventos nem alimenta o caixa. */
(function(){
  "use strict";
  const {norm,numero,data}=window.RealTermsExcel;
  const tipos=new Map([
    ["dividendo","dividendo"],["dividendos","dividendo"],
    ["jcp","jcp"],["jscp","jcp"],["juros sobre capital proprio","jcp"],
    ["juros sobre o capital proprio","jcp"],["juros s/ capital proprio","jcp"],
    ["rendimento","rendimento"],["rendimentos","rendimento"]
  ]);
  const cents=v=>Math.round((v+Number.EPSILON)*100);
  function extrair(linhas){
    let mapa,ignoradas=0,inicio="",fim="";
    const itens=[],vistos=new Set();
    for(const [n,cel] of linhas){
      if(!cel.some(v=>norm(v))) continue;
      if(!mapa){
        const campos=cel.map(v=>norm(v).replace(/\s*\/\s*/g,"/"));
        const nomes=["entrada/saida","data","movimentacao","produto","valor da operacao"];
        if(!nomes.every(k=>campos.includes(k))){
          if(n>20) throw Error("layout");
          continue;
        }
        if(nomes.some(k=>campos.indexOf(k)!==campos.lastIndexOf(k))) throw Error("ambiguo");
        mapa=new Map(campos.map((k,i)=>[k,i]));
        continue;
      }
      const get=k=>cel[mapa.get(k)];
      const dia=data(get("data")),tipo=tipos.get(norm(get("movimentacao")));
      if(dia){
        if(!inicio||dia<inicio) inicio=dia;
        if(dia>fim) fim=dia;
      }
      if(!tipo){ignoradas++;continue;}
      if(!dia||dia<"1990-01-01") throw Error("data");
      const lado=norm(get("entrada/saida"));
      const debito=["debito","saida","d"].includes(lado);
      if(!debito&&!["credito","entrada","c"].includes(lado)) throw Error("lado");
      const t=String(get("produto")??"").trim().toUpperCase().match(/^([A-Z0-9]{4}\d{1,2})(?=\s|[-–—]|$)/)?.[1];
      if(!t){ignoradas++;continue;}
      let valor=get("valor da operacao");
      if(debito&&typeof valor==="string") valor=valor.replace(/^\s*-\s*/,"");
      const v=numero(valor),centavos=cents(debito?Math.abs(v):v);
      if(!Number.isSafeInteger(centavos)||centavos<0||centavos>1e13) throw Error("valor");
      const id=JSON.stringify([t,tipo,dia,debito,centavos,norm(get("instituicao")),norm(get("conta")),norm(get("quantidade")),norm(get("preco unitario"))]);
      itens.push({t,tipo,dia,centavos,debito,repetida:vistos.has(id)});
      vistos.add(id);
      if(itens.length>5000) throw Error("limite");
    }
    if(!mapa||!inicio) throw Error("layout");
    return {itens,ignoradas,inicio,fim};
  }

  function comparar(rel,agenda,inicio,fim,corte){
    const valida=window.RealTermsCarteira.dataValida;
    if(!valida(inicio)||!valida(fim)||inicio<"1990-01-01"||inicio>fim||fim>corte) throw Error("data");
    const periodo=d=>d>=inicio&&d<=fim;
    const grupos=new Map();
    function grupo(t,tipo,dia){
      const k=[t,tipo,dia].join(":");
      if(!grupos.has(k)) grupos.set(k,{t,tipo,dia,recebido:null,previsto:null,bruto:0});
      return grupos.get(k);
    }
    const cobertos=new Set(tipos.values());
    const pendentes=agenda.pendentes.filter(x=>cobertos.has(x.tipo)&&x.com<=fim&&
      (!x.pag||x.motivo==="estimada"||x.pag<x.com||periodo(x.pag)));
    const incertos=new Set(pendentes.map(x=>x.t+":"+x.tipo));
    const semFonte=new Set(agenda.semFonte);
    for(const x of agenda.pagos){
      if(!cobertos.has(x.tipo)||!periodo(x.pag)) continue;
      const g=grupo(x.t,x.tipo,x.pag);
      g.previsto=(g.previsto??0)+cents(x.liquido);
      g.bruto+=cents(x.bruto);
    }
    for(const x of rel.itens){
      if(!periodo(x.dia)) continue;
      const g=grupo(x.t,x.tipo,x.dia);
      if(x.debito) g.debito=true;
      else g.recebido=(g.recebido??0)+x.centavos;
      if(x.repetida) g.repetida=true;
    }
    const linhas=[...grupos.values()];
    let recebido=0,previsto=0;
    for(const g of linhas){
      recebido+=g.recebido??0;previsto+=g.previsto??0;
      g.dif=g.recebido===null||g.previsto===null?null:g.recebido-g.previsto;
      g.estado=g.debito?"debito":g.repetida?"repetida":
        semFonte.has(g.t)?"revisar":g.previsto===null?(incertos.has(g.t+":"+g.tipo)?"revisar":"arquivo"):
        g.recebido===null?"carteira":g.dif===0?"igual":
        g.tipo==="jcp"&&g.recebido===g.bruto?"bruto":"diverge";
    }
    if(!Number.isSafeInteger(recebido)||!Number.isSafeInteger(previsto)) throw Error("valor");
    linhas.sort((a,b)=>Math.max(b.recebido,b.previsto)-Math.max(a.recebido,a.previsto)||b.dia.localeCompare(a.dia)||a.t.localeCompare(b.t));
    return {linhas,recebido,previsto,pendentes,semFonte:[...semFonte]};
  }
  function montar(c,{X,lista,series,fim,vigente}){
    const {L,esc}=X;
    const formato=X.nf(2),din=v=>v==null?"–":"R$ "+formato.format(v/100);
    const rot={dividendo:L("Dividendo","Dividend"),jcp:L("JCP","Interest on equity"),rendimento:L("Rendimento","Income")};
    const estados={igual:L("Confere","Match"),bruto:L("Coincide com o bruto","Matches gross amount"),
      debito:L("Revisar débito","Review debit"),repetida:L("Possível repetição","Possible duplicate"),
      revisar:L("Revisar histórico ou data","Review history or date"),arquivo:L("Só no extrato","Statement only"),
      carteira:L("Só na carteira","Portfolio only"),diverge:L("Valor diferente","Amount mismatch")};
    const msg={data:L("Confira as datas. O limite é ","Check dates. Latest date is ")+X.data(fim)+".",
      valor:L("Há valor de operação ausente ou inválido.","Missing or invalid transaction amount."),
      lado:L("Não foi possível distinguir crédito e débito.","Could not identify credit or debit."),
      ambiguo:L("Use uma única aba de movimentações, sem colunas repetidas.","Use one activity sheet with no duplicate columns."),
      formula:L("Use a aba original sem fórmulas.","Use the original sheet without formulas."),
      limite:L("Reduza o período. Limite de 8 MB e 5.000 movimentos.","Shorten the period. Limit of 8 MB and 5,000 entries.")};
    c.hidden=false;
    c.innerHTML=`<details><summary>${L("Conferir proventos da B3","Reconcile B3 payouts")}</summary>
      <p class="mudo">${L("Escolha o Excel de Movimentação da B3. A conferência local compara dividendos, JCP e rendimentos em reais com a agenda da carteira. Não altera lançamentos, caixa ou rentabilidade.","Choose the B3 Movimentação workbook. This local check compares dividends, interest on equity and income in BRL with your portfolio calendar. Trades, cash and performance stay unchanged.")}</p>
      <form class="cx-form">
        <label>${L("Movimentação (.xlsx)","Activity (.xlsx)")}<input required type="file" accept=".xlsx"></label>
        <label>${L("De","From")}<input type="date" required min="1990-01-01" max="${fim}"></label>
        <label>${L("Até","Through")}<input type="date" required min="1990-01-01" max="${fim}"></label>
        <button disabled class="botao" type="submit">${L("Comparar proventos","Compare payouts")}</button>
        <button class="link" type="reset">${L("Limpar","Clear")}</button>
      </form>
      <p class="mudo" data-periodo></p><p role="status"></p><div class="b3-resultado"></div></details>`;
    const form=c.querySelector("form"),[arquivo,de,ate,botao]=form.elements;
    const aviso=c.querySelector("[role=status]"),area=c.querySelector(".b3-resultado"),periodo=c.querySelector("[data-periodo]");
    let rel=null,pedido=0,agenda;
    function apagar(){aviso.textContent="";area.replaceChildren();}
    function limpar(){pedido++;rel=null;botao.disabled=true;de.value=ate.value=periodo.textContent="";apagar();}
    form.onreset=limpar;
    de.oninput=ate.oninput=apagar;
    function erro(e){
      apagar();
      aviso.textContent=msg[e.message]||L("Use o Excel de Movimentação com Entrada/Saída, Data, Movimentação, Produto e Valor da Operação.","Use a Movimentação workbook with Entrada/Saída, Data, Movimentação, Produto and Valor da Operação.");
    }
    function mostrar(){
      apagar();
      if(!rel||!vigente()) return;
      try{
        if(!agenda){
          const C=window.RealTermsCarteira;
          const cart=C.calcular(lista.filter(x=>!C.ehTitulo(x.ticker)&&x.data<=fim),series);
          agenda=window.RealTermsAgendaCarteira.apurar(cart,series,Object.values(window.AGENDA?.empresas||{}).flat());
        }
        const r=comparar(rel,agenda,de.value,ate.value,fim);
        const ok=r.linhas.filter(x=>x.estado==="igual").length;
        aviso.textContent=L("Conferem ","Matched ")+ok+L(" · Revisar "," · Review ")+(r.linhas.length-ok)+
          L(" · Linhas de outros movimentos ou sem código ignoradas "," · Other or unrecognized rows skipped ")+rel.ignoradas;
        const kpi=(titulo,v)=>`<div><span class="mudo">${titulo}</span><br><strong>${din(v)}</strong></div>`;
        area.innerHTML=`<div class="cx-acoes">${kpi(L("Créditos no extrato","Statement credits"),r.recebido)}${kpi(L("Líquido da agenda","Net per calendar"),r.previsto)}${kpi(L("Diferença","Difference"),r.recebido-r.previsto)}</div>
        <p class="mudo">${L("Somamos créditos por dia, ativo e tipo. A diferença é extrato menos agenda. Débitos não reduzem os créditos. Possíveis repetições entram na soma e pedem revisão. O traço indica ausência. Ajustes manuais do caixa não entram.","Credits are grouped by day, asset and type. Difference is statement minus calendar. Debits are excluded. Suspected duplicates are included for review. A dash indicates missing data. Manual cash adjustments are excluded.")}</p>
        ${r.semFonte.length?`<p>${L("Sem histórico de proventos","Missing payout history")} · ${esc(r.semFonte.join(", "))}</p>`:""}
        ${r.pendentes.length?`<details><summary>${L("Calendário incerto ou posição a revisar, fora da soma","Uncertain dates or positions excluded")} (${r.pendentes.length})</summary><ul>${r.pendentes.map(x=>`<li>${esc(x.t)} · ${rot[x.tipo]} · ${L("data-com","record date")} ${esc(X.data(x.com))}</li>`).join("")}</ul></details>`:""}
        ${r.linhas.length?`<div class="tabela-wrap" role="region" tabindex="0" aria-label="${L("Proventos","Payouts")}"><table>
        <thead><tr>${[L("Pagamento","Payment"),L("Ativo","Asset"),L("Tipo","Type"),L("Extrato","Statement"),L("Agenda","Calendar"),L("Diferença","Difference"),L("Situação","Status")].map((s,i)=>`<th class="${i>=3&&i<=5?"num":""}">${s}</th>`).join("")}</tr></thead>
        <tbody>${r.linhas.map(x=>`<tr><td>${X.data(x.dia)}</td><td>${esc(x.t)}</td><td>${rot[x.tipo]}</td><td class="num">${din(x.recebido)}</td><td class="num">${din(x.previsto)}</td><td class="num">${din(x.dif)}</td><td>${estados[x.estado]}</td></tr>`).join("")}</tbody></table></div>`:L("Nenhum provento comparável no período.","No comparable payouts in this period.")}`;
      }catch(e){erro(e);}
    }
    form.onsubmit=e=>{e.preventDefault();mostrar();};
    arquivo.onchange=async()=>{
      limpar();
      const f=arquivo.files[0],n=pedido;
      if(!f) return;
      aviso.textContent=L("Lendo extrato…","Reading statement…");
      try{
        const dados=await window.RealTermsExcel.ler(f,false,extrair);
        if(n!==pedido||!vigente()) return;
        if(dados.inicio>fim) throw Error("data");
        rel=dados;
        de.value=rel.inicio;ate.value=rel.fim>fim?fim:rel.fim;
        periodo.textContent=L("Período sugerido pelas datas do arquivo, limitado a ","Suggested period based on file dates, capped at ")+X.data(fim)+L(". Ajuste para o intervalo completo exportado.",". Adjust to the full exported interval.");
        botao.disabled=false;
        mostrar();
      }catch(e){if(n===pedido&&vigente()) erro(e);}
    };
  }
  window.RealTermsProventosB3={extrair,comparar,montar};
})();
