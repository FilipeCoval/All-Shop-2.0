import assert from 'node:assert/strict';
import { updatePushInstallation } from '../src/server/pushDevices.js';

const records = new Map<string, any>();
const ref = (path: string) => ({ path });
const database = {
  collection: (collection: string) => ({ doc: (id: string) => ref(collection + '/' + id) }),
  runTransaction: async (callback: any) => callback({
    get: async (reference: any) => ({ exists: records.has(reference.path), data: () => records.get(reference.path) }),
    set: (reference: any, data: any, options: any) => records.set(reference.path, options?.merge ? { ...records.get(reference.path), ...data } : data),
    update: (reference: any, data: any) => records.set(reference.path, { ...records.get(reference.path), ...data }),
    delete: (reference: any) => records.delete(reference.path),
  }),
};
const token = (id: number) => 'valid-notification-installation-' + id;
for (let index = 0; index < 10; index++) await updatePushInstallation(database as any, 'admin', { action: 'register', deviceId: 'device-' + index, token: token(index), platform: index === 1 ? 'android' : 'web' });
assert.equal(records.get('users/admin').deviceTokens.length, 10);
await updatePushInstallation(database as any, 'admin', { action: 'register', deviceId: 'device-1', token: token(999), platform: 'android' });
assert.equal(records.get('users/admin').deviceTokens.length, 10);
assert.equal(records.get('users/admin').deviceTokens.includes(token(1)), false);
assert.equal(records.get('users/admin').deviceTokens.includes(token(999)), true);
await updatePushInstallation(database as any, 'different-account', { action: 'register', deviceId: 'device-1', token: token(999), platform: 'android' });
assert.equal(records.get('users/admin').deviceTokens.length, 9);
assert.deepEqual(records.get('users/different-account').deviceTokens, [token(999)]);
await updatePushInstallation(database as any, 'admin', { action: 'unregister', deviceId: 'device-1' });
assert.equal(records.has('push_installations/device-1'), true, 'Other accounts cannot unregister this installation');
await updatePushInstallation(database as any, 'different-account', { action: 'unregister', deviceId: 'device-1' });
assert.equal(records.has('push_installations/device-1'), false);
assert.deepEqual(records.get('users/different-account').deviceTokens, []);
assert.equal(records.get('users/admin').deviceTokens.length, 9, 'Logging out one device must preserve the others');
console.log('Push installation registration, ten devices, refresh, account switch and logout: OK');
