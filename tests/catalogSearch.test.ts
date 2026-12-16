import assert from 'node:assert/strict';
import { catalogSuggestions, filamentFacets, matchesCatalogSearch } from '../src/domain/catalogSearch';
import type { Product } from '../types';

const base: Product = { id: 1, name: 'Filamento SUNLU PLA 1,75 mm — 1 kg', category: 'Impressão 3D', description: '', image: '', price: 12, stock: 2, features: [] };
const sunlu = { ...base, specs: { Marca: 'SUNLU', Material: 'PLA' } };
const elegoo = { ...base, id: 2, name: 'Filamento ELEGOO PLA+ 1,75 mm — 1 kg', specs: { 'Marca / material': 'ELEGOO / PLA Plus (PLA+)' } };
const petg = { ...base, id: 3, name: 'Filamento SUNLU PETG-HF', description: 'Alternativa ao PLA' };
const dryer = { ...base, id: 4, name: 'Secador de filamentos PLA e PETG' };
const display = { ...base, id: 5, name: 'Telemóvel com display OLED', category: 'Telemóveis' };
const esun = { ...base, id: 6, name: 'Filamento eSUN PETG Basic preto' };
const anycubic = { ...base, id: 7, name: 'Filamento Anycubic PETG transparente' };
const catalog = [sunlu, elegoo, petg, dryer, display];

assert.deepEqual(filamentFacets(sunlu), { brand: 'SUNLU', material: 'PLA' });
assert.deepEqual(filamentFacets(elegoo), { brand: 'ELEGOO', material: 'PLA+' });
assert.deepEqual(filamentFacets(petg), { brand: 'SUNLU', material: 'PETG' });
assert.deepEqual(filamentFacets(esun), { brand: 'ESUN', material: 'PETG' });
assert.deepEqual(filamentFacets(anycubic), { brand: 'ANYCUBIC', material: 'PETG' });
assert.equal(filamentFacets(dryer), null);
assert.deepEqual(filamentFacets({ ...base, name: 'Filamento PVA' }), { material: 'Outros', brand: '' });
assert.deepEqual(filamentFacets({ ...base, name: 'Filamento flexível', specs: { ' MARCA/Material ': 'Nova Marca / TPU 95A' } }), { material: 'TPU', brand: 'Nova Marca' });
for (const [query, expected] of [
  ['PLA', [sunlu, elegoo]], ['pla+', [elegoo]], ['pla plus', [elegoo]], ['PLA ELEGOO', [elegoo]],
  ['sunlu', [sunlu, petg]], ['filamentos pla', [sunlu, elegoo]], [' PTEG ', [petg]], ['pet-g sunlu', [petg]], ['telemovel', [display]],
  ['impressao 3d', [sunlu, elegoo, petg, dryer]], ['ABS', []],
] as const) {
  assert.deepEqual(catalog.filter(product => matchesCatalogSearch(product, query)), expected, query);
  assert.deepEqual(catalogSuggestions([{ ...sunlu, isPrivate: true }, ...catalog], query), expected, query);
}
assert.deepEqual(catalogSuggestions(catalog, '  '), []);
console.log('Catalog search: material, brand, accessories and public suggestions OK');
