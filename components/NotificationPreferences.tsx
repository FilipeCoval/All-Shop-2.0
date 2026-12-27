import { useState,useEffect } from 'react';
import { doc,updateDoc } from 'firebase/firestore';
import { modularDb } from '../services/firebaseConfig';
import type { User } from '../types';
import type { NotificationKind,CustomerNotificationPreferences } from '../src/domain/customerNotifications';
const entries:{key:NotificationKind;label:string;description:string}[]=[
 {key:'orders',label:'Encomendas',description:'Estado, expedição e levantamento.'},
 {key:'preorders',label:'Pré-reservas',description:'Novidades e expedição das pré-reservas.'},
 {key:'support',label:'Suporte',description:'Respostas às tuas mensagens.'},
 {key:'stock',label:'Stock',description:'Alertas de reposição.'},
 {key:'campaigns',label:'Campanhas e recompensas',description:'Promoções e ofertas do teu escalão.'},
 {key:'news',label:'Novidades da loja',description:'Novos produtos e anúncios.'},
 {key:'level',label:'Mudança de escalão',description:'Preferência para o novo programa.'},
 {key:'coins',label:'AllCoins',description:'Preferência para o novo programa.'},
 {key:'referral',label:'Recomendações',description:'Preferência para o novo programa.'},
];
export default function NotificationPreferences({user}:{user:User}) {
 const [prefs,setPrefs]=useState<CustomerNotificationPreferences>(user.notificationPreferences??{});
 const [saving,setSaving]=useState(false),[error,setError]=useState('');
 useEffect(()=>{setPrefs(user.notificationPreferences??{});},[user.uid,user.notificationPreferences]);
 async function save(key:NotificationKind,checked:boolean){
  if(saving)return;setSaving(true);setError('');const old=prefs,next={...prefs,[key]:checked};setPrefs(next);
  try{await updateDoc(doc(modularDb,'users',user.uid),{['notificationPreferences.'+key]:checked});}
  catch{setPrefs(old);setError('Não foi possível guardar a preferência.');}
  finally{setSaving(false);}
 }
 return <div className="p-6 border-t border-gray-100 dark:border-slate-800 space-y-3">
 <h3 className="font-bold dark:text-white">Preferências de notificações</h3>
 <p className="text-sm text-gray-500 dark:text-slate-400">Escolhe os avisos que queres receber. A autorização do aparelho continua necessária. Stock, campanhas e novidades dependem também da ativação na conta.</p>
 {entries.map(({key,label,description})=><label key={key} className="flex items-center justify-between gap-4 py-2 border-b border-gray-100 dark:border-slate-800"><span><strong className="block text-sm dark:text-white">{label}</strong><span className="text-xs text-gray-500 dark:text-slate-400">{description}</span></span><input type="checkbox" className="h-5 w-5 accent-orange-600 shrink-0" disabled={saving} checked={prefs[key]!==false} onChange={event=>void save(key,event.target.checked)}/></label>)}
 {error&&<p role="alert" className="text-red-500 text-sm">{error}</p>}
 </div>;
}
