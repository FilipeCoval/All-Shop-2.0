import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const server = await createServer({ server: { host: '127.0.0.1', port: 5193, strictPort: true }, plugins: [{
  name: 'izigo-panel-fixture', enforce: 'pre',
  transform(source, id) {
    if (id.replaceAll('\\', '/').endsWith('/src/features/admin/adminMutations.ts')) return `
      export const adminMutationsAvailable=true;
      export async function izigoOperation(id,action,data){
        window.calls.push({action,data});
        if(action==='list')return {mode:'test',jobs:structuredClone(window.izigoJobs),nextCursor:null};
        if(action==='pickup_batch'){if(!data.pickupConfirmed)throw Error('Confirme a seleção.');window.izigoJobs.forEach(j=>{if(data.jobIds.includes(j.id))j.shipment={...j.shipment,estado:'enviado',numero_recolha:'DEMO-PCK-BROWSER',data_recolha:'2027-01-03'};});return {success:true,mode:'test',count:data.jobIds.length,pickup:{numero_recolha:'DEMO-PCK-BROWSER',data_recolha:'2027-01-03'}};}
        if(action==='load')return {mode:'test',job:window.job};
        const payload={referencia:'test123',peso_kg:data.weight,volumes:data.volumes,transportadora:data.carrier,recolha:'depois',destinatario:{nome:'Cliente de teste',morada:'Rua de Testes, 1',codigo_postal:'1250-146',localidade:'Lisboa',telefone:'912345678',pais:'PT'}};
        if(action==='prepare')return {mode:'test',payload,confirmation:'reviewed'};
        if(action==='create'){window.job={payload};if(window.failOnce){window.failOnce=false;throw new Error('Falha simulada: repita o pedido guardado.');}window.job.shipment={id:'demo',estado:'pendente',transportadora:data.carrier,numero_envio:'DEMO-TEST'};}
        if(action==='cancel')window.job.shipment.estado='anulado';
        return {mode:'test',job:structuredClone(window.job)};
      }`;
  },
  configureServer(server) { server.middlewares.use('/__izigo-test', async (_req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end(await server.transformIndexHtml('/__izigo-test', `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><main class="admin-detail-body" style="padding:16px;max-width:560px"><div id="root"></div></main><script type="module" src="/tests/izigoPreview.tsx"></script></body></html>`));
  }); },
}] });
await server.listen();
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
await mkdir('.tools', { recursive: true });
try {
  for (const width of [540, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = []; page.on('pageerror', (error) => errors.push(error.message));
    page.on('dialog', (dialog) => dialog.accept());
    await page.route('**/*', (route) => route.request().url().startsWith('http://127.0.0.1:5193') ? route.continue() : route.abort());
    await page.goto('http://127.0.0.1:5193/__izigo-test');
    assert.equal(await page.getByRole('button', { name: 'Criar envio IziGO', exact: true }).isEnabled(), false);
    await page.getByRole('button', { name: 'Rever dados do envio' }).click();
    await page.getByText('Rua de Testes, 1', { exact: true }).waitFor();
    await page.getByLabel('Confirmo o destinatário, peso e volumes').check();
    assert.equal(await page.getByRole('link', { name: 'Abrir simulador IziGO' }).getAttribute('href'), 'https://izigoexpress.pt/');
    assert.ok(await page.getByText('Os preços não vêm automaticamente pela API.', { exact: false }).isVisible());
    await page.getByRole('button', { name: 'Criar envio IziGO', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: 'Falha simulada' }).waitFor();
    await page.getByRole('button', { name: 'Repetir pedido guardado', exact: true }).click();
    await page.getByText('CTT · DEMO-TEST · pendente', { exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Abrir etiqueta oficial' }).isEnabled(), true);
    assert.equal(await page.evaluate(() => calls.filter((item) => item.action === 'create').length), 2);
    assert.ok(await page.getByText('O rastreio de demonstração', { exact: false }).isVisible());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Panel must fit mobile viewport');
    await page.screenshot({ path: `.tools/izigo-panel-${width}.png`, fullPage: true });
    await page.getByRole('button', { name: 'Anular envio IziGO', exact: true }).click();
    await page.getByText('CTT · DEMO-TEST · anulado', { exact: true }).waitFor();
    assert.deepEqual(errors, []); await page.close();
  }
  const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
  page.on('dialog', dialog => dialog.accept());
  await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:5193') ? route.continue() : route.abort());
  await page.goto('http://127.0.0.1:5193/__izigo-test?management=1');
  await page.getByLabel('Selecionar AS-MANAGED-1').check();
  await page.getByLabel('Selecionar AS-MANAGED-2').check();
  await page.getByLabel('Confirmo os envios selecionados e a mesma morada de recolha na conta IziGO').check();
  await page.getByRole('button', { name: 'Marcar recolha CTT conjunta' }).click();
  await page.getByRole('status').filter({ hasText: 'DEMO-PCK-BROWSER' }).waitFor();
  assert.equal(await page.evaluate(() => calls.filter(call => call.action === 'pickup_batch').length), 1);
  assert.equal(await page.getByLabel('Selecionar AS-MANAGED-1').isEnabled(), false);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: '.tools/izigo-management-mobile.png', fullPage: true });
  await page.close();
  console.log('IziGO panel retry, cancellation and mobile layout passed.');
} finally { await browser.close(); await server.close(); }
