import type { Request, Response } from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { db } from '../../services/firebase-admin.js';
import { getRequestIdentity } from '../../services/server/request-identity.js';
import { normaliseEmail } from '../../services/server/stock-utils.js';
import { LOYALTY_PROFILE_COLLECTION, publicMedals } from '../domain/loyaltyProfile.js';
import { canReviewStoreOrder, storeReviewRating } from '../domain/storeReview.js';

const clean = (value: unknown, max: number) => typeof value === 'string'
  ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
  : '';
const publicReview = (data: Record<string, any>) => ({
  name: clean(data.name, 50), overall: data.overall, response: data.response,
  shipping: data.shipping, comment: clean(data.comment, 1200), date: data.date,
});

export default async function handler(req: Request, res: Response) {
  if (!db) return res.status(503).json({ error: 'Serviço temporariamente indisponível.' });
  try {
    if (req.method === 'GET') {
      const snapshot = await db.collection('store_reviews').orderBy('date', 'desc').limit(100).get();
      const users = [...new Set(snapshot.docs.map(doc=>doc.data().userId).filter((uid):uid is string=>typeof uid==='string'&&uid.length>0&&uid.length<=180&&!uid.includes('/')))];
      const records = users.length ? await db.getAll(...users.map(uid=>db!.collection(LOYALTY_PROFILE_COLLECTION).doc(uid))).catch(()=>[]) : [];
      const medals = new Map(records.map(record=>[record.id,publicMedals(record.data())]));
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({ success: true, reviews: snapshot.docs.map(doc=>({...publicReview(doc.data()),medals:medals.get(doc.data().userId)??[]})) });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido.' });
    const identity = await getRequestIdentity(req);
    if (!identity.userId) return res.status(401).json({ error: 'Inicie sessão para avaliar a loja.' });
    const orderId = clean(req.body?.orderId, 80).replace(/^#+/, '');
    if (!/^AS-\d{6,16}$/.test(orderId)) return res.status(400).json({ error: 'Encomenda inválida.' });
    const overall = storeReviewRating(req.body?.overall);
    const responseRating = storeReviewRating(req.body?.response);
    const shipping = storeReviewRating(req.body?.shipping);
    const comment = clean(req.body?.comment, 1200);
    if (!overall || !responseRating || !shipping) return res.status(400).json({ error: 'Avalie a experiência, a resposta e o envio de 1 a 5.' });
    const review = await db.runTransaction(async (transaction) => {
      const canonical = db!.collection('orders').doc(orderId);
      const legacy = db!.collection('orders').doc(`#${orderId}`);
      const reviewRef = db!.collection('store_reviews').doc(orderId);
      const [canonicalSnapshot, legacySnapshot, existing] = await Promise.all([transaction.get(canonical), transaction.get(legacy), transaction.get(reviewRef)]);
      if (canonicalSnapshot.exists && legacySnapshot.exists) throw new Error('Encomenda duplicada. Contacte a loja.');
      const orderSnapshot = canonicalSnapshot.exists ? canonicalSnapshot : legacySnapshot;
      if (!orderSnapshot.exists) throw new Error('Encomenda não encontrada.');
      const order = orderSnapshot.data() || {};
      const owner = order.userId === identity.userId || (!order.userId && identity.emailVerified && normaliseEmail(order.shippingInfo?.email) === identity.email);
      if (!owner) throw new Error('Esta encomenda não pertence à sua conta.');
      if (order.status !== 'Entregue') throw new Error('Pode avaliar a loja depois de receber a encomenda.');
      if (existing.exists || !canReviewStoreOrder(order)) throw new Error('Esta encomenda já tem uma avaliação da loja.');
      const date = new Date().toISOString();
      const name = clean(order.shippingInfo?.name, 100).split(/\s+/);
      const reviewData = {
        orderId, userId: identity.userId, name: name.length > 1 ? `${name[0]} ${name.at(-1)?.[0]}.` : (name[0] || 'Cliente'),
        overall, response: responseRating, shipping, comment, date,
      };
      transaction.create(reviewRef, reviewData);
      transaction.update(orderSnapshot.ref, { storeReviewedAt: date, updatedAt: FieldValue.serverTimestamp() });
      return publicReview(reviewData);
    });
    return res.status(200).json({ success: true, review });
  } catch (error) {
    return res.status(400).json({ error: error instanceof Error ? error.message : 'Não foi possível guardar a avaliação.' });
  }
}
