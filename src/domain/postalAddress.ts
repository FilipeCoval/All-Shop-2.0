// Only the seven-digit postal code is sent to GEO API PT. The customer's
// name, street, door number and other checkout details stay in the store.
export const POSTAL_LOOKUP_URL = 'https://json.geoapi.pt/codigo_postal/';

export function formatPostalCode(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 7);
  return digits.length > 4 ? digits.slice(0, 4) + '-' + digits.slice(4) : digits;
}

export function isPostalCode(value: string): boolean {
  return /^\d{4}-\d{3}$/.test(value);
}

export type PostalAddress = {
  postalCode: string;
  locality: string;
  municipality: string;
  postalDesignation: string;
  streets: string[];
};

export type PostalLookupResult =
  | { kind: 'found'; address: PostalAddress }
  | { kind: 'not-found' }
  | { kind: 'unavailable' };

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const clean = (value: unknown): string => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';

export function normalizeAddress(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-PT')
    .replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^r\s+/, 'rua ').replace(/^av\s+/, 'avenida ')
    .replace(/^tv\s+/, 'travessa ').replace(/^lg\s+/, 'largo ')
    .replace(/^pct\s+/, 'praceta ').replace(/^estr\s+/, 'estrada ');
}

export function parsePostalAddress(value: unknown, postalCode: string): PostalAddress | null {
  const data = record(value);
  // Never apply a response for a different code (or an error page).
  if (!isPostalCode(postalCode) || clean(data.CP) !== postalCode) return null;
  const locality = clean(data.Localidade);
  const postalDesignation = clean(data['Designação Postal']);
  if (!locality && !postalDesignation) return null;
  // "partes" uses postal street names; "ruas" has abbreviated names in
  // some responses. Prefer the former, using the latter only as fallback.
  const official = Array.isArray(data.partes) ? data.partes.map(part => clean(record(part)['Artéria'])).filter(Boolean) : [];
  const fallback = Array.isArray(data.ruas) ? data.ruas.map(clean).filter(Boolean) : [];
  const seen = new Set<string>();
  const streets = (official.length ? official : fallback).filter(street => {
    const key = normalizeAddress(street);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { postalCode, locality: locality || postalDesignation, municipality: clean(data.Concelho), postalDesignation, streets };
}

export function matchesLocality(value: string, address: PostalAddress): boolean {
  const normalized = normalizeAddress(value);
  return Boolean(normalized) && [address.locality, address.postalDesignation].some(candidate => normalizeAddress(candidate) === normalized);
}

export function matchesStreet(value: string, address: PostalAddress): boolean {
  const normalized = normalizeAddress(value);
  return Boolean(normalized) && address.streets.some(street => normalizeAddress(street) === normalized);
}

export function suggestStreets(value: string, address: PostalAddress): string[] {
  const query = normalizeAddress(value);
  if (!query) return address.streets;
  return address.streets.filter(street => normalizeAddress(street).includes(query));
}

export async function lookupPostalAddress(postalCode: string, signal?: AbortSignal, request: typeof fetch = fetch): Promise<PostalLookupResult> {
  if (!isPostalCode(postalCode)) return { kind: 'not-found' };
  try {
    const response = await request(POSTAL_LOOKUP_URL + postalCode, {
      method: 'GET', signal, credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/json' },
    });
    if (response.status === 404) return { kind: 'not-found' };
    if (!response.ok) return { kind: 'unavailable' };
    const address = parsePostalAddress(await response.json(), postalCode);
    return address ? { kind: 'found', address } : { kind: 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
}
