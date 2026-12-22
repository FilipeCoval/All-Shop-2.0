import {useEffect,useState} from 'react';
import {Award,Eye,Star} from 'lucide-react';
import type {LoyaltyDemo} from '../../domain/loyaltyPreview';
import {accountFor} from '../../domain/loyaltyPreview';
import {closeDemoAchievementYear,demoAchievementHistory,demoAchievementProjection,demoAchievementsPublic,demoAchievementYear,setDemoAchievementsPublic} from '../../domain/demoAchievements';
import {AchievementBadge,AchievementBadges} from '../achievements/AchievementBadge';
import {loadDemo,persistDemo,subscribeDemo,rememberDemoCustomer,rememberedDemoCustomer} from './loyaltyDemoStorage';
import './loyaltyPreview.css';

type Commit=(update:(state:LoyaltyDemo)=>LoyaltyDemo,message:string)=>void;
const shortName=(name:string)=>{const parts=name.trim().split(/\s+/);return parts.length>1?parts[0]+' '+parts[parts.length-1][0]+'.':parts[0];};

export function AchievementReviewExample({demo,customerId}:{demo:LoyaltyDemo;customerId:string}){
 const c=demo.customers.find(x=>x.id===customerId);
 if(!c)return null;
 const medals=demoAchievementsPublic(demo,customerId)?demoAchievementHistory(demo,customerId):[];
 return <div className="achievement-review" data-testid="achievement-review-example">
    <span className="achievement-review-example">Exemplo de avaliação · cliente fictício</span>
    <div className="achievement-review-header"><span className="achievement-review-avatar">{c.name.charAt(0)}</span><strong className="achievement-review-name">{shortName(c.name)}</strong><AchievementBadges medals={medals}/></div>
    <div className="achievement-review-stars" aria-label="5 de 5 estrelas">{[1,2,3,4,5].map(i=><Star key={i} size={15} fill="currentColor"/>)}</div>
    <p>Excelente atendimento e entrega rápida!</p>
 </div>;
}

export function AchievementCollection({demo,customerId,commit,showReview=true}:{demo:LoyaltyDemo;customerId:string;commit:Commit;showReview?:boolean}){
 const history=demoAchievementHistory(demo,customerId),projection=demoAchievementProjection(demo,customerId);
 const visible=demoAchievementsPublic(demo,customerId),year=demoAchievementYear(demo);
 return <section className="lp-card achievement-collection" data-testid="achievement-collection">
   <div className="achievement-heading"><Award size={25}/><div><h2>As minhas conquistas</h2><p className="achievement-muted">Uma medalha por ano. Os teus escalões de anos anteriores ficam guardados.</p></div></div>
   <div className="achievement-medals">
     {history.map(medal=><AchievementBadge key={medal.year} medal={medal} large/>)}
     {projection&&<AchievementBadge key={projection.year} medal={projection} large provisional/>}
     {!history.length&&!projection&&<p className="achievement-muted">Faz a tua primeira compra confirmada para começares a coleção.</p>}
   </div>
   <p className="achievement-muted">Histórico fictício de 2026 · A medalha de {year} é uma previsão. A conquista fica definitiva quando o ano simulado é fechado.</p>
   <label className="achievement-visibility"><span><strong>Mostrar conquistas nas avaliações</strong><span className="achievement-muted">Apenas as medalhas anuais confirmadas aparecem junto ao teu nome.</span></span><input type="checkbox" checked={visible} onChange={e=>{const show=e.target.checked;commit(d=>setDemoAchievementsPublic(d,customerId,show),'Visibilidade das conquistas guardada neste teste.');}}/></label>
   {showReview&&<AchievementReviewExample demo={demo} customerId={customerId}/>}
 </section>;
}

export function AchievementYearAdmin({demo,commit}:{demo:LoyaltyDemo;commit:Commit}){
 const year=demoAchievementYear(demo);
 const medals=demo.customers.reduce((sum,c)=>sum+demoAchievementHistory(demo,c.id).length,0);
 return <section className="lp-card achievement-collection" data-testid="achievement-year-admin">
   <div className="achievement-heading"><Award size={25}/><div><h2>Conquistas anuais</h2><p className="achievement-muted">Ano simulado: {year} · {medals} medalhas confirmadas no histórico de teste.</p></div></div>
   <p className="achievement-muted">Fecha o ano para guardar o escalão atual de cada cliente com compras confirmadas. As medalhas anteriores mantêm-se, mesmo que o nível mude.</p>
   <div className="lp-flex"><button type="button" className="lp-btn primary" disabled={year>=2100} onClick={()=>{if(window.confirm('Fechar '+year+' apenas na simulação e guardar as medalhas?'))commit(closeDemoAchievementYear,'Ano '+year+' fechado na simulação. Medalhas guardadas.');}}>Simular fecho de {year}</button></div>
   <p className="achievement-muted">Não fecha o ano real, não altera os escalões nem publica medalhas na loja.</p>
 </section>;
}

function useDemoAchievementProfile(){
 const [demo,setDemo]=useState(loadDemo);
 const queryCustomer=()=>new URLSearchParams(window.location.hash.split('?')[1]).get('demoCustomer');
 const [id,setId]=useState(()=>rememberedDemoCustomer(demo,queryCustomer()));
 const [notice,setNotice]=useState('');
 useEffect(()=>subscribeDemo(setDemo),[]);
 useEffect(()=>{const onHash=()=>{const requested=queryCustomer();if(requested)setId(rememberedDemoCustomer(loadDemo(),requested));};window.addEventListener('hashchange',onHash);return()=>window.removeEventListener('hashchange',onHash);},[]);
 const change=(next:string)=>{setId(next);rememberDemoCustomer(next);setNotice('');};
 const commit:Commit=(update,message)=>{try{const next=update(loadDemo());persistDemo(next);setDemo(next);setNotice(message);}catch{setNotice('Não foi possível guardar a simulação neste navegador.');}};
 return {demo,id,change,commit,notice};
}
export function ProfileAchievementsPreview(){
 const {demo,id,change,commit,notice}=useDemoAchievementProfile();
 return <div className="lp-app lp-store lp-compact"><div className="lp-card achievement-collection"><div className="achievement-preview-selector"><div><strong>Conquistas · modo de demonstração</strong><p className="achievement-muted">Dados fictícios, sem alterar a conta real.</p></div><label className="achievement-muted">Cliente de teste <select aria-label="Cliente de teste para conquistas" value={id} onChange={e=>change(e.target.value)}>{demo.customers.map(c=><option key={c.id} value={c.id}>{c.name} · {accountFor(demo,c.id).level}</option>)}</select></label></div></div><AchievementCollection customerId={id} demo={demo} commit={commit}/>{notice&&<p role="status" className="achievement-muted">{notice}</p>}</div>;
}
/** Clearly separated from actual customer reviews. It never writes a review. */
export function ReviewAchievementsPreview(){
 const {demo,id,change}=useDemoAchievementProfile();
 return <section className="achievement-collection" data-testid="review-achievements-preview" aria-label="Demonstração de conquistas nas avaliações"><div className="achievement-preview-selector"><p className="achievement-muted"><Eye size={14} className="inline"/> Pré-visualização das conquistas (não é uma avaliação real)</p><label className="achievement-muted">Cliente de teste <select aria-label="Cliente de teste para exemplo de avaliação" value={id} onChange={e=>change(e.target.value)}>{demo.customers.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label></div><AchievementReviewExample demo={demo} customerId={id}/></section>;
}
