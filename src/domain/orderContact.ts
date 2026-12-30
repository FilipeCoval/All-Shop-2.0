export type ContactOrder = {
  id: string; status: string; awaitingCustomerConfirmation?: boolean;
  preorder?: unknown; amendmentPayment?: { due?: number };
  statusHistory?: Array<{ status?: string }>;
  shippingInfo?: { deliveryMethod?: string; paymentMethod?: string };
};

export const orderReference = (id: string) => `#${id.trim().replace(/^#+/, '')}`;
export const needsOrderPayment = (order: ContactOrder) => !order.preorder && (
  ['A confirmar', 'Pendente', 'Processamento'].includes(order.status)
  || (order.status === 'Pago' && Number(order.amendmentPayment?.due) > 0)
  || (order.status === 'Enviado' && order.shippingInfo?.paymentMethod === 'Cobrança'
    && !order.statusHistory?.some(entry => entry.status === 'Pago'))
);
export const needsOrderConfirmation = (order: ContactOrder) => !order.preorder
  && (order.status === 'A confirmar' || order.awaitingCustomerConfirmation === true)
  && ['A confirmar', 'Pendente', 'Processamento'].includes(order.status);

export function orderContactLinks(id: string, phone: string, telegramUsername: string) {
  const message = `Olá! Gostaria de combinar com a equipa da All-Shop o pagamento e a entrega da encomenda ${orderReference(id)}.`;
  return {
    message,
    whatsapp: `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(message)}`,
    telegram: `https://t.me/${telegramUsername}?text=${encodeURIComponent(message)}`,
  };
}

/** Local confirmation receipt only: no address, phone, email, tokens or payment proof. */
export type CheckoutConfirmation = {
  id: string; total: number; createdAt: number;
  deliveryMethod: 'Shipping' | 'Pickup'; paymentMethod: string;
};
export const confirmationKey = (uid?: string) => `allshop:checkout-confirmation:${uid || 'guest'}`;
export function readCheckoutConfirmation(storage: Pick<Storage, 'getItem'>, key: string, now = Date.now()): CheckoutConfirmation | null {
  try {
    const data = JSON.parse(storage.getItem(key) || 'null');
    if (!data || !/^AS-\d{6}$/.test(data.id) || !Number.isFinite(data.total) || data.total < 0
      || !Number.isFinite(data.createdAt) || data.createdAt > now || now - data.createdAt > 86400000
      || !['Shipping', 'Pickup'].includes(data.deliveryMethod) || typeof data.paymentMethod !== 'string') return null;
    return { id: data.id, total: data.total, createdAt: data.createdAt, deliveryMethod: data.deliveryMethod, paymentMethod: data.paymentMethod };
  } catch { return null; }
}
