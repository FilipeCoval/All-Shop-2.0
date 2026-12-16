import assert from 'node:assert/strict';
import { withFilamentImageCutout } from '../src/domain/filamentImageOverrides';
import type { Product } from '../types';

const original = 'https://www.elegoo.com/cdn/shop/files/PLA_Plus-black.jpg?v=1';
const other = 'https://www.elegoo.com/cdn/shop/files/PLA_Plus-White.jpg?v=1';
const product = {
  id: 1797004849564,
  name: 'ELEGOO PLA+',
  category: 'Impressão 3D',
  price: 13,
  image: original,
  images: [original, other],
  variants: [{ name: 'Preto', price: 13, image: original }, { name: 'Branco', price: 13, image: other }],
  description: '',
  stock: 1,
  features: [],
} satisfies Product;

const cutout = withFilamentImageCutout(product);
assert.equal(cutout.image, '/catalog/filaments/elegoo-pla-plus.webp');
assert.deepEqual(cutout.images, ['/catalog/filaments/elegoo-pla-plus.webp', '/catalog/filaments/elegoo-pla-plus-white.webp']);
assert.equal(cutout.variants?.[0].image, cutout.image);
assert.equal(cutout.variants?.[1].image, '/catalog/filaments/elegoo-pla-plus-white.webp');
assert.equal(product.image, original);

assert.equal(withFilamentImageCutout({ ...product, image: other }).image, other);
assert.equal(withFilamentImageCutout({ ...product, id: 123 }).image, original);
console.log('Filament image cutouts only replace matching original photos OK');
