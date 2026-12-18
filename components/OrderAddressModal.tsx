import { useState } from 'react';
import { MapPin, X } from 'lucide-react';
import type { Order } from '../types';
import { updateOrderShippingAddress } from '../services/api';

export default function OrderAddressModal({ order, onClose }: { order: Order; onClose: () => void }) {
  const [form, setForm] = useState({
    name: order.shippingInfo.name || '', phone: order.shippingInfo.phone || '',
    street: order.shippingInfo.street || '', doorNumber: order.shippingInfo.doorNumber || '',
    addressExtra: order.shippingInfo.addressExtra || '', zip: order.shippingInfo.zip || '', city: order.shippingInfo.city || '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try { await updateOrderShippingAddress(order.id, form); onClose(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível guardar a morada.'); }
    finally { setBusy(false); }
  };
  return <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/65 p-4" role="dialog" aria-modal="true" aria-label="Corrigir morada de envio">
    <form onSubmit={submit} className="w-full max-w-xl rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900 sm:p-7">
      <header className="mb-5 flex items-start justify-between gap-4"><div><h2 className="flex items-center gap-2 text-xl font-bold text-slate-900 dark:text-white"><MapPin size={22} /> Corrigir morada de envio</h2><p className="mt-1 text-sm text-slate-500">Encomenda #{order.id.replace(/^#/, '')} · até à expedição</p></div><button type="button" onClick={onClose} aria-label="Fechar" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><X /></button></header>
      <p className="mb-4 rounded-lg bg-orange-50 p-3 text-sm text-orange-800 dark:bg-orange-950/30 dark:text-orange-200">A alteração só afeta esta encomenda. Se já nos enviou uma morada por mensagem, confirme aqui qual é a correta.</p>
      <div className="grid max-h-[58vh] grid-cols-1 gap-3 overflow-y-auto sm:grid-cols-2">{([
        ['name', 'Nome do destinatário'], ['phone', 'Telemóvel'], ['street', 'Rua / avenida'], ['doorNumber', 'N.º de porta'],
        ['addressExtra', 'Andar, fração ou referência (opcional)'], ['zip', 'Código postal'], ['city', 'Localidade'],
      ] as const).map(([key, label]) => <label key={key} className={`text-sm font-semibold text-slate-700 dark:text-slate-200 ${key === 'street' || key === 'addressExtra' ? 'sm:col-span-2' : ''}`}>{label}<input required={key !== 'addressExtra'} value={form[key]} onChange={(event) => set(key, event.target.value)} placeholder={key === 'zip' ? '0000-000' : undefined} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-orange-500 dark:border-slate-600 dark:bg-slate-800 dark:text-white" /></label>)}</div>
      {error && <p role="alert" className="mt-4 text-sm text-red-600">{error}</p>}
      <div className="mt-5 flex justify-end gap-3"><button type="button" onClick={onClose} className="rounded-lg border px-4 py-2 dark:border-slate-600 dark:text-white">Cancelar</button><button type="submit" disabled={busy} className="rounded-lg bg-orange-600 px-5 py-2 font-bold text-white disabled:opacity-50">{busy ? 'A guardar…' : 'Guardar morada'}</button></div>
    </form>
  </div>;
}
