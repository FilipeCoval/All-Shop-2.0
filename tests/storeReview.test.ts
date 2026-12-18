import assert from 'node:assert/strict';
import { canReviewStoreOrder, storeReviewRating } from '../src/domain/storeReview';

assert.equal(canReviewStoreOrder({ status: 'Entregue' }), true);
assert.equal(canReviewStoreOrder({ status: 'Processamento' }), false);
assert.equal(canReviewStoreOrder({ status: 'Entregue', storeReviewedAt: '2026-01-01' }), false);
for (const value of [1, 2, 3, 4, 5]) assert.equal(storeReviewRating(value), value);
for (const value of [0, 6, 2.5, 'abc', null]) assert.equal(storeReviewRating(value), null);
console.log('Store review rules OK');
