import { createServer } from 'vite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = await createServer({server:{middlewareMode:true},appType:'custom'});
try {
  const {default:Carousel,bannerGesture} = await server.ssrLoadModule('/components/HomeBannerCarousel.tsx');
  const {HOME_FIRST_BANNER_IMAGE:hero, HOME_FIRST_BANNER_ID:id, AFFILIATE_HOME_BANNERS:affiliates, homeBannerPreloadHtml, upcomingBannerImage} = await server.ssrLoadModule('/src/domain/homeBanner.ts');
  const {storeImage,storeImageSet} = await server.ssrLoadModule('/src/domain/storeImages.ts');
  const slides = [
    {id,title:'Xiaomi',subtitle:'4K',cta:'Comprar',image:hero},
    ...affiliates,
    {id:2,title:'Stock',subtitle:'Portugal',cta:'Ver',image:'/stock.webp'},
    {id:3,title:'Envios',subtitle:'Portugal',cta:'Ver',image:'/shipping.webp'},
  ];
  const html = renderToStaticMarkup(React.createElement(Carousel,{slides,onActivate(){}}));
  const images = html.match(/<img\b[^>]*>/g);
  assert.equal(images.length,3);
  assert.ok(images[0].includes('src="'+storeImage(hero,true)+'"'));
  assert.ok(images[0].includes('fetchPriority="high"') || images[0].includes('fetchpriority="high"'));
  assert.ok(images[0].includes(storeImageSet(hero)));
  assert.doesNotMatch(images[1],/\ssrc(?:Set)?=/i);
  assert.doesNotMatch(images[2],/\ssrc(?:Set)?=/i);
  assert.match(html,/aria-hidden="false"[^>]*class="[^"]*visible"/);
  assert.match(html,/data-testid="banner-navigation"/);
  assert.match(html,/aria-label="Mostrar banner: Recomenda a All-Shop. Ganha AllCoins."/);
  assert.match(html,/aria-label="Mostrar banner: 100 AllPoints para o teu convidado."/);
  assert.doesNotMatch(html,/Um novo nível está a chegar|Novas marcas de filamentos estão a chegar/);
  assert.match(html,/clientes de nível Mestre/);
  assert.match(html,/primeira compra elegível de pelo menos 50/);
  assert.equal(upcomingBannerImage(slides,0),undefined);
  assert.equal(upcomingBannerImage(slides,2),'/stock.webp');
  assert.equal(upcomingBannerImage(slides,4),hero);
  assert.equal(upcomingBannerImage([],0),undefined);
  assert.equal(bannerGesture(-80,10).direction,1);
  assert.equal(bannerGesture(5,80).direction,0);
  const preload=homeBannerPreloadHtml();
  assert.ok(preload.includes('href="'+storeImage(hero,true)+'"'));
  assert.ok(preload.includes('imagesrcset="'+storeImageSet(hero)+'"'));
  assert.match(preload,/imagesizes="100vw" fetchpriority="high"/);
  const homeSource=readFileSync('components/Home.tsx','utf8');
  assert.ok(homeSource.indexOf('id: HOME_FIRST_BANNER_ID') < homeSource.indexOf('...(showAffiliateBanners'));
  assert.ok(readFileSync('index.html','utf8').includes('<!-- HOME_HERO_PRELOAD -->'));
  console.log('Home banner: first photo, matching responsive preload, deferred hidden images, upcoming slide and gesture checks OK');
} finally { await server.close(); }
