import type { VercelRequest, VercelResponse } from '@vercel/node';
import { fetchPublicCatalog, sitemapXml } from '../src/server/publicSeo.js';
import { merchantFeed, merchantRegionalFeed } from '../src/server/merchantFeed.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const isRegional = req.query?.feed === 'merchant-regional';
  const isMerchant = isRegional || req.query?.feed === 'merchant';
  try {
    const entries = await fetchPublicCatalog();
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    if (isMerchant) {
      const feed = (isRegional ? merchantRegionalFeed : merchantFeed)(entries.map(e=>e.product));
      if (!feed.count) throw new Error('Empty merchant catalog');
      if (feed.omitted.length) console.warn('Merchant offers omitted (invalid public data):', feed.omitted);
      res.setHeader('X-Robots-Tag', 'noindex');
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).send(feed.xml);
    }
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    return res.status(200).send(sitemapXml(entries));
  } catch (error) {
    console.error(isMerchant ? 'Merchant catalog unavailable:' : 'Sitemap catalog unavailable:', error);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Retry-After', '60');
    return res.status(503).send(isMerchant ? 'Catálogo temporariamente indisponível.' : 'Sitemap temporariamente indisponível.');
  }
}
