import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { merchantFeed, merchantItemId, merchantRegionalFeed } from '../src/server/merchantFeed.js';
import sitemap from '../api/sitemap.js';
import type { Product } from '../types.js';

const base:Product = {id:123,name:'Filamento SUNLU & PLA',category:'Impressão 3D',price:12.5,stock:5,description:'Bobina & filamento < detalhes\u0000',image:'/black.webp',features:[]};
const black={name:'Preto',price:11.5,stock:2,image:'/black.webp'};
const white={name:'Branco',price:13,stock:0,image:'/white.webp'};
const product={...base,variantLabel:'Cor',variants:[black,white]};
const feed=merchantFeed([product]);
assert.equal(feed.count,2);
assert.deepEqual(feed.omitted,[]);
assert.match(feed.xml, /<g:price>11.50 EUR<\/g:price>/);
assert.match(feed.xml, /<g:price>13.00 EUR<\/g:price>/);
assert.match(feed.xml, /<g:color>Branco<\/g:color>/);
assert.match(feed.xml, /<g:item_group_id>123<\/g:item_group_id>/);
assert.match(feed.xml, /<g:variant_option><g:name>Cor<\/g:name><g:value>Preto<\/g:value>/);
assert.match(feed.xml, /<g:link>https:\/\/www.all-shop.net\/p\/123\?variant=Preto<\/g:link>/);
assert.match(feed.xml, /<g:availability>in_stock<\/g:availability>/);
assert.match(feed.xml, /<g:availability>out_of_stock<\/g:availability>/);
assert.match(feed.xml, /Filamento SUNLU &amp; PLA/);
assert.match(feed.xml, /filamento &lt; detalhes/);
assert.ok(!feed.xml.includes('\u0000'));
assert.equal(merchantItemId(product,black),merchantItemId({...product,variants:[white,black]}, {...black,stock:9,price:20}));
assert.notEqual(merchantItemId(product,black),merchantItemId(product,white));
assert.equal(merchantFeed([{...base,isPrivate:true},{...base,isFreebie:true},{...base,price:0}]).count,0);
assert.equal(merchantFeed([{...product,variants:[{...white,image:undefined}]}]).count,0);
assert.equal(merchantFeed([{...base,variants:[{name:'4 GB RAM',price:45,stock:1}]}]).count,1);
assert.match(merchantFeed([{...base,variants:[{name:'1 Metro',price:5,stock:1}]}]).xml,/<g:size>1 Metro<\/g:size>/);
assert.match(merchantFeed([{...base,variants:[{name:'USB-C | Preto',price:5,stock:1,image:'/black.webp'}]}]).xml,/<g:color>Preto<\/g:color>/);
assert.match(merchantFeed([{...product,availabilityMode:'COMING_SOON'}]).xml,/<g:availability>out_of_stock<\/g:availability>/);
assert.doesNotMatch(merchantFeed([{...product,availabilityMode:'COMING_SOON'}]).xml,/<g:availability>in_stock<\/g:availability>/);
assert.match(merchantFeed([{...base,price:8,originalPrice:12,promoEndsAt:'2020-01-01'}]).xml,/<g:price>12.00 EUR<\/g:price>/);
assert.match(merchantFeed([{...base,ean:'4006381333931'} as Product]).xml,/<g:gtin>4006381333931<\/g:gtin>/);
assert.doesNotMatch(merchantFeed([{...product,ean:'4006381333931'} as Product]).xml,/<g:gtin>/);
assert.doesNotMatch(merchantFeed([{...base,ean:'1234567890123',supplierName:'SECRET',purchasePrice:3} as Product]).xml,/SECRET|purchasePrice|<g:gtin>|<g:identifier_exists>/);
assert.equal(merchantFeed([{...product,variants:[black,black]}]).count,1);
assert.ok(JSON.parse(readFileSync('vercel.json','utf8')).rewrites.some((r:any)=>r.source==='/merchant-feed.xml' && r.destination==='/api/sitemap?feed=merchant'));
const oldFetch=globalThis.fetch;
const mockResponse=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status});
let status=0,body='',headers:Record<string,string>={};
const res:any={setHeader:(key:string,val:string)=>{headers[key]=val;},status:(code:number)=>{status=code;return res;},send:(value:string)=>{body=value;}};
try {
 globalThis.fetch=async()=>mockResponse({documents:[{name:'projects/x/documents/products_public/123',fields:{name:{stringValue:'Produto'},price:{doubleValue:3.5},stock:{integerValue:'1'},image:{stringValue:'/black.webp'}}}]});
 await sitemap({query:{feed:'merchant'}} as any,res);
 assert.equal(status,200);assert.match(body,/<rss/);assert.equal(headers['Cache-Control'],'no-store');
 assert.equal(headers['X-Robots-Tag'],'noindex');
 await sitemap({query:{}} as any,res);
 assert.equal(status,200);assert.match(body,/<urlset/);
 globalThis.fetch=async()=>mockResponse({},503);
 await sitemap({query:{feed:'merchant'}} as any,res);
 assert.equal(status,503);assert.doesNotMatch(body,/<rss/);
 globalThis.fetch=async()=>mockResponse({documents:[]});
 await sitemap({query:{feed:'merchant'}} as any,res);
 assert.equal(status,503);assert.doesNotMatch(body,/<rss/);
} finally {globalThis.fetch=oldFetch;}
console.log('Merchant feed: price, stock, colour, identifiers, private/offer exclusion, stability, XML escaping and fail-closed endpoint OK.');

// Every offer in the primary source has a matching exclusion in the two islands.
const regional = merchantRegionalFeed([product]);
assert.equal(regional.count, feed.count);
assert.equal((regional.xml.match(/<g:region_id>pt_ilhas<\/g:region_id>/g) ?? []).length, feed.count);
for (const id of feed.ids) assert.ok(regional.xml.includes('<g:id>'+id+'</g:id>'));
assert.equal((regional.xml.match(/<g:availability>out_of_stock<\/g:availability>/g) ?? []).length, feed.count);
assert.doesNotMatch(regional.xml, /<g:price>|<g:availability>in_stock/);
assert.ok(JSON.parse(readFileSync('vercel.json','utf8')).rewrites.some((r:any)=>r.source==='/merchant-regional-feed.xml' && r.destination==='/api/sitemap?feed=merchant-regional'));
try {
 globalThis.fetch=async()=>mockResponse({documents:[{name:'projects/x/documents/products_public/123',fields:{name:{stringValue:'Produto'},price:{doubleValue:3.5},stock:{integerValue:'1'},image:{stringValue:'/black.webp'}}}]});
 await sitemap({query:{feed:'merchant-regional'}} as any,res);
 assert.equal(status,200);assert.match(body,/<g:region_id>pt_ilhas<\/g:region_id>/);assert.equal(headers['Cache-Control'],'no-store');
 globalThis.fetch=async()=>mockResponse({},503);
 await sitemap({query:{feed:'merchant-regional'}} as any,res);assert.equal(status,503);assert.doesNotMatch(body,/<rss/);
} finally {globalThis.fetch=oldFetch;}
