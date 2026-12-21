import {accountFor,initialLoyaltyDemo,validateLoyaltySettings,type LoyaltyDemo} from '../../domain/loyaltyPreview';

// Keep the same demonstration storage so previously tested orders and preferences are preserved.
const STORE_KEY = 'allshop-loyalty-preview-v2';
const CUSTOMER_KEY = 'allshop-loyalty-preview-customer';
const CHANGE_EVENT = 'allshop:loyalty-demo-changed';

export function loadDemo(): LoyaltyDemo {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY)||'null') as LoyaltyDemo|null;
    if (saved?.version===2 && Array.isArray(saved.customers) && saved.customers.length===8 && Array.isArray(saved.orders) && Array.isArray(saved.vouchers) && Number.isSafeInteger(saved.day) && Number.isSafeInteger(saved.nextId)) {
      validateLoyaltySettings(saved.settings); saved.customers.forEach(c=>accountFor(saved,c.id));
      const defaults=initialLoyaltyDemo();
      return {...saved,notifications:saved.notifications??[],campaigns:saved.campaigns??defaults.campaigns?.map(c=>({...c,startDay:c.startDay+saved.day,endDay:c.endDay+saved.day})),supportRequests:saved.supportRequests??[],preorderOffers:saved.preorderOffers??defaults.preorderOffers,preorderRequests:saved.preorderRequests??[]};
    }
  } catch { /* Corrupt or inaccessible test storage: begin cleanly. */ }
  return initialLoyaltyDemo();
}

export function persistDemo(next:LoyaltyDemo) {
  window.localStorage.setItem(STORE_KEY,JSON.stringify(next));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function subscribeDemo(onChange:(demo:LoyaltyDemo)=>void) {
  const sync=()=>onChange(loadDemo());
  const onStorage=(event:StorageEvent)=>{if(event.key===STORE_KEY||event.key===null)sync();};
  window.addEventListener('storage',onStorage);
  window.addEventListener(CHANGE_EVENT,sync);
  return ()=>{window.removeEventListener('storage',onStorage);window.removeEventListener(CHANGE_EVENT,sync);};
}

export function rememberedDemoCustomer(demo:LoyaltyDemo,requested?:string|null):string {
  let remembered:string|null=null;
  try {remembered=window.sessionStorage.getItem(CUSTOMER_KEY);} catch { /* Optional session storage. */ }
  return [requested,remembered,'ana'].find((id):id is string=>!!id&&demo.customers.some(c=>c.id===id))??demo.customers[0].id;
}

export function rememberDemoCustomer(id:string) {
  try {window.sessionStorage.setItem(CUSTOMER_KEY,id);} catch { /* Optional session storage. */ }
}
