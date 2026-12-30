import assert from 'node:assert/strict';
import { isMainlandPostalCode, isExcludedMerchantRegion, calculateShippingCost, FREE_SHIPPING_THRESHOLD, STANDARD_SHIPPING_COST } from '../src/domain/shipping.js';

assert.equal(FREE_SHIPPING_THRESHOLD, 65);
assert.equal(STANDARD_SHIPPING_COST, 4.99);
assert.equal(calculateShippingCost({ subtotal: 65, deliveryMethod: 'Shipping', paymentMethod: 'MB Way', isAuthenticated: true }), 0);
assert.equal(calculateShippingCost({ subtotal: 64.99, deliveryMethod: 'Shipping', paymentMethod: 'MB Way', isAuthenticated: true }), 4.99);
assert.equal(calculateShippingCost({ subtotal: 200, deliveryMethod: 'Shipping', paymentMethod: 'MB Way', isAuthenticated: false }), 4.99);
assert.equal(calculateShippingCost({ subtotal: 10, deliveryMethod: 'Shipping', paymentMethod: 'MB Way', isAuthenticated: false }), 4.99);
assert.equal(calculateShippingCost({ subtotal: 200, deliveryMethod: 'Pickup', paymentMethod: 'MB Way', isAuthenticated: false }), 0);
assert.equal(calculateShippingCost({ subtotal: 65, deliveryMethod: 'Shipping', paymentMethod: 'Cobrança', isAuthenticated: true }), 7);

console.log('shipping rules: ok');

assert.equal(isMainlandPostalCode('2430-017'),true);
assert.equal(isMainlandPostalCode('8000 001'),true);
assert.equal(isMainlandPostalCode('1000001'),true);
assert.equal(isMainlandPostalCode('9000-001'),false);
assert.equal(isMainlandPostalCode('9500-001'),false);
assert.equal(isMainlandPostalCode('invalid'),false);
assert.equal(isExcludedMerchantRegion('pt_ilhas'),true);
assert.equal(isExcludedMerchantRegion('pt_continental'),false);
