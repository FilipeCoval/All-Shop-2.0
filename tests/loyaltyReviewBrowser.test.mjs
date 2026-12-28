import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const server=await createServer({server:{host:'127.0.0.1',port:5189,strictPort:true},plugins:[{
  name:'loyalty-review-fixture',
  configureServer(server){server.middlewares.use('/__loyalty-review-test',async(_req,res)=>{
    res.setHeader('Content-Type','text/html');
    res.end(await server.transformIndexHtml('/__loyalty-review-test','<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="root"></div><script type="module" src="/tests/loyaltyReviewPreview.tsx"></script></body></html>'));
  });}
}]});
await server.listen();
let browser;
try {
  browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE,args:['--no-sandbox']}:{channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'})});
  for(const width of [1440,390]) {
    const page=await browser.newPage({viewport:{width,height:900}});
    await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:5189')?route.continue():route.abort());
    await page.goto('http://127.0.0.1:5189/__loyalty-review-test');
    const long=page.getByRole('article',{name:'Avaliação 3 de 4'});
    const short=page.getByRole('article',{name:'Avaliação 1 de 4'});
    await long.getByRole('button',{name:'Ver mais'}).waitFor();
    assert.equal(await short.getByRole('button',{name:'Ver mais'}).count(),0);
    const compact=await long.boundingBox(), shortBefore=await short.boundingBox();
    await long.getByRole('button',{name:'Ver mais'}).click();
    await long.getByRole('button',{name:'Ver menos'}).waitFor();
    assert((await long.boundingBox()).height>compact.height);
    assert.equal((await short.boundingBox()).height,shortBefore.height,'Opening one review must not stretch the other reviews');
    await long.getByRole('button',{name:'Ver menos'}).click();
    await long.getByRole('button',{name:'Ver mais'}).waitFor();
    assert.equal((await long.boundingBox()).height,compact.height);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.close();
  }
  console.log('Long reviews expand and collapse independently on desktop and mobile.');
} finally {await browser?.close();await server.close();}
