import { LOGO_SHARE_URL, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID } from '../../constants.js';

const text = (value: unknown, max = 500) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const money = (value: unknown) => Math.max(0, Number(value ?? 0) || 0).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });
const deliveryAddress = (shipping: Record<string, any>) => shipping.deliveryMethod === 'Pickup'
  ? 'Levantamento em loja'
  : [
      [text(shipping.street, 180), text(shipping.doorNumber, 40)].filter(Boolean).join(', '),
      text(shipping.addressExtra, 120),
      [text(shipping.zip, 30), text(shipping.city, 120)].filter(Boolean).join(' '),
    ].filter(Boolean).join('\n') || 'Morada não indicada';

const sendBrandedTelegramMessage = async (token: string, chatId: string, message: string) => {
  const canUseBrandedPhoto = Array.from(message).length <= 1000;
  const method = canUseBrandedPhoto ? 'sendPhoto' : 'sendMessage';
  return fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    signal: AbortSignal.timeout(8000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(canUseBrandedPhoto
      ? { chat_id: chatId, photo: LOGO_SHARE_URL, caption: message }
      : { chat_id: chatId, text: message }),
  });
};

/**
 * Alerts the operations chat after the preorder has been explicitly confirmed
 * by the customer in the message step. It deliberately runs on the server:
 * returning from WhatsApp/Telegram must not determine whether the admin gets
 * the alert.
 */
export async function notifyTelegramOfConfirmedPreorder(order: Record<string, any>) {
  // The environment variables allow the token to be removed from the public
  // app config without changing this workflow. The fallback preserves the
  // existing deployment until the production variables are configured.
  const token = text(process.env.TELEGRAM_BOT_TOKEN || TELEGRAM_BOT_TOKEN, 300);
  const chatId = text(process.env.TELEGRAM_CHAT_ID || TELEGRAM_CHAT_ID, 120);
  if (!token || !chatId) return { sent: false, skipped: true };

  const items = Array.isArray(order.items)
    ? order.items.map((item: any) => `• ${Math.max(1, Number(item?.quantity ?? 1))}x ${text(item?.name, 180) || 'Artigo'}${text(item?.selectedVariant, 100) ? ` (${text(item.selectedVariant, 100)})` : ''}`).join('\n')
    : '• Artigo não indicado';
  const shipping = order.shippingInfo && typeof order.shippingInfo === 'object' ? order.shippingInfo : {};
  const preorder = order.preorder && typeof order.preorder === 'object' ? order.preorder : {};
  const address = deliveryAddress(shipping);
  const message = [
    preorder.messagePending ? '🟠 PRÉ-RESERVA INICIADA · MENSAGEM POR CONFIRMAR' : '🟠 PRÉ-RESERVA · MENSAGEM CONFIRMADA',
    '',
    `Ref: #${text(order.id, 80).replace(/^#/, '')}`,
    `Cliente: ${text(shipping.name, 120) || 'Cliente'} (${text(shipping.phone, 50) || 'sem telefone'})`,
    `Email: ${text(shipping.email, 180) || 'não indicado'}`,
    `Morada: ${address}`,
    `Pagamento do sinal: ${text(shipping.paymentMethod, 80) || 'não indicado'}`,
    `Entrega: ${shipping.deliveryMethod === 'Pickup' ? 'Levantamento em loja' : 'Envio'}`,
    '',
    'Itens:',
    items,
    '',
    `Preço garantido: ${money(order.total)}`,
    `Sinal a receber (50%): ${money(preorder.depositDue)}`,
    `Saldo antes da expedição: ${money(preorder.balanceDue)}`,
    preorder.estimatedDispatchDate ? `Expedição prevista: ${text(preorder.estimatedDispatchDate, 20)}` : '',
    '',
    preorder.messagePending ? 'Pedido guardado. O cliente ainda não confirmou o envio da mensagem. Sem pagamento registado.' : 'Mensagem do cliente confirmada no site. Registe o sinal ou cancele a vaga na Dashboard.',
    `https://www.all-shop.net/admin?tab=preorders&order=${encodeURIComponent(String(order.id))}`,
  ].filter(Boolean).join('\n');

  try {
    const response = await sendBrandedTelegramMessage(token, chatId, message);
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`Telegram devolveu ${response.status}${detail ? `: ${detail.slice(0, 300)}` : ''}`);
    }
    return { sent: true, skipped: false };
  } catch (error) {
    console.warn('[preorder-telegram] A pré-reserva foi guardada, mas o alerta Telegram falhou.', error instanceof Error ? error.message : error);
    return { sent: false, skipped: false };
  }
}

export async function notifyTelegramOfFulfilledPreorder(order: Record<string, any>) {
  const token = text(process.env.TELEGRAM_BOT_TOKEN || TELEGRAM_BOT_TOKEN, 300);
  const chatId = text(process.env.TELEGRAM_CHAT_ID || TELEGRAM_CHAT_ID, 120);
  if (!token || !chatId) return { sent: false, skipped: true };

  const items = Array.isArray(order.items)
    ? order.items.map((item: any) => `• ${Math.max(1, Number(item?.quantity ?? 1))}x ${text(item?.name, 180) || 'Artigo'}${text(item?.selectedVariant, 100) ? ` (${text(item.selectedVariant, 100)})` : ''}`).join('\n')
    : '• Artigo não indicado';
  const shipping = order.shippingInfo && typeof order.shippingInfo === 'object' ? order.shippingInfo : {};
  const orderId = text(order.id, 80).replace(/^#/, '');
  const pickup = shipping.deliveryMethod === 'Pickup';
  const address = deliveryAddress(shipping);
  const message = [
    '✅ PRÉ-RESERVA CONVERTIDA EM ENCOMENDA',
    '',
    `Ref: #${orderId}`,
    `Cliente: ${text(shipping.name, 120) || 'Cliente'} (${text(shipping.phone, 50) || 'sem telefone'})`,
    `Email: ${text(shipping.email, 180) || 'não indicado'}`,
    `Morada: ${address}`,
    `Estado: ${pickup ? 'Pronta para levantamento' : 'Enviada'}`,
    order.trackingNumber ? `Rastreio: ${text(order.trackingNumber, 150)}` : '',
    '',
    'Itens:',
    items,
    '',
    `Total: ${money(order.total)}`,
    'O stock foi abatido pelos S/N e a pré-reserva passou para Encomendas.',
    `https://www.all-shop.net/admin?tab=orders&order=${encodeURIComponent(orderId)}`,
  ].filter(Boolean).join('\n');

  try {
    const response = await sendBrandedTelegramMessage(token, chatId, message);
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`Telegram devolveu ${response.status}${detail ? `: ${detail.slice(0, 300)}` : ''}`);
    }
    return { sent: true, skipped: false };
  } catch (error) {
    console.warn('[preorder-telegram] A encomenda foi concluída, mas o alerta Telegram falhou.', error instanceof Error ? error.message : error);
    return { sent: false, skipped: false };
  }
}
