import type { Plugin } from 'vite';
import type { Category } from '../types';
import { CATEGORY_DATA_ID, validStoreCategories } from '../src/domain/initialStoreCategories';
import { storeCategorySnapshot } from '../src/domain/storeCategorySnapshot';
import { storeImage } from '../src/domain/storeImages';
import { homeBannerPreloadHtml } from '../src/domain/homeBanner';

const endpoint = 'https://firestore.googleapis.com/v1/projects/allshop-store-70851/databases/(default)/documents/store_categories';

// Read-only build-time snapshot: every visitor receives it with HTML, including
// first visits and the PWA navigation fallback. Live updates still use Firestore.
export async function fetchStoreCategories(fetcher = fetch): Promise<Category[]> {
  const categories: Category[] = [];
  const seen = new Set<string>();
  let token = '';
  do {
    const response = await fetcher(endpoint + '?pageSize=300' + (token ? '&pageToken=' + encodeURIComponent(token) : ''), { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error('Public categories unavailable: ' + response.status);
    const data = await response.json();
    if (!Array.isArray(data.documents) && !data.documents && !data.nextPageToken) return categories;
    if (!Array.isArray(data.documents)) throw new Error('Invalid public categories');
    for (const doc of data.documents) {
      const fields = doc.fields ?? {};
      // Match the live query, which only includes documents with an order field.
      if (!fields.order) continue;
      categories.push({ id: String(doc.name).split('/').pop(), name: fields.name?.stringValue,
        image: fields.image?.stringValue, order: Number(fields.order.integerValue ?? fields.order.doubleValue) });
    }
    token = data.nextPageToken ?? '';
    if (token && seen.has(token)) throw new Error('Repeated category page token');
    if (token) seen.add(token);
  } while (token);
  if (!validStoreCategories(categories)) throw new Error('Invalid public categories');
  return categories.sort((a,b) => (a.order ?? 0) - (b.order ?? 0) || ((a.id ?? '') < (b.id ?? '') ? -1 : (a.id ?? '') > (b.id ?? '') ? 1 : 0));
}

export function categoryBootstrapTags(categories: Category[]) {
  return [
    { tag: 'script', attrs: { id: CATEGORY_DATA_ID, type: 'application/json' }, children: JSON.stringify(categories).replace(/</g, '\\u003c'), injectTo: 'head' as const },
    // The first row is visible immediately. Repeated desktop items share URLs.
    ...[...new Set(categories.slice(0,3).map(cat => storeImage(cat.image)))].map(href => ({
      tag: 'link', attrs: { rel: 'preload', as: 'image', href }, injectTo: 'head' as const,
    })),
  ];
}

export function storeCategoryBootstrap(): Plugin {
  let snapshot: Promise<Category[]> | undefined;
  return {
    name: 'allshop-initial-store-categories',
    transformIndexHtml: {
      order: 'post',
      async handler(html, context) {
        if (!context.filename.endsWith('/index.html')) return [];
        snapshot ??= process.env.ALLSHOP_OFFLINE_BUILD === "1" ? Promise.resolve(storeCategorySnapshot) : fetchStoreCategories().catch(error => {
          console.warn('Using last verified public category snapshot:', error.message);
          return storeCategorySnapshot;
        });
        return { html: html.replace('<!-- HOME_HERO_PRELOAD -->', homeBannerPreloadHtml()), tags: categoryBootstrapTags(await snapshot) };
      },
    },
  };
}
