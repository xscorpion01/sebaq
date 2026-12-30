// clear or rain, what rain does to grip, and where the standing water lies
import { fbm } from './textures.js';
import { rng } from './util.js';

export const WET_GRIP=0.78;                 // wet asphalt holds about three quarters as well as dry
// choice: 0 the track's own weather (only Cairo is rainy), 1 clear, 2 rain
export const isWet=(theme,choice)=>choice===2||(choice!==1&&theme==='night');

let noise=null;
export const puddleNoise=()=>noise||=fbm(256,5,5,rng(66));
// 0 = damp asphalt .. 1 = standing water. The same map, scale and edges as the wet road shader in reflect.js,
// so the car slides where the player sees water.
export function puddleAt(x,z){
  const n=puddleNoise(), u=x*0.021*256-0.5, v=z*0.021*256-0.5;
  const i=Math.floor(u), j=Math.floor(v), fx=u-i, fy=v-j;
  const at=(a,b)=>n[((b%256+256)%256)*256+(a%256+256)%256];
  const h=(at(i,j)*(1-fx)+at(i+1,j)*fx)*(1-fy)+(at(i,j+1)*(1-fx)+at(i+1,j+1)*fx)*fy;
  const t=Math.max(0,Math.min(1,(h-0.52)/0.14));
  return t*t*(3-2*t);
}
