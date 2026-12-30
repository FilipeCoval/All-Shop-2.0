/** Public wording can change without renaming the inventory/reservation key. */
export const variantLabel = (variant?: { name?: string; displayName?: string }) =>
  variant?.displayName?.trim() || variant?.name || '';

export function selectedVariantLabel(products: readonly { id: number; variants?: { name: string; displayName?: string }[] }[], productId: number, key?: string) {
  return variantLabel(products.find(product => product.id === productId)?.variants?.find(variant => variant.name === key)) || key || '';
}

/** Only public text may change here; never accept stock, price or identity. */
export function updateVariantPublicText<T extends { name: string; displayName?: string }>(variants: readonly T[], key: string, input: { displayName: string; description?: string; features?: string[] }) {
  if (!variants.some(variant => variant.name === key)) throw Error('A opção já não existe. Atualize os dados.');
  const updated = variants.map(variant => variant.name !== key ? variant : {
    ...variant, displayName: String(input.displayName || '').trim().slice(0, 120),
    ...(input.description !== undefined ? { description: String(input.description).trim().slice(0, 500) } : {}),
    ...(input.features !== undefined ? { features: input.features.map(value => String(value).trim().slice(0, 500)).filter(Boolean).slice(0, 30) } : {}),
  });
  const names = updated.map(variant => variantLabel(variant).toLocaleLowerCase('pt-PT'));
  if (new Set(names).size !== names.length) throw Error('Existem opções com o mesmo nome apresentado.');
  return updated;
}
