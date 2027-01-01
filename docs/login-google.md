# Login com Google

O botão fica oculto enquanto `CONTA.google` estiver em `false` em `carteira.js`. Nesse estado, abrir o formulário não consulta as opções de login do servidor. O cadastro por e-mail, a senha e a carteira local continuam disponíveis.

## Antes de habilitar o provedor

O [Supabase vincula identidades pelo e-mail](https://supabase.com/docs/guides/auth/auth-identity-linking). No cadastro antigo, a [confirmação automática](https://supabase.com/docs/guides/auth/general-configuration) dispensava a verificação de acesso à caixa postal. Uma data de confirmação gravada nesse período, por si só, não comprova a titularidade.

1. Revise os cadastros antigos no projeto de contas e confirme a titularidade antes de permitir a vinculação. Resolva casos de e-mail incorreto ou disputado sem copiar ou mesclar carteiras por e-mail.
2. Configure o envio transacional de confirmação no Supabase e teste o cadastro por senha em ambiente separado. Habilite **Confirm email** para os novos cadastros e confira o retorno do link e o acesso posterior por senha. Isso não reativa a newsletter.
3. Faça a configuração e os testes abaixo primeiro em um projeto de homologação. O botão oculto na interface não impede o acesso direto ao provedor se ele for ligado no servidor.

## Endereços de produção

| Onde configurar | Valor |
| --- | --- |
| Google Auth Platform · tipo do cliente | Aplicativo da Web |
| Google · origem JavaScript autorizada | `https://edpschw.github.io` |
| Google · URI de redirecionamento autorizado | `https://byezwuuwhjoorrmyacqo.supabase.co/auth/v1/callback` |
| Supabase · Site URL e retorno permitido | `https://edpschw.github.io/previsibilidade-acoes/` |

No [Google Auth Platform](https://console.cloud.google.com/auth/clients), escolha o projeto do Real Terms, configure a tela de consentimento e o público e crie o cliente Web. Use apenas os escopos de identidade, perfil e e-mail descritos no [guia do Supabase](https://supabase.com/docs/guides/auth/social-sign-in/auth-google). Para testes, restrinja o público às contas de teste.

No Supabase, use o projeto **real-terms-contas**. Em Authentication → Sign In / Providers → Google, preencha o ID e o segredo do cliente. Guarde o segredo somente no painel. Confira a URL de callback que o painel exibe e o [retorno permitido](https://supabase.com/docs/guides/auth/redirect-urls) com barra final, sem fragmento nem curinga. Mantenha as verificações de identidade habilitadas. O domínio de homologação e o projeto de teste têm endereços próprios.

## Como funciona

Com a opção liberada, o formulário consulta `/auth/v1/settings`. Exibe “Continuar com o Google” apenas quando o provedor está ativo e `mailer_autoconfirm` é falso. Erro de rede mantém o formulário de senha disponível. O ícone oficial está em `vendor/google/`. Não há SDK do Google carregado de uma CDN.

O redirecionamento usa [PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow) na mesma aba. Como a sessão do cliente desaparece ao recarregar, `login-google.js` usa [as rotas públicas de autorização e troca](https://github.com/supabase/auth/blob/master/openapi.yaml) e [setSession](https://supabase.com/docs/reference/javascript/auth-setsession). Durante a ida ao Google, a aba guarda em `sessionStorage` apenas o verificador, a hora e o endereço de retorno. A tentativa vale até dez minutos. O retorno consome a tentativa, limpa o endereço antes da primeira rota e rejeita tokens na URL. O código também está sujeito ao prazo do Supabase.

Os tokens ficam na memória da aba. Google e senha passam pela mesma verificação do autenticador, pela função `registrar_atividade_carteira` e pelo limite de inatividade. A carteira usa o identificador do usuário autenticado. A cópia das operações locais continua exigindo revisão.

## Liberação

1. Rode `node tests/google_conta.js`, `node tests/seguranca_conta.js` e `python3 -B -m unittest discover -s tests`. Os testes locais usam dados fictícios.
2. Em homologação, valide consentimento e recusa, código vencido, aba diferente, login por senha, conta com segundo fator, cancelamento do segundo fator, saída e recarga. Confira com duas contas de teste que cada uma vê somente seus dados. Ao entrar por Google e senha com um e-mail de teste já verificado, confira se o mesmo titular mantém o histórico.
3. Depois da revisão e da configuração de produção, mude `CONTA.google` para `true` e atualize a expectativa de liberação em `tests/test_google_conta.py`. Rode `python3 -B scripts/versionar.py`, repita os testes e publique. Verifique em **Carteira → Entrar ou criar conta**.
4. Para interromper novas entradas pelo Google, desligue o provedor no Supabase e volte `CONTA.google` para `false`. Atualize as versões e publique. Planeje o acesso de usuários que só tenham o Google antes de desativá-lo.
