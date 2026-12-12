import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import type { MessagePayload } from 'firebase/messaging';

export const isNativePush = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
let token: string | null = null;
let initialized: Promise<void> | null = null;
let pending: Promise<string | null> | null = null;
const listeners = new Set<(message: MessagePayload) => void>();
const registrations = new Set<(token: string) => void>();

async function initialize() {
  if (!initialized) initialized = (async () => {
    await PushNotifications.addListener('registration', (result) => {
      token = result.value;
      registrations.forEach((listener) => listener(result.value));
    });
    await PushNotifications.addListener('pushNotificationReceived', (notification) => {
      const payload = { data: notification.data || {}, notification: { title: notification.title, body: notification.body }, messageId: notification.id } as MessagePayload;
      listeners.forEach((listener) => listener(payload));
    });
    await PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
      try {
        const link = new URL(notification.data?.link || 'https://www.all-shop.net/#account');
        if (link.protocol !== 'https:' || !['all-shop.net', 'www.all-shop.net'].includes(link.hostname)) return;
        if (link.pathname === '/admin') window.location.assign(link.href);
        else window.location.hash = link.hash || '#account';
      } catch { /* Ignore malformed notification destinations. */ }
    });
    await PushNotifications.createChannel({ id: 'allshop_alerts', name: 'All-Shop', description: 'Encomendas, suporte e novidades autorizadas', importance: 5, visibility: 1, sound: 'default', vibration: true });
  })();
  return initialized;
}

export async function nativePushToken(prompt: boolean): Promise<string | null> {
  await initialize();
  let permission = await PushNotifications.checkPermissions();
  if (permission.receive !== 'granted' && prompt) permission = await PushNotifications.requestPermissions();
  if (permission.receive !== 'granted') return null;
  if (token) return token;
  if (!pending) pending = new Promise<string | null>((resolve, reject) => {
    let errorHandle: { remove(): Promise<void> } | undefined;
    const finish = (value: string | null, error?: Error) => {
      clearTimeout(timer); registrations.delete(ready); void errorHandle?.remove();
      if (error) reject(error); else resolve(value);
    };
    const ready = (value: string) => finish(value);
    const timer = setTimeout(() => finish(null, new Error('O Android não devolveu o registo. Verifique a configuração Firebase da APK.')), 20_000);
    registrations.add(ready);
    void PushNotifications.addListener('registrationError', () => finish(null, new Error('Não foi possível registar notificações Android.')))
      .then((handle) => { errorHandle = handle; return PushNotifications.register(); }).catch(() => finish(null, new Error('Notificações Android indisponíveis nesta APK.')));
  }).finally(() => { pending = null; });
  return pending;
}

export function subscribeNativePush(listener: (message: MessagePayload) => void) {
  listeners.add(listener);
  void initialize().catch(() => {});
  return () => { listeners.delete(listener); };
}
