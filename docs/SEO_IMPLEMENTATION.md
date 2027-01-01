# SEO All-Shop — plano original e controlo de execução

Plano da auditoria de 26/12/2026. A numeração segue a auditoria, independentemente da ordem técnica das alterações.

## Fase 1 — Resolver a indexação
- [x] robots.txt e sitemap dinâmico; sitemap recebido e processado pelo Search Console com 31 URLs em 26/12/2026.
- [x] URLs públicas reais, conteúdo HTML inicial indexável, metadados e canonical.
- [x] Compatibilidade de links antigos, redirecionamento HTTP 308 e respostas HTTP 404.
- [ ] Acompanhar indexação efetiva e relatórios de URL do Search Console; descoberta não equivale a indexação.

## Fase 2 — Melhorar o desempenho (melhorias principais implementadas)
- [x] 135 fontes de imagens otimizadas em WebP 480/1280: catálogo, banners, logótipos e mascote; originais e fallback para novas imagens preservados.
- [x] Menos JavaScript inicial: conta, fidelização, login, carrinho e módulos relacionados carregados a pedido. Imagens secundárias diferidas; imagens principais prioritárias.
- [x] Ecrã global de carregamento removido: loja pública independente da confirmação da sessão; conta e checkout aguardam a identidade quando necessário.
- [x] Conteúdo HTML inicial dos produtos e categorias preservado até à chegada dos dados, incluindo fotografia/H1/canonical, sem falso 404 durante falhas de ligação.
- [x] Categorias de navegação incluídas no HTML já na primeira visita, atualizações Firebase em segundo plano, fotografias visíveis antecipadas e sem “Todas” duplicada no mobile.
- [x] Páginas de categorias/marcas com cartões e fotografias no HTML e dados públicos iniciais reutilizados pelo cliente, eliminando a segunda espera pelo Firebase para montar a lista. Dados privados excluídos; atualizações em tempo real mantidas.
- [x] Site normal procura HTML atual no servidor ao abrir, sem aviso nem recarregamento automático de formulários abertos. PWA instalada mantém atualização explícita e fallback offline. Admin e APK mantêm o seu mecanismo próprio.
- [x] Testes funcionais mobile/desktop e regressões de checkout, PWA e SEO; ensaio de duas versões com service worker real: HTML novo antes de ativar o worker pendente, formulário preservado, atualização explícita só da PWA e abertura offline com categorias.
- [x] Correção do piscar do modo escuro na navegação; desempenho confirmado pelo utilizador após a publicação.
- [ ] Acompanhar a estabilidade das métricas e os dados reais de Core Web Vitals; uma medição Lighthouse isolada não substitui os dados de campo.

## Fase 3 — SEO dos produtos e categorias
- [x] Metadados individuais e pré-visualizações de partilha coerentes com o catálogo.
- [x] Product/ProductGroup, preços e disponibilidade reais por variante, imagens, marca e identificadores de catálogo; GTIN apenas se fornecido e válido. Avaliações reais apresentadas na ficha, sem inventar classificações nem alegar validação individual de compras.
- [x] Informação de portes normais e política de devolução conforme tarifas/termos publicados; descontos condicionais não apresentados como portes universalmente gratuitos.
- [x] Páginas reais para filamentos 3D, PLA, PLA+, PETG, Matte, Silk, Multicolor, ERYONE, SUNLU, ELEGOO e TV Boxes: texto próprio, canonical, metadados, HTML inicial, produtos públicos e ligações relacionadas.
- [x] Sitemap dinâmico inclui páginas com produtos publicados. Categorias vazias são noindex,follow e entram automaticamente no sitemap quando recebem produtos públicos; não há stock fictício.
- [x] Ligações internas entre catálogo, páginas de produtos, categorias e marcas, preservando navegação e lógica comercial.
- [ ] Acompanhar validação externa de resultados enriquecidos e relatórios Search Console. Não há garantia de elegibilidade de todas as fichas: não se inventam identificadores nem dimensões de variante.
- [ ] Otimização editorial individual adicional quando necessária (descrições/especificações incompletas) sem inventar dados.

## Fase 4 — Google Shopping (implementação e adesão)
- [ ] Configurar Google Merchant Center e validar elegibilidade da loja.
- [x] Feed RSS/XML público em /merchant-feed.xml: consulta o catálogo público Firestore, preços atuais, disponibilidade real por variante, imagens e URLs diretas. Identificadores estáveis por produto e opção (mudar o nome da opção muda o ID); exclui produtos privados, ofertas condicionadas e preços inválidos. Não inventa GTIN/MPN. Falha temporária em vez de publicar um catálogo vazio por erro.
- [x] Checkout direto opcional, sem retirar WhatsApp e Telegram. Utiliza a confirmação transacional existente; não cobra automaticamente.
- [ ] Validar dados de entrega e devolução e ativar listagens gratuitas, se elegível.

## Fase 5 — Marketing e crescimento (plano por executar nesta auditoria)
- [ ] Preparar publicidade orgânica nas redes sociais e campanha de lançamento ERYONE.
- [ ] Criar conteúdos sobre impressão 3D.
- Packs de filamentos adiados por decisão do proprietário em 01/01/2027; retomar apenas quando existir stock suficiente.
- [x] Divulgação no site: substituir os dois teasers antigos do carrossel por dois banners sobre o programa de afiliados e o bónus do convidado, com acesso às condições.
- [ ] Planear divulgação pelo programa de afiliados e pequenos testes de publicidade paga.

## Ponto de situação em 30/12/2026
Fases 1–3: base técnica publicada; acompanhar dados de indexação e desempenho. Fase 4: feed e checkout direto preparados. A ativação das listagens gratuitas exige conta Merchant Center, confirmação da propriedade do domínio e configuração de envio/devoluções, seguida da análise da Google. Fase 5 continua pendente.

### Configuração Merchant Center
- Fonte: https://www.all-shop.net/merchant-feed.xml (URL do ficheiro, atualizada diariamente pelo Merchant Center). País Portugal, idioma português, moeda EUR.
- Não existem anúncios pagos nesta fase. Selecionar listagens gratuitas.
- Configurar envios **apenas Portugal continental**; tarifa normal 4,99 €, entrega normalmente 1–3 dias úteis após expedição (confirmar prazo de preparação real). Não anunciar portes universalmente gratuitos: benefício a partir de 65 € exclusivo para clientes registados; cobrança tem tarifa distinta. O feed não declara uma tarifa nacional que possa indevidamente incluir as ilhas.
- Política real de devoluções: https://www.all-shop.net/#returns e https://www.all-shop.net/#terms; confirmar parâmetros no Merchant Center conforme as condições publicadas.
- GTIN, MPN e marca quando fornecidos pelo catálogo e validados; resolver avisos com dados reais dos fabricantes. Não marcar produtos como sem identificadores apenas porque ainda não foram registados.
