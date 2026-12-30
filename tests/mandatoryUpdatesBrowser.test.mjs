import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const template = await readFile('index.html', 'utf8');
const helper = await readFile('public/automatic-worker.js', 'utf8');
let version = 'v1', metadataFailure = false, writes = 0, releaseBoot;
const delayedBoot = new Promise(resolve => { releaseBoot = resolve; });
const bundles = new Map();
async function bundle(current) {
  if (!bundles.has(current)) {
    const result = await build({ write: false, bundle: true, format: 'esm',
      define: { __APP_BUILD_VERSION__: JSON.stringify(current), 'import.meta.env.DEV': 'false' },
      stdin: { resolveDir: process.cwd(), contents: `
        import {startRequiredBuildUpdates} from './src/pwa/requiredBuild.ts';
        if(!new URLSearchParams(location.search).has('legacy'))startRequiredBuildUpdates();
        document.documentElement.dataset.storeReady='true';
        document.body.dataset.build=${JSON.stringify(current)};
        sessionStorage.setItem('boots', String(Number(sessionStorage.getItem('boots') || 0) + 1));
        document.getElementById('root').innerHTML='<p>Store ${current}</p><button id="write">Submit simulated order</button>';
        document.getElementById('write').onclick=async()=>{await (await fetch('/api/mock-order',{method:'POST'})).json();sessionStorage.setItem('receipt','saved');};
        navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'});
      ` },
    });
    bundles.set(current, result.outputFiles[0].text);
  }
  return bundles.get(current);
}
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  res.setHeader('Cache-Control', 'no-store');
  if (url.pathname === '/admin-build.json') { res.statusCode = metadataFailure ? 503 : 200; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({version})); return; }
  if (url.pathname === '/automatic-worker.js') { res.setHeader('Content-Type', 'application/javascript'); res.end(helper); return; }
  if (url.pathname === '/sw.js') { res.setHeader('Content-Type', 'application/javascript'); res.end(`importScripts('/automatic-worker.js');const release=${JSON.stringify(version)};self.addEventListener('fetch',e=>{if(e.request.mode==='navigate')e.respondWith(fetch(e.request,{cache:'no-store'}));});`); return; }
  if (url.pathname.startsWith('/fixture-')) { if(url.searchParams.has('slow')) await delayedBoot; res.setHeader('Content-Type', 'application/javascript'); res.end(await bundle(url.pathname.slice(9,-3))); return; }
  if (url.pathname === '/api/mock-order') { writes++; await new Promise(resolve => setTimeout(resolve,1000)); res.setHeader('Content-Type','application/json'); res.end('{"ok":true}'); return; }
  if (url.pathname.startsWith('/brand/')) { res.setHeader('Content-Type','image/png'); res.end(await readFile('public/brand/all-shop-logo.png')); return; }
  res.setHeader('Content-Type','text/html');
  res.end(template.replace('src="/index.tsx"', `src="/fixture-${version}.js${url.searchParams.has('slow')?'?slow=1':''}"`));
});
await new Promise(resolve => server.listen(5189,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true,channel:'chrome'});
await mkdir('.tools',{recursive:true});
try {
  const noScript=await browser.newContext({javaScriptEnabled:false});
  const plain=await noScript.newPage();await plain.goto('http://127.0.0.1:5189/');
  assert.ok(await plain.locator('[data-static-store-intro]').isVisible(),'SEO/no-JS content retained');
  await noScript.close();
  for(const [name,width] of [['desktop',1440],['mobile-pwa',390]]){
    version='v1';metadataFailure=false;
    const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:'allow'});
    if(width===390)await context.addInitScript(()=>{const original=matchMedia.bind(window);window.matchMedia=q=>q==='(display-mode: standalone)'?{...original(q),matches:true}:original(q);});
    const page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>console.log('Fixture error:',e.message));
    if(name==='desktop'){
      await page.goto('http://127.0.0.1:5189/?slow=1',{waitUntil:'commit'});
      await page.locator('[data-static-store-intro]').waitFor({state:'attached'});
      assert.equal(await page.locator('[data-static-store-intro]').isVisible(),false,'No SEO flash while JS is delayed');
      assert.ok(await page.locator('#store-startup').isVisible());
      await page.screenshot({path:'.tools/store-clean-startup.png'});releaseBoot();
    }else await page.goto('http://127.0.0.1:5189/');
    await page.waitForFunction(()=>document.body.dataset.build==='v1'&&!document.documentElement.dataset.requiredUpdate);
    await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
    const legacy=await context.newPage();legacy.setDefaultTimeout(20000);await legacy.goto('http://127.0.0.1:5189/?legacy=1');
    await legacy.waitForFunction(()=>document.body.dataset.build==='v1');
    console.log(name, 'initial ready');
    version='v2';
    const fresh=await context.newPage();fresh.setDefaultTimeout(20000);await fresh.goto('http://127.0.0.1:5189/?fresh=1');await fresh.waitForFunction(()=>document.body.dataset.build==='v2');
    await page.evaluate(async()=>{await (await navigator.serviceWorker.getRegistration()).update();});
    await page.waitForFunction(()=>document.body.dataset.build==='v2');
    await legacy.waitForFunction(()=>document.body.dataset.build==='v2');
    assert.equal(await fresh.evaluate(()=>sessionStorage.getItem('boots')),'1','A tab already on the latest build must not reload for worker activation');await fresh.close();
    await page.getByRole('button',{name:'Submit simulated order'}).click();
    await page.waitForTimeout(100);
    console.log(name, 'upgraded to v2');
    version='v3';await page.evaluate(async()=>{await (await navigator.serviceWorker.getRegistration()).update();});
    await page.waitForFunction(()=>document.body.dataset.build==='v3');
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('receipt')),'saved','In-flight response processed before update');
    console.log(name, 'write and v3 ready');
    metadataFailure=true;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(()=>document.documentElement.dataset.requiredUpdate==='offline');
    assert.equal(await page.getByRole('button',{name:'Submit simulated order'}).isVisible(),false,'Unverifiable release cannot transact');
    metadataFailure=false;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(()=>!document.documentElement.dataset.requiredUpdate);
    await context.setOffline(true);
    await page.waitForFunction(()=>document.documentElement.dataset.requiredUpdate==='offline');
    assert.equal(await page.locator('#root').isVisible(),false);
    await context.setOffline(false);
    await page.waitForFunction(()=>!document.documentElement.dataset.requiredUpdate);
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(()=>document.body.dataset.build),'v3','No update loop');
    await context.close();
  }
  assert.equal(writes,2,'Exactly one simulated submission per device; never repeated on reload');
  console.log('Clean startup/no-JS SEO; desktop/mobile standalone automatic two-tab upgrades including legacy clients, in-flight write protection, offline/error blocking and recovery passed. No real orders.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
