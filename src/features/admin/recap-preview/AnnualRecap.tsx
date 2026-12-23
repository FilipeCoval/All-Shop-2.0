import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {ArrowLeft,ArrowRight,CalendarDays,Coins,Download,Gift,Maximize,Package,Pause,Play,ShoppingBag,Sparkles,Star,UsersRound,Volume2,VolumeX,X} from 'lucide-react';
import type {AdminSnapshot} from '../adminTypes';
import {adminFromAlias,MONTHS,type AnnualRecap as RecapData,type RecapMetrics,type RecapProfile,type ProductCount} from './recapModel';
import {buildGroupedAnnualRecap,RECAP_TOP_PRODUCTS,RECAP_FINALE_TITLE} from './recapPresentation';
import {createRecapAudio,type RecapAudio} from './recapAudio';
import RecapFireworks from './RecapFireworks';
import RecapVideoExport from './RecapVideoExport';
import { AchievementBadge } from '../../achievements/AchievementBadge';
import { ACHIEVEMENT_LEVELS, achievementLevel } from '../../../domain/annualAchievements';
import './recapPreview.css';

const number=(n:number)=>new Intl.NumberFormat('pt-PT',{maximumFractionDigits:0}).format(n);
const money=(n:number)=>new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'}).format(n/100);
const date=(v:Date)=>new Intl.DateTimeFormat('pt-PT',{timeZone:'Europe/Lisbon',day:'2-digit',month:'2-digit',year:'numeric'}).format(v);
const rate=(n:number,d:number)=>d?Math.round(n/d*100):0;
type Slide={title:string;subtitle:string;accent:'orange'|'blue'|'violet'|'gold';body:ReactNode;favorites?:RecapMetrics;celebration?:boolean};
function BigNumber({value,label,small}:{value:string;label:string;small?:string}) {
  return <div className="recap-big"><strong>{value}</strong><span>{label}</span>{small&&<small>{small}</small>}</div>;
}
function Metric({label,value,detail}:{label:string;value:string;detail?:string}){
  return <div className="recap-metric"><span>{label}</span><strong>{value}</strong>{detail&&<small>{detail}</small>}</div>;
}
function MonthChart({metrics,placed=false}:{metrics:RecapMetrics;placed?:boolean}){
  const max=Math.max(1,...metrics.months);
  return <div className="recap-chart" aria-label={placed?"Encomendas efetuadas por mês":"Encomendas entregues por mês"}>{metrics.months.map((count,i)=><div key={i} className={(placed?count>0&&count===max:metrics.bestMonth===i)?'peak':''}><span>{count?number(count):'–'}</span><div className="recap-bar-track"><i style={{height:count?Math.max(4,count/max*100)+'%':'2px'}}/></div><small>{MONTHS[i].slice(0,3)}</small></div>)}</div>;
}
const productPhotos=(product:ProductCount)=>product.photos?.length?product.photos:product.image?[product.image]:[];
/** Full-story image, not a thumbnail. If a photo cannot load, try the genuine
 * alternate catalogue/order photos for that same product, then leave the gradient. */
function ProductBackdrop({product}:{product:ProductCount}){
  const [attempt,setAttempt]=useState(0);
  const photos=productPhotos(product),src=photos[attempt];
  const next=()=>setAttempt(index=>index===attempt?index+1:index);
  if(!src)return null;
  return <div className="recap-product-backdrop" aria-hidden="true">
    <img className="recap-backdrop-photo" src={src} alt="" referrerPolicy="no-referrer" onError={next}/>
    <div className="recap-backdrop-shade"/>
  </div>;
}
function TopProducts({metrics,active,onSelect}:{metrics:RecapMetrics;active:number;onSelect:(index:number)=>void}){
  return <div className="recap-top-products">{metrics.products.length?metrics.products.slice(0,RECAP_TOP_PRODUCTS).map((p,i)=>{
    const hasPhoto=productPhotos(p).length>0;
    const content=<><span className="recap-top-rank">{i+1}</span><div><strong>{p.name}</strong><small>{p.category||'Produto'}</small></div><b>{number(p.quantity)} <small>un.</small></b></>;
    return hasPhoto?<button key={p.name} type="button" className="recap-top-product" aria-pressed={i===active} onClick={()=>onSelect(i)} title={'Ver fotografia de '+p.name}>{content}</button>:<div key={p.name} className="recap-top-product">{content}</div>;
  }):<p className="recap-empty">Ainda não há artigos registados nas encomendas deste período.</p>}</div>;
}
type PersonalMode='client'|'admin';
const displayNumber=(v:number|null)=>v===null?'—':number(v);
const displayMoney=(v:number|null)=>v===null?'—':money(v);
function celebrationSlide(year:number,profile:RecapProfile,mode:PersonalMode):Slide{
  const subtitle=profile==='loja'
    ?'A vossa confiança fez de '+year+' um ano especial. Que o próximo vos traga saúde, felicidade e muitas conquistas.'
    :mode==='admin'
    ?'Obrigado pela dedicação e por tudo o que construímos juntos. Que o próximo ano seja ainda melhor!'
    :'A tua confiança fez de '+year+' um ano especial. Que o próximo te traga saúde, felicidade e muitas conquistas.';
  return {title:RECAP_FINALE_TITLE,subtitle,accent:'gold',celebration:true,
    body:<div className="recap-new-year"><span>Feliz Ano Novo!</span><strong>{year+1}</strong><p>A equipa All-Shop</p></div>};
}
function makeSlides(data:RecapData,profile:RecapProfile,mode:PersonalMode):Slide[]{
  const finale=celebrationSlide(data.year,profile,mode);
  if(profile!=='loja'&&mode==='client'){
    const a=data.accounts[profile],m=a.metrics,firstName=data.labels[profile].split(' ')[0],year=data.year;
    const tier=a.tiers.join(' / ')||'—';
    const medalLevel=ACHIEVEMENT_LEVELS.slice().reverse().find(level=>a.tiers.some(t=>achievementLevel(t)===level));
    const annualValue=m.knownValues?money(m.valueCents):'—';
    const peakCount=m.bestMonth===null?0:m.months[m.bestMonth];
    const tiedPeak=peakCount>0&&m.months.filter(count=>count===peakCount).length>1;
    return [
      {title:firstName+', este foi o teu '+year,subtitle:'O teu percurso na All-Shop, através das encomendas ligadas à tua conta.',accent:'orange',
        body:<><div className="recap-symbol"><Sparkles size={35}/></div><BigNumber value={number(m.orders)} label={'Encomendas efetuadas em '+year} small={m.orders?'Cada encomenda faz parte da tua história.':'Ainda não efetuaste encomendas neste período.'}/><div className="recap-pair"><Metric label="Total gasto em compras" value={displayMoney(a.lifetimeSpentCents)} detail="Desde o início"/><Metric label="Escalão atual" value={tier}/></div></>},
      {title:'O teu ano em compras',subtitle:'Valor das tuas encomendas, incluindo portes e ajustes confirmados.',accent:'blue',
        body:<><div className="recap-symbol"><ShoppingBag size={34}/></div><BigNumber value={annualValue} label={'Valor das encomendas em '+year} small={m.knownValues<m.orders?'Só inclui valores conhecidos.':undefined}/><div className="recap-pair"><Metric label="Total de artigos" value={number(m.units)}/><Metric label="Valor médio por encomenda" value={m.knownValues?money(Math.round(m.valueCents/m.knownValues)):'—'}/></div></>},
      {title:'Os teus favoritos',subtitle:'Os produtos que mais aparecem nas encomendas da tua conta.',accent:'violet',favorites:m,
        body:<div className="recap-pair"><Metric label="Categoria favorita" value={m.categories[0]?.name||'—'}/><Metric label="Produtos diferentes" value={number(m.products.length)}/></div>},
      {title:'A tua fidelidade conta',subtitle:'O teu saldo e escalão atuais, e os movimentos do histórico de '+year+'.',accent:'gold',
        body:<><div className="recap-symbol"><Gift size={34}/></div><div className="recap-loyalty-balance"><BigNumber value={displayNumber(a.balance)} label="AllPoints no saldo atual"/><div className="recap-allcoins-peek"><Metric label="AllCoins" value="0"/></div></div>{medalLevel&&<div className="recap-medal-preview"><AchievementBadge medal={{year,level:medalLevel}} large provisional/><div><strong>A tua medalha anual</strong><small>Projeção com base no escalão atual. A medalha definitiva só é atribuída após o fecho do ano.</small></div></div>}<div className="recap-pair"><Metric label="AllPoints creditados no ano" value={number(a.credited)}/><Metric label="AllPoints debitados no ano" value={number(a.debited)}/></div>{!medalLevel&&<Metric label="Escalão atual" value={tier} detail={a.accounts>1?'Valores agregados das contas do perfil, sem transferência de pontos.':undefined}/>}</>},
      {title:'O teu mês em destaque',subtitle:'As tuas compras ao longo do ano.',accent:'blue',
        body:<><BigNumber value={m.bestMonth===null?'—':MONTHS[m.bestMonth]} label={m.bestMonth===null?'Ainda sem encomendas':tiedPeak?'Um dos teus meses com mais encomendas efetuadas':'O teu mês com mais encomendas efetuadas'} small={peakCount?number(peakCount)+(peakCount===1?' encomenda efetuada':' encomendas efetuadas'):undefined}/><MonthChart metrics={m} placed/></>},
      {title:'O próximo nível está a chegar!',subtitle:'Obrigado por fazeres parte da All-Shop. Que venha 2027!',accent:'orange',
        body:<><div className="recap-symbol"><Sparkles size={35}/></div><div className="recap-summary-grid"><Metric label={'Encomendas em '+year} value={number(m.orders)}/><Metric label={'Valor em '+year} value={annualValue}/><Metric label="Saldo atual de AllPoints" value={displayNumber(a.balance)}/><Metric label="Escalão atual" value={tier}/></div></>},
      finale,
    ];
  }
  const store=profile==='loja',m=store?data.store:data.admins[profile],label=data.labels[profile];
  const year=String(data.year),share=rate(m.orders,data.assigned);
  const title=store?'O nosso ano em números':label.split(' ')[0]+', este foi o teu '+year;
  const intro:Slide={title,subtitle:store?'Cada encomenda conta uma parte da nossa história.':'O teu trabalho, contado pelas encomendas registadas.',accent:'orange',
    body:<><div className="recap-symbol"><Sparkles size={35}/></div><BigNumber value={number(m.orders)} label={store?'Encomendas entregues':'Encomendas entregues associadas a ti'} small={m.orders?'Um ano de trabalho, confiança e novas conquistas.':'Sem encomendas entregues neste período.'}/><div className="recap-pair"><Metric label="Total de artigos" value={number(m.units)}/><Metric label="Total de clientes" value={number(m.customers)}/></div></>};
  const activity:Slide=store?{title:'Mais do que encomendas',subtitle:'A confiança de quem comprou connosco.',accent:'blue',
    body:<><div className="recap-symbol"><UsersRound size={32}/></div><BigNumber value={number(m.customers)} label="Total de clientes"/><div className="recap-pair"><Metric label="Total de artigos" value={number(m.units)}/><Metric label="Clientes que voltaram" value={number(m.returningCustomers)} detail="2 ou mais encomendas no ano"/></div></>}:
    {title:'O teu contributo para a loja',subtitle:'Uma encomenda pode ter sido registada por um admin e preparada por outro.',accent:'blue',
    body:<><div className="recap-symbol"><Package size={32}/></div><BigNumber value={data.assigned?share+'%':'—'} label="Das entregas com autoria registada" small={data.assigned?number(m.orders)+' de '+number(data.assigned)+' encomendas atribuídas.':'Ainda não há entregas com autoria registada.'}/><div className="recap-pair"><Metric label="Preparadas por ti" value={number(m.prepared)}/><Metric label="Criadas manualmente por ti" value={number(m.manual)}/></div></>};
  const favorites:Slide={title:store?'Os favoritos da comunidade':'Os teus produtos em destaque',subtitle:'Os produtos mais populares, por quantidade entregue.',accent:'violet',favorites:m,
    body:<div className="recap-pair"><Metric label="Categoria mais popular" value={m.categories[0]?.name||'—'}/><Metric label="Produtos diferentes" value={number(m.products.length)}/></div>};
  if(!store){
    const value:Slide={title:'O valor do teu trabalho',subtitle:'Valor das entregas atribuídas, incluindo portes e movimentos de cliente confirmados.',accent:'gold',
      body:<><div className="recap-symbol"><Coins size={34}/></div><BigNumber value={m.knownValues?money(m.valueCents):'—'} label="Valor registado nas encomendas" small={m.knownValues<m.orders?'Só inclui encomendas com valor conhecido.':'Este valor não representa lucro.'}/><div className="recap-pair"><Metric label="Total de artigos" value={number(m.units)}/><Metric label="Total de clientes" value={number(m.customers)}/></div></>};
    const months:Slide={title:'O teu mês em destaque',subtitle:'Entregas atribuídas ao longo do ano, pela data da encomenda.',accent:'orange',
      body:<><BigNumber value={m.bestMonth===null?'—':MONTHS[m.bestMonth]} label={m.bestMonth===null?'Sem atividade elegível':number(m.months[m.bestMonth])+' encomendas entregues'}/><MonthChart metrics={m}/></>};
    return [intro,activity,value,favorites,months,{title:'Obrigado pelo teu trabalho!',subtitle:'Vamos fazer de 2027 um ano ainda melhor.',accent:'violet',body:<><div className="recap-symbol"><Sparkles size={35}/></div><div className="recap-summary-grid"><Metric label="Entregas associadas" value={number(m.orders)}/><Metric label="Preparações" value={number(m.prepared)}/><Metric label="Valor registado" value={m.knownValues?money(m.valueCents):'—'}/><Metric label="Mês de destaque" value={m.bestMonth===null?'—':MONTHS[m.bestMonth]}/></div></>},finale];
  }
  const months:Slide={title:'O nosso mês mais ativo',subtitle:'Entregas por mês, considerando a data de cada encomenda.',accent:'gold',
    body:<><BigNumber value={m.bestMonth===null?'—':MONTHS[m.bestMonth]} label={m.bestMonth===null?'Sem entregas elegíveis':number(m.months[m.bestMonth])+' encomendas entregues'}/><MonthChart metrics={m}/></>};
  const trust:Slide={title:'A confiança faz a diferença',subtitle:'Recompensas e opiniões registadas na All-Shop.',accent:'blue',
    body:<><div className="recap-symbol"><Star size={34}/></div><BigNumber value={data.rating===null?'—':data.rating.toLocaleString('pt-PT',{maximumFractionDigits:1})+' / 5'} label="Avaliação média da loja" small={data.ratings?number(data.ratings)+' avaliações de 2026':'Sem avaliações da loja no período.'}/><div className="recap-pair"><Metric label="AllPoints creditados" value={number(data.points)} detail="Histórico disponível"/><Metric label="Total de clientes" value={number(m.customers)}/></div></>};
  return [intro,activity,favorites,months,trust,{title:'Obrigado por fazerem parte!',subtitle:'2027 — Um novo nível está a chegar.',accent:'orange',body:<><div className="recap-symbol"><Gift size={34}/></div><div className="recap-summary-grid"><Metric label="Encomendas entregues" value={number(m.orders)}/><Metric label="Total de artigos" value={number(m.units)}/><Metric label="Total de clientes" value={number(m.customers)}/><Metric label="Avaliação da loja" value={data.rating===null?'—':data.rating.toLocaleString('pt-PT',{maximumFractionDigits:1})+' / 5'}/></div></>},finale];
}
function saveStoreImage(data:RecapData){
  const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1350;
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('O navegador não suporta a exportação da imagem.');
  const gradient=ctx.createLinearGradient(0,0,canvas.width,canvas.height);gradient.addColorStop(0,'#0b172b');gradient.addColorStop(.65,'#13223c');gradient.addColorStop(1,'#622c19');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,1080,1350);
  ctx.strokeStyle='#ffae7350';ctx.lineWidth=2;for(let i=0;i<5;i++){ctx.beginPath();ctx.arc(1030,90,160+i*65,0,Math.PI*2);ctx.stroke();}
  const line=(s:string,x:number,y:number,size:number,color='#fff',weight='700')=>{ctx.fillStyle=color;ctx.font=weight+' '+size+'px system-ui, sans-serif';ctx.fillText(s,x,y);};
  line('All-Shop',70,105,38,'#fdba74');line('RECAP '+data.year,70,200,30,'#dbeafe');
  line(number(data.store.orders),70,415,150);line('Encomendas entregues',76,476,34,'#dbeafe');
  const box=(x:number,y:number,label:string,value:string)=>{ctx.fillStyle='#ffffff12';ctx.beginPath();ctx.roundRect(x,y,450,190,20);ctx.fill();line(value,x+25,y+90,61);line(label,x+25,y+150,25,'#dbeafe','500');};
  box(70,560,'Total de artigos',number(data.store.units));box(560,560,'Total de clientes',number(data.store.customers));
  box(70,780,'Clientes que voltaram',number(data.store.returningCustomers));box(560,780,'Avaliação da loja',data.rating===null?'—':data.rating.toLocaleString('pt-PT',{maximumFractionDigits:1})+' / 5');
  line('Obrigado por fazerem parte!',70,1095,47);line('2027 — Um novo nível está a chegar.',70,1160,32,'#fdba74');
  line('Dados até '+date(data.asOf)+' · All-Shop.net',70,1270,23,'#dbeafe','400');
  const link=document.createElement('a');link.download='All-Shop-Recap-'+data.year+'.png';link.href=canvas.toDataURL('image/png');link.click();
}
const STORY_DURATION=8500;
const PHOTO_DURATION=4300;
export default function AnnualRecap({data,email}:{data:AdminSnapshot;email:string}){
  const recap=useMemo(()=>buildGroupedAnnualRecap(data),[data]);
  const [profile,setProfile]=useState<RecapProfile>(()=>adminFromAlias(email)??'filipe');
  const [mode,setMode]=useState<PersonalMode>('client');
  const [step,setStep]=useState(0),[selectedPhoto,setSelectedPhoto]=useState<number|null>(null);
  const [downloadError,setDownloadError]=useState('');
  const [open,setOpen]=useState(false),[paused,setPaused]=useState(false),[muted,setMuted]=useState(false);
  const [audioAvailable,setAudioAvailable]=useState(true),[elapsed,setElapsed]=useState(0),[finished,setFinished]=useState(false);
  const audio=useRef<RecapAudio|null>(null),nativeFullscreen=useRef(false),wantsFullscreen=useRef(false),wasOpen=useRef(false),launch=useRef<HTMLButtonElement>(null),closeButton=useRef<HTMLButtonElement>(null);
  const touch=useRef<{x:number;y:number}|null>(null);
  const slides=useMemo(()=>makeSlides(recap,profile,mode),[recap,profile,mode]),slide=slides[step],store=profile==='loja';
  const photoProducts=slide.favorites?.products.slice(0,RECAP_TOP_PRODUCTS)??[];
  const photoIndices=photoProducts.flatMap((product,index)=>productPhotos(product).length?[index]:[]);
  const storyDuration=slide.celebration?13000:Math.max(STORY_DURATION,photoIndices.length*PHOTO_DURATION);
  const currentPhoto=(full:boolean)=>selectedPhoto!==null&&photoIndices.includes(selectedPhoto)?selectedPhoto:photoIndices[Math.min(photoIndices.length-1,full?Math.floor(elapsed/PHOTO_DURATION):0)]??-1;
  const select=(next:RecapProfile)=>{setProfile(next);setStep(0);setSelectedPhoto(null);setElapsed(0);setDownloadError('');};
  const choose=useCallback((n:number)=>{setStep(Math.max(0,Math.min(slides.length-1,n)));setSelectedPhoto(null);setElapsed(0);setFinished(false);},[slides.length]);
  const stopAudio=useCallback(()=>{audio.current?.stop();audio.current=null;},[]);
  const close=useCallback(()=>{
    wantsFullscreen.current=false;setOpen(false);stopAudio();
    if(nativeFullscreen.current&&document.fullscreenElement===document.documentElement){nativeFullscreen.current=false;void document.exitFullscreen?.().catch(()=>{});}
    nativeFullscreen.current=false;
  },[stopAudio]);
  const playSound=()=>{
    if(!audio.current){audio.current=createRecapAudio();setAudioAvailable(Boolean(audio.current));}
    if(audio.current){const current=audio.current;current.mute(muted);void current.play().catch(()=>{if(audio.current===current)setAudioAvailable(false);});}
  };
  const start=()=>{
    wantsFullscreen.current=true;setStep(0);setSelectedPhoto(null);setElapsed(0);setFinished(false);setMuted(false);setAudioAvailable(true);setOpen(true);
    const reduceMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false;
    setPaused(reduceMotion);
    stopAudio();
    if(!reduceMotion){audio.current=createRecapAudio();setAudioAvailable(Boolean(audio.current));const current=audio.current;if(current)void current.play().catch(()=>{if(audio.current===current)setAudioAvailable(false);});}
    if(!document.fullscreenElement&&document.documentElement.requestFullscreen){
      try{void document.documentElement.requestFullscreen().then(()=>{nativeFullscreen.current=document.fullscreenElement===document.documentElement;if(nativeFullscreen.current&&!wantsFullscreen.current){nativeFullscreen.current=false;void document.exitFullscreen?.().catch(()=>{});}}).catch(()=>{});}catch{/* viewport overlay fallback */}
    }
  };
  const togglePlay=()=>{
    if(finished){choose(0);setPaused(false);playSound();return;}
    if(paused){setPaused(false);playSound();}else{setPaused(true);audio.current?.pause();}
  };
  const toggleMute=()=>{
    if(!audioAvailable){stopAudio();setAudioAvailable(true);setMuted(false);if(!paused){audio.current=createRecapAudio();setAudioAvailable(Boolean(audio.current));const current=audio.current;if(current)void current.play().catch(()=>{if(audio.current===current)setAudioAvailable(false);});}return;}
    const next=!muted;setMuted(next);audio.current?.mute(next);
  };
  useEffect(()=>{
    if(!open)return;
    const before=document.body.style.overflow;
    document.body.style.overflow='hidden';
    const fullscreen=()=>{if(nativeFullscreen.current&&!document.fullscreenElement){nativeFullscreen.current=false;close();}};
    const visibility=()=>{if(document.hidden){setPaused(true);audio.current?.pause();}};
    const keys=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){event.preventDefault();close();}
      else if(event.key==='ArrowRight'){event.preventDefault();choose(step+1);}
      else if(event.key==='ArrowLeft'){event.preventDefault();choose(step-1);}
      else if(event.key==='Tab'){
        const focusable=Array.from(document.querySelectorAll<HTMLButtonElement>('.recap-story-overlay button:not(:disabled)'));
        if(!focusable.length)return;
        if(event.shiftKey&&document.activeElement===focusable[0]){event.preventDefault();focusable.at(-1)?.focus();}
        else if(!event.shiftKey&&document.activeElement===focusable.at(-1)){event.preventDefault();focusable[0].focus();}
      }
    };
    document.addEventListener('fullscreenchange',fullscreen);document.addEventListener('visibilitychange',visibility);document.addEventListener('keydown',keys);
    return ()=>{document.body.style.overflow=before;document.removeEventListener('fullscreenchange',fullscreen);document.removeEventListener('visibilitychange',visibility);document.removeEventListener('keydown',keys);};
  },[open,close,choose,step]);
  useEffect(()=>{if(open){closeButton.current?.focus();wasOpen.current=true;}else if(wasOpen.current){launch.current?.focus();wasOpen.current=false;}},[open]);
  useEffect(()=>()=>{wantsFullscreen.current=false;stopAudio();if(nativeFullscreen.current&&document.fullscreenElement===document.documentElement)void document.exitFullscreen?.().catch(()=>{});},[stopAudio]);
  useEffect(()=>{
    if(!open||paused||finished)return;
    let last=performance.now();
    const timer=window.setInterval(()=>{const now=performance.now(),delta=now-last;last=now;setElapsed(e=>Math.min(storyDuration,e+delta));},80);
    return ()=>window.clearInterval(timer);
  },[open,paused,finished,step,storyDuration]);
  useEffect(()=>{
    if(!open||paused||finished||elapsed<storyDuration)return;
    if(step<slides.length-1)choose(step+1);
    else{setFinished(true);setPaused(true);audio.current?.pause();}
  },[open,paused,finished,elapsed,step,slides.length,choose,storyDuration]);
  const cutoff=date(recap.asOf);
  const renderStory=(full:boolean)=>{
    const photoIndex=currentPhoto(full),backdrop=photoProducts[photoIndex];
    return <div className={'recap-story'+(full?' recap-fullscreen-card':'')+(backdrop?' recap-story-photographic':'')+(slide.celebration?' recap-story-celebration':'')+(slide.favorites?' recap-story-favorites':'')} data-accent={slide.accent} aria-label={'Recap '+recap.labels[profile]} onKeyDown={full?undefined:e=>{if(e.key==='ArrowRight'){e.preventDefault();choose(step+1);}else if(e.key==='ArrowLeft'){e.preventDefault();choose(step-1);}}}>
    {!slide.celebration&&<div className="recap-orbit" aria-hidden="true"/>}
    {slide.celebration&&<RecapFireworks motion={!full||finished?'static':paused?'paused':'playing'}/>}
    {backdrop&&<ProductBackdrop key={backdrop.name+':'+productPhotos(backdrop).join('|')} product={backdrop}/>}
    <div className="recap-story-head"><span className="recap-brand">All<span>-Shop</span></span><span>{recap.year} RECAP</span>
      {full&&<div className="recap-story-controls"><button type="button" onClick={togglePlay} aria-label={paused?'Reproduzir':'Pausar'} title={paused?'Reproduzir':'Pausar'}>{paused?<Play size={19}/>:<Pause size={19}/>}</button><button type="button" onClick={toggleMute} aria-label={!audioAvailable?'Tentar ativar música':muted?'Ativar música':'Silenciar música'} title={!audioAvailable?'Tentar ativar música':muted?'Ativar música':'Silenciar música'}>{muted||!audioAvailable?<VolumeX size={19}/>:<Volume2 size={19}/>}</button><button type="button" ref={closeButton} onClick={close} aria-label="Fechar ecrã completo" title="Fechar ecrã completo"><X size={21}/></button></div>}
    </div>
    <div className="recap-progress" role="group" aria-label="Páginas do recap">{slides.map((item,i)=><button type="button" key={i} className={!full&&i<=step?'filled':''} aria-current={i===step?'step':undefined} aria-label={'Página '+(i+1)+': '+item.title} onClick={()=>choose(i)}>{full&&<i style={{width:(i<step?100:i===step?elapsed/storyDuration*100:0)+'%'}}/>}</button>)}</div>
    <div className="recap-story-content" key={profile+'-'+mode+'-'+step} aria-live={full?'off':'polite'} onTouchStart={full?e=>{touch.current={x:e.touches[0].clientX,y:e.touches[0].clientY};}:undefined} onTouchEnd={full?e=>{const start=touch.current;touch.current=null;if(!start)return;const dx=e.changedTouches[0].clientX-start.x,dy=e.changedTouches[0].clientY-start.y;if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.5)choose(step+(dx<0?1:-1));}:undefined}>
      <h3>{slide.title}</h3><p className="recap-subtitle">{slide.subtitle}</p>
      <div className="recap-story-body">{backdrop&&<div className="recap-product-hero-space" aria-hidden="true"/>}{slide.favorites&&<TopProducts metrics={slide.favorites} active={photoIndex} onSelect={setSelectedPhoto}/>} {slide.body}</div>
    </div>
    <div className="recap-story-footer"><button type="button" disabled={step===0} onClick={()=>choose(step-1)} aria-label="Anterior"><ArrowLeft size={18}/></button><span>{finished&&full?'Recap concluído · ':''}{step+1} de {slides.length}</span>{step<slides.length-1?<button type="button" onClick={()=>choose(step+1)} aria-label="Seguinte"><ArrowRight size={18}/></button>:<button type="button" onClick={()=>{choose(0);if(full){setPaused(false);playSound();}}} aria-label="Rever recap"><ArrowRight size={18}/></button>}</div>
  </div>;
  };
  return <div className="recap-preview" data-testid="annual-recap">
    <div className="recap-toolbar"><div><h2>O ano em retrospectiva</h2><p>Dados reais, em leitura · 01/01/{recap.year} a {cutoff}</p></div><span className="recap-test-tag">Pré-visualização privada</span></div>
    <div className="recap-selector" role="group" aria-label="Escolher recap">
      {(['filipe','colega','loja'] as const).map(id=><button type="button" className={id===profile?'active':''} aria-pressed={id===profile} key={id} onClick={()=>select(id)}><span className="recap-profile-icon">{id==='loja'?<ShoppingBag size={21}/>:<UsersRound size={21}/>}</span><span><strong>{recap.labels[id]}</strong><small>{id==='loja'?'Resumo da loja · partilhável':'Resumo individual · privado'}</small></span>{id===profile&&<span className="recap-selected">Selecionado</span>}</button>)}
    </div>
    <div className="recap-actions">
      {!store&&<div className="recap-mode-switch" role="group" aria-label="Tipo de retrospectiva individual"><button type="button" aria-pressed={mode==='client'} onClick={()=>{setMode('client');choose(0);}}>Compras da conta</button><button type="button" aria-pressed={mode==='admin'} onClick={()=>{setMode('admin');choose(0);}}>Atividade administrativa</button></div>}
      <button type="button" className="recap-play-button" ref={launch} onClick={start}><Maximize size={18}/> Ver em ecrã completo</button>
    </div>
    <div className="recap-story-shell">
      {renderStory(false)}
      <aside className="recap-index" aria-label="Resumo das páginas">
        <h3>{recap.labels[profile]} · {recap.year}</h3>
        {slides.map((item,i)=><button type="button" key={i} aria-current={i===step?'step':undefined} onClick={()=>choose(i)}><span>{i+1}</span>{item.title}<ArrowRight size={15}/></button>)}
        {store&&<button type="button" className="recap-download" onClick={()=>{try{saveStoreImage(recap);setDownloadError('');}catch(e){setDownloadError(e instanceof Error?e.message:'Não foi possível guardar a imagem.');}}}><Download size={18}/> Guardar imagem da loja</button>}
        {downloadError&&<p role="alert">{downloadError}</p>}
        <RecapVideoExport key={profile+'-'+mode} data={recap} profile={profile} mode={mode}/>
      </aside>
    </div>
    <div className="recap-method"><CalendarDays size={20}/><div><strong>Como são calculados os números?</strong>{(store||mode==='admin')&&<p>Conta encomendas com data de {recap.year} e estado Entregue; exclui canceladas, devolvidas e pré-reservas não concluídas. Os totais referem-se às encomendas entregues: artigos por unidades registadas, produtos diferentes pelo produto de catálogo ou modelo identificado e clientes únicos quando existe um contacto ou conta no histórico. Clientes que voltaram são os que têm pelo menos duas encomendas entregues no ano. O ano ainda pode estar em curso.</p>}{!store&&mode==='client'&&<p>Conta as encomendas efetuadas em {recap.year} ligadas à conta pelo identificador ou e-mail, incluindo as que aguardam pagamento ou envio. Exclui as não confirmadas, canceladas, devolvidas e pré-reservas não concluídas. O valor anual é o valor registado das encomendas, não necessariamente já pago. O total gasto, saldo e escalão são os valores atuais da ficha de cliente.</p>}{!store&&mode==='admin'&&<p>Uma entrega é associada ao autor administrativo da criação manual, se identificado; caso contrário, à preparação registada (Admin1, Admin2, e-mails ou histórico de auditoria). Preparações e criações são mostradas separadamente. Isto mede acompanhamento registado, não a origem comercial de todas as vendas. {number(recap.unassigned)} de {number(recap.store.orders)} entregas sem autoria atribuível.</p>}{(store||mode==='admin')&&recap.undatedDelivered>0&&<p>{number(recap.undatedDelivered)} entregas sem data válida ficaram fora do período.</p>}{store&&<p>O resumo partilhável não inclui nomes, contactos, valores de compra, custos ou margens. Nenhum dado é alterado nem publicado automaticamente.</p>}</div></div>
    {open&&createPortal(<div className="recap-story-overlay" role="dialog" aria-modal="true" aria-label={'Recap em ecrã completo — '+recap.labels[profile]}>{renderStory(true)}</div>,document.body)}
  </div>;
}
