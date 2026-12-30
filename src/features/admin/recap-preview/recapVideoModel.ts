import { MONTHS, type AnnualRecap, type RecapProfile, type RecapMetrics } from './recapModel';
import { RECAP_TOP_PRODUCTS, RECAP_FINALE_TITLE } from './recapPresentation';
import { ACHIEVEMENT_LEVELS, achievementLevel, type AchievementLevel } from '../../../domain/annualAchievements';

export type VideoAccent = 'orange' | 'blue' | 'violet' | 'gold';
export type VideoMetric = { label: string; value: string; accent?: boolean };
export type VideoProduct = { name: string; category?: string; quantity: number; photos: string[] };
type SlideBase = { title: string; subtitle: string; accent: VideoAccent; seconds: number };
export type VideoSlide = SlideBase & (
  | { kind: 'number'; value: string; count?: number; label: string; metrics?: VideoMetric[]; note?: string }
  | { kind: 'favorites'; products: VideoProduct[] }
  | { kind: 'month'; value: string; label: string; months: number[] }
  | { kind: 'rating'; rating: number | null; ratings: number }
  | { kind: 'loyalty'; balance: number | null; tier: string; medal?: AchievementLevel; metrics: VideoMetric[] }
  | { kind: 'finale' }
);
export type VideoRecap = {
  year: number; cutoff: string; scope: 'store' | 'client' | 'admin'; profile?: Exclude<RecapProfile,'loja'>; slides: VideoSlide[];
};
const number = (n: number) => new Intl.NumberFormat('pt-PT', {maximumFractionDigits: 0}).format(n);
const money = (n: number | null) => n === null ? '—' : new Intl.NumberFormat('pt-PT', {style:'currency',currency:'EUR'}).format(n/100);
const metric = (label: string, value: string|number, accent = false): VideoMetric =>
  ({label, value: typeof value === 'number' ? number(value) : value, accent});
const unit = (n: number, singular: string, plural: string) => number(n)+' '+(n===1?singular:plural);
const base = (title: string, subtitle: string, accent: VideoAccent, seconds = 5): SlideBase => ({title,subtitle,accent,seconds});
const top = (m: RecapMetrics, title: string, subtitle: string): VideoSlide => ({
  ...base(title,subtitle,'violet',Math.max(9,Math.min(RECAP_TOP_PRODUCTS,m.products.length)*3)),kind:'favorites',
  // Only aggregated product information and existing catalogue/order photo URLs.
  products:m.products.slice(0,RECAP_TOP_PRODUCTS).map(p=>({name:p.name,category:p.category,quantity:p.quantity,photos:[...(p.photos?.length?p.photos:p.image?[p.image]:[])]})),
});
function month(m: RecapMetrics, scope: VideoRecap['scope']): VideoSlide {
  const max=m.bestMonth===null?0:m.months[m.bestMonth];
  const tied=max>0&&m.months.filter(n=>n===max).length>1;
  const store=scope==='store',client=scope==='client';
  return {...base(store?'O nosso mês mais ativo':'O teu mês em destaque',
    client?'As tuas compras ao longo do ano.':'Encomendas entregues ao longo do ano.','blue'),
    kind:'month',value:m.bestMonth===null?'—':MONTHS[m.bestMonth],
    label:max===0?'Sem encomendas elegíveis':unit(max,'encomenda','encomendas')+' '+(client?(max===1?'efetuada':'efetuadas'):(max===1?'entregue':'entregues'))+(tied?' · máximo partilhado':''),
    months:[...m.months]};
}
export function buildRecapVideo(data:AnnualRecap, profile:RecapProfile, mode:'client'|'admin'):VideoRecap {
  const scope=profile==='loja'?'store':mode;
  const cutoff=new Intl.DateTimeFormat('pt-PT',{timeZone:'Europe/Lisbon',day:'2-digit',month:'2-digit',year:'numeric'}).format(data.asOf);
  const finale:VideoSlide={...base(RECAP_FINALE_TITLE,'A equipa All-Shop','gold',6),kind:'finale'};
  let slides:VideoSlide[];
  if(profile==='loja'){
    const m=data.store;
    slides=[
      {...base('O nosso ano em números','Cada encomenda faz parte da nossa história.','orange'),kind:'number',value:number(m.orders),count:m.orders,label:'Encomendas entregues',
        metrics:[metric('Total de artigos',m.units),metric('Total de clientes',m.customers)],note:'Um ano de confiança e novas conquistas.'},
      {...base('Mais do que encomendas','A confiança de quem comprou connosco.','blue'),kind:'number',value:number(m.customers),count:m.customers,label:'Total de clientes',
        metrics:[metric('Voltaram a comprar',m.returningCustomers,true),metric('Total de artigos',m.units)],note:'Obrigado por estarem desse lado.'},
      top(m,'Os favoritos da comunidade','Produtos mais populares, por unidades entregues.'),
      month(m,'store'),
      {...base('A confiança faz a diferença','Obrigado por cada avaliação.','gold',4),kind:'rating',rating:data.rating,ratings:data.ratings},
      finale,
    ];
  }else if(mode==='client'){
    const a=data.accounts[profile],m=a.metrics,firstName=data.labels[profile].trim().split(/\s+/)[0]||'Olá';
    const tier=a.tiers.join(' / ')||'—';
    const medal=[...ACHIEVEMENT_LEVELS].reverse().find(level=>a.tiers.some(t=>achievementLevel(t)===level));
    slides=[
      {...base(firstName+', este foi o teu '+data.year,'O teu percurso na All-Shop.','orange'),kind:'number',value:number(m.orders),count:m.orders,label:'Encomendas efetuadas',
        metrics:[metric('Total gasto em compras',money(a.lifetimeSpentCents)),metric('Escalão atual',tier)],note:'Cada encomenda faz parte da tua história.'},
      {...base('O teu ano em compras','Valor registado das encomendas do ano.','blue'),kind:'number',value:money(m.knownValues?m.valueCents:null),label:'Valor em '+data.year,
        metrics:[metric('Total de artigos',m.units,true),metric('Valor médio',money(m.knownValues?Math.round(m.valueCents/m.knownValues):null))],note:m.knownValues<m.orders?'Só inclui valores conhecidos.':'Não representa necessariamente o valor já pago.'},
      top(m,'Os teus favoritos','Os produtos que mais compraste.'),
      {...base('A tua fidelidade conta','O saldo atual e as conquistas do teu ano.','gold',6),kind:'loyalty',balance:a.balance,tier,medal,
        metrics:[metric('AllPoints creditados',a.credited),metric('AllPoints debitados',a.debited)]},
      month(m,'client'),
      finale,
    ];
  }else{
    const m=data.admins[profile],firstName=data.labels[profile].trim().split(/\s+/)[0]||'Olá';
    slides=[
      {...base(firstName+', o teu ano na All-Shop','Encomendas entregues com autoria associada a ti.','orange'),kind:'number',value:number(m.orders),count:m.orders,label:'Entregas associadas',
        metrics:[metric('Total de artigos',m.units),metric('Total de clientes',m.customers)]},
      {...base('O teu contributo para a loja','Atividade administrativa registada.','blue'),kind:'number',
        value:data.assigned?Math.round(m.orders/data.assigned*100)+'%':'—',label:'Das entregas com autoria registada',
        metrics:[metric('Preparadas por ti',m.prepared,true),metric('Criadas manualmente',m.manual)],note:'A autoria não representa necessariamente a origem da venda.'},
      top(m,'Os teus produtos em destaque','Produtos por unidades entregues.'),
      month(m,'admin'),
      {...base('O valor do teu trabalho','Valor registado nas encomendas atribuídas.','gold'),kind:'number',value:money(m.knownValues?m.valueCents:null),label:'Valor registado nas encomendas',
        metrics:[metric('Total de artigos',m.units),metric('Total de clientes',m.customers)],note:m.knownValues<m.orders?'Só inclui valores conhecidos. Não representa lucro.':'Este valor não representa lucro.'},
      finale,
    ];
  }
  // No names, emails, addresses, order IDs, costs or margins are ever copied into a store export.
  return {year:data.year,cutoff,scope,...(profile==='loja'?{}:{profile}),slides};
}
export function videoDuration(data:VideoRecap):number {return data.slides.reduce((n,s)=>n+s.seconds,0);}
export function videoFrame(data:VideoRecap, time:number){
  let remaining=Math.max(0,Math.min(time,videoDuration(data)-.001));
  for(let i=0;i<data.slides.length;i++){
    const slide=data.slides[i];
    if(remaining<slide.seconds||i===data.slides.length-1)return{slide,index:i,elapsed:Math.min(remaining,slide.seconds)};
    remaining-=slide.seconds;
  }
  throw Error('Recap sem páginas.');
}
