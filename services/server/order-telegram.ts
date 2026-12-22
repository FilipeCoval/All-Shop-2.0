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

export async function sendOperationsTelegramMessage(message: string, context: string): Promise<{ sent: boolean; skipped: boolean }> {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
  if (!token || !chatId) return { sent: false, skipped: true };

  // Split on line boundaries, retaining the supplied context on continuations.
  if (message.length > 4000) {
    const heading = [message.split('\n', 1)[0], message.match(/(?:Ref: |Artigos registados em )#AS-\d+/i)?.[0]].filter(Boolean).join(' · ').slice(0, 180);
    let remaining = message;
    while (remaining.length > 0) {
      const prefix = remaining === message ? '' : heading + ' · Continuação\n';
      const max = 3900 - prefix.length;
      const cut = remaining.length <= max ? remaining.length : remaining.lastIndexOf('\n', max) > 0 ? remaining.lastIndexOf('\n', max) : max;
      const result = await sendOperationsTelegramMessage(prefix + remaining.slice(0, cut), context);
      if (!result.sent) return result;
      remaining = remaining.slice(cut).replace(/^\n/, '');
    }
    return { sent: true, skipped: false };
  }
  const canUseBrandedPhoto = message.length <= 1000;
  const method = canUseBrandedPhoto ? 'sendPhoto' : 'sendMessage';
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      signal: AbortSignal.timeout(6000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(canUseBrandedPhoto
        ? { chat_id: chatId, photo: LOGO_SHARE_URL, caption: message, disable_notification: false }
        : { chat_id: chatId, text: message, disable_notification: false }),
    });
    if (response.ok && (await response.json()).ok === true) return { sent: true, skipped: false };
    console.warn('[order-telegram] Aviso não enviado.', { context, status: response.status });
  } catch {
    // Transport errors can include the request URL, which contains the token.
    console.warn('[order-telegram] Aviso não enviado.', { context });
  }
  return { sent: false, skipped: false };
}

// Use only the variant/colour recorded on the order itself, never guess from a photo or stock.
const optionText = (value: unknown) => typeof value === 'string' ? telegramText(value, 120) : '';
const storedOption = (item: Record<string, any>) => optionText(item.selectedVariant)
  || optionText(item.selectedVariant?.name) || optionText(item.variantName)
  || optionText(item.variant) || optionText(item.variant?.name);
export function fixedFilamentColor(product: Record<string, any>): string {
  if (!/\bfilamentos?\b/i.test(optionText(product.name)) || (Array.isArray(product.variants) && product.variants.length > 0)) return '';
  const spec = Object.entries(product.specs || {}).find(([key]) => /^(cor|color|colour)$/i.test(key.trim()))?.[1];
  const color = optionText(spec) || optionText(product.color) || optionText(product.colour) || optionText(product.cor);
  return /^(?:v[aá]rias?|diversas?|sortido|aleat[oó]ri[oa]|[àa] escolha|n[aã]o indicad[oa]|n\/a)(?:\b|$)/i.test(color) ? '' : color;
}
export function formatTelegramOrderItem(item: unknown, includePrice = false): string {
  if (typeof item === 'string') return `• ${telegramText(item, 125)}`;
  const line = item && typeof item === 'object' ? item as Record<string, any> : {};
  const name = telegramText(line.name, 150) || 'Artigo';
  const quantity = Math.max(1, Number(line.quantity) || 1);
  const isFilament = /\bfilamentos?\b/i.test(name);
  const color = isFilament ? optionText(line.color) || optionText(line.colour) || optionText(line.cor) : '';
  const option = storedOption(line);
  const detail = isFilament
    ? (option || color ? `\n   🎨 Cor: ${option || color}` : '\n   ⚠️ Cor não indicada — verificar no painel')
    : (option ? `\n   Opção: ${option}` : '');
  return `• ${quantity}x ${name}${includePrice ? ` · ${telegramMoney(Number(line.price) * quantity)}` : ''}${detail}`;
}

/** A real alert test, without creating an order or reading customer data. */
export function testOperationsTelegram(order?: Record<string, any>) {
  return sendOperationsTelegramMessage([
    '🔔 TESTE DE NOTIFICAÇÃO — ALL-SHOP',
    'Mensagem de teste solicitada na administração. Não é uma encomenda.',
    '',
    order ? `Artigos registados em #${telegramText(order.id, 80).replace(/^#/, '')}:` : 'Exemplo de apresentação:',
    ...(order ? (Array.isArray(order.items) ? order.items : []).map(item => formatTelegramOrderItem(item)) : [formatTelegramOrderItem({ name: 'Filamento de exemplo — 1 kg', quantity: 1, selectedVariant: 'Branco' })]),
    '',
    'Se recebeste esta mensagem, confirma se o Telegram emitiu o alerta sonoro.',
  ].join('\n'), 'notification-test');
}

/** Call only with canonical order data after a successful database commit. */
export async function notifyTelegramOfRecordedOrder(order: Record<string, any>) {
  const orderId = telegramText(order.id, 80).replace(/^#/, '');
  const shipping = order.shippingInfo || {};
  const items = (Array.isArray(order.items) ? order.items : []).map(item => formatTelegramOrderItem(item));

  const header = [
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
  ].join('\n');
  // Preserve every article and its option even when Telegram's message limit is reached.
  const chunks = [header];
  for (const item of items) {
    const last = chunks.length - 1;
    if (chunks[last].length + item.length + 1 <= 3800) chunks[last] += '\n' + item;
    else chunks.push(`📦 #${orderId} · Continuação dos itens\n${item}`);
  }
  for (const chunk of chunks) {
    const result = await sendOperationsTelegramMessage(chunk, 'recorded-order');
    if (!result.sent) return result;
  }
  return { sent: true, skipped: false };
}

export async function notifyTelegramOfAmendedOrder(order: Record<string, any>, change: Record<string, any>) {
  const lines = (items: any[]) => items.map(i => formatTelegramOrderItem(i, true));
  const sections = [
    '✏️ ENCOMENDA ALTERADA — NÃO É UMA NOVA ENCOMENDA',
    `Ref: #${telegramText(order.id, 80)} · alteração ${change.revision}`,
    `Cliente: ${telegramText(order.shippingInfo?.name, 120)}`,
    `Tel: ${telegramText(order.shippingInfo?.phone, 40)}`,
    `Morada: ${telegramDeliveryAddress(order.shippingInfo || {})}`,
    '', 'ACRESCENTADO NESTA ALTERAÇÃO:', ...lines(change.additions || []),
    '', `Total anterior: ${telegramMoney(change.previousTotal)}`,
    `Novo total: ${telegramMoney(change.total)}`,
    `Já pago: ${telegramMoney(change.paidAmount)} · Por pagar: ${telegramMoney(change.due)}`,
    ...(change.refundDue > 0 ? [`A devolver ao cliente: ${telegramMoney(change.refundDue)}`] : []),
    change.due > 0 ? (order.shippingInfo?.paymentMethod === 'Cobrança' ? 'Valor em falta a cobrar na entrega.' : '⚠️ NÃO EXPEDIR: pagamento por confirmar na dashboard.') : 'Pagamento sem saldo em falta.',
    '', 'LISTA ATUALIZADA PARA PREPARAÇÃO:', ...lines(change.updatedItems || order.items || []),
    `https://www.all-shop.net/admin?tab=orders&order=${encodeURIComponent(order.id)}`,
  ];
  // Telegram text has a hard limit. Never silently cut products from the packing list.
  const chunks: string[] = [];
  for (const section of sections) {
    const last = chunks.length - 1;
    if (last < 0 || chunks[last].length + section.length + 1 > 3400) chunks.push(section);
    else chunks[last] += '\n' + section;
  }
  for (let index = 0; index < chunks.length; index++) {
    const result = await sendOperationsTelegramMessage(`#${order.id} · alteração ${change.revision} · ${index + 1}/${chunks.length}\n${chunks[index]}`, 'amended-order');
    if (!result.sent) return result;
  }
  return { sent: true, skipped: false };
}
