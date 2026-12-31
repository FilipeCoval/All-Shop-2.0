# Atualizações silenciosas e seguras da loja

A primeira implementação obrigatória podia deixar o cliente preso em “A atualizar a loja”: o sinalizador `updating` não era libertado em todos os caminhos de falha e impedia a recuperação da interface; o worker também aguardava respostas das páginas durante a ativação. Uma aba com pedido pendente podia atrasar a ativação de que os seus próprios pedidos dependiam. Recarregar reiniciava os sinalizadores, explicando a recuperação com F5.

## Processo atual

- A loja compara a versão em segundo plano ao abrir, regressar e periodicamente, sem esconder o conteúdo, bloquear a navegação ou mostrar um aviso permanente.
- Prepara o worker e verifica que o HTML e o bundle mais recente estão realmente disponíveis. Um ficheiro de metadados novo com HTML/JS ainda em cache não provoca recarregamento prematuro.
- Só aplica a versão num momento seguro: sem checkout aberto, sem formulário alterado/focado, sem pedido de escrita em curso e depois de um breve período sem interação.
- Campos alterados continuam na página. Um formulário só deixa de impedir a atualização quando é guardado com sucesso, reposto ou retirado da página. Campos editados depois de um pedido começar não são considerados guardados por esse pedido.
- O carrinho, a referência e o rascunho do checkout mantêm os mecanismos existentes. O pedido do cliente nunca é repetido, cancelado ou reenviado pelo atualizador.
- Falhas/timeout de rede, metadados inválidos, rollback e cache desatualizada deixam a página utilizável. Os sinalizadores de preparação/aplicação são libertados e a verificação é repetida, com intervalo entre tentativas de navegação.
- O worker não espera por abas na ativação. Comunica a disponibilidade; os clientes novos decidem quando podem aplicar. O protocolo anterior é suportado para recuperar o checkout e pedidos de abas da versão afetada, sem navegar à força quando uma aba não responde.
- Recursos com nome baseado no conteúdo são mantidos em caches de versão, permitindo que uma aba ainda em utilização carregue os seus chunks antigos após outra aba atualizar. Não são reutilizados HTML ou respostas API antigos por esta rota.

O texto inicial de SEO mantém-se no HTML e sem JavaScript, mas fica oculto durante o arranque com JavaScript. O logótipo é mostrado até ao primeiro commit do React. As melhorias de moradas, confirmação única e nomes públicos de variantes mantêm-se.

Uma APK utiliza recursos incluídos no binário e precisa de uma nova versão Android para receber alterações. Uma aplicação suspensa pelo sistema operativo só volta a verificar quando o sistema a executar. Sem rede não se consegue obter código novo, mas o atualizador não mantém a navegação bloqueada.

## Validação

`npm run test:updates-browser` cobre desktop e PWA móvel simulada, preparação silenciosa, várias abas, formulário alterado, checkout aberto, pedido de encomenda em curso, recuperação de cliente anterior, falhas de rede e HTML/JS desatualizados em cache, sem repetição de pedidos.

`npm run test:checkout-browser` cobre a morada, referência, confirmação única, idempotência da interface e rascunhos; `npm run test:postal-browser` cobre as sugestões e avisos. `npm run check` executa as restantes regressões e builds. Os testes usam pedidos e encomendas simulados; não são testes num telefone físico.
