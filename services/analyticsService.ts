import { modularDb } from './firebaseConfig';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { sessionExpired, TRAFFIC_HEARTBEAT_MS, validTrafficId } from '../src/domain/traffic';

const VISITOR_KEY = 'allshop_traffic_visitor';
const SESSION_KEY = 'allshop_traffic_session';
const LAST_SEEN_KEY = 'allshop_traffic_last_seen';
const newId = () => globalThis.crypto.randomUUID();

const storedId = (kind: 'localStorage' | 'sessionStorage', key: string) => {
    try {
        const storage = window[kind];
        const existing = storage.getItem(key);
        if (validTrafficId(existing)) return existing;
        const id = newId();
        storage.setItem(key, id);
        return id;
    } catch { return newId(); }
};

/** Conta sessões e presença aproximada sem guardar IP, nome ou páginas visitadas. */
export const trackVisit = () => {
    const visitorId = storedId('localStorage', VISITOR_KEY);
    let sessionId = storedId('sessionStorage', SESSION_KEY);
    let inFlight = false;
    const ping = () => {
        if (document.visibilityState !== 'visible' || !navigator.onLine || inFlight) return;
        try {
            if (sessionExpired(sessionStorage.getItem(LAST_SEEN_KEY), Date.now())) {
                sessionId = newId();
                sessionStorage.setItem(SESSION_KEY, sessionId);
            }
            sessionStorage.setItem(LAST_SEEN_KEY, String(Date.now()));
        } catch { /* Storage can be disabled; keep this tab's session ID. */ }
        inFlight = true;
        void fetch('/api/admin?resource=traffic', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'ping', visitorId, sessionId }),
        }).catch(() => undefined).finally(() => { inFlight = false; });
    };
    ping();
    const interval = window.setInterval(ping, TRAFFIC_HEARTBEAT_MS);
    document.addEventListener('visibilitychange', ping);
    window.addEventListener('focus', ping);
    window.addEventListener('online', ping);
    return () => {
        window.clearInterval(interval);
        document.removeEventListener('visibilitychange', ping);
        window.removeEventListener('focus', ping);
        window.removeEventListener('online', ping);
    };
};

export interface DailyStats {
    date: string;
    totalVisits: number;
    locations: Record<string, number>;
}

export const getAnalyticsData = async (days = 30): Promise<DailyStats[]> => {
    try {
        const endDate = new Date();
        const startDate = new Date();
        startDate.setDate(startDate.getDate() - days);
        
        const startStr = startDate.toISOString().split('T')[0];
        
        // Fetch all stats (avoid composite index requirement)
        // Since we only have 1 doc per day, fetching all and filtering in memory is efficient enough
        const snapshot = await getDocs(query(collection(modularDb, 'online_users'), where('type', '==', 'daily_stats')));

        const allStats = snapshot.docs.map(doc => doc.data() as DailyStats);
        
        // Filter and sort in memory
        return allStats
            .filter(stat => stat.date >= startStr)
            .sort((a, b) => b.date.localeCompare(a.date)); // Newest first

    } catch (error) {
        console.error("Error fetching analytics:", error);
        return [];
    }
};
