export const IZIGO_SIMULATOR_URL = 'https://izigoexpress.pt/';
export const IZIGO_PRICE_NOTICE = 'Os preços não vêm automaticamente pela API. Consulte o simulador IziGO e confirme as condições da conta; criar um envio não é uma cotação.';
export type IzigoRecipient = { nome: string; morada: string; codigo_postal: string; localidade: string; telefone: string; pais: 'PT'; email?: string };
export type IzigoPayload = { referencia: string; transportadora: 'CTT' | 'DPD'; recolha: 'agora' | 'depois'; destinatario: IzigoRecipient; peso_kg: number; volumes: number };
export type IzigoOrderAssociation = { jobId: string; shipmentId: string; carrier: string; trackingNumber: string; state: string };
export type IzigoJob = {
  id?: string; orderId?: string; orderPath?: string; source?: 'order' | 'preview'; mode?: string;
  createdAt?: string; updatedAt?: string; payload?: IzigoPayload; confirmation?: string; archived?: boolean;
  blocked?: boolean; operation?: unknown; canDiscard?: boolean; linkConflict?: string | null;
  shipment?: { id: string; estado: string; transportadora: string; numero_envio: string; recolha?: string; numero_recolha?: string | null; data_recolha?: string | null; aviso?: string } | null;
};
export function izigoTrackingUrl(number: string) { return `https://izigoexpress.pt/#/tracking?id=${encodeURIComponent(number)}`; }
export function orderTrackingUrl(order: { trackingNumber?: string; trackingProvider?: string }, number = order.trackingNumber || '') {
  return order.trackingProvider === 'IZIGO' ? izigoTrackingUrl(number) : `https://www.ctt.pt/feapl_2/app/open/objectSearch/objectSearch.jspx?objects=${encodeURIComponent(number)}`;
}
export const hasActiveIzigoShipment = (order: { izigoShipment?: { state?: string } | null }) => Boolean(order.izigoShipment && order.izigoShipment.state !== 'anulado');

/** A label is not physical dispatch. Never change stock, payment or order status. */
export function izigoOrderPatch(order: Record<string, any>, jobId: string, shipment: NonNullable<IzigoJob['shipment']>, mode: string) {
  if (mode !== 'live') return {};
  if (shipment.numero_envio.startsWith('DEMO-')) throw new Error('Um rastreio DEMO não pode ser associado ao cliente.');
  const owns = order.izigoShipment?.jobId === jobId;
  if (shipment.estado !== 'anulado') {
    if (['Cancelado', 'Devolvido'].includes(order.status)) throw new Error('A encomenda foi cancelada ou devolvida. Anule o envio antes de continuar.');
    if (hasActiveIzigoShipment(order) && !owns) throw new Error('A encomenda já tem outro envio IziGO ativo.');
    if (order.trackingNumber && (!owns || order.trackingNumber !== order.izigoShipment.trackingNumber)) throw new Error('Existe outro rastreio na encomenda. Confirme-o antes de associar este envio.');
  } else if (!owns) return {};
  const summary = { jobId, shipmentId: shipment.id, carrier: shipment.transportadora, trackingNumber: shipment.numero_envio, state: shipment.estado };
  if (shipment.estado === 'anulado') return {
    izigoShipment: summary,
    ...(order.trackingProvider === 'IZIGO' && order.trackingNumber === shipment.numero_envio ? { trackingNumber: null, trackingProvider: null } : {}),
  };
  return { izigoShipment: summary, trackingNumber: shipment.numero_envio, trackingProvider: 'IZIGO' };
}
