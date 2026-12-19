export const TRAFFIC_HEARTBEAT_MS = 60_000;
export const TRAFFIC_ONLINE_WINDOW_MS = 150_000;
export const TRAFFIC_SESSION_IDLE_MS = 30 * 60_000;

export const trafficDay = (date: Date) => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(date);

export const validTrafficId = (value: unknown): value is string => typeof value === 'string'
  && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);

export const shouldCountVisit = (lastCountedDate: unknown, day: string) => lastCountedDate !== day;
export const shouldCountUniqueVisitor = (lastVisitDate: unknown, day: string) => lastVisitDate !== day;

export const shouldRefreshPresence = (lastActive: unknown, now: number) => !Number.isFinite(Number(lastActive))
  || now - Number(lastActive) >= TRAFFIC_HEARTBEAT_MS - 10_000;

export const sessionExpired = (lastSeen: unknown, now: number) => Number.isFinite(Number(lastSeen))
  && Number(lastSeen) > 0 && now - Number(lastSeen) > TRAFFIC_SESSION_IDLE_MS;
