# Integração IziGO

Implementação isolada na branch `codex/izigo-integration`, enviada ao GitHub e atualizada com a `main` em `934f36d`. Não publicada em produção.

## Configuração do servidor

Definir apenas no servidor, nunca em variáveis `VITE_*`:

```dotenv
IZIGO_MODE=test
IZIGO_API_KEY=<chave de testes fornecida pela IziGO>
IZIGO_API_BASE_URL=https://izigo-backend-1.onrender.com/v1
```

O modo padrão é `test`; recusa chaves de produção nesse modo. Nenhuma chave está incluída no código. O endereço é configurável para a futura migração indicada no guia. O timeout do cliente é 110 segundos; a função administrativa Vercel fica configurada para 120 segundos. Confirmar que o plano de alojamento permite essa duração antes de publicar.

O servidor local carrega `.env`. Para carregar um ficheiro local separado, executar `npx tsx --env-file=.env.local server.ts`. A ligação Firebase Admin e a autenticação administrativa existentes também precisam de estar configuradas. Para disponibilizar ações na interface de desenvolvimento, usar `VITE_ADMIN_API_ENABLED=true`.

## Utilização

Nos detalhes de uma encomenda paga/em processamento, o painel IziGO aproveita os dados do cliente guardados na encomenda. Escolher CTT/DPD, peso total com embalagem e volumes; usar **Rever dados do envio**, confirmar nome, morada, código postal, localidade, telefone e os restantes dados apresentados, e só depois criar. O servidor volta a validar a cópia confirmada: alterações entretanto feitas obrigam a rever novamente. A CTT usa `recolha: depois`; a DPD usa `agora`. A morada de recolha vem da conta IziGO.

O painel permite abrir o PDF oficial, recolher um envio CTT, fechar um DPD e anular. A área administrativa **Envios e recolhas** consulta os envios da loja, com pesquisa, filtros e paginação, e abre a encomenda correspondente. Permite selecionar até 50 CTT pendentes com `recolha: depois`, rever a lista completa, confirmar a mesma morada de recolha da conta e marcar uma única recolha. O servidor valida e bloqueia o lote antes do pedido; todos recebem o mesmo número/data de recolha. Não mistura dados fictícios de Preview com encomendas da loja. Não se podem acrescentar envios a uma recolha marcada nem forçar uma segunda recolha no mesmo dia.

Cada envio guarda a referência e o caminho canónico da encomenda, o administrador e a cópia confirmada dos dados. Em modo `live`, a resposta associa automaticamente o envio e o rastreio à encomenda; a área do cliente e a consulta de encomendas usam o link IziGO. A criação de etiqueta, o fecho ou a marcação de recolha não alteram stock, pagamento nem estado físico da encomenda. O envio continua a ser preparado e expedido pelo fluxo normal da loja. Não existe consulta automática de estados de percurso na API v1.

Em modo `test`, a associação fica apenas no registo administrativo; a encomenda original e o rastreio dos clientes não são alterados. O e-mail do destinatário é omitido do pedido sandbox. Nenhum número DEMO é exposto ao cliente. A associação de produção foi testada com respostas controladas, sem chave de produção ou pedidos reais.

Os dois painéis incluem **Abrir simulador IziGO**, com acesso a <https://izigoexpress.pt/>. Os preços não vêm automaticamente pela API; é preciso consultar o simulador e confirmar as condições da conta. Criar uma etiqueta não é uma cotação.

Cobrança não está disponível na API v1 e é bloqueada nesta integração. A integração respeita a regra atual da loja: apenas Portugal continental, em ambas as transportadoras. Reutiliza a validação de código postal da loja; não permite ilhas nem Espanha, mesmo quando a transportadora os suporta. Não são truncadas moradas para caber nos limites da API.

## Persistência e falhas

`POST /api/admin?resource=shipping` exige autenticação administrativa e disponibiliza `load`, `prepare`, `create`, `label`, `pickup`, `pickup_batch`, `list`, `close`, `cancel`, `sync_order` e `discard_draft`. Os PDFs são descarregados pelo servidor autenticado; a chave IziGO nunca chega ao browser.

As coleções `izigo_shipments` e `izigo_pickups` são acedidas apenas pelo Firebase Admin. As regras atuais não concedem acesso direto pelo cliente. Os envios e a paginação são separados por ambiente; a consulta usa o índice existente de ID do documento, sem índice composto novo. Não é preciso alterar as regras Firestore para estas coleções.

Antes de criar, guardar a referência determinística de 16 caracteres e uma cópia exata do pedido. Repetições usam esses mesmos dados, mesmo após falha do processo. Tentativas simultâneas são limitadas e as respostas antigas não substituem um envio mais recente. Após anulação, um novo envio usa outra referência e arquiva o anterior, preservando o histórico. Um pedido recusado com HTTP 400/403 pode ser descartado para corrigir dados. Referências incertas bloqueiam até confirmação pela IziGO.

A gravação do envio e a associação de produção usam transação. Não substituem outro rastreio, um envio ativo ou uma encomenda cancelada/devolvida; um conflito mantém a resposta IziGO guardada e pede intervenção administrativa. `sync_order` permite repetir apenas a associação, sem chamar a transportadora. Enquanto existe associação ativa, a alteração manual do rastreio e da morada é bloqueada. Anular limpa apenas o rastreio que continua a pertencer ao envio, preservando alterações posteriores.

Recolhas e fechos não têm repetição automática. Falha de comunicação, resultado incerto, falha de persistência ou processo interrompido deixam uma operação bloqueada. Confirmar com a IziGO antes de desbloquear no servidor; não há botão de repetição forçada. A confirmação de uma segunda recolha no mesmo dia também não é enviada automaticamente.

## Validação executada em 30/12/2026

`npm run test:izigo` valida limites, proteção de encomendas, configuração, erros e ausência de repetição automática. Os testes da rota confirmam autenticação obrigatória, persistência antes do pedido, recuperação com os mesmos dados após alterações de morada, bloqueio de recolhas incertas e criação concorrente sem duplicação, usando uma base de dados em memória.

`npm run test:izigo-browser` verifica o painel a 540 e 390 píxeis: revisão e confirmação obrigatórias, acesso ao simulador, falha simulada, repetição do pedido guardado, anulação, seleção/recolha conjunta e ausência de transbordamento horizontal. Usa Playwright e Chrome; pode indicar o módulo Playwright instalado através de `PLAYWRIGHT_MODULE`.

`npm run test:izigo-sandbox`, com chave de testes no ambiente, executou com sucesso 12 verificações na API:

- Criação CTT e DPD com estado pendente.
- Mesma referência e dados devolvem o mesmo envio.
- Outro peso devolve `409 referencia_usada`.
- Código postal inválido devolve `400 campo_invalido`.
- Descarga de PDF de demonstração, uma página A4, inspecionada visualmente.
- Uma recolha para dois CTT e repetição com o mesmo número.
- Segunda recolha no mesmo dia bloqueada.
- Fecho DPD repetido devolve o envio em `ja_fechados`.
- Anulação de CTT pendente e etiqueta anulada com HTTP 410.

O ensaio criou quatro envios simulados: dois CTT com recolha, um CTT anulado e um DPD fechado. Não contactou transportadoras nem gerou faturação. Registo local em `.tools/izigo-smoke.json`; etiqueta em `.tools/izigo-etiqueta-teste.pdf`. Repetir o ensaio cria novas referências simuladas e está sujeito aos limites da API.

Depois de integrar a `main`, passaram `npm run check` (verificação TypeScript, regressões e compilações loja/admin), os testes IziGO de unidade/rota/interface e 15 testes adicionais de Merchant Center, fidelização, inventário, notificações, cores de filamento e retrospectiva. O comando `check` inclui agora os testes IziGO de unidade e rota. Os dois conflitos de merge foram resolvidos preservando todas as rotas administrativas novas, as regras SEO/feeds e a inclusão do HTML no endpoint OG, juntamente com o timeout IziGO de 120 segundos.

## Validação administrativa autenticada local

`npm run test:izigo-authenticated` valida a interface IziGO, o cliente HTTP administrativo e a rota real `/api/admin?resource=shipping`. Não usa substitutos da autenticação, do Firestore ou das respostas IziGO. Usa Firebase Auth e Firestore **emulados localmente** no projeto descartável `demo-allshop-izigo`, e a **API sandbox real da IziGO**. Não inicia sessão numa conta Firebase de produção nem valida o alojamento Vercel.

O cenário usa quatro encomendas fictícias e cinco envios simulados: um CTT anulado e substituído por outro também anulado, dois CTT numa recolha conjunta e um DPD fechado. Verifica pedidos sem sessão (401), utilizador sem privilégios (403), entrada administrativa, confirmação dos dados, persistência com UID/caminho da encomenda, repetição sem novo envio, PDF pelo proxy autenticado, recuperação de sessão, listagem, histórico de anulações e recolha conjunta real na sandbox. Confirma que encomendas, pagamentos, stock e rastreios permanecem exatamente iguais e que não há erros JavaScript. A paginação e a separação de ambientes são também cobertas nos testes da rota.

Evidência local: `.tools/izigo-authenticated.json`, `.tools/izigo-authenticated-session.png` e `.tools/izigo-authenticated-label.pdf`. O teste interrompe antes de qualquer pedido se receber chave de produção ou configuração fora dos emuladores previstos. O browser só pode contactar os serviços locais; apenas o servidor contacta a sandbox IziGO. Não foram utilizadas credenciais nem dados reais de clientes.

Para repetir, usar Java 21+, Firebase CLI, Chrome e Playwright. Num terminal:

```powershell
firebase emulators:start --project demo-allshop-izigo --config firebase.izigo-emulator.json --only auth,firestore
```

Noutro terminal, definir a chave de testes no ambiente (sem a guardar no repositório):

```powershell
$env:GCLOUD_PROJECT='demo-allshop-izigo'
$env:FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9299'
$env:FIRESTORE_EMULATOR_HOST='127.0.0.1:8280'
$env:IZIGO_MODE='test'
# IZIGO_API_KEY deve conter a chave izg_test_ fornecida pela IziGO.
# Se necessário, PLAYWRIGHT_MODULE aponta para playwright/index.mjs.
npm run test:izigo-authenticated
```

O teste cria uma identidade administrativa apenas no emulador e configura as listas de administradores só no seu processo. Não modifica as permissões das contas reais ou as regras Firestore. Ao terminar, parar os emuladores; os dados locais não são exportados.

## Publicação e produção

Nesta atualização, `vercel.json` desativa os deployments automáticos por Git exclusivamente para `codex/izigo-integration`, para permitir enviar o commit para revisão sem publicar. Não foi executado nenhum comando de deployment. O preview anterior permanece na versão anterior; para publicar esta atualização futuramente, será necessário autorizar um novo preview e remover/ajustar esta opção. A `main` e os deployments das outras branches mantêm a configuração existente.

### Preview Vercel isolado

Foi preparado um fluxo administrativo em `/admin?izigo-preview=1`. Usa o login administrativo normal. A página verifica a ligação Firestore e o modo IziGO pelo servidor e permite preparar um destinatário fictício, criar o envio simulado, obter o PDF e testar recolha/anulação. Os dados fictícios ficam em `izigo_preview_orders`; os envios em `izigo_shipments`, com prefixo `test_`. Não cria documentos na coleção `orders` nem altera o stock da loja.

A criação destes dados exige simultaneamente `VERCEL_ENV=preview`, chave IziGO de testes, `IZIGO_MODE=test` e `IZIGO_PREVIEW_VALIDATION_ENABLED=true`. A rota continua a exigir um token Firebase válido com UID e e-mail administrativos autorizados. Este fluxo não cria contas, tokens de acesso ou exceções à autenticação.

Variáveis configuradas exclusivamente para **Preview** e para a branch `codex/izigo-integration`:

- `IZIGO_MODE=test`
- `IZIGO_API_KEY`: segredo de testes fornecido pela IziGO, guardado como Secret
- `IZIGO_API_BASE_URL=https://izigo-backend-1.onrender.com/v1`
- `IZIGO_PREVIEW_VALIDATION_ENABLED=true`

As credenciais `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL` e `FIREBASE_PRIVATE_KEY` já existem no ambiente Preview. São partilhadas com o projeto Firebase da loja, razão pela qual a validação usa uma coleção separada. A configuração Production da Vercel não foi alterada. O timeout administrativo mantém 120 segundos; o cliente IziGO usa 110 segundos. `.vercelignore` impede o envio de ficheiros de ambiente, artefactos locais e ferramentas do workspace por uma publicação via CLI.

A validação alojada exige passar pela proteção do deployment da Vercel e iniciar sessão com uma conta administrativa existente. As credenciais do utilizador não são guardadas no código nem nos testes. A disponibilidade do deployment e a configuração não substituem a validação final das ações numa sessão autenticada.

O código está na branch de integração no GitHub; não foi juntado à `main` nem publicado em produção. A validação autenticada local não substitui a futura confirmação das variáveis de ambiente, limites de duração e permissões no alojamento real. Antes de ativar envios reais, confirmar com a IziGO os testes, termos, conta, transportadoras e morada; obter a chave de produção e definir `IZIGO_MODE=live` explicitamente apenas no servidor de produção. Fazer o primeiro envio real acompanhado conforme o guia. A troca para produção não foi efetuada nesta tarefa.
