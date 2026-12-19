import type { VercelRequest, VercelResponse } from '@vercel/node';
import { FieldValue } from 'firebase-admin/firestore';
import { ApiError, handleApiError, requireAdmin, requirePost } from './adminAuth.js';
import { getAdminDb } from './firebaseAdmin.js';
import { shouldCountUniqueVisitor, shouldCountVisit, shouldRefreshPresence, trafficDay, TRAFFIC_ONLINE_WINDOW_MS, validTrafficId } from '../domain/traffic.js';

const deviceFromUserAgent = (value: unknown) => /iPhone|iPad|iPod|Android|Mobile/i.test(String(value || '')) ? 'Telemóvel' : 'Computador';
const count = (value: unknown) => Math.max(0, Number(value) || 0);

export default async function handleTraffic(request: VercelRequest, response: VercelResponse) {
  if (!requirePost(request, response)) return;
  response.setHeader('Cache-Control', 'no-store');
  try {
    const action = String(request.body?.action || '');
    if (action === 'ping') {
      if (request.headers['sec-fetch-site'] === 'cross-site') throw new ApiError(403, 'Origem inválida.');
      if (/bot|crawl|spider|preview|prerender|headless/i.test(String(request.headers['user-agent'] || ''))) {
        return response.status(200).json({ success: true, ignored: true });
      }
      const { visitorId, sessionId } = request.body ?? {};
      if (!validTrafficId(visitorId) || !validTrafficId(sessionId)) throw new ApiError(400, 'Identificador de visita inválido.');
      const database = getAdminDb();
      const now = Date.now();
      const day = trafficDay(new Date(now));
      const visitorRef = database.collection('online_users').doc(`presence_${visitorId}`);
      const sessionRef = database.collection('online_users').doc(`visit_${sessionId}`);
      const statsRef = database.collection('online_users').doc(`stats_${day}`);
      const device = deviceFromUserAgent(request.headers['user-agent']);
      await database.runTransaction(async (transaction) => {
        const [visitorSnapshot, sessionSnapshot] = await Promise.all([transaction.get(visitorRef), transaction.get(sessionRef)]);
        const visitor = visitorSnapshot.data() ?? {};
        const session = sessionSnapshot.data() ?? {};
        if (session.visitorId && session.visitorId !== visitorId) throw new ApiError(409, 'Sessão de visita inválida.');
        const newVisit = shouldCountVisit(session.lastCountedDate, day);
        const newVisitor = shouldCountUniqueVisitor(visitor.lastVisitDate, day);
        if (newVisit) {
          transaction.set(statsRef, {
            type: 'daily_stats', date: day,
            totalVisits: FieldValue.increment(1),
            uniqueVisitors: FieldValue.increment(newVisitor ? 1 : 0),
            lastUpdated: FieldValue.serverTimestamp(),
          }, { merge: true });
          transaction.set(sessionRef, { type: 'visit_session', visitorId, lastCountedDate: day }, { merge: true });
        }
        if (newVisitor || shouldRefreshPresence(visitor.lastActive, now)) {
          transaction.set(visitorRef, {
            type: 'presence', lastActive: now, lastVisitDate: day, device,
          }, { merge: true });
        }
      });
      return response.status(200).json({ success: true });
    }

    if (action === 'summary') {
      await requireAdmin(request);
      const database = getAdminDb();
      const now = Date.now();
      const today = trafficDay(new Date(now));
      const since = trafficDay(new Date(now - 29 * 86_400_000));
      const [activeSnapshot, statsSnapshot] = await Promise.all([
        database.collection('online_users').where('lastActive', '>=', now - TRAFFIC_ONLINE_WINDOW_MS).get(),
        database.collection('online_users').where('date', '>=', since).get(),
      ]);
      const active = activeSnapshot.docs.filter((doc) => doc.data().type === 'presence');
      const days = statsSnapshot.docs.map((doc) => doc.data()).filter((data) => data.type === 'daily_stats' && typeof data.date === 'string' && data.date <= today)
        .map((data) => ({ date: data.date as string, visits: count(data.totalVisits), visitors: count(data.uniqueVisitors) }))
        .sort((a, b) => a.date.localeCompare(b.date));
      const todayStats = days.find((day) => day.date === today);
      const lastSeven = days.filter((day) => day.date >= trafficDay(new Date(now - 6 * 86_400_000)));
      return response.status(200).json({
        success: true, sampledAt: new Date(now).toISOString(), online: active.length,
        devices: { mobile: active.filter((doc) => doc.data().device === 'Telemóvel').length, desktop: active.filter((doc) => doc.data().device === 'Computador').length },
        today: { visits: todayStats?.visits ?? 0, visitors: todayStats?.visitors ?? 0 },
        lastSevenDays: { visits: lastSeven.reduce((sum, day) => sum + day.visits, 0), visitors: lastSeven.reduce((sum, day) => sum + day.visitors, 0) },
        lastThirtyDays: { visits: days.reduce((sum, day) => sum + day.visits, 0), visitors: days.reduce((sum, day) => sum + day.visitors, 0) },
        days,
      });
    }
    throw new ApiError(400, 'Ação de visitas inválida.');
  } catch (error) {
    return handleApiError(response, error);
  }
}
