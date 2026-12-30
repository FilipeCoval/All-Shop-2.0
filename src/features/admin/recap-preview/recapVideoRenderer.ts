import {containRecapPhoto} from './recapPhotoGeometry';
import type {CataloguePhotoRef} from '../../../domain/recapCataloguePhotos';
import {videoFrame, type VideoRecap, type VideoAccent, type VideoMetric, type VideoProduct} from './recapVideoModel';

export const VIDEO_WIDTH=1080,VIDEO_HEIGHT=1920,VIDEO_FPS=24;
const W=VIDEO_WIDTH,H=VIDEO_HEIGHT;
const WHITE='#f8fafc',SOFT='#c8d6ea',ORANGE='#ff9a4e',GOLD='#ffe199',BLUE='#8edaff',VIOLET='#d9bbff';
const colors:Record<VideoAccent,string>={orange:ORANGE,blue:BLUE,violet:VIOLET,gold:GOLD};
const deep:Record<VideoAccent,string>={orange:'#66381f',blue:'#1d516d',violet:'#493463',gold:'#624c29'};
const fontFamily='Inter, system-ui, sans-serif';
const ease=(t:number)=>1-Math.pow(1-Math.max(0,Math.min(1,t)),3);
const number=(n:number)=>new Intl.NumberFormat('pt-PT',{maximumFractionDigits:0}).format(n);
export type VideoAssets={logo:HTMLImageElement|null;photos:Map<VideoProduct,HTMLCanvasElement>;missingPhotos:number};

function font(ctx:CanvasRenderingContext2D,size:number,bold=true){ctx.font=(bold?'750 ':'400 ')+size+'px '+fontFamily;}
function text(ctx:CanvasRenderingContext2D,s:string,x:number,y:number,size:number,color=WHITE,bold=true,align:CanvasTextAlign='left'){
  ctx.fillStyle=color;font(ctx,size,bold);ctx.textBaseline='top';ctx.textAlign=align;ctx.fillText(s,x,y);
}
function fit(ctx:CanvasRenderingContext2D,s:string,x:number,y:number,size:number,maxWidth:number,color=WHITE,bold=true,align:CanvasTextAlign='left',minSize=24){
  font(ctx,size,bold);while(size>minSize&&ctx.measureText(s).width>maxWidth)font(ctx,--size,bold);
  ctx.fillStyle=color;ctx.textBaseline='top';ctx.textAlign=align;ctx.fillText(s,x,y,maxWidth);
}
function words(ctx:CanvasRenderingContext2D,s:string,size:number,width:number,bold:boolean){
  font(ctx,size,bold);const lines:string[]=[];let current='';
  for(const word of s.trim().split(/\s+/)){
    const candidate=current?current+' '+word:word;
    if(ctx.measureText(candidate).width<=width){current=candidate;continue;}
    if(current)lines.push(current);
    current='';
    for(const char of word){
      if(current&&ctx.measureText(current+char).width>width){lines.push(current);current=char;}else current+=char;
    }
  }
  if(current)lines.push(current);return lines;
}
function wrap(ctx:CanvasRenderingContext2D,s:string,x:number,y:number,size:number,width:number,maxLines:number,color=WHITE,bold=true,align:CanvasTextAlign='left',lineHeight=1.2,minSize=25){
  let lines=words(ctx,s,size,width,bold);
  while(lines.length>maxLines&&size>minSize){size-=2;lines=words(ctx,s,size,width,bold);}
  if(lines.length>maxLines){lines=lines.slice(0,maxLines);while(lines[maxLines-1]&&ctx.measureText(lines[maxLines-1]+'…').width>width)lines[maxLines-1]=lines[maxLines-1].slice(0,-1);lines[maxLines-1]+='…';}
  lines.forEach((line,i)=>text(ctx,line,x,y+i*size*lineHeight,size,color,bold,align));
  return y+lines.length*size*lineHeight;
}
function box(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,fill='#1b2a40',stroke='#34465c',radius=26){
  ctx.fillStyle=fill;ctx.strokeStyle=stroke;ctx.lineWidth=2;ctx.beginPath();ctx.roundRect(x,y,w,h,radius);ctx.fill();ctx.stroke();
}
function metric(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,m:VideoMetric,accent:string){
  box(ctx,x,y,w,212);
  const end=wrap(ctx,m.label,x+30,y+30,30,w-60,2,SOFT,false,'left',1.18,26);
  fit(ctx,m.value,x+30,Math.max(y+93,end+12),78,w-60,m.accent?accent:WHITE,true,'left',28);
}
function background(ctx:CanvasRenderingContext2D,accent:VideoAccent){
  const g=ctx.createLinearGradient(0,0,0,H);g.addColorStop(0,'#09111f');g.addColorStop(1,'#132237');ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
  const light=ctx.createRadialGradient(950,110,20,950,110,1040);light.addColorStop(0,deep[accent]);light.addColorStop(1,'#09111f00');ctx.fillStyle=light;ctx.fillRect(0,0,W,H);
  ctx.strokeStyle='#ffffff16';ctx.lineWidth=2;for(const r of [270,340,410]){ctx.beginPath();ctx.arc(1115,185,r,0,Math.PI*2);ctx.stroke();}
}
function composePhoto(ctx:CanvasRenderingContext2D,img:HTMLImageElement){
  // A low-resolution, softly coloured backdrop works even in Safari canvas,
  // where filter: blur() is not consistently supported.
  const blur=document.createElement('canvas');blur.width=24;blur.height=42;
  const small=blur.getContext('2d');
  if(small){
    small.fillStyle='#132237';small.fillRect(0,0,24,42);
    const scale=Math.max(24/img.naturalWidth,42/img.naturalHeight);
    const w=img.naturalWidth*scale,h=img.naturalHeight*scale;
    small.drawImage(img,(24-w)/2,(42-h)/2,w,h);
    ctx.imageSmoothingEnabled=true;ctx.drawImage(blur,0,0,W,H);
  }else{ctx.fillStyle='#132237';ctx.fillRect(0,0,W,H);}
  const shade=ctx.createLinearGradient(0,0,0,H);
  shade.addColorStop(0,'#0c1424f0');shade.addColorStop(.42,'#0c1424b8');shade.addColorStop(1,'#0c1424f0');
  ctx.fillStyle=shade;ctx.fillRect(0,0,W,H);
  const rect=containRecapPhoto(img.naturalWidth,img.naturalHeight,70,630,940,390);
  ctx.drawImage(img,rect.x,rect.y,rect.width,rect.height);
}
async function loadImage(src:string,signal:AbortSignal,timeout=8000):Promise<HTMLImageElement|null>{
  return new Promise(resolve=>{
    if(signal.aborted){resolve(null);return;}
    const image=new Image();let done=false;
    const finish=(value:HTMLImageElement|null)=>{if(done)return;done=true;clearTimeout(timer);signal.removeEventListener('abort',cancel);image.onload=null;image.onerror=null;if(!value)image.removeAttribute('src');resolve(value);};
    const cancel=()=>finish(null);
    const timer=window.setTimeout(cancel,timeout);signal.addEventListener('abort',cancel,{once:true});
    image.crossOrigin='anonymous';image.referrerPolicy='no-referrer';
    image.onload=async()=>{try{
      if(typeof image.decode==='function')await image.decode();
      if(done||!image.naturalWidth||!image.naturalHeight){finish(null);return;}
      const test=document.createElement('canvas');test.width=test.height=1;
      const ctx=test.getContext('2d');if(!ctx){finish(null);return;}
      ctx.drawImage(image,0,0,1,1);ctx.getImageData(0,0,1,1);finish(image);
    }catch{finish(null);}};
    image.onerror=cancel;image.src=src;
  });
}
async function recoverCataloguePhoto(ref:CataloguePhotoRef,signal:AbortSignal,timeout:number) {
  const local=new AbortController();
  const cancel=()=>local.abort();
  if(signal.aborted)return null;
  signal.addEventListener('abort',cancel,{once:true});
  const timer=window.setTimeout(cancel,timeout);
  let objectUrl:string|undefined;
  try{
    const {auth}=await import('../../../lib/firebase');
    const token=await auth?.currentUser?.getIdToken();
    if(!token||local.signal.aborted)return null;
    const response=await fetch('/api/admin/recap-image',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(ref),cache:'no-store',signal:local.signal});
    if(!response.ok||!response.headers.get('content-type')?.startsWith('image/'))return null;
    objectUrl=URL.createObjectURL(await response.blob());
    return await loadImage(objectUrl,local.signal,8000);
  }catch{return null;}
  finally{clearTimeout(timer);signal.removeEventListener('abort',cancel);if(objectUrl)URL.revokeObjectURL(objectUrl);}
}
export type PhotoProgress={ready:number;checked:number;total:number};
export type VideoAssetOptions={
  catalogue?: ReadonlyMap<string,CataloguePhotoRef>;
  onPhotoProgress?:(progress:PhotoProgress)=>void;
  allowMissing?:boolean;
};
export class RecapPhotosUnavailableError extends Error{
  constructor(public products:string[]){
    super('Não foi possível preparar as fotografias de: '+products.join(', ')+'. Tenta novamente antes de gravar.');
    this.name='RecapPhotosUnavailableError';
  }
}
export async function prepareVideoAssets(data:VideoRecap,signal:AbortSignal,options:VideoAssetOptions={}):Promise<VideoAssets>{
  const products=data.slides.flatMap(s=>s.kind==='favorites'?s.products:[]);
  const photos=new Map<VideoProduct,HTMLCanvasElement>();
  const logoPromise=loadImage('/brand/all-shop-logo-dark.png',signal);
  let checked=0;
  const report=()=>options.onPhotoProgress?.({ready:photos.size,checked,total:products.length});
  report();
  await Promise.all(products.map(async product=>{
    const deadline=performance.now()+45_000;
    try{
      for(const src of product.photos){
        if(signal.aborted||performance.now()>=deadline)break;
        let image=await loadImage(src,signal,Math.min(8000,Math.max(1,deadline-performance.now())));
        const ref=options.catalogue?.get(src);
        if(!image&&ref&&!signal.aborted&&performance.now()<deadline)
          image=await recoverCataloguePhoto(ref,signal,Math.min(21_000,Math.max(1,deadline-performance.now())));
        if(!image)continue;
        try{
          const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
          const ctx=canvas.getContext('2d');if(!ctx)break;
          composePhoto(ctx,image);ctx.getImageData(0,0,1,1);
          photos.set(product,canvas);break;
        }catch{/* try next catalogue photograph */}
      }
    }finally{checked++;report();}
  }));
  const logo=await logoPromise;
  if(signal.aborted)throw new DOMException('Cancelado','AbortError');
  const missing=products.filter(p=>!photos.has(p));
  if(missing.length&&!options.allowMissing)throw new RecapPhotosUnavailableError(missing.map(p=>p.name));
  return {logo,photos,missingPhotos:missing.length};
}
function star(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,filled:number){
  ctx.save();ctx.beginPath();
  for(let i=0;i<10;i++){const a=i*Math.PI/5-Math.PI/2,rr=i%2?r*.43:r;const xx=x+Math.cos(a)*rr,yy=y+Math.sin(a)*rr;if(i===0)ctx.moveTo(xx,yy);else ctx.lineTo(xx,yy);}
  ctx.closePath();ctx.fillStyle='#536176';ctx.fill();ctx.clip();ctx.fillStyle=GOLD;ctx.fillRect(x-r,y-r,2*r*filled,2*r);ctx.restore();
}
const random=(seed:number)=>{const n=Math.sin(seed*127.1+311.7)*43758.5453;return n-Math.floor(n);};
function fireworks(ctx:CanvasRenderingContext2D,t:number){
  const palette=['#ffe199','#ff9a4e','#8edaff','#d9bbff'];
  for(let j=0;j<12;j++){
    const age=((t-j*.48)%5+5)%5;if(age>1.8)continue;
    const x=90+random(j+1)*900,y=265+random(j+74)*1420;
    for(let i=0;i<34;i++){
      const a=random(j*100+i)*Math.PI*2,v=120+random(j*100+i+34)*180,r=v*age*(1-.18*age);
      const xx=x+Math.cos(a)*r,yy=y+Math.sin(a)*r+55*age*age;
      ctx.globalAlpha=Math.max(0,(1-age/1.8))**.8;ctx.strokeStyle=palette[(i+j)%palette.length];ctx.lineWidth=2.8;
      ctx.beginPath();ctx.moveTo(xx-Math.cos(a)*20,yy-Math.sin(a)*20);ctx.lineTo(xx,yy);ctx.stroke();
    }
  }
  ctx.globalAlpha=1;
}
function header(ctx:CanvasRenderingContext2D,data:VideoRecap,assets:VideoAssets,index:number,elapsed:number,accent:string){
  if(assets.logo){
    // Crop the transparent padding in the same original brand artwork as the demo.
    ctx.drawImage(assets.logo,65,14,1626,873,64,69,216,116);
  }else{
    text(ctx,'All',64,99,53,WHITE);const offset=ctx.measureText('All').width;text(ctx,'-Shop',64+offset,99,53,ORANGE);
  }
  text(ctx,data.year+' RECAP',1016,101,32,SOFT,true,'right');
  const w=(952-(data.slides.length-1)*10)/data.slides.length;
  data.slides.forEach((s,i)=>{
    const x=64+i*(w+10),fraction=i<index?1:i===index?Math.max(0,Math.min(1,elapsed/s.seconds)):0;
    ctx.fillStyle='#748297';ctx.beginPath();ctx.roundRect(x,218,w,10,5);ctx.fill();
    if(fraction>0){ctx.fillStyle=accent;ctx.beginPath();ctx.roundRect(x,218,w*fraction,10,5);ctx.fill();}
  });
  ctx.strokeStyle='#536176';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(64,1770);ctx.lineTo(1016,1770);ctx.stroke();
  text(ctx,'ALL-SHOP.NET',64,1797,29,SOFT);
  text(ctx,'Dados até '+data.cutoff,1016,1797,27,SOFT,false,'right');
  if(data.scope!=='store')text(ctx,data.scope==='admin'?'ATIVIDADE ADMINISTRATIVA · PRIVADO':'COMPRAS DA CONTA · PRIVADO',540,1845,24,GOLD,true,'center');
}
export function drawRecapVideoFrame(ctx:CanvasRenderingContext2D,data:VideoRecap,assets:VideoAssets,time:number){
  const {slide,index,elapsed:t}=videoFrame(data,time);const accent=colors[slide.accent];
  ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;
  background(ctx,slide.accent);
  if(slide.kind==='favorites'&&slide.products.length){
    const j=Math.min(slide.products.length-1,Math.floor(t/(slide.seconds/slide.products.length)));
    const photo=assets.photos.get(slide.products[j]);
    if(photo){
      ctx.drawImage(photo,0,0);
      if(j>0){const prev=assets.photos.get(slide.products[j-1]),within=t-j*slide.seconds/slide.products.length;
        if(prev&&within<.45){ctx.globalAlpha=1-ease(within/.45);ctx.drawImage(prev,0,0);ctx.globalAlpha=1;}
      }
    }
  }
  if(slide.kind==='finale'){
    fireworks(ctx,t);box(ctx,47,520,986,1048,'#09111fbf','#ffffff12',48);
    wrap(ctx,slide.title,540,597,77,900,2,WHITE,true,'center',1.28);
    text(ctx,'Feliz Ano Novo!',540,902,76,GOLD,true,'center');
    fit(ctx,String(data.year+1),540,1033,258,915,ORANGE,true,'center');
    text(ctx,'A equipa All-Shop',540,1428,46,SOFT,false,'center');
  }else{
    const titleEnd=wrap(ctx,slide.title,72,296,86,936,2,WHITE,true,'left',1.22,57);
    wrap(ctx,slide.subtitle,76,Math.max(537,titleEnd+20),36,930,2,SOFT,false,'left',1.25,28);
    if(slide.kind==='number'){
      const value=slide.count===undefined?slide.value:number(Math.round(slide.count*ease(t/1.35)));
      fit(ctx,value,62,685,slide.count===undefined?200:250,956,accent,true,'left',52);
      wrap(ctx,slide.label,76,999,52,930,2,WHITE,true);
      slide.metrics?.slice(0,2).forEach((m,i)=>metric(ctx,70+i*481,1205,453+(i===1?8:0),m,accent));
      if(slide.note)wrap(ctx,slide.note,76,1555,39,930,3,SOFT,false,'left',1.28,30);
    }else if(slide.kind==='favorites'){
      if(!slide.products.length)wrap(ctx,'Ainda não há artigos registados neste período.',76,1040,52,930,3,SOFT,false);
      const dense=slide.products.length>3,rowHeight=dense?118:147,rowGap=dense?134:180;
      // Anchor the entire ranking above the footer, including a full five rows.
      const firstY=dense?1690-(slide.products.length-1)*rowGap-rowHeight:1080;
      slide.products.forEach((product,k)=>{
        const y=firstY+k*rowGap,active=k===Math.min(slide.products.length-1,Math.floor(t/(slide.seconds/slide.products.length)));
        box(ctx,70,y,940,rowHeight,active?'#263045':'#101b2d',active?VIOLET:'#41506a');
        text(ctx,String(k+1),100,y+(dense?29:42),dense?49:58,VIOLET);
        const end=wrap(ctx,product.name,185,y+(dense?10:21),dense?33:39,635,2,WHITE,true,'left',1.12,26);
        if(product.category&&end<y+rowHeight-32)fit(ctx,product.category,185,end+5,25,635,SOFT,false,'left');
        fit(ctx,number(product.quantity),966,y+(dense?19:38),dense?46:54,125,VIOLET,true,'right');
        text(ctx,'un.',966,y+rowHeight-39,27,SOFT,false,'right');
      });
    }else if(slide.kind==='month'){
      fit(ctx,slide.value,70,680,140,940,accent);
      wrap(ctx,slide.label,76,864,48,940,2,WHITE,true);
      const max=Math.max(1,...slide.months);
      const months=['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
      slide.months.forEach((n,k)=>{
        const x=76+k*79,h=Math.max(3,440*n/max*ease((t-.05*k)/1.4));ctx.fillStyle=n===max?BLUE:'#4c657c';
        ctx.beginPath();ctx.roundRect(x,1460-h,54,h,Math.min(10,h/2));ctx.fill();
        if(n)text(ctx,number(n),x+27,1422-h,23,n===max?BLUE:SOFT,true,'center');
        text(ctx,months[k]??'',x+27,1490,24,SOFT,false,'center');
      });
    }else if(slide.kind==='rating'){
      fit(ctx,slide.rating===null?'—':slide.rating.toLocaleString('pt-PT',{maximumFractionDigits:1})+' / 5',62,680,216,950,GOLD);
      text(ctx,'Avaliação média da loja',76,999,52);
      if(slide.rating!==null)for(let k=0;k<5;k++)star(ctx,115+k*178,1240,56,Math.max(0,Math.min(1,slide.rating-k)));
      text(ctx,slide.ratings?number(slide.ratings)+(slide.ratings===1?' avaliação':' avaliações'):'Sem avaliações no período.',76,1535,42,SOFT,false);
    }else if(slide.kind==='loyalty'){
      fit(ctx,slide.balance===null?'—':number(Math.round(slide.balance*ease(t/1.35))),70,680,220,940,GOLD);
      text(ctx,'AllPoints no saldo atual',76,944,52);
      box(ctx,70,1080,940,210,'#293143','#85692f');
      if(slide.medal){
        ctx.fillStyle='#ffdf9740';ctx.beginPath();ctx.arc(165,1181,67,0,Math.PI*2);ctx.fill();star(ctx,165,1181,43,1);
        text(ctx,slide.medal+' '+data.year,257,1111,49,GOLD);
        wrap(ctx,'Medalha anual · por confirmar',257,1180,31,680,2,SOFT,false);
      }else{
        fit(ctx,slide.tier,100,1118,65,575,GOLD);text(ctx,'Escalão atual',100,1200,31,SOFT,false);
      }
      // Easter egg for the upcoming loyalty program; not a monetary balance.
      text(ctx,'AllCoins',959,1120,27,SOFT,false,'right');text(ctx,'0',959,1160,60,GOLD,true,'right');
      slide.metrics.forEach((m,i)=>metric(ctx,70+i*481,1330,453+(i===1?8:0),m,accent));
      wrap(ctx,'Medalha definitiva atribuída após o fecho do ano.',76,1600,32,930,2,SOFT,false);
    }
  }
  header(ctx,data,assets,index,t,accent);
  ctx.restore();
}
