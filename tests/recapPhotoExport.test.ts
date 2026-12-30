import assert from 'node:assert/strict';
import {containRecapPhoto} from '../src/features/admin/recap-preview/recapPhotoGeometry';
import {allowedRecapMediaUrl,cataloguePhotoReferences,cataloguePhotoUrls} from '../src/domain/recapCataloguePhotos';
import {prepareVideoAssets,RecapPhotosUnavailableError,type PhotoProgress} from '../src/features/admin/recap-preview/recapVideoRenderer';
import type {VideoRecap,VideoProduct} from '../src/features/admin/recap-preview/recapVideoModel';

for(const [w,h] of [[1200,300],[300,1200],[800,800],[640,480]]){
  const fit=containRecapPhoto(w,h,70,630,940,390);
  assert.ok(fit.x>=70&&fit.y>=630&&fit.x+fit.width<=1010.001&&fit.y+fit.height<=1020.001);
  assert.ok(Math.abs(fit.width/fit.height-w/h)<1e-8);
  assert.ok(fit.width===940||fit.height===390);
}
const product={id:123,image:'/a.png',images:['/a.png','/b.png'],variants:[{image:'/c.png'}]};
assert.deepEqual(cataloguePhotoUrls(product),['/a.png','/b.png','/c.png']);
assert.deepEqual(cataloguePhotoReferences([product]).get('/c.png'),{productId:123,photoIndex:2});
const good='https://firebasestorage.googleapis.com/v0/b/allshop-store-70851.firebasestorage.app/o/products_public%2Fexample.png?alt=media';
assert.ok(allowedRecapMediaUrl(good));
for(const bad of [good.replace('products_public','private'),good.replace('allshop-store-70851','other'),good.replace('https:','http:'),'https://127.0.0.1/a.png','https://ae01.alicdn.com.evil.example/a.png','https://user@ae01.alicdn.com/a.png'])assert.equal(allowedRecapMediaUrl(bad),null);

const ready=new Set<string>();
let release:()=>void=()=>{};
const decoding=new Promise<void>(resolve=>{release=resolve;});
class FakeImage {
  naturalWidth=800;naturalHeight=400;crossOrigin='';referrerPolicy='';onload:(()=>void)|null=null;onerror:(()=>void)|null=null;source='';
  set src(value:string){this.source=value;queueMicrotask(()=>value.includes('missing')?this.onerror?.():this.onload?.());}
  async decode(){if(this.source.includes('slow'))await decoding;ready.add(this.source);}
  removeAttribute(){}
}
const ctx=new Proxy({},{
  get(_t,key){
    if(key==='createLinearGradient')return()=>({addColorStop(){}});
    if(key==='drawImage')return(image:FakeImage)=>{if(image instanceof FakeImage)assert.ok(ready.has(image.source),'must decode before drawing');};
    return()=>{};
  },
  set(){return true;}
});
Object.defineProperties(globalThis,{
  window:{value:{setTimeout,clearTimeout},configurable:true},
  document:{value:{createElement:()=>({width:0,height:0,getContext:()=>ctx})},configurable:true},
  Image:{value:FakeImage,configurable:true},
});
const products:VideoProduct[]=[{name:'Produto A',quantity:1,photos:['/slow.png']},{name:'Produto B',quantity:2,photos:['/missing.png','/alternate.png']}];
const data={slides:[{kind:'favorites',products}]} as VideoRecap;
const progress:PhotoProgress[]=[];
let completed=false;
const assetsPromise=prepareVideoAssets(data,new AbortController().signal,{onPhotoProgress:p=>progress.push(p)}).then(a=>{completed=true;return a;});
await new Promise(r=>setTimeout(r,10));
assert.equal(completed,false,'do not finish preparing while a photo is still decoding');
release();
const assets=await assetsPromise;
assert.equal(assets.photos.size,2);
assert.deepEqual(progress.at(-1),{ready:2,checked:2,total:2});
const missing={slides:[{kind:'favorites',products:[{name:'Produto C',quantity:1,photos:['/missing.png']}]}]} as VideoRecap;
await assert.rejects(prepareVideoAssets(missing,new AbortController().signal),e=>e instanceof RecapPhotosUnavailableError&&e.products.includes('Produto C'));
assert.equal((await prepareVideoAssets(missing,new AbortController().signal,{allowMissing:true})).missingPhotos,1);
console.log('Recap photos: aspect ratios, catalogue reference restrictions, decode gate, alternatives, progress and explicit missing photos OK.');
