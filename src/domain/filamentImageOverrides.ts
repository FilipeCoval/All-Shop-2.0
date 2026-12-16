import type { Product } from '../../types';

// Keep the catalog cutouts local so they render consistently in light and dark
// themes. Only replace the known original: a new image uploaded in admin wins.
type Cutout = {
  original: string;
  replacement: string;
  additional?: { original: string; replacement: string }[];
};

const cutouts: Record<number, Cutout> = {
  1795382330484: {
    original: '85f2c018-eced-4de6-a367-c338fa2de8d0-PLA-SUNLU',
    replacement: '/catalog/filaments/sunlu-pla.webp',
  },
  1797004849564: {
    original: 'PLA_Plus-black.jpg',
    replacement: '/catalog/filaments/elegoo-pla-plus.webp',
    additional: [
      { original: 'PLA_Plus-White.jpg', replacement: '/catalog/filaments/elegoo-pla-plus-white.webp' },
      { original: 'PLA_Plus-Dark_Blue.jpg', replacement: '/catalog/filaments/elegoo-pla-plus-blue.webp' },
      { original: 'PLA_Plus-red.jpg', replacement: '/catalog/filaments/elegoo-pla-plus-red.webp' },
    ],
  },
  1797366093331: {
    original: 'petg-trans-filament.jpg',
    replacement: '/catalog/filaments/anycubic-petg.webp',
  },
  1797366192124: {
    original: 'PLA_1.75mm_Black_1kg.jpg',
    replacement: '/catalog/filaments/elegoo-pla.webp',
  },
  1797366269404: {
    original: 'Silk-PLA-1KG-silk-gold-with-model.jpg',
    replacement: '/catalog/filaments/elegoo-pla-silk-gold.webp',
    additional: [
      { original: 'Silk-PLA-1KG-silk-blue-purple-with-model.jpg', replacement: '/catalog/filaments/elegoo-pla-silk-blue-purple.webp' },
    ],
  },
};

export const withFilamentImageCutout = (product: Product): Product => {
  const cutout = cutouts[product.id];
  if (!cutout || !product.image.includes(cutout.original)) return product;

  const replaceImage = (image: string) => {
    if (image === product.image) return cutout.replacement;
    return cutout.additional?.find(candidate => image.includes(candidate.original))?.replacement ?? image;
  };

  return {
    ...product,
    image: cutout.replacement,
    images: product.images?.map(replaceImage),
    variants: product.variants?.map(variant => ({
      ...variant,
      image: variant.image ? replaceImage(variant.image) : variant.image,
    })),
  };
};
