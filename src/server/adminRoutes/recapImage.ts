import type {VercelRequest,VercelResponse} from '@vercel/node';
import {ApiError,requireAdmin,requirePost} from '../adminAuth.js';
import {getAdminDb} from '../firebaseAdmin.js';
import {allowedRecapMediaUrl,cataloguePhotoUrls} from '../../domain/recapCataloguePhotos.js';

const MAX_BYTES=3_800_000;
const ALLOWED_TYPES=new Set(['image/jpeg','image/png','image/webp','image/avif','image/gif']);
export default async function handler(request:VercelRequest,response:VercelResponse) {
  if(!requirePost(request,response))return;
  await requireAdmin(request);
  const {productId,photoIndex}=request.body??{};
  if(!Number.isSafeInteger(productId)||productId<=0||!Number.isInteger(photoIndex)||photoIndex<0||photoIndex>=100)
    throw new ApiError(400,'Referência de fotografia inválida.');
  const product=await getAdminDb().collection('products_public').doc(String(productId)).get();
  const raw=product.exists?cataloguePhotoUrls(product.data()??{})[photoIndex]:undefined;
  const url=raw&&allowedRecapMediaUrl(raw);
  if(!url)throw new ApiError(404,'Fotografia de catálogo indisponível para exportação.');
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),15_000);
  try{
    const upstream=await fetch(url,{signal:controller.signal,redirect:'error',headers:{Accept:'image/avif,image/webp,image/png,image/jpeg,image/gif'}});
    const type=(upstream.headers.get('content-type')??'').split(';')[0].trim().toLowerCase();
    if(!upstream.ok||!ALLOWED_TYPES.has(type)||Number(upstream.headers.get('content-length'))>MAX_BYTES||!upstream.body)
      throw new ApiError(422,'Fotografia indisponível ou demasiado grande.');
    const reader=upstream.body.getReader(), chunks:Buffer[]=[];
    let size=0;
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>MAX_BYTES){await reader.cancel();throw new ApiError(422,'Fotografia demasiado grande.');}
      chunks.push(Buffer.from(value));
    }
    if(!size)throw new ApiError(422,'Fotografia vazia.');
    response.setHeader('Cache-Control','private, no-store');
    response.setHeader('X-Content-Type-Options','nosniff');
    response.setHeader('Content-Type',type);
    return response.status(200).send(Buffer.concat(chunks,size));
  }catch(error){
    if(error instanceof ApiError)throw error;
    throw new ApiError(502,'Não foi possível recuperar a fotografia.');
  }finally{clearTimeout(timer);controller.abort();}
}
