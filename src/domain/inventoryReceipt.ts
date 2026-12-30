export type InventoryReceiptStatus = 'IN_TRANSIT' | 'RECEIVED';

type ReceiptAwareLot = {
  receiptStatus?: unknown;
  quantityBought?: unknown;
  quantitySold?: unknown;
  units?: Array<{
    status?: unknown;
    soldToOrder?: unknown;
    reservedBy?: unknown;
    reservedUntil?: unknown;
    reservedToOrder?: unknown;
    soldAt?: unknown;
    afterSalesCaseId?: unknown;
  }>;
};

export const normalizeInventoryReceiptStatus = (lot: Pick<ReceiptAwareLot, 'receiptStatus'>): InventoryReceiptStatus =>
  String(lot.receiptStatus ?? '').trim().toUpperCase() === 'IN_TRANSIT' ? 'IN_TRANSIT' : 'RECEIVED';

export const isInventoryLotInTransit = (lot: Pick<ReceiptAwareLot, 'receiptStatus'>) =>
  normalizeInventoryReceiptStatus(lot) === 'IN_TRANSIT';

export const inventoryLotSoldQuantity = (lot: ReceiptAwareLot) => {
  const recordedSold = Math.max(0, Number(lot.quantitySold ?? 0));
  const identifiedSold = Array.isArray(lot.units)
    ? lot.units.filter((unit) =>
      String(unit.status ?? '').trim().toUpperCase() === 'SOLD'
      || Boolean(String(unit.soldToOrder ?? '').trim()),
    ).length
    : 0;
  return Math.max(recordedSold, identifiedSold);
};

export const inventoryLotPhysicalQuantity = (lot: ReceiptAwareLot) => {
  if (isInventoryLotInTransit(lot)) return 0;
  return Math.max(0, Number(lot.quantityBought ?? 0) - inventoryLotSoldQuantity(lot));
};

export const inventoryLotIncomingQuantity = (lot: ReceiptAwareLot) =>
  isInventoryLotInTransit(lot)
    ? Math.max(0, Number(lot.quantityBought ?? 0) - inventoryLotSoldQuantity(lot))
    : 0;

/** A receipt correction is not a cancellation or a stock movement for an order. */
export const receiptCorrectionBlock = (lot: ReceiptAwareLot): string | null => {
  if (lot.units != null && (!Array.isArray(lot.units) || lot.units.some((unit) => !unit || typeof unit !== 'object'))) return 'Este lote contém unidades inválidas. Corrija os dados antes de anular a receção.';
  if (inventoryLotSoldQuantity(lot) > 0) return 'Este lote já tem vendas registadas. Não é possível anular a receção.';
  if ((lot.units ?? []).some((unit) =>
    !['', 'AVAILABLE', 'IN_TRANSIT'].includes(String(unit.status ?? '').trim().toUpperCase())
    || Boolean(String(unit.reservedBy ?? '').trim())
    || Boolean(unit.reservedUntil || unit.reservedToOrder || unit.soldAt)
    || Boolean(String(unit.afterSalesCaseId ?? '').trim()),
  )) return 'Este lote contém unidades protegidas, reservadas ou em pós-venda. Não é possível anular a receção.';
  return null;
};
