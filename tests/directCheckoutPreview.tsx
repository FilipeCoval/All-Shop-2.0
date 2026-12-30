import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import CartDrawer from '../components/CartDrawer';
import ClientArea from '../components/ClientArea';
import type { CartItem, Order } from '../types';
import '../src/index.css';
const fixture:CartItem[]=[{id:6,cartItemId:'fixture',name:'Filamento teste',selectedVariant:'Preto',price:12.5,image:'/brand/all-shop-logo.png',quantity:2,reservedUntil:new Date(Date.now()+600000).toISOString()}];
const calls:Array<{order:Order;draft:boolean}>=[];
Object.assign(window,{checkoutCalls:calls});
function Preview(){
 const params = new URLSearchParams(location.search);
 const [items,setItems]=useState(params.has('restore') ? [] : fixture);
 const [failed,setFailed]=useState(false);
 const onCheckout=async(order:Order,draft=false)=>{
  calls.push({order,draft});
  await new Promise(resolve=>setTimeout(resolve,300));
  if(!draft && !failed && new URLSearchParams(location.search).has('retry')) {setFailed(true);return false;}
  if(!draft)setItems([]);
  return params.has('canonical') ? { ...order, total: 26.5 } : true;
 };
 if (params.has('account')) {
  const status = (params.get('status') || 'Processamento') as Order['status'];
  const order: Order = { id: 'AS-654321', status, date: new Date().toISOString(), total:25, items:[], shippingInfo:{name:'Cliente fictício',email:'test@example.invalid',phone:'912345678',street:'Rua de Testes',doorNumber:'1',zip:'1250-146',city:'Lisboa',deliveryMethod:'Shipping',paymentMethod:params.has('cod')?'Cobrança':'MB Way'} };
  return <ClientArea user={{uid:'fixture',name:'Cliente fictício',email:'test@example.invalid',tier:'Bronze',loyaltyPoints:0}} orders={[order]} onLogout={()=>{}} onUpdateUser={()=>{}} wishlist={[]} onToggleWishlist={()=>{}} onAddToCart={()=>{}} publicProducts={[]} onOpenSupportChat={()=>{}} onCheckout={onCheckout}/>;
 }
 return <CartDrawer isOpen onClose={()=>{}} cartItems={items} onRemoveItem={()=>{}} onUpdateQuantity={()=>{}} onRenewReservation={async()=>{}} total={items.reduce((t,i)=>t+i.price*i.quantity,0)} onCheckout={onCheckout} user={null} onOpenLogin={()=>{}} onAddFreebie={()=>{}} publicProducts={[]}/>;
}
createRoot(document.getElementById('root')!).render(<Preview/>);
