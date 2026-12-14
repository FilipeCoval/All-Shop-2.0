# Emails da All-Shop

`password-reset.html` é o modelo preparado em português de Portugal, com o logótipo existente, botão de recuperação, ligação alternativa, identificação All-Shop e estilos claro/escuro. `%EMAIL%` e `%LINK%` são substituídos pelo sistema de envio; nunca incluir neste ficheiro um link de recuperação real.

## Estado em 14/12/2026

O modelo **não está ativo**. O Firebase recusou tanto a personalização completa como uma alteração mínima ao assunto/remetente com HTTP 400 `EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED`. Nenhuma destas tentativas alterou a configuração. A tentativa de corrigir o nome público pelo Google Auth Platform também não persistiu após recarregar a página. O fluxo de recuperação existente continua intacto.

O modelo personalizado só deve ser ativado depois de o Google desbloquear a configuração ou de existir um serviço de envio/SMTP autorizado pelo proprietário. Não mudar o fluxo de recuperação para um fornecedor ainda não configurado. Não criar serviços pagos nem pedir credenciais por mensagens.

## Receção de suporte

O proprietário autorizou encaminhar `suporte@all-shop.net` para o Gmail indicado na conversa, mantendo o endereço pessoal fora do código público de contactos. `SUPPORT_EMAIL`, em `constants.ts`, centraliza o endereço público. A página de devoluções anunciava incorretamente um endereço de outro domínio; foi corrigida no código.

A ativação do encaminhamento ainda aguarda acesso à conta Cloudflare que contém `all-shop.net`. A conta acessível em 14/12/2026 só apresenta outro domínio, e não foram alterados registos DNS nem criadas regras de encaminhamento. Não transferir o domínio ou mudar nameservers para ultrapassar esta falta de acesso.

Quando houver acesso, verificar o destino e criar apenas a regra de suporte necessária. Preservar os registos do site e a autorização SPF existente do Firebase (`include:_spf.firebasemail.com`); não criar dois registos SPF concorrentes nem substituir a autorização existente sem a integrar com o serviço novo. Testar a receção a partir de uma conta diferente do destino. Receção de suporte e envio dos emails automáticos são configurações separadas.

## Ferramenta de configuração

`node scripts/configure-auth-email.cjs` lê apenas o estado público relevante, sem imprimir tokens ou a configuração completa de autenticação. Usa a sessão já autorizada do Firebase CLI. `FIREBASE_TOOLS_LIB` pode indicar outra instalação do CLI.

`--apply` tenta alterar exclusivamente o modelo de recuperação, preservando DNS, SMTP, URL da ação, outros modelos, contas, palavras-passe e configurações de autenticação. Está atualmente bloqueado pelo Firebase, conforme indicado acima. Não envia emails.

## Verificação visual

`node tests/authEmailBranding.test.mjs` com Playwright disponível, ou com `PLAYWRIGHT_MODULE` a apontar para a instalação existente. Verifica 320, 390 e 700 px nos temas claro e escuro, sem enviar emails nem usar códigos reais.

A aparência exata pode variar no Apple Mail, Gmail e Outlook: pré-visualização num navegador não substitui uma mensagem real de teste depois da ligação do serviço de envio.
