import {makeRecapLoop} from './recapAudio';
import {videoDuration,type VideoRecap} from './recapVideoModel';
import {drawRecapVideoFrame,prepareVideoAssets,type VideoAssetOptions,VIDEO_FPS,VIDEO_WIDTH,VIDEO_HEIGHT} from './recapVideoRenderer';

export type RecapVideoResult={file:File;missingPhotos:number;hasAudio:boolean;format:'MP4'|'WebM'};
const abortError=()=>new DOMException('Geração cancelada.','AbortError');
function check(signal:AbortSignal){if(signal.aborted)throw abortError();}
const formats=[
  'video/mp4;codecs=avc1.420028,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];
export function canRecordRecap():boolean{
  return typeof MediaRecorder!=='undefined'&&typeof HTMLCanvasElement!=='undefined'&&typeof HTMLCanvasElement.prototype.captureStream==='function';
}
function createRecorder(stream:MediaStream){
  for(const mimeType of formats){
    try{
      if(MediaRecorder.isTypeSupported?.(mimeType)===false)continue;
      return new MediaRecorder(stream,{mimeType,videoBitsPerSecond:4_000_000,audioBitsPerSecond:96_000});
    }catch{/* try next compatible container */}
  }
  throw Error('Este navegador não consegue gravar vídeos. Experimenta o Safari ou Chrome atualizados.');
}
/** All rendering and encoding happens locally, on the administrator's device.
 * Nothing is written to a database or transmitted to a video-rendering service. */
export async function recordRecapVideo(data:VideoRecap,canvas:HTMLCanvasElement,signal:AbortSignal,
  onProgress:(fraction:number)=>void,assetOptions:VideoAssetOptions={}):Promise<RecapVideoResult>{
  if(!canRecordRecap())throw Error('Este navegador não suporta a exportação de vídeo. Experimenta o Safari ou Chrome atualizados.');
  if(document.hidden)throw Error('Mantém esta página aberta durante a geração do vídeo.');
  check(signal);
  let audio:AudioContext|undefined,source:AudioBufferSourceNode|undefined,streams:MediaStream[]=[];
  let recorder:MediaRecorder|undefined,raf=0,hasAudio=false;
  let hidden=false;
  const local=new AbortController();
  const cancel=()=>local.abort();
  const visibility=()=>{if(document.hidden){hidden=true;local.abort();}};
  signal.addEventListener('abort',cancel,{once:true});document.addEventListener('visibilitychange',visibility);
  try{
    // Begin resume synchronously from the user's click (important on iOS).
    const Context=window.AudioContext??(window as Window&{webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
    let resume:Promise<void>|undefined;
    if(Context){
      try{audio=new Context();resume=audio.resume().catch(()=>{});}catch{/* fallback to video without audio */}
    }
    const assets=await prepareVideoAssets(data,local.signal,assetOptions);
    check(local.signal);
    if(resume)await Promise.race([resume,new Promise<void>(resolve=>window.setTimeout(resolve,1500))]);
    check(local.signal);
    const ctx=canvas.getContext('2d',{alpha:false});
    if(!ctx)throw Error('O navegador não conseguiu preparar o vídeo.');
    canvas.width=VIDEO_WIDTH;canvas.height=VIDEO_HEIGHT;
    const duration=videoDuration(data);
    drawRecapVideoFrame(ctx,data,assets,0);
    const visual=canvas.captureStream(VIDEO_FPS);streams.push(visual);
    if(!visual.getVideoTracks().length)throw Error('Não foi possível captar a imagem do vídeo.');
    const tracks=[...visual.getVideoTracks()];
    if(audio?.state==='running'){
      try{
        const rate=Math.min(16000,audio.sampleRate),samples=makeRecapLoop(rate);
        const buffer=audio.createBuffer(1,samples.length,rate);buffer.getChannelData(0).set(samples);
        source=audio.createBufferSource();source.buffer=buffer;source.loop=true;
        const gain=audio.createGain(),destination=audio.createMediaStreamDestination();streams.push(destination.stream);
        source.connect(gain);gain.connect(destination);
        const audioTracks=destination.stream.getAudioTracks();
        if(audioTracks.length){tracks.push(...audioTracks);hasAudio=true;}
        const now=audio.currentTime;gain.gain.setValueAtTime(0,now);gain.gain.linearRampToValueAtTime(.75,now+.6);
        gain.gain.setValueAtTime(.75,now+duration-2);gain.gain.linearRampToValueAtTime(0,now+duration);
      }catch{source=undefined;hasAudio=false;}
    }
    check(local.signal);
    const combined=new MediaStream(tracks);streams.push(combined);
    const chunks:Blob[]=[];
    recorder=createRecorder(combined);
    const active=recorder;
    let recordingStarted=false;
    const blob=await new Promise<Blob>((resolve,reject)=>{
      let done=false;let watchdog=0;let startAt=0,lastFrame=-1;
      const clean=()=>{window.clearTimeout(watchdog);cancelAnimationFrame(raf);local.signal.removeEventListener('abort',cancelRecording);active.ondataavailable=null;active.onstop=null;active.onerror=null;};
      const fail=(error:unknown)=>{
        if(done)return;done=true;clean();try{if(active.state!=='inactive')active.stop();}catch{}reject(error);
      };
      const cancelRecording=()=>fail(abortError());
      local.signal.addEventListener('abort',cancelRecording,{once:true});
      active.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      active.onerror=()=>fail(Error('O navegador interrompeu a gravação do vídeo.'));
      active.onstop=()=>{
        if(done)return;done=true;clean();
        const type=active.mimeType||chunks[0]?.type||'';
        const result=new Blob(chunks,{type});
        if(!recordingStarted||performance.now()-startAt<(duration-.5)*1000||result.size<1024){reject(Error('A gravação ficou incompleta. Tenta novamente mantendo a página aberta.'));return;}
        resolve(result);
      };
      const render=(now:number)=>{
        if(done)return;
        try{
          if(local.signal.aborted){cancelRecording();return;}
          const t=Math.max(0,(now-startAt)/1000);
          const frame=Math.floor(t*VIDEO_FPS);
          if(frame!==lastFrame){lastFrame=frame;drawRecapVideoFrame(ctx,data,assets,t);onProgress(Math.min(.99,t/duration));}
          if(t>=duration){if(active.state!=='inactive')active.stop();return;}
          raf=requestAnimationFrame(render);
        }catch(e){fail(e);}
      };
      try{
        if(local.signal.aborted){cancelRecording();return;}
        // Timesliced recording to reduce memory usage; onstop assembles all chunks.
        active.start(1000);startAt=performance.now();recordingStarted=true;
        if(hasAudio&&source)source.start();
        watchdog=window.setTimeout(()=>fail(Error('A gravação demorou demasiado tempo. Tenta novamente.')),(duration+20)*1000);
        raf=requestAnimationFrame(render);
      }catch(e){fail(e);}
    });
    check(local.signal);
    const actual=blob.type.toLowerCase();
    if(!actual.includes('mp4')&&!actual.includes('webm'))throw Error('O navegador produziu um formato de vídeo desconhecido.');
    const format=actual.includes('mp4')?'MP4':'WebM';
    const name='All-Shop-Recap-'+data.year+'-'+(data.scope==='store'?'Loja':(data.profile==='filipe'?'Filipe-':'Rodrigo-')+(data.scope==='client'?'Compras-privado':'Admin-privado'))+'.'+(format==='MP4'?'mp4':'webm');
    const file=new File([blob],name,{type:format==='MP4'?'video/mp4':'video/webm'});
    onProgress(1);return{file,missingPhotos:assets.missingPhotos,hasAudio,format};
  }catch(error){
    if(hidden)throw Error('A página ficou em segundo plano. Mantém-na aberta e gera o vídeo novamente.');
    throw error;
  }finally{
    cancelAnimationFrame(raf);document.removeEventListener('visibilitychange',visibility);signal.removeEventListener('abort',cancel);
    try{if(recorder&&recorder.state!=='inactive')recorder.stop();}catch{}
    try{source?.stop();}catch{}
    streams.forEach(stream=>stream.getTracks().forEach(track=>track.stop()));
    if(audio&&audio.state!=='closed')void audio.close().catch(()=>{});
  }
}
