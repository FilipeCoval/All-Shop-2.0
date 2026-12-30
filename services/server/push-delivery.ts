import { randomUUID } from 'node:crypto';
import { acceptsCustomerNotification } from '../../src/domain/customerNotifications.js';
import { FieldValue, type Firestore, type DocumentSnapshot } from 'firebase-admin/firestore';
import { getMessaging, type Messaging } from 'firebase-admin/messaging';

export const pushTokens = (user: Record<string, any>): string[] => [...new Set([
  ...(Array.isArray(user.deviceTokens) ? user.deviceTokens : []), user.fcmToken,
].filter((token): token is string => typeof token === 'string' && token.length > 20 && token.length <= 4096))];
export const acceptsMarketing = (user: Record<string, any>) => !user.isMerged && user.notificationsEnabled === true;

export function pushPayload(message: { title: string; body: string; link: string; image?: string; data?: Record<string, string> }) {
  const messageId = randomUUID();
  return {
    notification: { title: message.title, body: message.body, ...(message.image ? { imageUrl: message.image } : {}) },
    data: { ...message.data, link: message.link, messageId },
    android: { priority: 'high' as const, ttl: 86_400_000, notification: { channelId: 'allshop_alerts', sound: 'default' } },
    webpush: {
      headers: { Urgency: 'high', TTL: '86400' },
      notification: {
        icon: 'https://www.all-shop.net/brand/all-shop-icon-192.png',
        badge: 'https://www.all-shop.net/brand/all-shop-badge-96.png',
        tag: messageId, data: { link: message.link },
        ...(message.image ? { image: message.image } : {}),
      },
      fcmOptions: { link: message.link },
    },
  };
}

// Register every installation, not just the latest token or the first 500.
export async function sendPushToUsers(database: Firestore, users: DocumentSnapshot[], message: Parameters<typeof pushPayload>[0], transport: Pick<Messaging, 'sendEachForMulticast'> = getMessaging()) {
  const tokens = [...new Set(users.filter(document=>acceptsCustomerNotification(document.data()??{},message.data?.type)).flatMap((document) => pushTokens(document.data() ?? {})))];
  const payload = pushPayload(message);
  let sentCount = 0; let failureCount = 0;
  const invalid = new Set<string>(); const errors: Record<string, number> = {};
  for (let offset = 0; offset < tokens.length; offset += 500) {
    const group = tokens.slice(offset, offset + 500);
    try {
      const result = await transport.sendEachForMulticast({ ...payload, tokens: group });
      sentCount += result.successCount; failureCount += result.failureCount;
      result.responses.forEach((item, index) => {
        if (item.success) return;
        const code = item.error?.code || 'messaging/unknown-error';
        errors[code] = (errors[code] || 0) + 1;
        if (['messaging/registration-token-not-registered', 'messaging/invalid-registration-token'].includes(code)) invalid.add(group[index]);
      });
    } catch (error: any) {
      // Continue remaining batches. Retrying accepted messages duplicates them.
      failureCount += group.length;
      const code = String(error?.code || 'messaging/send-failed');
      errors[code] = (errors[code] || 0) + group.length;
    }
  }
  let cleanupFailed = false;
  for (const document of users) {
    const stale = pushTokens(document.data() ?? {}).filter((token) => invalid.has(token));
    if (!stale.length) continue;
    try {
      await database.runTransaction(async (transaction) => {
        const latest = await transaction.get(document.ref);
        if (!latest.exists) return;
        transaction.update(document.ref, {
          deviceTokens: FieldValue.arrayRemove(...stale),
          ...(invalid.has(latest.data()?.fcmToken) ? { fcmToken: FieldValue.delete() } : {}),
        });
      });
    } catch { cleanupFailed = true; }
  }
  return { sentCount, failureCount, devices: tokens.length, invalidDevices: invalid.size, errors, cleanupFailed, messageId: payload.data.messageId };
}
