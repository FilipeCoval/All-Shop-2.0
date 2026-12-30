const tidy = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim();
const keyOf = (value: unknown) => tidy(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-PT');

type FilterableLot = { supplierName?: string; variant?: string };
type FilterChoice = { key: string; label: string };
export const lotSupplierChoice = (lot: FilterableLot): FilterChoice => {
  const name = tidy(lot.supplierName);
  const key = keyOf(name);
  if (/\btik\s*tok\b/.test(key)) return { key: 'market:tiktok', label: 'TikTok Shop' };
  if (/\bali\s*express\b/.test(key)) return { key: 'market:aliexpress', label: 'AliExpress' };
  if (/\balibaba\b/.test(key)) return { key: 'market:alibaba', label: 'Alibaba' };
  if (/\bamazon\b/.test(key)) return { key: 'market:amazon', label: 'Amazon' };
  if (/\btemu\b/.test(key)) return { key: 'market:temu', label: 'Temu' };
  return name ? { key: `supplier:${key}`, label: name } : { key: 'missing', label: 'Fornecedor não indicado' };
};

export const lotVariantChoice = (lot: FilterableLot): FilterChoice => {
  const variant = tidy(lot.variant);
  return variant ? { key: `variant:${keyOf(variant)}`, label: variant } : { key: 'missing', label: 'Sem variante' };
};
export const lotFilterChoices = (lots: FilterableLot[], choice: (lot: FilterableLot) => FilterChoice) =>
  [...new Map(lots.map((lot) => { const item = choice(lot); return [item.key, item]; })).values()]
    .sort((a, b) => a.label.localeCompare(b.label, 'pt-PT'));
export const matchesLotOriginAndVariant = (lot: FilterableLot, supplier: string, variant: string) =>
  (supplier === 'all' || lotSupplierChoice(lot).key === supplier)
  && (variant === 'all' || lotVariantChoice(lot).key === variant);
