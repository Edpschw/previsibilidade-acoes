/* Login do Google com rede e abas simuladas. Nenhum dado ou acesso externo. */
"use strict";
const assert = require("node:assert/strict");
const {webcrypto,createHash} = require("node:crypto");
const fs = require("node:fs");
const vm = require("node:vm");
const script = fs.readFileSync(require.resolve("../login-google.js"), "utf8");
const config = {google:true, url:"https://exemplo.supabase.co", chave:"sb_publishable_exemplo"};
const raiz = "https://exemplo.invalid/real-terms/";
function ambiente() {
  const dados = new Map();
  const a = {
    inicio: Date.now(), destino:null, pedidos:[], sessoes:[],
    ajustes:{external:{google:true,email:false},mailer_autoconfirm:false,disable_signup:false},
    resposta:{access_token:"acesso-simulado",refresh_token:"renovacao-simulada",provider_token:"ignorar"},
    usuario:{id:"titular",email_confirmed_at:"2026-01-01",app_metadata:{providers:["google"]}},
    dados
  };
  const sessionStorage = {
    setItem:(k,v)=>dados.set(k,v), getItem:k=>dados.get(k)??null, removeItem:k=>dados.delete(k)
  };
  const sb = {auth:{async setSession(tokens) {
    a.sessoes.push(tokens);
    return {data:{session:{user:a.usuario}}};
  }}};
  async function fetch(url, op) {
    assert.equal(op.headers.apikey,config.chave);
    assert.equal(op.credentials,"omit");
    assert.equal(op.redirect,"error");
    a.pedidos.push({url,op});
    if (a.offline) throw Error("offline");
    if (url===config.url+"/auth/v1/settings") return {ok:true,json:async()=>a.ajustes};
    assert.equal(url,config.url+"/auth/v1/token?grant_type=pkce");
    assert.equal(op.method,"POST");
    return {ok:!a.recusa,json:async()=>a.resposta};
  }
  // A volta em outra página recria todo o contexto JS. Só o armazenamento da aba sobrevive.
  a.pagina = endereco=>{
    const location = new URL(endereco,raiz);
    location.assign = destino=>{a.destino=new URL(destino);};
    const history = {replaceState:(_,titulo,caminho)=>{a.limpo=new URL(caminho,raiz).href;}};
    const window = {crypto:webcrypto};
    vm.runInNewContext(script, {window, location, history, sessionStorage, fetch, Date:{now:()=>a.inicio},
      URL, URLSearchParams, TextEncoder, Uint8Array, AbortController, setTimeout, clearTimeout, btoa});
    return window.RealTermsGoogle;
  };
  a.sair = () => a.pagina("index.html?nao=enviar#/carteira").iniciar(config);
  a.voltar = async (url="?code=uso-unico")=>{
    const g = a.pagina(url);
    const volta = g.capturar();
    assert.equal(a.limpo,raiz+"#/carteira");
    assert.equal(dados.size,0);
    a.repetir=()=>g.concluir(config,volta,sb);
    return a.repetir();
  };
  return a;
}

async function testar() {
  const t=ambiente(), g=t.pagina("#/carteira");
  assert.equal(g.capturar(),null);
  assert.equal(await g.disponivel({...config,google:false}),false);
  await assert.rejects(g.iniciar({...config,google:false}));
  assert.equal(t.pedidos.length,0);
  assert.equal(await g.disponivel(config),true);
  const base=t.ajustes;
  for(const mudanca of [{external:{google:false,email:false}},{external:{google:true,email:true}},
    {external:{google:true}},{mailer_autoconfirm:true}]) {
    t.ajustes={...base,...mudanca};
    assert.equal(await g.disponivel(config),false);
  }
  t.ajustes=base;
  t.offline=true;
  assert.equal(await g.disponivel(config),false);

  const a=ambiente();
  await a.sair();
  const destino=a.destino;
  assert.equal(destino.origin+destino.pathname,config.url+"/auth/v1/authorize");
  assert.equal(destino.searchParams.get("provider"),"google");
  assert.equal(destino.searchParams.get("redirect_to"),raiz);
  assert.equal(destino.searchParams.get("code_challenge_method"),"s256");
  assert.equal(a.dados.size,1);
  const salvo=JSON.parse([...a.dados.values()][0]);
  assert.deepEqual(Object.keys(salvo).sort(),["inicio","retorno","verificador"]);
  assert(!destino.href.includes(salvo.verificador));
  assert.equal(createHash("sha256").update(salvo.verificador).digest("base64url"),destino.searchParams.get("code_challenge"));
  assert.equal((await a.voltar()).user.id,"titular");
  assert.deepEqual(JSON.parse(a.pedidos.at(-1).op.body),{auth_code:"uso-unico",code_verifier:salvo.verificador});
  assert.deepEqual({...a.sessoes[0]},{access_token:"acesso-simulado",refresh_token:"renovacao-simulada"});
  await assert.rejects(a.repetir());
  await assert.rejects(a.voltar());
  assert.equal(a.sessoes.length,1);
  assert.equal(a.dados.size,0);

  for(const url of ["?error=access_denied","#error=access_denied","?code=1&code=2","?code=1#access_token=recusar","?code="]){
    const b=ambiente();
    await b.sair();
    await assert.rejects(b.voltar(url));
    assert.equal(b.pedidos.length,0);
  }
  const expirado=ambiente();
  await expirado.sair();
  expirado.inicio+=600001;
  await assert.rejects(expirado.voltar());
  assert.equal(expirado.pedidos.length,0);
  const anterior=ambiente();
  await anterior.sair();
  await assert.rejects(ambiente().voltar());
  const recusado=ambiente();
  await recusado.sair();
  recusado.recusa=true;
  await assert.rejects(recusado.voltar());
  assert.equal(recusado.sessoes.length,0);
  const reaberto=ambiente();
  await reaberto.sair();
  reaberto.ajustes.external.email=true;
  await assert.rejects(reaberto.voltar());
  assert.equal(reaberto.pedidos.length,1);
  assert.equal(reaberto.sessoes.length,0);
  const semGoogle=ambiente();
  await semGoogle.sair();
  semGoogle.usuario.app_metadata.providers=["email"];
  await assert.rejects(semGoogle.voltar());
  const semConfirmacao=ambiente();
  await semConfirmacao.sair();
  semConfirmacao.usuario.email_confirmed_at=null;
  await assert.rejects(semConfirmacao.voltar());
  console.log("ok · Google, PKCE, disponibilidade, uso único, identidade e cancelamento");
}
testar().catch(e=>{console.error(e);process.exitCode=1;});
