/** Fit the entire photograph inside a bounded hero region, without stretching. */
export function containRecapPhoto(iw:number,ih:number,x:number,y:number,w:number,h:number) {
  const scale=Math.min(w/iw,h/ih),width=iw*scale,height=ih*scale;
  return {x:x+(w-width)/2,y:y+(h-height)/2,width,height};
}
