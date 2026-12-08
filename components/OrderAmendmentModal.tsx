import { useState } from 'react';
import { X, Plus, Trash2 } from 'lucide-react';
import type { Order, Product } from '../types';
import { addOrderItems } from '../services/api';
import { effectiveProductPrice } from '../src/domain/productPricing';
import { productSaleIsBlocked } from '../src/domain/productAvailability';

const euro = (n: number) => n.toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });
export default function OrderAmendmentModal({ order, products, onClose }: { order: Order; products: Product[]; onClose: () => void }) {
  const [requestId] = useState(() => crypto.randomUUID());
  const [items, setItems] = useState<Array<{ productId: number; selectedVariant: string; quantity: number }>>([]);
  const [selection, setSelection] = useState('');
  const [preview, setPreview] = useState<any>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [success, setSuccess] = useState('');
  const [noticeFailed, setNoticeFailed] = useState(false);
  const options = products.filter(p => !p.isFreebie && !productSaleIsBlocked(p)).flatMap(p => p.variants?.length
    ? p.variants.filter(v => Number(v.stock) > 0).map(v => ({ key: `${p.id}:${v.name}`, productId: p.id, selectedVariant: v.name, label: `${p.name} · ${v.name} — ${euro(v.price)}` }))
    : [{ key: String(p.id), productId: p.id, selectedVariant: '', label: `${p.name} — ${euro(effectiveProductPrice(p))}` }]);
  const add = () => {
    const option = options.find(o => o.key === selection);
    if (!option) return;
    const existing = items.findIndex(i => i.productId === option.productId && i.selectedVariant === option.selectedVariant);
    setItems(existing >= 0 ? items.map((i, index) => index === existing ? { ...i, quantity: Math.min(20, i.quantity + 1) } : i) : [...items, { productId: option.productId, selectedVariant: option.selectedVariant, quantity: 1 }]);
    setPreview(null); setError('');
  };
  const submit = async (final: boolean) => {
    setBusy(true); setError('');
    try {
      const result = await addOrderItems({ orderId: order.id, requestId, revision: order.amendmentRevision || 0, items, preview: !final, ...(final ? { expectedTotal: preview.order.total } : {}) });
      if (final) { setNoticeFailed(result.notificationSent === false); setSuccess(`Alteração guardada na encomenda #${order.id}. ${result.notificationSent === false ? 'O aviso automático falhou. Pode tentar enviar o aviso novamente, sem repetir a alteração.' : 'A loja foi avisada da alteração.'}`); }
      else setPreview(result);
    } catch (e: any) { setError(e.message || 'Não foi possível guardar.'); }
    finally { setBusy(false); }
  };
  return <div className="fixed inset-0 z-[160] flex items-center justify-center bg-black/60 p-3" role="dialog" aria-modal="true" aria-labelledby="amend-title">
    <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col rounded-2xl bg-white text-gray-900 shadow-xl dark:bg-slate-900 dark:text-white">
      <header className="flex items-center justify-between border-b border-gray-200 p-5 dark:border-slate-700"><div><small>#{order.id}</small><h2 id="amend-title" className="text-xl font-bold">Adicionar à encomenda</h2></div><button disabled={busy} onClick={onClose} aria-label="Fechar"><X /></button></header>
      <div className="overflow-y-auto space-y-4 p-5">
        {success ? <p role="status" className="rounded-xl bg-green-50 p-4 text-green-800 dark:bg-green-950 dark:text-green-200">{success}</p> : <>
          <p>Os artigos originais e os seus preços mantêm-se. Pode acrescentar produtos antes da preparação do envio. Para retirar ou trocar artigos, contacte a loja.</p>
          <h3 className="font-bold">Já incluído</h3>
          {order.items.map((i, index) => typeof i === 'string' ? null : <p key={index}>{i.quantity}× {i.name} {i.selectedVariant} · {euro(i.price * i.quantity)}</p>)}
          {!preview ? <>
            <label className="block font-bold" htmlFor="amend-product">Escolher produto / versão</label>
            <div className="flex gap-2"><select id="amend-product" value={selection} onChange={e => setSelection(e.target.value)} className="min-w-0 flex-1 rounded-lg border p-3 dark:bg-slate-800"><option value="">Escolha uma opção</option>{options.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}</select><button disabled={!selection || busy || items.length >= 20} onClick={add} aria-label="Acrescentar produto" className="rounded-lg bg-orange-500 p-3 text-white"><Plus /></button></div>
            {items.map((i, index) => <div key={index} className="flex items-center gap-3 rounded-xl border p-3 dark:border-slate-700"><span className="flex-1">{products.find(p => p.id === i.productId)?.name} {i.selectedVariant}</span><input aria-label="Quantidade adicional" type="number" min="1" max="20" value={i.quantity} className="w-16 rounded border p-2 dark:bg-slate-800" onChange={e => setItems(items.map((item, n) => n === index ? { ...item, quantity: Number(e.target.value) } : item))} /><button aria-label="Retirar adição" onClick={() => setItems(items.filter((_, n) => n !== index))}><Trash2 size={18}/></button></div>)}
          </> : <div className="space-y-3 rounded-xl bg-orange-50 p-4 dark:bg-slate-800">
            <h3 className="font-bold">Rever alteração</h3>
            {preview.change.additions.map((i: any, n: number) => <p key={n}>+ {i.quantity}× {i.name} {i.selectedVariant} · {euro(i.price * i.quantity)}</p>)}
            <p>Total anterior: {euro(order.total)}</p><p>Portes atualizados: {euro(preview.change.shippingCost)}</p>
            <p className="font-bold">Novo total: {euro(preview.order.total)}</p>
            <p>Já pago: {euro(preview.change.paidAmount)}</p><p className="font-bold">Por pagar: {euro(preview.change.due)}</p>
            {preview.change.refundDue > 0 && <p>A devolver pela loja: {euro(preview.change.refundDue)} (não é um reembolso automático).</p>}
            <p>O pagamento anterior é preservado. A loja confirma o valor em falta antes da expedição. O desconto original mantém-se, sem novo desconto nos artigos acrescentados.</p>
            <button disabled={busy} className="underline" onClick={() => setPreview(null)}>Voltar à escolha de artigos</button>
          </div>}
        </>}
        {noticeFailed && <button disabled={busy} onClick={() => void submit(true)} className="underline">Tentar enviar o aviso novamente</button>}
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-700 dark:bg-red-950 dark:text-red-200">{error}</p>}
      </div>
      <footer className="border-t p-5 dark:border-slate-700"><button disabled={busy || (!success && !items.length)} onClick={() => success ? onClose() : void submit(!!preview)} className="w-full rounded-xl bg-orange-500 p-4 font-bold text-white disabled:opacity-50">{busy ? 'A verificar…' : success ? 'Concluído' : preview ? 'Finalizar alteração e avisar a loja' : 'Rever alteração'}</button></footer>
    </div>
  </div>;
}
