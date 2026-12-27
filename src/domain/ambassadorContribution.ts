/** Values are explicit, confirmed amounts in euro cents; no client-supplied values are trusted. */
export type ContributionInputs = {
  productsPaidCents: number | null;
  shippingPaidCents: number | null;
  productCostCents: number | null;
  storeShippingCostCents: number | null;
};

/** Do not award a commission while any cost is unknown. Negative contributions never earn commission. */
export function ambassadorContribution(input: ContributionInputs):
  | { status: 'pending'; reason: 'missing_or_invalid_amount' }
  | { status: 'ready'; contributionCents: number; commissionCents: number } {
  const amounts = [input.productsPaidCents, input.shippingPaidCents, input.productCostCents, input.storeShippingCostCents];
  if (amounts.some(value => value === null || !Number.isSafeInteger(value) || value < 0)) {
    return { status: 'pending', reason: 'missing_or_invalid_amount' };
  }
  const [products, shipping, cost, freight] = amounts as number[];
  const contributionCents = products + shipping - cost - freight;
  if (!Number.isSafeInteger(contributionCents)) return { status: 'pending', reason: 'missing_or_invalid_amount' };
  return { status: 'ready', contributionCents, commissionCents: Math.round(Math.max(0, contributionCents) / 100) };
}
