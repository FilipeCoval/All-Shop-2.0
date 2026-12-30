import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import CartDrawer from '../components/CartDrawer';
import type { CartItem, Order } from '../types';
const fixture:CartItem[]=[{id:6,cartItemId:'fixture',name:'Filamento teste',selectedVariant:'Preto',price:12.5,image:'/brand/all-shop-logo.png',quantity:2,reservedUntil:new Date(Date.now()+600000).toISOString()}];
const calls:Array<{order:Order;draft:boolean}>=[];
Object.assign(window,{checkoutCalls:calls});
function Preview(){
 const [items,setItems]=useState(fixture);
 const [failed,setFailed]=useState(false);
 const onCheckout=async(order:Order,draft=false)=>{
  calls.push({order,draft});
  await new Promise(resolve=>setTimeout(resolve,300));
  if(!draft && !failed && new URLSearchParams(location.search).has('retry')) {setFailed(true);return false;}
  if(!draft)setItems([]);
  return true;
 };
 return <CartDrawer isOpen onClose={()=>{}} cartItems={items} onRemoveItem={()=>{}} onUpdateQuantity={()=>{}} onRenewReservation={async()=>{}} total={items.reduce((t,i)=>t+i.price*i.quantity,0)} onCheckout={onCheckout} user={null} onOpenLogin={()=>{}} onAddFreebie={()=>{}} publicProducts={[]}/>;
}
createRoot(document.getElementById('root')!).render(<Preview/>);
