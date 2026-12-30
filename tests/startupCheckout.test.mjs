import { createServer } from 'vite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';

// Exercise the real drawer with both session states, without submitting orders.
const previousStorage = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>null,setItem(){},removeItem(){}}});
const server = await createServer({server:{middlewareMode:true},appType:'custom'});
try {
  const {default:Cart}=await server.ssrLoadModule('/components/CartDrawer.tsx');
  const props={isOpen:true,onClose(){},cartItems:[{id:123,name:'Test',price:20,quantity:1,cartItemId:'fixture',reservedUntil:new Date(Date.now()+600000).toISOString(),image:'/brand/all-shop-logo.png'}],onRemoveItem(){},onUpdateQuantity(){},onRenewReservation:async()=>{},total:20,onCheckout:async()=>{throw Error('Render must not submit an order');},user:null,onOpenLogin(){},onAddFreebie(){},publicProducts:[]};
  const pending=renderToStaticMarkup(React.createElement(Cart,{...props,sessionLoading:true}));
  assert.match(pending,/<button[^>]*disabled[^>]*>A verificar sessão…<\/button>/);
  assert.match(pending,/A confirmar/);
  const ready=renderToStaticMarkup(React.createElement(Cart,{...props,sessionLoading:false}));
  const continueButton=ready.match(/<button([^>]*)>Continuar Compra<\/button>/);
  assert.ok(continueButton);
  assert.doesNotMatch(continueButton[1],/\sdisabled(?:[\s=>])/);
  assert.match(ready,/24,99/); // Existing 20€ subtotal + 4.99€ guest delivery.
  console.log('Checkout startup: pending session blocks continuation; resolved session preserves existing totals and checkout. OK');
} finally {
  await server.close();
  if(previousStorage) Object.defineProperty(globalThis,'localStorage',previousStorage);
  else delete globalThis.localStorage;
}
