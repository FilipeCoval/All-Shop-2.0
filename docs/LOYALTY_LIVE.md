# Fidelização — transição 2027

## Regras de produção

- Início em 01/01/2027 às 00:00 em Portugal continental. Apenas encomendas novas com data elegível e recibo privado de criação no checkout nessa data ou depois podem entrar na nova progressão. Uma encomenda de 2026 entregue ou alterada em 2027 continua excluída.
- Os três níveis e pontos existentes mantêm-se. 2026 encerra no máximo em Ouro; não há medalhas Platina, Diamante ou Mestre para esse ano. A área pública apresenta o desenho dos seis cartões da preview uma única vez, mostrando o nível atual real, requisitos, multiplicadores e benefícios. Os novos benefícios estão identificados como ainda indisponíveis.
- Administração → Fidelização: consulta e conferência de novas encomendas; as antigas não entram na fila elegível. A confirmação privada é transacional e idempotente e nunca credita uma carteira. Uma alteração dos dados invalida a confirmação. Referências duplicadas, pós-venda, custos sem prova ou identidade inválida ficam excluídos ou pendentes.
- Administração → Cupões: simulador com catálogo e custos reais, normal por defeito (zero AllCoins). Apenas cenários explicitamente marcados como Mestre simulam 1% pessoal e/ou comissão direta de Mestre embaixador ativo sobre contribuição. Não credita recompensas, modifica cupões nem altera stock.
- O recibo privado `loyalty_checkout_receipts_v1` exige identidade e data de origem registada pelo servidor. Encomendas manuais e pré-reservas sem prova continuam bloqueadas até integração. O custo de transporte comprovado pode ser registado separadamente em `loyalty_actual_freight_v1`; não substitui o custo estimado. Levantamento em loja tem portes zero.
- O endpoint autenticado de progressão só considera encomendas novas conferidas e não devolve custos, margem, nem informação de outros clientes. A projeção não confere um escalão ou benefício real. Antes do lançamento não considera qualquer compra verificada.

## Limites e próximos passos

Não foram migrados pontos, alterados saldos, atribuídos escalões novos, nem creditadas recompensas. A carteira, comissões de embaixadores, bónus único de 100 AllPoints, critérios no checkout, reversões, benefícios prioritários, notificações e medalhas anuais definitivas ainda precisam de integração e validação no servidor. A futura atribuição deve exigir que o cliente já fosse Mestre no momento da compra, e para comissão também que fosse embaixador ativo e o convidado estivesse associado. A compra que promove a Mestre não recebe retroativamente o benefício. O sistema atual permanece em vigor até a transição segura, sem segundo bónus.

A coleção `loyalty_verified_orders_v1` não é uma carteira. A ativação monetária exige fonte de pagamento e entrega autorizada pelo servidor, regras de acesso, ledger, reservas, reversões e testes de concorrência. Não importar perfis fictícios da preview para produção, nem tratar projeções como direitos a desconto.

Testes específicos: `node --import tsx tests/liveLoyalty.test.ts`, `node --import tsx tests/liveLoyaltyTransaction.test.ts`, `node --import tsx tests/loyalty2027Presentation.test.tsx`. Reutilizar os testes de checkout, inventário, expedição, cancelamentos, pós-venda e SEO.

## Recuperação da apresentação e benefícios aprovados

- Área pública com a apresentação do clube, carteira informativa, percurso de seis escalões, conquistas anuais, campanhas, atendimento e pré-reservas. Sem dados fictícios ou histórico inventado.
- Conquistas: perfil privado, confirmação administrativa individual de anos já encerrados, registo de auditoria, visibilidade opcional e medalhas confirmadas nas avaliações (nunca projeções). A medalha de 2026 só pode ser atribuída depois do fecho do ano. A confirmação não modifica pontos nem escalões.
- Campanhas: configuração em Cupões, segmentação por escalão mínimo ou exato, janela de acesso antecipado, período, limite pessoal, produto específico e exclusão de filamentos por defeito. Verificação de elegibilidade e consumo no servidor durante o checkout; campanhas apenas em 2027, sem criação automática de descontos. As novas campanhas exigem escalão confirmado em registo privado, não uma projeção ou um valor modificável pelo cliente. A utilização conta ao registar a encomenda; ainda não foi ligada à devolução automática da utilização em cancelamentos.
- Suporte: ordenação de pedidos em aberto, urgência manual primeiro, escalão Ouro ou superior como prioridade adicional. Pré-reservas: ordenação e etiqueta de Diamante/Mestre sem retirar reservas existentes. Não atribui automaticamente novos escalões.
- Notificações: preferências na conta, respeitadas no envio de notificações atuais por categoria. Preferências relativas ao novo programa ficam guardadas; os respetivos eventos ainda não são emitidos.
- AllCoins e embaixadores continuam informativos até à integração segura do ledger, da associação vitalícia e da utilização/reversão. Não se alteram os pontos, os escalões nem os saldos existentes.
