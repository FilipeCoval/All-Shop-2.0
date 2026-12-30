import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const server=await createServer({server:{host:'127.0.0.1',port:5180,strictPort:true},plugins:[{name:'direct-checkout-fixture',configureServer(server){server.middlewares.use('/__checkout-test',async(_req,res)=>{res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml('/__checkout-test','<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/tests/directCheckoutPreview.tsx"></script></body></html>'));});}}]});
await server.listen();
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined});
try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 page.setDefaultTimeout(15000);
 await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:5180')?route.continue():route.abort());
 async function prepare(query=''){
  await page.goto('http://127.0.0.1:5180/__checkout-test'+query);
  await page.getByRole('button',{name:'Continuar Compra'}).click();
  await page.getByRole('button',{name:'Levantar na Loja'}).click();
  await page.getByPlaceholder('Nome Completo *').fill('Cliente fictício');
  await page.getByPlaceholder('Email *').fill('test@example.invalid');
  await page.getByPlaceholder('Telemóvel *').fill('000000000');
  await page.getByRole('button',{name:'Continuar Compra'}).click();
  await page.getByText('Total a pagar',{exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:/Confirmar encomenda no site/}).count(),1);
  assert.equal(await page.getByRole('button',{name:'Enviar via WhatsApp'}).count(),1);
  assert.equal(await page.getByRole('button',{name:'Enviar via Telegram'}).count(),1);
 }
 await prepare('?retry');
 const direct=page.getByRole('button',{name:/Confirmar encomenda no site/});
 await direct.evaluate(button=>{button.click();button.click()});
 await page.waitForFunction(()=>window.checkoutCalls.length===1);
 await direct.waitFor({state:'visible'});
 await direct.click();
 await page.getByRole('heading',{name:'Pedido Registado!'}).waitFor();
 const calls=await page.evaluate(()=>window.checkoutCalls);
 assert.equal(calls.length,2,'Only failed attempt and retry, never duplicate double click');
 assert.equal(calls[0].order.id,calls[1].order.id);
 assert.deepEqual(calls.map(c=>c.draft),[false,false]);
 assert.equal(calls[1].order.total,25);
 assert.equal(calls[1].order.items[0].selectedVariant,'Preto');
 assert.equal(calls[1].order.status,'Processamento');
 assert.equal(calls[1].order.shippingInfo.paymentMethod,'MB Way');
 for(const platform of ['WhatsApp','Telegram']){
  await page.setViewportSize({width:1440,height:900});
  await prepare();
  await page.getByRole('button',{name:'Enviar via '+platform}).click();
  await page.waitForFunction(()=>window.checkoutCalls.length===1);
  const external=await page.evaluate(()=>window.checkoutCalls);
  assert.equal(external[0].draft,true);
  assert.equal(external[0].order.status,'A confirmar');
 }
 console.log('Direct checkout on mobile: summary, duplicate-click guard, retry with same reference, success; both existing message paths preserve drafts. No real requests.');
}finally{await browser.close();await server.close();}
