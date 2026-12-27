import assert from 'node:assert/strict';
import { initialPublicCatalog, parseInitialPublicCatalog, INITIAL_PUBLIC_CATALOG_ID } from '../src/domain/initialPublicCatalog';
const products=[{id:123,name:'Filamento teste',price:12.5,image:'/image.webp',stock:2}];
assert.deepEqual(parseInitialPublicCatalog(products),products);
assert.deepEqual(parseInitialPublicCatalog([]),[]);
assert.equal(parseInitialPublicCatalog([{...products[0],isPrivate:true}]),null);
assert.equal(parseInitialPublicCatalog([{...products[0],id:'123'}]),null);
assert.equal(parseInitialPublicCatalog([{...products[0],name:''}]),null);
assert.equal(parseInitialPublicCatalog({products}),null);
const descriptor=Object.getOwnPropertyDescriptor(globalThis,'document');
try {
 Object.defineProperty(globalThis,'document',{configurable:true,value:{getElementById:(id:string)=>id===INITIAL_PUBLIC_CATALOG_ID?{textContent:JSON.stringify(products)}:null}});
 assert.deepEqual(initialPublicCatalog(),products);
 Object.defineProperty(globalThis,'document',{configurable:true,value:{getElementById:()=>({textContent:'broken'})}});
 assert.equal(initialPublicCatalog(),null);
 Object.defineProperty(globalThis,'document',{configurable:true,value:{getElementById:()=>null}});
 assert.equal(initialPublicCatalog(),null);
}finally{if(descriptor)Object.defineProperty(globalThis,'document',descriptor);else Reflect.deleteProperty(globalThis,'document');}
console.log('Initial public catalog: direct HTML data, empty catalog, privacy filtering and malformed-data fallback OK');
