/* Preços externos em USD. A carteira persiste operações em reais. */
(function(){
  "use strict";
  const dados=window.MUNDO, codigos=new Map(),cache=Object.create(null);
  function incluir(conhecidos,lista){
    for(const [t,[simbolo,nome,grupo,fim]] of Object.entries(dados?.ativos||{})){
      if(conhecidos[t]) continue;
      const e={catalogo:true,externo:true,simbolo,nome:simbolo+" · "+nome,grupo,fim};
      conhecidos[t]=e;
      lista.push({t,e});
      codigos.set(simbolo,t);
      if(grupo==="cripto") codigos.set(simbolo+"-USD",t);
    }
  }
  const resolver=t=>codigos.get(t)||t;
  const externo=t=>Object.hasOwn(dados?.ativos||{},t);
  function taxa(I,d){
    if(!I?.ptax||!window.RealTermsCarteira.dataValida(d)) return null;
    for(let k=0;k<=5;k++){
      const dia=new Date(Date.parse(d)-k*86400000).toISOString().slice(0,10);
      const valor=window.RealTermsReferencias.ptaxEm(I,dia);
      if(valor) return {valor,dia};
    }
    return null;
  }
  function emReais(x,I){
    const f=taxa(I,x.data);
    if(!f||!externo(x.ticker)) return null;
    return {...x,preco:Math.round(x.preco*f.valor*1e6)/1e6,custos:Math.round(x.custos*f.valor*100)/100};
  }
  function converter(h,I,C){
    const s=C.decodificar(h), datas=[], precos=[], dolares=[];
    for(let i=0;i<s.datas.length;i++){
      const dia=s.datas[i],f=taxa(I,dia);
      if(!f) continue;
      datas.push(dia);
      dolares.push(s.precos[i]);
      precos.push(s.precos[i]*f.valor);
    }
    if(!datas.length) throw Error("ptax");
    return {...s,datas,precos,dolares,catalogo:true,externo:true,grupo:h.grupo};
  }
  async function carregar(t,script,C){
    const grupo=dados.ativos[t][2],chave="PRECO_USD_"+grupo;
    await Promise.all([script("data/historico/_usd_"+grupo+".js?v="+dados.versoes[grupo],()=>!!window[chave]),C.carregarHist("_indices")]);
    const h=window[chave]?.[t];
    if(!h||h.t!==t||h.ate!==dados.ativos[t][3]) throw Error("historico");
    return cache[t] ||= converter(h,window.INDICES,C);
  }
  window.RealTermsMundo={incluir,resolver,externo,taxa,emReais,converter,carregar,cache};
})();
