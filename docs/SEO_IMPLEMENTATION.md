# SEO All-Shop — plano original e controlo de execução

Plano da auditoria de 26/12/2026. A numeração segue a auditoria, independentemente da ordem técnica das alterações.

## Fase 1 — Resolver a indexação
- [x] robots.txt e sitemap dinâmico; sitemap recebido e processado pelo Search Console com 31 URLs em 26/12/2026.
- [x] URLs públicas reais, conteúdo HTML inicial indexável, metadados e canonical.
- [x] Compatibilidade de links antigos, redirecionamento HTTP 308 e respostas HTTP 404.
- [ ] Acompanhar indexação efetiva e relatórios de URL do Search Console; descoberta não equivale a indexação.

## Fase 2 — Melhorar o desempenho
- [x] Medição inicial mobile/desktop e 135 fontes de imagens com versões WebP 480/1280, incluindo catálogo, banners, logótipos e mascote. Originais preservados. A correspondência exata de URL mantém novas imagens de admin como fallback até regeneração.
- [x] Imagens de banners ocultos só recebem src quando ativas; imagens secundárias lazy; imagens principais eager/high. ClientArea, LoyaltyPage, carrinho, login e módulos relacionados carregados a pedido. Registo PWA adiado até depois do load; política de atualização manual preservada.
- [x] Redução do logótipo de carregamento (648824 → 26856 bytes), imagem principal responsiva/prioritária e menor trabalho JavaScript na abertura. Validar o efeito medido na versão publicada.
- [ ] Repetir testes de desempenho mobile e desktop, documentando antes/depois.

## Fase 3 — SEO dos produtos e categorias
- [x] Metadados individuais e pré-visualizações de partilha coerentes com o catálogo.
- [x] Product/ProductGroup, preços e disponibilidade reais por variante, imagens, marca e identificadores de catálogo; GTIN apenas se fornecido e válido. Avaliações reais apresentadas na ficha, sem inventar classificações nem alegar validação individual de compras.
- [x] Informação de portes normais e política de devolução conforme tarifas/termos publicados; descontos condicionais não apresentados como portes universalmente gratuitos.
- [x] Páginas reais para filamentos 3D, PLA, PLA+, PETG, Matte, Silk, Multicolor, ERYONE, SUNLU, ELEGOO e TV Boxes: texto próprio, canonical, metadados, HTML inicial, produtos públicos e ligações relacionadas.
- [x] Sitemap dinâmico inclui páginas com produtos publicados. Categorias vazias são noindex,follow e entram automaticamente no sitemap quando recebem produtos públicos; não há stock fictício.
- [x] Ligações internas entre catálogo, páginas de produtos, categorias e marcas, preservando navegação e lógica comercial.
- [ ] Acompanhar validação externa de resultados enriquecidos e relatórios Search Console. Não há garantia de elegibilidade de todas as fichas: não se inventam identificadores nem dimensões de variante.
- [ ] Otimização editorial individual adicional quando necessária (descrições/especificações incompletas) sem inventar dados.

Fases 4 e 5 permanecem pendentes. Não confundir compilação ou testes funcionais com medições de desempenho da Fase 2.
