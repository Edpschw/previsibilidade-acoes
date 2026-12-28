/* Patrimônio local. A posição é uma base de avaliação independente dos negócios. */
(function(){
  "use strict";
  const classes=[["Renda fixa privada","Private fixed income"],["Fundos de investimento","Funds"],
    ["Caixa","Cash"],["Previdência","Pension plans"],["Outros","Other"]];
  const valido=v=>Number.isFinite(v)&&v>0&&v<=1e14;
  const codigo=t=>typeof t==="string"&&/^[A-Z0-9]{4}\d{1,2}$/.test(t);
  function conferir(base){
    const C=window.RealTermsCarteira;
    if(!base||!Array.isArray(base.bens)||base.bens.length>500||!base.bens.every(x=>
      typeof x.nome==="string"&&x.nome.length<=70&&Number.isInteger(x.grupo)&&classes[x.grupo]&&
      valido(x.valor)&&(x.aplicado==null||valido(x.aplicado))&&C.dataValida(x.dia)&&(!x.fim||C.dataValida(x.fim)))) throw Error("dados");
    if(base.meta!=null&&!valido(base.meta)) throw Error("meta");
    if(base.anuais)window.RealTermsConsolidado.validar(base.anuais);
    if(base.foto){
      const {dia,itens}=base.foto;
      if(!C.dataValida(dia)||!Array.isArray(itens)||!itens.length||itens.length>500||
        !itens.every(([t,q])=>codigo(t)&&Number.isSafeInteger(q)&&q>0&&q<=1e10)||
        new Set(itens.map(x=>x[0])).size!==itens.length) throw Error("saldo");
    }
    return base;
  }
  async function preparar(dia,itens,conhecidos,carregar){
    const series={},aceitos=[],fora=[];
    const fila=itens.slice();
    async function ler(){
      while(fila.length){
        const [t,q]=fila.shift();
        try{
          if(!codigo(t)||!Object.hasOwn(conhecidos,t)||conhecidos[t].externo||!Number.isSafeInteger(q)||q<=0||q>1e10) throw Error();
          const s=await carregar(t);
          const preco=s.precos[s.datas.indexOf(dia)];
          if(s.t!==t||!valido(preco)) throw Error();
          series[t]=s;
          aceitos.push({ticker:t,quantidade:q,data:dia,tipo:"saldo",preco,custos:0});
        }catch{fora.push(t);}
      }
    }
    await Promise.all(Array.from({length:5},ler));
    aceitos.sort((a,b)=>b.preco*b.quantidade-a.preco*a.quantidade);
    return {series,aceitos,fora};
  }
  function calcular(lote,I,usd){
    const r=window.RealTermsCarteira.consolidar(lote.aceitos,lote.series,I,usd);
    const d=r.diaria;
    if(!d.datas.length||r.semTaxa) return null;
    d.saldoInicial=d.valor[0];
    d.entradas[0]=0;
    return r;
  }
  function montar(c,op){
    const {X,uid,lista,area,hoje,conhecidos,carregar,vigente,atualizar,din,usd,I,curva}=op;
    const {esc,L}=X, chave="realterms-patrimonio-v1:"+(uid||"local");
    const brl=v=>"R$ "+X.nf(2).format(v);
    const ganho=(valor,base,moeda)=>{
      const r=window.RealTermsConsolidado.variacao(valor,base);
      if(!r)return L("Custo de aquisição pendente","Acquisition cost needed");
      const sinal=r.ganho>0?"+":r.ganho<0?"−":"";
      const classe=r.ganho>0?"pos":r.ganho<0?"neg":"";
      return '<span class="'+classe+'">'+sinal+moeda(Math.abs(r.ganho))+' · '+sinal+X.pct(Math.abs(r.pct),2)+'</span>';
    };
    const aviso=L("Não foi possível salvar. Reabra a carteira e confira o armazenamento local.","Could not save. Reopen the portfolio and check local storage.");
    let antigo,base;
    try{
      antigo=localStorage.getItem(chave);
      base=conferir(antigo===null?{bens:[]}:JSON.parse(antigo));
    }catch{
      c.textContent=L("Patrimônio local indisponível. Nenhum dado foi sobrescrito.","Local assets unavailable. No data overwritten.");
      return;
    }
    const gravar=(novo,status,mensagem)=>{
      if(!vigente())return;
      try{
        if(localStorage.getItem(chave)!==antigo) throw Error();
        localStorage.setItem(chave,JSON.stringify(conferir(novo)));
      }catch{status.textContent=aviso;return;}
      atualizar(mensagem);
    };
    const {foto,bens,meta}=base;
    op.fotoSalva=!!foto;
    const local=L("Somente neste navegador. Os saldos não sincronizam com a conta.","This browser only. Balances do not sync with your account.");
    const painel=document.createElement("div");
    c.append(painel);
    if(!lista.length && !foto){
      op.oferecer=(destino,dia,linhas)=>{
        const itens=linhas.filter(x=>x.b3>0).map(x=>[x.t,x.b3]);
        if(!itens.length||itens.length>500){
          destino.textContent=L("Escolha um extrato com 1 a 500 posições positivas.","Choose a statement with 1 to 500 positive balances.");return;
        }
        const bloco=document.createElement("div");
        destino.append(bloco);
        bloco.innerHTML=`<p>${L("Confira a quantidade e o preço de fechamento em reais. O acompanhamento começa nesta data. O custo de aquisição continua desconhecido.","Check quantities and BRL closing prices. Tracking starts on this date. Original cost remains unknown.")}</p>
          <p>${local} ${L("A posição fica separada de compras e vendas posteriores.","Holdings stay separate from subsequent trades.")}</p>
          <div role="status"></div>`;
        const status=bloco.lastElementChild;
        status.textContent=L("Buscando fechamentos…","Loading closes…");
        preparar(dia,itens,conhecidos,carregar).then(lote=>{
          if(!vigente()||!bloco.isConnected)return;
          status.innerHTML=(lote.fora.length?'<p class="des-cobertura">'+L("Sem cotação na data ou fora da cobertura. Ficam de fora","Unpriced on this date or unsupported. Excluded")+' · '+esc(lote.fora.sort().join(", "))+'</p>':"")+
            lote.aceitos.map(x=>`<label class="b3-escolha"><input type="checkbox" checked>
              <b>${esc(x.ticker)}</b> ${x.quantidade} × ${brl(x.preco)} <strong>${brl(x.quantidade*x.preco)}</strong></label>`).join("");
          if(!lote.aceitos.length)return;
          const caixas=Array.from(status.querySelectorAll("input"));
          const resumo=document.createElement("p"),ok=document.createElement("button"),cancelar=document.createElement("button");
          ok.type=cancelar.type="button";ok.className="botao";cancelar.className="link";
          cancelar.textContent=L("Cancelar","Cancel");
          cancelar.onclick=()=>destino.closest("section").querySelector("form").reset();
          const acoes=document.createElement("div");acoes.className="cart-atalhos";acoes.append(ok,cancelar);
          status.append(resumo,acoes);
          const escolha=()=>lote.aceitos.filter((_,i)=>caixas[i].checked);
          function contar(){
            const marcadas=escolha();
            resumo.textContent=L("Saldo inicial neste navegador","Opening balance on this device")+" · "+
              brl(marcadas.reduce((a,x)=>a+x.quantidade*x.preco,0))+" · "+(itens.length-marcadas.length)+L(" fora da posição"," excluded");
            ok.textContent=L("Aprovar saldo inicial","Approve opening balance")+" ("+marcadas.length+")";
            ok.disabled=!marcadas.length;
          }
          caixas.forEach(b=>b.onchange=contar);
          contar();
          ok.onclick=()=>gravar({...base,foto:{dia,itens:escolha().map(x=>[x.ticker,x.quantidade])}},status,
            L("Posição inicial salva neste navegador. Nenhuma compra foi criada.","Opening balance saved locally. No purchases created."));
        });
      };
    }
    const anuais=base.anuais||{};
    const salvarAnual=(valores,status,msg,ano)=>gravar({...base,anuais:valores,anoExibido:ano},status,msg);
    op.anoExibido=Object.hasOwn(anuais,base.anoExibido)?base.anoExibido:Object.keys(anuais).sort().at(-1);
    op.anual={anuais,hoje,gravar:salvarAnual};
    op.temAnual=Object.keys(anuais).length>0;
    if(op.temAnual&&area!=="movimentacoes")window.RealTermsConsolidado.painel(c,op,anuais,salvarAnual);
    if(foto){
      painel.className="cartao";
      painel.innerHTML='<h2>'+L("Posição inicial da B3","B3 opening balance")+' · '+X.data(foto.dia)+'</h2><p>'+local+'</p><p class="des-cobertura">'+
        L("Acompanhamento separado dos lançamentos. Usa as quantidades do extrato, eventos e proventos disponíveis. Não inclui negociações posteriores nem apura custo fiscal.","Tracked separately from trades. Uses snapshot quantities and available events and payouts. Later trades and tax cost are excluded.")+'</p><div class="saldo-dados" role="status"></div><div class="saldo-curva"></div><button type="button" class="link">'+L("Remover posição inicial","Remove opening balance")+'</button>';
      const saida=painel.querySelector(".saldo-dados"),remover=painel.querySelector("button");
      remover.onclick=()=>{if(confirm(L("Remover a posição inicial deste navegador? Os lançamentos serão mantidos.","Remove the local opening balance? Trades will remain.")))gravar({...base,foto:null},saida);};
      saida.textContent=L("Atualizando posições…","Updating holdings…");
      preparar(foto.dia,foto.itens,conhecidos,carregar).then(lote=>{
        if(!vigente()) return;
        if(lote.fora.length){saida.textContent=L("Saldo suspenso por falta de dados de ","Balance unavailable. Missing data for ")+lote.fora.join(", ");return;}
        const r=calcular(lote,I,usd);
        if(!r)throw Error();
        const d=r.diaria,fim=d.datas.at(-1);
        const pos=r.carteira.posicoes.sort((a,b)=>b.valor-a.valor);
        const faltas=pos.filter(p=>p.dataPreco<fim||p.dataPreco<op.fim||lote.series[p.t].catalogo);
        op.mostrarSaldo(d,!!faltas.length);
        saida.innerHTML='<h3>'+din(d.valor.at(-1))+' · '+X.data(fim)+'</h3>'+
          (faltas.length?'<p class="des-cobertura">'+L("Preço defasado ou cobertura parcial","Stale price or partial coverage")+' · '+esc(faltas.map(p=>p.t).join(", "))+'</p>':"")+
          '<div class="tabela-wrap"><table><thead><tr><th>'+L("Ativo","Asset")+'</th><th>'+L("Quantidade atual","Units now")+'</th><th>'+L("Valor","Value")+'</th><th>'+L("Peso","Weight")+'</th><th>'+L("Variação desde a posição inicial","Change since opening balance")+'</th></tr></thead><tbody>'+
          pos.map(p=>'<tr><td>'+esc(p.t)+'</td><td>'+new Intl.NumberFormat(X.locale(),{maximumFractionDigits:6}).format(p.qtd)+'</td><td>'+din(p.valor)+'</td><td>'+X.pct(p.peso,1)+'</td><td>'+ganho(p.valor,p.custo,din)+'</td></tr>').join("")+'</tbody></table></div>';
        if(area==="inicio"||area==="desempenho")curva(painel.querySelector(".saldo-curva"),d);
      }).catch(()=>{saida.textContent=L("Dados insuficientes. Confira a moeda e as datas.","Insufficient data. Check currency and dates.");});
    }
    if(area==="desempenho"&&bens.length){
      op.temBens=true;
      const quadro=document.createElement("section");
      quadro.className="cartao";
      c.append(quadro);
      const linhas=bens.slice().sort((a,b)=>b.valor-a.valor).map(x=>
        '<tr><th scope="row">'+esc(x.nome)+'</th><td>'+L(...classes[x.grupo])+'</td><td>'+X.data(x.dia)+'</td><td class="num">'+
        (x.aplicado?brl(x.aplicado):"–")+'</td><td class="num">'+brl(x.valor)+'</td><td class="num">'+ganho(x.valor,x.aplicado,brl)+'</td></tr>').join("");
      quadro.innerHTML='<h2>'+L("Valorização dos saldos manuais","Gain on manual balances")+'</h2><p class="mudo">'+
        L("Valores em reais. Cada saldo usa a data informada em Ativos.","Amounts in BRL. Each balance uses the date entered in Holdings.")+'</p>'+
        '<div class="tabela-wrap"><table><thead><tr>'+
        [["Ativo","Asset"],["Classe","Class"],["Data do saldo","As of"],["Custo","Cost"],["Saldo","Balance"],["Valorização","Gain"]]
          .map(k=>'<th scope="col">'+L(...k)+'</th>').join("")+
        '</tr></thead><tbody>'+linhas+'</tbody></table></div>';
    }
    if(!["inicio","ativos"].includes(area))return;
    const manual=document.createElement("section");
    manual.className="cartao";
    c.append(manual);
    const soma=bens.reduce((a,x)=>a+x.valor,0);
    const prazo=x=>x.fim?(Date.parse(x.fim)-Date.parse(hoje))/86400000:Infinity;
    const alertas=bens.filter(x=>prazo(x)<=30||Date.parse(hoje)-Date.parse(x.dia)>30*86400000);
    const resumo=L("Outros saldos em reais","Other balances in BRL")+(bens.length?" · "+brl(soma):"");
    manual.innerHTML=(alertas.length?'<p class="des-cobertura">'+L("Revisar vencimentos ou saldos há mais de 30 dias sem atualizar","Review maturities or balances older than 30 days")+' · '+esc(alertas.map(x=>x.nome).join(", "))+'</p>':"")+
      '<details '+(area==="ativos"?"open":"")+'><summary>'+resumo+'</summary><p>'+local+' '+L("Valores manuais separados do desempenho e das posições cotadas. Evite repetir ativos.","Manual values stay separate from performance and quoted holdings. Avoid duplicates.")+'</p>'+
      bens.map((x,i)=>({...x,i})).sort((a,b)=>b.valor-a.valor).map(x=>'<p><strong>'+esc(x.nome)+'</strong> · '+L(...classes[x.grupo])+' · '+brl(x.valor)+' · '+X.data(x.dia)+(x.aplicado?' · '+ganho(x.valor,x.aplicado,brl):"")+(x.fim?' · '+L("Vencimento","Maturity")+' '+X.data(x.fim):'')+
      ' <button class="link" data-alterar="'+x.i+'">'+L("Atualizar","Update")+'</button> <button class="link" data-remover="'+x.i+'">'+L("Remover","Remove")+'</button></p>').join("")+
      '<form class="cx-form"><label>'+L("Classe","Class")+'<select name="grupo">'+classes.map((x,i)=>'<option value="'+i+'">'+L(...x)+'</option>').join("")+'</select></label>'+
      '<label>'+L("Nome","Name")+'<input name="nome" maxlength="70" required></label><label>'+L("Saldo (R$)","Balance (BRL)")+'<input name="valor" type="number" min="0.01" step="0.01" required></label>'+
      '<label>'+L("Custo de aquisição (R$, opcional)","Acquisition cost (BRL, optional)")+'<input name="aplicado" type="number" min="0.01" step="0.01"></label>'+
      '<label>'+L("Data do saldo","As of")+'<input name="dia" type="date" required max="'+hoje+'" value="'+hoje+'"></label>'+
      '<label>'+L("Vencimento opcional","Optional maturity")+'<input name="fim" type="date"></label><button class="botao">'+L("Adicionar saldo","Add balance")+'</button></form>'+
      (meta?'<p>'+L("Meta dos saldos manuais","Manual balances goal")+' · '+brl(meta)+' · '+X.pct(soma/meta,1)+'</p>':"")+
      '<form class="cx-form"><label>'+L("Meta para saldos manuais (R$)","Goal for manual balances (BRL)")+'<input type="number" step="0.01" min="0.01" value="'+(meta||"")+'"></label><button class="botao sec">'+L("Salvar meta","Save goal")+'</button></form><p role="status"></p></details>';
    const [form,alvo]=manual.querySelectorAll("form"),status=manual.querySelector("[role=status]");
    let idx=-1;
    manual.querySelectorAll("[data-remover]").forEach(b=>b.onclick=()=>{
      if(confirm(L("Remover este saldo?","Remove this balance?")))gravar({...base,bens:bens.filter((_,i)=>i!==+b.dataset.remover)},status);
    });
    manual.querySelectorAll("[data-alterar]").forEach(b=>b.onclick=()=>{
      idx=+b.dataset.alterar;
      for(const k of ["grupo","nome","dia","valor","aplicado","fim"])form.elements[k].value=bens[idx][k]|| (k==="grupo"?0:"");
      form.querySelector("button").textContent=L("Salvar alteração","Save changes");
      form.elements.valor.focus();
    });
    form.onsubmit=e=>{
      e.preventDefault();
      const x=Object.fromEntries(new FormData(form));
      x.nome=x.nome.trim();x.valor=+x.valor;x.grupo=+x.grupo;
      if(x.aplicado)x.aplicado=+x.aplicado;else delete x.aplicado;
      if(!x.nome||bens.some((y,i)=>i!==idx&&y.grupo===x.grupo&&y.nome.toLowerCase()===x.nome.toLowerCase())){
        status.textContent=L("Use um nome único nesta classe.","Use a unique name in this class.");return;
      }
      const novos=bens.slice();novos[idx<0?novos.length:idx]=x;
      gravar({...base,bens:novos},status);
    };
    alvo.onsubmit=e=>{e.preventDefault();gravar({...base,meta:+alvo.elements[0].value||null},status);};
  }
  window.RealTermsPatrimonio={preparar,conferir,calcular,montar};
})();
