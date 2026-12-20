# Proposta de fidelização — preview privada da Vercel

A página `/fidelizacao-teste.html` é uma simulação funcional independente. É emitida apenas quando `VERCEL_ENV=preview` (ou execução de desenvolvimento/`ALLSHOP_LOYALTY_PREVIEW=1` fora da produção). Nenhuma nova função acede a Firebase, Supabase, APIs de produção, pedidos reais, pagamentos ou stock. Não modifica o programa AllPoints existente. O estado local desta demo pode ser reposto e não é partilhado entre navegadores.

## Percurso sugerido

1. Abrir **Área do cliente** e alternar os sete perfis de teste. Ver pontos, carteira AllCoins, seis níveis, vouchers e embaixadores.
2. Escolher Diogo (Diamante perto de Mestre). Criar encomenda com margem suficiente, entregar em **Administração**, avançar prazo. Confirmar promoção; esta compra não recebe AllCoins pessoais retroativamente.
3. Escolher Ana (Mestre). Criar compra, utilizar parte dos 12,50 AllCoins demonstrativos e verificar o saldo reservado, cashback pendente, entrega e confirmação.
4. Escolher Cliente novo, inserir ANA01 na simulação de compra. Ver a comissão pendente da Ana e o bónus de convite na primeira compra confirmada. O link de teste partilhado abre a simulação de checkout, não o registo real.
5. Fazer devolução parcial/total e ver as reversões; se os créditos já estiverem gastos, o saldo contabilizado pode ficar negativo e bloqueia novas utilizações.
6. Alterar regras na administração, voltar à área de cliente e analisar a progressão. Repor no topo para repetir cenários.

## Propostas usadas nesta demo (a aprovar)

- Bronze/Prata/Ouro preservam os requisitos atuais (0, 250 €, 600 € gastos) e multiplicadores 1×/1,25×/1,5×. Escalões iniciais já conquistados não descem; os níveis superiores requerem Ouro e contribuição de 300/600/1000 €; progressão pública aproximada, sem divulgar valores exatos de custo.
- 1% pessoal para membros Mestre e 1% de comissão exclusivamente direta para Mestre que aderiu; ambos sobre produtos efetivamente pagos, excluindo portes e descontos. Margem mínima de 5%, prazo de 14 dias após entrega e exclusão manual de compras configuráveis. São hipóteses para avaliação, não termos comerciais publicados.
- Pontos de convite 50/25 após primeira compra elegível confirmada, sem pagamento por registo. Sem autorreferência; sem cadeia de afiliação.
- 1 AllCoin corresponde a 1 € de desconto; não é dinheiro, não pode ser comprado, levantado ou transferido. A demo permite combinar pontos ganhos com cashback, mas impede usar voucher AllPoints e AllCoins na mesma compra. Utilização de AllCoins apenas para produtos e reservas na criação da encomenda fictícia; devoluções revertem proporcionalmente. Dinheiro e AllCoins internamente usam inteiros em cêntimos. As regras vigentes no momento da compra ficam registadas.
- Contribuição comercial usa receita efetiva dos produtos e portes menos custo dos produtos e envio; devoluções parciais assumem regresso de produtos em bom estado, custo proporcional e portes não devolvidos. Não é lucro contabilístico. Recompensas atribuídas são registadas separadamente.

## Antes de uma futura produção

Esta demonstração NÃO é uma implementação de crédito financeiro real. Após aprovação, definir termos comerciais/fiscais, fonte de custo histórico (lotes, cashback de fornecedor confirmado, portes, descontos, devoluções e custos sem dados), migração das contas/convites existentes e criar integração restrita no servidor. Usar a lógica pura como referência; não aceitar preços, custos, identidade, lucro, saldos ou eventos de entrega vindos do cliente. Exigir transações idempotentes, ledger de movimentos, reconciliação, regras de acesso, eventos de confirmação e devoluções reais, prevenção de fraude, proteção dos custos, expiração/reserva concorrente, testes de integração e base de dados isolada. Não ligar a demo à produção nem publicar sem autorização expressa.

Testes: `npm run test:loyalty-preview`, `npm run lint`, `VERCEL_ENV=preview npm run build`.
