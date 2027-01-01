import { FieldPath, FieldValue, type Firestore } from 'firebase-admin/firestore';
import { birthdayEligible, claimPersonalPoints, portugalDay } from './loyaltyLegacyPoints.js';

export type BirthdayAccount = { disabled: boolean; createdAt: number };
export type BirthdayReport = { days: string[]; checked: number; eligible: number; awarded: number; failed: number; dryRun: boolean };

// Revisit yesterday as well: a failed run or a date added after the daily run
// must not require a login. The same private annual claim is shared with old apps.
export function birthdayRunDays(now: number): string[] {
  const today = portugalDay(now);
  const yesterday = new Date(Date.parse(today + 'T12:00:00Z') - 86400000).toISOString().slice(0, 10);
  return [yesterday, today].filter(day => day >= '2027-01-01');
}

export async function awardBirthdays(db: Firestore, account: (uid: string) => Promise<BirthdayAccount | null>, now = Date.now(), dryRun = false): Promise<BirthdayReport> {
  const report: BirthdayReport = { days: birthdayRunDays(now), checked: 0, eligible: 0, awarded: 0, failed: 0, dryRun };
  if (!report.days.length) return report;
  let cursor: string | undefined;
  for (;;) {
    let query = db.collection('users').select('birthday', 'isGuest', 'isMerged').orderBy(FieldPath.documentId()).limit(100);
    if (cursor) query = query.startAfter(cursor);
    const page = await query.get();
    if (page.empty) break;
    // Bound parallel transactions and auth lookups, not the number of customers.
    for (let offset = 0; offset < page.docs.length; offset += 6) await Promise.all(page.docs.slice(offset, offset + 6).map(async record => {
      report.checked++;
      const user = record.data();
      if (user.isGuest || user.isMerged) return;
      const day = report.days.find(day => birthdayEligible(user.birthday, Date.parse(day + 'T12:00:00Z')));
      if (!day) return;
      try {
        const owner = await account(record.id);
        // Do not reward deleted/disabled accounts or invent a birthday before registration.
        if (!owner || owner.disabled || !Number.isFinite(owner.createdAt) || portugalDay(owner.createdAt) > day) return;
        report.eligible++;
        if (!dryRun) {
          const at = day === portugalDay(now) ? now : Date.parse(day + 'T12:00:00Z');
          const result = await claimPersonalPoints(db, record.id, 'birthday', undefined, at);
          report.awarded += result.awarded;
        }
      } catch (error) {
        // A profile may have been merged/deleted during the scan. Other failures
        // remain visible and are retried; successful claims are never repeated.
        if ((error as { status?: number }).status === 403) return;
        report.failed++;
        console.error('[birthday-award]', { code: (error as { code?: string }).code || 'award-failed' });
      }
    }));
    cursor = page.docs.at(-1)!.id;
    if (page.size < 100) break;
  }
  if (!dryRun) await db.collection('loyalty_birthday_runs_v1').doc(portugalDay(now)).set({
    lastRunAt: new Date(now).toISOString(), checked: report.checked, eligible: report.eligible,
    failed: report.failed, totalPointsAwarded: FieldValue.increment(report.awarded),
    status: report.failed ? 'retry-needed' : 'complete',
  }, { merge: true });
  return report;
}
