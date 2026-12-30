export type OrderAddress = {
  name: string;
  phone: string;
  street: string;
  doorNumber: string;
  addressExtra: string;
  zip: string;
  city: string;
};

export const canEditOrderAddress = (order: {
  status?: string;
  izigoShipment?: { state?: string } | null;
  shippingInfo?: { deliveryMethod?: string };
  fulfillmentStatus?: string;
  fulfilledAt?: unknown;
  shippedAt?: unknown;
}) => order.shippingInfo?.deliveryMethod !== 'Pickup'
  && ['A confirmar', 'Pendente', 'Processamento', 'Pago'].includes(String(order.status || ''))
  && order.fulfillmentStatus !== 'COMPLETED'
  && !order.fulfilledAt
  && !order.shippedAt
  && (!order.izigoShipment || order.izigoShipment.state === 'anulado');

const clean = (value: unknown, max: number) => typeof value === 'string'
  ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
  : '';

export function parseOrderAddress(input: unknown): OrderAddress {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : {};
  const address = {
    name: clean(source.name, 120),
    phone: clean(source.phone, 40),
    street: clean(source.street, 180),
    doorNumber: clean(source.doorNumber, 30),
    addressExtra: clean(source.addressExtra, 120),
    zip: clean(source.zip, 20),
    city: clean(source.city, 120),
  };
  if (!address.name || !address.phone || !address.street || !address.doorNumber || !address.zip || !address.city) {
    throw new Error('Preencha nome, telemóvel, rua, número, código postal e localidade.');
  }
  if (!/^\d{4}-\d{3}$/.test(address.zip)) throw new Error('O código postal deve ter o formato 0000-000.');
  if (!/^[+\d][\d\s()+-]{6,24}$/.test(address.phone)) throw new Error('Indique um número de telefone válido.');
  return address;
}
