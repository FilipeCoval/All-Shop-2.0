import {buildAnnualRecap} from './recapModel';

export const RECAP_TOP_PRODUCTS=5;
export const RECAP_FINALE_TITLE='Obrigada por este ano maravilhoso!';

/** Preserve distinct models and materials; only normalize known historical names. */
export function canonicalRecapProductName(value:string):string {
  const name=value.trim().replace(/\s+/g,' ');
  // The M2 was sold under the plain model name and under an Android-version title.
  // Never merge M2 Pro, other H96 models or accessories with the M2.
  if(/^(?:tv\s*box\s+)?h96\s*max\s*m2(?:\s*(?:[-–—]\s*)?android\s*\d+(?:\.\d+)?)?$/i.test(name))return 'TV Box H96 Max M2';
  return name;
}

/** Read-only presentation normalization before all store/account/admin aggregates.
 * Stable catalogue IDs resolve renamed products and variants. Legacy items whose
 * catalogue entry is gone still retain their historical name (including aliases).
 * No inventory, order records, prices, quantities or ownership are modified. */
export function buildGroupedAnnualRecap(data:Parameters<typeof buildAnnualRecap>[0],year?:number,now?:Date){
  const catalog=new Map(data.products.map(p=>[p.id,p]));
  const orders=data.orders.map(order=>{
    if(!Array.isArray(order.items))return order;
    const items=order.items.map(item=>{
      if(!item||typeof item!=='object')return item;
      const historical=typeof item.name==='string'?item.name:'';
      const current=item.isCustom?undefined:catalog.get(Number(item.productId))?.name;
      const name=canonicalRecapProductName(current?.trim()||historical);
      return name&&name!==item.name?{...item,name}:item;
    });
    return {...order,items};
  });
  return buildAnnualRecap({...data,orders},year,now);
}
