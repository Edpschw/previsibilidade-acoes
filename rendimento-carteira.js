/* Resultado de cada posição por ano civil, na moeda da carteira.
 * O cálculo diário compartilha preços, fluxos e eventos com o gráfico por cotas. */
(function(){
  "use strict";
  const centavos=v=>Math.round(v*100);
  function acumulador(){
    const ativos=new Map();
    function registrar(t,dia,valor,entrada,saida,renda){
      let ativo=ativos.get(t);
      if(!ativo){
        ativo={anterior:0,anos:new Map()};
        ativos.set(t,ativo);
      }
      const anterior=ativo.anterior;
      ativo.anterior=valor;
      if(!anterior&&!valor&&!entrada&&!saida&&!renda)return;
      const ano=dia.slice(0,4);
      let linha=ativo.anos.get(ano);
      if(!linha){
        linha={inicio:dia,fim:dia,ganho:0,fator:1,dias:0};
        ativo.anos.set(ano,linha);
      }
      const base=anterior+entrada;
      const ganho=valor-base+saida+renda;
      linha.ganho+=ganho;
      if(base>0)linha.fator*=Math.max(0,1+ganho/base);
      else if(ganho)linha.fator=NaN;
      linha.fim=dia;
      linha.dias++;
    }
    return {registrar,ativos};
  }

  function resumir(itens){
    const apurados=itens.filter(x=>Number.isFinite(x.ganho));
    const valor=apurados.reduce((s,x)=>s+centavos(x.ganho),0);
    return {ganho:apurados.length?valor/100:null,quantidade:apurados.length,
      parcial:apurados.length!==itens.length||itens.some(x=>x.parcial)};
  }
  function resultados(r,base,op,ativos){
    const anos=new Map();
    const catalogo=new Map(r.posicoes.map(p=>[p.chave,p]));
    const anoFinal=(r.data||op.hoje||"").slice(0,4);
    const anoHoje=op.hoje?.slice(0,4)||anoFinal;
    function incluir(ano,p,resultado){
      if(!anos.has(ano))anos.set(ano,new Map());
      const linhas=anos.get(ano);
      if(!resultado&&linhas.has(p.chave))return;
      const informado=!op.usd&&base.rendimentos?.[ano]?.[p.chave];
      const manual=!resultado&&Number.isFinite(informado?.ganho);
      linhas.set(p.chave,{p,ganho:manual?informado.ganho:resultado?.ganho??null,
        pct:manual?informado.pct:resultado?.pct??null,manual,parcial:!!resultado?.parcial,
        inicio:resultado?.inicio,fim:resultado?.fim});
    }
    const U=window.RealTermsCarteiraConsolidada;
    const carteira=r.calculo.carteira;
    for(const pos of [...carteira.posicoes,...carteira.encerradas]){
      const t=pos.t,chave=U.chaveCodigo(t);
      const p=catalogo.get(chave)||{chave,t,nome:op.rotulo(t),g:op.classe(t),encerrada:true};
      const saldo=pos.lancamentos.find(x=>x.tipo==="saldo");
      const serie=r.series[t];
      const calculado=ativos.get(t);
      const ate=pos.dataPreco||serie?.datas.at(-1);
      const avisos=carteira.avisos.some(a=>a.t===t&&a.tipo!=="defasado");
      for(const [ano,x] of calculado?.anos||[]){
        // A posição do extrato ancora a medição. Um único saldo não mede ganho.
        if(saldo&&x.inicio===saldo.data&&x.dias===1)continue;
        if(!Number.isFinite(x.ganho)||!ate||ano>ate.slice(0,4))continue;
        const parcial=avisos||!!(saldo&&x.inicio===saldo.data)||
          (pos.aberta&&ano===anoFinal&&ate<r.calculo.diaria.datas.at(-1));
        incluir(ano,p,{ganho:centavos(x.ganho)/100,pct:Number.isFinite(x.fator)?x.fator-1:null,
          inicio:x.inicio,fim:x.fim<ate?x.fim:ate,parcial});
      }
    }
    // Um relatório de encerramento informa os saldos. Os proventos agregados
    // ficam para conferência, pois podem coincidir com eventos da série.
    for(const [ano,grupos] of Object.entries(base.anuais||{})){
      const itens=U.extrato({[ano]:grupos},null,op.titulos,op.classe,op.rotulo);
      for(const p of itens.values())incluir(ano,catalogo.get(p.chave)||{...p,historico:true});
    }
    for(const p of r.posicoes){
      const inicio=p.dia?.slice(0,4)||anoFinal;
      if(!p.cotado){
        const fim=Math.max(Number(anoFinal),Number(anoHoje));
          for(let ano=Number(inicio);ano<=fim;ano++)incluir(String(ano),p);
          // Atualizar a data de um saldo manual preserva os informes dos anos anteriores.
          for(const [ano,itens] of Object.entries(base.rendimentos||{})){
            if(ano<inicio&&itens[p.chave])incluir(ano,p);
          }
      }else if(anoFinal)incluir(anoFinal,p);
    }
    const lista=Array.from(anos,([ano,mapa])=>{
      const linhas=Array.from(mapa.values()).sort((a,b)=>
        (b.ganho??-Infinity)-(a.ganho??-Infinity)||(b.p.valor||0)-(a.p.valor||0));
      const proventos=base.anuais?.[ano]?.proventos;
      return {ano,linhas,...resumir(linhas),
        proventos:proventos?.length?proventos.reduce((s,p)=>s+p.valor,0)/100:null};
    }).sort((a,b)=>b.ano.localeCompare(a.ano));
    return {anos:lista,total:resumir(lista)};
  }
  // Retorno da carteira por cotas. O ganho em dinheiro pode incluir informes
  // anuais sem série diária, que não fornecem pesos para calcular o percentual.
  function retornosAnuais(r,hoje){
    const d=r.calculo.diaria;
    const atual=Number(hoje.slice(0,4));
    // Quando houver calendário da B3, confira que dezembro alcança o
    // último pregão. Uma série que parou no começo do mês ainda é parcial.
    const fechamentos=new Map();
    function fechaAno(i,ano){
      const data=d.datas[i];
      if(data?.slice(0,7)!==ano+"-12")return false;
      if(!fechamentos.has(ano)){
        let ultimo=null;
        if(window.IBOV&&window.RealTermsReferencias){
          for(let dia=31;dia>=1;dia--){
            const candidato=ano+"-12-"+String(dia).padStart(2,"0");
            if(window.RealTermsReferencias.ibovEm(window.IBOV,candidato)){
              ultimo=candidato;
              break;
            }
          }
        }
        fechamentos.set(ano,ultimo);
      }
      const ultimo=fechamentos.get(ano);
      return !ultimo||data>=ultimo;
    }
    const intervalos=new Map();
    d.datas.forEach((dia,i)=>{
      const ano=dia.slice(0,4);
      if(!intervalos.has(ano))intervalos.set(ano,{inicio:i});
      intervalos.get(ano).fim=i;
    });
    const anos=r.resultados.anos.map(x=>{
      const intervalo=intervalos.get(x.ano);
      const medido=x.linhas.some(y=>y.inicio&&Number.isFinite(y.ganho));
      if(!intervalo||!medido||r.calculo.semTaxa)return {...x,retorno:null};
      const {inicio,fim}=intervalo;
      const {retorno}=window.RealTermsDesempenho.variacao(d,inicio,fim);
      const abertura=fechaAno(inicio-1,Number(x.ano)-1);
      const encerrado=Number(x.ano)<atual;
      const parcialPct=x.parcial||x.linhas.some(y=>y.manual)||!abertura||
        (encerrado&&!fechaAno(fim,x.ano));
      return {...x,retorno:Number.isFinite(retorno)?retorno:null,parcialPct,
        desde:!abertura?d.datas[inicio]:null};
    });
    const inicio=atual-5,fim=atual-1;
    const completos=anos.filter(x=>Number(x.ano)>=inicio&&Number(x.ano)<=fim&&
      !x.parcialPct&&x.retorno!=null);
    const media=completos.length===5?completos.reduce((s,x)=>s+x.retorno,0)/5:null;
    return {anos,inicio,fim,quantidade:completos.length,media};
  }

  const cores=["--c2","--c1","--c3","--c4","--c5","--warn","--muted"];
  function painel(c,r,op){
    const {X,din,pct,sinal,classe,nome,guardar}=op;
    const {L,esc}=X;
    const {total}=r.resultados;
    const {anos,inicio,fim,quantidade,media}=retornosAnuais(r,op.hoje);
    const atual=anos[0];
    const valor=v=>Number.isFinite(v)?sinal(v,din):"—";
    const hoje=op.hoje.slice(0,4);
    const rotulo=p=>p.codigo&&!p.nome.includes(p.codigo)&&p.g==="fixa"?p.nome+" · "+p.codigo:p.nome;
    const produto=window.RealTermsProduto;
    const fundos=new Set(produto.fundos().map(f=>f.ticker));
    function ficha(p){
      const texto=esc(rotulo(p));
      return p.t&&(Object.hasOwn(X.POR_TICKER,p.t)||fundos.has(p.t))?
        '<a href="'+esc(produto.link(p.t))+'">'+texto+'</a>':texto;
    }
    // O comparador recebe uma ação por empresa, em ordem de peso atual.
    const empresas=new Set();
    const comparar=[];
    for(const p of r.posicoes){
      const empresa=X.POR_TICKER[p.t];
      if(!empresa||empresas.has(empresa)||!(p.valor>0))continue;
      empresas.add(empresa);
      comparar.push(p.t);
      if(comparar.length===5)break;
    }
    const linkComparar=comparar.length>1?
      '<a class="ren-comparar" href="#/comparar/'+comparar.join(",")+'?selecao=1">'+
      L("Comparar ações","Compare stocks")+' ('+comparar.length+')</a>':"";
    function indicacao(item){
      if(!item||item.ganho==null)return L("Dados insuficientes","Insufficient data");
      if(!item.parcial)return "";
      return L("Parcial","Partial");
    }
    function indicador(titulo,item,nota){
      return '<div><span>'+titulo+'</span><strong class="'+classe(item?.ganho)+'">'+valor(item?.ganho)+'</strong><small>'+
        [indicacao(item),nota].filter(Boolean).join(" · ")+'</small></div>';
    }
    const grupos=new Map();
    for(const p of r.posicoes){
      if(p.valor==null)continue;
      grupos.set(p.g,(grupos.get(p.g)||0)+p.valor);
    }
    const fatias=Array.from(grupos,([g,v])=>({g,v})).sort((a,b)=>b.v-a.v);
    const cor=i=>"var("+cores[i%cores.length]+")";
    const peso=v=>r.total>0&&v!=null?X.pct(v/r.total,1):"—";
    const faixa=fatias.map(({v},i)=>'<i style="flex:'+v+';background:'+cor(i)+'"></i>').join("");
    const composicao=fatias.map(({g,v},i)=>
      '<li><i style="background:'+cor(i)+'"></i><span>'+nome(g)+'</span><b>'+peso(v)+'</b><span>'+din(v)+'</span></li>').join("");
    const taxa=v=>v==null?"—":pct(Math.abs(v)<.00005?0:v);
    const maior=Math.max(.00005,...anos.map(x=>Math.abs(x.retorno||0)));
    const porRetorno=[...anos].sort((a,b)=>(b.retorno??-Infinity)-(a.retorno??-Infinity));
    const barras=porRetorno.map(x=>{
      const t=x.retorno;
      const marca=t==null?"":'<i class="'+(t<0?"perda":"")+'" style="width:'+Math.abs(t)*50/maior+'%"></i>';
      const nota=t==null?L("Sem retorno calculável","Return unavailable"):
        x.desde?L("Desde ","Since ")+X.data(x.desde):x.parcialPct?L("Parcial","Partial"):
        x.ano===hoje?L("Em curso","In progress"):"";
      return '<button type="button" data-ano="'+x.ano+'"><b>'+x.ano+'</b><span class="ren-eixo" aria-hidden="true">'+marca+'</span>'+
        '<span><b class="'+classe(t*100)+'">'+taxa(t)+'</b><small>'+valor(x.ganho)+'</small></span>'+
        (nota?'<small class="ren-periodo">'+nota+'</small>':'')+'</button>';
    }).join("");
    const explicacao=media==null?L(quantidade+" de 5 anos com histórico completo.",quantidade+" of 5 years with complete history."):
      L("Média aritmética dos cinco anos encerrados.","Arithmetic mean of the five completed years.");
    const parcial=anos.some(x=>x.parcialPct&&x.retorno!=null&&!x.desde);
    const primeiro=anos.filter(x=>x.ganho!=null).at(-1);
    const desde=primeiro?L("Desde ","Since ")+primeiro.ano:"";
    const ate=atual?.ano===hoje&&r.data?.startsWith(hoje)&&atual.ganho!=null?L("Até ","Through ")+X.data(r.data):"";
    c.innerHTML=`<section class="cartao ren-destaques">
      <div><span>${L("Patrimônio","Portfolio value")}</span><strong>${din(r.incertos&&r.incertos===r.posicoes.length?null:r.total)}</strong>
        <small>${r.posicoes.length} ${r.posicoes.length===1?L("ativo","holding"):L("ativos","holdings")}${r.fixos?L(" · Últimos saldos"," · Latest balances"):""}</small></div>
      ${indicador(L("Rendimento acumulado","Cumulative gain"),total,desde)}
      ${indicador(L("Rendimento em ","Gain in ")+(atual?.ano||hoje),atual,ate)}
      </section>
      <section class="cartao sau-painel"></section>
      <div class="ren-graficos">
        <section class="cartao"><h2>${L("Composição atual","Current allocation")}</h2>
          <div class="ren-faixa" aria-hidden="true">${faixa}</div>
          <ul>${composicao}</ul>${!fatias.length?L("Sem posições com saldo disponível.","No holdings with a known value."):""}
        </section>
        <section class="cartao"><h2>${L("Rendimento por ano","Return by year")}</h2>
          <div class="ren-media"><span>${L("Média anual","Annual average")} · ${inicio}–${fim}</span>
            <strong class="${classe(media*100)}">${taxa(media)}</strong></div>
          <p class="ren-nota">${explicacao}</p>
          <div class="ren-anos" role="group" aria-label="${L("Escolher ano","Choose year")}">${barras}</div>
          ${parcial?'<p class="ren-nota">'+L("O percentual parcial considera apenas os ativos com histórico diário.","Partial returns include only holdings with daily history.")+'</p>':""}
        </section>
      </div>
      <section class="cartao ren-ativos" aria-live="polite"></section>`;
    window.RealTermsAbertura.montar(c.querySelector(".ren-destaques"),X,r,op);
    const tabela=c.querySelector(".ren-ativos");
    const botaoAno=c.querySelectorAll("[data-ano]");
    const atualizarSaude=window.RealTermsSaude.montar(c.querySelector(".sau-painel"),r,op);
    function mostrar(x){
      atualizarSaude(x);
      if(!x){tabela.hidden=true;return;}
      op.selecionarAno?.(x.ano);
      botaoAno.forEach(b=>b.setAttribute("aria-pressed",String(x.ano===b.dataset.ano)));
      const presentes=new Set(x.linhas.map(y=>y.p.chave));
      const outros=r.posicoes.filter(p=>!presentes.has(p.chave)).map(p=>({p,fora:true}));
      const linhas=[...x.linhas,...outros].map(y=>{
        const p=y.p;
        const encerrada=p.encerrada||p.historico;
        const status=y.manual?L("Informado","Reported"):y.parcial?L("Parcial","Partial"):"";
        const saldo=encerrada?(p.encerrada?L("Encerrada","Closed"):L("Histórica","Historical")):din(p.valor);
        const periodo=y.inicio?X.data(y.inicio)+" – "+X.data(y.fim):"";
        const nota=y.fora?L("Fora do período","Outside period"):y.ganho==null?L("Falta histórico","History needed"):status;
        return `<li>
          <div class="ren-nome"><b>${ficha(p)}</b><small>${nome(p.g)}</small></div>
          <div data-legenda="${encerrada?"":L("Saldo atual ","Current value ")}">${saldo}<small>${encerrada?"":peso(p.valor)}</small></div>
          <div data-legenda="${L("Ganho ","Gain ")}" class="${classe(y.ganho)}">${valor(y.ganho)}<small>${nota}</small></div>
          <div data-legenda="${L("Retorno ","Return ")}" class="${classe(y.pct)}">${pct(y.pct)}</div>
          ${periodo?'<small class="ren-datas">'+periodo+'</small>':""}
        </li>`;
      }).join("");
      const faltam=x.linhas.filter(y=>!y.fora&&(y.manual||y.ganho==null));
      const informar=faltam.length&&guardar&&!op.usd;
      const cobertura=x.parcial||total.parcial?'<p class="mudo">'+x.quantidade+L(" de "," of ")+x.linhas.length+
        L(" ativos com resultado no ano. O acumulado soma os resultados disponíveis."," holdings with measured gains. Cumulative gain sums available results.")+'</p>':"";
      const editor=informar?`<details class="ren-editor"><summary>${L("Completar rendimentos de ","Complete gains for ")}${x.ano}</summary>
        <p>${L("Use o ganho ou a perda do ano informado pela instituição, incluindo os proventos. Deixe em branco o que desconhece. Os valores ficam neste navegador.",
          "Use the gain or loss reported for the year, including distributions. Leave unknown values blank. Entries stay in this browser.")}</p>
        <form>${faltam.map((y,i)=>`<fieldset><legend>${esc(rotulo(y.p))}</legend>
          <label>${L("Rendimento (R$)","Gain (BRL)")}<input name="valor${i}" type="number" step="0.01" min="-10000000000000" max="10000000000000" value="${y.manual?y.ganho:""}"></label>
          <label>${L("Retorno (%)","Return (%)")}<input name="pct${i}" type="number" step="any" value="${y.manual&&y.pct!=null?+(y.pct*100).toFixed(8):""}"></label></fieldset>`).join("")}
          <button class="botao">${L("Salvar rendimentos","Save gains")}</button><p role="status"></p>
        </form></details>`:"";
      tabela.innerHTML=`<div class="cart-titulo"><h2>${L("Rendimento por ativo","Gain by holding")}</h2>
        ${linkComparar}<select aria-label="${L("Ano do rendimento","Return year")}">${anos.map(a=>'<option>'+a.ano+'</option>').join("")}</select></div>
        ${cobertura}
        <div class="ren-cab"><span>${L("Ativo","Asset")}</span><span>${L("Saldo atual","Current value")}</span>
          <span>${L("Ganho","Gain")} · ${x.ano}</span><span>${L("Retorno","Return")}</span></div>
        <ul>${linhas}</ul>${editor}
        ${x.proventos!=null?'<p class="mudo">'+L("Proventos no extrato de ","Payouts on the statement for ")+x.ano+' · R$ '+X.nf(2).format(x.proventos)+L(" · Para conferência"," · For reference")+'</p>':""}
        <details><summary>${L("Como ler os resultados","How to read the results")}</summary>
        <p>${L("O ganho do ano soma a variação do saldo, as vendas e os proventos reconhecidos, e desconta as compras e os custos. A posição inicial serve de base. O percentual encadeia os retornos diários durante o período investido.",
          "Yearly gain adds sales and recognized payouts to the change in value and deducts purchases and costs. Opening holdings provide the starting value. Percentages compound daily returns over the invested period.")}</p>
        <p>${L("O saldo e o peso refletem a composição atual. O rendimento inclui ativos vendidos no ano escolhido. Os proventos do extrato anual servem para conferir o cálculo e não são somados novamente.",
          "Value and weight reflect current holdings. Gains include positions sold in the selected year. Annual statement payouts are shown for reconciliation and counted only once.")}</p></details>`;
      const seletor=tabela.querySelector("select");
      seletor.value=x.ano;
      seletor.onchange=()=>{mostrar(anos.find(a=>a.ano===seletor.value));tabela.querySelector("select").focus({preventScroll:true});};
      const form=tabela.querySelector("form");
      if(form)form.onsubmit=e=>{
        e.preventDefault();
        const valores={};
        const aviso=form.querySelector("[role=status]");
        for(const [i,y] of faltam.entries()){
          const v=form.elements["valor"+i],taxa=form.elements["pct"+i];
          if(!v.value&&taxa.value){
            aviso.textContent=L("Preencha o rendimento em reais.","Enter the gain in BRL.");
            v.focus();return;
          }
          valores[y.p.chave]=v.value?{ganho:v.valueAsNumber,pct:taxa.value?taxa.valueAsNumber/100:null}:null;
        }
        guardar(x.ano,valores,aviso);
      };
    }
    botaoAno.forEach(b=>b.onclick=()=>mostrar(anos.find(a=>a.ano===b.dataset.ano)));
    mostrar(anos.find(a=>a.ano===op.anoSelecionado)||atual);
  }
  window.RealTermsRendimento={acumulador,resultados,retornosAnuais,painel};
})();
