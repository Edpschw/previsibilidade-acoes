/* Agenda pessoal. A posição determina o direito. A agenda pública só confere
 * datas e mostra anúncios, nunca cria um crédito ou altera a rentabilidade. */
(function () {
  "use strict";
  const chave = (com,valor,tipo,pag)=>JSON.stringify([com,valor,tipo,pag]);
  function dataIncerta(s,x) {
    if (!x.pag || Date.parse(x.pag)-Date.parse(x.com)!==30*86400000) return false;
    return !s?.h?.pvFicha?.some(i=>{
      const p=s.h.pv[i];
      return p && chave(...p)===chave(x.com,x.porAcao,x.tipo,x.pag);
    });
  }
  function apurar(cart,series,agenda) {
    const out={receber:[],pagos:[],pendentes:[],anuncios:[],semFonte:[]};
    for (const p of [...cart.posicoes,...cart.encerradas]) {
      const s=series[p.t];
      if (s?.titulo || window.RealTermsCarteira.ehTitulo(p.t)) continue;
      if (!s || s.h?.pv===null || !Array.isArray(s.pv)) out.semFonte.push(p.t);
      if (!s) continue;
      const fim=s.datas.at(-1);
      const incerta=p.avisos?.some(a=>a.tipo==="venda_maior" || a.tipo==="antes_do_historico");
      const publicos=agenda.filter(a=>a.t===p.t);
      if (p.aberta) for (const a of publicos) {
        if (a.com>fim) out.anuncios.push({...a});
      }
      for (const x of p.proventos) {
        const par=publicos.findIndex(a=>chave(a.com,a.valor,a.tipo,a.pag)===chave(x.com,x.porAcao,x.tipo,x.pag));
        if (par>=0) publicos.splice(par,1);
        const item={...x,t:p.t,ex:s.datas.find(d=>d>x.com)||null};
        if (incerta) item.motivo="posicao";
        else if (!x.pag) item.motivo="semData";
        else if (x.pag<x.com) item.motivo="divergente";
        else if (par<0 && dataIncerta(s,x)) item.motivo="estimada";
        else if (!x.pago && par<0) item.motivo="divergente";
        else if (![x.bruto,x.ir,x.liquido].every(Number.isFinite)) item.motivo="cambio";
        else if (Math.abs(x.bruto-x.ir-x.liquido)>0.005) item.motivo="divergente";
        if (item.motivo) out.pendentes.push(item);
        else out[x.pago?"pagos":"receber"].push(item);
      }
      // Um anúncio ausente no histórico não ganha valor calculado.
      for (const a of publicos) {
        if (a.com<=fim && a.pag>fim && window.RealTermsCarteira.quantidadeEm(s,p.lancamentos,a.com)>0 &&
            !p.proventos.some(x=>x.com===a.com && x.tipo===a.tipo && x.porAcao===a.valor && x.pag===a.pag)) {
          out.pendentes.push({...a,porAcao:a.valor,motivo:"divergente"});
        }
      }
    }
    out.anuncios.sort((a,b)=>a.com.localeCompare(b.com)||b.valor-a.valor);
    out.pendentes.sort((a,b)=>b.com.localeCompare(a.com));
    return out;
  }

  function meses(itens) {
    const grupos=new Map();
    for (const x of itens) {
      const mes=x.pag.slice(0,7);
      if (!grupos.has(mes)) grupos.set(mes,{mes,total:0,itens:[]});
      const grupo=grupos.get(mes);
      grupo.itens.push(x);
      grupo.total+=x.liquido;
    }
    for (const g of grupos.values()) g.itens.sort((a,b)=>b.liquido-a.liquido||a.pag.localeCompare(b.pag));
    return [...grupos.values()].sort((a,b)=>a.mes.localeCompare(b.mes));
  }

  function motivosPendencia(L){
    return {
      estimada:L("Data estimada ou sem confirmação","Estimated or unconfirmed date"),
      posicao:L("Confira os lançamentos do ativo","Check the asset entries"),
      semData:L("Sem data de pagamento","No payment date"),
      divergente:L("Confira a divergência entre as fontes","Check source discrepancy"),
      cambio:L("Sem PTAX para a conversão","PTAX rate unavailable")
    };
  }

  function montar(c,op) {
    const {X,cart,series,usd,din,qtd,nomeProvento,preferencias}=op;
    const {L,esc}=X;
    const a=apurar(cart,series,Object.values(window.AGENDA?.empresas||{}).flat());
    const rotulos={receber:L("A receber","Upcoming"),pagos:L("Pagos","Paid"),
      anuncios:L("Anunciados","Announced"),pendentes:L("A conferir","To review")};
    const motivos=motivosPendencia(L);
    const dia=v=>v ? X.data(v) : "–";
    const porAcao=v=>"R$ "+new Intl.NumberFormat(X.locale(),{minimumFractionDigits:2,maximumFractionDigits:8}).format(v);
    const mes=v=>new Intl.DateTimeFormat(X.locale(),{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(v+"-01"));
    const dataCorte=op.fim;
    let limite=12;
    const soma=itens=>itens.reduce((v,x)=>v+x.liquido,0);
    const proximo=a.receber.map(x=>x.pag).sort()[0];
    const botoes=Object.keys(rotulos).filter(k=>k==="receber" || k==="pagos" || a[k].length);
    const padrao=botoes.find(k=>a[k].length)||"receber";
    let vista=botoes.includes(preferencias.abaRenda)?preferencias.abaRenda:padrao;
    c.innerHTML=`<div class="cart-titulo"><h2>${L("Proventos por mês","Monthly payouts")}</h2>
      <a class="link" href="#/agenda">${L("Agenda pública","Public calendar")} ↗</a></div>
      <p class="mudo">${L("Ações · posição até ","Stocks · holdings through ")}${dia(dataCorte)} · ${usd?"US$":"R$"}</p>
      ${proximo?`<p class="renda-proxima">${L("Próximo pagamento","Next payment")} · ${dia(proximo)} <strong>${din(soma(a.receber.filter(x=>x.pag===proximo)))}</strong></p>`:""}
      <div class="des-periodos" role="group" aria-label="${L("Situação do provento","Payout status")}">
      ${botoes.map(k=>`<button type="button" data-renda="${k}">${rotulos[k]} (${a[k].length})</button>`).join("")}</div>
      ${a.semFonte.length?`<p class="des-cobertura">${L("Histórico indisponível","History unavailable")} · ${esc(a.semFonte.join(", "))}</p>`:""}
      <div class="renda-meses" aria-live="polite"></div>
      ${a.pendentes.length ? `<p class="cart-nota mudo">${L("O resultado acumulado inclui direitos com pagamento a conferir. Aqui, só entram nos totais os eventos com data e valor conciliados.","Lifetime results include entitlements pending review. Monthly totals include only matched dates and amounts.")}</p>` : ""}
      <p class="cart-nota mudo">${L("Fonte B3. A agenda usa as ações detidas no fim da data-com, mesmo após uma venda. A data-ex exibida é o primeiro pregão observado depois dela. A aba Pagos segue o calendário e não confirma o crédito na corretora. Anúncios e pendências ficam fora dos totais mensais.",
      "Source B3. Entitlements use shares held at the record date close, even after a subsequent sale. The ex-date shown is the next observed trading day. Paid follows the calendar, without checking brokerage statements. Announcements and items under review are excluded from monthly totals.")}
      ${usd?L("Valores futuros em dólar usam a última PTAX disponível para o ativo. Valor por ação em reais.","Future USD amounts use the latest PTAX for the asset. Per-share amounts are in BRL."):""}</p>`;
    const corpo=c.querySelector(".renda-meses");
    function linha(x) {
      const confirmado=!x.motivo && vista!=="anuncios";
      const motivo=x.motivo ? motivos[x.motivo] : L("Data-com futura. O direito depende da posição no fechamento.","Future record date. Eligibility depends on closing holdings.");
      return `<li><div class="renda-cab"><b>${esc(x.t)} · ${esc(nomeProvento(x.tipo))}</b>
        <strong>${confirmado?din(x.liquido):esc(motivo)}</strong></div>
        <div>${L("Data-com","Record")} ${dia(x.com)} · ${L("Ex","Ex")} ${dia(x.ex)} · ${x.motivo==="estimada"?L("Data a conferir","Unverified date"):L("Pagamento","Payment")} ${dia(x.pag)}</div>
        <div>${x.quantidade!=null?qtd(x.quantidade)+" × ":""}${porAcao(x.porAcao??x.valor)}${x.quantidade==null?L(" por ação"," per share"):""}
        ${confirmado?` · ${L("Bruto","Gross")} ${din(x.bruto)} · ${L("IR","Tax")} ${din(x.ir)} · ${L("Líquido","Net")} ${din(x.liquido)}`:""}</div></li>`;
    }
    function mostrar() {
      c.querySelectorAll("[data-renda]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.renda===vista)));
      const itens=a[vista];
      if (!itens.length) {
        corpo.textContent=vista==="receber"?L("Nenhum pagamento futuro conciliado.","No matched upcoming payments."):L("Nenhum pagamento passado conciliado.","No matched past payments.");
      } else if (vista==="anuncios" || vista==="pendentes") {
        corpo.innerHTML="<ul>"+itens.slice(0,limite).map(linha).join("")+"</ul>"+
          (itens.length>limite ? '<button type="button" class="link" data-mais-renda>'+L("Ver mais eventos","Show more events")+'</button>' : "");
      } else {
        const grupos=meses(itens);
        if (vista==="pagos") grupos.reverse();
        corpo.innerHTML=`<p>${L("Total líquido","Net total")} · <strong>${din(soma(itens))}</strong></p>`+
          grupos.map((g,i)=>`<details ${i===0?"open":""}><summary>${mes(g.mes)} (${g.itens.length}) <strong>${din(g.total)}</strong></summary>
            <ul>${g.itens.map(linha).join("")}</ul></details>`).join("");
      }
    }
    c.onclick=ev=>{
      const b=ev.target.closest("[data-renda]");
      if (b) { preferencias.abaRenda=vista=b.dataset.renda; limite=12; mostrar(); }
      else if (ev.target.closest("[data-mais-renda]")) { limite+=12; mostrar(); }
    };
    mostrar();
  }

  window.RealTermsAgendaCarteira={apurar,meses,dataIncerta,montar,motivos:motivosPendencia};
})();
