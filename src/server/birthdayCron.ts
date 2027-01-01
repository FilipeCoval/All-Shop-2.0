import type { VercelRequest, VercelResponse } from '@vercel/node';
import { timingSafeEqual } from 'node:crypto';
import { getAuth } from 'firebase-admin/auth';
import { getAdminDb } from './firebaseAdmin.js';
import { handleApiError } from './adminAuth.js';
import { loyaltyWritesEnabled } from './loyaltyActivation.js';
import { awardBirthdays, type BirthdayAccount } from './birthdayAwards.js';

export const birthdayCronAuthorized = (authorization: unknown, secret = process.env.CRON_SECRET): boolean => {
  if (!secret) return false;
  const expected = Buffer.from('Bearer ' + secret), supplied = Buffer.from(String(authorization || ''));
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
};

export default async function handler(req: VercelRequest, res: VercelResponse, dependencies: {
  database?: ReturnType<typeof getAdminDb>; account?: (uid: string) => Promise<BirthdayAccount | null>; now?: () => number;
} = {}) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return res.status(405).json({ success: false });
  if (!birthdayCronAuthorized(req.headers.authorization)) return res.status(401).json({ success: false });
  if (!loyaltyWritesEnabled() || process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production') return res.status(409).json({ success: false, error: 'Agendamento protegido neste ambiente.' });
  try {
    const account = dependencies.account ?? (async (uid: string) => {
      try { const user = await getAuth().getUser(uid); return { disabled: user.disabled, createdAt: Date.parse(user.metadata.creationTime) }; }
      catch (error) { if ((error as { code?: string }).code === 'auth/user-not-found') return null; throw error; }
    });
    const report = await awardBirthdays(dependencies.database ?? getAdminDb(), account, (dependencies.now ?? Date.now)(), req.query.dryRun === '1');
    return res.status(report.failed ? 503 : 200).json({ success: report.failed === 0, ...report });
  } catch (error) { return handleApiError(res, error); }
}
