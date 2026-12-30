import assert from 'node:assert/strict';
import { watchStoreUpdates } from '../src/pwa/storeUpdates';
import { requiredBuildChecker } from '../src/pwa/requiredBuild';
for (const standalone of [true, false]) {
  const registration = new EventTarget() as EventTarget & { waiting: unknown; installing: EventTarget & { state: string } };
  let posts = 0;
  registration.waiting = { postMessage(message: unknown) { assert.deepEqual(message, { type: 'SKIP_WAITING' }); posts++; } };
  registration.installing = Object.assign(new EventTarget(), { state: 'installing' });
  watchStoreUpdates(registration as unknown as ServiceWorkerRegistration, {
    standalone: () => standalone, workers: new EventTarget() as unknown as ServiceWorkerContainer,
    updateAvailable: apply => { void apply(); }, reload: () => assert.fail('Worker owns navigation; no duplicate reload'), offlineReady: () => {},
  });
  assert.equal(posts, 1, 'Browser and standalone activate without user confirmation');
}
const states: unknown[] = [], updates: string[] = [];
let remote = 'v1', failure = false;
const check = requiredBuildChecker({ current: 'v1',
  fetchVersion: async () => { if (failure) throw Error('offline'); return remote; },
  state: value => states.push(value), update: async version => { updates.push(version); },
});
await check(); assert.deepEqual(states, ['checking', null]);
failure = true; await check(true); assert.equal(states.at(-1), 'offline');
failure = false; await check(true); assert.equal(states.at(-1), null);
remote = 'v2'; await check(); assert.equal(states.at(-1), 'updating'); assert.deepEqual(updates, ['v2']);
remote = ''; await check(); assert.equal(states.at(-1), 'offline');
console.log('Required store updates: browser/PWA auto-activation, server version, offline blocking and recovery passed');
