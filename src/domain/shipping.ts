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

// Merchant Center region IDs match the regions created in the account.
export const MERCHANT_ISLAND_REGION = 'pt_ilhas';
export const MERCHANT_MAINLAND_REGION = 'pt_continental';
export const MAINLAND_ONLY_MESSAGE = 'Enviamos apenas para Portugal continental (não enviamos para os Açores e Madeira).';
export const isExcludedMerchantRegion = (region: unknown) => region === MERCHANT_ISLAND_REGION;
export const isMainlandPostalCode = (zip: unknown) => typeof zip === 'string' && /^[1-8]\d{3}\s*-?\s*\d{3}$/.test(zip.trim());
