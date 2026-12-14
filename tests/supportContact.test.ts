import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
assert.match(read('constants.ts'), /SUPPORT_EMAIL = 'suporte@all-shop\.net'/);
for (const file of ['components/Contact.tsx', 'components/Returns.tsx']) {
  assert.match(read(file), /mailto:\$\{SUPPORT_EMAIL\}/);
  assert.doesNotMatch(read(file), /suporte@allshop\.com/);
}
console.log('Public support contacts use the correct shared domain and clickable email links: OK');
