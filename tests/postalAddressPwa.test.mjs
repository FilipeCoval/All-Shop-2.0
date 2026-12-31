import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { readFile, appendFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { createServer } from 'node:http';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
async function fixtureBuild(tag){
 const outDir='.tools/postal-pwa-'+tag;
 await build({configFile:false,logLevel:'error',plugins:[react(),tailwindcss(),{
  name:'isolated-checkout-pwa',
  transform(source,id){if(id.endsWith('/tests/directCheckoutPreview.tsx'))return source+'\nconsole.info("worker-fixture-'+tag+'");';},
  transformIndexHtml:{order:'pre',handler:()=>'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/tests/directCheckoutPreview.tsx"></script></body></html>'},
 },VitePWA({registerType:'autoUpdate',injectRegister:false,manifest:false,strategies:'injectManifest',srcDir:'src/pwa',filename:'sw.ts',injectManifest:{rollupFormat:'iife'}})],build:{outDir,emptyOutDir:true,rollupOptions:{output:{entryFileNames:'assets/loja-[hash].js'}}}});
 await appendFile(resolve(outDir,'sw.js'),`\nself.addEventListener('message',event=>{if(event.data?.type==='TEST_VERSION')event.ports[0]?.postMessage('${tag}');});`);
 return resolve(outDir);
}
const first=await fixtureBuild('A'),second=await fixtureBuild('B');let active=first;
const firstHtml=await readFile(resolve(first,'index.html'),'utf8');const oldAsset=firstHtml.match(/src="([^" ]+loja-[^" ]+\.js)"/)[1];const oldSource=await readFile(resolve(first,'.'+oldAsset),'utf8');
const server=createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost');res.setHeader('Cache-Control','no-store');
  if(url.pathname==='/admin-build.json'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({version:active===first?'fixture-A':'fixture-B'}));return;}
  const path=resolve(active,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)));
  if(!path.startsWith(active+sep)){res.statusCode=404;res.end();return;}
  const data=await readFile(path);res.setHeader('Content-Type',({'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp'})[extname(path)]||'application/octet-stream');res.end(data);
 }catch{res.statusCode=404;res.end();}
});
await new Promise(resolve=>server.listen(5188,'127.0.0.1',resolve));const browser=await chromium.launch({headless:true,channel:'chrome'});
try{
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'});
 await context.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:5188')?route.continue():route.abort());
 const page=await context.newPage();const releases=[];page.on('console',message=>{if(message.text().includes('worker-fixture-'))releases.push(message.text());});await page.goto('http://127.0.0.1:5188/');
 await page.evaluate(async()=>{await navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'});await navigator.serviceWorker.ready;});await page.reload();
 assert.ok(await page.evaluate(()=>Boolean(navigator.serviceWorker.controller)));
 assert.equal(await page.evaluate(async path=>(await fetch(path)).text(),oldAsset),oldSource);
 active=second;
 await page.evaluate(async()=>{
  const registration=await navigator.serviceWorker.getRegistration();
  await registration.update();
  const worker=registration.waiting||registration.installing;
  if(worker){
   if(worker.state==='installing')await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Install timeout')),15000);worker.addEventListener('statechange',()=>{if(['installed','activated'].includes(worker.state)){clearTimeout(timer);resolve();}});});
   worker.postMessage({type:'SKIP_WAITING'});
   if(worker.state!=='activated')await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Activation timeout')),15000);worker.addEventListener('statechange',()=>{if(worker.state==='activated'){clearTimeout(timer);resolve();}});});
  }
 });
 const controllerVersion=await page.evaluate(()=>new Promise(resolve=>{const channel=new MessageChannel();channel.port1.onmessage=event=>resolve(event.data);navigator.serviceWorker.controller.postMessage({type:'TEST_VERSION'},[channel.port2]);}));
 assert.equal(controllerVersion,'B','The second worker must control the old tab');
 // The deployment no longer contains this old hashed chunk. The new worker
 // must still supply it to the old tab from its versioned cache.
 assert.equal(await page.evaluate(async path=>{const r=await fetch(path);return r.ok?r.text():'';},oldAsset),oldSource);
 await context.setOffline(true);await page.reload();assert.ok(releases.at(-1)?.includes('worker-fixture-B'),'New worker serves the new offline shell');await page.getByRole('button',{name:'Continuar Compra'}).click();
 await page.getByLabel('C\u00f3digo postal *',{exact:true}).fill('2400135');await page.getByText('N\u00e3o foi poss\u00edvel consultar a morada.',{exact:false}).waitFor();
 await page.getByLabel('Localidade *',{exact:true}).fill('Leiria');await page.getByLabel('Rua *',{exact:true}).fill('Rua manual');
 assert.equal(await page.getByLabel('Localidade *',{exact:true}).inputValue(),'Leiria');assert.equal((await page.evaluate(()=>window.checkoutCalls)).length,0);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await context.close();
 console.log('Real built worker: two releases, activation without client deadlock, old hashed assets retained, offline checkout/address fallback passed. No real orders.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
