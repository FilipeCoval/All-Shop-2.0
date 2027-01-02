export function parseShippingCost(value: string): number | null {
  if (!/^\d+(?:[,.]\d{1,2})?$/.test(value.trim())) return null;
  const cents = Math.round(Number(value.trim().replace(',', '.')) * 100);
  return Number.isSafeInteger(cents) && cents >= 0 && cents <= 1000000 ? cents : null;
}

/** Customer charges stay fixed. Only the original carrier bill is corrected;
 * return/replacement postage remains in the separate after-sales ledger. */
export function orderShippingCosts(order: {storeShippingCost?: number; shippingCost?: number; total?: number; status?: string; shippingInfo?: {deliveryMethod?: string}}, productRevenue: number) {
  const pickup = order.shippingInfo?.deliveryMethod === 'Pickup' || order.status === 'Levantamento em Loja';
  const carrier = pickup ? 0 : Math.max(0, Number(order.storeShippingCost ?? 5.4));
  const customer = pickup ? 0 : Math.max(0, Number(order.shippingCost ?? Math.max(0, Number(order.total ?? 0) - productRevenue)));
  return { carrier, customer, expense: Math.round(Math.max(0, carrier - customer) * 100) / 100 };
}
