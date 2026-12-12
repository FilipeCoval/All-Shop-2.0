# Aplicação Android da All-Shop

A aplicação oficial usa Capacitor e inclui o `dist/` da loja dentro da APK/AAB. Não usa `server.url` em produção.

## Identidade

- Nome: `All-Shop`
- Package ID: `pt.allshop.app`
- Versão no código: `1.1.8` (`versionCode 10108`); confirmar sempre em `android/app/build.gradle` antes de distribuir.
- Android mínimo: 7.0 / API 24
- Target: API 36

## Criar uma APK de teste

### Notificações Android: configuração obrigatória

O código integra `@capacitor/push-notifications` e o canal `allshop_alerts`, incluindo som e apresentação em primeiro plano. Uma APK antiga não ganha este módulo só por atualizar o site.

Antes de compilar, no Firebase `allshop-store-70851`, abrir Definições do projeto → As suas aplicações → Android `pt.allshop.app`. Se ainda não existir, registar uma aplicação Android com esse package ID exato. Descarregar `google-services.json` e colocá-lo em `android/app/google-services.json` (ignorado no Git). Não usar uma chave privada de conta de serviço nem o token Telegram.

O script valida projeto e package ID e bloqueia a compilação se faltar esta configuração. O ficheiro foi obtido pela sessão Firebase autorizada e guardado localmente em 12/12/2026, sem o incluir no Git. A versão 1.1.8 acrescenta o módulo nativo; manter a assinatura existente, sem criar outra chave. Testar a receção real com a APK em primeiro plano, em segundo plano e com o ecrã bloqueado antes de publicar na Play Store.

Para criar uma APK com a assinatura existente: `npm run android:apk`. Resultado: `artifacts/android/all-shop-signed.apk`. `npm run android:debug` usa a assinatura de desenvolvimento e não substitui uma instalação com assinatura de produção.

### Verificação das notificações nos aparelhos

- Admin: em cada aparelho, iniciar sessão e ativar os alertas. Em Marketing, escolher «Só administradores (teste)» e «Verificar destinatários (sem enviar)» antes do envio de teste.
- Clientes: Meu perfil → Notificações → «Ativar neste aparelho». O consentimento para campanhas é da conta; a autorização do sistema é individual por aparelho.
- iPhone/iPad: iOS 16.4 ou posterior, PWA adicionada ao ecrã principal e autorização dentro dessa PWA. Uma página normal aberta no Safari não equivale a uma PWA instalada.
- PC/PWA: permitir notificações no navegador e nas definições do sistema. Não perturbar, suspensão, poupança de bateria ou bloqueios do fabricante podem atrasar ou silenciar alertas.
- «Aceite pelo serviço» é a resposta do FCM, não confirmação de apresentação física. Verificar receção e abertura do destino no PC, Motorola e iPhone. Nunca usar clientes reais para ensaios.

Os testes isolados são `npx tsx tests/pushDelivery.test.ts`, `npx tsx tests/pushDevices.test.ts` e `node tests/pushBrowser.test.mjs` (com Playwright disponível). Não enviam notificações reais.

```powershell
npm run android:debug
```

Resultado: `artifacts/android/all-shop-debug.apk`.

O script procura Java 21 em `JAVA_HOME` ou em `.tools/jdk-*`, deteta o Android SDK e sincroniza o `dist/` antes de compilar.

## Criar o bundle da Google Play

Na primeira configuração, crie a chave de upload:

```powershell
npm run android:setup-play-signing
```

O script guarda a chave, o certificado público e as instruções de backup em `Documentos\All-Shop Google Play`. Recusa substituir uma chave que já exista.

Depois:

```powershell
npm run android:bundle
```

Resultado local: `artifacts/android/all-shop-play-signed.aab`.

Antes de enviar uma versão à Play Console:

1. aumentar `versionCode` e `versionName` em `android/app/build.gradle`;
2. confirmar que a chave de upload continua guardada fora do Git;
3. gerar o AAB assinado;
4. publicar primeiro numa faixa de teste interno;
5. confirmar a atualização a partir de uma instalação feita pela Google Play.

Nunca guardar a palavra-passe ou o ficheiro da chave no GitHub. Os formatos `.jks`, `.keystore` e `android/keystore.properties` estão ignorados.

Na Play Console deve ser ativado o **Play App Signing**. A Google gera e protege a chave de assinatura da aplicação; a All-Shop conserva apenas a chave de upload. O package ID `pt.allshop.app` e a aplicação criada na Play Console não podem ser trocados entre versões.

A APK de debug é assinada com uma chave de teste diferente. Quem a instalar manualmente terá de a desinstalar uma vez antes de instalar a primeira versão proveniente da Google Play. Depois disso, as atualizações da Play não apagam dados nem exigem reinstalação.

## Atualizações dentro da aplicação

O plugin `AppUpdatePlugin` usa a biblioteca oficial Google Play In-App Updates:

- prioridade 0–3: atualização flexível, com opção “Mais tarde”;
- prioridade 4–5: atualização imediata;
- depois do download flexível, a app apresenta “Reiniciar e instalar”.

Este mecanismo só pode ser testado numa aplicação instalada pela Google Play e com uma versão superior disponível na mesma faixa de testes. Uma APK instalada manualmente não pertence à Play Store.

## Telegram

Ao abrir Telegram ou WhatsApp, a All-Shop guarda temporariamente a mensagem e o passo atual. Ao regressar à app, o checkout continua no passo “Já enviei o pedido”. O registo é removido quando o cliente confirma o envio.

## Ícones e ecrã de arranque

As fontes ficam em `resources/`. Para voltar a gerar os recursos Android:

```powershell
npx capacitor-assets generate --android --assetPath resources --iconBackgroundColor "#fffdf9" --iconBackgroundColorDark "#071427" --splashBackgroundColor "#fffdf9" --splashBackgroundColorDark "#071427" --logoSplashScale 0.34
```

## Verificação completa

```powershell
npm run check
npm run android:debug
```
