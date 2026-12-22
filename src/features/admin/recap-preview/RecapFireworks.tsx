import {memo,type CSSProperties} from 'react';

// Original, decorative fireworks. The geometry is fixed rather than randomized
// during renders, so the paused and reduced-motion versions remain stable.
const bursts=[
  {x:13,y:16,scale:1.04,color:'#ffca77',delay:-1.55,duration:4.6,rays:44},
  {x:88,y:26,scale:1.15,color:'#a7caff',delay:-2.7,duration:5.7,rays:43},
  {x:18,y:79,scale:1.3,color:'#ffbc68',delay:-2.15,duration:5.4,rays:50},
  {x:86,y:75,scale:.98,color:'#e4aeff',delay:-.85,duration:4.2,rays:39},
  {x:56,y:8,scale:.62,color:'#fff1c1',delay:-3.35,duration:5.1,rays:32},
  {x:57,y:94,scale:.85,color:'#80c9ff',delay:-3.05,duration:6,rays:38},
];
const noise=(n:number)=>{const a=Math.sin(n*127.1+311.7)*43758.5453;return a-Math.floor(a);};
type Motion='static'|'paused'|'playing';
const RecapFireworks=memo(function RecapFireworks({motion}:{motion:Motion}){
  return <div className="recap-fireworks" data-motion={motion} aria-hidden="true">
    {bursts.map((burst,i)=><div className="recap-firework" key={i} style={{
      left:burst.x+'%',top:burst.y+'%','--burst-scale':burst.scale,'--spark-color':burst.color,
      '--burst-delay':burst.delay+'s','--burst-duration':burst.duration+'s',
    } as CSSProperties}>
      <div className="recap-firework-core">
        {Array.from({length:burst.rays},(_,j)=>{
          const seed=i*100+j,angle=360*j/burst.rays+(noise(seed)-.5)*9;
          const reach=24+noise(seed+41)*57,trail=8+noise(seed+19)*18;
          return <i className="recap-firework-ray" key={j} style={{
            '--angle':angle+'deg','--reach':Math.min(reach,98-trail)+'%','--trail':trail+'%',
            '--spark-alpha':.45+noise(seed+7)*.55,
          } as CSSProperties}/>;
        })}
      </div>
    </div>)}
    <div className="recap-fireworks-shade"/>
  </div>;
});
export default RecapFireworks;
