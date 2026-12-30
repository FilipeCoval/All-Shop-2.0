import type { VercelRequest, VercelResponse } from '@vercel/node';
import { randomUUID } from 'node:crypto';
import { ApiError, handleApiError, requireAdmin, requirePost } from '../adminAuth.js';
import { getAdminDb } from '../firebaseAdmin.js';
import { buildIzigoRequest, izigoCall, izigoConfig, IzigoError, type IzigoShipment } from '../izigo.js';
import { izigoConfirmation, linkedOrderUpdate, listIzigoJobs, pickupIzigoBatch } from '../izigoManagement.js';
import { hasActiveIzigoShipment } from '../../domain/izigoShipping.js';

export function createShippingHandler(dependencies = { getDatabase: getAdminDb, authenticate: requireAdmin, call: izigoCall, config: izigoConfig }) {
 return async function handler(request: VercelRequest, response: VercelResponse) {
  response.setHeader('Cache-Control', 'no-store');
  if (!requirePost(request, response)) return;
  try {
    const database = dependencies.getDatabase();
    const admin = await dependencies.authenticate(request);
    const { mode } = dependencies.config();
    const body = request.body || {};
    const action = String(body.action || '');
    if (action === 'list') return response.json({ success: true, mode, ...await listIzigoJobs(database, mode, body.cursor) });
    if (action === 'pickup_batch') return response.json({ success: true, mode, ...await pickupIzigoBatch(database, body, mode, admin.uid, dependencies.call) });
    const previewEnabled = process.env.VERCEL_ENV === 'preview' && mode === 'test' && process.env.IZIGO_PREVIEW_VALIDATION_ENABLED === 'true';
    if (action === 'preview_status' || action === 'preview_start') {
      if (!previewEnabled) throw new ApiError(403, 'A validação isolada exige um Preview Vercel com a chave de testes e a configuração de validação ativa.');
      const previews = database.collection('izigo_preview_orders');
      if (action === 'preview_status') {
        await previews.limit(1).get();
        return response.json({ success: true, mode, preview: true, firebase: 'connected', orderCollection: 'izigo_preview_orders', productionOrdersChanged: false });
      }
      const orderId = `IZG-PREVIEW-${randomUUID()}`;
      await previews.doc(orderId).create({
        id: orderId, status: 'Pago', createdBy: admin.uid, createdAt: new Date().toISOString(),
        shippingInfo: { name: 'All-Shop Teste API', street: 'Avenida da Liberdade', doorNumber: '100', zip: '1250-146', city: 'Lisboa', phone: '912345678', deliveryMethod: 'Shipping', paymentMethod: 'MB WAY' },
      });
      return response.json({ success: true, mode, orderId, preview: true });
    }
    if (!['load', 'prepare', 'create', 'label', 'pickup', 'close', 'cancel', 'discard_draft', 'sync_order'].includes(action)) throw new ApiError(400, 'Operação de envio inválida.');
    const orderId = String(body.orderId || '').replace(/^#+/, '');
    if (!orderId || orderId.includes('/') || orderId.length > 100) throw new ApiError(400, 'Referência de encomenda inválida.');
    const previewOrder = orderId.startsWith('IZG-PREVIEW-');
    if (previewOrder && !previewEnabled) throw new ApiError(403, 'Os dados de validação só estão disponíveis no Preview em modo de testes.');
    const candidates = previewOrder
      ? [await database.collection('izigo_preview_orders').doc(orderId).get()]
      : await Promise.all([database.collection('orders').doc(orderId).get(), database.collection('orders').doc(`#${orderId}`).get()]);
    let matches = candidates.filter((item) => item.exists);
    if (!matches.length && !previewOrder) matches = (await database.collection('orders').where('id', 'in', [orderId, `#${orderId}`]).limit(2).get()).docs;
    if (matches.length !== 1) throw new ApiError(409, 'Encomenda não encontrada ou referência duplicada.');
    const order = matches[0];
    const jobRef = database.collection('izigo_shipments').doc(`${mode}_${order.id}`);
    const makePayload = (data: Record<string, any>, previous?: Record<string, any>) => {
      if (mode === 'live' && !previewOrder && (data.trackingNumber || hasActiveIzigoShipment(data))) throw new ApiError(409, 'A encomenda já tem rastreio ou um envio ativo. Confirme-o antes de criar outra etiqueta.');
      const referencePath = `${mode}/${order.ref.path}${previous?.shipment?.estado === 'anulado' ? `/after/${previous.shipment.id}` : ''}`;
      return buildIzigoRequest(referencePath, mode === 'test' ? { ...data, shippingInfo: { ...data.shippingInfo, email: '' } } : data, body.carrier, body.weight, body.volumes);
    };
    if (action === 'load') {
      const job = (await jobRef.get()).data();
      return response.json({ success: true, mode, job: job ? { id: jobRef.id, ...job } : null, customer: order.data()?.shippingInfo || null });
    }
    if (action === 'prepare') {
      const payload = makePayload(order.data() || {}, (await jobRef.get()).data());
      return response.json({ success: true, mode, payload, confirmation: izigoConfirmation(payload) });
    }
    if (action === 'discard_draft') {
      await database.runTransaction(async (transaction) => {
        const job = (await transaction.get(jobRef)).data();
        if (!job?.canDiscard || job.shipment || job.operation) throw new ApiError(409, 'Só pode corrigir um pedido que a IziGO tenha recusado sem criar envio.');
        transaction.delete(jobRef);
      });
      return response.json({ success: true, mode, job: null });
    }
    if (action === 'create') {
      const attemptId = randomUUID();
      // Persist the exact request BEFORE crossing the network. Even after an
      // application timeout or process crash, subsequent attempts reuse it.
      const payload = await database.runTransaction(async (transaction) => {
        const [saved, currentOrder] = await Promise.all([transaction.get(jobRef), transaction.get(order.ref)]);
        const previous = saved.data();
        if (previous?.blocked) throw new ApiError(409, 'A referência está por confirmar. Contacte a IziGO antes de repetir.');
        if (previous?.shipment && previous.shipment.estado !== 'anulado') return null;
        if (previous?.payload && !previous?.shipment) {
          if (Number(previous.creationStartedAt || 0) > Date.now() - 120_000) throw new ApiError(409, 'O pedido ainda está a decorrer. Aguarde dois minutos antes de repetir.');
          transaction.update(jobRef, { canDiscard: false, creationStartedAt: Date.now(), creationAttempt: attemptId });
          return { payload: previous.payload, generation: previous.generation };
        }
        const payload = makePayload(currentOrder.data() || {}, previous);
        if (body.confirmed !== true || body.confirmation !== izigoConfirmation(payload)) throw new ApiError(409, 'Reveja e confirme os dados atuais do destinatário, peso e volumes antes de criar o envio.');
        if (previous?.shipment?.estado === 'anulado') {
          const archiveId = `${jobRef.id}__history_${izigoConfirmation(previous.shipment.id).slice(0, 24)}`;
          transaction.set(database.collection('izigo_shipments').doc(archiveId), { ...previous, orderId, archived: true, originalJobId: jobRef.id });
        }
        const generation = randomUUID();
        transaction.set(jobRef, { payload, confirmation: body.confirmation, generation, mode, orderId, orderPath: order.ref.path, source: previewOrder ? 'preview' : 'order', confirmedAt: new Date().toISOString(), creationStartedAt: Date.now(), creationAttempt: attemptId, canDiscard: false, createdBy: admin.uid, createdAt: new Date().toISOString(), shipment: null, operation: null, blocked: false });
        return { payload, generation };
      });
      if (payload) {
        try {
          const shipment = await dependencies.call('/criar-envio', payload.payload) as IzigoShipment;
          if (!shipment?.id || !shipment.numero_envio || !['pendente', 'enviado'].includes(shipment.estado)) throw new IzigoError(502, 'resultado_incerto', 'Resposta incompleta. Repita a criação com a referência guardada.', true);
          await database.runTransaction(async (transaction) => {
            const [savedJob, savedOrder] = await Promise.all([transaction.get(jobRef), transaction.get(order.ref)]);
            const current = savedJob.data();
            if (current?.generation === payload.generation && !current?.shipment) {
              const link = !previewOrder && savedOrder.exists ? linkedOrderUpdate(savedOrder.data() || {}, jobRef.id, shipment, mode) : { patch: {}, conflict: null };
              transaction.update(jobRef, { shipment, creationStartedAt: null, canDiscard: false, blocked: false, linkConflict: link.conflict, updatedAt: new Date().toISOString() });
              if (Object.keys(link.patch).length) transaction.update(order.ref, link.patch);
            }
          });
        } catch (error) {
          if (error instanceof IzigoError) await database.runTransaction(async (transaction) => {
            const current = (await transaction.get(jobRef)).data();
            if (current?.generation !== payload.generation || current?.shipment || current?.creationAttempt !== attemptId) return;
            // Only definitive input rejection permits changing the snapshot.
            transaction.update(jobRef, { creationStartedAt: null, canDiscard: [400, 403].includes(error.status), blocked: ['referencia_incerta', 'operacao_incerta'].includes(error.code), lastError: error.code });
          });
          throw error;
        }
      }
      return response.json({ success: true, mode, job: (await jobRef.get()).data() });
    }
    const job = (await jobRef.get()).data();
    const shipment = job?.shipment as IzigoShipment | undefined;
    if (!shipment?.id) throw new ApiError(409, 'Crie o envio primeiro.');
    if (action === 'sync_order') {
      if (mode !== 'live' || previewOrder) throw new ApiError(409, 'Os rastreios de teste ficam apenas na administração.');
      await database.runTransaction(async (transaction) => {
        const [savedJob, savedOrder] = await Promise.all([transaction.get(jobRef), transaction.get(order.ref)]);
        const current = savedJob.data();
        if (current?.operation || current?.blocked) throw new ApiError(409, 'Há uma operação por confirmar.');
        const link = linkedOrderUpdate(savedOrder.data() || {}, jobRef.id, current?.shipment, mode);
        if (link.conflict) throw new ApiError(409, link.conflict);
        if (Object.keys(link.patch).length) transaction.update(order.ref, link.patch);
        transaction.update(jobRef, { linkConflict: null });
      });
      return response.json({ success: true, mode, job: (await jobRef.get()).data() });
    }
    if (action === 'label') {
      const bytes = await dependencies.call(`/etiqueta/${encodeURIComponent(shipment.id)}`, undefined, true) as Buffer;
      return response.json({ success: true, pdf: bytes.toString('base64') });
    }
    const operationId = randomUUID();
    await database.runTransaction(async (transaction) => {
      const [jobSnapshot, latestOrder] = await Promise.all([transaction.get(jobRef), transaction.get(order.ref)]);
      const current = jobSnapshot.data();
      if (['pickup', 'close'].includes(action) && ['Cancelado', 'Devolvido'].includes(latestOrder.data()?.status)) throw new ApiError(409, 'A encomenda já não está pronta para recolha. Anule ou confirme o envio.');
      if (current?.blocked || current?.operation) throw new ApiError(409, 'Há uma operação por confirmar. Contacte a IziGO antes de repetir recolha ou fecho.');
      const saved = current?.shipment as IzigoShipment;
      if (!saved || saved.id !== shipment.id) throw new ApiError(409, 'O envio mudou. Atualize os dados antes de continuar.');
      if (saved.estado === 'anulado') throw new ApiError(409, 'Este envio já foi anulado.');
      if (action === 'pickup' && (saved.transportadora !== 'CTT' || saved.estado !== 'pendente')) throw new ApiError(409, 'A recolha só se aplica a envios CTT pendentes.');
      if (action === 'close' && (saved.transportadora !== 'DPD' || saved.estado !== 'pendente')) throw new ApiError(409, 'O fecho só se aplica a envios DPD pendentes.');
      transaction.update(jobRef, { operation: { id: operationId, action, at: new Date().toISOString() } });
    });
    try {
      let updated = { ...shipment };
      if (action === 'cancel') {
        await dependencies.call(`/anular-envio/${encodeURIComponent(shipment.id)}`);
        updated.estado = 'anulado';
      } else if (action === 'pickup') {
        const result = await dependencies.call('/marcar-recolha', { envios: [shipment.id], ...(body.date ? { data_recolha: body.date } : {}) }) as any;
        if (!result?.numero_recolha || !result?.data_recolha) throw new IzigoError(502, 'resultado_incerto', 'Recolha por confirmar com a IziGO.', true);
        updated = { ...updated, estado: 'enviado', numero_recolha: result.numero_recolha, data_recolha: result.data_recolha };
      } else {
        const result = await dependencies.call('/fechar-envios', { envios: [shipment.id] }) as any;
        if (![...(result?.envios || []), ...(result?.ja_fechados || [])].includes(shipment.id)) throw new IzigoError(502, 'resultado_incerto', 'Fecho por confirmar com a IziGO.', true);
        updated.estado = 'enviado';
      }
      await database.runTransaction(async (transaction) => {
        const [savedJob, savedOrder] = await Promise.all([transaction.get(jobRef), transaction.get(order.ref)]);
        if (savedJob.data()?.operation?.id !== operationId) throw new Error('A operação de envio mudou durante a confirmação.');
        const link = !previewOrder && savedOrder.exists ? linkedOrderUpdate(savedOrder.data() || {}, jobRef.id, updated, mode) : { patch: {}, conflict: null };
        transaction.update(jobRef, { shipment: updated, operation: null, linkConflict: link.conflict, updatedAt: new Date().toISOString() });
        if (Object.keys(link.patch).length) transaction.update(order.ref, link.patch);
      });
    } catch (error) {
      // A server crash leaves the operation locked too. Never silently retry a
      // pickup or close after an uncertain result or a failed persistence write.
      const blocked = !(error instanceof IzigoError) || error.uncertain;
      await jobRef.update({ blocked, operation: null });
      throw error;
    }
    return response.json({ success: true, mode, job: (await jobRef.get()).data() });
  } catch (error) {
    if (error instanceof IzigoError) return response.status(error.status).json({ success: false, error: error.message, code: error.code, uncertain: error.uncertain, retryable: false });
    return handleApiError(response, error);
  }
 };
}
export default createShippingHandler();
