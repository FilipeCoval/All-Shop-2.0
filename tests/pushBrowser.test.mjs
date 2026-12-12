import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const server = await createServer({ server: { host: '127.0.0.1', port: 5185, strictPort: true }, plugins: [{
  name: 'isolated-web-push', enforce: 'pre',
  transform(source, id) {
    if (!id.replace(/\\/g, '/').endsWith('/services/firebaseConfig.ts')) return;
    let text = source.replace(/^import .* from 'firebase\/[^']+';\r?\n/gm, '').replace(/^import 'firebase\/[^']+';\r?\n/gm, '');
    text = text.replace("import { isNativePush, nativePushToken, subscribeNativePush } from '../src/native/nativePush';", 'const isNativePush=()=>false; const nativePushToken=async()=>null; const subscribeNativePush=()=>()=>{};');
    return `const initializeApp=()=>({}),getAuth=()=>({currentUser:{uid:'test-admin',getIdToken:async()=> 'not-a-real-credential'}}),getFirestore=()=>({}),getStorage=()=>({});
const firebase={apps:[{}],firestore:()=>({})};
const isSupported=async()=>{await new Promise(r=>setTimeout(r,10));return true;},getMessaging=()=>({}),getToken=async()=>window.__push.token;
const onMessage=(_instance,listener)=>{window.__push.listener=listener;return ()=>{window.__push.removed=true;};};\n` + text;
  },
  configureServer(server) { server.middlewares.use('/__push-test', async (_req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end(await server.transformIndexHtml('/__push-test', '<html><body><button id="enable">Ativar</button><script type="module">import * as push from "/services/firebaseConfig.ts"; window.__push.module=push;document.querySelector("#enable").onclick=()=>{window.__push.gesture=true;window.__push.promise=push.requestPushPermission();window.__push.gesture=false;};</script></body></html>'));
  }); },
}] });
await server.listen();
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
try {
  const installationIds = [];
  for (let device = 0; device < 2; device++) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.__push={token:'fake-fcm-token-long-enough-123',requests:[],shown:[],permission:'default',gesture:false,prompts:0};
      const state=window.__push;
      Object.defineProperty(window,'Notification',{value:{get permission(){return state.permission;},requestPermission(){if(!state.gesture)throw Error('Missing user gesture');state.prompts++;state.permission='granted';return Promise.resolve('granted');}},configurable:true});
      Object.defineProperty(navigator,'serviceWorker',{value:{register:async()=>({}),getRegistration:async()=>({showNotification:async(title,options)=>state.shown.push({title,options})})},configurable:true});
      window.fetch=async(url,options)=>{state.requests.push({url,body:JSON.parse(options.body),headers:options.headers});return {ok:true};};
    });
    await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:5185') ? route.continue() : route.abort());
    await page.goto('http://127.0.0.1:5185/__push-test');
    await page.waitForFunction(()=>window.__push.module);
    assert.equal(await page.evaluate(()=>window.__push.module.requestPushPermission({prompt:false})),null);
    assert.equal(await page.evaluate(()=>window.__push.prompts),0);
    await page.locator('#enable').click();
    await page.evaluate(()=>window.__push.promise);
    const registration = await page.evaluate(()=>window.__push.requests[0]);
    assert.equal(registration.body.action,'register');
    assert.equal(registration.body.platform,'web');
    assert.equal(registration.headers.Authorization,'Bearer not-a-real-credential');
    installationIds.push(registration.body.deviceId);
    await page.evaluate(async()=>{window.__push.token='refreshed-fcm-token-long-enough-999';await window.__push.module.requestPushPermission({prompt:false});});
    assert.equal(await page.evaluate(()=>window.__push.requests[1].body.deviceId),registration.body.deviceId);
    assert.equal(await page.evaluate(()=>window.__push.prompts),1);
    await page.evaluate(()=>{window.__push.unsubscribe=window.__push.module.subscribeForegroundPush(payload=>window.__push.module.showForegroundPush(payload));});
    await page.waitForFunction(()=>window.__push.listener);
    await page.evaluate(()=>window.__push.listener({notification:{title:'Teste',body:'Sem FCM real'},data:{link:'https://www.all-shop.net/#account',messageId:'test-message'}}));
    const notification=await page.evaluate(()=>window.__push.shown[0]);
    assert.equal(notification.options.data.link,'https://www.all-shop.net/#account');
    assert.equal(notification.options.tag,'test-message');
    await page.evaluate(async()=>{window.__push.unsubscribe();await window.__push.module.disconnectPushDevice();});
    assert.equal(await page.evaluate(()=>window.__push.removed),true);
    assert.equal(await page.evaluate(()=>window.__push.requests.at(-1).body.action),'unregister');
    await context.close();
  }
  assert.notEqual(installationIds[0],installationIds[1]);
  const page=await browser.newPage();
  await page.addInitScript(()=>{window.__push={};Object.defineProperty(navigator,'userAgent',{value:'iPhone'});Object.defineProperty(navigator,'standalone',{value:false});});
  await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:5185')?route.continue():route.abort());
  await page.goto('http://127.0.0.1:5185/__push-test');
  await page.waitForFunction(()=>window.__push.module);
  assert.equal(await page.evaluate(()=>window.__push.module.pushPermission()),'install');
  console.log('Web push browser: direct user gesture, silent refresh, distinct installations, token refresh, foreground display/click data, logout, iPhone guidance: OK. No real notifications sent.');
} finally { await browser.close(); await server.close(); }
