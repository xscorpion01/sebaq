// the last ten seconds of a car, so a mistake can be taken back
export const RATE=30;                       // snapshots per second of race time
const KEEP=RATE*10;
const BLEND=['x','z','vx','vz','r','rpm','shift','steer','slip','throttle','brake','spin','maxS','axS','ayS','lon','lonV','lat','latV','tcCut','pitch','roll','total','draft'];
const STEPPED=['gear','surface','hint','s','d','lap','lapStart','lastLap','bestLap','finished'];

export function record(car,time){
  const list=car.history||=[], f={t:time,h:car.h,omega:car.omega.slice()};
  for(const k of BLEND) f[k]=car[k];
  for(const k of STEPPED) f[k]=car[k];
  list.push(f); if(list.length>KEEP) list.shift();
}

// put the car where it was at this (fractional) snapshot; returns the race time there
export function apply(car,cursor){
  const list=car.history, i=Math.floor(cursor), k=cursor-i, a=list[i], b=list[Math.min(list.length-1,i+1)];
  for(const n of BLEND) car[n]=a[n]+(b[n]-a[n])*k;
  for(const n of STEPPED) car[n]=a[n];
  car.h=a.h+Math.atan2(Math.sin(b.h-a.h),Math.cos(b.h-a.h))*k;
  car.omega=a.omega.map((w,n)=>w+(b.omega[n]-w)*k);
  car.impact=0; car.spark=null; car.lonV=a.lonV; car.latV=a.latV;
  return a.t+(b.t-a.t)*k;
}
