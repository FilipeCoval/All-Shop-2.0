import type {Product} from '../types/domain';
import type {InventoryLot,AdminOrder} from '../features/admin/adminTypes';
import {inventoryLotPhysicalQuantity,inventoryLotIncomingQuantity} from './inventoryReceipt';
import {receivedCashbackPerUnit} from './orderProductValuation';
import {effectiveProductPrice} from './productPricing';
import {calculateShippingCost} from './shipping';
import {marginAssessment} from './loyaltyInsights';
import type {LoyaltySettings} from './loyaltyPreview';

/** Admin-only input, held in memory. Never serialize catalogue costs to the loyalty demo. */
export type MarginCatalog = {products:Product[];lots:InventoryLot[];orders:AdminOrder[]};
const normalize=(x:unknown)=>String(x??'').normalize('NFKC').trim().toLocaleLowerCase('pt');
const valid=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const cents=(v:number)=>Math.round(v*100);
export type CatalogChoice={key:string;productId:number;name:string;variant?:string;category:string;unitPrice:number};
export function catalogChoices(products:Product[],now=Date.now()):CatalogChoice[]{
 return products.flatMap<CatalogChoice>(p=>p.variants?.length?p.variants.filter(v=>valid(v.price)).map(v=>({key:p.id+':'+encodeURIComponent(v.name),productId:p.id,name:p.name,variant:v.name,category:p.category,unitPrice:cents(v.price)})):valid(p.price)?[{key:String(p.id),productId:p.id,name:p.name,category:p.category,unitPrice:cents(effectiveProductPrice(p,now))}]:[]).sort((a,b)=>(a.name+(a.variant??'')).localeCompare(b.name+(b.variant??''),'pt'));
}
export function catalogLotOptions(choice:CatalogChoice,lots:InventoryLot[]){
 return lots.filter(l=>Number(l.publicProductId)===choice.productId&&normalize(l.variant)===normalize(choice.variant)).map(l=>{
   const quantity=inventoryLotPhysicalQuantity(l),incoming=inventoryLotIncomingQuantity(l);
   const count=Number(l.quantityBought);
   const gross=valid(l.purchasePrice)?l.purchasePrice:valid(l.grossPurchaseTotal)&&count>0?(l.grossPurchaseTotal+(valid(l.supplierShippingCost)?l.supplierShippingCost:0)+(valid(l.customsCost)?l.customsCost:0))/count:null;
   const cashback=gross===null?null:Math.min(gross,receivedCashbackPerUnit(l));
   return {id:l.id,name:l.name,supplier:l.supplierName,date:l.purchaseDate,quantity,incoming,gross,cashback,net:gross===null||cashback===null?null:Math.max(0,gross-cashback)};
 }).filter(l=>l.quantity>0||l.incoming>0).sort((a,b)=>(b.date??'').localeCompare(a.date??''));
}
export function catalogCost(choice:CatalogChoice,lots:InventoryLot[],quantity:number,lotId=''){
 const options=catalogLotOptions(choice,lots);
 const selected=lotId?options.filter(l=>l.id===lotId):options.filter(l=>l.quantity>0);
 const total=selected.reduce((sum,l)=>sum+(lotId?l.quantity+l.incoming:l.quantity),0);
 if(!Number.isSafeInteger(quantity)||quantity<1)return {options,available:total,error:'Indica uma quantidade válida.'} as const;
 if(!total)return {options,available:0,error:'Não há unidades deste produto/variante com lote recebido. Seleciona um lote em trânsito, se existir.'} as const;
 if(quantity>total)return {options,available:total,error:'Quantidade superior às unidades registadas nos lotes selecionados.'} as const;
 if(selected.some(l=>l.net===null))return {options,available:total,error:'Há lotes sem custo de aquisição registado. Seleciona um lote com custo conhecido ou completa os dados no stock.'} as const;
 const average=(key:'gross'|'cashback'|'net')=>selected.reduce((sum,l)=>sum+(l[key]??0)*(lotId?l.quantity+l.incoming:l.quantity),0)/total;
 return {options,available:total,subtotal:choice.unitPrice*quantity,productCost:cents(average('net')*quantity),grossCost:cents(average('gross')*quantity),cashback:cents(average('cashback')*quantity),unitCost:cents(average('net')),minUnit:cents(Math.min(...selected.map(l=>l.net!))),maxUnit:cents(Math.max(...selected.map(l=>l.net!))),source:lotId?(selected[0].incoming>0?'Lote em trânsito':'Lote selecionado'):'Custo médio ponderado do stock físico recebido',error:undefined};
}
export function recentShippingCost(choice:CatalogChoice,quantity:number,orders:AdminOrder[]){
 const candidate=orders.filter(o=>{
   if(o.shippingInfo?.deliveryMethod==='Pickup'||!['Enviado','Entregue'].includes(o.status??'')||!valid(o.storeShippingCost)||o.storeShippingCost<=0)return false;
   const items=o.packages?.length?o.packages.flatMap(p=>p.items??[]):o.items??[];
   return items.length===1&&Number(items[0].productId)===choice.productId&&normalize(items[0].selectedVariant)===normalize(choice.variant)&&Number(items[0].quantity??1)===quantity;
 }).sort((a,b)=>(b.date??'').localeCompare(a.date??''))[0];
 return candidate?{cost:cents(candidate.storeShippingCost!),date:candidate.date}:null;
}
export type CatalogDiscount={type:'percent'|'fixed'|'shipping';value:number;cap:number};
export function evaluateCatalogMargin(cost:{subtotal:number;productCost:number},discount:CatalogDiscount,delivery:'Shipping'|'Pickup',shippingCost:number,settings:LoyaltySettings){
 if(!valid(discount.value)||!valid(discount.cap)||discount.type==='percent'&&discount.value>100)throw Error('Desconto inválido.');
 const merchandiseDiscount=Math.min(cost.subtotal,discount.type==='percent'?Math.min(discount.cap,Math.round(cost.subtotal*discount.value/100)):discount.type==='fixed'?cents(discount.value):0);
 const beforeShipping=cents(calculateShippingCost({subtotal:cost.subtotal/100,deliveryMethod:delivery,isAuthenticated:true}));
 const shippingPaid=cents(calculateShippingCost({subtotal:(cost.subtotal-merchandiseDiscount)/100,deliveryMethod:delivery,isAuthenticated:true}));
 const base={subtotal:cost.subtotal,productCost:cost.productCost,shippingCost:delivery==='Pickup'?0:shippingCost};
 const before=marginAssessment({...base,shippingPaid:beforeShipping,merchandiseDiscount:0,shippingDiscount:0},settings);
 const after=marginAssessment({...base,shippingPaid,merchandiseDiscount,shippingDiscount:discount.type==='shipping'?Math.min(shippingPaid,cents(discount.value)):0},settings);
 return {before,after,beforeShipping,shippingPaid:after.paidTotal-after.paidMerchandise,impact:after.net-before.net};
}
