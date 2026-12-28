/* Caixa opcional. O extrato é sempre reconstruído das operações em reais.
 * Somente saldo inicial, aportes e retiradas entram na TIR, além do patrimônio final. */
(function () {
  "use strict";
  const externos={saldo:1,aporte:1,saque:-1,entrada:1,saida:-1};
  const centavos=v=>Math.round(v*100);
  const valido=d=>window.RealTermsCarteira.dataValida(d);
  const um=()=>1;
  function tir(mov,fim,patrimonio,fx=um) {
    const porDia=new Map();
    function somar(data,valor) {
      const taxa=fx(data);
      if(!valido(data)||data>fim||!Number.isFinite(valor)||!Number.isFinite(taxa)||taxa<=0) return false;
      porDia.set(data,(porDia.get(data)||0)+valor/taxa);
      return true;
    }
    for(const x of mov) {
      if(x.tipo==="tarifa"||x.valor===0) continue;
      if(!somar(x.data,-externos[x.tipo]*x.valor)) return null;
    }
    if(!somar(fim,patrimonio)) return null;
    const fluxos=[...porDia].filter(([,v])=>Math.abs(v)>1e-9).sort(([a],[b])=>a.localeCompare(b));
    // Uma única troca de sinal garante uma única raiz positiva no fator diário.
    // Para fluxos alternados, não escolher uma raiz arbitrária.
    if(fluxos.length<2||fluxos[0][1]>=0||fluxos.at(-1)[1]<=0) return null;
    const corte=fluxos.findIndex(([,v])=>v>0);
    if(fluxos.slice(corte).some(([,v])=>v<0)) return null;
    const base=Date.parse(fluxos[corte][0]);
    const termos=fluxos.map(([d,v])=>[(Date.parse(d)-base)/31536000000,v]);
    const vpl=x=>termos.reduce((s,[ano,v])=>s+v*Math.exp(-x*ano),0);
    let a=-32,b=32;
    if(!(vpl(a)>0 && vpl(b)<0)) return null;
    for(let i=0;i<100;i++) {
      const x=(a+b)/2;
      if(vpl(x)>0) a=x; else b=x;
    }
    const taxa=Math.expm1((a+b)/2);
    return Math.abs(taxa)<1e-12?0:taxa;
  }

  function validar(doc) {
    if(!Array.isArray(doc?.mov)||!doc.mov.length||doc.mov.length>5000||!doc.ajustes||
       typeof doc.ajustes!=="object"||Array.isArray(doc.ajustes)) return false;
    return doc.mov.every((x,i)=>x && valido(x.data) && x.data>=doc.mov[0].data &&
      (i===0?x.tipo==="saldo":["aporte","saque","entrada","saida","tarifa"].includes(x.tipo)) &&
      Number.isFinite(x.valor) && x.valor>=0 && (i===0||x.valor>0) && x.valor<=1e12 &&
      Math.abs(centavos(x.valor)/100-x.valor)<1e-7);
  }

  function extrato(doc,cart,fim) {
    if(!validar(doc)||!valido(fim)) throw Error("invalido");
    const inicio=doc.mov[0].data;
    const linhas=[];
    let erro=cart.total.parcial?"parcial":null, direitos=0, liquidar=0, liquido=0;
    for(const [i,x] of doc.mov.entries()) {
      const valor=x.valor*(x.tipo==="tarifa"?-1:externos[x.tipo]);
      if(x.data>fim) erro="futuro";
      if(x.tipo!=="tarifa") liquido+=centavos(valor);
      linhas.push({data:x.data,tipo:x.tipo,valor,i});
    }
    function interno(t,tipo,id,origem,padrao,valor,renda,incerto=false) {
      const alterado=Object.hasOwn(doc.ajustes,id);
      const data=alterado?doc.ajustes[id]:padrao;
      if(origem<inicio) erro="inicio";
      if((data!==null && (!valido(data)||data<origem))||!Number.isFinite(valor)) throw Error("invalido");
      if(!data&&!renda) throw Error("invalido");
      const duvida=incerto&&!alterado;
      if(duvida) erro=erro||"pendente";
      const aberto=duvida||!data||data>fim;
      if(aberto) {
        if(renda) direitos+=centavos(valor);
        else liquidar+=centavos(valor);
      }
      linhas.push({t,tipo,id,data,origem,valor,aberto,duvida,renda,alterado});
    }
    for(const p of [...cart.posicoes,...cart.encerradas]) {
      if(p.semHistorico) { erro="parcial"; continue; }
      const t=p.t;
      for(const x of p.lancamentos) if(x.tipo==="compra") {
        interno(t,"compra","compra:"+x.id,x.data,x.data,-(x.quantidade*x.preco+(x.custos||0)),false);
      }
      for(const x of p.vendas) {
        const tipo=x.tipo||"venda";
        interno(t,tipo,tipo+":"+(x.id||t+":"+x.data),x.data,x.data,x.receita,false);
      }
      const repetidos=new Map();
      for(const x of p.proventos) {
        const chave=[t,x.tipo,x.com,x.porAcao].join(":");
        const n=repetidos.get(chave)||0;
        repetidos.set(chave,n+1);
        const incerto=!x.pag || (!p.titulo && Date.parse(x.pag)-Date.parse(x.com)===30*86400000);
        interno(t,x.tipo,chave+":"+n,x.com,x.pag,x.liquido,true,incerto);
      }
    }
    linhas.sort((a,b)=>(a.data||"9999").localeCompare(b.data||"9999"));
    let caixa=0, deficit=null;
    linhas.forEach((x,i)=>{
      if(!x.aberto) caixa+=centavos(x.valor);
      if(caixa<0 && x.data!==linhas[i+1]?.data && !deficit) deficit=x.data;
    });
    if(deficit) erro=erro||"negativo";
    const posicoes=centavos(cart.total.valor), total=posicoes+caixa+direitos+liquidar;
    if(![caixa,total,liquido,direitos,liquidar,posicoes].every(Number.isSafeInteger)) throw Error("invalido");
    return {fim,linhas,erro,deficit,caixa:caixa/100,direitos:direitos/100,liquidar:liquidar/100,
      posicoes:posicoes/100,patrimonio:total/100,liquido:liquido/100,resultado:(total-liquido)/100};
  }
  function conferir(r,doc,saldo,fx=um) {
    if(r.erro) return {erro:r.erro};
    if(!Number.isFinite(saldo)||centavos(saldo)!==centavos(r.caixa)) return {erro:"saldo"};
    if([r.fim,...doc.mov.filter(x=>x.tipo!=="tarifa"&&x.valor).map(x=>x.data)].some(d=>!(fx(d)>0))) return {erro:"taxa"};
    const taxa=tir(doc.mov,r.fim,r.patrimonio,fx);
    return taxa==null?{erro:"tir"}:{taxa};
  }
  function armazenamento(sb,uid,tabela="caixa_carteira",chave="realterms-caixa-v1",checar=validar) {
    let revisao=null;
    async function ler() {
      let linha;
      if(uid) {
        const r=await sb.from(tabela).select("extrato,revisao").eq("user_id",uid).maybeSingle();
        if(r.error) throw r.error;
        linha=r.data;
      } else linha=JSON.parse(window.localStorage.getItem(chave)||"null");
      if(linha && (!linha.revisao||!checar(linha.extrato))) throw Error("invalido");
      revisao=linha?.revisao??null;
      return linha?.extrato??null;
    }
    async function salvar(doc) {
      if(doc && !checar(doc)) throw Error("invalido");
      const nova=doc?window.crypto.randomUUID():null;
      const linha={extrato:doc,revisao:nova};
      if(uid) {
        const t=sb.from(tabela);
        const q=revisao ? (doc?t.update(linha):t.delete()).eq("user_id",uid).eq("revisao",revisao)
          :t.insert({...linha,user_id:uid});
        const r=await q.select("revisao");
        if(r.error||r.data?.length!==1) throw Error("conflito");
      } else {
        const gravar=()=>{
          const atual=JSON.parse(window.localStorage.getItem(chave)||"null");
          if((atual?.revisao??null)!==revisao) throw Error("conflito");
          if(doc) window.localStorage.setItem(chave,JSON.stringify(linha));
          else window.localStorage.removeItem(chave);
        };
        if(window.navigator?.locks) await window.navigator.locks.request(chave,gravar);
        else gravar();
      }
      revisao=nova;
    }
    return {ler,salvar};
  }

  function montar(c,op) {
    const {X,uid,sb,lista,series,indices,fim,usd,vigente,exportar}=op;
    const {L,esc}=X,C=window.RealTermsCarteira;
    const bd=armazenamento(sb,uid);
    const tipos={saldo:L("Saldo inicial","Opening cash"),aporte:L("Aporte","Deposit"),saque:L("Saque","Withdrawal"),
      entrada:L("Transferência recebida","Incoming transfer"),saida:L("Transferência enviada","Outgoing transfer"),
      tarifa:L("Tarifa extra","Extra fee"),compra:L("Compra","Buy"),venda:L("Venda","Sell"),juros:L("Juros","Interest"),
      dividendo:L("Dividendo","Dividend"),jcp:L("JCP","Interest on equity"),rendimento:L("Rendimento","Income"),
      amortizacao:L("Amortização","Amortization"),vencimento:L("Vencimento","Maturity"),restituicao:L("Restituição","Capital return")};
    const msg={
      invalido:L("Confira datas e valores. Use no máximo duas casas decimais.","Check dates and amounts. Use at most two decimal places."),
      negativo:L("Caixa negativo no fechamento. Confira aportes e liquidações em ","Negative closing cash. Check deposits and settlements on "),
      inicio:L("O saldo inicial precisa anteceder a primeira operação ou ser do mesmo dia.","Opening cash must be dated on or before the first trade."),
      saldo:L("O saldo informado diverge do extrato. Confira os movimentos antes de calcular a TIR.","The balance does not match. Review cash movements before calculating IRR."),
      parcial:L("Há operações pendentes ou cobertura parcial. Confira os avisos da carteira.","Pending entries or partial data. Check portfolio warnings."),
      pendente:L("Confirme as datas incertas ou marque os direitos em aberto no extrato.","Confirm uncertain dates or mark payouts as outstanding in the ledger."),
      futuro:L("Há movimentos após a data de referência.","Some entries are after the valuation date."),
      taxa:L("Falta PTAX em uma das datas. Consulte em reais.","Missing PTAX for a cash flow. Switch to BRL."),
      tir:L("Não foi possível demonstrar uma taxa anual única para estes fluxos e datas.","A unique annual rate could not be established for these flows and dates."),
      conflito:L("Gravação não confirmada. Recarregue o extrato para conferir a versão salva.","Save not confirmed. Reload the ledger to check the saved version.")
    };
    const dinheiro=(x,dolar=false)=>Number.isFinite(x)?(dolar?"US$ ":"R$ ")+X.nf(2).format(x):"–";
    const data=(v,min,max)=>`<input type="date" name="dia" required min="${min}" max="${max}" value="${v}">`;
    const campo=(v="")=>`<input required name="valor" inputmode="decimal" placeholder="0,00" value="${v}">`;
    const botao=(id,rot)=>`<button type="button" class="link" data-cx="${id}">${rot}</button>`;
    const primeira=lista.reduce((d,x)=>x.data<d?x.data:d,fim);
    c.innerHTML=`<details><summary>${L("Caixa e rentabilidade pessoal","Cash and personal return")} · ${L("opcional","optional")}</summary>
      <p class="mudo">${L("Extrato em reais até ","BRL ledger through ")}${X.data(fim)} · ${uid?L("na sua conta","in your account"):L("neste navegador","in this browser")}</p>
      <div class="cx-conteudo"></div><p role="status" class="cx-aviso"></p></details>`;
    const detalhes=c.querySelector("details"),area=c.querySelector(".cx-conteudo"),aviso=c.querySelector(".cx-aviso");
    let doc,cart,r,ocupado=false,editar=-1,limite=20,soPendentes=false;
    function avisar(e) {
      aviso.textContent=msg[e]||msg.conflito;
      aviso.scrollIntoView({block:"nearest"});
    }
    async function carregar() {
      if(ocupado || !vigente()) return;
      ocupado=true;
      area.textContent=L("Carregando extrato…","Loading ledger…"); aviso.textContent="";
      try {
        doc=await bd.ler();
        if(!vigente()) return;
        cart=C.consolidar(lista,series,indices,false).carteira;
        if(Object.values(series).some(s=>s?.h?.pv===null)) cart.total.parcial=true;
        editar=-1; mostrar();
      } catch {
        area.innerHTML=botao("reler",L("Tentar novamente","Retry"));
        aviso.textContent=L("Extrato indisponível. Os lançamentos da carteira permanecem separados.","Ledger unavailable. Portfolio entries remain separate.");
      } finally { ocupado=false; }
    }
    detalhes.ontoggle=()=>{ if(detalhes.open) carregar(); };
    function formulario(inicial) {
      const x=inicial?doc?.mov[0]:doc?.mov[editar];
      const opcoes=["aporte","saque","entrada","saida","tarifa"];
      return `<form class="cx-form" data-tipo="${inicial?"saldo":"mov"}">
        ${inicial?"":`<label>${L("Movimento","Movement")}<select name="tipo">${opcoes.map(t=>`<option value="${t}" ${x?.tipo===t?"selected":""}>${tipos[t]}</option>`).join("")}</select></label>`}
        <label>${L("Data","Date")}${data(x?.data||(inicial?primeira:fim),inicial?"1990-01-01":doc.mov[0].data,inicial?primeira:fim)}</label>
        <label>${inicial?tipos.saldo:L("Valor","Amount")} (R$)${campo(x?.valor??"")}</label>
        <button class="botao botao-p">${inicial?L("Confirmar saldo inicial","Confirm opening cash"):L("Salvar movimento","Save movement")}</button>
        ${editar>=0?botao("cancelar",L("Cancelar","Cancel")):""}</form>`;
    }
    function mostrar() {
      aviso.textContent="";
      if(!doc) {
        area.innerHTML=`<p>${L("Informe o dinheiro disponível antes da primeira operação. Nenhuma compra será convertida em aporte. O saldo inicial pode ser zero.","Enter available cash before the first trade. No buy will be converted into a deposit. Opening cash may be zero.")}</p>
          ${lista.length?botao("operacoes",L("Exportar operações antes de começar","Export trades before starting")):""}${formulario(true)}`;
        return;
      }
      r=extrato(doc,cart,fim);
      const fx=usd?d=>window.RealTermsReferencias.ptaxEm(indices,d):um;
      const taxa=fx(fim);
      const card=(nome,v)=>`<div><span>${nome}</span><strong>${dinheiro(taxa?v/taxa:null,usd)}</strong></div>`;
      const itens=r.linhas.map((x,n)=>({...x,n})).reverse().filter(x=>!soPendentes||x.aberto);
      area.innerHTML=`<div class="des-indicadores cx-cards">${op.consolidada?"":card(L("Posições","Holdings"),r.posicoes)}
        ${card(L("Caixa","Cash"),r.caixa)}${card(L("Direitos líquidos","Net receivables"),r.direitos)}
        ${card(L("A liquidar","Unsettled trades"),r.liquidar)}${op.consolidada?"":card(L("Patrimônio","Net value"),r.patrimonio)}</div>
        <p>${L("Capital líquido","Net funding")} · ${dinheiro(r.liquido)}${op.consolidada?"":` &nbsp; ${L("Resultado","Gain")} · ${dinheiro(r.resultado)}`}</p>
        <p class="mudo">${L("Compras e vendas usam a data do negócio até você ajustar a liquidação. Confira os créditos do calendário e os custos com seu extrato. Transferências entram ou saem desta carteira. Tarifas extras não devem repetir custos já lançados.","Trades settle on their trade date unless adjusted. Check scheduled credits and costs against your statement. Transfers cross the portfolio boundary. Do not repeat trading costs as extra fees.")}</p>
        ${op.consolidada?'<p>'+L("Este extrato confere o caixa dos lançamentos. Use os saldos manuais para registrar o caixa disponível da carteira consolidada.","This ledger checks trade cash flows. Record available portfolio cash in manual balances.")+'</p>':r.erro?`<p class="des-cobertura">${msg[r.erro]}${r.erro==="negativo"?X.data(r.deficit):""}</p>`:
          `<form class="cx-form" data-tipo="conferir"><label>${L("Saldo em caixa no extrato em ","Cash per statement on ")}${X.data(fim)} (R$)${campo()}</label>
          <button class="botao botao-p">${L("Conferir e calcular TIR","Match and calculate IRR")}</button></form>
          <p class="cx-tir" role="status"></p>`}
        <p class="cart-nota mudo">${L("A TIR anual considera as datas do seu dinheiro e o patrimônio final, inclusive caixa. O retorno por cotas mede a parcela investida, sem o efeito do tamanho dos aportes. Períodos curtos podem gerar taxas anuais extremas.","Annual IRR uses your dated cash flows and final value including cash. The time-weighted return measures invested assets independently of deposit size. Annualizing short periods can produce extreme rates.")}</p>
        ${formulario(editar===0)}
        <div class="cx-acoes">${botao("filtrar",soPendentes?L("Ver todos","All entries"):L("Em aberto","Outstanding"))}
        ${botao("csv",L("Exportar extrato CSV","Export ledger CSV"))}${botao("reler",L("Recarregar","Reload"))}
        ${botao("fechar",L("Fechar e manter extrato","Close and keep ledger"))}</div>
        <ol class="cx-itens">${itens.slice(0,limite).map(linha).join("")}</ol>
        ${itens.length>limite?botao("mais",L("Ver mais","Show more")):""}
        <details><summary>${L("Apagar apenas este extrato","Delete only this ledger")}</summary>
        <p>${L("As compras e vendas serão preservadas. Exporte o extrato antes de excluir.","Trades will be kept. Export the ledger before deleting.")}</p>
        ${botao("excluir",L("Confirmar exclusão do caixa","Confirm ledger deletion"))}</details>`;
    }
    function linha(x) {
      const ajustar=x.id?`<details><summary>${L("Conferir data","Check date")}</summary>
        <form class="cx-form" data-tipo="data"><label>${L("Liquidação ou crédito","Settlement or payment")}${data(x.data||fim,x.origem,"2100-12-31")}</label>
        <button class="botao botao-p">${L("Confirmar data","Confirm date")}</button>
        ${x.renda?botao("aberto",L("Ainda não recebi","Not received yet")):""}
        ${x.alterado?botao("voltar",L("Restaurar data original","Restore original date")):""}</form></details>`:
        botao("editar",L("Editar","Edit"))+(x.i?botao("apagar",L("Remover","Remove")):"");
      return `<li data-linha="${x.n}"><div><b>${esc(tipos[x.tipo]||x.tipo)} ${esc(x.t||"")}</b> · ${x.data?X.data(x.data):"–"}
        <strong>${dinheiro(x.valor)}</strong></div>
        ${x.duvida?L("Data a confirmar","Unconfirmed date"):x.aberto?L("Em aberto","Outstanding"):""} ${ajustar}</li>`;
    }
    async function salvar(novo) {
      if(ocupado||!vigente()) return;
      if(novo) {
        const proximo=extrato(novo,cart,fim);
        if(proximo.erro==="inicio" && (!doc || novo.mov[0].data!==doc.mov[0].data)) throw Error("invalido");
      }
      ocupado=true;
      area.inert=true;
      try {
        await bd.salvar(novo);
        if(!vigente()) return;
        doc=novo; editar=-1; soPendentes=false; mostrar();
      } catch { avisar("conflito"); }
      finally { ocupado=false; area.inert=false; }
    }
    function pegar(el) {return r?.linhas[Number(el.closest("[data-linha]")?.dataset.linha)];}
    function ajustar(x,data) {
      const ajustes={...doc.ajustes};
      if(data===undefined) delete ajustes[x.id]; else ajustes[x.id]=data;
      return salvar({...doc,ajustes});
    }
    area.onsubmit=async ev=>{
      ev.preventDefault();
      if(ocupado||!vigente()) return;
      const f=ev.target,modo=f.dataset.tipo;
      try {
        if(modo==="data") { await ajustar(pegar(f),f.elements.dia.value); return; }
        const valor=C.lerNumero(f.elements.valor.value);
        if(!Number.isFinite(valor)||valor<0||Math.abs(centavos(valor)/100-valor)>1e-7) throw Error();
        if(modo==="conferir") {
          const resp=conferir(r,doc,valor,usd?d=>window.RealTermsReferencias.ptaxEm(indices,d):um);
          area.querySelector(".cx-tir").textContent=resp.erro?msg[resp.erro]:
            L("TIR pessoal · ","Personal IRR · ")+X.pct(resp.taxa,2)+L(" ao ano"," per year")+" · "+(usd?"US$":"R$");
          return;
        }
        const mov=doc?[...doc.mov]:[];
        mov[editar>=0?editar:mov.length]={data:f.elements.dia.value,valor,tipo:modo==="saldo"?"saldo":f.elements.tipo.value};
        await salvar({mov,ajustes:doc?.ajustes||{}});
      } catch { avisar("invalido"); }
    };
    area.oninput=()=>{ const t=area.querySelector(".cx-tir"); if(t) t.textContent=""; };
    area.onclick=async ev=>{
      const b=ev.target.closest("[data-cx]");
      if(!b||ocupado||!vigente()) return;
      const a=b.dataset.cx,x=pegar(b);
      if(a==="operacoes") return exportar();
      if(a==="reler") return carregar();
      if(a==="fechar") { detalhes.open=false; return; }
      if(a==="csv") {
        const linhas=[["data","tipo","ativo","valor_brl","situacao","origem"],...r.linhas.map(y=>[
          y.data||"",y.tipo,y.t||"",y.valor.toFixed(2).replace(".",","),y.duvida?"conferir":y.aberto?"aberto":"caixa",y.origem||""])];
        const url=URL.createObjectURL(new Blob(["\uFEFF"+linhas.map(l=>l.join(";")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
        const link=document.createElement("a"); link.href=url; link.download="caixa-"+fim+".csv";link.click();
        setTimeout(()=>URL.revokeObjectURL(url),1000); return;
      }
      try {
        if(a==="excluir") return await salvar(null);
        if(a==="aberto") return await ajustar(x,null);
        if(a==="voltar") return await ajustar(x,undefined);
        if(a==="apagar") { b.textContent=L("Confirmar remoção","Confirm removal"); b.dataset.cx="remover";return; }
        if(a==="remover") return await salvar({...doc,mov:doc.mov.filter((_,i)=>i!==x.i)});
        if(a==="mais") limite+=20;
        if(a==="filtrar") { soPendentes=!soPendentes; limite=20; }
        if(a==="editar") editar=x.i;
        if(a==="cancelar") editar=-1;
        mostrar();
        if(a==="editar") area.querySelector("form:not([data-tipo=conferir]) input").focus();
      } catch { avisar("invalido"); }
    };
  }
  window.RealTermsCaixa={tir,extrato,conferir,validar,armazenamento,montar};
})();
