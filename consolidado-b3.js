/* Posição por data e consolidado anual da B3. Valores em centavos.
 * Os saldos não geram operações nem datas de pagamento. */
(function(){
  "use strict";
  const B=window.RealTermsExcel;
  const classes={
    acoes:["Ações","Stocks"],etf:["ETFs","ETFs"],bdr:["BDRs","BDRs"],fiagro:["Fiagros","Fiagros"],
    fii:["FIIs","Real estate funds"],fundos:["Fundos","Funds"],
    fixa:["Renda fixa","Fixed income"],tesouro:["Tesouro Direto","Brazilian Treasury"],
    proventos:["Proventos recebidos","Payouts received"]
  };
  const exigir=(ok,erro="anual")=>{if(!ok)throw Error(erro);};
  function classe(nome){
    const n=B.norm(nome).replace(/^posicao\s*[-–]\s*/,"");
    if(n==="renda fixa")return "fixa";
    if(n==="tesouro direto")return "tesouro";
    if(n==="proventos recebidos")return "proventos";
    if(!B.abaCustodia(nome))return null;
    if(/^ac/.test(n))return "acoes";
    for(const k of ["etf","fiagro","fii","bdr"])if(n.startsWith(k))return k;
    return "fundos";
  }
  function reconhecer(nomes,arquivo){
    // A exportação comum de Posição também pode conter renda fixa e Tesouro.
    const grupos=nomes.map(classe);
    return grupos.includes("proventos")||
      (/consolidado[-_ ]+anual/.test(B.norm(arquivo))&&grupos.some(Boolean));
  }
  const vazio=v=>["","-","–","—"].includes(B.norm(v));
  function dinheiro(v){
    if(vazio(v))return null;
    const n=B.numero(v);
    exigir(n>=0&&n<=1e13,"valor");
    return Math.round((n+Number.EPSILON)*100);
  }
  const somar=(a,k="valor")=>a.reduce((s,x)=>s+(x[k]??0),0);
  function lerAba(g,linhas,foto){
    const regs=linhas.map(([,r])=>r).filter(r=>r.some(v=>B.norm(v)));
    if(!regs.length)return [];
    const i=regs.slice(0,21).findIndex(r=>r.some(v=>B.norm(v)==="produto"));
    exigir(i>=0);
    const cab=regs[i].map(B.norm);
    const coluna=k=>{
      const j=cab.indexOf(k);
      exigir(j<0||j===cab.lastIndexOf(k),"ambiguo");
      return j;
    };
    const rf=g==="fixa",td=g==="tesouro",pag=g==="proventos";
    const refs=foto?cab.filter(k=>B.referencias.includes(k)):[];
    exigir(refs.length<=1,"ambiguo");
    const campos=rf?["valor atualizado mtm","valor atualizado curva","valor atualizado fechamento"]:[pag?"valor liquido":"valor atualizado"];
    const valores=campos.map(coluna);
    exigir(valores.some(j=>j>=0));
    const totais=new Map(),itens=[],vistos=new Set();
    for(let n=i+1;n<regs.length;n++){
      const r=regs[n],get=k=>r[coluna(k)];
      const texto=k=>vazio(get(k))?"":String(get(k)).trim();
      const data=k=>{
        if(!texto(k))return "";
        const d=B.data(get(k));exigir(d,"data");return d;
      };
      // O rodapé pode estar em duas linhas, inclusive com dois totais paralelos.
      if(r.some(v=>/^total( geral)?$/.test(B.norm(v)))&&(!texto("produto")||/^total( geral)?$/.test(B.norm(get("produto"))))){
        exigir(n>=regs.length-2);
        for(const j of valores)if(j>=0){
          const v=regs[n+1]?regs[n+1][j]:r[j];
          if(!vazio(v)&&!/^total( geral)?$/.test(B.norm(v)))totais.set(j,dinheiro(v));
        }
        if(regs[n+1])exigir(regs[n+1].every((v,k)=>vazio(v)||valores.includes(k)));
        break;
      }
      const produto=texto("produto");
      exigir(produto&&produto.length<=240);
      if(refs.length){
        const dia=data(refs[0]);
        exigir(dia&&(!foto.dia||foto.dia===dia),"data");
        foto.dia=dia;
      }
      let x={produto};
      if(pag){
        x.evento=texto("tipo de evento");
        exigir(x.evento);
        x.valor=dinheiro(get("valor liquido"));
      }else{
        x.qtd=B.numero(get("quantidade"));
        exigir(Number.isFinite(x.qtd)&&x.qtd>=0&&x.qtd<=1e12,"saldo");
        if(rf||td){
          x.indexador=texto("indexador");
          x.vencimento=data("vencimento");
          x.codigo=texto(td?"codigo isin":"codigo");
        }
        x.aplicado=dinheiro(get("valor aplicado"));
        if(rf){
          x.emissor=texto("emissor");
          x.emissao=data("data de emissao");
          x.mtm=dinheiro(get("valor atualizado mtm"));
          x.curva=dinheiro(get("valor atualizado curva"));
          x.fechamento=dinheiro(get("valor atualizado fechamento"));
          x.valor=x.mtm??x.curva??x.fechamento;
        }else{
          x.valor=dinheiro(get("valor atualizado"));
          if(td){
            x.bruto=dinheiro(get("valor bruto"));
            x.liquido=dinheiro(get("valor liquido"));
          }else{
            x.codigo=texto("codigo de negociacao").toUpperCase();
            exigir(/^[A-Z0-9]{4}\d{1,2}$/.test(x.codigo),"saldo");
            x.fechamento=dinheiro(get("preco de fechamento"));
          }
        }
      }
      exigir(Number.isSafeInteger(x.valor),"valor");
      // Conta e instituição só participam da conferência em memória.
      const chave=JSON.stringify([B.norm(get("instituicao")),B.norm(get("conta")),x]);
      exigir(!vistos.has(chave),"duplicada");
      vistos.add(chave);
      itens.push(x);
    }
    for(const [j,total] of totais){
      const campo=rf?["mtm","curva","fechamento"][valores.indexOf(j)]:"valor";
      // A B3 pode repetir o total da curva no fechamento sem preencher a coluna.
      if(campo==="fechamento"&&itens.every(x=>x.fechamento==null)&&totais.get(valores[1])===total)continue;
      exigir(somar(itens,campo)===total,"subtotal");
    }
    return itens.sort((a,b)=>b.valor-a.valor);
  }
  function extrair(abas,nome,foto){
    const grupos={},ignoradas=[];
    for(const aba of abas){
      const g=classe(aba.nome);
      if(!g){ignoradas.push(aba.nome);continue;}
      exigir(!aba.formula,"formula");
      const itens=lerAba(g,aba.linhas,foto);
      if(!itens.length){ignoradas.push(aba.nome);continue;}
      exigir(!grupos[g],"duplicada");
      grupos[g]=itens;
    }
    exigir(Object.keys(grupos).length);
    const ano=String(nome).match(/(?:^|\D)((?:19|20)\d{2})(?=\D|$)/g)?.at(-1)?.slice(-4)||"";
    return {grupos,ano,ignoradas};
  }
  function extrairPosicao(abas){
    const foto={saldos:new Map(),dia:null};
    const {grupos,ignoradas}=extrair(abas,"",foto);
    exigir(!grupos.proventos,"ambiguo");
    for(const aba of abas){
      if(!B.abaCustodia(aba.nome)||!grupos[classe(aba.nome)])continue;
      for(const [t,q] of B.posicoes(aba.linhas).saldos){
        exigir(!foto.saldos.has(t),"ambiguo");
        foto.saldos.set(t,q);
      }
    }
    totais(grupos);
    return {...foto,grupos,abas:Object.keys(grupos).length,ignoradas:ignoradas.length,omitidas:ignoradas};
  }
  function totais(grupos){
    const pos=Object.entries(grupos).filter(([k])=>k!=="proventos").flatMap(([,v])=>v);
    const patrimonio=somar(pos),renda=somar(grupos.proventos||[]);
    exigir(Number.isSafeInteger(patrimonio)&&Number.isSafeInteger(renda),"valor");
    return {patrimonio,renda,n:pos.length};
  }
  function variacao(valor,base){
    return base>0 ? {ganho:valor-base,pct:(valor-base)/base} : null;
  }
  function valorizacao(x){
    const base=x.aplicado>0 ? x.aplicado : x.custoManual;
    if(!(base>0))return null;
    return {base,...variacao(x.valor,base),
      liquida:x.liquido==null?null:variacao(x.liquido,base)};
  }
  function validar(anuais){
    exigir(anuais&&typeof anuais==="object"&&!Array.isArray(anuais));
    for(const [ano,grupos] of Object.entries(anuais)){
      exigir(/^(19|20)\d{2}$/.test(ano)&&Object.keys(grupos).length);
      for(const [g,itens] of Object.entries(grupos)){
        exigir(Object.hasOwn(classes,g)&&Array.isArray(itens)&&itens.length>0&&itens.length<=5000);
        for(const x of itens){
          exigir(typeof x.produto==="string"&&Number.isSafeInteger(x.valor)&&x.valor>=0);
          if(x.custoManual!=null)exigir(Number.isSafeInteger(x.custoManual)&&x.custoManual>0&&x.custoManual<=1e15);
          for(const k of ["vencimento","emissao"])if(x[k])exigir(window.RealTermsCarteira.dataValida(x[k]));
          for(const k of ["mtm","curva","bruto","liquido","aplicado","fechamento"])if(x[k]!=null)exigir(Number.isSafeInteger(x[k])&&x[k]>=0);
        }
      }
      totais(grupos);
    }
    return anuais;
  }
  function atualizar(anuais,ano,grupos){
    exigir(Object.keys(grupos).length);
    const anterior=anuais[ano]||{},novo={...anterior};
    // Preserva o custo preenchido quando a linha é idêntica e única nas duas versões.
    const chave=({custoManual,...linha})=>JSON.stringify(
      Object.entries(linha).filter(([,v])=>v!=null).sort(([a],[b])=>a.localeCompare(b))
    );
    for(const [g,itens] of Object.entries(grupos)){
      if(!anterior[g]?.some(x=>x.custoManual)){
        novo[g]=itens;
        continue;
      }
      const custos=new Map(),contagem=new Map();
      for(const x of anterior[g]){
        const k=chave(x);
        custos.set(k,custos.has(k)?null:x.custoManual);
      }
      const chaves=itens.map(chave);
      for(const k of chaves)contagem.set(k,(contagem.get(k)||0)+1);
      novo[g]=itens.map((x,i)=>{
        const k=chaves[i],custo=custos.get(k);
        return custo&&contagem.get(k)===1?{...x,custoManual:custo}:x;
      });
    }
    return validar({...anuais,[ano]:novo});
  }
  const ordem=grupos=>Object.keys(grupos).sort((a,b)=>
    Number(a==="proventos")-Number(b==="proventos")||somar(grupos[b])-somar(grupos[a]));
  function interfaceAnual(X,datas){
    const {L,esc}=X;
    const nome=g=>L(...classes[g]);
    const moeda=v=>v==null?"–":"R$ "+X.nf(2).format(v/100);
    const qtd=new Intl.NumberFormat(X.locale(),{maximumFractionDigits:8});
    const sinal=v=>(v>0?"+":v<0?"−":"")+moeda(Math.abs(v));
    const semCusto=L("Custo de aquisição pendente","Acquisition cost needed");
    function ganho(r){
      if(!r)return "–";
      return '<span class="'+(r.ganho>0?"pos":r.ganho<0?"neg":"")+'">'+sinal(r.ganho)+' · '+
        (r.pct>0?"+":"")+X.pct(r.pct,2)+'</span>';
    }
    function resumo(grupos){
      const t=totais(grupos);
      return '<div class="b3-resumo"><span>'+(datas?L("Posições selecionadas","Selected holdings"):L("Patrimônio no relatório","Statement holdings"))+
        ' ('+t.n+')<b>'+moeda(t.patrimonio)+'</b></span>'+(datas?"":'<span>'+L("Proventos líquidos no ano","Net annual payouts")+
        ' ('+(grupos.proventos?.length||0)+')<b>'+moeda(t.renda)+'</b></span>')+'</div>';
    }
    function linha(x,g){
      const p=g==="proventos",rf=g==="fixa",td=g==="tesouro";
      const detalhes=[x.emissor,x.indexador,x.evento,x.emissao&&L("Emissão ","Issued ")+X.data(x.emissao),
        x.vencimento&&L("Vencimento ","Maturity ")+X.data(x.vencimento)];
      if(!p)detalhes.push(L("Quantidade ","Quantity ")+qtd.format(x.qtd));
      if(td)detalhes.push(L("Aplicado ","Invested ")+moeda(x.aplicado),L("Bruto ","Gross ")+moeda(x.bruto),L("Líquido ","Net ")+moeda(x.liquido));
      if(rf)detalhes.push("MTM "+moeda(x.mtm),L("Curva ","Accrual ")+moeda(x.curva));
      if(x.fechamento!=null)detalhes.push(L("Fechamento ","Close ")+moeda(x.fechamento));
      const r=p?null:valorizacao(x);
      const criterio=rf?(x.mtm!=null?"MTM":x.curva!=null?L("Curva","Accrual"):L("Fechamento","Close")):p?L("Líquido","Net"):L("Atualizado","Statement value");
      return '<li><div><b>'+esc([x.codigo,x.produto].filter(Boolean).join(" · "))+'</b><small>'+
        esc(detalhes.filter(Boolean).join(" · "))+'</small></div><div><strong>'+moeda(x.valor)+'</strong><small>'+criterio+'</small>'+
        (p?"":'<small>'+ (r?ganho(r):semCusto)+'</small>')+'</div></li>';
    }
    function lista(grupos,revisao){
      const t=totais(grupos);
      return ordem(grupos).map(g=>{
        const itens=grupos[g],valor=somar(itens);
        const peso=g!=="proventos"&&t.patrimonio?X.pct(valor/t.patrimonio,1):"";
        return '<div class="anual-grupo">'+(revisao?'<label><input type="checkbox" checked value="'+g+'"> '+L("Incluir ","Include ")+nome(g)+'</label>':"")+
          '<details><summary>'+(revisao?L("Ver itens","View items"):nome(g))+' ('+itens.length+')'+(datas?.[g]?" · "+X.data(datas[g].dia):"")+
          '<strong>'+(!revisao&&!datas&&peso?peso+" · ":"")+moeda(valor)+'</strong></summary><ul>'+
          itens.map(x=>linha(x,g)).join("")+'</ul></details></div>';
      }).join("");
    }
    const posicoes=grupos=>Object.entries(grupos).filter(([g])=>g!=="proventos").flatMap(([g,itens])=>
      itens.map((x,i)=>({g,i,x,r:valorizacao(x)})));
    function editor(grupos){
      const editaveis=posicoes(grupos).filter(({x})=>!(x.aplicado>0));
      if(!editaveis.length)return "";
      const campos=editaveis.map(({g,i,x})=>'<label><span>'+esc([nome(g),x.produto,x.codigo,x.emissor].filter(Boolean).join(" · "))+
        ' <small>· '+L("Saldo ","Holding ")+moeda(x.valor)+'</small></span><input type="number" min="0.01" max="10000000000000" step="0.01" inputmode="decimal"'+
        ' data-classe="'+g+'" data-posicao="'+i+'" value="'+(x.custoManual?x.custoManual/100:"")+'"></label>').join("");
      return '<details class="anual-custos"><summary>'+L("Informar custos de aquisição","Enter acquisition costs")+'</summary><p>'+
        L("Informe em reais o custo total das unidades de cada posição no encerramento do ano. Deixe em branco se o custo for desconhecido.",
        "Enter the total BRL cost of the units held at year-end. Leave blank when the cost is unknown.")+'</p>'+
        '<form>'+campos+'<button class="botao">'+L("Salvar custos","Save costs")+'</button><p role="status"></p></form></details>';
    }
    const criterio=L("Somamos os valores atualizados das posições. Na renda fixa usamos o primeiro valor disponível entre mercado (MTM), curva e fechamento. Proventos ficam à parte, sem criar pagamentos ou compras.",
      "Holdings use statement values. Fixed income uses the first available value from market (MTM), accrual and close. Payouts are separate. No payments or trades are created.");
    return {nome,resumo,lista,criterio,editor};
  }

  function listarPosicoes(X,posicoes){
    const grupos=Object.fromEntries(Object.entries(posicoes).map(([g,p])=>[g,p.xs]));
    return interfaceAnual(X,posicoes).lista(grupos,false);
  }
  function atualizarPosicao(posicoes,dia,grupos){
    exigir(window.RealTermsCarteira.dataValida(dia),"data");
    const novo={...posicoes};
    for(const [g,xs] of Object.entries(grupos)){
      exigir(!novo[g]||novo[g].dia<=dia,"data");
      novo[g]={dia,xs};
    }
    return novo;
  }
  function revisar(c,op,dados){
    const {X,anuais,hoje,gravar,limparArquivo,vigente}=op,{L,esc}=X;
    const posicao=Object.hasOwn(dados,"dia");
    const {nome,resumo,lista,criterio}=interfaceAnual(X,posicao?{}:null);
    const {grupos,ano}=dados,ignoradas=dados.omitidas||dados.ignoradas;
    const referencia=posicao?
      L("Data da posição","Holdings date")+' <input type="date" min="1990-01-01" max="'+hoje+'" required'+(dados.dia?' value="'+dados.dia+'" readonly':"")+'>':
      L("Ano do relatório","Statement year")+' <input type="number" min="1900" max="'+hoje.slice(0,4)+'" step="1" required value="'+ano+'">';
    c.hidden=false;
    c.innerHTML=`<h3 tabindex="-1">${posicao?L("Revise a posição da B3","Review B3 holdings"):L("Revise o consolidado anual","Review annual statement")}</h3>
      <p>${Object.keys(grupos).length} ${L("abas reconhecidas. Marque as classes que deseja guardar e abra os itens para conferir.","sheets recognized. Select the classes to save and expand them to review.")}</p>
      ${ignoradas.length?'<p class="des-cobertura">'+L("Abas vazias ou não reconhecidas","Empty or unsupported sheets")+' · '+esc(ignoradas.join(", "))+'</p>':""}
      <label>${referencia}</label>
      <p class="mudo">${criterio}</p>
      <div class="anual-lista">${lista(grupos,true)}</div>
      <div class="anual-aprovar" aria-live="polite"></div>
      <p>${L("Salvo neste navegador e usado para conferir e completar as posições da carteira.","Saved on this browser and used to reconcile and complete your holdings.")}</p>
      <div class="cart-atalhos"><button class="botao" type="button" data-aprovar></button>
        <button type="button" class="botao sec" data-sair>${L("Cancelar","Cancel")}</button></div>
      <p role="status"></p>`;
    const campo=c.querySelector("input"),botao=c.querySelector("[data-aprovar]");
    const marcados=()=>Object.fromEntries(Array.from(c.querySelectorAll("input:checked"),b=>[b.value,grupos[b.value]]));
    function contar(){
      const selecao=marcados(),n=Object.keys(selecao).length;
      if(posicao){
        const dia=campo.value;
        const valido=window.RealTermsCarteira.dataValida(dia)&&dia>="1990-01-01"&&dia<=hoje&&(!dados.dia||dados.dia===dia);
        const repetidos=Object.keys(selecao).filter(g=>op.posicoes[g]);
        const recentes=Object.keys(selecao).filter(g=>op.posicoes[g]?.dia>dia||
          Object.entries(anuais).some(([ano,classes])=>classes[g]&&ano+"-12-31">dia));
        let aviso="";
        if(!valido)aviso=L("Informe a data de referência do relatório. A data não pode ser futura.","Enter the statement date. Future dates are unavailable.");
        else if(recentes.length)aviso=L("Desmarque as classes que já têm extrato mais recente","Uncheck classes with newer statements")+" · "+recentes.map(nome).join(", ");
        else if(repetidos.length)aviso=L("A aprovação substituirá as posições salvas destas classes","Approval will replace saved holdings in these classes")+" · "+repetidos.map(nome).join(", ");
        let conferir="";
        if(valido&&dia<=op.fim&&op.lista.length&&dados.saldos.size){
          const codigos=new Set(Object.entries(selecao).filter(([g])=>g!=="fixa"&&g!=="tesouro")
            .flatMap(([,xs])=>xs.map(x=>window.RealTermsCarteira.codigoAtual(x.codigo))));
          const divergencias=B.comparar(dados,dia,op.lista,op.series,op.conhecidos,op.fim)
            .filter(x=>codigos.has(x.t)&&x.estado==="diverge").map(x=>x.t);
          if(divergencias.length)conferir='<p class="des-cobertura">'+L("Quantidades diferentes dos lançamentos. A carteira usará a posição da B3 nessa data.","Quantities differ from trades. The portfolio will use the B3 holdings on that date.")+" · "+esc(divergencias.join(", "))+'</p>';
        }
        c.querySelector(".anual-aprovar").innerHTML=resumo(selecao)+(aviso?'<p class="des-cobertura">'+esc(aviso)+'</p>':"")+conferir;
        botao.textContent=L("Aprovar posição","Approve holdings");
        botao.disabled=!valido||!n||!!recentes.length;
        return;
      }
      const valido=campo.validity.valid&&/^\d{4}$/.test(campo.value);
      const anterior=anuais[campo.value]||{};
      const repetidos=Object.keys(selecao).filter(g=>anterior[g]);
      const final={...anterior,...selecao};
      const aviso=repetidos.length?'<p class="des-cobertura">'+L("Ao aprovar, estas classes substituirão as já salvas no mesmo ano","Approval will replace these classes already saved for this year")+' · '+repetidos.map(nome).join(", ")+'</p>':"";
      c.querySelector(".anual-aprovar").innerHTML=aviso+
        (Object.keys(anterior).length?'<p>'+L("Resultado após aprovação, mantendo as outras classes já salvas.","After approval, including other previously saved classes.")+'</p>':"")+
        resumo(final)+(!valido?'<p>'+L("Informe o ano do relatório.","Enter the statement year.")+'</p>':"");
      botao.disabled=!valido||!n;
      botao.textContent=L("Aprovar consolidado","Approve statement")+" ("+n+")";
    }
    c.oninput=contar;
    contar();
    function fechar(){
      c.oninput=null;c.hidden=true;c.replaceChildren();limparArquivo();
      document.getElementById("cart-csv").focus();
    }
    c.querySelector("[data-sair]").onclick=fechar;
    botao.onclick=()=>{
      contar();
      if(!vigente()||botao.disabled)return;
      const status=c.querySelector("[role=status]");
      try{
        if(posicao)gravar(atualizarPosicao(op.posicoes,campo.value,marcados()),status,L("Posição salva neste navegador","Holdings saved in this browser")+" · "+X.data(campo.value));
        else gravar(atualizar(anuais,campo.value,marcados()),status,L("Consolidado salvo neste navegador","Statement saved in this browser")+" · "+campo.value,campo.value);
      }catch{status.textContent=L("Reabra o relatório e confira os valores.","Reopen the report and check amounts.");}
    };
    c.querySelector("h3").focus({preventScroll:true});
    const topo=document.querySelector(".topo");
    if(topo)c.style.scrollMarginTop=(topo.offsetHeight+16)+"px";
    c.scrollIntoView({block:"start"});
  }

  function painel(c,op,anuais,gravar){
    const {X,lista,area,fotoSalva}=op,{L}=X;
    const anos=Object.keys(anuais).sort().reverse();
    if(!anos.length)return;
    const {lista:itens,criterio,editor}=interfaceAnual(X);
    const quadro=document.createElement("section");
    quadro.className="anual-b3";
    c.append(quadro);
    quadro.innerHTML=`<div class="cart-titulo"><h3>${L("Relatórios anuais da B3","B3 annual statements")}</h3>
      <label>${L("Ano","Year")} <select>${anos.map(a=>"<option>"+a+"</option>").join("")}</select></label></div>
      <div data-anual></div><p role="status"></p>`;
    const seletor=quadro.querySelector("select"),corpo=quadro.querySelector("[data-anual]");
    seletor.value=op.anoExibido;
    function mostrar(){
      const ano=seletor.value,grupos=anuais[ano];
      const saldos=new Map();
      for(const [g,linhas] of Object.entries(grupos))if(!["tesouro","fixa","proventos"].includes(g))
        for(const x of linhas){
          const t=window.RealTermsCarteira.codigoAtual(x.codigo);
          saldos.set(t,(saldos.get(t)||0)+x.qtd);
        }
      corpo.innerHTML=editor(grupos)+'<details><summary>'+L("Conferir itens do relatório","Review statement holdings")+'</summary>'+
        '<div class="anual-lista">'+itens(grupos,false)+'</div><p class="mudo">'+criterio+'</p></details>'+
        '<div class="cart-atalhos">'+(saldos.size&&area==="ativos"?'<button class="link" data-bolsa>'+(!lista.length&&!fotoSalva?L("Criar posição inicial dos ativos de bolsa","Start tracking exchange holdings"):L("Conferir ativos de bolsa","Check exchange holdings"))+'</button>':"")+
        '<button class="link perigo" data-remover-ano>'+L("Remover relatório","Remove statement")+" "+ano+'</button></div><div data-conferir hidden></div>';
      const formulario=corpo.querySelector(".anual-custos form");
      if(formulario)formulario.onsubmit=e=>{
        e.preventDefault();
        const novo=Object.fromEntries(Object.entries(grupos).map(([g,itens])=>[g,itens.map(x=>({...x}))]));
        for(const campo of formulario.querySelectorAll("input")){
          const x=novo[campo.dataset.classe][Number(campo.dataset.posicao)];
          if(campo.value)x.custoManual=dinheiro(campo.valueAsNumber);
          else delete x.custoManual;
        }
        gravar({...anuais,[ano]:novo},formulario.querySelector("[role=status]"),L("Custos salvos.","Costs saved."),ano);
      };
      const bolsa=corpo.querySelector("[data-bolsa]");
      if(bolsa)bolsa.onclick=()=>{
        const lugar=corpo.querySelector("[data-conferir]");
        B.montar(lugar,op,{saldos,dia:null,abas:Object.keys(grupos).filter(g=>!["tesouro","fixa","proventos"].includes(g)).length,ignoradas:0});
        lugar.scrollIntoView({block:"center"});
      };
      const remover=corpo.querySelector("[data-remover-ano]");
      remover.onclick=()=>{
        if(!remover.dataset.confirmar){
          remover.dataset.confirmar="1";
          remover.textContent=L("Confirmar remoção de ","Confirm removal of ")+ano;
          return;
        }
        const novo={...anuais};delete novo[ano];
        gravar(novo,quadro.querySelector("[role=status]"),L("Relatório removido.","Statement removed."));
      };
    }
    seletor.onchange=mostrar;mostrar();
  }
  window.RealTermsConsolidado={classe,reconhecer,extrair,extrairPosicao,totais,variacao,valorizacao,validar,atualizar,atualizarPosicao,listarPosicoes,revisar,painel};
})();
