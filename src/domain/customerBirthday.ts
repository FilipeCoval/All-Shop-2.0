export const birthdayToday = (now = Date.now()) => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(now);

// Existing profiles may contain an ISO timestamp. Keep the recorded calendar day.
export function birthdayInputValue(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:$|T)/.test(value)) return '';
  const date = value.slice(0, 10), parsed = new Date(date + 'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : '';
}

export function birthdayError(value: string, now = Date.now()): string | null {
  if (!value) return null; // Optional in both registration and account settings.
  const date = birthdayInputValue(value);
  return !date || date !== value || date >= birthdayToday(now)
    ? 'Indica uma data de nascimento válida, anterior ao dia de hoje.' : null;
}

export function hasBirthday(value: unknown, now = Date.now()): boolean {
  const date = birthdayInputValue(value);
  return !!date && !birthdayError(date, now);
}

export const birthdayMaximum = (now = Date.now()) => new Date(
  Date.parse(birthdayToday(now) + 'T00:00:00Z') - 86400000,
).toISOString().slice(0, 10);
