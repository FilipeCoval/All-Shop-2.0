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
