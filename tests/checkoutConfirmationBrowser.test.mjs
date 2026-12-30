import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const server=await createServer({cacheDir:'.tools/vite-checkout-contact',server:{host:'127.0.0.1',port:5180,strictPort:true},plugins:[{
 name:'checkout-fixture',
 transform(source,id){if(id.endsWith('/src/native/nativeRuntime.ts'))return source.replace('Capacitor.isNativePlatform()', "new URLSearchParams(location.search).has('native')");},
 configureServer(server){server.middlewares.use('/__checkout-test',async(_req,res)=>{res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml('/__checkout-test','<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/tests/directCheckoutPreview.tsx"></script></body></html>'));});}
}]});
await server.listen();
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{channel:'chrome'})});
await mkdir('.tools',{recursive:true});
try{
 for(const [name,width,query] of [['desktop',1440,'?retry'],['mobile',390,'?canonical'],['pwa',390,'?standalone'],['native',390,'?native']]){
  const context=await browser.newContext({viewport:{width,height:900}});
  await context.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:5180')?route.continue():route.abort());
  const page=await context.newPage();page.setDefaultTimeout(20000);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  if(name==='pwa')await page.addInitScript(()=>{const original=window.matchMedia.bind(window);window.matchMedia=q=>q==='(display-mode: standalone)'?{...original(q),matches:true}:original(q);Object.defineProperty(navigator,'standalone',{value:true});});
  await page.goto('http://127.0.0.1:5180/__checkout-test'+query);
  await page.getByRole('button',{name:'Continuar Compra'}).click();
  await page.getByRole('button',{name:'Levantar na Loja'}).click();
  await page.getByPlaceholder('Nome Completo *').fill('Cliente fictício');
  await page.getByPlaceholder('Email *').fill('test@example.invalid');
  await page.getByPlaceholder('Telemóvel *').fill('912345678');
  await page.getByRole('button',{name:'Continuar Compra'}).click();
  const confirm=page.getByRole('button',{name:'Confirmar encomenda',exact:true});
  assert.equal(await confirm.count(),1);
  assert.equal(await page.getByRole('link',{name:/Continuar pelo/}).count(),0,'No messaging route before order creation');
  assert.equal(await page.getByRole('button',{name:/Enviar via/}).count(),0);
  assert.equal((await page.evaluate(()=>window.checkoutCalls)).length,0);
  await confirm.evaluate(button=>{button.click();button.click();});
  await page.waitForFunction(()=>window.checkoutCalls.length===1);
  if(name==='desktop'){await page.waitForTimeout(350);await confirm.click();}
  await page.getByRole('heading',{name:'Encomenda confirmada'}).waitFor();
  const calls=await page.evaluate(()=>window.checkoutCalls);
  assert.equal(calls.length,name==='desktop'?2:1);
  assert.ok(calls.every(call=>!call.draft&&call.order.status==='Processamento'));
  assert.equal(calls[0].order.id,calls.at(-1).order.id);
  const reference=calls.at(-1).order.id;
  assert.ok(await page.getByText('#'+reference,{exact:true}).isVisible());
  assert.ok(await page.getByText('Total: '+(name==='mobile'?'26,50':'25,00')+' €',{exact:false}).count());
  assert.ok(await page.getByText('A encomenda já está registada e visível',{exact:false}).count());
  const before=JSON.stringify(calls);
  for(const platform of ['WhatsApp','Telegram']){
   const link=page.getByRole('link',{name:'Continuar pelo '+platform});
   const url=new URL(await link.getAttribute('href'));assert.ok(url.searchParams.get('text').includes('#'+reference));
   if(platform==='Telegram')assert.equal(url.pathname,'/AllShopSuporte');
   assert.equal(await link.getAttribute('target'),name==='native'?'_self':'_blank');
   if(name!=='native'){await link.click();await page.bringToFront();}
  }
  await page.evaluate(()=>{window.dispatchEvent(new Event('focus'));document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new CustomEvent('allshop:native-resume'));});
  assert.equal(JSON.stringify(await page.evaluate(()=>window.checkoutCalls)),before,'Opening/resuming never confirms message or payment, nor creates another order');
  assert.ok(await page.getByRole('heading',{name:'Encomenda confirmada'}).isVisible());
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Fits viewport');
  await page.screenshot({path:'.tools/checkout-confirmed-'+name+'.png',fullPage:true});
  await page.goto('http://127.0.0.1:5180/__checkout-test?restore'+(name==='native'?'&native':''));
  await page.getByRole('heading',{name:'Encomenda confirmada'}).waitFor();
  assert.ok(await page.getByText('#'+reference,{exact:true}).isVisible());
  assert.equal((await page.evaluate(()=>window.checkoutCalls)).length,0,'Restoring a receipt never resubmits checkout');
  assert.deepEqual(errors,[]);
  await context.close();
 }
 // Exercise the real shipping checkout, not just the address component.
 for(const [name,width,query] of [['desktop',1440,''],['mobile',390,''],['pwa',390,'?standalone'],['native',390,'?native']]){
  const context=await browser.newContext({viewport:{width,height:900}});
  const lookups=[];
  await context.route('**/*',route=>{
   const url=route.request().url();
   if(url.startsWith('http://127.0.0.1:5180'))return route.continue();
   if(url.startsWith('https://json.geoapi.pt/codigo_postal/')){
    lookups.push(url);
    return route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{CP:'2400-135',Localidade:'Leiria',Concelho:'Leiria',partes:[{'Artéria':'Travessa da Escola Técnica'}]}});
   }
   return route.abort();
  });
  if(name==='pwa')await context.addInitScript(()=>{const original=matchMedia.bind(window);window.matchMedia=q=>q==='(display-mode: standalone)'?{...original(q),matches:true}:original(q);Object.defineProperty(navigator,'standalone',{value:true});});
  const page=await context.newPage();
  await page.goto('http://127.0.0.1:5180/__checkout-test'+query);
  await page.getByRole('button',{name:'Continuar Compra'}).click();
  await page.getByRole('button',{name:'Envio CTT'}).click();
  await page.getByPlaceholder('Nome Completo *').fill('Cliente fictício');
  await page.getByPlaceholder('Email *').fill('test@example.invalid');
  await page.getByPlaceholder('Telemóvel *').fill('912345678');
  await page.getByLabel('Código postal *',{exact:true}).fill('2400135');
  await page.getByText('Código postal encontrado · Leiria',{exact:true}).waitFor();
  assert.equal(await page.getByLabel('Localidade *',{exact:true}).inputValue(),'Leiria');
  await page.getByRole('button',{name:'Travessa da Escola Técnica',exact:true}).click();
  await page.getByLabel('N.º de porta *',{exact:true}).fill('25');
  await page.getByLabel('Andar, bloco, lote (opcional)',{exact:true}).fill('2.º esquerdo');
  assert.equal(lookups.length,1);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:'.tools/checkout-address-'+name+'.png',fullPage:true});
  if(name==='pwa'){
   const orderId=await page.evaluate(()=>localStorage.getItem('as_cart_order_id'));
   await page.reload();
   await page.getByRole('button',{name:'Continuar Compra'}).click();
   assert.equal(await page.getByLabel('Localidade *',{exact:true}).inputValue(),'Leiria');
   assert.equal(await page.getByLabel('N.\u00ba de porta *',{exact:true}).inputValue(),'25');
   assert.equal(await page.getByPlaceholder('Nome Completo *').inputValue(),'Cliente fict\u00edcio');
   assert.equal(await page.evaluate(()=>localStorage.getItem('as_cart_order_id')),orderId);
   assert.equal((await page.evaluate(()=>window.checkoutCalls)).length,0,'Restoring a draft never submits it');
  }

  await page.getByRole('button',{name:'Continuar Compra'}).click();
  const confirm=page.getByRole('button',{name:'Confirmar encomenda',exact:true});
  assert.equal(await confirm.count(),1);
  assert.equal(await page.getByRole('link',{name:/Continuar pelo/}).count(),0);
  await confirm.click();
  await page.getByRole('heading',{name:'Encomenda confirmada'}).waitFor();
  const calls=await page.evaluate(()=>window.checkoutCalls);
  assert.equal(calls.length,1);
  const info=calls[0].order.shippingInfo;
  for(const [key,value] of Object.entries({zip:'2400-135',city:'Leiria',street:'Travessa da Escola Técnica',doorNumber:'25',addressExtra:'2.º esquerdo',deliveryMethod:'Shipping'}))assert.equal(info[key],value,key);
  assert.equal(calls[0].order.status,'Processamento');
  assert.equal(calls[0].draft,false);
  assert.equal(await page.evaluate(()=>Object.keys(sessionStorage).filter(key=>key.startsWith('allshop-checkout-draft:')).length),0,'Confirmed checkout removes its private session draft');
  await context.close();
 }
 const context=await browser.newContext({viewport:{width:390,height:900}});
 await context.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:5180')?route.continue():route.abort());
 const page=await context.newPage();
 for(const status of ['Processamento','Pendente','A confirmar','Pago','Enviado','Entregue','Cancelado']){
  await page.goto('http://127.0.0.1:5180/__checkout-test?account&status='+encodeURIComponent(status)+'#profile?tab=orders');
  await page.getByRole('heading',{name:'As Minhas Encomendas'}).waitFor();
  assert.equal(await page.getByRole('region',{name:'Próximo passo da encomenda #AS-654321'}).count(),['Processamento','Pendente','A confirmar'].includes(status)?1:0,status);
  assert.equal((await page.evaluate(()=>window.checkoutCalls)).length,0,'Account guidance is read-only');
 }
 await page.goto('http://127.0.0.1:5180/__checkout-test?account&status=Enviado&cod#profile?tab=orders');
 await page.getByRole('heading',{name:'Pagamento na entrega'}).waitFor();
 assert.equal(await page.getByRole('link',{name:'Continuar pelo Telegram'}).count(),1);
 await context.close();
 console.log('Checkout desktop/mobile/PWA/native links, creation-before-messaging, retry, canonical receipt, resume/reload and unpaid customer-area states passed. No real orders or messages.');
}finally{await browser.close();await server.close();}
