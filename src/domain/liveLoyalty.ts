import { progressBetween } from './loyaltyJourney.js';
import { ambassadorContribution } from './ambassadorContribution.js';
import { resolveOrderInventoryUnits, receivedCashbackPerUnit } from './orderProductValuation.js';
import { afterSalesImpact, type AfterSalesCase } from './afterSales.js';
import { ACHIEVEMENT_LEVELS, type AchievementLevel } from './annualAchievements.js';

// The launch boundary is midnight in Portugal (Europe/Lisbon, UTC in January).
export const LOYALTY_2027_START = Date.parse('2027-01-01T00:00:00Z');
export const is2027Order = (date: unknown, now = Date.now()) => {
  const ms = typeof date === 'string' ? Date.parse(date) : NaN;
  return Number.isFinite(ms) && ms >= LOYALTY_2027_START && ms <= now;
};
export const INVITE_MINIMUM_CENTS = 5000;
export const INVITE_POINTS = 100;
export const CONFIRMATION_DAYS = 14;
export const MINIMUM_MARGIN_RATE = 0.05;
export const CONTRIBUTION_TARGETS = { Platina: 30000, Diamante: 60000, Mestre: 100000 } as const;
export const toCents = (value: unknown): number | null => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  const cents = Math.round(value * 100);
  return Number.isSafeInteger(cents) ? cents : null;
};
export type LoyaltyLot = Parameters<typeof resolveOrderInventoryUnits>[1][number] & {
  receiptStatus?: string; units?: Array<{ id?: string; serialNumber?: string; internalLabel?: string; barcode?: string; status?: string; soldToOrder?: string }>;
};
export type LoyaltyOrder = Parameters<typeof resolveOrderInventoryUnits>[0] & {
  id: string; userId?: string | null; date?: string; total?: number; shippingCost?: number;
  storeShippingCost?: number; status?: string; statusHistory?: { status?: string; date?: string }[];
  shippingInfo?: { deliveryMethod?: string; email?: string }; preorder?: { status?: string; kind?: string };
  cancellationRequest?: { status?: string; type?: string }; returnRequest?: { status?: string };
  afterSalesCount?: number; amendmentPayment?: { paidAmount?: number; due?: number; refundDue?: number };
};
export type OrderAssessment = {
  id: string; userId: string | null; paidCents: number | null; contributionCents: number | null;
  commissionCents: number | null; confirmedAfter: string | null; state: 'excluded' | 'waiting' | 'review' | 'eligible';
  reasons: string[]; shippingNeedsConfirmation: boolean; lotIds: string[];
  shippingPaidCents: number | null; freightCents: number | null; productCostCents: number | null;
  recordedFreight?: boolean;
  outsideProgram?: boolean;
};

/** Read model only. Historical amounts have not been independently verified by an administrator.
 * The actual recorded total already includes discounts; never subtract a coupon a second time. */
export function assessLoyaltyOrder(order: LoyaltyOrder, lots: LoyaltyLot[], cases: AfterSalesCase[], now: number, confirmedFreightCents?: number): OrderAssessment {
  const reasons: string[] = [];
  const result: OrderAssessment = { id: order.id, userId: order.userId || null, paidCents: null, contributionCents: null,
    commissionCents: null, confirmedAfter: null, state: 'review', reasons, shippingNeedsConfirmation: false, lotIds: [],
    shippingPaidCents: null, freightCents: null, productCostCents: null };
  if (!is2027Order(order.date, now)) return { ...result, state: 'excluded', outsideProgram: true,
    reasons: ['Fora do programa 2027: encomenda anterior a 1 de janeiro de 2027 ou sem data de criação válida.'] };
  if (['Cancelado', 'Devolvido'].includes(order.status || '')) return { ...result, state: 'excluded', reasons: ['Encomenda cancelada ou devolvida.'] };
  if (order.status !== 'Entregue' || (order.preorder?.kind === 'PREORDER' && !['FULFILLED', 'BALANCE_RECEIVED'].includes(order.preorder.status || ''))) {
    return { ...result, state: 'waiting', reasons: ['Aguarda entrega e pagamento da encomenda.'] };
  }
  if (typeof order.userId !== 'string' || !order.userId || order.userId.includes('/')) reasons.push('Encomenda sem conta associada por UID válido.');
  const deliveries = (order.statusHistory || []).filter(event => event.status === 'Entregue')
    .map(event => Date.parse(event.date || '')).filter(Number.isFinite);
  const deliveredAt = deliveries.length ? Math.max(...deliveries) : NaN;
  if (!Number.isFinite(deliveredAt) || deliveredAt > now) reasons.push('Data de entrega não confirmada no histórico.');
  else result.confirmedAfter = new Date(deliveredAt + CONFIRMATION_DAYS * 86400000).toISOString();
  const pickup = order.shippingInfo?.deliveryMethod === 'Pickup';
  const total = toCents(order.total), shipping = pickup ? 0 : toCents(order.shippingCost);
  const hasConfirmedFreight = !pickup && Number.isSafeInteger(confirmedFreightCents) && confirmedFreightCents! >= 0;
  const freight = pickup ? 0 : hasConfirmedFreight ? confirmedFreightCents! : toCents(order.storeShippingCost);
  if (hasConfirmedFreight) result.recordedFreight = true;
  result.shippingPaidCents = shipping; result.freightCents = freight;
  result.shippingNeedsConfirmation = !pickup && !hasConfirmedFreight;
  if (!pickup && freight === null) reasons.push('Falta o custo de transporte.');
  if (total === null || shipping === null || total < shipping) reasons.push('Receita ou portes cobrados incompletos.');
  else result.paidCents = total - shipping;
  if (order.cancellationRequest?.status === 'Pendente' || order.returnRequest?.status === 'Pendente') reasons.push('Pedido de cancelamento ou devolução em aberto.');
  if (order.cancellationRequest?.status === 'Aprovado' || order.returnRequest?.status === 'Aprovado') reasons.push('Reembolso aprovado: conferir valor e custo restantes.');
  if (order.amendmentPayment && (order.amendmentPayment.due !== 0 || order.amendmentPayment.refundDue !== 0)) reasons.push('Pagamento ou reembolso de alteração pendente.');
  const related = cases.filter(record => record.orderId.replace(/^#+/, '') === order.id.replace(/^#+/, ''));
  if ((order.afterSalesCount ?? 0) > related.length) reasons.push('Histórico de pós-venda incompleto.');
  if (related.some(record => record.state !== 'CLOSED' || record.money.some(entry => entry.status === 'PENDING'))) reasons.push('Pós-venda ou movimentos financeiros pendentes.');
  // An after-sales case can contain a historical baseline that differs from the current order.
  // Expose its impact for review; do not award on potentially duplicated refunds/recoveries.
  if (related.length) reasons.push('Pós-venda registado: validar a base financeira antes de confirmar.');
  const resolved = resolveOrderInventoryUnits(order, lots);
  const validItems = resolved.items.length > 0 && resolved.items.every((item, index) =>
    Number.isSafeInteger(item.quantity) && Number(item.quantity) > 0 &&
    (item.isCustom ? toCents(item.unitCost) !== null : resolved.counts[index] === item.quantity));
  const validCosts = validItems && resolved.units.every(entry => {
    const unit = entry.unit as NonNullable<LoyaltyLot['units']>[number];
    return toCents(entry.lot.purchasePrice) !== null && entry.lot.receiptStatus !== 'IN_TRANSIT'
      && unit.status === 'SOLD' && String(unit.soldToOrder ?? '').replace(/^#+/, '') === order.id.replace(/^#+/, '') && !!entry.lot.id;
  });
  result.lotIds = [...new Set(resolved.units.map(entry => entry.lot.id).filter((id): id is string => !!id))].sort();
  const gross = toCents(order.totalProductCost);
  if (!validCosts || gross === null) reasons.push('Custo de aquisição ou identificação física dos artigos incompletos.');
  const unitCostTotal = Math.round(100 * (resolved.units.reduce((sum, entry) => sum + Number(entry.lot.purchasePrice ?? 0), 0) + resolved.items.filter(item => item.isCustom).reduce((sum, item) => sum + Number(item.unitCost ?? 0) * Number(item.quantity ?? 0), 0)));
  if (validCosts && gross !== null && Math.abs(unitCostTotal - gross) > 1) reasons.push('Custo registado na encomenda difere do custo atual dos artigos.');
  if (validCosts && resolved.units.some(entry => entry.lot.cashbackStatus === 'RECEIVED' && (toCents(entry.lot.cashbackValue) === null || !(Number(entry.lot.quantityBought) > 0) || receivedCashbackPerUnit(entry.lot) > Number(entry.lot.purchasePrice)))) reasons.push('Cashback recebido inconsistente.');
  const cashback = validCosts ? Math.round(resolved.units.reduce((sum, entry) => sum + receivedCashbackPerUnit(entry.lot), 0) * 100) : 0;
  const confirmedImpact = Math.round(related.flatMap(record => record.money).filter(entry => entry.status === 'CONFIRMED').reduce((sum, entry) => sum + afterSalesImpact(entry), 0) * 100);
  if (validCosts && gross !== null) {
    result.productCostCents = Math.max(0, gross - cashback);
    const calculation = ambassadorContribution({ productsPaidCents: result.paidCents, shippingPaidCents: shipping,
      productCostCents: result.productCostCents, storeShippingCostCents: freight });
    if (calculation.status === 'ready') {
      result.contributionCents = calculation.contributionCents + confirmedImpact;
      // A contribution is not an entitlement. The current program has no activated
      // Mestre or ambassador at the time of sale; never calculate commission here.
      result.commissionCents = null;
    }
  }
  if (result.contributionCents === null && !reasons.length) reasons.push('Contribuição indisponível.');
  if (reasons.length) return result;
  if (result.confirmedAfter && Date.parse(result.confirmedAfter) > now) return { ...result, state: 'waiting', reasons: ['Aguarda 14 dias após a entrega.'] };
  return { ...result, state: 'eligible' };
}

export function computeLoyaltyProjection(legacyTier: unknown, assessments: OrderAssessment[]) {
  const eligible = assessments.filter(order => order.state === 'eligible' && !order.outsideProgram);
  const paidCents = eligible.reduce((sum, order) => sum + (order.paidCents ?? 0), 0);
  const projectedContributionCents = eligible.reduce((sum, order) => sum + (order.contributionCents ?? 0), 0);
  let tier: AchievementLevel = paidCents >= 60000 || legacyTier === 'Ouro' ? 'Ouro' :
    paidCents >= 25000 || legacyTier === 'Prata' ? 'Prata' : 'Bronze';
  if (tier === 'Ouro') {
    for (const [level, target] of Object.entries(CONTRIBUTION_TARGETS)) {
      if (projectedContributionCents >= target) tier = level as AchievementLevel;
    }
  }
  return { tier, paidCents, projectedContributionCents, eligibleOrders: eligible.length,
    reviewOrders: assessments.filter(order => order.state === 'review').length,
    waitingOrders: assessments.filter(order => order.state === 'waiting').length,
    nextTier: ACHIEVEMENT_LEVELS[ACHIEVEMENT_LEVELS.indexOf(tier) + 1] ?? null };
}

/** Explicit UID association only. Duplicate order references are excluded rather than counted twice. */
export function assessLoyaltyOrders(orders: LoyaltyOrder[], lots: LoyaltyLot[], cases: AfterSalesCase[], now = Date.now(), freightByOrder = new Map<string, number>()) {
  const counts = new Map<string, number>();
  for (const order of orders) {
    const key = order.id.replace(/^#+/, '');
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return orders.map(order => {
    let assessed: OrderAssessment;
    try { assessed = assessLoyaltyOrder(order, lots, cases, now, freightByOrder.get(order.id.replace(/^#+/, ''))); }
    catch { return { id: order.id, userId: typeof order.userId === 'string' ? order.userId : null, paidCents: null, contributionCents: null,
      commissionCents: null, confirmedAfter: null, state: 'review' as const, reasons: ['Registo inválido: conferir os dados da encomenda ou do inventário.'], shippingNeedsConfirmation: false, lotIds: [],
      shippingPaidCents: null, freightCents: null, productCostCents: null }; }
    if (!assessed.outsideProgram && (counts.get(order.id.replace(/^#+/, '')) ?? 0) > 1) return { ...assessed, state: 'review' as const, reasons: ['Referência duplicada.'] };
    return assessed;
  });
}

/** Eligible for display, not a financial balance or an entitlement. The caller must attest the sources. */
export function publicLoyaltyProgress(confirmed: OrderAssessment[], legacyTier: unknown) {
  const projection = computeLoyaltyProjection(legacyTier, confirmed);
  const next = projection.nextTier;
  const target = next === 'Prata' ? 25000 : next === 'Ouro' ? 60000 : next ? CONTRIBUTION_TARGETS[next as keyof typeof CONTRIBUTION_TARGETS] : 0;
  const current = next === 'Prata' || next === 'Ouro' ? projection.paidCents : projection.projectedContributionCents;
  // Upper tiers use private margins. Never send the actual euro amounts, even indirectly at cent precision.
  const from = next === 'Ouro' ? 25000 : next === 'Diamante' ? CONTRIBUTION_TARGETS.Platina : next === 'Mestre' ? CONTRIBUTION_TARGETS.Diamante : 0;
  const progress = target > 0 ? Math.floor(progressBetween(current, from, target) / 10) * 10 : 100;
  return { projectedTier: projection.tier, nextTier: next, progress, confirmedOrders: projection.eligibleOrders };
}
