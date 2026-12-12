import { sendPushToUsers } from './push-delivery.js';
import { type Firestore, type QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { isAllowedAdminIdentity } from '../../src/server/adminAuth.js';

const clean = (value: unknown, max = 500) => String(value ?? '').trim().slice(0, max);

const adminPwaLink = (orderId: string) => {
  const base = clean(process.env.ADMIN_PWA_URL, 1000) || 'https://www.all-shop.net/admin';
  const separator = base.includes('?') ? '&' : '?';
  return `${base}${separator}tab=orders&order=${encodeURIComponent(orderId)}`;
};

export async function notifyAdminsOfNewOrder(database: Firestore, order: Record<string, any>) {
  const users = await database.collection('users').get();
  const adminDocuments: QueryDocumentSnapshot[] = [];

  users.forEach((document) => {
    const data = document.data();
    const email = clean(data.normalizedEmail || data.email, 200).toLowerCase();
    if (data.isMerged || !isAllowedAdminIdentity(document.id, email)) return;
    adminDocuments.push(document);
  });

  const orderId = clean(order.id, 80).replace(/^#/, '');
  const customer = clean(order.shippingInfo?.name || order.shippingInfo?.email, 120) || 'Novo cliente';
  const total = Number(order.total || 0).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });
  const preorder = order.preorder?.kind === 'PREORDER' ? order.preorder : null;
  const amended = order.notificationKind === 'order_amended';
  const deposit = Number(preorder?.depositDue || 0).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });
  const link = adminPwaLink(orderId);
  const result = await sendPushToUsers(database, adminDocuments, {
    title: amended ? `Encomenda alterada #${orderId}` : preorder ? `Nova pré-reserva #${orderId}` : `Nova encomenda #${orderId}`,
    body: preorder ? `${customer} · sinal de ${deposit} · total ${total}` : `${customer} · ${total}`,
    link,
    data: { type: amended ? 'order_amended' : preorder ? 'new_preorder' : 'new_order', orderId },
  });

  return { sent: result.sentCount, failed: result.failureCount };
}
