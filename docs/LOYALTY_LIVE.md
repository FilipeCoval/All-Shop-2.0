# Fidelização — ligação dos dados reais

## Disponível nesta versão

- Administração → Fidelização: consulta das encomendas reais, UID de cliente, custo de aquisição, portes, cashback recebido, pós-venda, prazo de 14 dias, projeção dos seis níveis e comissão teórica de 1% sobre a contribuição. Nenhum registo fictício.
- Conferência pelo administrador: o servidor lê os documentos originais numa transação e só guarda uma confirmação privada se os dados continuarem iguais. Confirmação idempotente por referência; retirar a conferência não modifica encomendas. Qualquer alteração no registo ou no cálculo invalida a confirmação. Para evitar dupla contagem, encomendas com pós-venda, referências duplicadas, unidades sem identificação ou valor em falta ficam pendentes de análise.
- Cliente → AllPoints: consulta autenticada apenas das próprias encomendas conferidas, por UID verificado no servidor. Apresenta a progressão prevista sem disponibilizar custos, margens ou movimentos de terceiros. O programa atual, com os seus três níveis e saldo de pontos, permanece em vigor.
- Administração → Cupões: simulador com preços e variedades do catálogo real, lotes recebidos ou em trânsito selecionados explicitamente, cashback recebido, custo de transporte a introduzir, desconto e impacto das recompensas previstas. Não altera cupões ou stock.

## Limites e próximos passos

A coleção `loyalty_verified_orders_v1` não é uma carteira. A leitura/escrita é administrativa pelas regras atuais do repositório, e a API de cliente só devolve a projeção mínima autenticada. Não foram efetuadas escritas na base real durante os testes. Não enviar custos pela API de cliente nem considerar a projeção um direito a desconto.

As regras atuais permitem criar documentos de encomenda diretamente e alterar campos financeiros do perfil próprio; os custos de transporte antigos podem ser estimativas. A ativação de AllCoins, comissões de embaixadores, bónus de 100 AllPoints, critérios de checkout/campanhas e reversões exige registo privado transacional e fonte de pagamento e entrega autorizada pelo servidor. Não migrar saldos para a carteira nem atribuir recompensas retroativamente a partir de dados graváveis pelo cliente. É necessário testar a reserva/consumo concorrente, devolução/reembolso, fraude e regras efetivamente publicadas. Mantêm-se o sistema de convites antigo e os pontos existentes até à transição segura, sem introduzir um segundo bónus.

Por fazer: novos benefícios efetivos, associação dos embaixadores, carteira e resgate AllCoins, campanhas segmentadas no checkout, filas prioritárias de stock e suporte, notificações e medalhas anuais definitivas. Não fechar 2026 antes do final do ano. Não apresentar a previsão como uma medalha atribuída.

Testes específicos: `node --import tsx tests/liveLoyalty.test.ts`. Reutilizar os testes de checkout, inventário, expedição, cancelamentos, pós-venda e SEO. Não usar os dados fictícios da preview para validar vendas reais.
