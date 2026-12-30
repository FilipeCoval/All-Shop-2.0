import type { UserCheckoutInfo } from '../../types';
const fields = ['name', 'email', 'phone', 'nif', 'street', 'doorNumber', 'zip', 'city', 'addressExtra', 'paymentMethod'] as const;
export function readCheckoutDraft(storage: Pick<Storage, 'getItem'>, key: string, orderId: string, now = Date.now()) {
  try {
    const data = JSON.parse(storage.getItem(key) || 'null');
    if (!data || data.orderId !== orderId || !Number.isFinite(data.savedAt) || now - data.savedAt > 2 * 60 * 60 * 1000 || data.savedAt > now) return null;
    const info = Object.fromEntries(fields.map(field => [field, typeof data.info?.[field] === 'string' ? data.info[field].slice(0, 300) : ''])) as unknown as UserCheckoutInfo;
    return { info, deliveryMethod: data.deliveryMethod === 'Pickup' ? 'Pickup' as const : 'Shipping' as const };
  } catch { return null; }
}
export function saveCheckoutDraft(storage: Pick<Storage, 'setItem'>, key: string, orderId: string, info: UserCheckoutInfo, deliveryMethod: string) {
  storage.setItem(key, JSON.stringify({ orderId, savedAt: Date.now(), info: Object.fromEntries(fields.map(field => [field, String(info[field] || '').slice(0, 300)])), deliveryMethod }));
}
