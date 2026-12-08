import { useState } from 'react';
import { X, Plus, Minus, Trash2, Search, Package, Check } from 'lucide-react';
import type { Order, Product } from '../types';
import { addOrderItems } from '../services/api';
import { effectiveProductPrice } from '../src/domain/productPricing';
import { productSaleIsBlocked } from '../src/domain/productAvailability';

const euro = (n: number) => n.toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });
const searchable = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-PT');
const additionLimit = (product: Product | undefined, order: Order, selectedVariant: string) => {
  if (!product || product.isFreebie || productSaleIsBlocked(product)) return 0;
  const variant = product.variants?.find(v => v.name === selectedVariant);
  if (product.variants?.length && !variant) return 0;
  const originalQuantity = order.items.reduce((sum, i) => sum + (typeof i !== 'string' && i.productId === product.id && (i.selectedVariant || '') === selectedVariant ? i.quantity : 0), 0);
  const limit = Math.min(20 - originalQuantity, Number(variant?.stock ?? product.stock), Number(product.maxQuantityPerOrder || 20) - originalQuantity);
  return Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 0;
};
function ProductPhoto({ image, name }: { image?: string; name: string }) {
  const [failed, setFailed] = useState(false);
  return image && !failed ? <img src={image} alt={name} loading="lazy" onError={() => setFailed(true)} className="h-full w-full object-contain" /> : <Package className="h-9 w-9 text-slate-400" aria-label="Sem fotografia" />;
}

function ProductChoice({ product, items, order, disabled, onAdd }: { product: Product; items: Array<{ productId: number; selectedVariant: string; quantity: number }>; order: Order; disabled: boolean; onAdd: (productId: number, selectedVariant: string) => void }) {
  const variants = product.variants || [];
  const available = variants.filter(v => Number(v.stock) > 0);
  const [chosen, setChosen] = useState(available.length === 1 ? available[0].name : '');
  const variant = variants.find(v => v.name === chosen);
  const selectedVariant = variant?.name || '';
  const quantity = items.find(i => i.productId === product.id && i.selectedVariant === selectedVariant)?.quantity || 0;
  const stock = Number(variant?.stock ?? product.stock);
  const limit = additionLimit(product, order, selectedVariant);
  const ready = !variants.length || !!variant;
  const price = variant?.price ?? effectiveProductPrice(product);
  return <article aria-label={product.name} className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800/60">
    <div className="flex items-start gap-3">
      <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl bg-slate-50 p-2"><ProductPhoto key={variant?.image || product.image || 'none'} image={variant?.image || product.image} name={product.name}/></div>
      <div className="min-w-0 flex-1"><small className="text-xs text-slate-500 dark:text-slate-400">{product.category}</small><h3 className="break-words text-sm font-bold leading-snug">{product.name}</h3><p className="mt-2 text-lg font-bold text-orange-600 dark:text-orange-400">{variants.length > 1 && !variant ? 'Desde ' : ''}{euro(price)}</p><p className="text-xs text-emerald-700 dark:text-emerald-400">{ready ? `${stock} em stock` : 'Escolha uma versão'}</p></div>
    </div>
    {variants.length > 0 && <fieldset className="mt-3"><legend className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">Versão / cor</legend><div className="flex flex-wrap gap-2">{variants.map(v => <button key={v.name} type="button" aria-pressed={chosen === v.name} disabled={disabled || Number(v.stock) <= 0} onClick={() => setChosen(v.name)} className={`rounded-lg border px-3 py-2 text-left text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${chosen === v.name ? 'border-orange-500 bg-orange-50 text-orange-800 dark:bg-orange-950 dark:text-orange-200' : 'border-slate-200 hover:border-orange-400 dark:border-slate-600'}`}>{v.name}{Number(v.stock) <= 0 ? ' · Esgotado' : ''}</button>)}</div></fieldset>}
    <button type="button" disabled={disabled || !ready || quantity >= limit || (items.length >= 20 && quantity === 0)} onClick={() => onAdd(product.id, selectedVariant)} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-orange-500 px-3 py-3 text-sm font-bold text-white hover:bg-orange-600 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 dark:disabled:bg-slate-700 dark:disabled:text-slate-400">
      {quantity > 0 ? <Check size={16}/> : <Plus size={16}/>} {!ready ? 'Escolha a versão acima' : quantity >= limit ? 'Limite da encomenda atingido' : quantity ? `Acrescentar mais · ${quantity} na seleção` : 'Acrescentar à encomenda'}
    </button>
  </article>;
}

export default function OrderAmendmentModal({ order, products, onClose }: { order: Order; products: Product[]; onClose: () => void }) {
  const [requestId] = useState(() => crypto.randomUUID());
  const [items, setItems] = useState<Array<{ productId: number; selectedVariant: string; quantity: number }>>([]);
  const [search, setSearch] = useState('');
  const [preview, setPreview] = useState<any>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [success, setSuccess] = useState('');
  const [noticeFailed, setNoticeFailed] = useState(false);
  const availableProducts = products.filter(p => !p.isFreebie && !productSaleIsBlocked(p) && (!p.variants?.length || p.variants.some(v => Number(v.stock) > 0)));
  const visibleProducts = availableProducts.filter(p => searchable([p.name, p.category, ...(p.variants || []).map(v => v.name)].join(' ')).includes(searchable(search.trim())));
  const addedQuantity = items.reduce((sum, i) => sum + i.quantity, 0);
  const add = (productId: number, selectedVariant: string) => {
    if (busy) return;
    const limit = additionLimit(products.find(p => p.id === productId), order, selectedVariant);
    setItems(previous => {
      const existing = previous.findIndex(i => i.productId === productId && i.selectedVariant === selectedVariant);
      if (limit <= 0 || (existing < 0 && previous.length >= 20)) return previous;
      return existing >= 0 ? previous.map((i, index) => index === existing ? { ...i, quantity: Math.min(limit, i.quantity + 1) } : i) : [...previous, { productId, selectedVariant, quantity: 1 }];
    });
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
    <div className="flex max-h-[94dvh] w-full max-w-4xl flex-col rounded-2xl bg-white text-gray-900 shadow-xl dark:bg-slate-900 dark:text-white">
      <header className="flex shrink-0 items-center justify-between border-b border-gray-200 p-5 dark:border-slate-700"><div><small>#{order.id}</small><h2 id="amend-title" className="text-xl font-bold">Adicionar à encomenda</h2></div><button disabled={busy} onClick={onClose} aria-label="Fechar"><X /></button></header>
      <div className="min-h-0 overflow-y-auto space-y-4 p-4 sm:p-5">
        {success ? <p role="status" className="rounded-xl bg-green-50 p-4 text-green-800 dark:bg-green-950 dark:text-green-200">{success}</p> : <>
          <p>Os artigos originais e os seus preços mantêm-se. Pode acrescentar produtos antes da preparação do envio. Para retirar ou trocar artigos, contacte a loja.</p>
          <details className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800"><summary className="cursor-pointer text-sm font-semibold">Ver artigos já incluídos · {euro(order.total)}</summary><div className="mt-3 space-y-2">{order.items.map((i, index) => typeof i === 'string' ? null : <p key={index} className="text-sm">{i.quantity}× {i.name} {i.selectedVariant} · {euro(i.price * i.quantity)}</p>)}</div></details>
          {!preview ? <>
            {items.length > 0 && <section aria-label="Artigos a acrescentar" className="space-y-3 rounded-xl border border-orange-200 bg-orange-50 p-3 dark:border-orange-900 dark:bg-orange-950/20"><h3 className="text-sm font-bold">A acrescentar · {addedQuantity} artigo(s)</h3>{items.map((i, index) => {
              const product = products.find(p => p.id === i.productId);
              const variant = product?.variants?.find(v => v.name === i.selectedVariant);
              return <div key={`${i.productId}:${i.selectedVariant}`} className="flex items-center gap-2 rounded-xl bg-white p-2 dark:bg-slate-800"><div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-slate-50 p-1"><ProductPhoto image={variant?.image || product?.image} name={product?.name || 'Produto'}/></div><div className="min-w-0 flex-1"><p className="break-words text-sm font-semibold">{product?.name}</p><small className="text-slate-500 dark:text-slate-400">{i.selectedVariant}</small><div className="mt-1 flex items-center gap-3"><button disabled={busy} aria-label={`Diminuir quantidade de ${product?.name} ${i.selectedVariant}`} onClick={() => setItems(items.flatMap((item, n) => n !== index ? [item] : item.quantity > 1 ? [{ ...item, quantity: item.quantity - 1 }] : []))} className="rounded-lg border p-2 dark:border-slate-600"><Minus size={14}/></button><span aria-label={`Quantidade de ${product?.name} ${i.selectedVariant}`} className="text-sm font-bold">{i.quantity}</span><button type="button" disabled={busy || i.quantity >= additionLimit(product, order, i.selectedVariant)} aria-label={`Aumentar quantidade de ${product?.name} ${i.selectedVariant}`} title={i.quantity >= additionLimit(product, order, i.selectedVariant) ? 'Limite de stock ou da encomenda atingido' : 'Aumentar quantidade'} onClick={() => add(i.productId, i.selectedVariant)} className="rounded-lg border p-2 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-600"><Plus size={14}/></button><button disabled={busy} aria-label={`Retirar ${product?.name} ${i.selectedVariant}`} onClick={() => setItems(items.filter((_, n) => n !== index))} className="p-2 text-red-600 dark:text-red-400"><Trash2 size={16}/></button></div></div></div>;
            })}</section>}
            <div className="sticky -top-4 z-10 bg-white py-3 dark:bg-slate-900"><label htmlFor="amend-search" className="sr-only">Pesquisar produtos</label><div className="flex items-center gap-2 rounded-xl border border-slate-300 px-3 dark:border-slate-600 dark:bg-slate-800"><Search size={18} className="shrink-0 text-slate-400"/><input id="amend-search" type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Pesquisar produto, cor ou versão…" className="min-w-0 flex-1 bg-transparent py-3 text-sm outline-none"/>{search && <button aria-label="Limpar pesquisa" onClick={() => setSearch('')} className="p-1"><X size={16}/></button>}</div><p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{visibleProducts.length} {visibleProducts.length === 1 ? 'produto disponível' : 'produtos disponíveis'} · Escolha a versão e acrescente.</p></div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{visibleProducts.map(product => <ProductChoice key={product.id} product={product} items={items} order={order} disabled={busy} onAdd={add}/>)}</div>
            {!visibleProducts.length && <p className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500 dark:bg-slate-800 dark:text-slate-300">Não encontramos produtos disponíveis para esta pesquisa. Experimente outro nome ou cor.</p>}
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
      <footer className="shrink-0 border-t p-4 dark:border-slate-700">{!success && !preview && <p className="mb-2 text-center text-xs text-slate-500 dark:text-slate-400">{addedQuantity ? `${addedQuantity} artigo(s) selecionado(s). Confirme o total no próximo passo.` : 'Acrescente os produtos que pretende incluir.'}</p>}<button disabled={busy || (!success && !items.length)} onClick={() => success ? onClose() : void submit(!!preview)} className="w-full rounded-xl bg-orange-500 p-4 font-bold text-white disabled:opacity-50">{busy ? 'A verificar…' : success ? 'Concluído' : preview ? 'Finalizar alteração e avisar a loja' : 'Rever alteração'}</button></footer>
    </div>
  </div>;
}
