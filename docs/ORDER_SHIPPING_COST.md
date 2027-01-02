# Correção do custo real dos portes

Administração → Encomendas → abrir encomenda → Resultado desta encomenda (ou Resultado previsto) → lápis junto a “Portes suportados”. O editor abre dentro do mesmo resumo e indica o total pago à transportadora e os portes cobrados ao cliente. Aceita vírgula ou ponto, até duas casas decimais, incluindo zero. É o custo total do envio original, não um acréscimo nem os portes de uma devolução/substituição.

O endpoint administrativo `update_store_shipping_cost` só escreve `storeShippingCost` e os metadados de revisão na encomenda. Não altera `total`, `shippingCost`, artigos, estados, stock ou pagamentos. A revisão protege contra uma segunda sessão; repetir a mesma correção já concluída é idempotente. Cada alteração tem auditoria com custo anterior/novo.

O mesmo preparador transacional serve o lápis e a opção de portes reais da Fidelização. O registo privado `loyalty_actual_freight_v1` é sincronizado na mesma transação. As recompensas anteriormente atribuídas são revertidas uma vez e a conferência anterior é invalidada; os AllCoins/cupões utilizados no checkout não são restituídos por esta correção. A nova atribuição exige conferência administrativa e continua sujeita aos critérios do programa.

Os relatórios e o detalhe usam o custo corrigido, descontando os portes cobrados ao cliente conforme a regra existente. Encomendas entregues entram nos resultados financeiros; outras mostram resultado previsto. Para pós-venda, a fotografia financeira original e os movimentos ficam intactos: apenas a projeção do resultado passa a usar o custo corrigido quando existe uma revisão explícita. Não é criada uma segunda despesa nem alterada a data da venda. Sem correção explícita, os registos históricos preservados continuam a ser utilizados como antes.

Validação: testes do preparador, relatórios com pós-venda, falha/repetição e concorrência, custo zero, valor cobrado intacto, carteiras e regras em emuladores descartáveis; navegador desktop/móvel e verificação completa da loja antes de publicar. Nenhuma correção fictícia em encomendas reais.
