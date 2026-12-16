export const FREE_SHIPPING_THRESHOLD = 65;
export const STANDARD_SHIPPING_COST = 4.99;

type ShippingInput = {
  subtotal: number;
  deliveryMethod?: unknown;
  paymentMethod?: unknown;
  isAuthenticated: boolean;
};

/** Calculates normal delivery consistently in the browser and on the server. */
export function calculateShippingCost({ subtotal, deliveryMethod, paymentMethod, isAuthenticated }: ShippingInput): number {
  if (deliveryMethod === 'Pickup') return 0;
  // Cash-on-delivery has a separate carrier surcharge in the existing tariff.
  if (paymentMethod === 'Cobrança') return subtotal < 50 ? 12 : 7;
  return isAuthenticated && subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_COST;
}
