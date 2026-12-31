import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const { chromium, devices } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const authStub = `
export const createUserWithEmailAndPassword=async(_auth,email)=>{window.birthdayTest.accounts++;return {user:{uid:'birthday-fixture',email,emailVerified:true}};};
export const updateProfile=async()=>{}; export const sendEmailVerification=async()=>{};
export const signInWithEmailAndPassword=async()=>{throw Error('not used');}; export const sendPasswordResetEmail=async()=>{};`;
const firestoreStub = `
export {doc} from 'firebase/firestore';
export const getDoc=async()=>({exists:()=>false});
export const setDoc=async(ref,data,options)=>{if(window.birthdayTest.failRegistration)throw Error('Simulated offline profile');window.birthdayTest.registration={path:ref.path,data,options};};`;
const fixture = `
import React from 'react'; import {createRoot} from 'react-dom/client';
import LoginModal from '/components/LoginModal.tsx'; import ClientArea from '/components/ClientArea.tsx'; import '/src/index.css';
window.birthdayTest={accounts:0,saves:[],fail:false,hold:false};
const noop=()=>{}; const initial={uid:'birthday-fixture',name:'Cliente Teste',email:'birthday@example.invalid',addresses:[],tier:'Bronze',loyaltyPoints:0};
function Fixture(){const [user,setUser]=React.useState(()=>({...initial,...JSON.parse(localStorage.getItem('birthday-profile')||'{}')}));const [open,setOpen]=React.useState(true);
window.updateFixtureUser=update=>setUser(current=>({...current,...update}));
const save=async data=>{window.birthdayTest.saves.push(data);if(window.birthdayTest.hold)await new Promise(resolve=>window.birthdayTest.release=resolve);if(window.birthdayTest.fail)throw Error('Simulated offline save');setUser(current=>{const next={...current,...data};localStorage.setItem('birthday-profile',JSON.stringify(next));return next;});};
if(new URLSearchParams(location.search).has('register'))return React.createElement(LoginModal,{isOpen:open,onClose:()=>setOpen(false),onLogin:data=>{window.birthdayTest.created=data;}});
return React.createElement(ClientArea,{user,orders:[],onLogout:noop,onUpdateUser:save,wishlist:[],onToggleWishlist:noop,onAddToCart:noop,publicProducts:[],onOpenSupportChat:noop});}
createRoot(document.getElementById('root')).render(React.createElement(Fixture));`;
const server = await createServer({ cacheDir: '.tools/vite-birthday', server: { host: '127.0.0.1', port: 5195, strictPort: true }, plugins: [{
  name: 'birthday-isolated-fixture', enforce: 'pre',
  resolveId(id) { if (['virtual:birthday-auth', 'virtual:birthday-firestore'].includes(id)) return '\0' + id; },
  load(id) { if (id === '\0virtual:birthday-auth') return authStub; if (id === '\0virtual:birthday-firestore') return firestoreStub; },
  transform(source, id) { if (id.endsWith('/components/LoginModal.tsx')) return source.replace("from 'firebase/auth'", "from 'virtual:birthday-auth'").replace("from 'firebase/firestore'", "from 'virtual:birthday-firestore'"); },
  configureServer(s) { s.middlewares.use('/__birthday', async (_req, res) => {
    res.setHeader('content-type', 'text/html');
    res.end(await s.transformIndexHtml('/__birthday', `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module">${fixture}</script></body></html>`));
  }); },
}] });
await server.listen();
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_EXECUTABLE ? { executablePath: process.env.CHROMIUM_EXECUTABLE } : { channel: 'chrome' }) });
await mkdir('.tools', { recursive: true });
try {
  for (const [mode, options] of [['desktop', { viewport: { width: 1440, height: 1000 } }], ['android', devices['Pixel 7']], ['pwa', devices['Pixel 7']]]) {
    const context = await browser.newContext(options);
    await context.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:5195') && ['GET', 'HEAD'].includes(route.request().method()) ? route.continue() : route.abort());
    if (mode === 'pwa') await context.addInitScript(() => { const match=window.matchMedia.bind(window);window.matchMedia=q=>q==='(display-mode: standalone)'?{...match(q),matches:true}:match(q); });
    const page = await context.newPage(); page.setDefaultTimeout(25000);
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    const fillRegistration = async () => {
      await page.goto('http://127.0.0.1:5195/__birthday?register');
      await page.getByRole('button', { name: 'Registar Agora' }).click();
      await page.getByPlaceholder('João Silva').fill('Cliente Teste');
      await page.getByPlaceholder('seu@email.com').fill('birthday@example.invalid');
      await page.getByPlaceholder('Mínimo 6 caracteres').fill('fake-password');
      await page.getByPlaceholder('Repita a palavra-passe').fill('fake-password');
    };
    await fillRegistration();
    const registration = page.getByLabel('Data de nascimento (opcional)', { exact: true });
    assert.equal(await registration.getAttribute('required'), null);
    await page.screenshot({path:`.tools/birthday-register-${mode}.png`,fullPage:true});
    await registration.fill('2999-01-01');
    await page.locator('form').evaluate(form => { form.noValidate=true;form.requestSubmit(); });
    await page.getByText('Indica uma data de nascimento válida, anterior ao dia de hoje.').waitFor();
    assert.equal(await page.evaluate(() => window.birthdayTest.accounts), 0);
    await registration.fill('1992-02-29');
    await page.getByRole('button', { name: 'Criar Conta', exact: true }).click();
    await page.waitForFunction(() => window.birthdayTest.created);
    const created = await page.evaluate(() => window.birthdayTest);
    assert.equal(created.registration.data.birthday, '1992-02-29');
    assert.equal(created.created.birthday, '1992-02-29');
    assert.deepEqual(created.registration.options, { merge: true });
    assert(!('loyaltyPoints' in created.registration.data), 'Registration never credits its own reward');
    await fillRegistration();
    await page.getByRole('button', { name: 'Criar Conta', exact: true }).click();
    await page.waitForFunction(() => window.birthdayTest.created);
    assert.equal(await page.evaluate(() => 'birthday' in window.birthdayTest.registration.data), false, 'Registration works without a birthday');
    await fillRegistration();
    await registration.fill('1992-02-29');
    await page.evaluate(() => {window.birthdayTest.failRegistration=true;});
    const warning = page.waitForEvent('dialog').then(async dialog => { assert.match(dialog.message(), /conta foi criada.*não foi possível guardar a data/); await dialog.accept(); });
    await page.getByRole('button', { name: 'Criar Conta', exact: true }).click();
    await warning;
    await page.waitForFunction(() => window.birthdayTest.created);
    assert.equal(await page.evaluate(() => 'birthday' in window.birthdayTest.created), false, 'A failed profile write never pretends that the date was saved');

    await page.goto('http://127.0.0.1:5195/__birthday#account');
    await page.getByRole('link', { name: 'Registar data de nascimento' }).click();
    const field = page.getByLabel('Data de nascimento (opcional)', { exact: true });
    await field.fill('1990-07-14');
    await page.evaluate(() => window.updateFixtureUser({phone:'912345678'}));
    assert.equal(await field.inputValue(), '1990-07-14', 'Profile refresh keeps unsaved changes');
    await page.evaluate(() => {window.birthdayTest.fail=true;});
    const save = page.getByRole('button', { name: 'Guardar Alterações', exact: true });
    await save.click();
    await page.getByText('Não foi possível guardar as alterações. Os dados continuam no formulário; tenta novamente.').waitFor();
    assert.equal(await field.inputValue(), '1990-07-14');
    assert.equal(await page.getByText('Guardado com sucesso!').count(), 0);
    await page.evaluate(() => {window.birthdayTest.fail=false;window.birthdayTest.hold=true;});
    await save.click();
    await page.waitForFunction(() => !!window.birthdayTest.release);
    assert(await page.getByRole('button', {name:'A guardar…'}).isDisabled());
    await page.locator('form').evaluate(form => { form.requestSubmit();form.requestSubmit(); });
    assert.equal(await page.evaluate(() => window.birthdayTest.saves.length), 2, 'Only the failed attempt and one deliberate retry');
    await page.evaluate(() => window.birthdayTest.release());
    await page.getByText('Guardado com sucesso!').waitFor();
    assert.deepEqual(Object.keys(await page.evaluate(() => window.birthdayTest.saves.at(-1))).sort(), ['birthday','name','nif','phone']);
    await page.reload();
    await page.getByLabel('Data de nascimento (opcional)', { exact: true }).waitFor();
    assert.equal(await field.inputValue(), '1990-07-14', 'Saved value survives reopening the account');
    await page.screenshot({path:`.tools/birthday-profile-${mode}.png`,fullPage:true});
    await page.getByRole('button', { name: 'Visão Geral', exact: true }).click();
    assert.equal(await page.getByRole('region', {name:'Bónus de aniversário'}).count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.deepEqual(errors, []);
    await page.screenshot({path:`.tools/birthday-${mode}.png`,fullPage:true});
    await context.close();
    console.log(`${mode}: optional registration, validation, merged storage, profile reminder, failed-save recovery, single retry and persistence: OK`);
  }
} finally { await browser.close(); await server.close(); }
