# Confirmação de encomendas e acompanhamento

O último passo do checkout tem uma única ação de compra: **Confirmar encomenda**. Mantém o resumo de artigos, descontos, portes, total, método de pagamento, prazo e aceitação das condições com obrigação de pagamento. Os contactos por mensagem aparecem depois da compra estar registada.

A confirmação usa a rota transacional existente `finalize-order`: guarda a encomenda em `Processamento`, converte a reserva do carrinho em reserva da encomenda e envia os avisos habituais da administração e Telegram. Não depende de o cliente abrir uma aplicação ou enviar mensagem. A resposta canónica do servidor fornece o número e o total apresentados. Mantêm-se a referência idempotente, a proteção contra duplo clique e as validações de preços, stock e cupões.

A página de confirmação mostra o número, o total e o próximo passo: combinar pagamento e entrega/levantamento com a equipa. Não efetua cobrança nem declara pagamento recebido. WhatsApp e Telegram são opcionais, com apenas a referência e um pedido de acompanhamento preenchidos na conversa. O Telegram de apoio é `https://t.me/AllShopSuporte`; os outros acessos existentes ao grupo não foram alterados.

Abrir uma conversa não chama uma API de alteração de encomendas e não grava um indicador de mensagem enviada. A área do cliente apresenta as mesmas ações nos pedidos por pagar e no saldo de alterações. Mantém também o acompanhamento de cobrança expedida sem confirmação prévia de pagamento. Pedidos pagos/concluídos/cancelados deixam de mostrar a orientação de pagamento. Pré-reservas mantêm o fluxo próprio.

Pedidos antigos em `A confirmar` continuam a poder ser confirmados explicitamente na loja, sem exigir uma declaração de envio de mensagem. A rota existente continua a verificar a validade do pedido/reserva.

## Navegador, PWA e Android

No navegador/PWA, os contactos abrem noutro separador. Na APK usam navegação externa HTTPS, tratada pelo `ACTION_VIEW` do Capacitor, preservando a WebView. Não há callbacks de retorno que alterem o pagamento ou o estado do pedido.

A última confirmação pode ser recuperada durante 24 horas no mesmo dispositivo, separada por conta/convidado. Guarda apenas referência, total, data e métodos de pagamento/entrega; não guarda moradas, contactos pessoais, tokens ou prova de pagamento. Um novo carrinho e uma mudança de conta não reapresentam a confirmação anterior como um novo checkout. O estado atual continua a ser o do servidor, consultado na área do cliente.

## Merchant Center

Verificação técnica baseada nos requisitos oficiais consultados em 30/12/2026:

- A compra termina no site, com confirmação imediata. WhatsApp/Telegram não são necessários para concluir o pedido.
- Continuam disponíveis os métodos convencionais existentes, incluindo cobrança e pagamento no levantamento. As condições, despesas e total são mostrados antes da confirmação.
- A confirmação apresenta estimativa de entrega para envio e explica a combinação do levantamento com a equipa. A cobrança não é apresentada como pagamento já recebido.
- Mantêm-se checkout como convidado, moeda EUR, preços e stock validados pelo servidor, HTTPS e os links existentes para condições e apoio.

Referências: [checkout incompleto](https://support.google.com/merchants/answer/10249082?hl=en), [requisitos de checkout](https://support.google.com/merchants/answer/9158778?hl=en), [mensagens pré-preenchidas no Telegram](https://core.telegram.org/api/links#public-username-links).

Esta verificação do fluxo não é uma aprovação da conta Google. Não altera configurações do Merchant Center nem pede uma revisão. O feed, a correspondência de variantes/preços/disponibilidade e as restrições de entrega continuam cobertos pelos testes existentes.

## Validação

- `npm run check`: TypeScript, regressões, compilações loja/admin, stock, reservas, notificações e estrutura Android.
- `npm run test:checkout-browser`: checkout móvel/desktop, PWA em modo standalone, ligações nativas simuladas, confirmação antes das mensagens, falha e repetição com a mesma referência, duplo clique, total canónico, restauro da confirmação e estados da área do cliente. Chrome com Playwright indicado por `PLAYWRIGHT_MODULE` quando necessário.
- `npx tsx tests/merchantFeed.test.ts`: regressões do feed e entrega continental.
- `npx tsx tests/loyaltyWalletTransaction.test.ts`: reversões de saldos, pontos e utilização, sem alterações no programa.
- `tests/directCheckoutDom.test.mjs`: confirmação única, duplo clique e repetição, com JSDOM indicado por `JSDOM_MODULE` quando necessário.
- Compilação real de uma APK de debug com Java 21, Android SDK e `assembleDebug`, incluindo os novos recursos web e a configuração Firebase Android existente. Não havia dispositivo Android ligado nem AVD configurado; a abertura de WhatsApp/Telegram instalados não foi ensaiada num aparelho real. A escolha de navegação nativa foi coberta no teste de interface e confrontada com o encaminhamento `ACTION_VIEW` do Capacitor.

A APK compilada é um artefacto de validação local, não uma publicação na Google Play. A versão Android instalada usa recursos web incluídos na aplicação; precisará de uma nova versão Android para receber este checkout. Publicar apenas o site não atualiza esses recursos.

Os testes de encomendas usam dados isolados e respostas controladas. Não criam compras, pagamentos ou mensagens reais. A IziGO mantém a configuração de testes do preview; a confirmação da compra não cria envios IziGO automaticamente.
