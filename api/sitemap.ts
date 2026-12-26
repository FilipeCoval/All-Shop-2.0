import type { VercelRequest, VercelResponse } from '@vercel/node';
import { fetchPublicCatalog, sitemapXml } from '../src/server/publicSeo.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const entries = await fetchPublicCatalog();
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    return res.status(200).send(sitemapXml(entries));
  } catch (error) {
    console.error('Sitemap catalog unavailable:', error);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Retry-After', '60');
    return res.status(503).send('Sitemap temporariamente indisponível.');
  }
}
