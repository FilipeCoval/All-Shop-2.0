import {useEffect,useState} from 'react';
import {accountFor,type LoyaltyDemo} from '../../domain/loyaltyPreview';
import {DemoNotificationPreferences} from './LoyaltyInsights';
import {loadDemo,persistDemo,subscribeDemo,rememberDemoCustomer,rememberedDemoCustomer} from './loyaltyDemoStorage';
import './loyaltyPreview.css';

export function ProfileNotificationSettings(){
  const [demo,setDemo]=useState(loadDemo);
  const [customerId,setCustomerId]=useState(()=>rememberedDemoCustomer(demo,new URLSearchParams(window.location.hash.split('?')[1]).get('demoCustomer')));
  const [notice,setNotice]=useState<{message:string;error?:boolean}|null>(null);
  useEffect(()=>subscribeDemo(setDemo),[]);
  useEffect(()=>{rememberDemoCustomer(customerId);},[customerId]);
  useEffect(()=>{
    const syncCustomer=()=>{
      const requested=new URLSearchParams(window.location.hash.split('?')[1]).get('demoCustomer');
      if(window.location.hash.startsWith('#account?')&&requested) {
        setCustomerId(rememberedDemoCustomer(loadDemo(),requested));
        setNotice(null);
      }
    };
    window.addEventListener('hashchange',syncCustomer);
    return ()=>window.removeEventListener('hashchange',syncCustomer);
  },[]);
  const commit=(update:(state:LoyaltyDemo)=>LoyaltyDemo,message:string)=>{
    try {
      const next=update(loadDemo());
      persistDemo(next);
      setDemo(next);
      setNotice({message});
    } catch {
      setNotice({message:'Não foi possível guardar as preferências de teste neste navegador.',error:true});
    }
  };
  return <div className="lp-app lp-store lp-compact">
    <div className="lp-testbar"><div className="lp-testbar-inner">
      <div className="lp-test-label"><span className="lp-test-dot"/><div><strong>Modo de demonstração</strong><small>Preferências de perfis fictícios</small></div></div>
      <label className="lp-profile"><span>Cliente de teste</span><select aria-label="Cliente de teste para notificações" value={customerId} onChange={e=>{setCustomerId(e.target.value);setNotice(null);}}>{demo.customers.map(c=><option key={c.id} value={c.id}>{c.name} · {accountFor(demo,c.id).level}</option>)}</select></label>
    </div></div>
    <DemoNotificationPreferences demo={demo} customerId={customerId} commit={commit}/>
    {notice&&<p role={notice.error?'alert':'status'} className={notice.error?'lp-error':'text-sm font-bold text-green-700 dark:text-green-400'}>{notice.message}</p>}
  </div>;
}
