// Testes sem rede, com relógio, armazenamento e cliente fictícios.
const assert = require("node:assert/strict");
global.window = {};
require("../seguranca-conta.js");
const S = window.RealTermsSeguranca;
async function testar() {
  const memoria = new Map();
  const st = {removeItem:k=>memoria.delete(k),getItem:k=>memoria.get(k) ?? null};
  for (const uid of [null,"a","b"]) for (const k of S.chaves(uid)) memoria.set(k, "teste");
  S.limparDados(st,"a");
  for (const k of S.chaves("a")) assert.equal(st.getItem(k),null);
  for (const k of [...S.chaves("b"),...S.chaves(null)]) assert.equal(st.getItem(k),"teste");
  S.limparDados(st,null);
  assert.deepEqual([...memoria.keys()],S.chaves("b"));
  for (const erro of [true,false]) {
    const sb = {auth:{signOut:async op=>{assert.equal(op.scope,"local");return {error:erro ? Error() : null};}}};
    assert.equal(await S.sair(sb),!erro);
  }
  assert.equal(await S.sair({auth:{signOut:async()=>{throw Error();}}}),false);
  const eventos = new Map(), fim = [];
  const alvo = {addEventListener:(k,f)=>eventos.set(k,f),removeEventListener:k=>eventos.delete(k)};
  alvo.document=alvo;
  let agora=1, registros=0;
  const sb={rpc:async nome=>{
    assert.equal(nome,"registrar_atividade_carteira");
    registros++;
    return {data:true};
  }};
  const parar=S.observar(sb,m=>fim.push(m),alvo,()=>agora);
  try {
    agora+=31000;
    eventos.get("keydown")({isTrusted:false});
    assert.equal(registros,0);
    eventos.get("keydown")({isTrusted:true});
    assert.equal(registros,1);
    agora+=1799999;
    eventos.get("visibilitychange")();
    assert.deepEqual(fim,[]);
    agora++;
    eventos.get("pointerdown")({isTrusted:true,stopImmediatePropagation(){}});
    assert.deepEqual(fim,["tempo"]);
    assert.equal(eventos.size,0);
  } finally { parar(); }
  await assert.rejects(S.validar({rpc:async()=>({data:false})}),/sessao_expirada/);
  const auth={mfa:{listFactors:async()=>({data:{totp:[]}})}};
  assert.deepEqual(await S.autenticar({...sb,auth}),[]);
  await assert.rejects(S.autenticar({auth,rpc:async()=>({error:Error("sem rede")})}),/sem rede/);
  console.log("ok · sessão, inatividade, saída e limpeza por titular");
}
testar().catch(e=>{console.error(e);process.exitCode=1;});
