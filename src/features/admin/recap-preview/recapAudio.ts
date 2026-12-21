// A small, original instrumental: synthesized locally, with no external requests/assets.
export function makeRecapLoop(sampleRate:number):Float32Array{
  const beat=.5, duration=16, samples=new Float32Array(Math.round(sampleRate*duration));
  const frequency=(note:number)=>440*Math.pow(2,(note-69)/12);
  const add=(start:number,length:number,voice:(t:number)=>number)=>{
    const offset=Math.round(start*sampleRate),count=Math.round(length*sampleRate);
    for(let i=0;i<count&&offset+i<samples.length;i++)samples[offset+i]+=voice(i/sampleRate);
  };
  const pluck=(t:number,f:number,decay:number)=>Math.min(1,t/.012)*Math.exp(-t/decay)*(Math.sin(2*Math.PI*f*t)+.18*Math.sin(4*Math.PI*f*t));
  const chords=[[57,60,64,69],[53,57,60,65],[60,64,67,72],[55,59,62,67]];
  const melody=[2,0,1,3,2,1,0,2];
  for(let bar=0;bar<8;bar++){
    const chord=chords[bar%4],start=bar*4*beat;
    for(let i=0;i<8;i++){
      const note=chord[melody[(i+(bar%2))%8]]+12;
      add(start+i*beat/2,.25,t=>.065*pluck(t,frequency(note),.095));
      if(i%2===1)add(start+i*beat/2,.075,t=>.012*Math.sin(2*Math.PI*7650*t)*Math.sin(2*Math.PI*3321*t)*Math.min(1,t/.002)*Math.exp(-t/.014));
    }
    for(let i=0;i<4;i++){
      add(start+i*beat,.38,t=>.095*pluck(t,frequency(chord[0]-12),.15));
      add(start+i*beat,.19,t=>.17*Math.sin(2*Math.PI*(46*t+7*(1-Math.exp(-t*28))/28))*Math.min(1,t/.004)*Math.exp(-t/.045));
    }
  }
  // Fade each edge to make the loop seamless without a click.
  for(let i=0;i<samples.length;i++)samples[i]*=Math.min(1,i/(sampleRate*.02),(samples.length-1-i)/(sampleRate*.02));
  samples[0]=0;samples[samples.length-1]=0;
  return samples;
}
export interface RecapAudio {
  play:()=>Promise<void>; pause:()=>void; mute:(value:boolean)=>void; stop:()=>void;
}
export function createRecapAudio():RecapAudio|null{
  const Context=window.AudioContext??(window as Window & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
  if(!Context)return null;
  let context:AudioContext|undefined;
  try{
    context=new Context();
    const ctx=context;
    const samples=makeRecapLoop(ctx.sampleRate);
    const buffer=ctx.createBuffer(1,samples.length,ctx.sampleRate);
    buffer.getChannelData(0).set(samples);
    const source=ctx.createBufferSource(), gain=ctx.createGain();
    source.buffer=buffer;source.loop=true;gain.gain.value=.45;
    source.connect(gain);gain.connect(ctx.destination);source.start();
    return {
      play:()=>ctx.resume(),
      pause:()=>{void ctx.suspend().catch(()=>{});},
      mute:value=>{gain.gain.value=value?0:.45;},
      stop:()=>{try{source.stop();}catch{}void ctx.close().catch(()=>{});},
    };
  }catch{if(context)void context.close().catch(()=>{});return null;}
}
