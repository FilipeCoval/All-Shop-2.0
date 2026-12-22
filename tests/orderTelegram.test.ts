import assert from 'node:assert/strict';
import { fixedFilamentColor, formatTelegramOrderItem, notifyTelegramOfRecordedOrder, notifyTelegramOfAmendedOrder, testOperationsTelegram } from '../services/server/order-telegram.js';
import { notifyTelegramOfConfirmedPreorder } from '../services/server/preorder-telegram.js';

const items = [
  { name: 'Filamento ELEGOO PLA 1,75 mm — 1 kg', quantity: 2, selectedVariant: 'Branco' },
  { name: 'Filamento ELEGOO PLA+ 1,75 mm — 1 kg', quantity: 2, selectedVariant: 'Preto' },
  { name: 'Filamento SUNLU PLA 1,75 mm — 1 kg', quantity: 1, selectedVariant: 'Cinza' },
];
const order = { id: 'AS-294179', items, shippingInfo: { name: 'PRIVATE NAME', phone: 'PRIVATE PHONE', deliveryMethod: 'Pickup' }, total: 57.50 };
assert.match(formatTelegramOrderItem(items[0]), /2x .*\n   🎨 Cor: Branco/);
assert.match(formatTelegramOrderItem({ name: 'Filamento eSUN', color: 'Azul' }), /Cor: Azul/);
assert.match(formatTelegramOrderItem({ name: 'Filamento eSUN' }), /Cor não indicada/);
assert.match(formatTelegramOrderItem({ name: 'TV Box', selectedVariant: '4 GB' }), /Opção: 4 GB/);
assert.equal(fixedFilamentColor({ name: 'Filamento eSUN', specs: { Cor: 'Branco' } }), 'Branco');
assert.equal(fixedFilamentColor({ name: 'Filamento eSUN', specs: { Cor: 'Branco' }, variants: [{ name: 'Azul' }] }), '');
assert.equal(fixedFilamentColor({ name: 'Filamento eSUN', specs: { Cor: 'Várias' } }), '');
assert.equal(fixedFilamentColor({ name: 'TV Box', specs: { Cor: 'Branco' } }), '');
const previousFetch = globalThis.fetch;
const previousToken = process.env.TELEGRAM_BOT_TOKEN;
const previousChat = process.env.TELEGRAM_CHAT_ID;
const requests: Array<{ url: string; body: any }> = [];
try {
  process.env.TELEGRAM_BOT_TOKEN = 'fake-token';
  process.env.TELEGRAM_CHAT_ID = 'fake-chat';
  globalThis.fetch = (async (input, config) => {
    requests.push({ url: String(input), body: JSON.parse(String(config?.body)) });
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }) as typeof fetch;
  assert.equal((await notifyTelegramOfRecordedOrder(order)).sent, true);
  assert.match(requests[0].url, /sendPhoto$/);
  for (const color of ['Branco', 'Preto', 'Cinza']) assert.ok(requests[0].body.caption.includes('Cor: ' + color));
  await testOperationsTelegram(order);
  assert.match(requests[1].body.caption, /TESTE DE NOTIFICAÇÃO/);
  assert.match(requests[1].body.caption, /Cor: Branco/);
  assert.doesNotMatch(requests[1].body.caption, /PRIVATE/);
  await notifyTelegramOfConfirmedPreorder(order);
  assert.match(requests[2].body.caption, /Cor: Cinza/);
  await notifyTelegramOfAmendedOrder(order, { revision: 1, additions: items, updatedItems: items });
  assert.match(requests[3].body.caption ?? requests[3].body.text, /Cor: Preto/);
  const start = requests.length;
  const manyItems = Array.from({ length: 70 }, (_, index) => ({ name: 'Filamento ' + 'X'.repeat(100), quantity: 1, selectedVariant: 'Cor ' + index }));
  await notifyTelegramOfRecordedOrder({ ...order, items: manyItems });
  const messages = requests.slice(start).map(request => request.body.text ?? request.body.caption);
  assert.ok(messages.length > 1);
  assert.ok(messages.every(message => message.length <= 4000));
  assert.equal(messages.join('\n').match(/🎨 Cor: /g)?.length, 70);
  assert.ok(requests.every(request => request.body.disable_notification === false));
  assert.ok(requests.some(request => /sendMessage$/.test(request.url)));
} finally {
  globalThis.fetch = previousFetch;
  if (previousToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN; else process.env.TELEGRAM_BOT_TOKEN = previousToken;
  if (previousChat === undefined) delete process.env.TELEGRAM_CHAT_ID; else process.env.TELEGRAM_CHAT_ID = previousChat;
}
console.log('Telegram: variantes, cor fixa, aviso sonoro solicitado, pré-reserva, alterações e teste sem dados de cliente validados.');
