import type { Product } from '../types/domain.js';
import type { InventoryLot } from '../features/admin/adminTypes.js';
import { inventoryLotPhysicalQuantity, inventoryLotIncomingQuantity } from './inventoryReceipt.js';
import { receivedCashbackPerUnit } from './orderProductValuation.js';
import { effectiveProductPrice } from './productPricing.js';
import { calculateShippingCost } from './shipping.js';
import { toCents } from './liveLoyalty.js';

const norm = (value: unknown) => String(value ?? '').normalize('NFKC').trim().toLocaleLowerCase('pt');
export const campaignProducts = (products: Product[]) => products.filter(product => !product.isPrivate && !product.isFreebie).flatMap(product => {
  const choices = product.variants?.length ? product.variants.map(variant => ({ variant: variant.name, price: toCents(variant.price) })) : [{ variant: '', price: toCents(effectiveProductPrice(product)) }];
  return choices.filter(choice => choice.price !== null && choice.price > 0).map(choice => ({ key: `${product.id}:${choice.variant}`, productId: product.id,
    label: `${product.name}${choice.variant ? ' · ' + choice.variant : ''}`, variant: choice.variant, price: choice.price! }));
});
export type CampaignProduct = ReturnType<typeof campaignProducts>[number];
export const campaignLots = (product: CampaignProduct, lots: InventoryLot[]) => lots.filter(lot => Number(lot.publicProductId) === product.productId && norm(lot.variant) === norm(product.variant))
  .map(lot => ({ lot, physical: inventoryLotPhysicalQuantity(lot), incoming: inventoryLotIncomingQuantity(lot) }))
  .filter(entry => entry.physical > 0 || entry.incoming > 0);

export function calculateCampaignMargin(product: CampaignProduct, lots: InventoryLot[], quantity: number, lotId: string, discount: { kind: 'percent' | 'fixed' | 'shipping'; value: number; cap: number }, pickup: boolean, freightCents: number | null, scenario = { mestreBuyer: false, mestreAmbassador: false }) {
  const chosen = campaignLots(product, lots).filter(entry => lotId ? entry.lot.id === lotId : entry.physical > 0);
  const count = (entry: typeof chosen[number]) => lotId ? entry.physical + entry.incoming : entry.physical;
  const available = chosen.reduce((sum, entry) => sum + count(entry), 0);
  if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > available) return { error: 'Quantidade superior ao stock físico ou ao lote selecionado.' } as const;
  if (chosen.some(({ lot }) => toCents(lot.purchasePrice) === null || (lot.cashbackStatus === 'RECEIVED' && (toCents(lot.cashbackValue) === null || receivedCashbackPerUnit(lot) > Number(lot.purchasePrice))))) return { error: 'Há custos de compra ou cashback por conferir.' } as const;
  if (!pickup && (freightCents === null || !Number.isSafeInteger(freightCents) || freightCents < 0)) return { error: 'Indique o custo previsto de transporte.' } as const;
  if (!Number.isFinite(discount.value) || discount.value < 0 || (discount.kind === 'percent' && discount.value > 100) || !Number.isSafeInteger(discount.cap) || discount.cap < 0) return { error: 'Desconto inválido.' } as const;
  const cost = Math.round(chosen.reduce((sum, { lot, ...entry }) => sum + Math.max(0, Number(lot.purchasePrice) - receivedCashbackPerUnit(lot)) * count({ lot, ...entry }) * 100, 0) / available * quantity);
  const subtotal = product.price * quantity;
  const reduction = Math.min(subtotal, discount.kind === 'percent' ? Math.min(discount.cap, Math.round(subtotal * discount.value / 100)) : discount.kind === 'fixed' ? Math.round(discount.value * 100) : 0);
  const calculate = (merchandise: number, discountedShipping: boolean) => {
    const shipping = Math.round(calculateShippingCost({ subtotal: merchandise / 100, deliveryMethod: pickup ? 'Pickup' : 'Shipping', isAuthenticated: true }) * 100);
    const paidShipping = discountedShipping ? Math.max(0, shipping - Math.round(discount.value * 100)) : shipping;
    const contribution = merchandise + paidShipping - cost - (pickup ? 0 : freightCents!);
    const qualified = merchandise > 0 && contribution >= merchandise * .05;
    // Conservative forecast for a sale eligible for both Mestre rewards.
    const reward = qualified ? (scenario.mestreBuyer ? Math.round(merchandise / 100) : 0) + (scenario.mestreAmbassador ? Math.round(Math.max(0, contribution) / 100) : 0) : 0;
    return { merchandise, paidShipping, contribution, reward, remaining: contribution - reward, margin: merchandise > 0 ? (contribution - reward) / merchandise * 100 : null };
  };
  return { before: calculate(subtotal, false), after: calculate(subtotal - reduction, discount.kind === 'shipping'), cost, available, error: undefined };
}
