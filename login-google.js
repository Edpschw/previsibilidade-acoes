/* Login Google via Supabase Auth (PKCE). O cliente da carteira é sempre
 * persistSession:false. Um redirecionamento recria esse cliente e descarta
 * seu verificador. Por isso usamos a API pública do Auth até a troca do código
 * e entregamos a sessão a setSession, sem gravar tokens no navegador. */
(function () {
  "use strict";
  const chave = "realterms-google-pkce-v1";
  const prazo = 10 * 60 * 1000;
  const base = () => new URL("./", location.href).href;
  const seguro = () => location.protocol === "https:" ||
    (location.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname));

  async function requisicao(config, caminho, dados) {
    const controle = new AbortController();
    const limite = setTimeout(() => controle.abort(), dados ? 20000 : 6000);
    try {
      const r = await fetch(config.url + "/auth/v1/" + caminho, {
        method: dados ? "POST" : "GET",
        headers: { apikey: config.chave, ...(dados ? {"Content-Type":"application/json"} : {}) },
        body: dados ? JSON.stringify(dados) : undefined,
        signal: controle.signal, redirect:"error", credentials:"omit", cache:"no-store", referrerPolicy:"no-referrer"
      });
      if (!r.ok) throw Error("google_indisponivel");
      return await r.json();
    } finally { clearTimeout(limite); }
  }

  async function disponivel(config) {
    if (config.google !== true || !seguro() || !window.crypto?.subtle) return false;
    try {
      const opcoes = await requisicao(config, "settings");
      return opcoes.external?.google === true && opcoes.external.email === false &&
        opcoes.mailer_autoconfirm === false;
    } catch { return false; }
  }

  function base64url(bytes) {
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
  }
  async function iniciar(config) {
    if (config.google !== true || !seguro()) throw Error("google_indisponivel");
    const verificador = base64url(window.crypto.getRandomValues(new Uint8Array(32)));
    const digest = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(verificador));
    const destino = new URL(config.url + "/auth/v1/authorize");
    destino.search = new URLSearchParams({
      provider:"google", redirect_to:base(), prompt:"select_account",
      code_challenge:base64url(new Uint8Array(digest)), code_challenge_method:"s256"
    }).toString();
    try {
      const tentativa = JSON.stringify({ verificador, inicio:Date.now(), retorno:base() });
      sessionStorage.setItem(chave, tentativa);
      if (sessionStorage.getItem(chave) !== tentativa) throw Error();
    } catch { throw Error("google_armazenamento"); }
    location.assign(destino.href);
  }

  // Antes do roteador, retire parâmetros de autenticação, inclusive em caso
  // de recusa. Não aceite tokens no fragmento nem mostre o erro bruto da URL.
  function capturar() {
    const url = new URL(location.href);
    const q = url.searchParams, hash = new URLSearchParams(url.hash.slice(1));
    const erro = q.get("error") || hash.get("error");
    const token = [q,hash].some(p => p.has("access_token") || p.has("refresh_token") || p.has("id_token"));
    if (!q.has("code") && !erro && !token && !q.has("error_description") && !hash.has("error_description")) return null;
    history.replaceState(null, "", url.pathname + "#/carteira");
    let tentativa;
    try {
      const valor = sessionStorage.getItem(chave);
      sessionStorage.removeItem(chave);
      tentativa = JSON.parse(valor);
    } catch { return { erro:"google_armazenamento" }; }
    if (erro === "access_denied") return { erro:"google_cancelado" };
    const codigo = q.get("code");
    if (erro || token || q.has("error_description") || hash.has("error_description") ||
        q.getAll("code").length !== 1 || !codigo || codigo.length > 2048 ||
        !tentativa || tentativa.retorno !== url.origin + url.pathname ||
        !/^[A-Za-z0-9_-]{43}$/.test(tentativa.verificador)) return { erro:"google_retorno" };
    return { codigo, tentativa };
  }

  async function concluir(config, retorno, sb) {
    if (config.google !== true || !seguro()) throw Error("google_indisponivel");
    if (!retorno?.tentativa) throw Error(retorno?.erro || "google_retorno");
    const {codigo,tentativa} = retorno;
    delete retorno.tentativa;
    delete retorno.codigo;
    const idade = Date.now() - tentativa.inicio;
    if (!Number.isFinite(idade) || idade < 0 || idade >= prazo) throw Error("google_retorno");
    if (!await disponivel(config)) throw Error("google_indisponivel");
    const { access_token, refresh_token } = await requisicao(config,"token?grant_type=pkce",{
      auth_code:codigo, code_verifier:tentativa.verificador
    });
    if (!access_token || !refresh_token) throw Error("google_retorno");
    const {data, error} = await sb.auth.setSession({access_token,refresh_token});
    const usuario = data?.session?.user;
    if (error || !usuario?.email_confirmed_at || !usuario.app_metadata?.providers?.includes("google")) {
      throw Error("google_retorno");
    }
    return data.session;
  }
  window.RealTermsGoogle = {disponivel, iniciar, capturar, concluir};
})();
