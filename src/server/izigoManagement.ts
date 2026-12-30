import { randomUUID, createHash } from 'node:crypto';
import { FieldPath } from 'firebase-admin/firestore';
import { ApiError } from './adminAuth.js';
import { IzigoError, type IzigoShipment } from './izigo.js';
import { izigoOrderPatch } from '../domain/izigoShipping.js';

export const izigoConfirmation = (payload: unknown) => createHash('sha256').update(JSON.stringify(payload)).digest('hex');
export function linkedOrderUpdate(order: Record<string, any>, jobId: string, shipment: IzigoShipment, mode: string) {
  try { return { patch: izigoOrderPatch(order, jobId, shipment, mode), conflict: null }; }
  catch (error) { return { patch: {}, conflict: error instanceof Error ? error.message : 'Confirme a associação à encomenda.' }; }
}
export async function listIzigoJobs(database: any, mode: string, cursor: unknown) {
  const after = String(cursor || '');
  if (after && (!after.startsWith(`${mode}_`) || after.includes('/') || after.length > 200)) throw new ApiError(400, 'Página de envios inválida.');
  let query = database.collection('izigo_shipments').orderBy(FieldPath.documentId());
  query = after ? query.startAfter(after) : query.startAt(`${mode}_`);
  const snapshot = await query.endAt(`${mode}_\uf8ff`).limit(51).get();
  const page = snapshot.docs.slice(0, 50);
  const jobs = page.map((doc: any) => {
    const data = doc.data();
    return { id: doc.id, orderId: data.orderId || doc.id.slice(mode.length + 1), source: data.source || (doc.id.includes('IZG-PREVIEW-') ? 'preview' : 'order'), mode,
      createdAt: data.createdAt || null, updatedAt: data.updatedAt || null, shipment: data.shipment || null,
      recipientName: data.payload?.destinatario?.nome || '', city: data.payload?.destinatario?.localidade || '',
      weight: data.payload?.peso_kg || null, volumes: data.payload?.volumes || null,
      blocked: Boolean(data.blocked || data.operation), linkConflict: data.linkConflict || null, archived: data.archived === true,
    };
  });
  return { jobs, nextCursor: snapshot.docs.length > 50 ? page[49].id : null };
}

export async function pickupIzigoBatch(database: any, body: Record<string, any>, mode: string, uid: string, call: (path: string, body?: any) => Promise<any>) {
  const ids = body.jobIds;
  if (body.pickupConfirmed !== true) throw new ApiError(400, 'Confirme a lista e a mesma morada de recolha antes de continuar.');
  if (!Array.isArray(ids) || !ids.length || ids.length > 50 || new Set(ids).size !== ids.length
    || ids.some(id => typeof id !== 'string' || !id.startsWith(`${mode}_`) || id.includes('/') || id.length > 200)) throw new ApiError(400, 'Selecione entre 1 e 50 envios distintos do ambiente atual.');
  if (body.date && !/^\d{4}-\d{2}-\d{2}$/.test(String(body.date))) throw new ApiError(400, 'Data da recolha inválida.');
  const refs = ids.map(id => database.collection('izigo_shipments').doc(id));
  const operationId = randomUUID();
  const batchRef = database.collection('izigo_pickups').doc(operationId);
  const jobs = await database.runTransaction(async (transaction: any) => {
    const snapshots = await Promise.all(refs.map((ref: any) => transaction.get(ref)));
    const jobs = snapshots.map((snapshot: any) => snapshot.data());
    if (jobs.some((job: any) => !job || job.mode !== mode || job.archived || job.blocked || job.operation || job.shipment?.transportadora !== 'CTT'
      || job.shipment.estado !== 'pendente' || job.shipment.recolha !== 'depois')) throw new ApiError(409, 'A lista mudou: escolha apenas CTT pendentes, sem recolha nem operações por confirmar.');
    const shipmentIds = jobs.map((job: any) => job.shipment.id);
    if (new Set(shipmentIds).size !== shipmentIds.length) throw new ApiError(409, 'Há envios duplicados na seleção.');
    if (new Set(jobs.map((job: any) => job.source || 'order')).size > 1) throw new ApiError(409, 'Separe os dados fictícios do Preview das encomendas da loja.');
    const orders = await Promise.all(jobs.map((job: any) => job.source === 'order' && /^orders\/[^/]+$/.test(job.orderPath || '') ? transaction.get(database.doc(job.orderPath)) : null));
    if (orders.some((order: any) => order && (!order.exists || ['Cancelado', 'Devolvido'].includes(order.data()?.status)))) throw new ApiError(409, 'Uma encomenda foi cancelada, devolvida ou removida. Confirme a seleção.');
    transaction.set(batchRef, { mode, jobIds: ids, shipmentIds, date: body.date || null, state: 'running', createdBy: uid, createdAt: new Date().toISOString() });
    refs.forEach((ref: any) => transaction.update(ref, { operation: { id: operationId, action: 'pickup_batch', at: new Date().toISOString() } }));
    return jobs;
  });
  let confirmed = false;
  let providerResult: any = null;
  try {
    const shipmentIds = jobs.map((job: any) => job.shipment.id);
    const result = await call('/marcar-recolha', { envios: shipmentIds, ...(body.date ? { data_recolha: body.date } : {}) });
    if (!result?.numero_recolha || !result?.data_recolha || !Array.isArray(result.envios) || result.envios.length !== shipmentIds.length
      || new Set(result.envios).size !== shipmentIds.length || shipmentIds.some((id: string) => !result.envios.includes(id))) throw new IzigoError(502, 'resultado_incerto', 'A recolha conjunta ficou por confirmar. Contacte a IziGO antes de repetir.', true);
    confirmed = true;
    providerResult = result;
    await database.runTransaction(async (transaction: any) => {
      const current = await Promise.all(refs.map((ref: any) => transaction.get(ref)));
      if (current.some((snapshot: any) => snapshot.data()?.operation?.id !== operationId)) throw new Error('A operação de recolha mudou durante a confirmação.');
      const orderRefs = jobs.map((job: any) => mode === 'live' && job.source === 'order' && /^orders\/[^/]+$/.test(job.orderPath || '') ? database.doc(job.orderPath) : null);
      const orders = await Promise.all(orderRefs.map((ref: any) => ref ? transaction.get(ref) : null));
      refs.forEach((ref: any, index: number) => {
        const shipment = { ...jobs[index].shipment, estado: 'enviado', numero_recolha: result.numero_recolha, data_recolha: result.data_recolha };
        const link = orders[index]?.exists ? linkedOrderUpdate(orders[index].data(), ref.id, shipment, mode) : { patch: {}, conflict: null };
        transaction.update(ref, { shipment, operation: null, linkConflict: link.conflict, updatedAt: new Date().toISOString() });
        if (orderRefs[index] && Object.keys(link.patch).length) transaction.update(orderRefs[index], link.patch);
      });
      transaction.update(batchRef, { state: 'confirmed', result, updatedAt: new Date().toISOString() });
    });
    return { pickup: result, count: ids.length };
  } catch (error) {
    const blocked = confirmed || !(error instanceof IzigoError) || error.uncertain;
    await database.runTransaction(async (transaction: any) => {
      const snapshots = await Promise.all(refs.map((ref: any) => transaction.get(ref)));
      refs.forEach((ref: any, index: number) => {
        if (snapshots[index].data()?.operation?.id === operationId) transaction.update(ref, { blocked, operation: null });
      });
      transaction.update(batchRef, { state: blocked ? 'uncertain' : 'rejected', ...(providerResult ? { result: providerResult } : {}), updatedAt: new Date().toISOString() });
    });
    throw error;
  }
}
