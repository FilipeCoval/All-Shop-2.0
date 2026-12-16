import { calculateShippingCost } from './shipping.js';

export type OrderAmendmentPayment = { paidAmount: number; due: number; refundDue: number; updatedAt: string };
export const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/** Fail closed: once physical preparation has been recorded, customers cannot change the manifest. */
export function canAmendOrder(order: any): boolean {
  return ['Pendente', 'Processamento', 'Pago'].includes(order.status)
    && order.stockReservationMode === 'QUANTITY' && order.stockDeducted !== true
    && !order.stockReservationReleasedAt && !order.awaitingCustomerConfirmation && !order.preorder
    && !order.fulfilledAt && !order.fulfillmentStatus && !order.trackingNumber
    && !order.packages?.length && !order.serialNumbersUsed?.length && !order.afterSalesCount
    && order.cancellationRequest?.status !== 'Pendente' && order.returnRequest?.status !== 'Pendente'
    && Array.isArray(order.items) && order.items.every((i: any) => i && typeof i === 'object'
      && !i.isCustom && !i.serialNumbers?.length && !i.unitIds?.length && !i.fulfilledQuantity);
}

export function amendmentTotals(order: any, addedSubtotal: number) {
  const subtotal = money(order.items.reduce((s: number, i: any) => s + Number(i.price) * Number(i.quantity), 0) + addedSubtotal);
  const discountValue = Number(order.discountValue || 0); // Keep the original benefit, never reuse a coupon.
  const net = money(subtotal - discountValue);
  const shipping = calculateShippingCost({
    subtotal: net,
    deliveryMethod: order.shippingInfo?.deliveryMethod,
    paymentMethod: order.shippingInfo?.paymentMethod,
    isAuthenticated: Boolean(order.userId),
  });
  const total = money(net + shipping);
  const paidAmount = Number(order.amendmentPayment?.paidAmount ?? (order.status === 'Pago' ? order.total : 0));
  if (![subtotal, total, paidAmount, discountValue].every(Number.isFinite) || net < 0 || paidAmount < 0) throw new Error('Os valores da encomenda precisam de ser verificados pela loja.');
  return { subtotal, discountValue, shippingCost: shipping, total, delta: money(total - Number(order.total)),
    paidAmount, due: money(Math.max(0, total - paidAmount)), refundDue: money(Math.max(0, paidAmount - total)) };
}

export function assertAmendmentPaid(order: any) {
  if (amendmentBlocksDispatch(order)) throw new Error('Confirme o pagamento da alteração antes de expedir.');
}

export const amendmentBlocksDispatch = (order: any) => Number(order.amendmentPayment?.due || 0) > 0 && order.shippingInfo?.paymentMethod !== 'Cobrança';

export function settledAmendmentPayment(order: any, now: string): OrderAmendmentPayment | undefined {
  if (!order.amendmentPayment) return undefined;
  return { ...order.amendmentPayment, paidAmount: Math.max(Number(order.total), Number(order.amendmentPayment.paidAmount)), due: 0, updatedAt: now };
}
