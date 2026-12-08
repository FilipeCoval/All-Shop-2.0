import {
  sendOperationsTelegramMessage,
  telegramDeliveryAddress as deliveryAddress,
  telegramMoney as money,
  telegramText as text,
} from './order-telegram.js';

/**
 * Alerts the operations chat after the preorder has been explicitly confirmed
 * by the customer in the message step. It deliberately runs on the server:
 * returning from WhatsApp/Telegram must not determine whether the admin gets
 * the alert.
 */
export async function notifyTelegramOfConfirmedPreorder(order: Record<string, any>) {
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

  return sendOperationsTelegramMessage(message, 'preorder');
}

export async function notifyTelegramOfFulfilledPreorder(order: Record<string, any>) {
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

  return sendOperationsTelegramMessage(message, 'preorder-fulfillment');
}
