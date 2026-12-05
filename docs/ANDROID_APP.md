# Aplicação Android da All-Shop

A aplicação oficial usa Capacitor e inclui o `dist/` da loja dentro da APK/AAB. Não usa `server.url` em produção.

## Identidade

- Nome: `All-Shop`
- Package ID: `pt.allshop.app`
- Versão atual: `1.1.6` (`versionCode 10106`)
- Android mínimo: 7.0 / API 24
- Target: API 36

## Criar uma APK de teste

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
