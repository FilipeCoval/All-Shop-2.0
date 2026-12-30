# Fase 2 — desempenho da loja

## Âmbito e validação
- 135 fontes de imagens do catálogo público, categorias, banners, logótipos e mascote com versões WebP responsivas. 270 ficheiros (várias fontes produzem bytes iguais).
- 480 px para cartões e elementos pequenos; até 1280 px para fotografias principais e banners; os originais mantêm-se para zoom e fallback de novos uploads.
- Logótipo claro: 648824 → 26856 bytes (95,9% menos). Escuro: 464840 → 26326 bytes (94,3% menos).
- Código inicial da loja: 566,59 kB / gzip 151,19 kB na compilação anterior; 398,80 kB / gzip 113,17 kB nesta compilação (inclui manifesto de imagens). Bibliotecas partilhadas têm tamanhos próprios e não estão incluídas nesta comparação do ficheiro de entrada.
- Área de cliente, fidelização, login, carrinho, comparador e rastreio de encomendas são módulos separados; o carrinho mantém o estado ao fechar depois da primeira abertura.
- Registo da PWA 1,5 s após load: instalação e atualizações continuam disponíveis, sem precache concorrer com o primeiro carregamento.
- Testes: regressões existentes; compilação TypeScript, loja e admin; SEO inicial e 404; imagens locais verificadas com Sharp.
- Teste de navegador mobile: catálogo presente, 28 imagens otimizadas, zero imagens de banners ocultos, sem módulos ClientArea/Loyalty/CartDrawer/Login iniciais; carrinho carregado ao clicar; produto SUNLU com variante Cinza, título e imagem corretos; zero erros JavaScript.

## Medição de laboratório
Lighthouse 12.8.2, Chrome Headless Shell 159, testes mobile e desktop através da rede deste ambiente. Mesma ferramenta/configuração antes/depois; pausa de observação de 8 s após FCP/load para incluir o catálogo. As métricas variam com rede, servidor, carrossel e recursos de terceiros; não são dados de utilizadores reais/Core Web Vitals de 28 dias.

| Perfil | Antes: nota | Antes: LCP | Antes: transferência | Depois |
|---|---:|---:|---:|---|
| Mobile | 82 | 1,33 s | 2417864 bytes | Nota 74; LCP 3,24 s; 1267994 bytes (-47,6%) |
| Desktop | 65 | 7,77 s | 13561663 bytes | Nota 85; LCP 1,50 s; 1544235 bytes (-88,6%); indicativo, ver aviso |

## Manutenção
Executar `node --import tsx scripts/optimize-store-images.ts` na raiz do projeto para regenerar derivados a partir do catálogo público (não escreve Firestore). Necessita de curl e Sharp, já presentes no ambiente de desenvolvimento. Novos uploads funcionam com o original mesmo antes de regenerar o manifesto. Categorias, preços, reservas, encomendas e fidelização mantêm a lógica existente.

## Compatibilidade do servidor
A primeira publicação revelou uma incompatibilidade de importação JSON no Node ESM da Vercel, com respostas HTTP 500 em rotas dinâmicas. O manifesto passou a módulo TypeScript, e o teste `test:seo-runtime` compila e importa a cadeia de módulos no Node nativo, verificando HTML e sitemap antes das próximas publicações.

## Estado e limites da validação final
- Fase **parcial**: imagens, redução de recursos e testes concluídos; LCP mobile ainda não resolvido. Não apresentar a fase como totalmente concluída.
- O LCP mobile final subiu de 1,33 para 3,24 s. Outras execuções intermédias variaram; não houve melhoria consistente confirmada nesse indicador. O bloqueio total mobile caiu de 344,52 para 211 ms.
- O desktop final terminou com o aviso Lighthouse “The page loaded too slowly to finish within the time limit. Results may be incomplete.”. Pontuação e métricas desktop são indicativas, não validação definitiva. Pedidos em segundo plano persistem; não alterar rotinas de reservas/stock só para eliminar avisos do laboratório.
- Ícones de pagamentos externos só recebem src quando visíveis, preservando o aspeto e evitando pedidos durante a abertura. Existe um ícone Multibanco externo preexistente com HTTP 404 quando solicitado; requer uma origem de imagem válida, não foi substituído por marca inventada.
- Logótipo de abertura antecipado no HTML com prioridade alta. O ficheiro principal e imagens foram reduzidos, mas isso não garante melhoria de cada métrica numa execução.
- Validação pública final: produto e categoria HTTP 200, sitemap 200, produto inexistente 404. Catálogo mobile presente, carrinho carrega a pedido, variante Cinza selecionada e fotografia correta; zero erros JavaScript no teste funcional.
- Nenhuma alteração a stocks, preços, encomendas, regras de checkout ou fidelização. Fases 4 e 5 continuam pendentes.

## Entrada direta na loja — 27/12/2026
- Removido o ecrã global de logótipo que aguardava autenticação, catálogo e stock administrativo. Cabeçalho, navegação e banners aparecem enquanto a sessão é restaurada em segundo plano.
- Nas entradas diretas em produtos/categorias, conserva-se o elemento HTML original do servidor (incluindo H1 e fotografia) até chegar o catálogo. Canonical e metadados mantêm-se durante falhas de ligação. Só se conserva conteúdo cujo marcador e canonical correspondam à rota atual.
- Cache offline vazio não é tratado como catálogo vazio. Uma ligação lenta mostra texto apenas após 3 s; timeout/erro permite tentar novamente, sem transformar um produto existente num falso 404.
- A conta aguarda confirmação da sessão; a continuação do checkout e o callback de encomenda também aguardam. Cálculos existentes mantidos e verificados com carrinho de teste (20 € + 4,99 € = 24,99 €).
- Validação: regressões completas, TypeScript, builds loja/admin, SEO e importação Node nativa; teste adicional do checkout com sessão pendente/resolvida. Navegador mobile verifica loja com Firestore bloqueado, persistência do mesmo H1, canonical, recuperação do catálogo, variante e abertura do carrinho.
- Comparação Lighthouse anterior à publicação recolhida de novo com a mesma configuração: mobile 89 / LCP 1,55 s; desktop 82 / LCP 1,83 s, com aviso de tempo limite no desktop. Resultados posteriores abaixo; valores de laboratório não substituem dados de utilizadores reais.

### Resultado público desta alteração
- Publicação Vercel concluída: commit `32f669b8f4a7296438fe8d0e1d16b478d6696e1d`. Teste mobile público passou com Firestore bloqueado e novamente com catálogo disponível: cabeçalho/banner, mesmo H1 inicial, canonical, variante e carrinho; zero erros JavaScript.
- HTTP 200 na home, produto, categoria PETG, sitemap e robots; HTTP 404 para produto e página inexistentes. Confirmado que o bundle público contém a nova implementação.
- Lighthouse, mesma configuração da comparação anterior à alteração:

| Perfil | Antes | Depois | LCP antes | LCP depois | Limitação |
|---|---:|---:|---:|---:|---|
| Mobile | 89 | 66 | 1,55 s | 6,59 s | LCP posterior identifica uma imagem do carrossel apresentada mais tarde; sem melhoria confirmada |
| Desktop | 82 | 85 | 1,83 s | 1,48 s | Ambas as execuções têm aviso de tempo limite; valores indicativos |

- A ausência do bloqueio visual está confirmada funcionalmente; a meta de desempenho mobile continua pendente. Não atribuir toda a variação de nota a esta alteração: conteúdo eleito como LCP, carrossel, catálogo remoto e rede variam entre execuções. Não foram alterados tempos de rotação, design, stock ou regras comerciais para melhorar o resultado do laboratório.
- Repetição mobile com configuração idêntica: nota 75, LCP 4.60 s, FCP 1.73 s. Avisos: nenhum. A repetição é registada juntamente com a primeira execução, sem substituir o resultado desfavorável.

## Categorias disponíveis na primeira visita — 27/12/2026
- O HTML inicial passa a incluir uma fotografia dos dados públicos de `store_categories`, obtida na compilação sem escrever no Firebase. A página não faz uma chamada extra ao servidor para abrir a fila; o listener Firestore mantém nomes, ordem e imagens atualizados em segundo plano.
- Se a leitura durante a compilação falhar, usa-se a última lista pública verificada incluída no código. Um snapshot vazio/antigo da cache offline não apaga o conteúdo inicial; uma resposta vazia confirmada pelo servidor continua a poder remover categorias.
- O mesmo `index.html` está no precache/fallback de navegação da PWA. A categoria “Todas” aparece uma vez no mobile; a repetição do conjunto mantém-se no desktop para a animação existente. As primeiras quatro fotografias carregam imediatamente, com preload de três categorias; as restantes continuam diferidas.
- Testes: TypeScript, builds loja/admin, arranque de categorias (HTML, fallback, serialização segura, ordem, paginação e duplicação), checkout, disponibilidade, SEO inicial, importações Node e checkout com sessão pendente. Navegador em perfil novo e modo standalone simulado, com Firebase bloqueado: sete entradas já presentes, primeiras quatro imagens carregadas, sem duplicação mobile e sem colapso por cache vazia; retorno ao catálogo online e repetição desktop verificados.
- Validação da PWA: comprovado que o HTML com as seis categorias está no precache gerado. A instalação offline real do service worker não foi confirmada no navegador automatizado local; não confundir o modo standalone simulado com uma validação física em iOS.
- Sem novas medições Lighthouse nesta alteração: o objetivo é eliminar a espera das categorias na primeira visita. A meta mobile global permanece sem confirmação; fases 4 e 5 continuam pendentes. Não foram alterados preços, stocks, encomendas ou fidelização.

## Atualizações no navegador e PWA — 27/12/2026
- Navegações para `/` e `/index.html` procuram HTML atual no servidor, sem usar uma página antiga do precache enquanto existe ligação. Na falha de rede, a PWA conserva o fallback offline precached. A rota de navegação tem precedência sobre a rota do precache, inclusive para `/index.html`.
- O site normal não apresenta o aviso de nova versão nem instala handlers que recarreguem formulários abertos. A PWA instalada continua a expor a atualização pendente; só o clique explícito ativa o worker e recarrega essa janela. Administração e APK permanecem com o mecanismo existente.
- Validação com service worker real e duas versões locais A/B: worker A ativo, versão B no servidor e worker B pendente. O navegador obtém HTML B sem aceitar a atualização; o campo não guardado mantém-se durante a descoberta da atualização. A janela PWA mostra o aviso, aceita B e recarrega, preservando o campo aberto no navegador. A PWA abre offline com as seis categorias no HTML; URL inexistente continua a devolver 404. Zero erros JavaScript no ensaio. Esta validação posterior confirma o fallback offline que não fora confirmado no ensaio anterior das categorias.
- Regressões de PWA, configuração, categorias iniciais, checkout, SEO e importações Node, TypeScript e builds loja/admin. Sem novas medições Lighthouse ou validação física em iOS nesta intervenção.
- Transição: dispositivos ainda controlados pelo worker antigo podem mostrar o aviso antigo uma última vez, até aceitarem essa versão ou fecharem todas as janelas controladas para permitir ativação natural. Não forçar atualização global ao custo de reiniciar compras/formulários ou PWAs abertas. Após essa transição, novas visitas no navegador usam o HTML atual sem aviso.

## Abertura das páginas de categorias e marcas — 27/12/2026
- O servidor já consultava o catálogo para gerar essas páginas, mas enviava apenas uma lista simples e o cliente voltava a aguardar o Firebase para montar os cartões. O HTML passa a incluir cartões com imagens, preços públicos e disponibilidade, com as classes existentes da loja.
- A mesma resposta inclui dados JSON do catálogo público completo, escapados para HTML e sem produtos privados. O cliente inicia a lista com esses dados; não acrescenta uma consulta de abertura. A subscrição Firebase continua a atualizar o catálogo em segundo plano e uma cache antiga/vazia não substitui os dados iniciais.
- A resposta completa permite também navegar da marca/categoria para outros produtos sem arrancar com um catálogo parcial. Mantém canonical, schema, links reais e o comportamento de páginas vazias. Preços e disponibilidade usam as funções de domínio existentes; reservas e checkout continuam a validar no servidor.
- Testes: TypeScript, builds loja/admin, SEO, importações Node nativas, dados iniciais/privacidade, preços, disponibilidade e checkout. Navegador com perfil novo e pedidos externos bloqueados: HTML com fotografia e estilos mesmo sem JavaScript; catálogo Multicolor interativo antes do Firebase; SUNLU mobile com produtos e canonical; passagem ao detalhe e abertura do carrinho; zero erros JavaScript.
- Um ensaio inicial foi interrompido pela revisão automática devido a um pedido não identificado para `gestplus.pt`. A verificação foi concluída em ambiente isolado, bloqueando todos os destinos externos ao servidor local; não se autorizou esse contacto nem se enviaram mensagens ou encomendas. Sem nova ronda Lighthouse ou alteração de configuração de email nesta intervenção.

## Tema e navegação interna — 29/12/2026
- Corrigida a inicialização tardia do modo escuro: o HTML escolhe o tema guardado (ou a preferência do dispositivo) antes do primeiro paint, inclusive nas entradas diretas em artigos e categorias. Fundo, contraste, esquema de controlos, cor de tema e preload do logótipo correspondente ficam coerentes; React adota esse estado. A falta de acesso ao armazenamento não impede o tema.
- Removida a transição de cor global do fundo durante arranque/navegação. Os links canónicos de categorias e catálogo continuam a ser links reais para pesquisa, partilha e abertura noutra aba, mas os cliques normais na loja carregada navegam sem recarregar o documento. Mantém-se o comportamento nativo existente e a entrada via servidor quando o catálogo ainda não está disponível. Histórico do navegador, URLs de variantes/referências e rotas externas/admin são preservados.
- Testes automatizados: bootstrap nos três HTML, preferência explícita/sistema/storage bloqueado, logótipo e cor de tema, seleção de rotas e exclusões, TypeScript, build, SEO/Node, catálogo inicial e checkout. O ensaio visual mobile não pôde ser executado neste ambiente, porque o binário Chromium está ausente. Ainda falta validar em dispositivo/navegador e medir novamente o Lighthouse com a versão publicada; não há uma nova pontuação de desempenho confirmada.

## Prioridade da fotografia do banner — 29/12/2026
- Referência PageSpeed da produção antes desta intervenção: mobile 77, LCP 6,9 s, FCP 0,9 s, TBT 0 ms e CLS 0; desktop 89, LCP 1,1 s. O diagnóstico mobile assinalou a fotografia do carrossel como LCP, com um atraso de descoberta de 14,43 s.
- A primeira fotografia (Xiaomi TV Box) passa para o início do carrossel. Os dois anúncios de texto mantêm-se, bem como o stock, envios e controlo manual. O HTML inicial pré-carrega a mesma imagem responsiva local usada pelo componente (480/1280 px), com prioridade alta. As fotografias ocultas são carregadas apenas quando necessárias, antecipando a próxima fotografia e conservando as já pedidas.
- O preload específico da página inicial é removido nas respostas SEO de produtos e categorias. Sem modificações a catálogo, preços, regras ou serviços.
- Testes: arranque/tema, catálogo, checkout, SEO e importações Node; novo ensaio do carrossel, preload responsivo e imagens ocultas. Medição pós-deploy necessária; não se presume uma pontuação de desempenho.
