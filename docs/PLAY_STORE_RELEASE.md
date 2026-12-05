# Publicação da All-Shop na Google Play

## Identidade que não deve mudar

- Nome: All-Shop
- Package ID: `pt.allshop.app`
- Formato de publicação: Android App Bundle (`.aab`)
- Assinatura: Google Play App Signing
- Upload alias: `all-shop-upload`
- Target SDK: Android 16 / API 36

O Android aceita uma atualização apenas quando ela pertence ao mesmo package ID e é assinada pela mesma app signing key. Na configuração recomendada, a Google guarda essa chave e assina todas as versões entregues aos clientes. A chave local serve apenas para autorizar uploads.

## Primeira publicação

1. Na conta correta da Play Console, criar uma nova aplicação chamada **All-Shop**.
2. Selecionar aplicação, idioma principal Português (Portugal) e o modelo gratuito, se a app não for vendida.
3. Criar uma versão em **Teste interno**.
4. Manter a opção padrão **Play App Signing / chave gerada pela Google**.
5. Carregar `artifacts/android/all-shop-play-signed.aab`.
6. Adicionar os emails dos primeiros testadores.
7. Instalar exclusivamente pelo link de teste da Google Play.
8. Nas versões seguintes, aumentar sempre o `versionCode` e voltar a gerar o AAB com a mesma upload key.

Não criar outra aplicação caso a chave de upload seja perdida: pedir **reset da upload key** dentro da Play Console.

## Conteúdo da ficha

- Política de privacidade: `https://www.all-shop.net/#privacy`
- Site: `https://www.all-shop.net`
- Categoria sugerida: Compras
- Ícone: `resources/icon.png`
- Email de suporte: confirmar na Play Console antes da publicação
- Capturas: obter num Android real depois de instalar pela faixa de teste interno

## Formulários obrigatórios a rever

- Acesso à aplicação: a loja pode ser consultada sem conta; explicar as áreas que exigem login.
- Anúncios: declarar de acordo com o comportamento real da aplicação.
- Público-alvo e conteúdo: indicar o público real; a All-Shop não deve ser apresentada como aplicação infantil.
- Classificação etária: preencher o questionário da Play Console.
- Segurança dos dados: declarar os dados efetivamente usados no checkout e na conta, incluindo nome, email, telefone, morada, histórico de compras, avaliações e mensagens de suporte, conforme aplicável.
- Eliminação de conta/dados: confirmar que o fluxo e a política publicados correspondem ao que é declarado.

As respostas destes formulários devem refletir o comportamento real e a configuração do Firebase/Vercel no momento da publicação; não devem ser copiadas automaticamente sem revisão.

## Atualizações internas da aplicação

A app já inclui Google Play In-App Updates:

- prioridade 0–3: atualização flexível;
- prioridade 4–5: atualização imediata;
- o teste só funciona quando a instalação veio da Google Play e existe uma versão superior na mesma faixa.

## Antes de promover para produção

1. Testar registo/login, carrinho, reserva de stock, checkout, Telegram e regresso à app.
2. Confirmar modo claro/escuro, ícone e splash em pelo menos dois telemóveis.
3. Confirmar que o AAB apresenta package `pt.allshop.app` e um `versionCode` novo.
4. Fazer backup da pasta privada `Documentos\All-Shop Google Play` em dois locais seguros.
5. Guardar na documentação privada da empresa os certificados apresentados em **Configuração > Assinatura da app** na Play Console.
