import assert from 'node:assert/strict';
import { birthdayInputValue, birthdayError, birthdayMaximum, birthdayToday, hasBirthday } from '../src/domain/customerBirthday';

const now = Date.parse('2026-07-08T23:30:00Z');
assert.equal(birthdayToday(now), '2026-07-09', 'Uses the Portuguese calendar day, including summer time');
assert.equal(birthdayMaximum(now), '2026-07-08');
assert.equal(birthdayError('', now), null, 'Optional');
assert.equal(birthdayError('1992-02-29', now), null);
assert.ok(birthdayError('1991-02-29', now));
assert.ok(birthdayError('1990-02-30', now));
assert.ok(birthdayError('2026-07-09', now));
assert.ok(birthdayError('2027-01-01', now));
assert.equal(birthdayInputValue('1992-02-29T00:00:00.000Z'), '1992-02-29', 'Existing timestamp profiles remain editable');
assert.equal(birthdayInputValue('not-a-date'), '');
assert.equal(hasBirthday(undefined, now), false);
assert.equal(hasBirthday('1992-02-29T00:00:00.000Z', now), true);
assert.equal(hasBirthday('2027-01-01', now), false);
console.log('Optional birthdays, calendar validation, legacy profiles and Portuguese date boundaries: OK');
