# Moradas no checkout

A implementação original (`d01091d`, branch `feat/checkout-moradas-pt`) não estava integrada em `codex/izigo-integration` nem em `main`. O checkout dessas versões ainda renderizava os campos antigos. Não era um problema de credenciais da IziGO ou apenas da cache.

Foram recuperados `CheckoutAddressFields.tsx` e `postalAddress.ts` e ligados ao estado existente de `CartDrawer`. A integração é seletiva: preserva a confirmação única da encomenda, os contactos posteriores, as notificações do servidor, as reservas e a restrição de entrega a Portugal continental.

- Pesquisa após completar os sete dígitos, com formatação `0000-000`, debounce, cancelamento e proteção contra respostas antigas.
- Preenchimento da localidade quando vazia ou previamente automática. Uma localidade escrita/guardada pelo cliente exige confirmação para ser substituída.
- Sugestões de ruas e avisos de localidade/rua divergente. Os avisos permitem manter uma morada válida que não conste da base de dados.
- Falhas, códigos desconhecidos e ausência de rede permitem preenchimento manual. A consulta externa não bloqueia a confirmação por indisponibilidade.
- Só o código postal é enviado a GEO API PT, sem credenciais, referência, rua, porta ou dados pessoais do cliente. Esta consulta não usa a API IziGO.

## Validação

`npm run check` inclui os testes unitários de moradas. `npm run test:postal-browser` cobre formatação, preenchimento, seleção de ruas, divergências, preservação de dados manuais, repetição e falhas em computador, ecrã móvel, tema escuro e modo standalone.

`npm run test:checkout-browser` testa o componente real de checkout até à confirmação, incluindo a morada no pedido, em computador, ecrã móvel, modo standalone e modo nativo simulado. As encomendas são capturadas por uma função local; não são enviadas ao servidor.

`npm run test:postal-pwa` gera uma build isolada do checkout com o service worker real da loja, verifica que controla a página e testa reabertura offline e preenchimento manual. Os testes usam Chromium/Chrome automatizado; não equivalem a instalação e utilização num telefone físico.

A APK usa `webDir: dist`, sem servidor remoto configurado. Precisa de uma nova build e distribuição, com aumento do `versionCode` para atualização Android/Play. Publicar o site não altera o conteúdo de uma APK já instalada. A versão de lançamento não foi alterada nesta integração.

## Publicação

Validar primeiro no preview. O preview usa a mesma base Firebase da loja: não criar encomendas reais para este teste. A IziGO deve manter a chave de testes e `IZIGO_MODE=test`.

A publicação autorizada do checkout é preparada em `codex/checkout-moradas-release`, a partir de `main`, com os dois commits de checkout/moradas selecionados. Não inclui os módulos de envios da branch `codex/izigo-integration`; estes permanecem no preview de testes. A confirmação de uma encomenda não cria envios IziGO. A publicação do site não distribui uma nova APK.
