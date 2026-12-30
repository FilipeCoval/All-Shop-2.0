import assert from 'node:assert/strict';
import { categoryCarouselItems, initialStoreCategories, validStoreCategories, CATEGORY_DATA_ID } from '../src/domain/initialStoreCategories';
import { categoryBootstrapTags, fetchStoreCategories } from '../scripts/storeCategoryBootstrap';
import { storeCategorySnapshot } from '../src/domain/storeCategorySnapshot';

const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
try {
  // A first visit has no localStorage/cache: categories come from the HTML itself.
  const latest = [{ id: 'new', name: 'Categoria atual', image: '/category.webp', order: 0 }];
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { getElementById: (id: string) => id === CATEGORY_DATA_ID ? { textContent: JSON.stringify(latest) } : null } });
  assert.deepEqual(initialStoreCategories(), latest);
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { getElementById: () => ({ textContent: 'invalid JSON' }) } });
  assert.deepEqual(initialStoreCategories(), storeCategorySnapshot);
} finally {
  if (previous) Object.defineProperty(globalThis, 'document', previous);
  else Reflect.deleteProperty(globalThis, 'document');
}
assert.equal(validStoreCategories([{ name: 'Invalid', image: 'javascript:alert(1)' }]), false);
assert.equal(categoryCarouselItems([]).length, 1);
const items = categoryCarouselItems(storeCategorySnapshot);
assert.equal(items.filter(item => !item.duplicate && item.name === 'Todas').length, 1);
assert.equal(items.filter(item => !item.duplicate).length, storeCategorySnapshot.length + 1);
assert.deepEqual(items.filter(item => item.duplicate).map(c => c.name), items.filter(item => !item.duplicate).map(c => c.name));
const tags = categoryBootstrapTags([{ name: '</script><img src=x>', image: '/category.webp' }]);
const serialized = tags[0];
assert.ok('children' in serialized && typeof serialized.children === 'string');
assert.ok(!serialized.children.includes('</script>'));
assert.equal(JSON.parse(serialized.children)[0].name, '</script><img src=x>');
const doc = (id: string, order: number) => ({ name: 'documents/store_categories/' + id, fields: { name: { stringValue: id }, image: { stringValue: '/'+id+'.webp' }, order: { integerValue: String(order) } } });
let calls = 0;
const categories = await fetchStoreCategories((async url => {
  calls++;
  if (calls === 1) return new Response(JSON.stringify({ documents: [doc('b', 2)], nextPageToken: 'next' }));
  assert.ok(String(url).includes('pageToken=next'));
  return new Response(JSON.stringify({ documents: [doc('a', 1)] }));
}) as typeof fetch);
assert.deepEqual(categories.map(c => c.name), ['a','b']);
assert.equal(calls, 2);
await assert.rejects(fetchStoreCategories((async () => new Response('', {status:503})) as typeof fetch), /503/);
await assert.rejects(fetchStoreCategories((async () => new Response(JSON.stringify({documents:[doc('a',0)],nextPageToken:'loop'}))) as typeof fetch), /Repeated/);
assert.deepEqual(await fetchStoreCategories((async () => new Response('{}')) as typeof fetch), []);
console.log('Category startup: initial HTML data, fallback, ordering/pagination, safe serialization and carousel duplication OK');
