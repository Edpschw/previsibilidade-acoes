/* Prévia e reversão em memória. O CSV exportado e o banco mantêm o formato original. */
(function () {
  "use strict";
  const assinatura = x => JSON.stringify([x.ticker,x.tipo,x.data,+x.quantidade,+x.preco,+(x.custos||0)]);
  const retrato = lista => JSON.stringify(lista.map(x => JSON.stringify([x.id,assinatura(x)])).sort());

  // A validação reaproveita os eventos de desdobramento e os vencimentos da carteira.
  function prever(itens, anteriores, series, aceitas, validar, limite, omitidas=new Set(), reconciliar) {
    // Um mesmo negócio reimportado do Excel pode ter recebido custos na primeira prévia.
    const identidade=itens[0]?.excel ? x=>assinatura({...x,custos:0}) : assinatura;
    const vistos = new Set(anteriores.map(identidade)), grupos = new Map(), C = window.RealTermsCarteira;
    const linhas = itens.map(({linha,x,falha,pendente,original}) => {
      const problema=falha || validar(x) || (!series[x.ticker] ? "historico" : series[x.ticker].catalogo&&!series[x.ticker].datas.includes(x.data) ? "serieExtra" : "");
      const chave = identidade(x), repetida = !problema && vistos.has(chave);
      const omitida=omitidas.has(linha);
      const conferir=pendente && !omitida && !problema && (!repetida || aceitas.has(linha));
      const erro=problema || (conferir && x.custos==null ? "ausente" : "");
      if (!erro) vistos.add(chave);
      const l = {linha,x,original,erro,repetida,omitida,pendente:conferir,selecionada:!omitida && !erro && (!repetida || aceitas.has(linha))};
      if (l.selecionada) {
        if (!grupos.has(x.ticker)) grupos.set(x.ticker, []);
        grupos.get(x.ticker).push(l);
      }
      return l;
    });
    let conflito = false;
    grupos.forEach((grupo,tk) => {
      const salvos = anteriores.filter(x => x.ticker === tk);
      const novas = new Map(grupo.map(l => ["linha-"+l.linha,l]));
      const lista = salvos.concat(Array.from(novas, ([id,l]) => ({...l.x,id,criado_em:"9999"})));
      const posicao = series[tk].titulo ? C.posicaoTitulo : C.posicao;
      const dia=grupo.map(l=>l.x.data).sort().at(-1);
      const saldo=reconciliar?.(tk,series[tk],lista,dia);
      const p = posicao(series[tk], saldo||lista, {recusarExcesso:true});
      p.avisos.forEach(a => {
        if (a.tipo !== "venda_maior" && a.tipo !== "depois_do_vencimento") return;
        const l = novas.get(a.id);
        if (!l) conflito = true;
        else { l.erro = a.tipo; l.selecionada = false; }
      });
    });
    const bons = C.ordenar(linhas.filter(l => l.selecionada).map(l => l.x));
    return {linhas,bons,conflito,excesso:anteriores.length + bons.length > limite};
  }

  // Bloqueia duas confirmações concorrentes na mesma origem e relê antes de alterar.
  async function alterar(api, antes, vigente, acao) {
    const executar = async () => {
      const atuais = await api.listar();
      if (!vigente() || retrato(atuais) !== antes) throw new Error("alterada");
      return acao(atuais);
    };
    return window.navigator?.locks ? window.navigator.locks.request("realterms-carteira-importar", executar) : executar();
  }

  // Confere o resultado antes de repetir uma solicitação sem resposta.
  async function reverter(api,lote,vigente) {
    return alterar(api,lote.depois,vigente,async atuais => {
      const ids = new Set(lote.ids);
      const semLote = atuais.filter(x => !ids.has(x.id));
      if (!ids.size || atuais.length-semLote.length !== lote.ids.length) throw new Error("alterada");
      for (let tentativa=0; tentativa<2; tentativa++) {
        if (!vigente()) throw new Error("alterada");
        try {
          await api.apagarLote(lote.ids,atuais);
          return;
        } catch (e) {
          const agora = retrato(await api.listar());
          if (!vigente()) throw new Error("alterada");
          if (agora === retrato(semLote)) return;
          if (agora !== lote.depois || e.message === "alterada") throw new Error("alterada");
          if (tentativa || e.code) throw e;
        }
      }
    });
  }

  let ultimo = null, sequencia = 0;
  const limpar = () => { ultimo = null; };
  function ligar(op) {
    const {X,area,api,anterior,destino,validar,carregar,erros,limite,vigente,finalizar} = op;
    const {L,esc} = X, antes = retrato(anterior);
    const entrada = op.entrada;
    if (ultimo && (ultimo.destino !== destino || ultimo.depois !== antes)) limpar();
    const qtd = n => n + (n === 1 ? L(" lançamento"," entry") : L(" lançamentos"," entries"));
    const numero = new Intl.NumberFormat(X.locale(),{maximumFractionDigits:6});
    const preco = new Intl.NumberFormat(X.locale(),{minimumFractionDigits:2,maximumFractionDigits:6});
    let ocupado = false, pedido = 0;
    const rotulo = destino === "local" ? L("este navegador","this browser") : L("sua conta","your account");
    const conflito = L("A carteira mudou. Confira os lançamentos e refaça a prévia.","Portfolio changed. Check your entries and preview again.");
    const avisos = {...erros,
      mercado:L("Somente à vista ou fracionário","Spot or odd lot trades only"),
      total:L("Valor difere de quantidade × preço","Value differs from quantity × price"),
      ausente:L("Confira o custo","Check fees"),
      historico:L("Histórico indisponível. Tente novamente.","History unavailable. Try again."),
      venda_maior:L("Venda acima do saldo","Sale exceeds holdings"),
      depois_do_vencimento:erros.vencido};
    const focar = () => {
      area.hidden = false;
      area.focus({preventScroll:true});
      area.scrollIntoView({block:"start"});
    };
    function falha(e) {
      ultimo = null;
      finalizar(e.message === "alterada" ? conflito : L(
        "Operação interrompida. Confira os lançamentos após reconectar e refaça a prévia. Parte do lote pode ter sido processada.",
        "Interrupted. Reconnect, check your entries and preview again. Part of the batch may have been processed."), "erro");
    }
    function fechar() {
      ++pedido;
      area.hidden = true;
      area.replaceChildren();
      if (ultimo && ultimo.destino === destino && ultimo.depois === antes) {
        const lote = ultimo;
        area.hidden = false;
        area.innerHTML = '<span></span> <button type="button" class="link"></button>';
        area.firstChild.textContent = lote.nome + " · " + qtd(lote.ids.length);
        const b = area.querySelector("button");
        b.textContent = L("Desfazer importação","Undo import");
        b.onclick = async () => {
          if (ocupado || !vigente() || ultimo !== lote) return;
          if (!b.dataset.confirma) {
            b.dataset.confirma = "1";
            b.textContent = L("Confirmar remoção deste lote","Confirm removal of this batch");
            return;
          }
          ocupado = b.disabled = true;
          try {
            await reverter(api,lote,vigente);
            ultimo = null;
            finalizar(L("Importação desfeita.","Import undone."),"ok");
          } catch(e) {
            if (!vigente()) return;
            if (e.message === "alterada") { falha(e); return; }
            ocupado = false;
            fechar();
            const aviso = document.createElement("p");
            aviso.setAttribute("role","alert");
            aviso.textContent = L("Não foi possível confirmar a reversão. Confira a conexão e tente novamente nesta página.",
              "Could not confirm the undo. Check your connection and retry on this page.");
            area.prepend(aviso);
          }
        };
      }
    }
    async function abrir(itens, origem, conferirOrigem) {
      if (ocupado || !vigente()) return;
      const n = ++pedido, nome = L("Lote ","Batch ") + (++sequencia) + " · " + origem;
      const aceitas = new Set(), omitidas=new Set(), series = Object.create(null);
      const excel=itens[0]?.excel, pesquisa=excel&&op.pesquisa;
      let participar=false,interesse=false;
      area.textContent = L("Conferindo operações…","Checking trades…");
      focar();
      const podeDesfazer = !api.podeDesfazer || await api.podeDesfazer();
      const tickers = new Set(itens.filter(l => !l.falha && !validar(l.x)).map(l => l.x.ticker));
      await Promise.all(Array.from(tickers, async t => {
        try { series[t] = await carregar(t); } catch (_) { /* sinalizado por linha */ }
      }));
      if (n !== pedido || !vigente()) return;
      function desenhar(foco) {
        const p = prever(itens,anterior,series,aceitas,validar,limite,omitidas,op.reconciliar);
        const faltam=p.linhas.filter(l=>l.erro==="ausente");
        const erro = faltam.length ? L("Informe os custos pendentes antes de confirmar.","Enter missing fees before confirming.") : p.excesso ? erros.limite : p.conflito ?
          L("Uma venda já salva ficaria sem saldo. Revise a ordem das operações.",
            "An existing sale would exceed holdings. Check the trade dates.") : "";
        const cab = [L("Linha","Row"),L("Operação","Trade"),L("Quantidade","Quantity"),L("Preço","Price"),L("Custos","Fees"),L("Situação","Status")];
        const inval = p.linhas.filter(l => l.erro).length, repeticoes = p.linhas.filter(l=>l.repetida).length;
        const soma=tipo=>p.bons.filter(x=>x.tipo===tipo).reduce((a,x)=>a+x.quantidade*x.preco,0);
        const total=v=>"R$ "+X.nf(2).format(v);
        const periodo=p.bons.length?X.data(p.bons[0].data)+" – "+X.data(p.bons.at(-1).data):"–";
        area.innerHTML = `<h2>${L("Revise as operações","Review trades")}</h2>
          <p>${L("Marque as linhas que deseja salvar. A carteira só muda quando você aprovar.","Choose the rows to save. Your portfolio changes only on approval.")}</p>
          <div class="b3-resumo">
            <span>${L("Datas selecionadas","Selected dates")}<b>${periodo}</b></span>
            <span>${L("Compras","Buys")}<b>${total(soma("compra"))}</b></span>
            <span>${L("Vendas","Sales")}<b>${total(soma("venda"))}</b></span>
            <span>${L("Custos","Fees")}<b>${total(p.bons.reduce((a,x)=>a+(x.custos||0),0))}</b></span>
          </div>
          <p>${esc(nome)} → ${rotulo} · R$</p>
          ${conferirOrigem ? "<p>"+L("A cópia deste navegador será mantida.","The browser copy will be kept.")+"</p>" : ""}
          ${podeDesfazer ? "" : '<p class="des-cobertura">'+L("Não é possível desfazer o lote nesta conta agora. Confira as linhas antes de confirmar.","Batch undo is currently unavailable for this account. Check the rows before confirming.")+'</p>'}
          ${excel?'<p>'+L("Negociações à vista e fracionárias. Confira os custos em reais por linha. Linhas inválidas ficam de fora. Repetições podem ter taxas diferentes.","Spot and odd lot trades. Check fees in BRL for each row. Invalid rows are excluded. Duplicates may have different fees.")+'</p>':""}
          ${Object.values(series).some(s=>s?.catalogo)?'<p class="des-cobertura">'+L("Só preço indica retorno parcial. Confira eventos societários e proventos desses ativos.","Price only means partial returns. Review corporate actions and payouts for those assets.")+'</p>':""}
          ${faltam.length?'<button type="button" class="link" data-zerar>'+L("Confirmo que as linhas pendentes não tiveram custos","I confirm the pending trades had no fees")+'</button>':""}
          <p role="status">${p.bons.length} ${L("para importar","to import")} · ${inval} ${L("com erro","invalid")} ·
          ${repeticoes} ${repeticoes === 1 ? L("possível repetição","possible duplicate") : L("possíveis repetições","possible duplicates")}</p>
          <div class="tabela-wrap cart-tabela" tabindex="0" role="region" aria-label="${L("Linhas do lote","Batch rows")}">
          <table><thead><tr>${cab.map(x=>"<th>"+x+"</th>").join("")}</tr></thead><tbody>
          ${p.linhas.map(l => {
            const x = l.x, tipo = x.tipo ? op.tipo(x.tipo) : "–";
            const valor = (x,fmt=preco) => Number.isFinite(x) ? fmt.format(x) : "–";
            const opcao = l.repetida ? `<label><input type="checkbox" data-linha="${l.linha}" ${aceitas.has(l.linha)?"checked":""}>
              ${L("Incluir repetição","Include duplicate")} #${l.linha}</label>` : "";
            const marcar=!l.repetida && (!l.erro||l.erro==="ausente") ?
              `<input type="checkbox" aria-label="${L("Incluir linha","Include row")} ${l.linha}" data-incluir="${l.linha}" ${l.omitida?"":"checked"}>`:"";
            return `<tr><td>${marcar} ${l.linha}</td><td>${esc(x.data)} · ${esc(tipo)} · ${l.original?esc(l.original)+" → ":""}${esc(x.ticker)}${series[x.ticker]?.catalogo?L(" · Só preço"," · Price only"):""}</td>
              <td data-campo="${cab[2]}">${valor(x.quantidade,numero)}</td><td data-campo="${cab[3]}">${valor(x.preco)}</td><td data-campo="${cab[4]}">${l.pendente?`<input class="b3-custo" inputmode="decimal" aria-label="${cab[4]} #${l.linha}" data-custo="${l.linha}" placeholder="–" value="${x.custos??""}">`:valor(x.custos)}</td>
              <td>${opcao}${l.erro ? '<span class="neg">'+esc(avisos[l.erro])+'</span>' : l.omitida ? L("Desmarcada","Excluded") : opcao ? "" : L("Válida","Valid")}</td></tr>`;
          }).join("")}</tbody></table></div>
          ${pesquisa?`<div class="b3-pesquisa"><label><input type="checkbox" data-participar ${participar?"checked":""}> ${L("Participar da pesquisa de uso até 25/01/2027 (opcional)","Join the usage survey through Jan 25, 2027 (optional)")}</label>
            <p class="mudo">${L("Ao confirmar este lote, a pesquisa registra sua conta, o dia e o interesse abaixo, uma vez por dia. Nenhum ativo, valor ou arquivo entra na pesquisa. Você pode apagar as respostas na Carteira.","On confirmation, the survey records your account, day and interest below once per day. No holdings, amounts or files are included. Delete responses in Portfolio.")}</p>
            <label><input type="checkbox" data-interesse ${interesse?"checked":""} ${participar?"":"disabled"}> ${L("Quero sincronização diária com a B3","I would like daily B3 sync")}</label></div>`:""}
          <p role="alert" class="cart-erro">${esc(erro)}</p>
          <div class="b3-aprovar">${L("Destino","Destination")} · <strong>${rotulo}</strong> · ${qtd(p.bons.length)} · ${p.linhas.length-p.bons.length} ${L("fora do lote","excluded")}</div>
          <div class="cart-atalhos"><button type="button" class="botao" data-ok ${erro || !p.bons.length ? "disabled" : ""}>
          ${L("Aprovar importação","Approve import")} (${p.bons.length})</button>
          <button type="button" class="botao sec" data-cancelar>${L("Cancelar","Cancel")}</button></div>`;
        if(pesquisa){
          const a=area.querySelector("[data-participar]"),b=area.querySelector("[data-interesse]");
          a.onchange=()=>{participar=a.checked;b.disabled=!participar;if(!participar) interesse=b.checked=false;};
          b.onchange=()=>{interesse=b.checked;};
        }
        const zerar=area.querySelector("[data-zerar]");
        if(zerar) zerar.onclick=()=>{for(const l of faltam) l.x.custos=0;desenhar();};
        const custos=area.querySelectorAll("[data-custo]");
        custos.forEach((b,i)=>{
          b.oninput=()=>{
            const ok=area.querySelector("[data-ok]");
            ok.disabled=true;
            b.setCustomValidity("");
          };
          b.onchange=()=>{
            const v=b.value.trim()?window.RealTermsExcel.custo(b.value):null;
            if(Number.isNaN(v)){b.value="";itens.find(l=>l.linha===+b.dataset.custo).x.custos=null;desenhar();return;}
            itens.find(l=>l.linha===+b.dataset.custo).x.custos=v;
            desenhar();
            const prox=area.querySelectorAll("[data-custo]")[i+1];
            if(prox) prox.focus();
          };
          b.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();b.blur();}};
        });
        area.querySelector("[data-cancelar]").onclick = () => { fechar(); op.limparArquivo?.(); entrada.focus(); };
        area.querySelectorAll("[data-incluir]").forEach(b=>{
          const linha=+b.dataset.incluir;
          if(linha===foco)b.focus({preventScroll:true});
          b.onchange=()=>{
            if(b.checked)omitidas.delete(linha);else omitidas.add(linha);
            const tabela=area.querySelector(".tabela-wrap");
            const topo=tabela.scrollTop,esquerda=tabela.scrollLeft;
            desenhar(linha);
            area.querySelector(".tabela-wrap").scrollTo(esquerda,topo);
          };
        });
        area.querySelectorAll("[data-linha]").forEach(b => {
          const linha = +b.dataset.linha;
          if (linha === foco) b.focus();
          b.onchange = () => { if (b.checked) aceitas.add(linha); else aceitas.delete(linha); desenhar(linha); };
        });
        area.querySelector("[data-ok]").onclick = async () => {
          if (ocupado || !vigente() || erro || !p.bons.length) return;
          ocupado = true;
          area.querySelectorAll("button,input").forEach(b => b.disabled = true);
          try {
            const novos = await alterar(api,antes,() => vigente() && (!conferirOrigem || conferirOrigem()),() => api.criar(p.bons));
            if (novos.length !== p.bons.length) throw new Error("interrompida");
            ultimo = podeDesfazer ? {destino,nome,ids:novos.map(x=>x.id),depois:retrato(anterior.concat(novos))} : null;
            let nota="";
            if(participar&&pesquisa&&vigente()){
              try{nota=await pesquisa(interesse)?L(" Pesquisa registrada."," Survey saved."):L(" A primeira resposta de hoje foi mantida."," Today's first response was kept.");}
              catch{nota=L(" Não foi possível registrar a pesquisa."," Could not record survey response.");}
            }
            finalizar(nome + " · " + qtd(novos.length) + (novos.length === 1 ? L(" importado."," imported.") : L(" importados."," imported."))+nota,"ok");
          } catch(e) { falha(e); }
        };
      }
      desenhar();
    }
    fechar();
    abrir.cancelar=()=>{
      if(ocupado||!vigente()) return false;
      fechar();
      return true;
    };
    return abrir;
  }
  window.RealTermsImportacao = {prever,retrato,alterar,reverter,ligar,limpar};
})();
