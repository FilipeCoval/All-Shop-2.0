// Original, locally rendered instrumental. Warm electric piano and sustained
// chords, without hi-hats, sharp synth beeps, or a repetitive driving beat.
const TEMPO=80;
const BARS=16;
export const RECAP_LOOP_SECONDS=BARS*4*60/TEMPO;
const VOLUME=.32;
const TAU=Math.PI*2;
const frequency=(note:number)=>440*Math.pow(2,(note-69)/12);
const smooth=(t:number)=>{const x=Math.max(0,Math.min(1,t));return x*x*(3-2*x);};

export function makeRecapLoop(sampleRate:number):Float32Array{
  const beat=60/TEMPO,bar=beat*4;
  const samples=new Float32Array(Math.round(sampleRate*RECAP_LOOP_SECONDS));
  const add=(start:number,length:number,voice:(t:number)=>number)=>{
    const offset=Math.round(start*sampleRate),count=Math.round(length*sampleRate);
    for(let i=0;i<count;i++)samples[(offset+i)%samples.length]+=voice(i/sampleRate);
  };
  // D major: spacious major sevenths and minor ninths, two evolving phrases.
  const progression=[
    [50,57,61,64,66],[47,54,57,62,66],[43,55,59,62,66],[45,57,59,64,66],
    [50,57,61,64,69],[47,54,57,62,64],[43,55,59,62,69],[45,57,61,64,67],
    [47,54,57,62,66],[43,55,59,62,66],[50,57,61,64,69],[45,57,59,64,66],
    [43,55,59,62,66],[47,54,57,62,69],[45,57,61,64,67],[50,57,61,64,66],
  ];
  const melodies:Array<Array<[number,number]>>=[
    [[.75,69],[2.5,66]],[[1,64],[2.75,66]],[[.5,62],[2.5,66]],[[1.5,64]],
    [[.5,66],[2,69],[3.25,71]],[[1,69],[2.75,66]],[[1,62],[3,64]],[[.5,66],[2.5,64]],
    [[.75,66],[2.5,69]],[[1,71],[2.75,69]],[[.5,66],[2.5,64]],[[1.5,66]],
    [[.75,62],[2.5,66]],[[1,69],[3,66]],[[.5,64],[2.25,62]],[[1,66],[2.75,64]],
  ];
  const piano=(start:number,note:number,amplitude:number,length:number)=>{
    const f=frequency(note);
    add(start,length,t=>{
      const envelope=smooth(t/.045)*Math.exp(-t/1.05)*smooth((length-t)/.3);
      // Rounded, slightly evolving harmonics, with a restrained upper register.
      return amplitude*envelope*(Math.sin(TAU*f*t+.22*Math.exp(-t/.4)*Math.sin(TAU*f*2*t))+.19*Math.exp(-t/.8)*Math.sin(TAU*f*2*t)+.06*Math.exp(-t/.45)*Math.sin(TAU*f*3*t));
    });
  };
  progression.forEach((chord,i)=>{
    const start=i*bar;
    // Very soft, overlapping chord beds; slow attack and release avoid abrupt changes.
    chord.slice(1,4).forEach((note,index)=>{
      const f=frequency(note),length=bar+.42;
      add(start,length,t=>.023*smooth(t/.65)*smooth((length-t)/.78)*(.52*Math.sin(TAU*f*t+index*.8)+.38*Math.sin(TAU*(f+.22)*t+1.3)+.10*Math.sin(TAU*2*f*t)));
    });
    const bass=frequency(chord[0]-12),bassLength=bar*.72;
    add(start+.1,bassLength,t=>.055*smooth(t/.12)*Math.exp(-t/.95)*smooth((bassLength-t)/.42)*(Math.sin(TAU*bass*t)+.11*Math.sin(TAU*bass*2*t)));
    // A soft broken chord, deliberately sparse and slightly offset like a played keyboard.
    chord.slice(1).forEach((note,j)=>piano(start+.15+j*.11,note,.044,2.1));
    if(i%2===0)piano(start+2.35*beat,chord[2],.030,1.35);
    melodies[i].forEach(([when,note])=>piano(start+when*beat,note,.042,1.6));
  });
  // A subtle short room reflection (not a rhythmic echo).
  const dry=samples.slice(),delayA=Math.round(sampleRate*.083),delayB=Math.round(sampleRate*.137);
  let peak=0;
  for(let i=0;i<samples.length;i++){
    samples[i]+=dry[(i+samples.length-delayA)%samples.length]*.11+dry[(i+samples.length-delayB)%samples.length]*.06;
    peak=Math.max(peak,Math.abs(samples[i]));
  }
  const scale=peak>0?.35/peak:1;
  for(let i=0;i<samples.length;i++)samples[i]*=scale*Math.min(1,i/(sampleRate*.12),(samples.length-1-i)/(sampleRate*.12));
  samples[0]=0;samples[samples.length-1]=0;
  return samples;
}
export interface RecapAudio {
  play:()=>Promise<void>; pause:()=>void; mute:(value:boolean)=>void; stop:()=>void;
}
let cachedLoop:{sampleRate:number;samples:Float32Array}|undefined;
export function createRecapAudio():RecapAudio|null{
  const Context=window.AudioContext??(window as Window & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
  if(!Context)return null;
  let context:AudioContext|undefined;
  try{
    context=new Context();
    const ctx=context;
    // The soft instrument does not need ultrasonic detail. A lower render rate
    // also keeps first-play generation light on mobile devices.
    const synthesisRate=Math.min(ctx.sampleRate,16000);
    if(cachedLoop?.sampleRate!==synthesisRate)cachedLoop={sampleRate:synthesisRate,samples:makeRecapLoop(synthesisRate)};
    const samples=cachedLoop.samples;
    const buffer=ctx.createBuffer(1,samples.length,synthesisRate);
    buffer.getChannelData(0).set(samples);
    const source=ctx.createBufferSource(), gain=ctx.createGain();
    source.buffer=buffer;source.loop=true;gain.gain.value=VOLUME;
    source.connect(gain);gain.connect(ctx.destination);source.start();
    return {
      play:()=>ctx.resume(),
      pause:()=>{void ctx.suspend().catch(()=>{});},
      mute:value=>{gain.gain.value=value?0:VOLUME;},
      stop:()=>{try{source.stop();}catch{}void ctx.close().catch(()=>{});},
    };
  }catch{if(context)void context.close().catch(()=>{});return null;}
}
