import { ApiError } from './adminAuth.js';
import { calculateOrderProductValuation } from '../domain/orderProductValuation.js';
import { inventoryLotPhysicalQuantity, inventoryLotSoldQuantity } from '../domain/inventoryReceipt.js';
import { projectPublicStock } from './stockProjection.js';
import { AFTER_SALES_KINDS, AFTER_SALES_STATES, AFTER_SALES_MONEY_LABELS, currentAfterSalesSerial, moneyRound, type AfterSalesCase, type AfterSalesMoney, type AfterSalesPublicUnit } from '../domain/afterSales.js';

type Data = Record<string, any>;
const text = (value: unknown, max = 600) => String(value ?? '').trim().slice(0, max);
const code = (value: unknown) => text(value, 160).normalize('NFKC').toUpperCase();
const key = (value: unknown) => text(value).replace(/^#+/, '');
const codes = (unit: Data) => [unit.id, unit.serialNumber, unit.internalLabel, unit.barcode].map(code).filter(Boolean);
function fail(message: string): never { throw new ApiError(409, message); }
const amount = (value: unknown, allowZero = false) => {
  if (!['string', 'number'].includes(typeof value)) fail('Indique um valor válido em euros.');
  const parsed = typeof value === 'string' ? Number(value.replace(',', '.')) : Number(value);
  if (value === '' || value == null || !Number.isFinite(parsed) || parsed < (allowZero ? 0 : 0.01) || parsed > 100000) fail('Indique um valor válido em euros.');
  return moneyRound(parsed);
};
const date = (value: unknown, now: string) => {
  const raw = text(value, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || !Number.isFinite(Date.parse(raw)) || new Date(raw).toISOString().slice(0, 10) !== raw || raw > now.slice(0, 10)) fail('Indique uma data válida, não futura.');
  return raw;
};
const reference = (value: unknown) => {
  const raw = text(value, 500);
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^https?:\/\//i.test(raw)) fail('Use uma referência de documento ou um endereço https válido.');
  return raw;
};

export function planAfterSales({ order, cases, lots, reservations, products, input, actor, now, operationId }: {
  order: Data; cases: AfterSalesCase[]; lots: Data[]; reservations: Data[]; products: Data[];
  input: Data; actor: string; now: string; operationId: string;
}) {
  const items: Data[] = order.packages?.length ? order.packages.flatMap((pkg: Data) => pkg.items ?? []) : order.items ?? [];
  const publicUnits: AfterSalesPublicUnit[] = structuredClone(order.afterSalesUnits ?? []);
  const changedLots: Data[] = [];
  let newCode = '';
  let summary = '';
  let record: AfterSalesCase;
  const findUnit = (serial: string) => {
    const matches = lots.flatMap((lot) => (lot.units ?? []).filter((unit: Data) => codes(unit).includes(code(serial))).map((unit: Data) => ({ lot, unit })));
    if (matches.length !== 1) fail('O S/N não foi encontrado de forma única no inventário. Confirme o rasto antes de continuar.');
    return matches[0];
  };
  const changeUnit = (lot: Data, unit: Data, update: Data, soldDelta = 0) => {
    // Keep Firestore timestamps intact; only the updated units are copied.
    const existing = changedLots.find((entry) => entry.id === lot.id) ?? { ...lot };
    existing.units = existing.units.map((entry: Data) => code(entry.id) === code(unit.id) ? { ...entry, ...update } : entry);
    existing.quantitySold = Math.max(0, inventoryLotSoldQuantity(lot) + soldDelta);
    const index = changedLots.findIndex((entry) => entry.id === lot.id);
    if (index < 0) changedLots.push(existing); else changedLots[index] = existing;
  };
  if (input.operation === 'create') {
    if (!['Enviado', 'Entregue', 'Reclamação', 'Devolvido'].includes(order.status) || order.stockRestoredAt) fail('Abra o pós-venda numa encomenda expedida, sem reposição de stock por cancelamento.');
    if (!Object.hasOwn(AFTER_SALES_KINDS, input.kind) || text(input.reason).length < 5) fail('Escolha o tipo e descreva o motivo (mínimo 5 caracteres).');
    const itemIndex = Number(input.itemIndex), unitIndex = Number(input.unitIndex);
    const item = items[itemIndex];
    if (!Number.isInteger(itemIndex) || !item || !Number.isInteger(unitIndex) || unitIndex < 0 || unitIndex >= Number(item.quantity)) fail('Escolha uma unidade válida da encomenda.');
    if (cases.some((entry) => entry.itemIndex === itemIndex && entry.unitIndex === unitIndex && entry.state === 'OPEN')) fail('Esta unidade já tem um processo aberto. Continue nesse processo.');
    const serials = item.serialNumbers?.length ? item.serialNumbers : item.unitIds ?? [];
    const serial = currentAfterSalesSerial(serials[unitIndex] ?? '', itemIndex, unitIndex, publicUnits);
    if (!serial && item.isCustom !== true) fail('Este artigo não tem S/N atribuído. Corrija a expedição antes de abrir o processo.');
    const found = serial ? findUnit(serial) : null;
    if (found && (key(found.unit.soldToOrder) !== key(order.id) || found.unit.status !== 'SOLD')) fail('Este S/N não está vendido a esta encomenda.');
    if (found?.unit.afterSalesCaseId && !cases.some((entry) => entry.id === found.unit.afterSalesCaseId && entry.state === 'CLOSED')) fail('Esta unidade já está num processo de pós-venda.');
    const originalCost = found ? amount(found.lot.purchasePrice ?? 0, true) : amount(item.unitCost ?? 0, true);
    const revenue = moneyRound(Math.max(0, Number(order.subtotal ?? items.reduce((sum, item) => sum + Number(item.price ?? 0) * Number(item.quantity ?? 0), 0)) - Number(order.discountValue ?? 0)));
    if (!cases.length && (order.totalProductCost == null || !Number.isFinite(Number(order.totalProductCost)))) fail('O custo original da encomenda ainda não está confirmado. Confirme a expedição antes do pós-venda.');
    const productCost = moneyRound(calculateOrderProductValuation(order, lots).netCost ?? 0);
    const shippingExpense = order.shippingInfo?.deliveryMethod === 'Pickup' ? 0 : moneyRound(Math.max(0, Number(order.storeShippingCost ?? 5.4) - Number(order.shippingCost ?? Math.max(0, Number(order.total ?? 0) - revenue))));
    record = {
      id: 'as_' + operationId, orderId: key(order.id), version: 0, state: 'OPEN',
      kind: input.kind, reason: text(input.reason), itemIndex, unitIndex,
      productId: Number(item.productId ?? 0), name: text(item.name, 180), variant: text(item.selectedVariant, 120),
      originalSerial: serial, originalLotId: found?.lot.id ?? '', originalUnitId: found?.unit.id ?? '', originalCost,
      unitState: 'AWAITING_RETURN', tracking: '', notes: '', createdAt: now, createdBy: actor, updatedAt: now,
      money: [], history: [],
      baseline: cases[0]?.baseline ?? { revenue, productCost, shippingExpense, profit: moneyRound(revenue - productCost - shippingExpense) },
    };
    if (found) changeUnit(found.lot, found.unit, { afterSalesCaseId: record.id, afterSalesState: record.unitState });
    summary = 'Processo aberto: ' + AFTER_SALES_KINDS[record.kind] + ' · ' + record.name + ' · ' + record.reason;
  } else {
    const current = cases.find((entry) => entry.id === input.caseId);
    if (!current) fail('Processo não encontrado nesta encomenda.');
    if (Number(input.version) !== current.version) fail('O processo foi atualizado por outra pessoa. Atualize a dashboard antes de continuar.');
    record = structuredClone(current);
    if (record.state === 'CLOSED' && input.operation !== 'reopen') fail('Reabra o processo para registar novas alterações.');
    if (record.money.length >= 150 || record.history.length >= 300) fail('Este processo atingiu o limite de movimentos. Contacte o suporte.');
    if (input.operation === 'update') {
      if (!Object.hasOwn(AFTER_SALES_STATES, input.unitState) || input.unitState === 'RETURNED_TO_STOCK' && record.unitState !== 'RETURNED_TO_STOCK') fail('Use a ação de inspeção para repor uma unidade no stock.');
      if (record.unitState === 'RETURNED_TO_STOCK' && input.unitState !== record.unitState) fail('A unidade já foi reposta no stock; o seu histórico não pode ser alterado.');
      record.unitState = input.unitState; record.tracking = text(input.tracking, 160); record.notes = text(input.notes, 1600);
      if (record.originalSerial && record.unitState !== 'RETURNED_TO_STOCK') {
        const { lot, unit } = findUnit(record.originalSerial);
        if (key(unit.soldToOrder) !== key(order.id)) fail('O S/N já não pertence a esta encomenda.');
        changeUnit(lot, unit, { afterSalesCaseId: record.id, afterSalesState: record.unitState });
      }
      summary = AFTER_SALES_STATES[record.unitState];
    } else if (input.operation === 'money') {
      if (!Object.hasOwn(AFTER_SALES_MONEY_LABELS, input.kind) || input.kind === 'STOCK_RECOVERY' || input.kind === 'REPLACEMENT_COST') fail('O custo da substituição é registado com o novo S/N. Escolha outro tipo de movimento.');
      if (!['PENDING', 'CONFIRMED'].includes(input.status) || text(input.note).length < 3) fail('Indique o estado e uma descrição do movimento.');
      record.money.push({ id: operationId, kind: input.kind, amount: amount(input.amount), date: date(input.date, now), status: input.status, note: text(input.note), reference: reference(input.reference), createdAt: now, createdBy: actor });
      summary = AFTER_SALES_MONEY_LABELS[input.kind as keyof typeof AFTER_SALES_MONEY_LABELS] + ' · ' + input.amount + ' € · ' + (input.status === 'PENDING' ? 'pendente' : 'confirmado');
    } else if (['settle', 'cancel_money', 'reverse'].includes(input.operation)) {
      const entry = record.money.find((entry) => entry.id === input.entryId);
      if (!entry) fail('Movimento não encontrado.');
      if (input.operation === 'settle') {
        if (entry.status !== 'PENDING') fail('O movimento já não está pendente.');
        entry.status = 'CONFIRMED'; entry.date = date(input.date, now); entry.confirmedAt = now;
        summary = 'Movimento confirmado: ' + AFTER_SALES_MONEY_LABELS[entry.kind] + ' · ' + entry.amount + ' €';
      } else {
        if (text(input.note).length < 5) fail('Explique o motivo desta correção.');
        if (input.operation === 'cancel_money') {
          if (entry.status !== 'PENDING') fail('Só pode cancelar movimentos pendentes.');
          entry.status = 'CANCELLED'; summary = 'Movimento pendente cancelado: ' + text(input.note);
        } else {
          if (entry.status !== 'CONFIRMED' || entry.reversalOf || entry.reversedBy || entry.automatic) fail('Este movimento não pode ser estornado. Os movimentos automáticos acompanham o stock e a substituição.');
          entry.reversedBy = operationId;
          record.money.push({ ...entry, id: operationId, reversalOf: entry.id, reversedBy: '', date: date(input.date, now), note: text(input.note), createdAt: now, createdBy: actor });
          summary = 'Estorno registado (original preservado): ' + text(input.note);
        }
      }
    } else if (input.operation === 'replace') {
      if (record.replacement) fail('A substituição já foi registada. Para uma nova avaria, feche este processo e abra outro para o S/N atual.');
      if (record.kind === 'REFUND') fail('Este processo é de reembolso, não de substituição.');
      const eventDate = date(input.date, now);
      let replacement: NonNullable<AfterSalesCase['replacement']>;
      if (input.source === 'STOCK') {
        const { lot, unit } = findUnit(text(input.serial));
        if (Number(lot.publicProductId) !== record.productId || text(lot.variant).toLowerCase() !== record.variant.toLowerCase()) fail('Escolha uma unidade do mesmo produto e variante.');
        if (unit.status !== 'AVAILABLE' || unit.soldToOrder || (unit.reservedBy && Date.parse(unit.reservedUntil) > Date.parse(now)) || lot.receiptStatus === 'IN_TRANSIT' || inventoryLotPhysicalQuantity(lot) < 1) fail('Esta unidade não está disponível para substituição.');
        const product = products.find((entry) => entry.id === record.productId);
        const projection = projectPublicStock(record.productId, product ?? {}, lots.filter((entry) => Number(entry.publicProductId) === record.productId), reservations);
        const variantStock = projection.variants?.find((entry) => text(entry.name).toLowerCase() === record.variant.toLowerCase())?.stock ?? projection.stock;
        if (variantStock < 1) fail('O stock está reservado para outras encomendas/carrinhos. Escolha outra unidade após libertar a reserva.');
        const cost = moneyRound(Math.max(0, Number(lot.purchasePrice ?? 0) - (lot.cashbackStatus === 'RECEIVED' ? Number(lot.cashbackValue ?? 0) / Math.max(1, Number(lot.quantityBought)) : 0)));
        changeUnit(lot, unit, { status: 'SOLD', soldToOrder: order.id, soldAt: now, afterSalesReplacementFor: record.id }, 1);
        replacement = { source: 'STOCK', serial: code(unit.serialNumber || unit.id), lotId: lot.id, name: record.name, cost, date: eventDate, tracking: text(input.tracking, 160) };
      } else if (input.source === 'DIRECT') {
        const serial = code(input.serial);
        if (!serial || serial === code(record.originalSerial) || lots.some((lot) => lot.units?.some((unit: Data) => codes(unit).includes(serial)))) fail('Indique um novo S/N único. Se já existir, selecione a opção de stock.');
        const cost = amount(input.cost, true);
        const lotId = 'replacement_' + operationId;
        newCode = serial;
        changedLots.push({ id: lotId, publicProductId: record.productId, name: record.name, variant: record.variant,
          supplierName: text(input.supplier, 160) || 'Substituição direta', purchaseDate: eventDate,
          quantityBought: 1, quantitySold: 1, purchasePrice: cost, grossPurchaseTotal: cost,
          receiptStatus: 'RECEIVED', status: 'SOLD', cashbackStatus: 'NONE', afterSalesOnly: true,
          units: [{ id: serial, serialNumber: serial, status: 'SOLD', soldToOrder: order.id, soldAt: now, addedAt: now, afterSalesReplacementFor: record.id }] });
        replacement = { source: 'DIRECT', serial, lotId, name: record.name, cost, date: eventDate, tracking: text(input.tracking, 160) };
      } else fail('Escolha a origem da substituição.');
      record.replacement = replacement;
      if (replacement.cost > 0) record.money.push({ id: operationId, kind: 'REPLACEMENT_COST', amount: replacement.cost, date: eventDate, status: 'CONFIRMED', note: 'Custo da substituição · ' + replacement.serial, reference: reference(input.reference), createdAt: now, createdBy: actor, automatic: true });
      summary = 'Substituição expedida: ' + (record.originalSerial || 'sem S/N') + ' → ' + replacement.serial;
    } else if (input.operation === 'restock') {
      if (record.unitState !== 'RECEIVED' || !record.originalSerial || input.inspected !== true || text(input.note).length < 5) fail('Confirme a receção, inspeção e condição para revenda antes de repor o stock.');
      const { lot, unit } = findUnit(record.originalSerial);
      if (unit.status !== 'SOLD' || key(unit.soldToOrder) !== key(order.id) || unit.afterSalesCaseId !== record.id) fail('A unidade não está bloqueada por este processo.');
      changeUnit(lot, unit, { status: 'AVAILABLE', soldToOrder: '', soldAt: '', soldToCustomerName: '', soldToCustomerEmail: '', afterSalesState: 'RETURNED_TO_STOCK', afterSalesCaseId: '', returnedAt: now, previousSaleOrder: order.id }, -1);
      record.unitState = 'RETURNED_TO_STOCK';
      const recoveredCost = moneyRound(Math.max(0, record.originalCost - (lot.cashbackStatus === 'RECEIVED' ? Number(lot.cashbackValue ?? 0) / Math.max(1, Number(lot.quantityBought)) : 0)));
      if (recoveredCost > 0) record.money.push({ id: operationId, kind: 'STOCK_RECOVERY', amount: recoveredCost, date: date(input.date, now), status: 'CONFIRMED', note: text(input.note), reference: '', createdAt: now, createdBy: actor, automatic: true });
      summary = 'Unidade inspecionada e reposta no stock: ' + record.originalSerial + ' · ' + text(input.note);
    } else if (input.operation === 'close') {
      if (record.money.some((entry) => entry.status === 'PENDING')) fail('Existem valores pendentes. Confirme ou cancele esses movimentos antes de fechar.');
      if (record.unitState === 'AWAITING_RETURN') fail('A unidade antiga ainda está marcada como “A aguardar devolução”. Registe a receção e, depois, o destino final antes de concluir.');
      if (record.unitState === 'RECEIVED') fail('A unidade antiga ainda está marcada como “Recebida”. Depois de a entregar aos correios, escolha “Enviado ao fornecedor”, indique o rastreio e guarde o acompanhamento antes de concluir.');
      if (record.kind === 'EXCHANGE' && !record.replacement) fail('Registe a substituição antes de fechar a troca.');
      if (text(input.note).length < 5) fail('Indique a conclusão do processo.');
      record.state = 'CLOSED'; summary = 'Processo concluído: ' + text(input.note);
    } else if (input.operation === 'reopen') {
      if (record.state !== 'CLOSED' || text(input.note).length < 5) fail('Indique o motivo de reabertura.');
      if (cases.some((entry) => entry.id !== record.id && entry.itemIndex === record.itemIndex && entry.unitIndex === record.unitIndex)) fail('Já existe outro processo para esta unidade. Continue no mais recente.');
      record.state = 'OPEN'; summary = 'Processo reaberto: ' + text(input.note);
    } else fail('Operação de pós-venda inválida.');
  }
  record.version += 1; record.updatedAt = now;
  record.history.push({ date: now, actor, text: summary });
  const publicUnit = { itemIndex: record.itemIndex, unitIndex: record.unitIndex, originalSerial: record.originalSerial,
    currentSerial: record.replacement?.serial ?? (['RETURNED_TO_STOCK', 'SENT_TO_SUPPLIER', 'DISPOSED'].includes(record.unitState) ? '' : record.originalSerial), caseId: record.id, state: AFTER_SALES_STATES[record.unitState] };
  const publicIndex = publicUnits.findIndex((unit) => unit.itemIndex === record.itemIndex && unit.unitIndex === record.unitIndex);
  if (publicIndex < 0) publicUnits.push(publicUnit); else publicUnits[publicIndex] = publicUnit;
  return { case: record, changedLots, publicUnits, summary, newCode };
}
