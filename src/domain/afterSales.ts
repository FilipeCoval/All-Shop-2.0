/** Private administrative after-sales records. Never embed costs in customer-readable orders. */
export type AfterSalesMoneyKind = 'REPLACEMENT_COST' | 'RETURN_SHIPPING' | 'REPLACEMENT_SHIPPING' | 'OTHER_COST' | 'SUPPLIER_REFUND' | 'CUSTOMER_REFUND' | 'CUSTOMER_PAYMENT' | 'STOCK_RECOVERY';
export type AfterSalesMoney = {
  id: string; kind: AfterSalesMoneyKind; amount: number; date: string;
  status: 'PENDING' | 'CONFIRMED' | 'CANCELLED';
  note: string; reference: string; createdAt: string; createdBy: string;
  confirmedAt?: string; reversedBy?: string; reversalOf?: string; automatic?: boolean;
};
export type AfterSalesUnitState = 'AWAITING_RETURN' | 'RECEIVED' | 'SENT_TO_SUPPLIER' | 'RETURNED_TO_STOCK' | 'RETURNED_TO_CUSTOMER' | 'DISPOSED' | 'NO_RETURN';
export type AfterSalesCase = {
  id: string; orderId: string; version: number; state: 'OPEN' | 'CLOSED';
  kind: 'EXCHANGE' | 'REFUND' | 'REPAIR' | 'OTHER'; reason: string;
  itemIndex: number; unitIndex: number; productId: number; name: string; variant: string;
  originalSerial: string; originalUnitId: string; originalLotId: string; originalCost: number;
  unitState: AfterSalesUnitState; tracking: string; notes: string;
  createdAt: string; createdBy: string; updatedAt: string;
  replacement?: { source: 'STOCK' | 'DIRECT'; serial: string; lotId: string; name: string; cost: number; date: string; tracking: string };
  money: AfterSalesMoney[];
  history: Array<{ date: string; actor: string; text: string }>;
  // Server-only snapshot before the first stock mutation; absent for pre-launch legacy cases.
  loyaltyBasis?: { totalCents: number; shippingCents: number; grossCostCents: number; netCostCents: number; lotIds: string[]; userId: string };
  baseline: { revenue: number; productCost: number; shippingExpense: number; profit: number };
};
export type AfterSalesPublicUnit = {
  itemIndex: number; unitIndex: number; originalSerial: string; currentSerial: string;
  caseId: string; state: string;
};
export const AFTER_SALES_KINDS = { EXCHANGE: 'Troca / substituição', REFUND: 'Devolução / reembolso', REPAIR: 'Reparação', OTHER: 'Outro motivo' } as const;
export const AFTER_SALES_STATES: Record<AfterSalesUnitState, string> = {
  AWAITING_RETURN: 'A aguardar devolução', RECEIVED: 'Recebido — bloqueado para venda',
  SENT_TO_SUPPLIER: 'Enviado ao fornecedor', RETURNED_TO_STOCK: 'Inspecionado e reposto no stock',
  RETURNED_TO_CUSTOMER: 'Reparado / devolvido ao cliente',
  DISPOSED: 'Abatido / sem recuperação', NO_RETURN: 'Sem devolução física',
};
export const AFTER_SALES_MONEY_LABELS: Record<AfterSalesMoneyKind, string> = {
  REPLACEMENT_COST: 'Compra da substituição', RETURN_SHIPPING: 'Portes de devolução',
  REPLACEMENT_SHIPPING: 'Portes da substituição', OTHER_COST: 'Outro custo',
  SUPPLIER_REFUND: 'Reembolso do fornecedor', CUSTOMER_REFUND: 'Reembolso ao cliente',
  CUSTOMER_PAYMENT: 'Valor adicional recebido do cliente', STOCK_RECOVERY: 'Custo recuperado em stock',
};
export const moneyRound = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
export const afterSalesImpact = (entry: AfterSalesMoney) => {
  const positive = ['SUPPLIER_REFUND', 'CUSTOMER_PAYMENT', 'STOCK_RECOVERY'].includes(entry.kind);
  return moneyRound(entry.amount * (positive ? 1 : -1) * (entry.reversalOf ? -1 : 1));
};
export function afterSalesTotals(cases: AfterSalesCase[]) {
  const entries = cases.flatMap((item) => item.money);
  return {
    confirmed: moneyRound(entries.filter((item) => item.status === 'CONFIRMED').reduce((sum, item) => sum + afterSalesImpact(item), 0)),
    pendingCredits: moneyRound(entries.filter((item) => item.status === 'PENDING' && afterSalesImpact(item) > 0).reduce((sum, item) => sum + item.amount, 0)),
    pendingCosts: moneyRound(entries.filter((item) => item.status === 'PENDING' && afterSalesImpact(item) < 0).reduce((sum, item) => sum + item.amount, 0)),
  };
}
export function afterSalesPeriod(cases: AfterSalesCase[], year: number | 'all', month: number | 'all') {
  return cases.flatMap((item) => item.money.map((entry) => ({ ...entry, orderId: item.orderId, caseId: item.id })))
    .filter((entry) => {
      const date = new Date(entry.date + 'T12:00:00');
      return entry.status === 'CONFIRMED' && (year === 'all' || (date.getFullYear() === year && (month === 'all' || date.getMonth() === month)));
    });
}
export function currentAfterSalesSerial(original: string, itemIndex: number, unitIndex: number, units: AfterSalesPublicUnit[] = []) {
  return units.find((unit) => unit.itemIndex === itemIndex && unit.unitIndex === unitIndex)?.currentSerial ?? original;
}
