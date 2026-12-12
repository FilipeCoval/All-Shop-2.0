import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getAuth } from 'firebase-admin/auth';
import { getApp } from 'firebase-admin/app';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { ApiError, handleApiError, requirePost, isAllowedAdminIdentity } from './adminAuth.js';
import { getAdminDb } from './firebaseAdmin.js';
import { pushTokens, sendPushToUsers } from '../../services/server/push-delivery.js';

export default async function handler(request: VercelRequest, response: VercelResponse) {
  if (!requirePost(request, response)) return;
  try {
    const bearer = String(request.headers.authorization || '').match(/^Bearer\s+(.+)$/i)?.[1];
    if (!bearer) throw new ApiError(401, 'Inicie sessão para registar este dispositivo.');
    const identity = await getAuth(getApp()).verifyIdToken(bearer).catch(() => { throw new ApiError(401, 'A sessão expirou.'); });
    const { action, deviceId, token, platform } = request.body || {};
    if (action === 'ticket_activity') {
      const ticketId = request.body?.ticketId;
      if (typeof ticketId !== 'string' || !ticketId || ticketId.length > 100 || ticketId.includes('/')) throw new ApiError(400, 'Pedido de suporte inválido.');
      const database = getAdminDb();
      const ticketSnapshot = await database.collection('support_tickets').doc(ticketId).get();
      const ticket = ticketSnapshot.data();
      const admin = isAllowedAdminIdentity(identity.uid, identity.email);
      if (!ticket || (!admin && ticket.userId !== identity.uid)) throw new ApiError(403, 'Sem acesso a este pedido de suporte.');
      // Only derive recipients/content from the actual owned ticket. This is
      // not a public arbitrary-send endpoint. Throttle repeated notifications.
      const throttle = database.collection('support_push_throttle').doc(identity.uid);
      const now = Date.now();
      const claimed = await database.runTransaction(async transaction => {
        const previous = await transaction.get(throttle);
        if (now - Number(previous.data()?.sentAt || 0) < 30_000) return false;
        transaction.set(throttle, { sentAt: now });
        return true;
      });
      if (!claimed) return response.status(200).json({ success: true, throttled: true });
      const users = await database.collection('users').get();
      const recipients = users.docs.filter(document => admin ? document.id === ticket.userId : isAllowedAdminIdentity(document.id, document.data().normalizedEmail || document.data().email));
      const result = await sendPushToUsers(database, recipients, {
        title: admin ? 'Resposta do suporte All-Shop' : 'Nova atividade no suporte',
        body: String(ticket.subject || 'Abra o pedido de suporte para consultar.').slice(0, 180),
        link: admin ? 'https://www.all-shop.net/#account' : 'https://www.all-shop.net/admin?tab=support',
        data: { type: 'support_activity', ticketId },
      });
      return response.status(200).json({ success: true, ...result });
    }
    if (!['register', 'unregister'].includes(action) || typeof deviceId !== 'string' || !/^[a-zA-Z0-9-]{16,100}$/.test(deviceId)) throw new ApiError(400, 'Registo de dispositivo inválido.');
    if (action === 'register' && (typeof token !== 'string' || token.length < 21 || token.length > 4096)) throw new ApiError(400, 'Registo de notificações inválido.');
    const database = getAdminDb();
    await updatePushInstallation(database, identity.uid, { action, deviceId, token, platform });
    return response.status(200).json({ success: true });
  } catch (error) { return handleApiError(response, error); }
}

export async function updatePushInstallation(database: Firestore, userId: string, input: { action: string; deviceId: string; token?: string; platform?: string }) {
  const { action, deviceId, token, platform } = input;
  const installationRef = database.collection('push_installations').doc(deviceId);
  const userRef = database.collection('users').doc(userId);
  await database.runTransaction(async (transaction) => {
    const installation = await transaction.get(installationRef);
    const previous = installation.data();
    const user = await transaction.get(userRef);
    const previousUserRef = previous?.userId && previous.userId !== userId ? database.collection('users').doc(previous.userId) : null;
    const previousUser = previousUserRef ? await transaction.get(previousUserRef) : null;
    if (action === 'unregister') {
      if (previous?.userId !== userId) return;
      transaction.set(userRef, {
        deviceTokens: pushTokens(user.data() || {}).filter((value) => value !== previous.token),
        ...(user.data()?.fcmToken === previous.token ? { fcmToken: FieldValue.delete() } : {}),
      }, { merge: true });
      transaction.delete(installationRef);
      return;
    }
    if (previous && previousUser?.exists && previousUserRef) transaction.update(previousUserRef, {
      deviceTokens: pushTokens(previousUser.data() || {}).filter((value) => value !== previous.token),
      ...(previousUser.data()?.fcmToken === previous.token ? { fcmToken: FieldValue.delete() } : {}),
    });
    const oldToken = previous?.userId === userId ? previous.token : null;
    transaction.set(userRef, {
      deviceTokens: [...new Set([...pushTokens(user.data() || {}).filter((value) => value !== oldToken), token])],
      fcmToken: token,
      pushUpdatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    transaction.set(installationRef, {
      userId: userId, token, platform: platform === 'android' ? 'android' : 'web', updatedAt: FieldValue.serverTimestamp(),
    });
  });
}

