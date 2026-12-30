import { useMemo, useState } from 'react';
import { campaignProducts, campaignLots, calculateCampaignMargin } from '../../domain/liveCampaignMargin';
import type { AdminSnapshot } from './adminTypes';
import './liveLoyalty.css';

const money = (cents: number) => new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' }).format(cents / 100);
const field = 'rounded-lg border border-slate-400/40 bg-transparent p-2 w-full';
export default function LiveCampaignMargin({ data }: { data: AdminSnapshot }) {
  const products = useMemo(() => campaignProducts(data.products), [data.products]);
  const [search,setSearch]=useState('');
  const [key, setKey] = useState('');
  const [lotId, setLotId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [kind, setKind] = useState<'percent' | 'fixed' | 'shipping'>('percent');
  const [discount, setDiscount] = useState('5');
  const [cap, setCap] = useState('5');
  const [pickup, setPickup] = useState(false);
  const [freight, setFreight] = useState('');
  const [mestreBuyer, setMestreBuyer] = useState(false);
  const [mestreAmbassador, setMestreAmbassador] = useState(false);
  const product = products.find(choice => choice.key === key);
  const options = product ? campaignLots(product, data.lots) : [];
  const result = product ? calculateCampaignMargin(product, data.lots, Number(quantity), lotId, { kind, value: discount.trim() ? Number(discount) : NaN, cap: kind === 'percent' && !cap.trim() ? NaN : Math.round(Number(cap) * 100) }, pickup, freight.trim() ? Math.round(Number(freight) * 100) : null, { mestreBuyer, mestreAmbassador }) : null;
  return <section className="loyalty-live loyalty-margin admin-table-card p-5 space-y-3">
    <h2 className="text-lg font-bold">Simulador de margem — catálogo real</h2>
    <p className="text-sm opacity-75">Compare uma campanha com o preço atual, o custo dos lotes e os portes. Por defeito, sem AllCoins. Selecione um cenário hipotético de 2027 para comparar as recompensas exclusivas de Mestre, sem criar cupões ou modificar preços.</p>
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
      <label className="text-sm">Pesquisar produto<input className={field} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Nome ou variante"/></label><label className="md:col-span-2 text-sm">Produto e variante<select className={field} value={key} onChange={event => { setKey(event.target.value); setLotId(''); }}><option value="">Escolher produto…</option>{products.filter(choice=>choice.key===key||choice.label.toLocaleLowerCase('pt').includes(search.toLocaleLowerCase('pt'))).map(choice => <option key={choice.key} value={choice.key}>{choice.label} — {money(choice.price)}</option>)}</select></label>
      <label className="text-sm">Quantidade<input className={field} type="number" min="1" value={quantity} onChange={event => setQuantity(event.target.value)}/></label>
      <label className="md:col-span-2 text-sm">Lote<select className={field} value={lotId} onChange={event => setLotId(event.target.value)}><option value="">Média ponderada do stock recebido</option>{options.map(({lot,physical,incoming}) => <option key={lot.id} value={lot.id}>{lot.supplierName || lot.name} · {lot.purchaseDate || lot.id} · {physical || incoming} un. {incoming ? '(em trânsito)' : ''}</option>)}</select></label>
      <label className="text-sm">Desconto<select className={field} value={kind} onChange={event => setKind(event.target.value as typeof kind)}><option value="percent">Percentagem</option><option value="fixed">Valor fixo em €</option><option value="shipping">Desconto dos portes em €</option></select></label>
      <label className="text-sm">{kind === 'percent' ? 'Percentagem (%)' : 'Valor (€)'}<input className={field} type="number" min="0" step="0.01" value={discount} onChange={event => setDiscount(event.target.value)}/></label>
      {kind === 'percent' && <label className="text-sm">Desconto máximo (€)<input className={field} type="number" min="0" step="0.01" value={cap} onChange={event => setCap(event.target.value)}/></label>}
      <label className="text-sm">Entrega<select className={field} value={pickup ? 'pickup' : 'shipping'} onChange={event => setPickup(event.target.value === 'pickup')}><option value="shipping">Envio normal</option><option value="pickup">Levantamento</option></select></label>
      {!pickup && <label className="text-sm">Custo previsto da transportadora (€)<input className={field} type="number" min="0" step="0.01" value={freight} onChange={event => setFreight(event.target.value)} placeholder="Indique o valor"/></label>}
    </div>
    <div className="flex flex-wrap gap-4 text-sm">
      <label className="flex items-center gap-2"><input type="checkbox" checked={mestreBuyer} onChange={event => setMestreBuyer(event.target.checked)} /> Simular comprador Mestre (1% pessoal)</label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={mestreAmbassador} onChange={event => setMestreAmbassador(event.target.checked)} /> Simular embaixador Mestre ativo (1% da contribuição)</label>
    </div>
    {result?.error && <p className="text-amber-600 text-sm">{result.error}</p>}
    {result && !result.error && <div className="space-y-3"><p className="text-sm">Aquisição líquida: <strong>{money(result.cost)}</strong> · {result.available} unidades registadas</p><div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{([['Sem desconto', result.before], ['Com desconto', result.after]] as const).map(([title, value]) => <div key={title} className="p-4 rounded-xl border border-slate-400/30"><h3 className="font-bold">{title}</h3><div className="text-sm mt-2">Produtos pagos: {money(value.merchandise)} · Portes: {money(value.paidShipping)}</div><div className="text-sm">Contribuição: {money(value.contribution)} · Recompensas previstas: {money(value.reward)}</div><div className="text-xl font-bold mt-2">{money(value.remaining)} <span className="text-sm font-normal">após recompensas</span></div></div>)}</div>{(result.after.margin === null || result.after.margin < 5) && <p className="text-red-500 font-semibold">Atenção: margem final inferior a 5%.</p>}<p className="text-xs opacity-70">Estimativa para o produto selecionado, não para toda a categoria. Não inclui outras despesas da empresa; não é lucro contabilístico. As recompensas reais dependem da validação da venda.</p></div>}
  </section>;
}
