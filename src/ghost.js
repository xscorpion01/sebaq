// time trial ghost: the best flying lap, recorded as you drive it and played back beside you
export const GHOST_RATE=20;                    // samples per second
const MAX=GHOST_RATE*600;                      // ten minutes is not a lap
const KEY='sebaq-ghosts';

// t = seconds since this lap began; a sample is [x cm, z cm, heading mrad, braking].
// Called every physics step: the first step of each slot counts, wound back to the exact time of the slot
export function sample(car,t){
  const k=Math.floor(t*GHOST_RATE);
  if(k<0||k>=MAX||car.path[k]) return;
  const late=t-k/GHOST_RATE;
  car.path[k]=[Math.round((car.x-car.vx*late)*100),Math.round((car.z-car.vz*late)*100),Math.round((car.h-(car.r||0)*late)*1000),car.brake>0.1?1:0];
}
// a finished lap, ready to store: its time, its samples and the time at every 5 m (the trace from timing.js)
export function pack(samples,trace,time){
  const path=[]; let last=samples.find(Boolean);
  for(let k=0;k<samples.length;k++){ last=samples[k]||last; path.push(...last); }
  return { v:1, time, path, trace:Array.from(trace,v=>v??null) };
}
const usable=g=>!!g&&g.v===1&&Number.isFinite(g.time)&&Array.isArray(g.path)&&g.path.length>=8&&g.path.length%4===0&&Array.isArray(g.trace);

// where the ghost is t seconds into its lap, or null before it starts and after it finishes
export function poseAt(ghost,t){
  const P=ghost.path, i=t*GHOST_RATE;
  if(!(i>=0&&i<P.length/4-1)) return null;
  const k=i|0, f=i-k, a=k*4, b=a+4;
  const turn=Math.atan2(Math.sin((P[b+2]-P[a+2])/1000),Math.cos((P[b+2]-P[a+2])/1000));
  const speed=Math.hypot(P[b]-P[a],P[b+1]-P[a+1])/100*GHOST_RATE;
  return { x:(P[a]+(P[b]-P[a])*f)/100, z:(P[a+1]+(P[b+1]-P[a+1])*f)/100, h:P[a+2]/1000+turn*f,
    speed, forward:speed, steer:Math.max(-0.5,Math.min(0.5,Math.atan2(2.6*turn*GHOST_RATE,Math.max(speed,4)))), brake:P[a+3], gear:1, rpm:900 };
}
// seconds behind (+) or ahead (-) of the ghost at the same spot on the lap
export function ghostDelta(ghost,car,elapsed,length){
  const along=(car.total-car.lap*length)/5, j=Math.floor(along), a=ghost.trace[j];
  if(car.finished||j<0||a==null) return null;
  const b=ghost.trace[j+1]??ghost.time;
  return elapsed-(a+(b-a)*(along-j));
}

// one ghost per track (and per weather), kept apart from the settings because it is big
const read=store=>{ try{ return JSON.parse(store.getItem(KEY)||'{}'); }catch{ return {}; } };
export function loadGhost(key,store=globalThis.localStorage){ const g=store&&read(store)[key]; return usable(g)?g:null; }
export function saveGhost(key,ghost,store=globalThis.localStorage){
  if(!store) return;
  try{ const all=read(store); all[key]=ghost; store.setItem(KEY,JSON.stringify(all)); }catch{}
}
