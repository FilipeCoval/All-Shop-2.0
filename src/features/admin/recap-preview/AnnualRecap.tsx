import {useMemo,useState,type ReactNode} from 'react';
import {ArrowLeft,ArrowRight,CalendarDays,Coins,Download,Gift,Package,ShoppingBag,Sparkles,Star,UsersRound} from 'lucide-react';
import type {AdminSnapshot} from '../adminTypes';
import {adminFromAlias,buildAnnualRecap,MONTHS,type AnnualRecap as RecapData,type RecapMetrics,type RecapProfile} from './recapModel';
import './recapPreview.css';

const number=(n:number)=>new Intl.NumberFormat('pt-PT',{maximumFractionDigits:0}).format(n);
const money=(n:number)=>new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'}).format(n/100);
const date=(v:Date)=>new Intl.DateTimeFormat('pt-PT',{timeZone:'Europe/Lisbon',day:'2-digit',month:'2-digit',year:'numeric'}).format(v);
const rate=(n:number,d:number)=>d?Math.round(n/d*100):0;
type Slide={title:string;subtitle:string;accent:'orange'|'blue'|'violet'|'gold';body:ReactNode};
function BigNumber({value,label,small}:{value:string;label:string;small?:string}) {
  return <div className="recap-big"><strong>{value}</strong><span>{label}</span>{small&&<small>{small}</small>}</div>;
}
function Metric({label,value,detail}:{label:string;value:string;detail?:string}){
  return <div className="recap-metric"><span>{label}</span><strong>{value}</strong>{detail&&<small>{detail}</small>}</div>;
}
function MonthChart({metrics}:{metrics:RecapMetrics}){
  const max=Math.max(1,...metrics.months);
  return <div className="recap-chart" aria-label="Encomendas entregues por mês">{metrics.months.map((count,i)=><div key={i} className={metrics.bestMonth===i?'peak':''}><span>{count?number(count):'–'}</span><div className="recap-bar-track"><i style={{height:count?Math.max(4,count/max*100)+'%':'2px'}}/></div><small>{MONTHS[i].slice(0,3)}</small></div>)}</div>;
}
function TopProducts({metrics}:{metrics:RecapMetrics}){
  return <div className="recap-top-products">{metrics.products.length?metrics.products.slice(0,3).map((p,i)=><div key={p.name}><span className="recap-top-rank">{i+1}</span><div><strong>{p.name}</strong><small>{p.category||'Produto'}</small></div><b>{number(p.quantity)} <small>un.</small></b></div>):<p className="recap-empty">Ainda não há artigos identificados nas encomendas elegíveis.</p>}</div>;
}
function makeSlides(data:RecapData,profile:RecapProfile):Slide[]{
  const store=profile==='loja',m=store?data.store:data.admins[profile],label=data.labels[profile];
  const year=String(data.year),share=rate(m.orders,data.assigned);
  const title=store?'O nosso ano em números':label.split(' ')[0]+', este foi o teu '+year;
  const intro:Slide={title,subtitle:store?'Cada encomenda conta uma parte da nossa história.':'O teu trabalho, contado pelas encomendas registadas.',accent:'orange',
    body:<><div className="recap-symbol"><Sparkles size={35}/></div><BigNumber value={number(m.orders)} label={store?'Encomendas entregues':'Encomendas entregues associadas a ti'} small={m.orders?'Um ano de trabalho, confiança e novas conquistas.':'Sem encomendas elegíveis com estes critérios.'}/><div className="recap-pair"><Metric label="Artigos identificados" value={number(m.units)}/><Metric label="Clientes identificados" value={number(m.customers)}/></div></>};
  const activity:Slide=store?{title:'Mais do que encomendas',subtitle:'A confiança de quem comprou connosco.',accent:'blue',
    body:<><div className="recap-symbol"><UsersRound size={32}/></div><BigNumber value={number(m.customers)} label="Clientes distintos identificados"/><div className="recap-pair"><Metric label="Artigos entregues" value={number(m.units)}/><Metric label="Filamentos identificados" value={number(m.filaments)}/></div></>}:
    {title:'O teu contributo para a loja',subtitle:'Uma encomenda pode ter sido registada por um admin e preparada por outro.',accent:'blue',
    body:<><div className="recap-symbol"><Package size={32}/></div><BigNumber value={data.assigned?share+'%':'—'} label="Das entregas com autoria identificada" small={data.assigned?number(m.orders)+' de '+number(data.assigned)+' encomendas atribuídas.':'Não há autoria registada suficiente.'}/><div className="recap-pair"><Metric label="Preparadas por ti" value={number(m.prepared)}/><Metric label="Criadas manualmente por ti" value={number(m.manual)}/></div></>};
  const favorites:Slide={title:store?'Os favoritos da comunidade':'Os teus produtos em destaque',subtitle:'Artigos mais entregues, por unidades identificadas.',accent:'violet',
    body:<><TopProducts metrics={m}/><div className="recap-pair"><Metric label="Categoria mais entregue" value={m.categories[0]?.name||'—'}/><Metric label="Filamentos identificados" value={number(m.filaments)}/></div></>};
  if(!store){
    const value:Slide={title:'O valor do teu trabalho',subtitle:'Valor das entregas atribuídas, incluindo portes e movimentos de cliente confirmados.',accent:'gold',
      body:<><div className="recap-symbol"><Coins size={34}/></div><BigNumber value={m.knownValues?money(m.valueCents):'—'} label="Valor registado nas encomendas" small={m.knownValues<m.orders?'Só inclui encomendas com valor conhecido.':'Este valor não representa lucro.'}/><div className="recap-pair"><Metric label="Artigos identificados" value={number(m.units)}/><Metric label="Clientes identificados" value={number(m.customers)}/></div></>};
    const months:Slide={title:'O teu mês em destaque',subtitle:'Entregas atribuídas ao longo do ano, pela data da encomenda.',accent:'orange',
      body:<><BigNumber value={m.bestMonth===null?'—':MONTHS[m.bestMonth]} label={m.bestMonth===null?'Sem atividade elegível':number(m.months[m.bestMonth])+' encomendas entregues'}/><MonthChart metrics={m}/></>};
    return [intro,activity,value,favorites,months,{title:'Obrigado pelo teu trabalho!',subtitle:'Vamos fazer de 2027 um ano ainda melhor.',accent:'violet',body:<><div className="recap-symbol"><Sparkles size={35}/></div><div className="recap-summary-grid"><Metric label="Entregas associadas" value={number(m.orders)}/><Metric label="Preparações" value={number(m.prepared)}/><Metric label="Valor registado" value={m.knownValues?money(m.valueCents):'—'}/><Metric label="Mês de destaque" value={m.bestMonth===null?'—':MONTHS[m.bestMonth]}/></div></>}];
  }
  const months:Slide={title:'O nosso mês mais ativo',subtitle:'Entregas por mês, considerando a data de cada encomenda.',accent:'gold',
    body:<><BigNumber value={m.bestMonth===null?'—':MONTHS[m.bestMonth]} label={m.bestMonth===null?'Sem entregas elegíveis':number(m.months[m.bestMonth])+' encomendas entregues'}/><MonthChart metrics={m}/></>};
  const trust:Slide={title:'A confiança faz a diferença',subtitle:'Recompensas e opiniões registadas na All-Shop.',accent:'blue',
    body:<><div className="recap-symbol"><Star size={34}/></div><BigNumber value={data.rating===null?'—':data.rating.toLocaleString('pt-PT',{maximumFractionDigits:1})+' / 5'} label="Avaliação média da loja" small={data.ratings?number(data.ratings)+' avaliações de 2026':'Sem avaliações da loja no período.'}/><div className="recap-pair"><Metric label="AllPoints creditados" value={number(data.points)} detail="Histórico disponível"/><Metric label="Clientes identificados" value={number(m.customers)}/></div></>};
  return [intro,activity,favorites,months,trust,{title:'Obrigado por fazerem parte!',subtitle:'2027 — Um novo nível está a chegar.',accent:'orange',body:<><div className="recap-symbol"><Gift size={34}/></div><div className="recap-summary-grid"><Metric label="Encomendas entregues" value={number(m.orders)}/><Metric label="Artigos identificados" value={number(m.units)}/><Metric label="Clientes identificados" value={number(m.customers)}/><Metric label="Avaliação da loja" value={data.rating===null?'—':data.rating.toLocaleString('pt-PT',{maximumFractionDigits:1})+' / 5'}/></div></>}];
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
  box(70,560,'Artigos identificados',number(data.store.units));box(560,560,'Clientes identificados',number(data.store.customers));
  box(70,780,'Filamentos identificados',number(data.store.filaments));box(560,780,'Avaliação da loja',data.rating===null?'—':data.rating.toLocaleString('pt-PT',{maximumFractionDigits:1})+' / 5');
  line('Obrigado por fazerem parte!',70,1095,47);line('2027 — Um novo nível está a chegar.',70,1160,32,'#fdba74');
  line('Dados até '+date(data.asOf)+' · All-Shop.net',70,1270,23,'#dbeafe','400');
  const link=document.createElement('a');link.download='All-Shop-Recap-'+data.year+'.png';link.href=canvas.toDataURL('image/png');link.click();
}
export default function AnnualRecap({data,email}:{data:AdminSnapshot;email:string}){
  const recap=useMemo(()=>buildAnnualRecap(data),[data]);
  const [profile,setProfile]=useState<RecapProfile>(()=>adminFromAlias(email)??'filipe');
  const [step,setStep]=useState(0);
  const [downloadError,setDownloadError]=useState('');
  const slides=makeSlides(recap,profile),slide=slides[step],store=profile==='loja';
  const select=(next:RecapProfile)=>{setProfile(next);setStep(0);setDownloadError('');};
  const choose=(n:number)=>setStep(Math.max(0,Math.min(slides.length-1,n)));
  const cutoff=date(recap.asOf);
  return <div className="recap-preview" data-testid="annual-recap">
    <div className="recap-toolbar"><div><h2>O ano em retrospectiva</h2><p>Dados reais, em leitura · 01/01/{recap.year} a {cutoff}</p></div><span className="recap-test-tag">Pré-visualização privada</span></div>
    <div className="recap-selector" role="group" aria-label="Escolher recap">
      {(['filipe','colega','loja'] as const).map(id=><button type="button" className={id===profile?'active':''} aria-pressed={id===profile} key={id} onClick={()=>select(id)}><span className="recap-profile-icon">{id==='loja'?<ShoppingBag size={21}/>:<UsersRound size={21}/>}</span><span><strong>{recap.labels[id]}</strong><small>{id==='loja'?'Resumo da loja · partilhável':'Resumo individual · privado'}</small></span>{id===profile&&<span className="recap-selected">Selecionado</span>}</button>)}
    </div>
    <div className="recap-story-shell">
      <div className="recap-story" data-accent={slide.accent} aria-label={'Recap '+recap.labels[profile]} onKeyDown={e=>{if(e.key==='ArrowRight'){e.preventDefault();choose(step+1);}else if(e.key==='ArrowLeft'){e.preventDefault();choose(step-1);}}}>
        <div className="recap-orbit" aria-hidden="true"/>
        <div className="recap-story-head"><span className="recap-brand">All<span>-Shop</span></span><span>{recap.year} RECAP</span></div>
        <div className="recap-progress" role="group" aria-label="Páginas do recap">{slides.map((item,i)=><button type="button" key={i} className={i<=step?'filled':''} aria-current={i===step?'step':undefined} aria-label={'Página '+(i+1)+': '+item.title} onClick={()=>choose(i)}/>)}</div>
        <div className="recap-story-content" key={profile+'-'+step} aria-live="polite">
          <h3>{slide.title}</h3><p className="recap-subtitle">{slide.subtitle}</p>
          <div className="recap-story-body">{slide.body}</div>
        </div>
        <div className="recap-story-footer"><button type="button" disabled={step===0} onClick={()=>choose(step-1)} aria-label="Anterior"><ArrowLeft size={18}/></button><span>{step+1} de {slides.length}</span>{step<slides.length-1?<button type="button" onClick={()=>choose(step+1)} aria-label="Seguinte"><ArrowRight size={18}/></button>:<button type="button" onClick={()=>choose(0)} aria-label="Rever recap"><ArrowRight size={18}/></button>}</div>
      </div>
      <aside className="recap-index" aria-label="Resumo das páginas">
        <h3>{recap.labels[profile]} · {recap.year}</h3>
        {slides.map((item,i)=><button type="button" key={i} aria-current={i===step?'step':undefined} onClick={()=>choose(i)}><span>{i+1}</span>{item.title}<ArrowRight size={15}/></button>)}
        {store&&<button type="button" className="recap-download" onClick={()=>{try{saveStoreImage(recap);setDownloadError('');}catch(e){setDownloadError(e instanceof Error?e.message:'Não foi possível guardar a imagem.');}}}><Download size={18}/> Guardar imagem da loja</button>}
        {downloadError&&<p role="alert">{downloadError}</p>}
      </aside>
    </div>
    <div className="recap-method"><CalendarDays size={20}/><div><strong>Como são calculados os números?</strong><p>Conta encomendas com data de {recap.year} e estado Entregue; exclui canceladas, devolvidas e pré-reservas não concluídas. Artigos e clientes são os identificados no histórico. O ano ainda pode estar em curso.</p>{!store&&<p>Uma entrega é associada ao autor administrativo da criação manual, se identificado; caso contrário, à preparação registada (Admin1, Admin2, e-mails ou histórico de auditoria). Preparações e criações são mostradas separadamente. Isto mede acompanhamento registado, não a origem comercial de todas as vendas. {number(recap.unassigned)} de {number(recap.store.orders)} entregas sem autoria atribuível.</p>}{recap.undatedDelivered>0&&<p>{number(recap.undatedDelivered)} entregas sem data válida ficaram fora do período.</p>}{store&&<p>O resumo partilhável não inclui nomes, contactos, valores de compra, custos ou margens. Nenhum dado é alterado nem publicado automaticamente.</p>}</div></div>
  </div>;
}
