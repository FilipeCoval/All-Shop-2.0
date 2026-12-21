import {useState,useMemo} from 'react';
import {catalogChoices,catalogCost,recentShippingCost,evaluateCatalogMargin,type MarginCatalog,type CatalogDiscount} from '../../domain/catalogMargin';
import type {LoyaltySettings} from '../../domain/loyaltyPreview';
const money=(n:number)=>new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'}).format(n/100);
export function useCatalogMargin(catalog:MarginCatalog|undefined,discount:CatalogDiscount,settings:LoyaltySettings){
 const [search,setSearch]=useState(''),[selected,setSelected]=useState(''),[quantity,setQuantity]=useState(1),[lotId,setLotId]=useState(''),[delivery,setDelivery]=useState<'Shipping'|'Pickup'>('Shipping'),[shippingOverride,setShippingOverride]=useState<string|null>(null);
 const choices=useMemo(()=>catalogChoices(catalog?.products??[]),[catalog?.products]);
 const choice=choices.find(c=>c.key===selected);
 const cost=choice?catalogCost(choice,catalog?.lots??[],quantity,lotId):null;
 const recent=choice?recentShippingCost(choice,quantity,catalog?.orders??[]):null;
 const shippingValue=shippingOverride??(recent?String(recent.cost/100):'');
 const shippingCents=delivery==='Pickup'?0:shippingValue.trim()?Math.round(Number(shippingValue.replace(',','.'))*100):NaN;
 let evaluation:ReturnType<typeof evaluateCatalogMargin>|null=null;
 if(cost&&!cost.error&&cost.subtotal!==undefined&&Number.isSafeInteger(shippingCents)&&shippingCents>=0){
   try{evaluation=evaluateCatalogMargin({subtotal:cost.subtotal,productCost:cost.productCost},discount,delivery,shippingCents,settings)}catch{/* invalid input */}
 }
 const filter=search.trim().toLocaleLowerCase('pt');
 const filtered=choices.filter(c=>c.key===selected||!filter||(c.name+' '+(c.variant??'')+' '+c.category).toLocaleLowerCase('pt').includes(filter));
 const key=JSON.stringify([selected,quantity,lotId,delivery,shippingCents,discount,evaluation?.after.net,settings.minMarginRate]);
 return {catalog,search,setSearch,selected,changeChoice:(key:string)=>{setSelected(key);setLotId('');setShippingOverride(null)},filtered,choice,cost,quantity,changeQuantity:(n:number)=>{setQuantity(n);setShippingOverride(null)},lotId,setLotId,delivery,setDelivery,shippingValue,setShippingOverride,recent,evaluation,key};
}
export function CatalogMarginFields({model:m}:{model:ReturnType<typeof useCatalogMargin>}){
 return <div className="lp-catalog-margin">
 <p className="lp-note">Preço e custo são obtidos do catálogo e dos lotes reais, apenas para leitura. Nenhuma seleção altera o stock ou o preço da loja.</p>
 {!m.catalog?<p className="lp-muted">A carregar o catálogo protegido da administração…</p>:!m.filtered.length&&!m.search?<p className="lp-error">O catálogo não tem produtos com preço registado.</p>:<div className="lp-field-grid">
 <label className="lp-field"><span>Pesquisar produto</span><input value={m.search} onChange={e=>m.setSearch(e.target.value)} placeholder="Nome, variante ou categoria"/></label>
 <label className="lp-field"><span>Produto / variante</span><select value={m.selected} onChange={e=>m.changeChoice(e.target.value)}><option value="">Selecionar produto…</option>{m.filtered.map(c=><option key={c.key} value={c.key}>{c.name}{c.variant?' · '+c.variant:''} — {money(c.unitPrice)}</option>)}</select></label></div>}
 {m.choice&&<><div className="lp-field-grid"><label className="lp-field"><span>Quantidade</span><input type="number" min={1} step={1} value={m.quantity} onChange={e=>m.changeQuantity(Number(e.target.value))}/></label><label className="lp-field"><span>Lote / custo de aquisição</span><select value={m.lotId} onChange={e=>m.setLotId(e.target.value)}><option value="">Automático · média do stock recebido</option>{m.cost?.options.map(l=><option key={l.id} value={l.id}>{l.supplier??l.name} · {l.date?.slice(0,10)??l.id} · {l.net===null?'Sem custo':money(Math.round(l.net*100))+'/un.'} · {l.quantity>0?l.quantity+' em stock':l.incoming+' em trânsito'}</option>)}</select></label></div>
 {m.cost?.error?<p role="alert" className="lp-error">{m.cost.error}</p>:m.cost&&<><div className="lp-margin-numbers"><div><small>Preço de venda unitário</small><strong>{money(m.choice.unitPrice)}</strong></div><div><small>Venda antes do desconto</small><strong>{money(m.cost.subtotal!)}</strong></div><div><small>Custo de aquisição total</small><strong>{money(m.cost.grossCost!)}</strong></div><div><small>Cashback de fornecedor recebido</small><strong>{money(m.cost.cashback!)}</strong></div><div><small>Custo líquido total</small><strong>{money(m.cost.productCost!)}</strong></div><div><small>Custo líquido unitário</small><strong>{money(m.cost.unitCost!)}</strong></div></div><p className="lp-muted">{m.cost.source} · {m.cost.available} unidade(s) físicas ou em trânsito no lote selecionado. {m.cost.minUnit!==m.cost.maxUnit?' Custos dos lotes entre '+money(m.cost.minUnit!)+' e '+money(m.cost.maxUnit!)+'/un.; seleciona um lote para avaliar o custo exato.':''} Cashback ainda pendente não é deduzido.</p></>}
 <div className="lp-field-grid"><label className="lp-field"><span>Método de entrega</span><select value={m.delivery} onChange={e=>m.setDelivery(e.target.value as 'Shipping'|'Pickup')}><option value="Shipping">Envio nacional</option><option value="Pickup">Levantamento em loja</option></select></label>{m.delivery==='Shipping'&&<label className="lp-field"><span>Custo previsto de envio (€)</span><input type="number" min={0} step=".01" value={m.shippingValue} placeholder="Indica o custo da transportadora" onChange={e=>m.setShippingOverride(e.target.value)}/><small>{m.recent?'Último valor registado para uma encomenda igual: '+money(m.recent.cost)+' · '+(m.recent.date?.slice(0,10)??'data não disponível')+'. Confirma se permanece aplicável.':'Sem envio anterior comparável com custo registado. Indica o teu custo previsto.'}</small></label>}</div>
 {m.evaluation&&<div className="lp-margin-numbers"><div><small>Portes ao cliente · antes</small><strong>{money(m.evaluation.beforeShipping)}</strong></div><div><small>Portes ao cliente · após desconto</small><strong>{money(m.evaluation.shippingPaid)}</strong></div><div><small>Contribuição após AllCoins · sem desconto</small><strong>{money(m.evaluation.before.net)}</strong></div><div><small>Impacto do desconto na contribuição</small><strong className={m.evaluation.impact<0?'negative':'positive'}>{m.evaluation.impact>0?'+':''}{money(m.evaluation.impact)}</strong></div></div>}
 </>}
 </div>
}
