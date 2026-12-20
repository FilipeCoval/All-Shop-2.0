import React, { useEffect, useId, useRef, useState } from 'react';
import { AlertCircle, Check, Loader2, MapPin } from 'lucide-react';
import type { UserCheckoutInfo } from '../types';
import {
  formatPostalCode, isPostalCode, lookupPostalAddress, matchesLocality, matchesStreet, suggestStreets,
  type PostalLookupResult,
} from '../src/domain/postalAddress';

type AddressFields = Pick<UserCheckoutInfo, 'zip' | 'city' | 'street' | 'doorNumber' | 'addressExtra'>;

const inputClass = 'w-full min-w-0 p-3 border border-gray-200 dark:border-slate-700 rounded-xl dark:bg-slate-800 dark:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary';
const labelClass = 'block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1';

export default function CheckoutAddressFields({ value, onChange }: {
  value: AddressFields;
  onChange: (patch: Partial<AddressFields>) => void;
}) {
  const id = useId();
  const zip = formatPostalCode(value.zip);
  const [lookup, setLookup] = useState<{ zip: string; result: PostalLookupResult } | null>(null);
  const [retry, setRetry] = useState(0);
  const latest = useRef({ value, onChange });
  latest.current = { value, onChange };
  const lastAutoCity = useRef<string | null>(null);

  useEffect(() => {
    if (!isPostalCode(zip)) {
      setLookup(null);
      return;
    }
    let active = true;
    const controller = new AbortController();
    let timeout: ReturnType<typeof setTimeout> | undefined;
    setLookup(null);
    // A lookup only runs after a complete code, not for each keystroke.
    const debounce = setTimeout(async () => {
      timeout = setTimeout(() => controller.abort(), 6000);
      const result = await lookupPostalAddress(zip, controller.signal);
      if (timeout) clearTimeout(timeout);
      if (!active || formatPostalCode(latest.current.value.zip) !== zip) return;
      setLookup({ zip, result });
      if (result.kind === 'found') {
        const current = latest.current.value.city;
        // Never replace a manually entered/saved locality silently.
        if (!current.trim() || current === lastAutoCity.current) {
          lastAutoCity.current = result.address.locality;
          latest.current.onChange({ city: result.address.locality });
        }
      }
    }, 300);
    return () => {
      active = false;
      clearTimeout(debounce);
      if (timeout) clearTimeout(timeout);
      controller.abort();
    };
  }, [zip, retry]);

  const result = lookup?.zip === zip ? lookup.result : null;
  const address = result?.kind === 'found' ? result.address : null;
  const loading = isPostalCode(zip) && !result;
  const cityMismatch = Boolean(address && value.city.trim() && !matchesLocality(value.city, address));
  const exactStreet = Boolean(address && matchesStreet(value.street, address));
  const suggestions = address && !exactStreet ? suggestStreets(value.street, address) : [];
  const streetMismatch = Boolean(address && address.streets.length && value.street.trim() && !exactStreet && !suggestions.length);

  return (
    <div className="animate-fade-in space-y-3">
      <h4 className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">Morada de Entrega</h4>
      <div>
        <label htmlFor={id + '-zip'} className={labelClass}>Código postal *</label>
        <input id={id + '-zip'} type="text" inputMode="numeric" autoComplete="postal-code"
          placeholder="0000-000" maxLength={8} required className={inputClass} value={zip}
          aria-describedby={id + '-status'} onChange={event => onChange({ zip: formatPostalCode(event.target.value) })} />
        <div id={id + '-status'} role="status" aria-live="polite" className="mt-1.5 text-xs">
          {loading && <p className="flex items-center gap-1.5 text-gray-500 dark:text-gray-400"><Loader2 size={14} className="animate-spin" /> A pesquisar código postal…</p>}
          {address && <p className="flex items-center gap-1.5 text-green-700 dark:text-green-400"><Check size={14} className="shrink-0" /> Código postal encontrado · {address.locality}{address.municipality && address.municipality !== address.locality ? ' · ' + address.municipality : ''}</p>}
          {result?.kind === 'not-found' && <p className="flex items-start gap-1.5 text-amber-800 dark:text-amber-300"><AlertCircle size={14} className="mt-0.5 shrink-0" /> Código postal não encontrado. Confirme se está correto ou preencha manualmente.</p>}
          {result?.kind === 'unavailable' && <div className="text-gray-500 dark:text-gray-400">Não foi possível consultar a morada. Pode preencher manualmente. <button type="button" className="font-bold underline" onClick={() => setRetry(count => count + 1)}>Tentar novamente</button></div>}
        </div>
      </div>
      <div>
        <label htmlFor={id + '-city'} className={labelClass}>Localidade *</label>
        <input id={id + '-city'} type="text" autoComplete="address-level2" placeholder="Localidade"
          required className={inputClass} value={value.city} onChange={event => {
            lastAutoCity.current = null;
            onChange({ city: event.target.value });
          }} />
        {address?.municipality && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Concelho: <span className="font-semibold">{address.municipality}</span></p>}
        {cityMismatch && address && <div className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          A localidade indicada é diferente da encontrada para este código postal.
          <button type="button" className="mt-1 block font-bold underline" onClick={() => {
            lastAutoCity.current = address.locality;
            onChange({ city: address.locality });
          }}>Utilizar {address.locality}</button>
        </div>}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <div className="col-span-2 min-w-0">
          <label htmlFor={id + '-street'} className={labelClass}>Rua *</label>
          <input id={id + '-street'} type="text" autoComplete="address-line1" placeholder="Rua / avenida" required
            className={inputClass} value={value.street} onChange={event => onChange({ street: event.target.value })} />
        </div>
        <div className="min-w-0">
          <label htmlFor={id + '-door'} className={labelClass}>N.º de porta *</label>
          <input id={id + '-door'} type="text" placeholder="N.º porta" required className={inputClass}
            value={value.doorNumber} onChange={event => onChange({ doorNumber: event.target.value })} />
        </div>
      </div>
      {suggestions.length > 0 && <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-slate-700" aria-label="Ruas sugeridas">
        <p className="bg-gray-50 px-3 py-2 text-xs font-bold text-gray-600 dark:bg-slate-800 dark:text-gray-300">Ruas deste código postal</p>
        <div className="max-h-44 overflow-y-auto divide-y divide-gray-100 dark:divide-slate-700">
          {suggestions.slice(0, 12).map(street => <button key={street} type="button"
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-blue-50 focus-visible:bg-blue-50 dark:text-gray-200 dark:hover:bg-slate-800 dark:focus-visible:bg-slate-800"
            onClick={() => onChange({ street })}><MapPin size={14} className="shrink-0 text-gray-400" /><span className="break-words">{street}</span></button>)}
        </div>
        {suggestions.length > 12 && <p className="px-3 py-2 text-xs text-gray-500 dark:text-gray-400">Escreva mais letras da rua para ver os restantes resultados.</p>}
      </div>}
      {streetMismatch && <p className="flex items-start gap-1.5 text-xs text-amber-800 dark:text-amber-300"><AlertCircle size={14} className="mt-0.5 shrink-0" /> A rua não consta das sugestões deste código postal. Confirme a morada; pode mantê-la se estiver correta.</p>}
      <div>
        <label htmlFor={id + '-extra'} className={labelClass}>Andar, bloco, lote (opcional)</label>
        <input id={id + '-extra'} type="text" autoComplete="address-line2" placeholder="Informação adicional" className={inputClass}
          value={value.addressExtra || ''} onChange={event => onChange({ addressExtra: event.target.value })} />
      </div>
    </div>
  );
}
