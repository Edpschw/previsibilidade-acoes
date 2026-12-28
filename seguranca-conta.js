/* Proteções da carteira. A sessão só existe na memória da página.
 * O banco também verifica sessão, segundo fator e prazo em cada operação. */
(function () {
  "use strict";
  const prazo = 30 * 60 * 1000;
  function chaves(uid) {
    const patrimonio = "realterms-patrimonio-v1:" + (uid || "local");
    return uid ? [patrimonio] : [patrimonio, "realterms-carteira", "realterms-caixa-v1", "realterms-estrategias-v1"];
  }
  function limparDados(st, uid) {
    for (const k of chaves(uid)) st.removeItem(k);
    if (chaves(uid).some(k => st.getItem(k) !== null)) throw Error("armazenamento");
  }
  function conferir(resposta) {
    if (resposta.error) throw resposta.error;
    return resposta.data;
  }
  async function validar(sb) {
    const ok = conferir(await sb.rpc("registrar_atividade_carteira"));
    if (ok !== true) throw Error("sessao_expirada");
  }
  // Somente interações reais prolongam a sessão. A volta do repouso confere
  // o relógio antes de aceitar qualquer interação ou atualizar a atividade.
  function observar(sb, encerrar, alvo = window, agora = Date.now) {
    let ultimo = agora(), enviado = ultimo, pendente = false, ativo = true, timer;
    const eventos = ["pointerdown", "keydown", "wheel", "touchstart", "input"];
    function parar() {
      ativo = false;
      clearTimeout(timer);
      for (const e of eventos) alvo.removeEventListener(e, interagir, true);
      alvo.removeEventListener("pageshow", conferirPrazo, true);
      alvo.document.removeEventListener("visibilitychange", conferirPrazo, true);
    }
    function expirar(motivo) {
      if (!ativo) return;
      parar();
      encerrar(motivo);
    }
    function conferirPrazo() {
      const tempo = agora() - ultimo;
      if (tempo < 0 || tempo >= prazo) expirar("tempo");
      return ativo;
    }
    function agendar() {
      clearTimeout(timer);
      timer = setTimeout(() => { if (conferirPrazo()) agendar(); }, Math.max(1, prazo - (agora() - ultimo)));
    }
    function interagir(ev) {
      if (!conferirPrazo()) { ev.stopImmediatePropagation(); return; }
      if (!ev.isTrusted || alvo.document.hidden) return;
      ultimo = agora();
      if (pendente || ultimo - enviado < 30000) return;
      pendente = true;
      enviado = ultimo;
      validar(sb).catch(() => expirar("conexao")).finally(() => { pendente = false; });
    }
    for (const e of eventos) alvo.addEventListener(e, interagir, {capture:true, passive:true});
    alvo.addEventListener("pageshow", conferirPrazo, true);
    alvo.document.addEventListener("visibilitychange", conferirPrazo, true);
    agendar();
    return parar;
  }
  async function sair(sb) {
    let timer;
    try {
      const resposta = await Promise.race([
        sb.auth.signOut({scope:"local"}),
        new Promise((_, falha) => { timer = setTimeout(() => falha(Error("tempo")), 5000); })
      ]);
      conferir(resposta);
      return true;
    } catch { return false; }
    finally { clearTimeout(timer); }
  }

  // O código e o QR ficam apenas no diálogo. O Supabase valida o segundo fator.
  function codigo(auth, fatores, novo, L) {
    return new Promise(resolve => {
      const d = document.createElement("dialog");
      d.className = "rt-seguranca";
      d.setAttribute("aria-labelledby","seg-titulo");
      d.innerHTML = '<form class="cart-login"><h2 id="seg-titulo"></h2><p></p>' +
        '<label class="cart-campo"><span></span><input required inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" autofocus></label>' +
        '<div class="cart-erro" role="alert"></div><div class="cart-acoes"><button class="botao" type="submit"></button>' +
        '<button class="botao sec" type="button"></button></div></form>';
      const f = d.querySelector("form"), campo = f.querySelector("input");
      const [ok, cancelar] = f.querySelectorAll("button");
      f.querySelector("h2").textContent = L("Verificação em duas etapas","Two-step verification");
      ok.textContent = L("Verificar","Verify");
      cancelar.textContent = L("Cancelar","Cancel");
      f.querySelector("span").textContent = L("Código de 6 dígitos","6-digit code");
      const explicacao = f.querySelector("p");
      explicacao.textContent = novo ?
        L("Leia o QR com seu aplicativo autenticador. Guarde uma cópia segura no aplicativo. Se perder o acesso, poderá ficar sem entrar na conta.",
          "Scan with your authenticator app. Keep a secure backup in the app. Losing access could lock you out.") :
        L("Digite o código atual do seu aplicativo autenticador.","Enter the current code from your authenticator app.");
      if (novo) {
        const img = document.createElement("img");
        img.alt = L("QR para configurar o autenticador","Authenticator setup QR");
        img.src = novo.totp.qr_code;
        explicacao.after(img);
      }
      let fator = fatores[0].id;
      if (fatores.length > 1) {
        const lista = document.createElement("select");
        lista.setAttribute("aria-label",L("Autenticador","Authenticator"));
        fatores.forEach((t,i) => lista.add(new Option(t.friendly_name || L("Aplicativo ","App ") + (i+1), t.id)));
        lista.onchange = () => { fator = lista.value; };
        explicacao.after(lista);
      }
      let verificado = false;
      d.oncancel = e => { if (ok.disabled) e.preventDefault(); };
      cancelar.onclick = () => d.close();
      d.onclose = () => { d.remove(); resolve(verificado); };
      f.onsubmit = async ev => {
        ev.preventDefault();
        if (ok.disabled) return;
        ok.disabled = cancelar.disabled = true;
        try {
          conferir(await auth.mfa.challengeAndVerify({factorId:fator,code:campo.value}));
          verificado = true;
          d.close();
        } catch {
          f.querySelector('[role="alert"]').textContent = L("Não foi possível verificar. Confira a conexão e use um código novo.","Verification failed. Check your connection and use a fresh code.");
          campo.value = "";
          campo.focus();
        } finally { ok.disabled = cancelar.disabled = false; }
      };
      document.body.append(d);
      d.showModal();
    });
  }
  async function autenticar(sb, L) {
    const fatores = conferir(await sb.auth.mfa.listFactors()).totp;
    if (fatores.length && !await codigo(sb.auth, fatores, null, L)) throw Error("cancelado");
    await validar(sb);
    return fatores;
  }
  async function configurar(sb, fatores, L) {
    const auth = sb.auth;
    if (fatores.length) {
      if (!confirm(L("Desativar a verificação em duas etapas? Será necessário confirmar com o aplicativo.",
        "Turn off two-step verification? Confirm with your app."))) return false;
      if (!await codigo(auth, [fatores[0]], null, L)) return false;
      conferir(await auth.mfa.unenroll({factorId:fatores[0].id}));
    } else {
      const novo = conferir(await auth.mfa.enroll({factorType:"totp", issuer:"Real Terms"}));
      if (!await codigo(auth,[novo],novo,L)) {
        conferir(await auth.mfa.unenroll({factorId:novo.id}));
        return false;
      }
    }
    return true;
  }
  window.RealTermsSeguranca = {chaves, limparDados, conferir, validar, observar, sair, autenticar, configurar};
})();
