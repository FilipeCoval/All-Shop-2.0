import { orderItemOptionLabel } from '../../domain/filamentColor';
import { Barcode, CheckCircle2, PackageCheck, Trash2, Truck } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { AdminOrder, AdminOrderItem, InventoryLot } from './adminTypes';
import { adminMutationsAvailable, correctFulfillmentSerials, fulfillOrder, releasePendingOrderSerials } from './adminMutations';
import { displayUnitCode, normalizeUnitCode, stableUnitId, unitMatchesCode } from './unitIdentity';
import { fulfillmentAvailableUnitCapacity, isGeneratedInternalUnit } from '../../domain/fulfillmentCapacity';
import { AdvancedToolsDisclosure } from './AdminAdvancedTools';

type ScannedUnit = { serial: string; itemIndex: number; lotId: string; unitId: string };
type SelectableUnit = { serial: string; lotId: string; unitId: string; assignedToOrder: boolean; generatedInternal: boolean };
const normalize = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('pt');
const orderKey = (value: unknown) => String(value ?? '').replace(/^#+/, '').trim();
const orderItems = (order: AdminOrder): AdminOrderItem[] => order.packages?.length
  ? order.packages.flatMap((pkg) => pkg.items ?? [])
  : order.items ?? [];

const matchingLotsForItem = (lots: InventoryLot[], item: AdminOrderItem) => {
  const productLots = lots.filter((lot) => Number(lot.publicProductId) === Number(item.productId));
  const generic = productLots.filter((lot) => !normalize(lot.variant));
  const variant = normalize(item.selectedVariant);
  if (!variant) return generic.length ? generic : productLots;
  const exact = productLots.filter((lot) => normalize(lot.variant) === variant);
  return exact.length ? exact : generic;
};

const selectableUnitsInLot = (lot: InventoryLot, orderId: string, includeExcessAvailable = false) => {
  const units = lot.units ?? [];
  const assigned = units.filter((unit) => unit.status === 'SOLD' && orderKey(unit.soldToOrder) === orderKey(orderId));
  const availableUnits = units.filter((unit) => unit.status === 'AVAILABLE');
  const available = includeExcessAvailable ? availableUnits : availableUnits.slice(0, fulfillmentAvailableUnitCapacity(lot));
  return [...assigned, ...available];
};

export function OrderFulfillmentPanel({ order, lots, onChanged, advancedTools = false }: { advancedTools?: boolean; order: AdminOrder; lots: InventoryLot[]; onChanged: () => Promise<void> }) {
  const completed = order.fulfillmentStatus === 'COMPLETED' || ['Enviado', 'Entregue'].includes(order.status);
  const items = useMemo(() => orderItems(order), [order]);
  const packages = order.packages ?? [];
  const [scanned, setScanned] = useState<ScannedUnit[]>([]);
  const [current, setCurrent] = useState('');
  const [tracking, setTracking] = useState(order.trackingNumber ?? '');
  const [packageTrackings, setPackageTrackings] = useState<string[]>(() => packages.map((pkg) => pkg.trackingNumber ?? ''));
  const [busy, setBusy] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const inventoryItems = useMemo(() => items.filter((item) => item.isCustom !== true), [items]);
  const totalNeeded = useMemo(() => inventoryItems.reduce((sum, item) => sum + Math.max(0, Number(item.quantity ?? 0)), 0), [inventoryItems]);
  const isPickup = order.shippingInfo?.deliveryMethod === 'Pickup' || order.status === 'Levantamento em Loja';
  const automaticallyAssigned = !completed && order.stockDeducted === true && !order.preorder && !order.afterSalesCount;
  const releaseAutomatic = async () => {
    if (busy || !window.confirm('Libertar a escolha automática dos S/N desta encomenda? A quantidade mantém-se reservada; o estado e os pagamentos não mudam.')) return;
    setBusy(true); setError(null); setMessage(null);
    try { await releasePendingOrderSerials(order.id); await onChanged(); setScanned([]); setMessage('Quantidade reservada. Escolha agora os S/N das unidades que vai realmente preparar.'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível libertar os S/N.'); }
    finally { setBusy(false); }
  };

  useEffect(() => {
    setScanned([]); setCorrecting(false); setCurrent(''); setTracking(order.trackingNumber ?? ''); setPackageTrackings((order.packages ?? []).map((pkg) => pkg.trackingNumber ?? '')); setError(null); setMessage(null);
  }, [order.id, order.trackingNumber, order.packages]);

  const beginCorrection = () => {
    const assigned = items.flatMap((item, itemIndex) => {
      if (item.isCustom === true) return [];
      const codes = item.serialNumbers?.length ? item.serialNumbers : item.unitIds ?? [];
      return codes.flatMap((code) => {
        const matches = matchingLotsForItem(lots, item).flatMap((lot) => (lot.units ?? [])
          .filter((unit) => unitMatchesCode(unit, code) && unit.status === 'SOLD' && orderKey(unit.soldToOrder) === orderKey(order.id))
          .map((unit) => ({ lot, unit })));
        if (matches.length !== 1) return [];
        const { lot, unit } = matches[0];
        return [{ serial: displayUnitCode(unit), itemIndex, lotId: lot.id, unitId: stableUnitId(unit) }];
      });
    });
    if (assigned.length !== totalNeeded) {
      setError('Não foi possível reconstruir todos os S/N desta encomenda. Atualize a dashboard e confirme o rasto das vendas antes de corrigir.');
      return;
    }
    setScanned(assigned);
    setCorrecting(true);
    setError(null);
    setMessage(null);
  };

  const addSerial = (raw: string, preferredItemIndex?: number) => {
    const serial = normalizeUnitCode(raw);
    setError(null); setMessage(null);
    if (!serial) return;
    const matches = lots.flatMap((lot) => selectableUnitsInLot(lot, order.id, correcting).filter((unit) => unitMatchesCode(unit, serial)).map((unit) => ({ lot, unit })));
    if (!matches.length) {
      const blocked = lots.flatMap(l => l.units ?? []).find(u => unitMatchesCode(u, serial));
      setError(blocked?.soldToOrder ? `O S/N ${serial} está associado à encomenda #${orderKey(blocked.soldToOrder)}. Se ainda não foi preparada, abra essa encomenda e use “Libertar escolha automática de S/N”.` : blocked ? `O S/N ${serial} não está disponível. Verifique o estado da unidade e do lote.` : `O S/N ${serial} não existe no inventário.`);
      return;
    }
    if (matches.length > 1) { setError(`O S/N ${serial} aparece em mais do que um lote.`); return; }
    const { lot, unit } = matches[0];
    const unitId = stableUnitId(unit);
    const displayedSerial = displayUnitCode(unit);
    if (scanned.some((entry) => entry.lotId === lot.id && entry.unitId === unitId)) { setError(`O S/N ${displayedSerial || serial} já foi lido.`); return; }
    const belongsToOrder = unit.status === 'SOLD' && orderKey(unit.soldToOrder) === orderKey(order.id);
    if (unit.status !== 'AVAILABLE' && !belongsToOrder) { setError(`O S/N ${serial} não está disponível para esta encomenda.`); return; }
    const canAssignToItem = (item: AdminOrderItem, index: number) => item.isCustom !== true && matchingLotsForItem(lots, item).some((candidate) => candidate.id === lot.id)
      && scanned.filter((entry) => entry.itemIndex === index).length < Number(item.quantity ?? 0);
    let itemIndex = -1;
    if (preferredItemIndex !== undefined) {
      const preferredItem = items[preferredItemIndex];
      if (preferredItem && canAssignToItem(preferredItem, preferredItemIndex)) itemIndex = preferredItemIndex;
    }
    if (itemIndex < 0) itemIndex = items.findIndex(canAssignToItem);
    if (itemIndex < 0) { setError(`O S/N ${serial} não corresponde a nenhum artigo que falta validar.`); return; }
    setScanned((previous) => [...previous, { serial: displayedSerial || serial, itemIndex, lotId: lot.id, unitId }]);
    setCurrent('');
    window.setTimeout(() => inputRef.current?.focus(), 0);
  };

  const selectableUnitsForItem = (item: AdminOrderItem, itemIndex: number): SelectableUnit[] => {
    const selectedUnits = new Set(scanned.map((entry) => `${entry.lotId}:${entry.unitId}`));
    const candidates = matchingLotsForItem(lots, item).flatMap((lot) => {
      return selectableUnitsInLot(lot, order.id, correcting).flatMap((unit) => {
        const serial = displayUnitCode(unit);
        const unitId = stableUnitId(unit);
        const assignedToOrder = unit.status === 'SOLD' && orderKey(unit.soldToOrder) === orderKey(order.id);
        if (!serial || !unitId || selectedUnits.has(`${lot.id}:${unitId}`) || (unit.status !== 'AVAILABLE' && !assignedToOrder)) return [];
        return [{ serial, lotId: lot.id, unitId, assignedToOrder, generatedInternal: isGeneratedInternalUnit(unit) }];
      });
    }).sort((left, right) => Number(right.assignedToOrder) - Number(left.assignedToOrder) || left.serial.localeCompare(right.serial, 'pt'));
    const remainingForItem = Math.max(0, Number(item.quantity ?? 0) - scanned.filter((entry) => entry.itemIndex === itemIndex).length);
    let generatedShown = 0;
    return candidates.filter((unit) => {
      if (!unit.generatedInternal || unit.assignedToOrder) return true;
      generatedShown += 1;
      return generatedShown <= remainingForItem;
    });
  };

  const submit = async () => {
    if (scanned.length !== totalNeeded) { setError(`Ainda falta validar ${totalNeeded - scanned.length} unidade(s).`); return; }
    if (!window.confirm(correcting ? 'Guardar a troca dos S/N? Os identificadores retirados voltam a ficar disponíveis e os novos ficam associados a esta encomenda.' : isPickup ? 'Confirmar a entrega destas unidades ao cliente?' : 'Expedir estas unidades e marcar a encomenda como enviada?')) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      const selections = scanned.map((entry) => ({ serialNumber: entry.serial, itemIndex: entry.itemIndex }));
      if (correcting) await correctFulfillmentSerials(order.id, selections);
      else await fulfillOrder(order.id, selections, tracking, packages.length ? packageTrackings : undefined);
      setMessage(correcting ? 'S/N corrigidos. O inventário, o custo e o histórico foram atualizados.' : isPickup ? 'Levantamento concluído e S/N registados.' : 'Encomenda expedida, S/N e rastreio registados.');
      await onChanged();
      if (correcting) setCorrecting(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível concluir a expedição.');
    } finally { setBusy(false); }
  };

  const registeredSerials = Math.max((order.serialNumbersUsed ?? []).length, inventoryItems.reduce((sum, item) => sum + (item.serialNumbers?.length ?? 0), 0));
if (completed && !correcting) return <section className="fulfillment-complete"><CheckCircle2 /><div><strong>{isPickup ? 'Entrega validada' : 'Expedição concluída'}</strong><p>{totalNeeded ? `${registeredSerials} S/N registado(s)` : 'Artigo por pedido registado sem movimento de stock'}{order.trackingNumber ? ` · Rastreio ${order.trackingNumber}` : ''}</p></div>{totalNeeded > 0 && <AdvancedToolsDisclosure initiallyOpen={advancedTools} description="Corrigir um S/N registado por engano, sem criar uma nova venda."><button type="button" className="secondary-button" onClick={beginCorrection} disabled={!adminMutationsAvailable || Boolean(order.afterSalesCount)} title={order.afterSalesCount ? 'Use Devoluções e trocas para gerir os S/N desta encomenda.' : undefined}>Corrigir S/N</button></AdvancedToolsDisclosure>}{error && <p className="form-error">{error}</p>}</section>;

  return <div className="fulfillment-panel">
    <header><span><PackageCheck /></span><div><strong>{correcting ? 'Corrigir S/N expedidos' : isPickup ? 'Validar levantamento' : 'Preparar e expedir'}</strong><p>{correcting ? 'Retire apenas o S/N incorreto e escolha o que foi realmente enviado. A quantidade vendida não muda.' : totalNeeded ? 'Leia o S/N da unidade que colocou na embalagem. Só fica associado ao confirmar a entrega ou expedição.' : 'Este pedido contém apenas artigos por pedido e não necessita de S/N.'}</p></div><b>{scanned.length}/{totalNeeded}</b></header>
    {automaticallyAssigned && <AdvancedToolsDisclosure initiallyOpen={advancedTools} description="Libertar S/N escolhidos automaticamente numa encomenda antiga."><div className="form-notice"><p>Esta encomenda antiga pode ter S/N escolhidos automaticamente. Pode libertar essa escolha sem libertar a quantidade reservada.</p><button type="button" className="table-action" disabled={busy || !adminMutationsAvailable} onClick={() => void releaseAutomatic()}>Libertar escolha automática de S/N</button></div></AdvancedToolsDisclosure>}
    <div className="fulfillment-progress"><i style={{ width: `${totalNeeded ? Math.min(100, scanned.length / totalNeeded * 100) : 0}%` }} /></div>
    {totalNeeded > 0 && <form className="serial-entry" onSubmit={(event) => { event.preventDefault(); addSerial(current); }}>
      <label><Barcode /> S/N da unidade<input ref={inputRef} value={current} onChange={(event) => setCurrent(event.target.value)} disabled={busy || !adminMutationsAvailable} placeholder="Leia ou escreva o S/N e carregue Enter" autoComplete="off" /></label>
      <button type="submit" disabled={busy || !adminMutationsAvailable || !current.trim()}>Adicionar</button>
    </form>}
    <div className="fulfillment-items">{items.map((item, index) => {
      if (item.isCustom === true) return <article className="fulfillment-custom-item" key={`custom:${item.name}:${index}`}><div className="fulfillment-item-heading"><strong>{item.quantity ?? 0}× {item.name ?? 'Artigo por pedido'}</strong><small>{item.selectedVariant || 'Artigo fora do catálogo'} · não requer S/N nem altera o stock da loja</small></div></article>;
      const entries = scanned.filter((entry) => entry.itemIndex === index);
      const selectableUnits = selectableUnitsForItem(item, index);
      const itemComplete = entries.length >= Number(item.quantity ?? 0);
      const packageIndex = packages.length ? packages.findIndex((pkg) => (pkg.items ?? []).includes(item)) : -1;
      return <article key={`${item.productId}:${item.selectedVariant}:${index}`}>
        <div className="fulfillment-item-heading"><strong>{item.quantity ?? 0}× {item.name ?? `Produto ${item.productId}`}</strong><small>{packageIndex >= 0 ? `Volume ${packageIndex + 1} · ` : ''}{orderItemOptionLabel(item)} · {entries.length}/{item.quantity ?? 0} validados</small></div>
        <label className="fulfillment-unit-picker">
          <span>Selecionar S/N para expedição</span>
          <select value="" disabled={busy || !adminMutationsAvailable || itemComplete || !selectableUnits.length} onChange={(event) => addSerial(event.target.value, index)}>
            <option value="">{itemComplete ? 'Todas as unidades validadas' : selectableUnits.length ? 'Escolher uma unidade…' : 'Sem S/N disponíveis'}</option>
            {selectableUnits.map((unit) => <option key={`${unit.lotId}:${unit.unitId}`} value={unit.serial}>{unit.serial}{unit.assignedToOrder ? ' · afeto a esta encomenda' : unit.generatedInternal ? ' · etiqueta interna' : ''}</option>)}
          </select>
        </label>
        <div className="fulfillment-serials">{entries.map((entry) => <span key={`${entry.lotId}:${entry.unitId}`}>{entry.serial}<button type="button" onClick={() => setScanned((previous) => previous.filter((unit) => unit.lotId !== entry.lotId || unit.unitId !== entry.unitId))} aria-label={`Remover ${entry.serial}`}><Trash2 /></button></span>)}</div>
      </article>;
    })}</div>
    {!correcting && !isPickup && (packages.length ? packages.map((pkg, index) => <label className="fulfillment-tracking" key={pkg.id || index}><Truck /> Rastreio do volume {index + 1}<input value={packageTrackings[index] ?? ''} onChange={(event) => setPackageTrackings((previous) => previous.map((value, itemIndex) => itemIndex === index ? event.target.value : value))} disabled={busy} placeholder="Opcional — pode adicionar agora" /></label>) : <label className="fulfillment-tracking"><Truck /> Número de rastreio <input value={tracking} onChange={(event) => setTracking(event.target.value)} disabled={busy} placeholder="Opcional — pode adicionar agora" /></label>)}
    {error && <p className="form-error">{error}</p>}{message && <p className="form-success">{message}</p>}
    <div className="fulfillment-footer-actions">{correcting && <button className="fulfillment-cancel" type="button" onClick={() => { setCorrecting(false); setScanned([]); setError(null); }} disabled={busy}>Cancelar correção</button>}<button className="fulfillment-submit" onClick={() => void submit()} disabled={busy || !adminMutationsAvailable || scanned.length !== totalNeeded}><PackageCheck /> {busy ? 'A processar…' : correcting ? 'Guardar correção dos S/N' : isPickup ? 'Confirmar entrega' : 'Expedir e marcar como enviado'}</button></div>
  </div>;
}
