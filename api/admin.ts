import type { VercelRequest, VercelResponse } from '@vercel/node';
import { handleApiError } from '../src/server/adminAuth.js';

const handlers = {
  'recap-image': () => import('../src/server/adminRoutes/recapImage.js'),
  catalog: () => import('../src/server/adminRoutes/catalog.js'),
  inventory: () => import('../src/server/adminRoutes/inventory.js'),
  marketing: () => import('../src/server/adminRoutes/marketing.js'),
  misc: () => import('../src/server/adminRoutes/misc.js'),
  orders: () => import('../src/server/adminRoutes/orders.js'),
  loyalty: () => import('../src/server/adminRoutes/loyalty.js'),
  'loyalty-profile': () => import('../src/server/adminRoutes/loyaltyProfile.js'),
};

export default async function handler(request: VercelRequest, response: VercelResponse) {
  const rawResource = request.query.resource
    ?? (request as VercelRequest & { params?: { resource?: string } }).params?.resource;
  const resource = String(Array.isArray(rawResource) ? rawResource[0] : rawResource ?? '').toLowerCase();
  if (resource === 'legacy') {
    return response.status(410).json({ success: false, error: 'Endpoint antigo desativado.' });
  }
  // Share the existing function slot; this route has its own scheduler auth and
  // narrowly scoped public expiration trigger, not administrative permissions.
  if (resource === 'cart-expiry') {
    const selected = await import('../src/server/cartReservationCleanup.js');
    return selected.default(request as any, response as any);
  }
  if (resource === 'birthday-cron') {
    const selected = await import('../src/server/birthdayCron.js');
    return selected.default(request, response);
  }
  if (resource === 'push-devices') {
    const selected = await import('../src/server/pushDevices.js');
    return selected.default(request, response);
  }
  if (resource === 'traffic') {
    const selected = await import('../src/server/traffic.js');
    return selected.default(request, response);
  }
  const load = handlers[resource as keyof typeof handlers];
  if (!load) return response.status(404).json({ success: false, error: 'Área administrativa não encontrada.' });
  try {
    const selected = await load();
    return selected.default(request, response);
  } catch (error) {
    if (response.headersSent) return;
    return handleApiError(response, error);
  }
}
