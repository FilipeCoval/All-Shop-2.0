import assert from 'node:assert/strict';
import { receiptCorrectionBlock, inventoryLotPhysicalQuantity, inventoryLotIncomingQuantity } from '../src/domain/inventoryReceipt.js';
import { hasReceiptCorrectionReservation } from '../src/server/inventoryReceiptCorrection.js';
import { projectPublicStock } from '../src/server/stockProjection.js';
import { lotFilterChoices, lotSupplierChoice, lotVariantChoice, matchesLotOriginAndVariant } from '../src/domain/inventoryLotFilters.js';

const lot = { id: 'lot-1', quantityBought: 2, quantitySold: 0, variant: 'Branco', receiptStatus: 'RECEIVED', units: [{ id: 'S1', status: 'AVAILABLE' }, { id: 'S2', status: 'AVAILABLE' }] };
assert.equal(receiptCorrectionBlock(lot), null);
assert.ok(receiptCorrectionBlock({ ...lot, quantitySold: 1 }));
assert.ok(receiptCorrectionBlock({ ...lot, units: [{ status: 'SOLD' }] }));
assert.ok(receiptCorrectionBlock({ ...lot, units: [{ status: 'AVAILABLE', soldToOrder: 'order-1' }] }));
assert.ok(receiptCorrectionBlock({ ...lot, units: [{ status: 'RESERVED' }] }));
assert.ok(receiptCorrectionBlock({ ...lot, units: [{ status: 'AVAILABLE', reservedBy: 'order-2' }] }));
assert.ok(receiptCorrectionBlock({ ...lot, units: [{ status: 'AVAILABLE', afterSalesCaseId: 'case-1' }] }));
const future = 2000, now = 1000;
const hold = { productId: 1, variantKey: ' branco ', quantity: 1, expiresAt: future };
assert.ok(hasReceiptCorrectionReservation(1, 'Branco', [hold], now));
assert.ok(hasReceiptCorrectionReservation(1, 'Branco', [{ ...hold, variantKey: '' }], now));
assert.ok(hasReceiptCorrectionReservation(1, '', [{ ...hold, variantKey: 'preto' }], now));
assert.equal(hasReceiptCorrectionReservation(1, 'Preto', [hold], now), false);
assert.equal(hasReceiptCorrectionReservation(1, 'Branco', [{ ...hold, expiresAt: 999 }], now), false);
assert.equal(hasReceiptCorrectionReservation(1, 'Branco', [{ ...hold, productId: 2 }], now), false);
const reverted = { ...lot, receiptStatus: 'IN_TRANSIT', units: lot.units.map(unit => ({ ...unit, status: 'IN_TRANSIT' })) };
const other = { id: 'other', variant: 'Preto', quantityBought: 3, receiptStatus: 'RECEIVED' };
const product = { variants: [{ name: 'Branco' }, { name: 'Preto' }] };
assert.equal(inventoryLotPhysicalQuantity(reverted), 0);
assert.equal(inventoryLotIncomingQuantity(reverted), 2);
assert.deepEqual(projectPublicStock(1, product, [lot, other], []), { stock: 5, variants: [{ name: 'Branco', stock: 2 }, { name: 'Preto', stock: 3 }] });
assert.deepEqual(projectPublicStock(1, product, [reverted, other], []), { stock: 3, variants: [{ name: 'Branco', stock: 0 }, { name: 'Preto', stock: 3 }] });
const purchases = [
  { supplierName: 'TikTok Shop — SUNLU STORE', variant: 'Branco' },
  { supplierName: 'Tik Tok Shop - ELEGOO', variant: 'Preto' },
  { supplierName: ' AliExpress ', variant: 'branco' },
  { supplierName: '', variant: '' },
];
assert.equal(lotFilterChoices(purchases, lotSupplierChoice).length, 3);
assert.equal(lotFilterChoices(purchases, lotVariantChoice).length, 3);
assert.equal(purchases.filter(item => matchesLotOriginAndVariant(item, 'market:tiktok', 'all')).length, 2);
assert.equal(purchases.filter(item => matchesLotOriginAndVariant(item, 'market:tiktok', 'variant:branco')).length, 1);
assert.equal(purchases.filter(item => matchesLotOriginAndVariant(item, 'all', 'variant:branco')).length, 2);
assert.equal(purchases.filter(item => matchesLotOriginAndVariant(item, 'missing', 'missing')).length, 1);
console.log('inventory receipt correction and lot filters: OK');
