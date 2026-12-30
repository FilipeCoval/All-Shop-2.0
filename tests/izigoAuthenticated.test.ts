import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';

// Real authentication and persistence, exclusively in disposable local emulators.
// The only external service allowed by this test is the IziGO TEST API.
const projectId = 'demo-allshop-izigo';
assert.equal(process.env.GCLOUD_PROJECT, projectId);
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9299');
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8280');
assert.ok(process.env.IZIGO_API_KEY?.startsWith('izg_test_'));
assert.equal(process.env.IZIGO_MODE, 'test');
assert.ok(!process.env.FIREBASE_PRIVATE_KEY && !process.env.GOOGLE_APPLICATION_CREDENTIALS, 'No production credentials allowed');
assert.ok(!process.env.IZIGO_API_BASE_URL || process.env.IZIGO_API_BASE_URL === 'https://izigo-backend-1.onrender.com/v1');
const { initializeApp, deleteApp } = await import('firebase-admin/app');
const app = initializeApp({ projectId });
const { getAuth } = await import('firebase-admin/auth');
const { getFirestore } = await import('firebase-admin/firestore');
const auth = getAuth(app), database = getFirestore(app);
assert.equal(app.options.projectId, projectId);
const run = `AUTH${randomBytes(4).toString('hex')}`;
const email = `${run.toLowerCase()}@example.test`, password = 'Sandbox-local-123!';
const uid = `izigo-admin-${run}`;
process.env.ADMIN_EMAILS = email; process.env.ADMIN_UIDS = uid;
process.env.VITE_FIREBASE_PROJECT_ID = projectId;
process.env.VITE_FIREBASE_API_KEY = 'demo-api-key';
process.env.VITE_FIREBASE_AUTH_DOMAIN = `${projectId}.firebaseapp.com`;
process.env.VITE_FIREBASE_STORAGE_BUCKET = `${projectId}.appspot.com`;
process.env.VITE_FIREBASE_APP_ID = 'demo-app-id';
process.env.VITE_ADMIN_API_ENABLED = 'true';
const { default: adminHandler } = await import('../api/admin.js');
const { default: express } = await import('express');
const { createServer } = await import('vite');
const playwrightPath = process.env.PLAYWRIGHT_MODULE;
const { chromium } = await import(playwrightPath ? pathToFileURL(playwrightPath).href : 'playwright');
const report: Array<{ test: string; passed: boolean; detail?: string }> = [];
const pass = (test: string, detail?: string) => { report.push({ test, passed: true, ...(detail ? { detail } : {}) }); console.log(`PASS ${test}`); };
const orders = ['cancel', 'pickup', 'dpd', 'pickup2'].map((suffix) => `${run}-${suffix}`);
await auth.createUser({ uid, email, password, emailVerified: true });
const baseline = { status: 'Pago', total: 25, items: [{ productId: 1, name: 'Artigo fictício', quantity: 1 }], shippingInfo: { name: 'All-Shop Teste API', street: 'Avenida da Liberdade', doorNumber: '100', zip: '1250-146', city: 'Lisboa', phone: '912345678', deliveryMethod: 'Shipping', paymentMethod: 'MB WAY' } };
for (const id of orders) await database.collection('orders').doc(id).set({ id, ...baseline });
const productBefore = { id: 1, name: 'Artigo fictício', stock: 9 };
const inventoryBefore = { publicProductId: 1, quantityBought: 10, quantitySold: 1 };
await database.collection('products_public').doc('1').set(productBefore);
await database.collection('products_inventory').doc(run).set(inventoryBefore);
const router = express(); router.use(express.json({ limit: '100kb' }));
router.all('/api/admin', (request, response) => {
  if (request.query.resource !== 'shipping') return response.status(404).end();
  void adminHandler(request as any, response as any).catch(() => response.status(500).json({ success: false, error: 'Test server error' }));
});
const server = await createServer({
  envFile: false, cacheDir: '.tools/vite-izigo-auth',
  define: Object.fromEntries(['VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_STORAGE_BUCKET', 'VITE_FIREBASE_APP_ID', 'VITE_ADMIN_API_ENABLED'].map((key) => [`import.meta.env.${key}`, JSON.stringify(process.env[key])])),
  server: { host: '127.0.0.1', port: 5194, strictPort: true },
  plugins: [{ name: 'izigo-authenticated-fixture', configureServer(vite) {
    vite.middlewares.use(router);
    vite.middlewares.use('/__izigo-auth', async (_request, response) => {
      response.setHeader('Content-Type', 'text/html');
      response.end(await vite.transformIndexHtml('/__izigo-auth', '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/tests/izigoAuthenticatedPreview.tsx"></script></body></html>'));
    });
  } }],
});
await server.listen();
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const context = await browser.newContext({ viewport: { width: 540, height: 1000 } });
await context.route('**/*', (route: any) => /^http:\/\/127\.0\.0\.1:(5194|9299|8280)\//.test(route.request().url()) ? route.continue() : route.abort());
const page = await context.newPage(); page.setDefaultTimeout(130_000);
page.on('dialog', (dialog: any) => dialog.accept());
const pageErrors: string[] = []; page.on('pageerror', (error: Error) => { pageErrors.push(error.message); console.error('Browser error:', error.message); });
const confirmRecipient = async () => {
  await page.getByRole('button', { name: 'Rever dados do envio' }).click();
  await page.getByText('All-Shop Teste API', { exact: true }).waitFor();
  await page.getByLabel('Confirmo o destinatário, peso e volumes').check();
};
await mkdir('.tools', { recursive: true });
try {
  const denied = await fetch('http://127.0.0.1:5194/api/admin?resource=shipping', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'load', orderId: orders[0] }) });
  assert.equal(denied.status, 401); pass('Unauthenticated request rejected');
  // Use a real emulator token from a non-admin account, not a forged token.
  const outsiderResponse = await fetch('http://127.0.0.1:9299/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `outsider-${run}@example.test`, password, returnSecureToken: true }) });
  const outsider = await outsiderResponse.json() as any;
  assert.ok(outsider.idToken);
  const forbidden = await fetch('http://127.0.0.1:5194/api/admin?resource=shipping', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${outsider.idToken}` }, body: JSON.stringify({ action: 'load', orderId: orders[0] }) });
  assert.equal(forbidden.status, 403); pass('Authenticated non-admin rejected');
  await page.goto(`http://127.0.0.1:5194/__izigo-auth?order=${orders[0]}`);
  await page.getByLabel('E-mail de testes').fill(email);
  await page.getByLabel('Palavra-passe de testes').fill(password);
  await page.getByRole('button', { name: 'Entrar no ambiente local' }).click();
  await page.getByRole('status').filter({ hasText: `Sessão autenticada: ${email}` }).waitFor();
  pass('Admin authenticated with Firebase Auth emulator');
  await confirmRecipient();
  await page.getByRole('button', { name: 'Criar envio IziGO', exact: true }).click();
  await page.getByText(/CTT · DEMO-.* · pendente/).waitFor(); pass('Admin sign-in and CTT creation through real UI/API');
  const first = (await database.collection('izigo_shipments').doc(`test_${orders[0]}`).get()).data()!;
  assert.equal(first.createdBy, uid); assert.match(first.shipment.numero_envio, /^DEMO-/);
  assert.equal(first.mode, 'test'); pass('Shipment persisted in isolated Firestore with admin identity');
  const repeat = await page.evaluate(() => (window as any).izigoSession.repeatCreate());
  assert.equal(repeat.job.shipment.id, first.shipment.id); pass('Authenticated repeat returns original shipment');
  const labelResponse = page.waitForResponse((response: any) => response.url().includes('resource=shipping') && response.request().postDataJSON().action === 'label');
  await page.getByRole('button', { name: 'Abrir etiqueta oficial' }).click();
  const label = await (await labelResponse).json();
  const pdf = Buffer.from(label.pdf, 'base64'); assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  await writeFile('.tools/izigo-authenticated-label.pdf', pdf); pass('Official sandbox PDF through authenticated proxy');
  await page.reload();
  await page.getByText(/CTT · DEMO-.* · pendente/).waitFor(); pass('Session and saved shipment survive page reload');
  await page.getByRole('button', { name: 'Anular envio IziGO' }).click();
  await page.getByText(/CTT · DEMO-.* · anulado/).waitFor(); pass('CTT cancellation through authenticated UI');
  await confirmRecipient();
  await page.getByRole('button', { name: 'Criar envio IziGO', exact: true }).click();
  await page.getByText(/CTT · DEMO-.* · pendente/).waitFor();
  const replacement = (await database.collection('izigo_shipments').doc(`test_${orders[0]}`).get()).data()!;
  assert.notEqual(replacement.shipment.id, first.shipment.id);
  assert.notEqual(replacement.payload.referencia, first.payload.referencia);
  const histories = await database.collection('izigo_shipments').where('originalJobId', '==', `test_${orders[0]}`).get();
  assert.equal(histories.size, 1); assert.equal(histories.docs[0].data().shipment.estado, 'anulado');
  await page.getByRole('button', { name: 'Anular envio IziGO' }).click();
  await page.getByText(/CTT · DEMO-.* · anulado/).waitFor();
  pass('Replacement after cancellation uses a new reference and retains canceled history');
  for (const [index, carrier] of [[1, 'CTT'], [3, 'CTT'], [2, 'DPD']] as const) {
    await page.goto(`http://127.0.0.1:5194/__izigo-auth?order=${orders[index]}`);
    await page.getByLabel('Transportadora').selectOption(carrier);
    await confirmRecipient();
    await page.getByRole('button', { name: 'Criar envio IziGO', exact: true }).click();
    await page.getByText(new RegExp(`${carrier} · DEMO-.* · pendente`)).waitFor();
    if (carrier === 'DPD') {
      await page.getByRole('button', { name: 'Fechar envio DPD' }).click();
      await page.getByText(/DPD · DEMO-.* · enviado/).waitFor();
      pass('DPD creation and closing through authenticated UI');
    }
  }
  await page.goto('http://127.0.0.1:5194/__izigo-auth?management=1');
  await page.getByRole('heading', { name: 'Preparar recolha CTT conjunta' }).waitFor();
  let completed = false;
  for (let offset = 5; offset <= 20; offset++) {
    for (const index of [1, 3]) await page.getByLabel(`Selecionar ${orders[index]}`, { exact: true }).check();
    await page.getByLabel('Data da recolha (opcional)').fill(new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10));
    await page.getByLabel('Confirmo os envios selecionados e a mesma morada de recolha na conta IziGO').check();
    const resultPromise = page.waitForResponse((response: any) => response.url().includes('resource=shipping') && response.request().postDataJSON().action === 'pickup_batch');
    await page.getByRole('button', { name: 'Marcar recolha CTT conjunta' }).click();
    const result = await (await resultPromise).json();
    if (result.success) { completed = true; break; }
    assert.equal(result.code, 'recolha_no_mesmo_dia', 'Never retry uncertain pickup outcomes');
    await page.getByRole('alert').waitFor();
  }
  assert.ok(completed, 'Available sandbox collection date');
  await page.getByRole('status').filter({ hasText: /Recolha DEMO-.*2 envio/ }).waitFor();
  const joint = await Promise.all([1, 3].map(async index => (await database.collection('izigo_shipments').doc(`test_${orders[index]}`).get()).data()!));
  assert.equal(joint[0].shipment.numero_recolha, joint[1].shipment.numero_recolha);
  for (const job of joint) { assert.equal(job.shipment.estado, 'enviado'); assert.equal(job.source, 'order'); assert.match(job.orderPath, /^orders\//); }
  pass('Two CTT shipments collected together through authenticated UI and real sandbox API');
  for (const id of orders) {
    const saved = (await database.collection('orders').doc(id).get()).data();
    assert.deepEqual(saved, { id, ...baseline }, 'Shipping must not change customer order, stock or payment');
  }
  assert.deepEqual((await database.collection('products_public').doc('1').get()).data(), productBefore);
  assert.deepEqual((await database.collection('products_inventory').doc(run).get()).data(), inventoryBefore);
  pass('Customer orders, payments, stock and tracking unchanged');
  assert.deepEqual(pageErrors, []); pass('No browser runtime errors');
  await page.screenshot({ path: '.tools/izigo-authenticated-session.png', fullPage: true });
} catch (error) {
  report.push({ test: 'Authenticated sandbox workflow', passed: false, detail: error instanceof Error ? error.message : String(error) });
  await page.screenshot({ path: '.tools/izigo-authenticated-failure.png', fullPage: true }).catch(() => {});
  process.exitCode = 1; console.error(report.at(-1)?.detail);
} finally {
  await writeFile('.tools/izigo-authenticated.json', JSON.stringify({ at: new Date().toISOString(), firebase: 'local Auth + Firestore emulators', izigo: 'real sandbox API', projectId, run, orders, report }, null, 2));
  await browser.close(); await server.close(); await database.terminate(); await deleteApp(app);
}
