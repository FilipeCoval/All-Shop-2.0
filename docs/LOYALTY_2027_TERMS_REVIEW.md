# Revisão de lançamento 2027 — 28/12/2026

## Estado
- Validado pelo proprietário: alerta sonoro Telegram e barra de progresso principal. Não modificar.
- Imagens de fundos de catálogo: adiadas a pedido do proprietário.
- Esta alteração é de documentação e apresentação. Nenhuma ativação, migração, alteração de preços, inventário, carteira ou encomendas. Não publicar sem validação.
- Critérios conferidos com `src/domain/liveLoyalty.ts`, `src/domain/loyaltyRewards.ts`, `src/server/loyaltyWallet.ts` e regras de campanhas. Compras e benefícios do novo programa sujeitos à ativação real, e não apenas à mudança de data. Não acumula AllCoins com quaisquer cupões.
- Regras de embaixador: 1% da contribuição real, não 1% da receita. Convite associado antes da primeira compra de novo cliente; qualificação ≥50 € em produtos pagos e margem ≥5%. 100 AllPoints ao convidado; sem comissões indiretas. Recompensa própria Mestre: 1% dos produtos pagos. A elegibilidade Mestre/embaixador é registada à data da encomenda. Não revelar objetivos internos de contribuição para escalões superiores.
- Não se promete confirmação automática no 14.º dia, nem prazo fixo de suporte ou pré-reserva garantida.

## Bloqueadores do lançamento real
- Ativação explícita do programa e validação em ambiente de teste com configuração separada. Testes ponta-a-ponta: adesão, convite, compra, entrega, conferência de custos e pagamento, qualificação após 14 dias, crédito, utilização, cancelamento e correção/reversão. Testar reprocessamento e concorrência, custos por conferir, casos de pós-venda e devoluções parciais. O regulamento não promete que devoluções parciais sejam automaticamente processadas.
- Validar as medalhas anuais após fecho do ano; verificar preferência de visibilidade em avaliações existentes/novas.
- Conferir campanhas por escalão com contas de teste; filamentos excluídos por defeito, sem criar campanhas reais automaticamente. Verificar prioridade do suporte e das pré-reservas, notificações e ligações.
- Confirmar comportamento do antigo programa de convites na transição e o texto apresentado no perfil/checkout. Não decidir caducidade de pontos ou AllCoins sem aprovação expressa.

## Revisão jurídica complementar (não concluída)
As cláusulas gerais existentes ainda devem ser verificadas com os dados do comerciante e apoio jurídico. Em particular:
- Identificação do vendedor, morada, contactos, identificação fiscal quando aplicável; informação sobre devoluções, condições de pagamento, reclamações e entidade de resolução alternativa de litígios aplicável (DL 24/2014, Lei 144/2015).
- Direito de livre resolução: não condicionar genericamente à embalagem intacta. A lei distingue inspeção necessária, eventual depreciação por manipulação excessiva e exceções identificadas (DL 24/2014, arts. 10–17). A cláusula de foro exclusivo de Lisboa deve ser revista face aos direitos dos consumidores.
- Validar a informação de envios, IVA, garantias, meios de pagamento e levantamento de acordo com a operação real, sem inventar dados.
- Privacidade: a proposta acrescenta finalidades de fidelização efetivamente conhecidas. Ainda é necessário confirmar identidade do responsável, bases jurídicas, retenção, destinatários/transferências, direitos e autoridade de controlo, meios de exercício e política de cookies (RGPD, art. 13). Rever a transparência da associação por recomendação e a sua conservação.
- As comunicações devem descrever corretamente a disponibilidade e as condições de benefícios (DL 57/2008).
