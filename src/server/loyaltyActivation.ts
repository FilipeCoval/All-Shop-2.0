// Hosted deployments must explicitly opt in only after the legacy point rules
// and real end-to-end account/checkout tests have passed. Local tests use isolated fixtures.
export function loyaltyWritesEnabled(): boolean {
  return !process.env.VERCEL_ENV || (process.env.VERCEL_ENV === 'production' && process.env.ALLSHOP_LOYALTY_WRITE_ENABLED === 'true');
}

// Annual recognition has no wallet transactions. It must not depend on the
// monetary launch flag; the annual handlers still reject open calendar years.
export function loyaltyMedalsWritesEnabled(): boolean {
  return !process.env.VERCEL_ENV || process.env.VERCEL_ENV === 'production';
}

export function loyaltyProgramStatus(now = Date.now()) {
  const started = now >= Date.parse('2027-01-01T00:00:00Z');
  const active = started && loyaltyWritesEnabled();
  return { started, active, birthdayAutomatic: active && !!process.env.CRON_SECRET, startsAt: '2027-01-01T00:00:00Z' };
}
