// Read-only catalog snapshot -> local responsive derivatives. Never writes Firestore.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { publicDocument } from '../src/server/publicSeo';
import { withFilamentImageCutout } from '../src/domain/filamentImageOverrides';
const endpoint = 'https://firestore.googleapis.com/v1/projects/allshop-store-70851/databases/(default)/documents/';
const run = promisify(execFile);
const get = async (url:string) => (await run('curl',['-fsSL','--max-time','25',url],{maxBuffer:25*1024*1024,encoding:'buffer'})).stdout;
const catalog = JSON.parse((await get(endpoint+'products_public?pageSize=300')).toString());
if (catalog.nextPageToken) throw new Error('Paginated catalog: extend snapshot before regenerating');
const products = catalog.documents.map(publicDocument).filter(Boolean).map(withFilamentImageCutout);
const urls = new Set<string>();
for(const p of products) for(const image of [p.image,...(p.images??[]),...(p.variants??[]).map((v:any)=>v.image)]) if(image) urls.add(image);
for(const doc of JSON.parse((await get(endpoint+'store_categories?pageSize=300')).toString()).documents??[]) {
 const image=doc.fields?.image?.stringValue; if(image) urls.add(image);
}
const home=await readFile('components/Home.tsx','utf8');
for(const m of home.matchAll(/https:\/\/[^"\s]+/g)) urls.add(m[0]);
urls.add('/brand/all-shop-logo.png'); urls.add('/brand/all-shop-logo-dark.png');
const constants=await readFile('constants.ts','utf8');
const avatar=constants.match(/BOT_AVATAR_URL = "([^"]+)"/)?.[1]; if(avatar) urls.add(avatar);
await mkdir('public/optimized',{recursive:true});
const mapping:Record<string,{small:string;large:string;smallWidth?:number;largeWidth?:number}>= {};
let sourceBytes=0,smallBytes=0,largeBytes=0; const failures:string[]=[];
const queue=[...urls];
await Promise.all(Array.from({length:4},async()=>{
 while(queue.length){const source=queue.shift()!;
 try {
  const id=createHash('sha256').update(source).digest('hex').slice(0,16);
  const files=[480,1280].map(width=>'/optimized/'+id+'-'+width+'.webp');
  try { const cached = await Promise.all(files.map(f=>readFile('public'+f))); mapping[source]={small:files[0],large:files[1]}; smallBytes+=cached[0].length;largeBytes+=cached[1].length;continue; } catch {}
  const input=source.startsWith('/') ? await readFile('public'+source) : await get(source);
  const sizes: string[]=[];
  for(const width of [480,1280]) {
   const file='/optimized/'+id+'-'+width+'.webp';
   const output=await sharp(input,{animated:false}).rotate().resize({width,withoutEnlargement:true}).webp({quality:82,effort:5}).toBuffer();
   await writeFile('public'+file,output); sizes.push(file);
   if(width===480) smallBytes+=output.length; else largeBytes+=output.length;
  }
  sourceBytes+=input.length; mapping[source]={small:sizes[0],large:sizes[1]};
 } catch(error){failures.push(source); console.error('Kept original:',source.slice(0,100));}
 }
}));
for (const item of Object.values(mapping)) {
 item.smallWidth=(await sharp('public'+item.small).metadata()).width;
 item.largeWidth=(await sharp('public'+item.large).metadata()).width;
}
await writeFile('src/domain/optimizedImages.ts','const images = '+JSON.stringify(mapping,null,2)+';\nexport default images;\n');
console.log(JSON.stringify({images:Object.keys(mapping).length,sourceBytes,smallBytes,largeBytes,failures},null,2));
