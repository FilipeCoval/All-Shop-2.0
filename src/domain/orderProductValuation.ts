type Unit = { id?: string; serialNumber?: string; internalLabel?: string; barcode?: string };
type Lot = {
  id?: string; publicProductId?: number; variant?: string; status?: string;
  purchasePrice?: number; quantityBought?: number; cashbackStatus?: string; cashbackValue?: number;
  units?: Unit[];
};
type Item = {
  productId?: number; selectedVariant?: string; quantity?: number; isCustom?: boolean;
  unitCost?: number; unitIds?: string[]; serialNumbers?: string[];
};
type Order = { items?: Item[]; packages?: { items?: Item[] }[]; serialNumbersUsed?: string[]; totalProductCost?: number };
const code = (value: unknown) => String(value ?? '').normalize('NFKC').trim().toUpperCase();
const amount = (value: unknown) => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;
const quantity = (item: Item) => Math.floor(amount(item.quantity ?? 1));
const variant = (value: unknown) => String(value ?? '').trim().toLocaleLowerCase('pt');

export const receivedCashbackPerUnit = (lot?: Lot) => lot?.cashbackStatus === 'RECEIVED'
  ? amount(lot.cashbackValue) / Math.max(1, amount(lot.quantityBought ?? 1)) : 0;

/** Resolve all aliases to physical units BEFORE summing cost or cashback.
 * An internal id and a manufacturer's S/N can identify the same sold unit.
 * Packages replace the root item list; they are not additional sales.
 */
export function resolveOrderInventoryUnits<L extends Lot>(order: Order, lots: L[]) {
  const items = order.packages?.length ? order.packages.flatMap(pkg => pkg.items ?? []) : order.items ?? [];
  const candidates = lots.flatMap((lot, lotIndex) => (lot.units ?? []).map((unit, unitIndex) => ({
    lot, unit, key: `${lotIndex}:${unitIndex}`,
    aliases: new Set([unit.id, unit.serialNumber, unit.internalLabel, unit.barcode].map(code).filter(Boolean)),
  })));
  const references = (item: Item) => [...(item.serialNumbers ?? []), ...(item.unitIds ?? [])].map(code).filter(Boolean);
  const rootReferences = (order.serialNumbersUsed ?? []).map(code).filter(Boolean);
  const seen = new Set<string>();
  const counts = items.map(() => 0);
  const units: Array<{ lot: L; unit: Unit; itemIndex: number }> = [];
  const belongs = (lot: L, item: Item) => item.isCustom !== true
    && (item.productId == null || Number(lot.publicProductId) === Number(item.productId));
  const add = (reference: string, preferredIndex?: number) => {
    const matches = candidates.filter(entry => entry.aliases.has(reference)
      && (preferredIndex == null ? items.some(item => belongs(entry.lot, item)) : belongs(entry.lot, items[preferredIndex])));
    // Ambiguous or unknown identifiers must not invent another unit/cashback.
    if (matches.length !== 1 || seen.has(matches[0].key)) return;
    const entry = matches[0];
    const availableIndices = items.flatMap((item, index) => belongs(entry.lot, item) && counts[index] < quantity(item) ? [index] : []);
    // Recorded identities remain authoritative if a variant is renamed later.
    const itemIndex = preferredIndex ?? availableIndices.find(index => variant(items[index].selectedVariant) === variant(entry.lot.variant)) ?? availableIndices[0] ?? -1;
    if (itemIndex < 0 || counts[itemIndex] >= quantity(items[itemIndex])) return;
    seen.add(entry.key);
    counts[itemIndex] += 1;
    units.push({ lot: entry.lot, unit: entry.unit, itemIndex });
  };
  items.forEach((item, index) => { if (!item.isCustom) references(item).forEach(reference => add(reference, index)); });
  rootReferences.forEach(reference => add(reference));
  return { items, units, counts, hasReferences: rootReferences.length > 0 || items.some(item => !item.isCustom && references(item).length > 0) };
}

/** Shared by order details, reports and the initial after-sales valuation.
 * Legacy estimates are used only by reports when recorded costs are missing.
 * Nothing in this calculation writes to orders, lots or stock.
 */
export function calculateOrderProductValuation<L extends Lot>(order: Order, lots: L[], estimateLegacy = false) {
  const resolved = resolveOrderInventoryUnits(order, lots);
  const fallbackLot = (item: Item) => lots.find(lot => lot.publicProductId === item.productId && lot.status !== 'SOLD' && (!item.selectedVariant || lot.variant === item.selectedVariant))
    ?? lots.find(lot => lot.publicProductId === item.productId && (!item.selectedVariant || lot.variant === item.selectedVariant))
    ?? lots.find(lot => lot.publicProductId === item.productId);
  let cashbackReceived = resolved.units.reduce((sum, entry) => sum + receivedCashbackPerUnit(entry.lot), 0);
  if (estimateLegacy && !resolved.hasReferences) {
    cashbackReceived = resolved.items.filter(item => !item.isCustom).reduce((sum, item) => sum + receivedCashbackPerUnit(fallbackLot(item)) * quantity(item), 0);
  }
  let grossCost = order.totalProductCost == null ? null : amount(order.totalProductCost);
  if (grossCost == null && estimateLegacy) {
    grossCost = resolved.units.reduce((sum, entry) => sum + amount(entry.lot.purchasePrice), 0)
      + resolved.items.reduce((sum, item, index) => sum + (item.isCustom
        ? amount(item.unitCost) * quantity(item)
        : amount(fallbackLot(item)?.purchasePrice) * Math.max(0, quantity(item) - resolved.counts[index])), 0);
  }
  return { grossCost, cashbackReceived, netCost: grossCost == null ? null : Math.max(0, grossCost - cashbackReceived) };
}
