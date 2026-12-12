import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
// Reuse the isolated dashboard fixture. No production data or APIs are touched.
const server = await createServer({ server: { host: '127.0.0.1', port: 5184, strictPort: true }, plugins: [{
  name: 'topbar-isolated-fixture', enforce: 'pre',
  transform(source, id) {
    const path = id.replace(/\\/g, '/');
    if (path.endsWith('/src/features/admin/adminApi.ts')) return 'export const loadAdminSnapshot=()=>window.__supportTest.snapshot(); export const subscribeSupportTickets=(next)=>window.__supportTest.subscribe(next);';
    if (path.endsWith('/src/lib/firebase.ts')) return 'export const auth=null,firestore={},isFirebaseConfigured=true;';
    if (path.endsWith('/services/firebaseConfig.ts')) return 'export const auth=null,storage={},db={},dbDefault={},modularDb={},messaging=null; export const requestPushPermission=async()=>"test-token"; export const subscribeForegroundPush=()=>()=>{}; export const pushPermission=()=>"granted"; export const showForegroundPush=async()=>{};';
    if (path.endsWith('/src/pwa/pwaClient.ts')) return `const state={online:true,needRefresh:true,offlineReady:false,installable:false,standalone:false,error:null}; export const getPwaClientState=()=>state; export const subscribePwaClient=()=>()=>{}; export const applyAllShopPwaUpdate=()=>{}; export const dismissOfflineReady=()=>{}; export const installAllShopPwa=()=>{};`;
    if (path.endsWith('/src/features/admin/adminMutations.ts')) return [...source.matchAll(/export (?:const|(?:async )?function) (\w+)/g)].map(m => m[1] === 'adminMutationsAvailable' ? 'export const adminMutationsAvailable=true;' : `export const ${m[1]}=(...args)=>window.__supportTest.call('${m[1]}',args);`).join('\n');
    if (path.endsWith('/src/features/admin/AdminActionEditor.tsx')) return source.replace("import { doc, onSnapshot } from 'firebase/firestore';", 'const doc=(_db,_collection,id)=>({id}); const onSnapshot=(ref,next)=>window.__supportTest.listen(ref,next);');
  },
  configureServer(server) { server.middlewares.use('/__topbar-test', async (_req, res) => { res.setHeader('Content-Type', 'text/html'); res.end(await server.transformIndexHtml('/__topbar-test', '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/tests/adminSupportPreview.tsx"></script></body></html>')); }); },
}] });
await server.listen();
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const captures = await mkdtemp(join(tmpdir(), 'allshop-topbar-test-'));
try {
  for (const dark of [false, true]) for (const width of [320, 390, 620, 768, 1024, 1280, 1536, 1920]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 } });
    page.setDefaultTimeout(20000);
    const errors = []; page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
    await page.addInitScript(() => { Object.defineProperty(window, 'Notification', { value: { permission: 'granted' }, configurable: true }); });
    await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:5184') ? route.continue() : route.abort());
    await page.goto(`http://127.0.0.1:5184/__topbar-test?tab=orders${dark ? '&dark' : ''}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.locator('.admin-system-tools .push-active').waitFor();
    await page.getByRole('heading', { name: 'Encomendas', level: 1, exact: true }).waitFor();
    assert.equal(await page.locator('.admin-topbar .telegram-recovery-button').count(), 0, 'Legacy recovery must not compete with normal order creation');
    const layout = await page.locator('.admin-topbar').evaluate(header => {
      const rect = element => { const r = element.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
      const controls = [...header.querySelectorAll('.admin-search, .order-create-actions > button, .admin-system-tools > *')].map(e => ({ name: e.textContent.trim() || e.getAttribute('aria-label') || 'search', ...rect(e) }));
      const overlaps = controls.flatMap((a, i) => controls.slice(i + 1).filter(b => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1).map(b => `${a.name} / ${b.name}`));
      const heading = rect(header.querySelector('.admin-page-heading'));
      const bounds = rect(header);
      return { controls, overlaps, heading, bounds, viewport: innerWidth, overflow: document.documentElement.scrollWidth > innerWidth, clipped: [...header.querySelectorAll('button')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent.trim()) };
    });
    assert.deepEqual(layout.overlaps, [], `Controls overlap at ${width}: ${JSON.stringify(layout)}`);
    assert.deepEqual(layout.clipped, [], `Button text clipped at ${width}`);
    assert.equal(layout.overflow, false, `Horizontal page overflow at ${width}`);
    for (const control of layout.controls) {
      assert.ok(control.left >= layout.bounds.left - 1 && control.right <= layout.bounds.right + 1, `Control outside header at ${width}: ${control.name}`);
      assert.ok(control.top >= layout.heading.bottom - 1 && control.bottom <= layout.bounds.bottom + 1, `Control outside header vertically at ${width}: ${control.name}`);
      assert.ok(control.height >= 43, `Control too small: ${control.name}`);
    }
    await page.screenshot({ path: join(captures, `${dark ? 'dark' : 'light'}-${width}.png`) });
    await page.getByRole('button', { name: 'Nova encomenda', exact: true }).click();
    await page.locator('.manual-order-editor').waitFor();
    await page.locator('.manual-order-editor').getByRole('button', { name: 'Cancelar', exact: true }).click();
    await page.locator('.manual-order-editor').waitFor({ state: 'detached' });
    await page.evaluate(() => {
      const state = window.__supportTest.state;
      state.products = [{ id: 910, name: 'Filamento de teste', price: 14, category: 'Impressão 3D', stock: 0, variants: [{ name: 'Preto', price: 14, stock: 0 }] }];
      state.lots = [{ id: 'advanced-lot', publicProductId: 910, name: 'Filamento de teste', quantityBought: 3, quantitySold: 2, purchasePrice: 9, receiptStatus: 'RECEIVED', units: [{ id: 'u1', serialNumber: 'SN-OLD', status: 'SOLD', soldToOrder: 'AS-123456' }, { id: 'u2', internalLabel: 'INT-TEST', status: 'AVAILABLE' }] }];
      state.users = [{ id: 'advanced-client', name: 'Cliente de teste', email: 'cliente@example.invalid', loyaltyPoints: 5 }];
      state.orders = ['Entregue', 'Cancelado', 'Pago'].map((status, index) => ({ id: `AS-12345${index + 6}`, status, date: '2026-12-10', total: 14, subtotal: 14, stockDeducted: true, ...(status === 'Entregue' ? { fulfillmentStatus: 'COMPLETED', serialNumbersUsed: ['SN-OLD'] } : {}), shippingInfo: { name: 'Cliente de teste', email: 'cliente@example.invalid', deliveryMethod: 'Pickup' }, items: [{ productId: 910, name: 'Filamento de teste', price: 14, quantity: 1, serialNumbers: status === 'Entregue' ? ['SN-OLD'] : [] }] }));
    });
    await page.locator('.refresh-button').click();
    await page.locator('.admin-sidebar nav').getByRole('button', { name: 'Produtos e stock', exact: true }).click();
    await page.getByText('Filamento de teste', { exact: true }).first().waitFor();
    assert.equal(await page.getByRole('button', { name: 'Rever fichas', exact: true }).count(), 0, 'Bulk review belongs only in advanced tools');
    await page.locator('.admin-sidebar nav').getByRole('button', { name: 'Ferramentas avançadas', exact: true }).click();
    await page.getByRole('heading', { name: 'Ferramentas avançadas', exact: true }).waitFor();
    assert.equal(await page.locator('.advanced-tool-card').count(), 5);
    assert.equal(await page.locator('.admin-search').count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Advanced workspace must fit the screen');
    await page.screenshot({ path: join(captures, `advanced-${dark ? 'dark' : 'light'}-${width}.png`) });
    // Opening the old recovery form must not create any order.
    await page.getByRole('button', { name: 'Abrir recuperação Telegram', exact: true }).click();
    await page.locator('.editor-drawer').getByRole('heading', { name: 'Recuperar pedido do Telegram', exact: true }).waitFor();
    for (const label of ['Referência', 'Nome', 'Telemóvel']) assert.equal(await page.locator('.editor-drawer').getByLabel(label, { exact: true }).inputValue(), '', 'Recovery must not reuse customer details from an old incident');
    await page.locator('.editor-drawer').getByRole('button', { name: 'Cancelar', exact: true }).click();
    // The existing catalog confirmation still protects the bulk operation.
    page.once('dialog', dialog => dialog.dismiss());
    await page.getByRole('button', { name: 'Rever fichas do catálogo', exact: true }).click();
    if (width === 390 || width === 1536) {
      await page.getByLabel('Produto', { exact: true }).selectOption('910');
      await page.getByRole('button', { name: 'Abrir ferramentas de stock', exact: true }).click();
      const stockTools = page.locator('.admin-detail-drawer .advanced-tools-disclosure');
      assert.equal(await stockTools.getAttribute('open'), '');
      await stockTools.getByRole('button', { name: 'Sincronizar loja', exact: true }).waitFor();
      await stockTools.getByLabel('Versão dos lotes antigos').waitFor();
      await page.locator('.admin-detail-drawer > header .icon-button').click();
      await page.getByLabel('Cliente', { exact: true }).selectOption('advanced-client');
      await page.getByRole('button', { name: 'Abrir ferramentas do cliente', exact: true }).click();
      const clientTools = page.locator('.client-details-editor .advanced-tools-disclosure');
      assert.equal(await clientTools.getAttribute('open'), '');
      await clientTools.getByRole('button', { name: 'Sincronizar agora', exact: true }).waitFor();
      await clientTools.getByRole('button', { name: 'Atualizar pontos', exact: true }).waitFor();
      await clientTools.getByRole('button', { name: 'Confirmar fusão segura', exact: true }).waitFor();
      await page.locator('.client-details-editor').getByRole('button', { name: 'Fechar', exact: true }).click();
      for (const [id, action] of [['AS-123456', 'Corrigir S/N'], ['AS-123457', 'Apagar definitivamente'], ['AS-123458', 'Libertar escolha automática de S/N']]) {
        await page.getByLabel('Encomenda', { exact: true }).selectOption(id);
        await page.getByRole('button', { name: 'Abrir ferramentas da encomenda', exact: true }).click();
        const orderTools = page.locator('.admin-detail-drawer .advanced-tools-disclosure[open]');
        await orderTools.getByRole('button', { name: action, exact: true }).waitFor();
        await page.locator('.admin-detail-drawer > header .icon-button').click();
      }
      // Outside the central area, exceptional client actions start collapsed.
      await page.locator('.admin-sidebar nav').getByRole('button', { name: 'Clientes', exact: true }).click();
      await page.getByRole('button', { name: 'Gerir', exact: true }).click();
      assert.equal(await page.locator('.client-details-editor .advanced-tools-disclosure').getAttribute('open'), null);
      assert.equal(await page.locator('.client-details-editor').getByRole('button', { name: 'Guardar quota', exact: true }).isVisible(), true);
    }
    const mutations = await page.evaluate(() => window.__supportTest.calls.map(call => call.name).filter(name => !['registerAdminPushToken', 'loadAfterSales'].includes(name)));
    assert.deepEqual(mutations, [], 'Navigation and disclosure expansion must never execute a correction');
    if ([390, 1536].includes(width)) {
      await page.locator('.client-details-editor').getByRole('button', { name: 'Fechar', exact: true }).click();
      await page.evaluate(() => {
        const original = window.__supportTest.call;
        window.__supportTest.call = async (name, args) => {
          const result = await original(name, args);
          if (name !== 'sendMarketingPush') return result;
          return args[0].action === 'preview_push' ? { devices: 3, message: '3 dispositivos registados. Nenhuma notificação foi enviada.' } : { devices: 3, sentCount: 2, failureCount: 1 };
        };
      });
      await page.locator('.admin-sidebar nav').getByRole('button', { name: 'Marketing', exact: true }).click();
      assert.equal(await page.locator('.marketing-form select').inputValue(), 'admins');
      await page.getByRole('button', { name: 'Verificar destinatários (sem enviar)', exact: true }).click();
      await page.getByText('3 dispositivos registados. Nenhuma notificação foi enviada.', { exact: true }).waitFor();
      await page.getByLabel('Título', { exact: true }).fill('Teste isolado');
      await page.getByLabel('Mensagem', { exact: true }).fill('Teste nos aparelhos do administrador');
      page.once('dialog', dialog => dialog.accept());
      await page.getByRole('button', { name: 'Rever e enviar', exact: true }).click();
      await page.getByText(/2 de 3 dispositivos aceites pelo serviço; 1 falharam/).waitFor();
      const campaignCalls = await page.evaluate(() => window.__supportTest.calls.filter(call => call.name === 'sendMarketingPush').map(call => call.args[0]));
      assert.equal(campaignCalls.length, 2);
      assert.equal(campaignCalls.every(call => call.target === 'admins'), true);
      await page.screenshot({ path: join(captures, `marketing-${dark ? 'dark' : 'light'}-${width}.png`), fullPage: true });
    }
    assert.deepEqual(errors, [], `Browser errors at ${width}`);
    await page.close();
  }
  console.log('Admin toolbar and advanced tools passed at 8 widths in both themes; no correction executed by navigation. Screenshots: ' + captures);
} finally { await browser.close(); await server.close(); }
