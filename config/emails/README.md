# Emails da All-Shop

`password-reset.html` é o modelo preparado em português de Portugal, com o logótipo existente, botão de recuperação, ligação alternativa, identificação All-Shop e estilos claro/escuro. `%EMAIL%` e `%LINK%` são substituídos pelo sistema de envio; nunca incluir neste ficheiro um link de recuperação real.

## Estado em 14/12/2026

O modelo **não está ativo**. O Firebase recusou tanto a personalização completa como uma alteração mínima ao assunto/remetente com HTTP 400 `EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED`. A tentativa pelo próprio console mostrou expressamente: "As atualizações de modelos de e-mail não estão disponíveis para este projeto", com ligação para o suporte. Nenhuma destas tentativas alterou o modelo. O fluxo de recuperação existente continua intacto.

O nome público da aplicação no Google Auth Platform foi finalmente guardado como **All-Shop**, substituindo o nome que continha o Gmail do proprietário. Foi confirmado após recarregar a página. Para cumprir os campos obrigatórios do formulário, foram guardadas a página inicial e as ligações públicas de privacidade/termos da loja, o domínio `all-shop.net` na informação de marca e o contacto de desenvolvedor já autorizado pelo proprietário. Não foram alterados os clientes OAuth, os seus segredos, redirect URIs, provedores de login ou palavras-passe. A marca ainda apresenta indicação de verificação pendente no Google. Esta gravação não comprova, por si só, a aparência de uma mensagem entregue.

O remetente, assunto e corpo do modelo de recuperação continuam nos valores anteriores. Não foi enviado email de recuperação de teste nem foi concluída qualquer reposição de palavra-passe.

Após autorização expressa do proprietário, foi submetido um pedido de desbloqueio através do formulário oficial indicado pelo próprio console: `https://firebase.google.com/support/troubleshooter/auth/email/help`. Foi selecionado o projeto correto e descrito o erro, bem como o nome/remetente/reply-to/assunto pretendidos e a existência do HTML preparado. A página confirmou **Request Sent**. Não apresentou um número de caso. O contacto é o Gmail autorizado do proprietário; não foram enviados dados de clientes, códigos de ação, palavras-passe, tokens nem ficheiros. A página informa uma resposta normalmente em dois dias úteis, sem garantia de prazo. A ativação do novo desenho aguarda resposta/desbloqueio da Google.

O modelo personalizado só deve ser ativado depois de o Google desbloquear a configuração ou de existir um serviço de envio/SMTP autorizado pelo proprietário. Não mudar o fluxo de recuperação para um fornecedor ainda não configurado. Não criar serviços pagos nem pedir credenciais por mensagens.

## Receção de suporte

O proprietário autorizou encaminhar `suporte@all-shop.net` para o Gmail indicado na conversa, mantendo o endereço pessoal fora do código público de contactos. `SUPPORT_EMAIL`, em `constants.ts`, centraliza o endereço público. A página de devoluções anunciava incorretamente um endereço de outro domínio; foi corrigida no código.

O encaminhamento foi configurado na conta Cloudflare que contém `all-shop.net`, à qual o proprietário recebeu acesso por convite. A regra `suporte@all-shop.net` aponta para o Gmail autorizado, e o proprietário confirmou a receção de um teste na pasta de spam. Deve marcar esse teste como "Não é spam". A receção está comprovada; não confundir com o envio de mensagens automáticas personalizadas.

Antes da preparação do email, foi exportada uma cópia dos DNS para `C:/Users/filip/Downloads/all-shop.net.txt`. Foram acrescentados os três MX de encaminhamento e o DKIM próprio da Cloudflare. O SPF foi integrado num único registo: `v=spf1 include:_spf.firebasemail.com include:_spf.mx.cloudflare.net ~all`. Os registos da loja, os dois CNAME DKIM do Firebase e as verificações existentes foram preservados. Os MX e o SPF integrado foram confirmados por consulta pública de DNS. O acesso recebido não é uma transferência de propriedade do domínio.

Em alterações futuras, preservar os registos do site e a autorização SPF existente do Firebase (`include:_spf.firebasemail.com`); não criar dois registos SPF concorrentes nem substituir a autorização existente sem a integrar com o serviço novo. Testar a receção a partir de uma conta diferente do destino. Receção de suporte e envio dos emails automáticos são configurações separadas.

## Ferramenta de configuração

`node scripts/configure-auth-email.cjs` lê apenas o estado público relevante, sem imprimir tokens ou a configuração completa de autenticação. Usa a sessão já autorizada do Firebase CLI. `FIREBASE_TOOLS_LIB` pode indicar outra instalação do CLI.

`--apply` tenta alterar exclusivamente o modelo de recuperação, preservando DNS, SMTP, URL da ação, outros modelos, contas, palavras-passe e configurações de autenticação. Está atualmente bloqueado pelo Firebase, conforme indicado acima. Não envia emails.

## Verificação visual

`node tests/authEmailBranding.test.mjs` com Playwright disponível, ou com `PLAYWRIGHT_MODULE` a apontar para a instalação existente. Verifica 320, 390 e 700 px nos temas claro e escuro, sem enviar emails nem usar códigos reais.

A aparência exata pode variar no Apple Mail, Gmail e Outlook: pré-visualização num navegador não substitui uma mensagem real de teste depois da ligação do serviço de envio.
