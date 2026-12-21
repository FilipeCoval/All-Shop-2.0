import {useState} from 'react';
import {Bell,Check,Gift,PackageCheck,Tag,UsersRound,Coins,TrendingUp,Headphones,AlertTriangle,Calculator} from 'lucide-react';
import {type LoyaltyDemo,type LoyaltySettings,type Campaign,type DemoNotification} from '../../domain/loyaltyPreview';
import {marginAssessment,ambassadorPerformance,markDemoNotificationsRead,type MarginScenario} from '../../domain/loyaltyInsights';
type Commit=(update:(d:LoyaltyDemo)=>LoyaltyDemo,message:string)=>void;
const money=(n:number)=>new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'}).format(n/100);
const coins=(n:number)=>new Intl.NumberFormat('pt-PT',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n/100);
const rate=(n:number|null)=>n===null?'—':new Intl.NumberFormat('pt-PT',{maximumFractionDigits:2}).format(n/100)+'%';
type Basket=Pick<MarginScenario,'subtotal'|'productCost'|'shippingPaid'|'shippingCost'>;
export const exampleBasket=():Basket=>({subtotal:5000,productCost:3500,shippingPaid:499,shippingCost:732});
export function calculateCampaignMargin({basket,campaign,settings}:{basket:Basket;campaign:Pick<Campaign,'percent'|'cap'>;settings:LoyaltySettings}){
 try{return marginAssessment({...basket,merchandiseDiscount:Math.min(basket.subtotal,campaign.cap,Math.round(basket.subtotal*campaign.percent/100)),shippingDiscount:0},settings)}catch{return null}
}
export function MarginFields({basket,onChange}:{basket:Basket;onChange:(b:Basket)=>void}){
 const labels:Record<keyof Basket,string>={subtotal:'Preço antes do desconto (€)',productCost:'Custo dos produtos (€)',shippingPaid:'Portes cobrados (€)',shippingCost:'Custo real dos portes (€)'};
 return <div className="lp-field-grid">{(Object.keys(labels) as (keyof Basket)[]).map(k=><label key={k} className="lp-field"><span>{labels[k]}</span><input type="number" step=".01" min={k==='subtotal'?.01:0} max={1000000} value={basket[k]/100} onChange={e=>onChange({...basket,[k]:Math.round(Number(e.target.value)*100)})}/></label>)}</div>
}
export function MarginResult({result,settings,exact=false}:{result:ReturnType<typeof marginAssessment>|null;settings:LoyaltySettings;exact?:boolean}){
 if(!result)return <p className="lp-error">Preenche os valores da simulação de margem.</p>;
 return <div className="lp-margin-result">
 <div className="lp-margin-numbers"><div><small>Desconto total</small><strong>{money(result.discount)}</strong></div><div><small>Venda após desconto (com portes)</small><strong>{money(result.paidTotal)}</strong></div><div><small>Contribuição</small><strong>{money(result.contribution)}</strong></div><div><small>{exact?'AllCoins a atribuir':'Reserva estimada de AllCoins'}</small><strong>{money(result.rewards)}</strong></div><div><small>Contribuição após AllCoins</small><strong className={result.net<0?'negative':'positive'}>{money(result.net)}</strong></div><div><small>Margem final</small><strong>{rate(result.marginRate)}</strong></div></div>
 <div role={result.warning?'alert':'status'} className={'lp-margin-alert '+(result.warning?'warning':'safe')}>{result.warning?<AlertTriangle size={18}/>:<Check size={18}/>}<span>{result.warning?'Atenção: margem abaixo do objetivo de '+rate(settings.minMarginRate)+' ou sem contribuição positiva. Revê o desconto e os custos.':'Margem dentro do objetivo de '+rate(settings.minMarginRate)+' neste cenário.'}</span></div>
 <small className="lp-muted">Margem = contribuição após novos AllCoins / valor pago pelos produtos. Os pontos futuros, outros custos e impostos não estão estimados. {exact?'Valores da encomenda fictícia.':'Estimativa de AllCoins considerando cashback pessoal e comissão direta se elegíveis.'}</small></div>
}
export function CouponMarginSimulator({settings}:{settings:LoyaltySettings}){
 const [basket,setBasket]=useState(exampleBasket);
 const [type,setType]=useState<'percent'|'fixed'|'shipping'>('percent');
 const [value,setValue]=useState(5);
 const [cap,setCap]=useState(500);
 let result:ReturnType<typeof marginAssessment>|null=null;
 try{
   const discount=type==='percent'?Math.min(cap,Math.round(basket.subtotal*value/100)):type==='fixed'?Math.round(value*100):0;
   if(value<0||cap<0||type==='percent'&&value>100)throw Error();
   result=marginAssessment({...basket,merchandiseDiscount:Math.min(basket.subtotal,discount),shippingDiscount:type==='shipping'?Math.min(basket.shippingPaid,Math.round(value*100)):0},settings);
 }catch{/* invalid input */}
 return <details className="lp-benefit-editor lp-margin-simulator"><summary><Calculator size={19}/> Simulador de margem — qualquer cupão ou desconto</summary><p className="lp-muted">Experimenta uma encomenda com os teus próprios custos antes de criares um cupão. Não guarda nem ativa cupões reais.</p><MarginFields basket={basket} onChange={setBasket}/><div className="lp-field-grid"><label className="lp-field"><span>Tipo de desconto</span><select value={type} onChange={e=>setType(e.target.value as typeof type)}><option value="percent">Percentagem</option><option value="fixed">Valor fixo em produtos</option><option value="shipping">Desconto nos portes (€)</option></select></label><label className="lp-field"><span>{type==='percent'?'Desconto (%)':'Valor de desconto (€)'}</span><input type="number" min={0} step=".01" max={type==='percent'?100:1000000} value={value} onChange={e=>setValue(Number(e.target.value))}/></label>{type==='percent'&&<label className="lp-field"><span>Limite do desconto (€)</span><input type="number" step=".01" min={0} value={cap/100} onChange={e=>setCap(Math.round(Number(e.target.value)*100))}/></label>}</div><MarginResult result={result} settings={settings}/></details>
}
const notificationIcons:Record<DemoNotification['kind'],typeof Bell>={level:TrendingUp,campaign:Tag,coins:Coins,referral:UsersRound,preorder:PackageCheck,support:Headphones};
export function ClientNotifications({demo,customerId,commit}:{demo:LoyaltyDemo;customerId:string;commit:Commit}){
 const items=(demo.notifications??[]).filter(n=>n.customerId===customerId);
 const unread=items.filter(n=>!n.read).length;
 const [expanded,setExpanded]=useState(false);
 const visible=expanded?items:items.slice(0,3);
 return <section className="lp-card lp-notifications"><div className="lp-section-title"><div><h2><Bell size={19}/> Notificações {unread>0&&<span className="lp-notification-count">{unread}</span>}</h2><p>Novidades da tua conta e benefícios de teste.</p></div>{unread>0&&<button className="lp-btn secondary small" onClick={()=>commit(d=>markDemoNotificationsRead(d,customerId),'Notificações marcadas como lidas.')}>Marcar todas como lidas</button>}</div>{!items.length?<p className="lp-muted">Ainda não tens notificações. As novas vantagens, recompensas e respostas aparecerão aqui.</p>:<div className="lp-notification-list">{visible.map(n=>{const Icon=notificationIcons[n.kind];return <article key={n.id} className={'lp-notification '+(!n.read?'unread':'')}><div className="lp-round-icon blue"><Icon size={18}/></div><div><strong>{n.title}</strong><p>{n.message}</p><small>Dia {n.day} · {n.read?'Lida':'Nova'}</small></div></article>})}</div>}{items.length>3&&<button className="lp-btn secondary small" onClick={()=>setExpanded(x=>!x)}>{expanded?'Mostrar menos':'Ver todas ('+items.length+')'}</button>}</section>
}
export function AmbassadorReport({demo}:{demo:LoyaltyDemo}){
 const rows=ambassadorPerformance(demo);
 const sum=(key:'revenue'|'contribution'|'commission'|'net'|'qualified'|'pendingClients')=>rows.reduce((s,r)=>s+r[key],0);
 return <section className="lp-card lp-ambassador-report"><div className="lp-section-title"><div><h2>Desempenho dos embaixadores</h2><p>Resultados dos clientes convidados diretamente, após confirmações e devoluções de teste.</p></div></div><div className="lp-margin-numbers"><div><small>Clientes qualificados</small><strong>{sum('qualified')}</strong><small>{sum('pendingClients')} por qualificar</small></div><div><small>Vendas confirmadas</small><strong>{money(sum('revenue'))}</strong></div><div><small>Comissões atribuídas</small><strong>{coins(sum('commission'))} AllCoins</strong></div><div><small>Contribuição após AllCoins</small><strong>{money(sum('net'))}</strong></div></div>
 <div className="lp-table-wrap"><table className="lp-table"><thead><tr><th>Embaixador</th><th>Clientes ativos / pendentes</th><th>Compras confirmadas</th><th>Vendas</th><th>Contribuição</th><th>AllCoins atribuídos</th><th>Comissão pendente</th><th>Após novos AllCoins</th></tr></thead><tbody>{rows.map(r=><tr key={r.customer.id}><td><strong>{r.customer.name}</strong><small>{r.customer.code} · {r.active?'Ativo':'Inativo'}</small></td><td>{r.qualified} / {r.pendingClients}</td><td>{r.orders}</td><td>{money(r.revenue)}</td><td>{money(r.contribution)}</td><td>{coins(r.commission)}</td><td>{coins(r.pending)}</td><td className={r.net<0?'negative':'positive'}>{money(r.net)}</td></tr>)}</tbody></table></div>{!rows.length&&<p className="lp-muted">Ainda não há embaixadores.</p>}<p className="lp-disclosure">As vendas incluem portes pagos e compras sem comissão de clientes convidados; a contribuição desconta custos, devoluções e descontos já utilizados. A contribuição após AllCoins desconta também o crédito pessoal dos compradores e as comissões diretas geradas. Não é lucro contabilístico nem inclui o valor futuro dos AllPoints.</p></section>
}
