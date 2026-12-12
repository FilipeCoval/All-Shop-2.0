import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { acceptsMarketing, pushPayload, pushTokens, sendPushToUsers } from '../services/server/push-delivery.js';
import legacyHandler from '../api/send-push.js';

const token = (index: number) => `fcm-test-installation-${String(index).padStart(6, '0')}`;
assert.deepEqual(pushTokens({ deviceTokens: [], fcmToken: token(1) }), [token(1)]);
assert.deepEqual(pushTokens({ deviceTokens: [token(1), token(2), token(1), null], fcmToken: token(3) }), [token(1), token(2), token(3)]);
assert.equal(acceptsMarketing({ notificationsEnabled: false }), false);
assert.equal(acceptsMarketing({ isMerged: true }), false);
assert.equal(acceptsMarketing({ deviceTokens: [token(1)] }), false, 'A support-only device is not marketing consent');
assert.equal(acceptsMarketing({ notificationsEnabled: true }), true);

const message = { title: 'Teste isolado', body: 'Sem envios reais', link: 'https://www.all-shop.net/#account' };
const payload = pushPayload(message);
assert.equal(payload.android.notification.channelId, 'allshop_alerts');
assert.equal(payload.android.notification.sound, 'default');
assert.equal(payload.data.link, message.link);
assert.notEqual(payload.data.messageId, pushPayload(message).data.messageId);
assert.equal(payload.webpush.notification.data.link, message.link);

const document = (data: any, id = 'user') => ({ data: () => data, ref: { id }, exists: true });
const groups: string[][] = [];
const users = [document({ deviceTokens: Array.from({ length: 1001 }, (_, index) => token(index)), fcmToken: token(1000) })];
const database = { runTransaction: async () => { throw new Error('No cleanup expected'); } };
const transport = { sendEachForMulticast: async (request: any) => {
  groups.push(request.tokens);
  return { successCount: request.tokens.length, failureCount: 0, responses: request.tokens.map(() => ({ success: true })) };
} };
const result = await sendPushToUsers(database as any, users as any, message, transport as any);
assert.equal(result.sentCount, 1001);
assert.deepEqual(groups.map(group => group.length), [500, 500, 1]);
assert.equal(new Set(groups.flat()).size, 1001);
groups.length = 0;
const tenDevices = await sendPushToUsers(database as any, [document({ deviceTokens: Array.from({ length: 10 }, (_, index) => token(index)) })] as any, message, transport as any);
assert.equal(tenDevices.sentCount, 10, 'Same account reaches all ten installations');

const updates: any[] = [];
const rotatingDatabase = { runTransaction: async (callback: any) => callback({
  get: async () => document({ fcmToken: token(9999), deviceTokens: [token(1), token(9999)] }),
  update: (_ref: any, update: any) => updates.push(update),
}) };
const partial = await sendPushToUsers(rotatingDatabase as any, [document({ deviceTokens: [token(1), token(2)], fcmToken: token(1) })] as any, message, {
  sendEachForMulticast: async () => ({ successCount: 0, failureCount: 2, responses: [
    { success: false, error: { code: 'messaging/registration-token-not-registered' } },
    { success: false, error: { code: 'messaging/server-unavailable' } },
  ] }),
} as any);
assert.equal(partial.invalidDevices, 1);
assert.equal(partial.failureCount, 2);
assert.equal(updates.length, 1);
assert.equal('fcmToken' in updates[0], false, 'Cleanup must preserve a concurrent refreshed token');
assert.equal(Array.isArray(updates[0].deviceTokens), false, 'Use atomic arrayRemove, not an old array snapshot');

let attempts = 0;
const resilient = await sendPushToUsers(database as any, users as any, message, { sendEachForMulticast: async (request: any) => {
  if (++attempts === 1) throw { code: 'messaging/server-unavailable' };
  return { successCount: request.tokens.length, failureCount: 0, responses: request.tokens.map(() => ({ success: true })) };
} } as any);
assert.equal(attempts, 3);
assert.equal(resilient.sentCount, 501);
assert.equal(resilient.failureCount, 500);

let status = 0;
await legacyHandler({ method: 'POST', headers: {}, body: { ...message, target: 'all' } } as any, {
  setHeader: () => {}, status(code: number) { status = code; return this; }, json: () => {},
} as any);
assert.equal(status, 401, 'Legacy URL must reject anonymous broadcasts');
const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
assert.match(read('services/firebaseConfig.ts'), /Notification\.requestPermission\(\)[\s\S]*await getPushMessaging\(\)/, 'Request permission directly from the click before Firebase async initialization');
assert.doesNotMatch(read('App.tsx'), /messaging\.onMessage/, 'Use the modular foreground subscription');
assert.doesNotMatch(read('components/SupportTicketModal.tsx'), /FORÇAR NOTIFICAÇÕES|Não deixa criar sem tentar ativar/, 'Support must remain available when notifications are unavailable');
assert.doesNotMatch(read('components/ClientArea.tsx'), /\[user\.notificationsEnabled, user\.deviceTokens\]/, 'Registration writes must not cause an onSnapshot registration loop');
assert.match(read('src/features/admin/AdminUtilitySections.tsx'), /target: 'admins'/);
assert.match(read('scripts/build-android.ps1'), /google-services\.json/);
assert.match(read('src/native/nativePush.ts'), /PushNotifications\.register\(\)/);
console.log('Push delivery: 10 devices, 1001 recipients, duplicates, fallback, partial failures, token rotation, opt-out and anonymous broadcast protection: OK');
