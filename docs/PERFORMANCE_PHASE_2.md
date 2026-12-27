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
| Mobile | 82 | 1,33 s | 2417864 bytes | A medir após publicação |
| Desktop | 65 | 7,77 s | 13561663 bytes | A medir após publicação |

## Manutenção
Executar `node --import tsx scripts/optimize-store-images.ts` na raiz do projeto para regenerar derivados a partir do catálogo público (não escreve Firestore). Necessita de curl e Sharp, já presentes no ambiente de desenvolvimento. Novos uploads funcionam com o original mesmo antes de regenerar o manifesto. Categorias, preços, reservas, encomendas e fidelização mantêm a lógica existente.

## Compatibilidade do servidor
A primeira publicação revelou uma incompatibilidade de importação JSON no Node ESM da Vercel, com respostas HTTP 500 em rotas dinâmicas. O manifesto passou a módulo TypeScript, e o teste `test:seo-runtime` compila e importa a cadeia de módulos no Node nativo, verificando HTML e sitemap antes das próximas publicações.
