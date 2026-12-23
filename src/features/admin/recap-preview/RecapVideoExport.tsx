import {useEffect,useRef,useState} from 'react';
import {Download,Film,Share2,X} from 'lucide-react';
import type {AnnualRecap,RecapProfile} from './recapModel';
import {buildRecapVideo,videoDuration} from './recapVideoModel';
import {canRecordRecap,recordRecapVideo,type RecapVideoResult} from './recapVideoRecorder';
import {cataloguePhotoReferences} from '../../../domain/recapCataloguePhotos';
import type {AdminSnapshot} from '../adminTypes';
import {RecapPhotosUnavailableError,type PhotoProgress,VIDEO_WIDTH,VIDEO_HEIGHT} from './recapVideoRenderer';

type Result=RecapVideoResult&{url:string};
export default function RecapVideoExport({data,profile,mode,catalogue}:{data:AnnualRecap;profile:RecapProfile;mode:'client'|'admin';catalogue:AdminSnapshot['products']}){
  const [busy,setBusy]=useState(false),[progress,setProgress]=useState(0),[result,setResult]=useState<Result|null>(null),[error,setError]=useState('');
  const [photos,setPhotos]=useState<PhotoProgress|null>(null),[missing,setMissing]=useState(false);
  const canvas=useRef<HTMLCanvasElement>(null),active=useRef<AbortController|null>(null),url=useRef<string|null>(null),mounted=useRef(false);
  const scope=profile==='loja'?'store':mode;
  const duration=videoDuration(buildRecapVideo(data,profile,mode));
  useEffect(()=>{
    mounted.current=true;
    return()=>{mounted.current=false;active.current?.abort();if(url.current)URL.revokeObjectURL(url.current);};
  },[]);
  const generate=async(allowMissing=false)=>{
    if(active.current||!canvas.current)return;
    const controller=new AbortController();active.current=controller;
    if(url.current){URL.revokeObjectURL(url.current);url.current=null;}
    setResult(null);setBusy(true);setProgress(0);setError('');setPhotos(null);setMissing(false);
    try{
      const video=buildRecapVideo(data,profile,mode);
      const exported=await recordRecapVideo(video,canvas.current,controller.signal,fraction=>{if(mounted.current)setProgress(Math.floor(fraction*100));},{catalogue:cataloguePhotoReferences(catalogue),allowMissing,onPhotoProgress:status=>{if(mounted.current)setPhotos(status);}});
      if(!mounted.current||controller.signal.aborted)return;
      const objectUrl=URL.createObjectURL(exported.file);url.current=objectUrl;setResult({...exported,url:objectUrl});
    }catch(e){
      if(mounted.current&&!controller.signal.aborted){setError(e instanceof Error?e.message:'Não foi possível gerar o vídeo.');setMissing(e instanceof RecapPhotosUnavailableError);}
    }finally{
      if(active.current===controller)active.current=null;
      if(mounted.current)setBusy(false);
    }
  };
  const canShare=()=>{
    if(!result||scope==='admin'||typeof navigator.share!=='function'||typeof navigator.canShare!=='function')return false;
    try{return navigator.canShare({files:[result.file]});}catch{return false;}
  };
  const share=async()=>{
    if(!result||!canShare())return;
    setError('');
    try{await navigator.share({files:[result.file],title:'All-Shop · Recap '+data.year});}
    catch(e){if(!(e instanceof DOMException&&e.name==='AbortError'))setError('Não foi possível abrir a partilha. Guarda o vídeo e partilha-o manualmente.');}
  };
  return <section className="recap-video-export" aria-label="Exportar Recap em vídeo">
    <div className="recap-video-heading"><Film size={23}/><div><h3>Recap em vídeo</h3><p>Vertical · Full HD · {duration} s · música de fundo</p></div></div>
    <p>{scope==='store'?'Resumo partilhável da loja, sem dados pessoais nem valores internos.':scope==='admin'?'Vídeo privado da atividade administrativa. Inclui os valores registados nas encomendas atribuídas.':'Vídeo privado das compras da conta, com os teus pontos, escalão e valores. Revê o vídeo antes de o partilhares.'}</p>
    {!canRecordRecap()?<p role="status">Este navegador não suporta a exportação de vídeo. Experimenta no Safari ou Chrome atualizados.</p>:<>
      <button type="button" className="recap-download" onClick={()=>void generate()} disabled={busy}><Film size={18}/>{busy?'A gerar vídeo…':result?'Gerar novamente':'Gerar vídeo com dados reais'}</button>
      {busy&&<div className="recap-video-progress" role="status">
        <progress value={progress} max={100} aria-label="Progresso de gravação"/><span>{progress===0?(photos&&photos.total>0?`A preparar fotografias · ${photos.ready}/${photos.total} prontas (${photos.checked}/${photos.total} verificadas)`:'A preparar imagens e música…'):`A gravar · ${progress}%`}</span>
        <p>Mantém esta página aberta e o ecrã ligado durante a gravação.</p>
        <button type="button" className="recap-video-secondary" onClick={()=>active.current?.abort()}><X size={16}/> Cancelar</button>
      </div>}
      <canvas ref={canvas} className="recap-video-canvas" hidden={!busy} width={VIDEO_WIDTH} height={VIDEO_HEIGHT} aria-label="Pré-visualização do vídeo em gravação"/>
      {result&&<div className="recap-video-result">
        <video key={result.url} src={result.url} controls playsInline preload="metadata" aria-label="Vídeo do Recap gerado"/>
        <div className="recap-video-info">{result.format} · {(result.file.size/1024/1024).toLocaleString('pt-PT',{maximumFractionDigits:1})} MB</div>
        {result.format==='WebM'&&<p>O navegador gerou WebM em vez de MP4. Algumas redes sociais podem não aceitar este formato; para essas plataformas tenta gerar o vídeo num navegador com suporte à gravação MP4.</p>}
        {!result.hasAudio&&<p>O navegador não permitiu gravar a música. Este vídeo foi gerado sem áudio.</p>}
        {result.missingPhotos>0&&<p>{result.missingPhotos===1?'Uma fotografia não estava disponível para exportação.':result.missingPhotos+' fotografias não estavam disponíveis para exportação.'} Foram mantidos os dados dos produtos, sem substituir por imagens incorretas.</p>}
        <a className="recap-download" href={result.url} download={result.file.name}><Download size={18}/> Guardar vídeo ({result.format})</a>
        {canShare()&&<button type="button" className="recap-video-secondary" onClick={()=>void share()}><Share2 size={18}/> Partilhar vídeo</button>}
      </div>}
    </>}
    {error&&<p role="alert" className="recap-video-error">{error}</p>}
    {missing&&!busy&&<button type="button" className="recap-video-secondary" onClick={()=>void generate(true)}>Gerar mesmo sem as fotografias em falta</button>}
  </section>;
}
