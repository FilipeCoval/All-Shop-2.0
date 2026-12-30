# Integração IziGO

Implementação isolada na branch `codex/izigo-integration`. Não publicada.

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

Nos detalhes de uma encomenda paga/em processamento, o painel IziGO permite escolher CTT/DPD, confirmar peso total com embalagem e volumes, criar envio e abrir o PDF oficial. A CTT usa `recolha: depois`; a DPD usa `agora`. A morada de recolha vem da conta IziGO.

O painel permite recolher um envio CTT, fechar um DPD e anular. A recolha CTT individual pede confirmação: não se podem acrescentar envios à mesma recolha depois. Para recolhas CTT conjuntas, usar a plataforma IziGO; o cliente da API e o ensaio sandbox já validam lotes, mas a seleção de várias encomendas na interface fica para uma próxima etapa.

O envio IziGO é independente da preparação física da loja: não altera stock, pagamento, estado ou rastreios dos clientes. Em testes os números DEMO ficam apenas no painel. O rastreio real pode ser copiado para os campos existentes da encomenda. Não existe consulta automática de estados na API v1.

Cobrança não está disponível na API v1 e é bloqueada nesta integração. Esta primeira interface aceita destinos portugueses; a API também permite alguns destinos espanhóis, ainda sem formulário nesta versão. CTT nas ilhas: um volume; DPD: Portugal continental. Não são truncadas moradas para caber nos limites da API.

## Persistência e falhas

`POST /api/admin?resource=shipping` exige autenticação administrativa e disponibiliza `load`, `create`, `label`, `pickup`, `close`, `cancel` e `discard_draft`. Os PDFs são descarregados pelo servidor autenticado; a chave IziGO nunca chega ao browser.

A coleção `izigo_shipments` é acedida apenas pelo Firebase Admin. As regras atuais não concedem acesso direto pelo cliente. Cada documento é separado por ambiente e encomenda. Não é preciso alterar as regras Firestore para esta coleção.

Antes de criar, guardar a referência determinística de 16 caracteres e uma cópia exata do pedido. Repetições usam esses mesmos dados, mesmo após falha do processo. Tentativas simultâneas são limitadas e as respostas antigas não substituem um envio mais recente. Um pedido recusado com HTTP 400/403 pode ser descartado para corrigir dados. Referências incertas bloqueiam até confirmação pela IziGO.

Recolhas e fechos não têm repetição automática. Falha de comunicação, resultado incerto, falha de persistência ou processo interrompido deixam uma operação bloqueada. Confirmar com a IziGO antes de desbloquear no servidor; não há botão de repetição forçada. A confirmação de uma segunda recolha no mesmo dia também não é enviada automaticamente.

## Validação executada em 30/12/2026

`npm run test:izigo` valida limites, proteção de encomendas, configuração, erros e ausência de repetição automática. Os testes da rota confirmam autenticação obrigatória, persistência antes do pedido, recuperação com os mesmos dados após alterações de morada, bloqueio de recolhas incertas e criação concorrente sem duplicação, usando uma base de dados em memória.

`npm run test:izigo-browser` verifica o painel a 540 e 390 píxeis: falha simulada, repetição do pedido guardado, anulação e ausência de transbordamento horizontal. Usa Playwright e Chrome; pode indicar o módulo Playwright instalado através de `PLAYWRIGHT_MODULE`.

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

Compilações da loja e administração e verificação TypeScript executadas. A sessão administrativa ligada ao Firebase ainda precisa de validação num ambiente de preview autenticado; os testes diretos à API IziGO não substituem esse teste integrado.

## Publicação e produção

O código não foi enviado ao GitHub nem publicado. Antes de publicar, testar no preview autenticado com `IZIGO_MODE=test`, incluindo concorrência e persistência Firestore. Antes de ativar envios reais, confirmar com a IziGO os testes, termos, conta, transportadoras e morada; obter a chave de produção e definir `IZIGO_MODE=live` explicitamente apenas no servidor de produção. Fazer o primeiro envio real acompanhado conforme o guia. A troca para produção não foi efetuada nesta tarefa.
