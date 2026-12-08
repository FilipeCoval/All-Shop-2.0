import { LOGO_SHARE_URL } from '../../constants.js';

export const telegramText = (value: unknown, max = 500) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
export const telegramMoney = (value: unknown) => Math.max(0, Number(value ?? 0) || 0).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });

export const telegramDeliveryAddress = (shipping: Record<string, any>) => shipping.deliveryMethod === 'Pickup'
  ? 'Levantamento em loja'
  : [
      [telegramText(shipping.street, 180), telegramText(shipping.doorNumber, 40)].filter(Boolean).join(', '),
      telegramText(shipping.addressExtra, 120),
      [telegramText(shipping.zip, 30), telegramText(shipping.city, 120)].filter(Boolean).join(' '),
    ].filter(Boolean).join('\n') || 'Morada não indicada';

export async function sendOperationsTelegramMessage(message: string, context: string) {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
  if (!token || !chatId) return { sent: false, skipped: true };

  const canUseBrandedPhoto = message.length <= 1000;
  const method = canUseBrandedPhoto ? 'sendPhoto' : 'sendMessage';
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      signal: AbortSignal.timeout(6000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(canUseBrandedPhoto
        ? { chat_id: chatId, photo: LOGO_SHARE_URL, caption: message }
        : { chat_id: chatId, text: message.slice(0, 4000) }),
    });
    if (response.ok && (await response.json()).ok === true) return { sent: true, skipped: false };
    console.warn('[order-telegram] Aviso não enviado.', { context, status: response.status });
  } catch {
    // Transport errors can include the request URL, which contains the token.
    console.warn('[order-telegram] Aviso não enviado.', { context });
  }
  return { sent: false, skipped: false };
}

/** Call only with canonical order data after a successful database commit. */
export function notifyTelegramOfRecordedOrder(order: Record<string, any>) {
  const orderId = telegramText(order.id, 80).replace(/^#/, '');
  const shipping = order.shippingInfo || {};
  const items = (Array.isArray(order.items) ? order.items : []).slice(0, 20).map(item => {
    if (typeof item === 'string') return `• ${telegramText(item, 125)}`;
    const variant = telegramText(item?.selectedVariant, 40);
    return `• ${Math.max(1, Number(item?.quantity) || 1)}x ${telegramText(item?.name, 85) || 'Artigo'}${variant ? ` (${variant})` : ''}`;
  });

  return sendOperationsTelegramMessage([
    '📦 NOVA ENCOMENDA REGISTADA',
    `Ref: #${orderId}`,
    `Cliente: ${telegramText(shipping.name, 120) || 'Cliente'}`,
    `Tel: ${telegramText(shipping.phone, 40) || 'não indicado'}`,
    `Morada: ${telegramDeliveryAddress(shipping)}`,
    `Pagamento: ${telegramText(shipping.paymentMethod, 60) || 'não indicado'} · ${order.status === 'Pago' ? 'Pago' : 'A verificar'}`,
    `Total: ${telegramMoney(order.total)}`,
    `https://www.all-shop.net/admin?tab=orders&order=${encodeURIComponent(orderId)}`,
    '',
    'Itens:',
    ...items,
  ].join('\n'), 'recorded-order');
}
