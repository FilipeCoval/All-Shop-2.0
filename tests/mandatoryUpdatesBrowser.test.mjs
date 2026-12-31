import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
const {chromium,devices}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const template=await readFile('index.html','utf8'),helper=await readFile('public/automatic-worker.js','utf8');
const A='dpl_TESTAAAA',B='dpl_TESTBBBB',C='dpl_TESTCCCC',D='dpl_TESTDDDD';
let version=A,failure=false,cachedHtml='',cachedJs=false,releaseBoot;
const holdBoot=new Promise(resolve=>{releaseBoot=resolve;});
const bundles=new Map(),counts={profile:0,order:0,legacy:0};
async function bundle(current){
 if(!bundles.has(current)){
  const result=await build({write:false,bundle:true,format:'esm',define:{__APP_BUILD_VERSION__:JSON.stringify(current),'import.meta.env.DEV':'false'},stdin:{resolveDir:process.cwd(),contents:`
   import{startRequiredBuildUpdates,setStoreUpdateHold}from'./src/pwa/requiredBuild.ts';
   const legacy=new URLSearchParams(location.search).has('legacy');
   if(!legacy)startRequiredBuildUpdates();
   document.documentElement.dataset.storeReady='true';document.body.dataset.build=${JSON.stringify(current)};
   document.getElementById('root').innerHTML='<p id="build">${current}</p><form id="profile"><input aria-label="Profile name"/><button>Save profile</button></form><button id="open">Open checkout</button><button id="browse">Browse</button><span id="visits">0</span><button id="old">Legacy request</button>';
   document.getElementById('browse').onclick=()=>document.getElementById('visits').textContent=String(Number(document.getElementById('visits').textContent)+1);
   document.getElementById('profile').onsubmit=async event=>{event.preventDefault();const saved=event.target.querySelector('input').value;await(await fetch('/api/mock-order?kind=profile',{method:'POST'})).json();sessionStorage.setItem('profileSaved','yes');sessionStorage.setItem('savedName',saved);};
   document.getElementById('open').onclick=()=>{setStoreUpdateHold('checkout',true);const box=document.createElement('div');box.dataset.storeCheckout='';box.innerHTML='<input aria-label="Checkout name"/><button id="send">Submit order</button><button id="close">Close checkout</button>';document.getElementById('root').appendChild(box);document.getElementById('send').onclick=async()=>{await(await fetch('/api/mock-order?kind=order',{method:'POST'})).json();sessionStorage.setItem('receipt','confirmed');};document.getElementById('close').onclick=()=>{sessionStorage.setItem('checkoutDraft',box.querySelector('input').value);box.remove();setStoreUpdateHold('checkout',false);};};
   let pending=Promise.resolve();document.getElementById('old').onclick=()=>{pending=fetch('/api/mock-order?kind=legacy',{method:'POST'}).then(r=>r.json()).then(()=>{sessionStorage.setItem('legacyReceipt','confirmed');});};
   if(legacy)navigator.serviceWorker.addEventListener('message',async event=>{if(event.data?.type!=='ALLSHOP_WORKER_UPGRADE'||!event.ports[0])return;const port=event.ports[0];if(event.data.version===${JSON.stringify(current)}){port.postMessage('current');return;}port.postMessage('handling');sessionStorage.setItem('legacyDraft','preserved');await pending;port.postMessage('ready');});
   navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'});
  `}});bundles.set(current,result.outputFiles[0].text);
 }
 return bundles.get(current);
}
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost');res.setHeader('Cache-Control','no-store');
 if(url.pathname==='/admin-build.json'){res.statusCode=failure?503:200;res.setHeader('Content-Type','application/json');res.end(JSON.stringify({version}));return;}
 if(url.pathname==='/automatic-worker.js'){res.setHeader('Content-Type','application/javascript');res.end(helper);return;}
 if(url.pathname==='/sw.js'){res.setHeader('Content-Type','application/javascript');res.end(`importScripts('/automatic-worker.js');const release=${JSON.stringify(version)};self.addEventListener('message',e=>{if(e.data?.type==='SKIP_WAITING')self.skipWaiting();});`);return;}
 if(url.pathname.startsWith('/assets/loja-')){if(url.searchParams.has('slow'))await holdBoot;res.setHeader('Content-Type','application/javascript');res.end(await bundle(cachedJs?C:url.pathname.slice(13,-3)));return;}
 if(url.pathname==='/api/mock-order'){counts[url.searchParams.get('kind')]++;await new Promise(resolve=>setTimeout(resolve,url.searchParams.get('kind')==='legacy'?5000:1500));res.setHeader('Content-Type','application/json');res.end('{"ok":true}');return;}
 if(url.pathname.startsWith('/brand/')){res.setHeader('Content-Type','image/png');res.end(await readFile('public/brand/all-shop-logo.png'));return;}
 res.setHeader('Content-Type','text/html');res.end(template.replace('src="/index.tsx"',`src="/assets/loja-${cachedHtml||version}.js${url.searchParams.has('slow')?'?slow=1':''}"`));
});
await new Promise(resolve=>server.listen(5189,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true,channel:'chrome'});await mkdir('.tools',{recursive:true});
try{
 const plainContext=await browser.newContext({javaScriptEnabled:false});const plain=await plainContext.newPage();await plain.goto('http://127.0.0.1:5189/');assert.ok(await plain.locator('[data-static-store-intro]').isVisible());await plainContext.close();
 for(const[name,width]of[['desktop',1440],['mobile-web',390],['mobile-pwa',390]]){
  version=A;failure=false;cachedHtml='';cachedJs=false;
  const context=await browser.newContext({...(width===390?devices['Pixel 7']:{}),viewport:{width,height:844},serviceWorkers:'allow'});
  if(name==='mobile-pwa')await context.addInitScript(()=>{const original=matchMedia.bind(window);window.matchMedia=q=>q==='(display-mode: standalone)'?{...original(q),matches:true}:original(q);});
  const page=await context.newPage();page.setDefaultTimeout(20000);
  const loaded=(p,v)=>p.waitForFunction(v=>document.body.dataset.build===v,v,{timeout:25000});
  if(name==='desktop'){await page.goto('http://127.0.0.1:5189/?slow=1',{waitUntil:'commit'});await page.locator('[data-static-store-intro]').waitFor({state:'attached'});assert.equal(await page.locator('[data-static-store-intro]').isVisible(),false);releaseBoot();}else await page.goto('http://127.0.0.1:5189/');
  await loaded(page,A);await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
  const form=await context.newPage();form.setDefaultTimeout(20000);await form.goto('http://127.0.0.1:5189/');await loaded(form,A);await form.getByLabel('Profile name').fill('Draft must survive');
  const legacy=await context.newPage();legacy.setDefaultTimeout(20000);await legacy.goto('http://127.0.0.1:5189/?legacy=1');await loaded(legacy,A);await legacy.getByRole('button',{name:'Legacy request',exact:true}).click();
  version=B;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await loaded(page,B);await loaded(legacy,B);assert.equal(await legacy.evaluate(()=>sessionStorage.getItem('legacyDraft')),'preserved');assert.equal(await legacy.evaluate(()=>sessionStorage.getItem('legacyReceipt')),'confirmed');
  assert.equal(await form.evaluate(()=>document.body.dataset.build),A);assert.equal(await form.getByLabel('Profile name').inputValue(),'Draft must survive');assert.ok(await form.locator('#root').isVisible());
  await form.getByRole('button',{name:'Save profile',exact:true}).click();await form.getByLabel('Profile name').fill('Edited during request');await form.waitForTimeout(2300);assert.equal(await form.evaluate(()=>document.body.dataset.build),A);assert.equal(await form.getByLabel('Profile name').inputValue(),'Edited during request');await form.getByRole('button',{name:'Save profile',exact:true}).click();await loaded(form,B);assert.equal(await form.evaluate(()=>sessionStorage.getItem('savedName')),'Edited during request');assert.equal(await form.evaluate(()=>sessionStorage.getItem('profileSaved')),'yes');
  await page.getByRole('button',{name:'Open checkout',exact:true}).click();await page.getByLabel('Checkout name').fill('Order draft');await page.getByRole('button',{name:'Submit order',exact:true}).click();
  version=C;await form.evaluate(()=>window.dispatchEvent(new Event('focus')));await loaded(form,C);
  assert.equal(await page.evaluate(()=>document.body.dataset.build),B);assert.equal(await page.getByLabel('Checkout name').inputValue(),'Order draft');await page.waitForFunction(()=>sessionStorage.getItem('receipt')==='confirmed',undefined,{timeout:10000});assert.equal(await page.evaluate(()=>sessionStorage.getItem('receipt')),'confirmed');assert.ok(await page.locator('#root').isVisible());
  await page.getByRole('button',{name:'Close checkout',exact:true}).click();await loaded(page,C);assert.equal(await page.evaluate(()=>sessionStorage.getItem('checkoutDraft')),'Order draft');assert.equal(await page.evaluate(()=>sessionStorage.getItem('receipt')),'confirmed');
  failure=true;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.waitForTimeout(500);await page.getByRole('button',{name:'Browse',exact:true}).click();assert.equal(await page.locator('#visits').innerText(),'1');assert.ok(await page.locator('#root').isVisible());
  await context.setOffline(true);await page.evaluate(()=>window.dispatchEvent(new Event('focus')));assert.ok(await page.locator('#root').isVisible());await context.setOffline(false);failure=false;
  version=D;cachedHtml=C;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.waitForTimeout(3000);assert.equal(await page.evaluate(()=>document.body.dataset.build),C);assert.ok(await page.locator('#root').isVisible());
  cachedHtml='';cachedJs=true;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.waitForTimeout(1000);assert.equal(await page.evaluate(()=>document.body.dataset.build),C);
  cachedJs=false;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await loaded(page,D);await page.waitForTimeout(2000);assert.equal(await page.evaluate(()=>document.body.dataset.build),D);assert.equal(await page.locator('#store-update-gate').count(),0);
  await context.close();console.log(name+': silent preparation, busy forms/checkout, legacy request, cache/network recovery and no stuck banner passed');
 }
 assert.deepEqual(counts,{profile:6,order:3,legacy:3},'Requests were never replayed');
 console.log('Background updates passed: one simulated request per action, no real orders, no navigation blocking.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
