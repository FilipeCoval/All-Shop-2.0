import assert from 'node:assert/strict';
import { sessionExpired, shouldCountUniqueVisitor, shouldCountVisit, shouldRefreshPresence, trafficDay, validTrafficId } from '../src/domain/traffic';

const id = 'abfd1234-1234-4abc-8123-a123456789ab';
assert.equal(validTrafficId(id), true);
assert.equal(validTrafficId('user@example.com'), false);
assert.equal(validTrafficId('anything'), false);

assert.equal(trafficDay(new Date('2026-07-12T22:30:00Z')), '2026-07-12');
assert.equal(trafficDay(new Date('2026-07-12T23:30:00Z')), '2026-07-13');
assert.equal(trafficDay(new Date('2026-12-17T23:30:00Z')), '2026-12-17');

assert.equal(shouldCountVisit(undefined, '2026-12-17'), true);
assert.equal(shouldCountVisit('2026-12-17', '2026-12-17'), false);
assert.equal(shouldCountUniqueVisitor('2026-12-16', '2026-12-17'), true);
assert.equal(shouldCountUniqueVisitor('2026-12-17', '2026-12-17'), false);
assert.equal(shouldRefreshPresence(undefined, 100_000), true);
assert.equal(shouldRefreshPresence(60_000, 100_000), false);
assert.equal(shouldRefreshPresence(40_000, 100_000), true);
assert.equal(sessionExpired(undefined, 2_000_000), false);
assert.equal(sessionExpired(100_000, 1_800_000), false);
assert.equal(sessionExpired(100_000, 2_000_000), true);

console.log('Traffic domain tests passed.');
