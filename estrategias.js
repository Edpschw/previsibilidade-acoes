/* Carteiras por estratégia. As divisões não alteram o livro de operações. */
(function(){
  "use strict";
  const inicial=()=>({grupos:[{id:"padrao",nome:"",instituicao:"",meta:null}],partes:[]});
  const chave=t=>typeof t==="string" && /^[A-Z0-9]{4,8}$/.test(t);
  const numero=q=>Number.isFinite(q)&&q>0&&q<=1e12;
  const texto=s=>typeof s==="string"&&s.length<=60;
  function validar(d){
    if(!Array.isArray(d?.grupos)||d.grupos.length>50||d.grupos[0]?.id!=="padrao"||
       !Array.isArray(d.partes)||d.partes.length>5000) return false;
    const ids=new Set(),nomes=new Set(),pares=new Set();
    let soma=0;
    for(const g of d.grupos){
      if(typeof g?.id!=="string"||!/^[-a-z0-9]{1,40}$/.test(g.id)||ids.has(g.id)||
        !texto(g.nome)||(!g.nome.trim()&&g.id!=="padrao")||!texto(g.instituicao)||
        (g.meta!==null&&(!Number.isInteger(g.meta)||g.meta<0||g.meta>10000))) return false;
      const nome=g.nome.trim().toLowerCase()||"padrão";
      if(nomes.has(nome)||g.id!=="padrao"&&["padrão","default"].includes(nome)) return false;
      ids.add(g.id);nomes.add(nome);soma+=g.meta||0;
    }
    return soma<=10000&&d.partes.every(p=>{
      if(!chave(p?.t)||!ids.has(p.id)||p.id==="padrao"||!numero(p.qtd)) return false;
      const k=p.id+":"+p.t;
      if(pares.has(k)) return false;
      pares.add(k);return true;
    });
  }
  function resumo(d,pos){
    if(!validar(d)) throw Error("dados");
    const grupos=new Map(d.grupos.map(g=>[g.id,{...g,itens:[],centavos:0}]));
    const por=new Map(pos.map(p=>[p.t,[]]));
    for(const p of d.partes){
      if(!por.has(p.t)) throw Error(p.t);
      por.get(p.t).push({...p});
    }
    let acumulado=0,contabilizado=0;
    for(const p of pos){
      const lista=por.get(p.t);
      const resto=p.qtd-lista.reduce((s,x)=>s+x.qtd,0);
      if(resto < -1e-8 || !numero(p.qtd)||!Number.isFinite(p.valor)) throw Error(p.t);
      if(resto>1e-8||!lista.length) lista.push({t:p.t,id:"padrao",qtd:resto});
      // Arredondar acumulados evita perder centavos ao repartir uma posição.
      acumulado+=p.valor;
      const valor=Math.round(acumulado*100)-contabilizado;
      contabilizado+=valor;
      let soma=0,anterior=0;
      lista.forEach((x,i)=>{
        soma+=x.qtd;
        const total=Math.round(valor*(i===lista.length-1?1:soma/p.qtd));
        const g=grupos.get(x.id),centavos=total-anterior;
        anterior=total;g.centavos+=centavos;g.itens.push({...x,centavos});
      });
    }
    for(const g of grupos.values()) g.itens.sort((a,b)=>b.centavos-a.centavos);
    return [...grupos.values()].sort((a,b)=>b.centavos-a.centavos);
  }
  function mover(d,pos,t,de,para,qtd){
    const saldo=resumo(d,pos).find(g=>g.id===de)?.itens.find(x=>x.t===t);
    if(!saldo||!numero(qtd)||qtd>saldo.qtd+1e-9||de===para) throw Error("saldo");
    const partes=d.partes.map(x=>({...x}));
    for(const [id,v] of [[de,-qtd],[para,qtd]]){
      if(id==="padrao") continue;
      const item=partes.find(x=>x.t===t&&x.id===id);
      if(item) item.qtd+=v;
      else partes.push({id,t,qtd:v});
    }
    const novo={...d,partes:partes.filter(x=>x.qtd>1e-9)};
    resumo(novo,pos);
    return novo;
  }

  // A referência é a união dos pregões da cesta, sem preencher lacunas.
  function fundos(base,det,fim){
    const out={},inicio="2026-01-01",data=window.RealTermsCarteira.dataValida;
    if(!fim||base?.cotacoes_em!==fim||det?.cotacoes_em!==fim) return out;
    const dias=[...new Set(base.fundos.flatMap(f=>f.historico.map(x=>x[0]).filter(d=>d>=inicio)))].sort();
    if(dias.length<220||dias[0]>"2026-01-07"||dias.at(-1)!==fim||dias.some(d=>!data(d))) return out;
    const pregoes=new Set(dias);
    for(const f of base.fundos){
      const t=f.ticker,r=det.fundos[t],c=r?.carteira;
      const cnpj=String(f.cnpj||"").replace(/[.\/-]/g,"");
      if(!c||!chave(t)||!/^\d{14}$/.test(cnpj)||!/^BR[A-Z0-9]{10}$/.test(f.isin)||
        c.cnpj!==cnpj||c.isin!==f.isin||r.cnpj!==cnpj||f.quebra||f.data!==fim||
        !Array.isArray(c.ev)||c.ev.length||!Array.isArray(c.rd)||!r.conf||r.conf.iguais<12||
        r.conf.iguais!==r.conf.n||r.conf.diferentes||r.conf.so_b3||r.conf.so_fnet) continue;
      const h=f.historico.filter(x=>x[0]>=inicio);
      if(h.length!==dias.length||h.at(-1)[1]!==f.preco||
        h.some(([d,v],i)=>d!==dias[i]||!numero(v)||i&&Math.abs(v/h[i-1][1]-1)>.25)) continue;
      const meses=new Set(),pv=[];
      if(!c.rd.every(([com,v,tipo,pag,fonte])=>{
        if(tipo!=="r"||fonte!=="fb"||!numero(v)||!pregoes.has(com)||!data(pag)||pag<com||
          (pag<=fim&&!pregoes.has(pag))||Date.parse(pag)-Date.parse(com)>62*86400000||
          meses.has(com.slice(0,7))) return false;
        meses.add(com.slice(0,7));pv.push([com,v,"rendimento",pag]);return true;
      })) continue;
      const completos=(+fim.slice(0,4)-2026)*12+Number(fim.slice(5,7))-1;
      if(meses.size-Number(meses.has(fim.slice(0,7)))!==completos) continue;
      out[t]={t,fii:true,nome:"FII · "+r.nome,liquidez:f.volume,datas:dias,precos:h.map(x=>x[1]),pv,ev:[]};
    }
    return out;
  }
  function montar(c,{X,uid,sb,cart,usd,vigente,rotulo}){
    const {L,esc}=X;
    const pos=cart.posicoes.filter(p=>!p.semHistorico);
    const bd=window.RealTermsCaixa.armazenamento(sb,uid,"estrategias_carteira","realterms-estrategias-v1",validar);
    const nome=g=>g.nome||L("Padrão","Default");
    const fmt=v=>X.nf(2).format(v);
    const moeda=v=>(usd?"US$ ":"R$ ")+fmt(v/100);
    const numero=s=>/^\d+(?:[.,]\d{1,8})?$/.test(s.trim())?Number(s.replace(",",".")):NaN;
    const acao=(a,id,texto)=>`<button type="button" class="link" data-est="${a}" data-id="${id}">${texto}</button>`;
    const opcao=(v,n)=>`<option value="${esc(v)}">${esc(n)}</option>`;
    const botao=n=>`<button type="submit" class="botao">${n}</button>`;
    const qtd=v=>String(+v.toFixed(8)).replace(".",L(",","."));
    c.hidden=false;
    c.innerHTML=`<details><summary>${L("Carteiras por estratégia e metas","Strategy portfolios and targets")}</summary>
      <p class="mudo">${L("Divida as posições atuais entre carteiras. O que sobrar fica na carteira padrão. A transferência só muda essa divisão. Caixa, histórico e rentabilidade continuam consolidados.","Split current holdings across portfolios. The remainder stays in the default portfolio. Transfers only change this split. Cash, history and returns remain consolidated.")} · ${uid?L("na sua conta","in your account"):L("neste navegador","in this browser")}</p>
      <div></div><p role="status" class="cx-aviso"></p></details>`;
    const area=c.querySelector("div"),msg=c.querySelector("[role=status]");
    let d,ocupado=false,editar="",grupos=[];
    function aviso(s){msg.textContent=s;msg.scrollIntoView({block:"nearest"});}
    const falha=L("Não foi possível confirmar a versão. Feche e reabra o painel para recarregar.","Could not confirm the version. Close and reopen the panel to reload.");
    c.querySelector("details").ontoggle=async function(){
      if(!this.open||ocupado||!vigente()) return;
      ocupado=true;area.textContent=L("Carregando…","Loading…");msg.textContent="";
      try{d=await bd.ler()||inicial();editar="";if(vigente()) desenhar();}
      catch{area.textContent="";aviso(falha);}
      finally{ocupado=false;}
    };
    function desenhar(){
      msg.textContent="";
      const total=Math.round(cart.total.valor*100);
      const metas=d.grupos.reduce((s,g)=>s+(g.meta||0),0);
      try{grupos=resumo(d,pos);}
      catch(e){
        if(!chave(e.message)) throw e;
        area.innerHTML=`<p>${esc(e.message)} · ${L("Posição reduzida ou indisponível. Confira as operações. Você pode devolver a divisão deste ativo à carteira padrão sem apagar lançamentos.","Holding reduced or unavailable. Check trades. You can reset this asset to the default portfolio without deleting trades.")}</p>${acao("reset",e.message,L("Devolver à padrão","Reset to default"))}`;
        return;
      }
      const atual=d.grupos.find(g=>g.id===editar);
      const livre=grupos.flatMap(g=>g.itens.map(x=>opcao(g.id+":"+x.t,nome(g)+" · "+rotulo(x.t)+" · "+qtd(x.qtd))));
      area.innerHTML=`<p><b>${L("Consolidado investido","Invested total")} · ${moeda(total)}</b> · ${L("Metas definidas","Targets set")} ${fmt(metas/100)}%</p>
        ${cart.total.parcial?L("Cobertura parcial. Ativos sem preço ficam fora.","Partial coverage. Unpriced assets excluded."):""}
        <ul class="cx-itens">${grupos.map(g=>{
          const peso=total?100*g.centavos/total:null;
          return `<li><div><b>${esc(nome(g))}</b> ${esc(g.instituicao)}<strong>${moeda(g.centavos)}</strong></div>
          <div>${peso===null?"–":fmt(peso)+"%"} ${g.meta===null?"":" · "+L("Meta ","Target ")+fmt(g.meta/100)+"%"+(peso===null?"":" · Δ "+fmt(peso-g.meta/100)+" p.p.")}</div>
          ${g.itens.map(x=>`<div class="mudo">${esc(rotulo(x.t))} × ${qtd(x.qtd)}<strong>${moeda(x.centavos)}</strong></div>`).join("")}
          ${acao("editar",g.id,L("Editar","Edit"))}
          ${g.id!=="padrao"&&!g.itens.length?acao("remover",g.id,L("Excluir carteira vazia","Delete empty portfolio")):""}</li>`;
        }).join("")}</ul>
        <h3>${atual?L("Editar carteira","Edit portfolio"):L("Nova carteira","New portfolio")}</h3>
        <form class="cx-form" data-grupo-est>
          <label>${L("Nome da carteira","Portfolio name")}<input name="nome" required maxlength="60" value="${esc(atual?nome(atual):"")}"></label>
          <label>${L("Instituição (opcional)","Institution (optional)")}<input name="instituicao" maxlength="60" value="${esc(atual?.instituicao||"")}"></label>
          <label>${L("Meta (%)","Target (%)")}<input name="meta" inputmode="decimal" placeholder="0–100" value="${atual?.meta!=null?qtd(atual.meta/100):""}"></label>
          ${botao(atual?L("Salvar","Save"):L("Criar carteira","Create portfolio"))}${atual?acao("editar","",L("Cancelar","Cancel")):""}
        </form>
        ${grupos.length>1&&livre.length?`<h3>${L("Transferência interna","Internal transfer")}</h3>
        <form class="cx-form" data-mover-est>
        <label>${L("Origem · ativo · disponível","From · asset · available")}<select name="origem">${livre.join("")}</select></label>
        <label>${L("Destino","To")}<select name="destino"></select></label>
        <label>${L("Quantidade a transferir","Quantity to transfer")}<input name="qtd" required inputmode="decimal"></label>
        ${botao(L("Transferir posição","Transfer holding"))}</form>`:""}`;
      const f=area.querySelector("[data-mover-est]");
      if(f){
        const {origem,destino}=f.elements;
        origem.onchange=()=>{destino.innerHTML=grupos.filter(g=>g.id!==origem.value.split(":")[0]).map(g=>opcao(g.id,nome(g))).join("");};
        origem.onchange();
      }
    }
    async function gravar(novo){
      if(ocupado||!vigente()) return;
      if(!validar(novo)) return aviso(L("Use nomes únicos, até 50 carteiras e metas que somem até 100%.","Use unique names, up to 50 portfolios and targets totaling at most 100%."));
      ocupado=true;area.inert=true;
      try{await bd.salvar(novo);if(vigente()){d=novo;editar="";desenhar();aviso(L("Divisão salva.","Allocation saved."));}}
      catch{aviso(falha);}
      finally{ocupado=false;area.inert=false;}
    }
    area.onclick=e=>{
      const b=e.target.closest("[data-est]");
      if(!b||ocupado||!vigente()) return;
      const {est,id}=b.dataset;
      if(est==="editar"){editar=id;desenhar();area.querySelector("[name=nome]").focus();}
      if(est==="reset") gravar({...d,partes:d.partes.filter(x=>x.t!==id)});
      if(est==="remover"&&confirm(L("Excluir esta carteira vazia e a meta?","Delete this empty portfolio and its target?"))) gravar({...d,grupos:d.grupos.filter(g=>g.id!==id)});
    };
    area.onsubmit=e=>{
      e.preventDefault();
      if(ocupado||!vigente()) return;
      const a=Object.fromEntries(new FormData(e.target));
      if(a.origem){
        const [de,t]=a.origem.split(":");
        try{gravar(mover(d,pos,t,de,a.destino,numero(a.qtd)));}
        catch{aviso(L("Confira a quantidade disponível.","Check the available quantity."));}
      }else{
        const meta=a.meta.trim()?numero(a.meta):null;
        if(meta!==null&&(!Number.isFinite(meta)||meta>100||Math.round(meta*100)/100!==meta)) return aviso(L("Use de 0 a 100%, com até duas casas decimais.","Use 0 to 100%, with up to two decimals."));
        const g={id:editar||window.crypto.randomUUID(),nome:a.nome.trim(),instituicao:a.instituicao.trim(),meta:meta===null?null:Math.round(meta*100)};
        gravar({...d,grupos:editar?d.grupos.map(x=>x.id===editar?g:x):[...d.grupos,g]});
      }
    };
  }
  window.RealTermsEstrategias={inicial,validar,resumo,mover,fundos,montar};
})();
