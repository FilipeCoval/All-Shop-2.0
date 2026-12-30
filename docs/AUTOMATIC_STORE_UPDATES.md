# Arranque e atualização obrigatória da loja

O texto provisório da página inicial vinha do HTML de SEO em `index.html`, visível antes de carregar JavaScript/CSS. O conteúdo mantém-se acessível sem JavaScript e no HTML indexável; com JavaScript, fica oculto durante o arranque e surge uma apresentação simples com a marca até ao primeiro commit do React. O conteúdo renderizado pelo servidor nas páginas de produto/categoria continua preservado.

A loja e a PWA deixam de oferecer “Mais tarde” ou exigir “Atualizar agora”:

- A versão incluída na build é comparada com `admin-build.json`, consultado sem cache ao abrir, voltar à aplicação, recuperar ligação e a cada 30 segundos.
- Enquanto a versão não for verificável, a interface fica bloqueada. Sem rede, não se permite continuar a utilizar um checkout antigo. A verificação e recuperação são automáticas.
- O service worker instala/ativa a nova versão automaticamente e atualiza as janelas que controla, incluindo clientes da versão anterior que ainda esperavam por um botão. Uma janela que já tem a versão atual não é recarregada outra vez pelo worker.
- Pedidos de escrita da loja já em curso terminam antes de atualizar. O resultado é processado e não é reenviado automaticamente. A identificação existente da encomenda e as regras de idempotência continuam intactas.
- O carrinho continua no armazenamento existente. O formulário de checkout é preservado em `sessionStorage`, por conta e referência de carrinho, durante duas horas; só guarda campos permitidos e é eliminado na confirmação. Não guarda tokens nem dados de pagamento.
- Uma resposta desatualizada do servidor não provoca ciclos imediatos de recarregamento: mantém o bloqueio e repete automaticamente com intervalo.

Uma aplicação fechada/suspensa pelo sistema operativo só pode verificar atualizações quando o sistema a voltar a executar. Nenhum site consegue enviar código novo a um dispositivo sem internet. A APK usa uma build incluída no binário; estas alterações necessitam de uma nova versão Android distribuída pelos mecanismos da aplicação/Google Play. Não se compara o identificador web com o binário nativo.

## Nome público de variantes

`ProductVariant.displayName` permite corrigir a designação pública sem renomear `name`, que é a chave existente de lotes, reservas, preços e histórico. O editor apresenta “Nome apresentado”. A loja, resumo, carrinho, metadados e Merchant feed usam o nome público; os identificadores e URLs de variante permanecem estáveis. Ao confirmar, o servidor guarda `selectedVariantLabel` a partir do catálogo, sem confiar num nome enviado pelo cliente. Uma correção não reescreve encomendas antigas nem altera quantidades, S/N ou valores.

Para ELEGOO PLA Silk, a opção interna “Dourado Silk” pode passar a apresentar “Gold”, de acordo com a opção Silk Gold do fabricante: https://www.elegoo.com/products/elegoo-silk-pla-filament-1-75mm-colored-1kg .

## Validação

`npm run test:updates-browser` cobre arranque com JavaScript atrasado, conteúdo sem JavaScript, duas janelas (incluindo cliente antigo), desktop/PWA móvel simulada, troca de versões, pedido em curso, bloqueio offline/503, recuperação e ausência de reenvio/ciclos. Usa um servidor local e o mesmo código de atualização/worker, sem chamadas à loja real.

`npm run test:checkout-browser` inclui restauro de morada e referência após recarregar, sem reenviar. `npm run check` cobre nomes públicos, SKU estável no feed, label canónica do servidor, stock, reservas, cancelamento e notificações, além das restantes regressões e builds. Os testes não equivalem a ensaio num telefone físico.
