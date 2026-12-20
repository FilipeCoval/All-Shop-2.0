import assert from 'node:assert/strict';
import {
  formatPostalCode, isPostalCode, lookupPostalAddress, matchesLocality, matchesStreet,
  parsePostalAddress, suggestStreets, POSTAL_LOOKUP_URL,
} from '../src/domain/postalAddress';

// Reduced fixture based on the public CP7 response; deliberately no GPS
// coordinates or individual door numbers.
const fixture = {
  CP: '4515-299', CP4: '4515', CP3: '299',
  Localidade: 'Lomba', Concelho: 'Gondomar', Distrito: 'Porto', 'Designação Postal': 'LOMBA GDM',
  partes: [{ 'Artéria': 'Rua Portal de Baixo' }, { 'Artéria': 'Rua Portal' }, { 'Artéria': 'R. Portal' }],
  ruas: ['R PORTAL'],
};

assert.equal(formatPostalCode('4515299'), '4515-299');
assert.equal(formatPostalCode('4515-299'), '4515-299');
assert.equal(formatPostalCode('4515'), '4515');
assert.equal(formatPostalCode('PT 4515-299'), '4515-299');
assert.equal(isPostalCode('4515-29'), false);
assert.equal(isPostalCode('4515-299'), true);

const address = parsePostalAddress(fixture, '4515-299');
assert.ok(address);
assert.equal(address.locality, 'Lomba');
assert.equal(address.municipality, 'Gondomar');
assert.deepEqual(address.streets, ['Rua Portal de Baixo', 'Rua Portal']);
assert.deepEqual(suggestStreets('portal', address), address.streets);
assert.deepEqual(suggestStreets('baixo', address), ['Rua Portal de Baixo']);
assert.deepEqual(suggestStreets('rua inexistente', address), []);
assert.equal(matchesLocality('lomba gdm', address), true);
assert.equal(matchesLocality('Porto', address), false);
assert.equal(matchesStreet('R. PORTAL', address), true);
assert.equal(matchesStreet('Rua Portal de', address), false);
assert.equal(parsePostalAddress(fixture, '4514-299'), null);
assert.equal(parsePostalAddress({ erro: 'Postal Code not found!' }, '4515-299'), null);
const noOfficial = parsePostalAddress({ ...fixture, partes: [], ruas: ['R AÇORES'] }, '4515-299');
assert.ok(noOfficial);
assert.equal(matchesStreet('Rua Acores', noOfficial), true);
assert.deepEqual(suggestStreets('acores', noOfficial), ['R AÇORES']);

const mockFetch: typeof fetch = async (input, init) => {
  assert.equal(input, POSTAL_LOOKUP_URL + '4515-299');
  assert.equal(init?.credentials, 'omit');
  assert.equal(init?.referrerPolicy, 'no-referrer');
  return new Response(JSON.stringify(fixture), { status: 200 });
};
assert.deepEqual(await lookupPostalAddress('4515-299', undefined, mockFetch), { kind: 'found', address });
assert.deepEqual(await lookupPostalAddress('4514-299', undefined, async () => new Response('{}', { status: 404 })), { kind: 'not-found' });
assert.deepEqual(await lookupPostalAddress('4515-299', undefined, async () => new Response('{}', { status: 429 })), { kind: 'unavailable' });
assert.deepEqual(await lookupPostalAddress('4515-299', undefined, async () => new Response('<html>Erro</html>', { status: 200 })), { kind: 'unavailable' });
assert.deepEqual(await lookupPostalAddress('4515-299', undefined, async () => { throw new Error('offline'); }), { kind: 'unavailable' });
assert.deepEqual(await lookupPostalAddress('4515-29', undefined, async () => { assert.fail('Incomplete CP must not call the API'); }), { kind: 'not-found' });
console.log('Postal address formatting, lookup, matching, privacy and manual fallback OK');
