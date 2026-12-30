import type { VercelRequest, VercelResponse } from '@vercel/node';
import { acceptsCustomerNotification } from '../../domain/customerNotifications.js';
import { FieldValue } from 'firebase-admin/firestore';
import { sendPushToUsers, acceptsMarketing, pushTokens } from '../../../services/server/push-delivery.js';
import { isAllowedAdminIdentity, ApiError, handleApiError, requireAdmin, requirePost } from '../adminAuth.js';
import { getAdminDb } from '../firebaseAdmin.js';
import { adminAuditEntry, adminRequestId } from '../adminAudit.js';

const clean = (value: unknown, max: number) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const sendPush = (database: ReturnType<typeof getAdminDb>, users: FirebaseFirestore.QueryDocumentSnapshot[], title: string, body: string, image: string, link: string, type='campaign') => sendPushToUsers(database, users, { title, body, image, link, data: { type } });

const alertIdsFrom = (value: unknown) => Array.isArray(value)
  ? [...new Set(value.map((id) => clean(id, 180)).filter(Boolean))].slice(0, 300)
  : [];

export default async function handler(request: VercelRequest, response: VercelResponse) {
  if (!requirePost(request, response)) return;
  try {
    const admin = await requireAdmin(request);
    const database = getAdminDb();
    const action = clean(request.body?.action, 80);
    const requestId = adminRequestId(request.headers);

    if (action === 'close_stock_waitlist') {
      const alertIds = alertIdsFrom(request.body?.alertIds);
      if (!alertIds.length) throw new ApiError(400, 'Selecione pelo menos um pedido da lista de espera.');
      const references = alertIds.map((id) => database.collection('stock_alerts').doc(id));
      const snapshots = await database.getAll(...references);
      const batch = database.batch(); let closedCount = 0;
      snapshots.forEach((snapshot) => {
        if (!snapshot.exists || snapshot.data()?.status === 'NOTIFIED') return;
        const current = snapshot.data() ?? {};
        batch.update(snapshot.ref, { status: 'NOTIFIED', notifiedAt: FieldValue.serverTimestamp(), notifiedBy: admin.email });
        batch.set(database.collection('admin_audit_log').doc(), adminAuditEntry({
          action,
          actor: { uid: admin.uid, email: admin.email },
          target: { type: 'Alerta de stock', id: snapshot.id, label: String(current.productName || current.productId || 'Produto em lista de espera') },
          before: current,
          after: { ...current, status: 'NOTIFIED' },
          summary: 'Pedido da lista de espera marcado como avisado.',
          requestId,
        }));
        closedCount += 1;
      });
      if (closedCount) await batch.commit();
      await database.collection('admin_audit_log').add(adminAuditEntry({ action: 'close_stock_waitlist', actor: { uid: admin.uid, email: admin.email }, target: { type: 'Lista de espera', id: `${closedCount}`, label: 'Alertas de stock' }, before: null, after: { closedCount }, summary: 'Pedidos da lista de espera fechados.', requestId }));
      return response.status(200).json({ success: true, closedCount });
    }

    if (action === 'notify_stock_waitlist') {
      const alertIds = alertIdsFrom(request.body?.alertIds);
      const title = clean(request.body?.title, 120);
      const body = clean(request.body?.body, 500);
      const link = clean(request.body?.link, 2000) || 'https://www.all-shop.net';
      if (!alertIds.length) throw new ApiError(400, 'Selecione pelo menos um pedido da lista de espera.');
      if (!title || !body) throw new ApiError(400, 'Preencha o título e a mensagem.');
      if (!/^https:\/\//i.test(link)) throw new ApiError(400, 'O destino tem de usar um endereço HTTPS.');
      const alertSnapshots = await database.getAll(...alertIds.map((id) => database.collection('stock_alerts').doc(id)));
      const emails = new Set(alertSnapshots
        .filter((snapshot) => snapshot.exists && snapshot.data()?.status !== 'NOTIFIED')
        .map((snapshot) => clean(snapshot.data()?.email, 180).toLowerCase())
        .filter(Boolean));
      if (!emails.size) return response.status(200).json({ success: true, sentCount: 0, failureCount: 0, message: 'Estes pedidos já foram fechados ou não têm email.' });
      const usersSnapshot = await database.collection('users').get();
      const targetUsers = usersSnapshot.docs.filter((document) => emails.has(clean(document.data()?.email, 180).toLowerCase()));
      const result = await sendPush(database, targetUsers, title, body, '', link, 'stock_alert');
      await database.collection('admin_audit_log').add(adminAuditEntry({ action: 'notify_stock_waitlist_push', actor: { uid: admin.uid, email: admin.email }, target: { type: 'Lista de espera', id: `${emails.size}`, label: 'Aviso de reposição' }, before: null, after: result, summary: 'Aviso de reposição enviado aos clientes selecionados.', details: { matchedCustomers: targetUsers.length }, requestId }));
      return response.status(200).json({ success: true, ...result, matchedCustomers: targetUsers.length, bcc: [...emails].join(', ') });
    }

    const title = clean(request.body?.title, 120);
    const body = clean(request.body?.body, 500);
    const image = clean(request.body?.image, 2000);
    const link = clean(request.body?.link, 2000) || 'https://www.all-shop.net';
    const target = request.body?.target;
    const kind = target==='admins'?'admin_marketing_test':request.body?.notificationKind==='news'?'store_news':request.body?.notificationKind==='stock'?'stock_alert':'campaign';
    if (!['admins', 'all', 'specific', 'segment'].includes(target)) throw new ApiError(400, 'Escolha explicitamente o público: administradores ou clientes.');
    const selectedIds = target === 'specific' ? [request.body?.specificUserId] : target === 'segment' && Array.isArray(request.body?.userIds) ? request.body.userIds : [];
    if (['specific', 'segment'].includes(target) && (!selectedIds.length || selectedIds.length > 500 || selectedIds.some((id: unknown) => typeof id !== 'string' || !id || id.includes('/')))) throw new ApiError(400, 'Destinatários inválidos.');
    if (action !== 'preview_push' && (!title || !body)) throw new ApiError(400, 'Preencha o título e a mensagem.');
    if ((image && !/^https:\/\//i.test(image)) || !/^https:\/\//i.test(link)) throw new ApiError(400, 'A imagem e o destino têm de usar um endereço HTTPS.');

    const users = await database.collection('users').get();
    const targetUsers = users.docs.filter((document) => {
      const user = document.data();
      if (user.isMerged || !acceptsCustomerNotification(user,kind)) return false;
      if (target === 'specific') return selectedIds.includes(document.id);
      if (target === 'segment') return selectedIds.includes(document.id) && acceptsMarketing(user);
      return target === 'admins'
        ? isAllowedAdminIdentity(document.id, user.normalizedEmail || user.email)
        : acceptsMarketing(user);
    });
    if (action === 'preview_push') {
      const devices = new Set(targetUsers.flatMap(document => pushTokens(document.data()))).size;
      return response.status(200).json({ success: true, devices, accounts: targetUsers.length, message: `${devices} dispositivos registados neste público. Nenhuma notificação foi enviada. Abra a loja/admin e ative notificações em cada aparelho que falta.` });
    }
    const result = await sendPush(database, targetUsers, title, body, image, link,kind);
    if (!result.devices) return response.status(200).json({ success: true, ...result, message: 'Não existem dispositivos registados para este público.' });
    await database.collection('admin_audit_log').add(adminAuditEntry({ action: 'send_marketing_push', actor: { uid: admin.uid, email: admin.email }, target: { type: 'Campanha', id: target, label: target === 'admins' ? 'Administradores' : 'Clientes' }, before: null, after: result, summary: 'Notificação de marketing enviada.', details: { title, link, target }, requestId }));
    return response.status(200).json({ success: true, ...result });
  } catch (error) { return handleApiError(response, error); }
}
