import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
const {JSDOM}=await import(process.env.JSDOM_MODULE ? pathToFileURL(process.env.JSDOM_MODULE).href : 'jsdom');
const dom=new JSDOM('<html><body><div id="root"></div></body></html>',{url:'https://test.invalid/?retry',pretendToBeVisual:true});
for(const k of ['window','document','navigator','localStorage','location','HTMLElement','Event','MouseEvent'])Object.defineProperty(globalThis,k,{configurable:true,value:k==='window'?dom.window:dom.window[k]});
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const React=await import('react');
const {createRoot}=await import('react-dom/client');
const {Simulate}=await import('react-dom/test-utils');
const {act}=React;
const server=await createServer({server:{middlewareMode:true},appType:'custom'});
const root=createRoot(document.getElementById('root'));
try{
 const {default:Cart}=await server.ssrLoadModule('/components/CartDrawer.tsx');
 const items=[{id:6,cartItemId:'fixture',name:'Filamento teste',selectedVariant:'Preto',price:12.5,image:'/black.webp',quantity:2,reservedUntil:new Date(Date.now()+600000).toISOString()}];
 let calls=[],fail=true;
 const onCheckout=async(order,draft=false)=>{calls.push({order,draft});await new Promise(r=>setTimeout(r,10));if(!draft&&fail){fail=false;return false;}return true;};
 const props={isOpen:true,onClose(){},cartItems:items,onRemoveItem(){},onUpdateQuantity(){},onRenewReservation:async()=>{},total:25,onCheckout,user:null,onOpenLogin(){},onAddFreebie(){},publicProducts:[]};
 const button=(name)=>[...document.querySelectorAll('button')].find(b=>b.textContent.includes(name));
 const click=async(name)=>{const b=button(name);assert.ok(b,name);await act(async()=>{b.click();});};
 const fill=async(placeholder,value)=>{const el=document.querySelector('input[placeholder="'+placeholder+'"]');assert.ok(el);await act(async()=>{el.value=value;Simulate.change(el);});};
 async function prepare(key){
  await act(async()=>root.render(React.createElement(Cart,{...props,key})));
  await click('Continuar Compra');await click('Levantar na Loja');
  await fill('Nome Completo *','Cliente fictício');await fill('Email *','test@example.invalid');await fill('Telemóvel *','000000000');
  await click('Continuar Compra');
  assert.ok(button('Confirmar encomenda no site'));assert.ok(button('Enviar via WhatsApp'));assert.ok(button('Enviar via Telegram'));
  assert.match(document.body.textContent,/Total a pagar/);
 }
 await prepare('direct');
 const b=button('Confirmar encomenda no site');
 await act(async()=>{b.click();b.click();await new Promise(r=>setTimeout(r,25));});
 assert.equal(calls.length,1);
 await act(async()=>{button('Confirmar encomenda no site').click();await new Promise(r=>setTimeout(r,25));});
 assert.equal(calls.length,2);assert.equal(calls[0].order.id,calls[1].order.id);assert.equal(calls[1].order.total,25);assert.equal(calls[1].order.items[0].selectedVariant,'Preto');
 assert.deepEqual(calls.map(c=>c.draft),[false,false]);assert.match(document.body.textContent,/Pedido Registado!/);
 for(const platform of ['WhatsApp','Telegram']){
  calls=[];await prepare(platform);await act(async()=>{button('Enviar via '+platform).click();await new Promise(r=>setTimeout(r,25));});assert.equal(calls.length,1);assert.equal(calls[0].draft,true);assert.equal(calls[0].order.status,'A confirmar');
 }
 console.log('Direct checkout DOM: direct payment summary, double-click guard, retry same reference, success and both messaging paths OK (mock checkout).');
}finally{await act(async()=>root.unmount());await server.close();dom.window.close();}
