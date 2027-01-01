# Ativação de 1 de janeiro de 2027

O proprietário autorizou a entrada em vigor do programa de 2027 e o aniversário automático. A integração IziGO continua em testes. Não se alteram custos históricos, saldos anteriores, critérios de elegibilidade ou a publicação automática GitHub → Vercel.

## Aniversários

- Agendamento Vercel diário às 08:15 UTC, com a tolerância horária do plano Hobby. O calendário do cliente é sempre `Europe/Lisbon`.
- Endpoint `GET /api/admin?resource=birthday-cron`, protegido pelo segredo de servidor `CRON_SECRET`. Só produção com a flag de fidelização ativa pode atribuir pontos. `dryRun=1` consulta sem gravar.
- Percorre perfis por páginas, lendo inicialmente apenas a data e os indicadores de conta. Exclui convidados, contas fundidas, contas apagadas/desativadas e aniversários anteriores à criação da conta.
- Reprocessa o próprio dia e o dia anterior para recuperar falhas ou datas guardadas depois da execução. Na primeira execução não recupera datas anteriores a 01/01/2027.
- A transação `claimPersonalPoints` e o comprovativo privado por cliente/ano são os mesmos usados pelos clientes antigos. Reexecução, concorrência e login não duplicam os 100 pontos. Um bónus já registado no histórico também não é repetido.
- Regista resumo sem dados pessoais em `loyalty_birthday_runs_v1`; falhas devolvem 503 e ficam como `retry-needed`. Esta auditoria não substitui o ledger individual. Falhas superiores à janela de recuperação de um dia exigem reconciliação administrativa.

## Programa 2027

`ALLSHOP_LOYALTY_WRITE_ENABLED=true` apenas em Production. O estado mostrado na loja e na administração vem de `program_status` no servidor, em vez de assumir que a data ou o relógio do cliente ativou a carteira. Previews não atribuem créditos reais.

Continuam obrigatórios os requisitos de Mestre, custos e margem, primeira compra elegível dos convidados, conferência administrativa e 14 dias após entrega. A ativação não inventa campanhas, promove contas ou credita compras antigas. Os AllPoints, níveis e vouchers anteriores mantêm-se. Conquistas anuais continuam a fechar por prova existente, sem substituir conquistas confirmadas.

## Verificação

- Auditoria de 01/01/2027: regras Firestore e Storage publicadas coincidem com os ficheiros locais; 42 documentos de conta na coleção `users`. Nenhum perfil é modificado pela auditoria.
- `npm run test:birthday`, testes de navegador de aniversário e `npm run check`.
- Integração isolada Auth/Firestore/Storage em GitHub Actions: cliente sem acesso ao ledger/auditoria, aniversário sem login, dry run sem escrita, duas execuções concorrentes com claim de cliente antigo e recuperação do dia anterior; restante carteira/pós-venda e regras de acesso.
- Depois da publicação: confirmar `program_status`, autenticação do cron, dry run e execução legítima do dia; repetir para confirmar que não duplica. Executar `npm run sync:after -- --expect-commit SHA_DO_MERGE`.

Os documentos de dezembro em `loyalty-2027-launch-checklist.md` e `LOYALTY_2027_RELEASE_CHECKLIST.md` descrevem a preparação histórica; o estado atual deve ser confirmado pelo servidor e pelos relatórios de publicação.
