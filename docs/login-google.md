# Login com Google

O Google é a única opção de login e cadastro. A carteira local continua disponível sem conta. O primeiro acesso cria a conta. O site não oferece senha, link mágico ou recuperação por e-mail.

## Configuração do serviço

No projeto **real-terms-contas**, em *Authentication → Sign In / Providers*, ative **Google** e **Allow new users to sign up**. Desative **Email**, o login anônimo e a vinculação manual. Mantenha **Confirm email** ligado como proteção adicional. O login Google não depende de SMTP. A [vinculação automática do Supabase](https://supabase.com/docs/guides/auth/auth-identity-linking) pode associar contas pelo e-mail. Antes de migrar uma base antiga, verifique a titularidade de endereços cadastrados sem confirmação.

## Endereços de produção

| Onde configurar | Valor |
| --- | --- |
| Google Auth Platform · tipo do cliente | Aplicativo da Web |
| Google · origem JavaScript autorizada | `https://edpschw.github.io` |
| Google · URI de redirecionamento autorizado | `https://byezwuuwhjoorrmyacqo.supabase.co/auth/v1/callback` |
| Supabase · Site URL e retorno permitido | `https://edpschw.github.io/previsibilidade-acoes/` |

No [Google Auth Platform](https://console.cloud.google.com/auth/clients), use o projeto Real Terms, aplicativo Web e público externo. Restrinja os escopos a `openid`, `userinfo.email` e `userinfo.profile`, conforme o [guia do Supabase](https://supabase.com/docs/guides/auth/social-sign-in/auth-google). A página inicial é a raiz do site e a política de privacidade fica em `privacidade.html`.

No painel do Supabase, preencha o ID e o segredo do cliente Google. Guarde o segredo apenas no provedor. Confira o callback, o [endereço de retorno permitido](https://supabase.com/docs/guides/auth/redirect-urls) com barra final e as verificações de nonce e e-mail. Não permita usuários sem endereço de e-mail.

## Como funciona

Ao abrir **Entrar ou criar conta**, o site consulta `/auth/v1/settings`. Só oferece o botão se `CONTA.google` e o provedor Google estiverem ativos, com o provedor de e-mail e a confirmação automática desativados. Se faltar uma condição ou ocorrer um erro de rede, a página orienta a continuar sem login. O ícone oficial está em `vendor/google/`.

O redirecionamento usa [PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow) na mesma aba. Como a sessão do cliente desaparece ao recarregar, `login-google.js` usa [as rotas públicas de autorização e troca](https://github.com/supabase/auth/blob/master/openapi.yaml) e [setSession](https://supabase.com/docs/reference/javascript/auth-setsession). Durante a ida ao Google, a aba guarda em `sessionStorage` apenas o verificador, a hora e o endereço de retorno. A tentativa vale até dez minutos. O retorno consome a tentativa, limpa o endereço antes da primeira rota e rejeita tokens na URL. O código também está sujeito ao prazo do Supabase.

Os tokens ficam na memória da aba. O login passa pelo autenticador, quando ativado, e pela função `registrar_atividade_carteira`. A carteira usa o identificador do usuário autenticado. A cópia das operações locais continua exigindo revisão.

## Liberação

1. Rode `node tests/google_conta.js`, `node tests/seguranca_conta.js` e `python3 -B -m unittest discover -s tests`. Os testes locais usam dados fictícios.
2. Em homologação, valide consentimento e recusa, código vencido, aba diferente, segundo fator, cancelamento, saída, recarga e indisponibilidade. Confira se as contas de teste veem somente seus dados. O teste de acesso por linha com duas contas por senha em `test_carteira_vivo.py` exige um projeto de teste separado.
3. Rode `python3 -B scripts/versionar.py`, repita os testes e publique. Verifique em **Carteira → Entrar ou criar conta → Continuar com o Google**.
4. Para suspender novas entradas, desligue o provedor no painel. Para ocultar o login no site, altere `CONTA.google` para `false`, atualize o teste da configuração e as versões dos arquivos e publique novamente. A carteira sem conta independe do provedor.
