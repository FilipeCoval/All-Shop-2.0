# SEO All-Shop — plano original e controlo de execução

Plano da auditoria de 26/12/2026. A numeração segue a auditoria, independentemente da ordem técnica das alterações.

## Fase 1 — Resolver a indexação
- [x] robots.txt e sitemap dinâmico; sitemap recebido e processado pelo Search Console com 31 URLs em 26/12/2026.
- [x] URLs públicas reais, conteúdo HTML inicial indexável, metadados e canonical.
- [x] Compatibilidade de links antigos, redirecionamento HTTP 308 e respostas HTTP 404.
- [ ] Acompanhar indexação efetiva e relatórios de URL do Search Console; descoberta não equivale a indexação.

## Fase 2 — Melhorar o desempenho (melhorias principais implementadas; medição mobile pendente)
- [x] 135 fontes de imagens otimizadas em WebP 480/1280: catálogo, banners, logótipos e mascote; originais e fallback para novas imagens preservados.
- [x] Menos JavaScript inicial: conta, fidelização, login, carrinho e módulos relacionados carregados a pedido. Imagens secundárias diferidas; imagens principais prioritárias.
- [x] Ecrã global de carregamento removido: loja pública independente da confirmação da sessão; conta e checkout aguardam a identidade quando necessário.
- [x] Conteúdo HTML inicial dos produtos e categorias preservado até à chegada dos dados, incluindo fotografia/H1/canonical, sem falso 404 durante falhas de ligação.
- [x] Categorias de navegação incluídas no HTML já na primeira visita, atualizações Firebase em segundo plano, fotografias visíveis antecipadas e sem “Todas” duplicada no mobile.
- [x] Páginas de categorias/marcas com cartões e fotografias no HTML e dados públicos iniciais reutilizados pelo cliente, eliminando a segunda espera pelo Firebase para montar a lista. Dados privados excluídos; atualizações em tempo real mantidas.
- [x] Site normal procura HTML atual no servidor ao abrir, sem aviso nem recarregamento automático de formulários abertos. PWA instalada mantém atualização explícita e fallback offline. Admin e APK mantêm o seu mecanismo próprio.
- [x] Testes funcionais mobile/desktop e regressões de checkout, PWA e SEO; ensaio de duas versões com service worker real: HTML novo antes de ativar o worker pendente, formulário preservado, atualização explícita só da PWA e abertura offline com categorias.
- [ ] Confirmar estabilidade do LCP mobile e acompanhar dados reais de Core Web Vitals. As últimas mudanças funcionais não foram seguidas de novas rondas Lighthouse; não afirmar que a pontuação mobile ficou resolvida nem que a fase está completamente concluída.

## Fase 3 — SEO dos produtos e categorias
- [x] Metadados individuais e pré-visualizações de partilha coerentes com o catálogo.
- [x] Product/ProductGroup, preços e disponibilidade reais por variante, imagens, marca e identificadores de catálogo; GTIN apenas se fornecido e válido. Avaliações reais apresentadas na ficha, sem inventar classificações nem alegar validação individual de compras.
- [x] Informação de portes normais e política de devolução conforme tarifas/termos publicados; descontos condicionais não apresentados como portes universalmente gratuitos.
- [x] Páginas reais para filamentos 3D, PLA, PLA+, PETG, Matte, Silk, Multicolor, ERYONE, SUNLU, ELEGOO e TV Boxes: texto próprio, canonical, metadados, HTML inicial, produtos públicos e ligações relacionadas.
- [x] Sitemap dinâmico inclui páginas com produtos publicados. Categorias vazias são noindex,follow e entram automaticamente no sitemap quando recebem produtos públicos; não há stock fictício.
- [x] Ligações internas entre catálogo, páginas de produtos, categorias e marcas, preservando navegação e lógica comercial.
- [ ] Acompanhar validação externa de resultados enriquecidos e relatórios Search Console. Não há garantia de elegibilidade de todas as fichas: não se inventam identificadores nem dimensões de variante.
- [ ] Otimização editorial individual adicional quando necessária (descrições/especificações incompletas) sem inventar dados.

## Fase 4 — Google Shopping (por iniciar nesta auditoria)
- [ ] Configurar Google Merchant Center e validar elegibilidade da loja.
- [ ] Criar feed automático do catálogo, sincronizando preços, disponibilidade e variantes.
- [ ] Validar dados de entrega e devolução e ativar listagens gratuitas, se elegível.

## Fase 5 — Marketing e crescimento (plano por executar nesta auditoria)
- [ ] Preparar publicidade orgânica nas redes sociais e campanha de lançamento ERYONE.
- [ ] Preparar propostas de packs e conteúdos sobre impressão 3D.
- [ ] Planear divulgação pelo programa de embaixadores e pequenos testes de publicidade paga.

## Ponto de situação em 27/12/2026
Fases 1 e 3 têm a base técnica publicada; indexação, resultados enriquecidos e eventuais melhorias editoriais continuam a ser acompanhados. A última validação do Search Console registada é de 26/12/2026; não foi repetida nesta intervenção. Fase 2 tem as melhorias principais implementadas, com confirmação de desempenho mobile ainda pendente. Fases 4 e 5 mantêm-se adiadas por decisão do Filipe; esta atualização não as inicia nem altera regras comerciais. Não confundir compilação ou testes funcionais com medições de desempenho.
