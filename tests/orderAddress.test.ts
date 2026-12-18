import assert from 'node:assert/strict';
import { canEditOrderAddress, parseOrderAddress } from '../src/domain/orderAddress';

const shippingInfo = { deliveryMethod: 'Shipping' };
for (const status of ['A confirmar', 'Pendente', 'Processamento', 'Pago']) assert.equal(canEditOrderAddress({ status, shippingInfo }), true);
for (const status of ['Enviado', 'Entregue', 'Cancelado', 'Devolvido', 'Levantamento em Loja', 'Reclamação']) assert.equal(canEditOrderAddress({ status, shippingInfo }), false);
assert.equal(canEditOrderAddress({ status: 'Pago', shippingInfo, fulfillmentStatus: 'COMPLETED' }), false);
assert.equal(canEditOrderAddress({ status: 'Pago', shippingInfo: { deliveryMethod: 'Pickup' } }), false);
assert.equal(parseOrderAddress({ name: ' Ana ', phone: '912 345 678', street: 'Rua 1', doorNumber: '2', zip: '1234-567', city: 'Porto' }).name, 'Ana');
assert.throws(() => parseOrderAddress({ name: 'Ana', phone: '912345678', street: 'Rua', doorNumber: '', zip: '1234-567', city: 'Porto' }));
assert.throws(() => parseOrderAddress({ name: 'Ana', phone: '912345678', street: 'Rua', doorNumber: '2', zip: '12345', city: 'Porto' }));
console.log('Order address rules OK');
