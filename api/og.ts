
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fetchPublicProduct, fetchPublicCatalog, renderCatalogHtml, renderProductHtml, escapeHtml } from '../src/server/publicSeo.js';
import { catalogPage, catalogProducts } from '../src/domain/catalogSeo.js';
import { productPath, validProductId } from '../src/domain/storeRoutes.js';
import { HOME_TITLE, HOME_DESCRIPTION, productMetadata } from '../src/domain/productSeo.js';
import type { Product } from '../types.js';
import { effectiveProductPrice } from '../src/domain/productPricing.js';

// --- CONSTANTES ---
const STORE_NAME = "All-Shop";
const PUBLIC_URL = "https://www.all-shop.net";
const SHARE_URL = "https://share.all-shop.net";
const LOGO_URL = `${PUBLIC_URL}/brand/all-shop-share-1200x630.png`;

// Pré-visualização oficial usada na Home, Telegram, WhatsApp e redes sociais.
const HOME_BANNER = `${PUBLIC_URL}/brand/all-shop-share-1200x630.png`;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const { id } = req.query;
  const productId = Array.isArray(id) ? id[0] : id; // Garante string

  if (typeof req.query.collection === 'string' && req.query.canonical !== '1' && req.query.legacy !== '1') {
    res.setHeader('Content-Type','text/html; charset=utf-8');
    const page = catalogPage('/' + req.query.collection);
    if (!page) {
      res.setHeader('X-Robots-Tag','noindex');
      return res.status(404).send('<!doctype html><html lang="pt-PT"><title>Página não encontrada | All-Shop</title><h1>Página não encontrada</h1><a href="/">Voltar à loja</a></html>');
    }
    try {
      const products = (await fetchPublicCatalog()).map(entry=>entry.product);
      if (process.env.VERCEL_ENV === 'preview' || !catalogProducts(products,page).length) res.setHeader('X-Robots-Tag','noindex, follow');
      const template = await readFile(resolve(process.cwd(),'dist/index.html'),'utf8');
      res.setHeader('Cache-Control','public, s-maxage=60, stale-while-revalidate=120');
      return res.status(200).send(renderCatalogHtml(template,page,products));
    } catch (error) {
      console.error('Public category unavailable:',error);
      res.setHeader('Cache-Control','no-store');
      res.setHeader('Retry-After','60');
      return res.status(503).send('Catálogo temporariamente indisponível.');
    }
  }

  // Canonical storefront pages serve the same Vite application, with the
  // public product content present before JavaScript runs.
  if ((req.query.canonical === '1' || req.query.legacy === '1') && !((productId === 'allpoints' || productId === 'home') && req.query.legacy === '1')) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (process.env.VERCEL_ENV === 'preview') res.setHeader('X-Robots-Tag', 'noindex');
    if (req.query.legacy === '1' && validProductId(productId)) {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(req.query)) {
        if (!['id', 'legacy', 'canonical'].includes(key) && typeof value === 'string') params.set(key, value);
      }
      return res.redirect(308, productPath(productId) + (params.size ? '?' + params.toString() : ''));
    }
    try {
      const product = productId ? await fetchPublicProduct(productId) : null;
      if (!product) {
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Robots-Tag', 'noindex');
        return res.status(404).send('<!doctype html><html lang="pt-PT"><title>Produto não encontrado | All-Shop</title><h1>Produto não encontrado</h1><a href="/">Voltar à loja</a></html>');
      }
      const template = await readFile(resolve(process.cwd(), 'dist/index.html'), 'utf8');
      res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=120');
      return res.status(200).send(renderProductHtml(template, product, typeof req.query.variant === 'string' ? req.query.variant : undefined, typeof req.query.region_id === 'string' ? req.query.region_id : undefined));
    } catch (error) {
      console.error('Public product page unavailable:', error);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Retry-After', '60');
      return res.status(503).send('<!doctype html><html lang="pt-PT"><title>Temporariamente indisponível | All-Shop</title><h1>Temporariamente indisponível</h1><a href="/">Voltar à loja</a></html>');
    }
  }

  // Se não houver ID, manda para a home
  if (!productId) {
    return res.redirect(302, PUBLIC_URL);
  }

  let product: Pick<Product, 'name' | 'description' | 'image' | 'price' | 'category'> = {
      name: STORE_NAME, 
      description: 'As melhores ofertas em tecnologia.', 
      image: LOGO_URL, 
      price: 0,
      category: 'Oferta'
  };
  
  let destinationUrl = `${PUBLIC_URL}${productPath(productId)}`;
  let seoTitle = "";
  let description = "";
  let finalImage = "";
  let isProduct = false;
  const shareVersion = typeof req.query.v === 'string' ? req.query.v.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 40) : '';
  const canonicalShareUrl = `${SHARE_URL}/${productId === 'home' ? 'home' : `product/${productId}`}${shareVersion ? `?v=${shareVersion}` : ''}`;

  // --- LÓGICA ESPECIAL: HOME / LOJA / ALLPOINTS ---
  if (productId === 'home') {
      product.name = "All-Shop Oficial";
      product.description = "A sua loja de tecnologia favorita. TV Boxes, Cabos e Gadgets com stock nacional e garantia de 3 anos.";
      product.image = HOME_BANNER;
      product.category = "Loja Online";
      
      destinationUrl = PUBLIC_URL;
      
      seoTitle = HOME_TITLE;
      description = HOME_DESCRIPTION;
      finalImage = HOME_BANNER;
  
  } else if (productId === 'allpoints') {
      product.name = "AllPoints - Clube de Fidelidade";
      product.description = "Ganhe pontos em todas as compras e troque por descontos exclusivos.";
      product.image = HOME_BANNER; // Pode ser alterado para uma imagem específica de fidelidade
      product.category = "Fidelidade";

      destinationUrl = `${PUBLIC_URL}/#allpoints`;

      seoTitle = `AllPoints | Ganhe Descontos Reais`;
      description = `💎 Ganhe 1 ponto por cada 1€ gasto\n🎁 Troque pontos por Vouchers de Desconto\n🎂 Bónus de Aniversário e Reviews\n👇 Comece a poupar hoje mesmo!`;
      finalImage = HOME_BANNER;

  } else {
      // --- LÓGICA PADRÃO: PRODUTO ---
      try {
          const p = await fetchPublicProduct(productId);
          if (!p) return res.status(404).send('Produto não encontrado.');
          product = p;
          const metadata = productMetadata(p);
          const priceVal = effectiveProductPrice(p);
          const formattedPrice = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' }).format(priceVal);
          seoTitle = (p.variants?.length ? 'Desde ' : '') + formattedPrice + ' | ' + p.name;
          description = metadata.description;
          finalImage = metadata.image;
          isProduct = true;
      } catch (error) {
          console.error("Erro OG Fetch:", error);
          res.setHeader('Cache-Control', 'no-store');
          return res.status(503).send('Temporariamente indisponível.');
      }


  }

  // --- HTML MÁGICO ---
  const html = `
<!DOCTYPE html>
<html lang="pt-PT" prefix="og: http://ogp.me/ns#">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(seoTitle)}</title>
    
    <!-- Open Graph / Facebook / WhatsApp -->
    <meta property="og:type" content="${isProduct ? 'product' : 'website'}">
    <meta property="og:url" content="${escapeHtml(canonicalShareUrl)}">
    <meta property="og:title" content="${escapeHtml(seoTitle)}">
    <meta property="og:description" content="${escapeHtml(description)}">
    <meta property="og:image" content="${escapeHtml(finalImage)}">
    ${!isProduct ? '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">' : ''}
    <meta property="og:site_name" content="${STORE_NAME}">

    <!-- Twitter Large Card -->
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:domain" content="${SHARE_URL.replace('https://', '')}">
    <meta name="twitter:url" content="${escapeHtml(canonicalShareUrl)}">
    <meta name="twitter:title" content="${escapeHtml(seoTitle)}">
    <meta name="twitter:description" content="${escapeHtml(description)}">
    <meta name="twitter:image" content="${escapeHtml(finalImage)}">

    <link rel="canonical" href="${PUBLIC_URL}/${productId === 'home' ? '' : productId === 'allpoints' ? '#allpoints' : `p/${productId}`}" />

    <!-- Redirecionamento Automático para Humanos -->
    <script>
        setTimeout(function() {
            window.location.replace(${JSON.stringify(destinationUrl).replace(/</g, "\\u003c")});
        }, 50);
    </script>
</head>
<body style="font-family: sans-serif; text-align: center; padding: 40px; background: #f8fafc;">
    <div style="max-width: 500px; margin: 0 auto; background: white; padding: 20px; border-radius: 12px; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
        <img src="${escapeHtml(finalImage)}" style="width: 100%; max-height: 400px; object-fit: contain; border-radius: 8px;">
        <h1 style="font-size: 20px; color: #333; margin: 20px 0 10px;">${escapeHtml(product.name)}</h1>
        ${productId !== 'home' ? `<h2 style="color: #e60023; font-size: 32px; margin: 0 0 20px;">${escapeHtml(seoTitle.split('|')[0])}</h2>` : ''}
        <a href="${escapeHtml(destinationUrl)}" style="display: block; background: #e60023; color: white; text-decoration: none; padding: 15px; border-radius: 30px; font-weight: bold; font-size: 18px;">
            ${productId === 'home' ? 'Entrar na Loja' : 'Ver na Loja'}
        </a>
        <p style="color: #666; font-size: 12px; margin-top: 20px;">A redirecionar...</p>
    </div>
</body>
</html>`;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
  
  return res.status(200).send(html);
}
