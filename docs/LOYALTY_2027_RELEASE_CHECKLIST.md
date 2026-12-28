# Fidelização 2027 — condições de lançamento

- A apresentação pública aprovada pode ser publicada antes da ativação financeira. Não ativar créditos, utilização de saldo, novas campanhas nem comissões sem concluir as validações das regras Firestore, pagamentos e transações reais num ambiente isolado.
- A flag privada ALLSHOP_LOYALTY_WRITE_ENABLED só permite novas operações de carteira/campanhas em produção, não em previews Vercel. Não está configurada por esta alteração.
- Migrar os fluxos antigos de AllPoints para operações autorizadas pelo servidor, incluindo compras, avaliações, aniversário, convites, vouchers e ajustes, antes de restringir alterações de loyaltyPoints, totalSpent e tier pelo cliente. Também validar as regras das coleções de comprovativos, campanhas e histórico.
- Confirmar saldos, códigos, associação direta, filtros de campanha, custos, pagamentos, 14 dias após entrega e margem mínima em base de dados isolada; testar concorrência, fraude, cancelamento e devoluções parciais.
- Os novos créditos são atribuídos na conferência administrativa; não são adiantados por pedidos não verificados. Comprovativos v2 cobrem o checkout normal; falta integrar pré-reservas e vendas manuais autenticadas. Não atribuir retroativamente sem prova de elegibilidade.
- As conquistas anuais fecham após a mudança de ano, de forma idempotente ao consultar o perfil ou a administração. Rever manualmente compras antigas não corroboradas; confirmar fecho global antes de ativar. Nenhuma medalha de 2026 é fechada antes de 1 de janeiro de 2027. O fecho de conquistas é independente da flag monetária; apenas em produção (ou fixtures locais), nunca em previews.
- Não criar campanhas de demonstração em produção. O simulador é só de leitura. As campanhas reais devem ser configuradas pelos administradores.
- A restituição integral de cupões e pontos de campanhas novas está associada ao comprovativo de checkout; validar casos legados e pós-venda parcial antes da ativação.
