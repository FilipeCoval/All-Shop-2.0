import { normalizeVariant } from './checkoutCore.js';
export { fulfillmentAvailableUnitCapacity } from '../domain/fulfillmentCapacity.js';

export type FulfillmentUnit = {
  id?: string;
  serialNumber?: string;
  internalLabel?: string;
  barcode?: string;
  status?: string;
  soldAt?: string;
  soldToOrder?: string;
  soldToCustomerName?: string;
  soldToCustomerEmail?: string;
  [key: string]: unknown;
};

export type FulfillmentLot = {
  id: string;
  publicProductId?: number;
  name?: string;
  variant?: string;
  quantityBought?: number;
  quantitySold?: number;
  purchasePrice?: number;
  purchaseDate?: string;
  status?: string;
  units?: FulfillmentUnit[];
  [key: string]: unknown;
};

export type FulfillmentItem = {
  productId?: number;
  name?: string;
  quantity?: number;
  selectedVariant?: string;
  [key: string]: unknown;
};

export type FulfillmentPackage = {
  id?: string;
  trackingNumber?: string | null;
  items?: FulfillmentItem[];
  [key: string]: unknown;
};

export class FulfillmentError extends Error {}

export type PlanOrderFulfillmentInput = {
  orderId: string;
  orderItems: FulfillmentItem[];
  lots: FulfillmentLot[];
  serialNumbers: string[];
  serialItemIndexes?: number[];
  stockAlreadyDeducted: boolean;
  customerName?: string;
  customerEmail?: string;
  fulfilledAt: string;
};

const cleanOrderId = (value: unknown) => String(value ?? '').replace(/^#+/, '').trim();
const cleanSerial = (value: unknown) => String(value ?? '').trim().toUpperCase();

const rawUnitIdentity = (value: unknown) => String(value ?? '').trim();

export const fulfillmentUnitAliases = (unit: FulfillmentUnit) => [...new Set([
  unit.id,
  unit.serialNumber,
  unit.internalLabel,
  unit.barcode,
].map(cleanSerial).filter(Boolean))];

export const fulfillmentUnitSerial = (unit: FulfillmentUnit) => [
  unit.serialNumber,
  unit.internalLabel,
  unit.id,
  unit.barcode,
].map(rawUnitIdentity).find(Boolean) ?? '';

export const isOrderFulfillmentComplete = (order: { fulfillmentStatus?: unknown; status?: unknown }) =>
  order.fulfillmentStatus === 'COMPLETED' || ['Enviado', 'Entregue'].includes(String(order.status ?? ''));

export const matchingFulfillmentLots = (lots: FulfillmentLot[], productId: number, variant: unknown) => {
  const productLots = lots.filter((lot) => Number(lot.publicProductId) === productId);
  const generic = productLots.filter((lot) => !normalizeVariant(lot.variant));
  const variantKey = normalizeVariant(variant);
  if (!variantKey) return generic.length ? generic : productLots;
  const exact = productLots.filter((lot) => normalizeVariant(lot.variant) === variantKey);
  return exact.length ? exact : generic;
};

export function prepareLotsForFulfillmentSerialCorrection(lots: FulfillmentLot[], serialNumbers: string[]) {
  const prepared = lots.map((lot) => ({ ...lot, units: (lot.units ?? []).map((unit) => ({ ...unit })) }));
  const movedUnits: Array<{ serialNumber: string; fromLotId: string; toLotId: string }> = [];
  for (const rawSerial of serialNumbers) {
    const serial = cleanSerial(rawSerial);
    const source = prepared.find((lot) => (lot.units ?? []).some((unit) => fulfillmentUnitAliases(unit).includes(serial)));
    if (!source) continue;
    const sourceUnits = source.units ?? [];
    const unitIndex = sourceUnits.findIndex((unit) => fulfillmentUnitAliases(unit).includes(serial));
    const unit = sourceUnits[unitIndex];
    const sourceQuantity = Math.max(0, Math.trunc(Number(source.quantityBought ?? 0)));
    if (!unit || unit.status !== 'AVAILABLE' || sourceUnits.length <= sourceQuantity) continue;

    const sourceVariant = normalizeVariant(source.variant);
    const candidates = prepared.filter((lot) => lot.id !== source.id
      && Number(lot.publicProductId) === Number(source.publicProductId)
      && normalizeVariant(lot.variant) === sourceVariant
      && String(lot.status ?? '').toUpperCase() !== 'IN_TRANSIT'
      && (lot.units ?? []).length < Math.max(0, Math.trunc(Number(lot.quantityBought ?? 0)))
      && Number(lot.quantitySold ?? 0) < Number(lot.quantityBought ?? 0));
    const target = candidates.sort((left, right) => {
      const rightDate = new Date(String(right.purchaseDate ?? '')).getTime() || 0;
      const leftDate = new Date(String(left.purchaseDate ?? '')).getTime() || 0;
      return rightDate - leftDate;
    })[0];
    if (!target) continue;
    source.units = sourceUnits.filter((_candidate, index) => index !== unitIndex);
    target.units = [...(target.units ?? []), unit];
    movedUnits.push({ serialNumber: fulfillmentUnitSerial(unit) || serial, fromLotId: source.id, toLotId: target.id });
  }
  return { lots: prepared, movedUnits };
}

export const fulfillmentItemsFromPackages = (packages: FulfillmentPackage[]) => packages.flatMap((pkg) =>
  Array.isArray(pkg.items) ? pkg.items.filter((item): item is FulfillmentItem => Boolean(item && typeof item === 'object')) : [],
);

export function applyFulfillmentToPackages(input: {
  packages: FulfillmentPackage[];
  itemUnitIds: string[][];
  itemSerials: string[][];
  packageTrackingNumbers?: string[];
  fallbackTrackingNumber?: string;
}) {
  let planIndex = 0;
  return input.packages.map((pkg, packageIndex) => {
    const items = Array.isArray(pkg.items) ? pkg.items.map((item) => {
      if (!item || typeof item !== 'object') return item;
      const updated = {
        ...item,
        unitIds: input.itemUnitIds[planIndex] ?? [],
        serialNumbers: input.itemSerials[planIndex] ?? [],
      };
      planIndex += 1;
      return updated;
    }) : [];
    const hasTrackingOverride = Array.isArray(input.packageTrackingNumbers);
    const requestedTracking = hasTrackingOverride ? String(input.packageTrackingNumbers?.[packageIndex] ?? '').trim() : '';
    const existingTracking = String(pkg.trackingNumber ?? '').trim();
    const fallbackTracking = String(input.fallbackTrackingNumber ?? '').trim();
    const trackingNumber = hasTrackingOverride ? requestedTracking : existingTracking || fallbackTracking;
    return { ...pkg, items, trackingNumber: trackingNumber || null };
  });
}

export function planOrderFulfillment(input: PlanOrderFulfillmentInput) {
  const orderId = cleanOrderId(input.orderId);
  const lots = input.lots.map((lot) => ({ ...lot, units: (lot.units ?? []).map((unit) => ({ ...unit })) }));
  const expected = input.orderItems.map((item, index) => ({
    index,
    productId: Number(item.productId),
    variant: String(item.selectedVariant ?? ''),
    quantity: Math.max(0, Math.trunc(Number(item.quantity ?? 0))),
    assignedUnitIds: [] as string[],
    assignedSerials: [] as string[],
    existingAssigned: 0,
    matchingLotIds: new Set(matchingFulfillmentLots(lots, Number(item.productId), item.selectedVariant).map((lot) => lot.id)),
  })).filter((item) => Number.isInteger(item.productId) && item.productId > 0 && item.quantity > 0);
  const totalExpected = expected.reduce((sum, item) => sum + item.quantity, 0);
  const serialNumbers = input.serialNumbers.map(cleanSerial).filter(Boolean);
  if (!totalExpected) throw new FulfillmentError('A encomenda não contém artigos válidos para expedir.');
  if (serialNumbers.length !== totalExpected) throw new FulfillmentError(`Valide ${totalExpected} S/N antes de concluir a expedição.`);
  if (new Set(serialNumbers).size !== serialNumbers.length) throw new FulfillmentError('O mesmo S/N foi indicado mais do que uma vez.');

  const existingAssigned = new Map<string, number>();
  const existingAssignedByItemLot = new Map<string, number>();
  for (const lot of lots) {
    const assignedUnits = (lot.units ?? []).filter((unit) => unit.status === 'SOLD' && cleanOrderId(unit.soldToOrder) === orderId);
    existingAssigned.set(lot.id, assignedUnits.length);
    for (const _unit of assignedUnits) {
      const target = expected.find((item) => item.matchingLotIds.has(lot.id) && item.existingAssigned < item.quantity);
      if (!target) throw new FulfillmentError('As unidades já associadas à encomenda não correspondem aos artigos atuais.');
      target.existingAssigned += 1;
      const itemLotKey = `${target.index}:${lot.id}`;
      existingAssignedByItemLot.set(itemLotKey, (existingAssignedByItemLot.get(itemLotKey) ?? 0) + 1);
    }
  }
  const existingAssignedTotal = [...existingAssigned.values()].reduce((sum, value) => sum + value, 0);
  if (existingAssignedTotal > totalExpected) throw new FulfillmentError('Existem mais unidades associadas à encomenda do que artigos por expedir.');

  const chosen = new Map<string, { lotId: string; unitId: string; serialNumber: string; itemIndex: number }>();

  for (let serialIndex = 0; serialIndex < serialNumbers.length; serialIndex += 1) {
    const serial = serialNumbers[serialIndex];
    const matches = lots.flatMap((lot) => (lot.units ?? [])
      .map((unit, unitIndex) => ({ lot, unit, unitIndex }))
      .filter(({ unit }) => fulfillmentUnitAliases(unit).includes(serial)));
    if (!matches.length) throw new FulfillmentError(`O S/N ${serial} não existe no inventário.`);
    if (matches.length > 1) throw new FulfillmentError(`O S/N ${serial} aparece em mais do que um lote.`);
    const { lot, unit, unitIndex } = matches[0];
    const unitId = rawUnitIdentity(unit.id);
    if (!unitId) throw new FulfillmentError(`A unidade correspondente ao S/N ${serial} não tem um identificador interno válido.`);
    const unitKey = `${lot.id}:${unitIndex}`;
    if (chosen.has(unitKey)) throw new FulfillmentError(`A mesma unidade foi indicada mais do que uma vez (${serial}).`);
    const soldToThisOrder = unit.status === 'SOLD' && cleanOrderId(unit.soldToOrder) === orderId;
    if (unit.status !== 'AVAILABLE' && !soldToThisOrder) throw new FulfillmentError(`O S/N ${serial} não está disponível para esta encomenda.`);
    const preferredItemIndex = input.serialItemIndexes?.[serialIndex];
    const preferredTarget = Number.isInteger(preferredItemIndex)
      ? expected.find((item) => item.index === preferredItemIndex)
      : undefined;
    const target = preferredTarget
      ? preferredTarget.matchingLotIds.has(lot.id) && preferredTarget.assignedUnitIds.length < preferredTarget.quantity ? preferredTarget : undefined
      : expected.find((item) => item.matchingLotIds.has(lot.id) && item.assignedUnitIds.length < item.quantity);
    if (!target) throw new FulfillmentError(`O S/N ${serial} não corresponde a nenhum artigo pendente da encomenda.`);
    const serialNumber = fulfillmentUnitSerial(unit) || serial;
    target.assignedUnitIds.push(unitId);
    target.assignedSerials.push(serialNumber);
    chosen.set(unitKey, { lotId: lot.id, unitId, serialNumber, itemIndex: target.index });
  }

  const selectedByLot = new Map<string, number>();
  for (const selected of chosen.values()) selectedByLot.set(selected.lotId, (selectedByLot.get(selected.lotId) ?? 0) + 1);
  const baselineByLot = new Map(existingAssigned);
  if (input.stockAlreadyDeducted) {
    const unattributedSold = new Map(lots.map((lot) => {
      const soldUnits = (lot.units ?? []).filter((unit) => unit.status === 'SOLD').length;
      return [lot.id, Math.max(0, Number(lot.quantitySold ?? 0) - soldUnits)] as const;
    }));
    for (const item of expected) {
      const selectedForItem = new Map<string, number>();
      for (const selected of chosen.values()) {
        if (selected.itemIndex !== item.index) continue;
        selectedForItem.set(selected.lotId, (selectedForItem.get(selected.lotId) ?? 0) + 1);
      }

      // Uma correção pode transferir a baixa entre dois lotes porque conhecemos
      // exatamente as unidades que já pertenciam a esta encomenda. Já uma venda
      // antiga sem S/N não pode ser retirada de outro lote por aproximação: pode
      // pertencer a qualquer encomenda histórica e ficaria falsamente disponível.
      let exactReassignmentCredit = 0;
      const requiredBySelectedLot = new Map<string, number>();
      for (const lot of lots.filter((candidate) => item.matchingLotIds.has(candidate.id))) {
        const existingForOrder = existingAssignedByItemLot.get(`${item.index}:${lot.id}`) ?? 0;
        const selectedHere = selectedForItem.get(lot.id) ?? 0;
        const keptHere = Math.min(existingForOrder, selectedHere);
        exactReassignmentCredit += existingForOrder - keptHere;
        if (selectedHere > keptHere) requiredBySelectedLot.set(lot.id, selectedHere - keptHere);
      }

      for (const [lotId, initialRequired] of requiredBySelectedLot) {
        let required = initialRequired;
        const reassigned = Math.min(required, exactReassignmentCredit);
        exactReassignmentCredit -= reassigned;
        required -= reassigned;

        if (required > 0) {
          const availableInSameLot = unattributedSold.get(lotId) ?? 0;
          const attributedHere = Math.min(required, availableInSameLot);
          if (attributedHere > 0) {
            baselineByLot.set(lotId, (baselineByLot.get(lotId) ?? 0) + attributedHere);
            unattributedSold.set(lotId, availableInSameLot - attributedHere);
            required -= attributedHere;
          }
        }

        if (required > 0) {
          throw new FulfillmentError('O stock previamente abatido não pode ser reconciliado com segurança com os S/N escolhidos. Existem vendas antigas sem referência noutros lotes; corrija primeiro o histórico do produto.');
        }
      }
    }
  }
  let totalProductCost = 0;
  const updatedLots = lots.map((lot) => {
    const selected = selectedByLot.get(lot.id) ?? 0;
    totalProductCost += selected * Math.max(0, Number(lot.purchasePrice ?? 0));
    const originalSoldUnitCount = (lot.units ?? []).filter((unit) => unit.status === 'SOLD').length;
    const units = (lot.units ?? []).map((unit, unitIndex) => {
      const key = `${lot.id}:${unitIndex}`;
      if (chosen.has(key)) {
        if (unit.status === 'SOLD' && cleanOrderId(unit.soldToOrder) === orderId) return unit;
        return {
          ...unit,
          status: 'SOLD',
          soldAt: input.fulfilledAt,
          soldToOrder: orderId,
          soldToCustomerName: input.customerName ?? '',
          soldToCustomerEmail: input.customerEmail ?? '',
        };
      }
      if (unit.status === 'SOLD' && cleanOrderId(unit.soldToOrder) === orderId) {
        const { soldAt: _soldAt, soldToOrder: _soldToOrder, soldToCustomerName: _name, soldToCustomerEmail: _email, ...rest } = unit;
        return { ...rest, status: 'AVAILABLE' };
      }
      return unit;
    });
    const originalQuantitySold = Math.max(0, Number(lot.quantitySold ?? 0));
    const delta = selected - (baselineByLot.get(lot.id) ?? 0);
    const quantitySold = Math.max(0, originalQuantitySold + delta);
    const soldUnitCount = units.filter((unit) => unit.status === 'SOLD').length;
    const quantityBought = Math.max(0, Number(lot.quantityBought ?? 0));
    const legacyOverflow = originalQuantitySold > quantityBought;
    const createsNewOverflow = quantitySold > quantityBought && (!legacyOverflow || quantitySold > originalQuantitySold);
    const originalIdentityShortfall = Math.max(0, originalSoldUnitCount - originalQuantitySold);
    const identityShortfall = Math.max(0, soldUnitCount - quantitySold);
    const worsensIdentityShortfall = identityShortfall > originalIdentityShortfall;
    // Alguns lotes antigos já têm o contador abatido acima da compra registada.
    // Atribuir um S/N a uma dessas vendas é seguro quando não aumenta essa
    // divergência; uma inconsistência antiga noutro lote também não pode
    // bloquear uma expedição nova e válida que não lhe toca.
    const identityOnlyForDeductedSale = input.stockAlreadyDeducted && delta <= 0;
    if (!identityOnlyForDeductedSale && (worsensIdentityShortfall || createsNewOverflow)) {
      throw new FulfillmentError(`O lote ${lot.id} não tem quantidade física suficiente para estas unidades. [comprado ${quantityBought}; abatido ${originalQuantitySold}; S/N vendidos ${soldUnitCount}; ajuste ${delta}]`);
    }
    return { ...lot, units, quantitySold, status: quantitySold >= Number(lot.quantityBought ?? 0) ? 'SOLD' : quantitySold > 0 ? 'PARTIAL' : 'AVAILABLE' };
  });

  const itemUnitIds = input.orderItems.map((_item, index) => expected.find((item) => item.index === index)?.assignedUnitIds ?? []);
  const itemSerials = input.orderItems.map((_item, index) => expected.find((item) => item.index === index)?.assignedSerials ?? []);
  return {
    updatedLots,
    itemUnitIds,
    itemSerials,
    unitIds: itemUnitIds.flat(),
    serialNumbers: itemSerials.flat(),
    totalProductCost: Math.round(totalProductCost * 100) / 100,
  };
}

export function planStoredOrderFulfillment(input: Omit<PlanOrderFulfillmentInput, 'stockAlreadyDeducted'> & { stockDeducted?: boolean; stockReconciliationRequired?: boolean; stockReservationMode?: string }) {
  const { stockDeducted, stockReconciliationRequired, stockReservationMode, ...planInput } = input;
  // Quantity-only reservations have no historical deduction to borrow.
  if (stockReservationMode === 'QUANTITY' && stockDeducted !== true) return planOrderFulfillment({ ...planInput, stockAlreadyDeducted: false });
  if (stockDeducted === true) return planOrderFulfillment({ ...planInput, stockAlreadyDeducted: true });
  if (stockDeducted === false) {
    try {
      return planOrderFulfillment({ ...planInput, stockAlreadyDeducted: false });
    } catch (error) {
      const canUseRecordedDeduction = stockReconciliationRequired !== true
        && error instanceof FulfillmentError
        && error.message.includes('quantidade física suficiente');
      if (!canUseRecordedDeduction) throw error;
      return planOrderFulfillment({ ...planInput, stockAlreadyDeducted: true });
    }
  }

  try {
    // Encomendas antigas não guardavam a flag, embora o checkout já tivesse
    // abatido o stock. Tentar primeiro a reconciliação evita uma segunda baixa.
    return planOrderFulfillment({ ...planInput, stockAlreadyDeducted: true });
  } catch (error) {
    if (!(error instanceof FulfillmentError) || !error.message.includes('stock previamente abatido não pode ser reconciliado')) throw error;
    // Se não existir qualquer abatimento por associar, trata-se de uma encomenda
    // antiga que ainda não mexeu no stock e pode seguir o fluxo normal.
    return planOrderFulfillment({ ...planInput, stockAlreadyDeducted: false });
  }
}
