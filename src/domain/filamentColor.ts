/** A fixed colour is product information, not an inventory variant key. */
const optionText = (value: unknown) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
export const isFilament = (name: unknown) => /\bfilamentos?\b/i.test(optionText(name));
export function fixedFilamentColor(product: Record<string, any> | undefined): string {
  if (!product || !isFilament(product.name) || (Array.isArray(product.variants) && product.variants.length > 0)) return '';
  const spec = Object.entries(product.specs || {}).find(([key]) => /^(cor|color|colour)$/i.test(key.trim()))?.[1];
  const color = optionText(spec) || optionText(product.color) || optionText(product.colour) || optionText(product.cor);
  return /^(?:v[aá]rias?|diversas?|sortido|aleat[oó]ri[oa]|[àa] escolha|n[aã]o indicad[oa]|n\/a)(?:\b|$)/i.test(color) ? '' : color;
}
export const storedItemOption = (item: Record<string, any>) => optionText(item.selectedVariant)
  || optionText(item.selectedVariant?.name) || optionText(item.variantName)
  || optionText(item.variant) || optionText(item.variant?.name);
export const storedItemColor = (item: Record<string, any>) => isFilament(item.name)
  ? storedItemOption(item) || optionText(item.color) || optionText(item.colour) || optionText(item.cor) : '';
export function orderItemOptionLabel(item: Record<string, any>): string {
  const label = optionText(item.selectedVariantLabel);
  const color = label || storedItemColor(item);
  const option = label || storedItemOption(item);
  return isFilament(item.name) ? (color ? 'Cor: ' + color : 'Cor não indicada') : (option ? 'Opção: ' + option : 'Sem variante');
}
export const canConfirmOrderColor = (order: Record<string, any>) =>
  ['A confirmar', 'Pendente', 'Processamento', 'Pago', 'Levantamento em Loja'].includes(order.status) &&
  order.fulfillmentStatus !== 'COMPLETED' && !order.fulfilledAt && !Number(order.afterSalesCount ?? 0);
/** Only add explicitly confirmed metadata; never modify a selected variant, price, quantity or unit ID. */
export function confirmedOrderColorUpdate(order: Record<string, any>, product: Record<string, any>, expectedColor: string) {
  if (!canConfirmOrderColor(order)) throw new Error('Só é possível completar a cor de encomendas ainda por expedir.');
  const id = Number(product.id);
  const color = fixedFilamentColor(product);
  if (!id || !color || color !== optionText(expectedColor)) throw new Error('A cor fixa da ficha mudou ou não está definida. Atualize os dados.');
  let count = 0;
  let found = false;
  const apply = (items: unknown) => Array.isArray(items) ? items.map(item => {
    if (!item || Number(item.productId) !== id) return item;
    if (item.isCustom || !isFilament(item.name) || storedItemOption(item)) throw new Error('O artigo já tem uma variante ou não corresponde a um filamento do catálogo.');
    const current = storedItemColor(item);
    if (current && current !== color) throw new Error('Já existe uma cor diferente registada neste artigo.');
    found = true;
    if (current) return item;
    count++;
    return { ...item, color };
  }) : items;
  const items = apply(order.items);
  const packages = Array.isArray(order.packages) ? order.packages.map((pkg: Record<string, any>) => ({ ...pkg, items: apply(pkg.items) })) : undefined;
  if (!found) throw new Error('Artigo não encontrado na encomenda.');
  // Do not write absent fields or change any other fields on the order.
  const update = { ...(Array.isArray(order.items) ? { items } : {}), ...(packages ? { packages } : {}) };
  return { update, changed: count > 0, color };
}
