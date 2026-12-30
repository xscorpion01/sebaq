// headless check: AI drives every track, physics sanity numbers
import {TRACKS,Track} from '../src/tracks.js';
import {Car,collide} from '../src/car.js';
import {Driver} from '../src/ai.js';
import {WET_GRIP,puddleAt,isWet} from '../src/weather.js';
const dt=1/120;
for(const def of TRACKS){
  const t=new Track(def);
  // separation between distant parts of the circuit
  let sep=1e9; for(let i=0;i<t.n;i+=2)for(let j=0;j<t.n;j+=2){const a=Math.abs(i-j),g=Math.min(a,t.n-a)*t.ds;
    if(g>t.limit*5){sep=Math.min(sep,Math.hypot(t.x[i]-t.x[j],t.z[i]-t.z[j]));}}
  const minR=1/Math.max(...t.curv.map(Math.abs));
  console.log(def.id,'len',t.length|0,'minSep',sep.toFixed(1),'need',(t.limit*2).toFixed(1),'minRadius',minR.toFixed(1));
  for(let diff=0;diff<3;diff++){
    const cars=[...Array(6)].map((_,k)=>new Car(t,t.gridSlot(k)));
    const drv=cars.map((c,k)=>{const d=new Driver(t,diff,k);c.power=d.power;return d;});
    let time=0,resets=0,off=0,wall=0; const lapT=cars.map(()=>[]); const last=cars.map(()=>0);
    while(time<200){
      cars.forEach((c,k)=>{const b=c.speed; c.step(dt,drv[k].drive(c,cars,dt)); if(c.impact>0.3)wall++; c.impact=0; if(c.surface)off+=dt;
        const lap=Math.floor(c.total/t.length); if(lap>c.lap){c.lap=lap; lapT[k].push(time-last[k]); last[k]=time;}
        if(!isFinite(c.x+c.z+c.h))throw new Error('NaN');});
      for(let a=0;a<6;a++)for(let b=a+1;b<6;b++)collide(cars[a],cars[b]);
      time+=dt;
    }
    console.log('  diff',diff,'laps',cars.map(c=>c.lap).join(','),'best',Math.min(...lapT.flat()).toFixed(1),'offTrack s',off.toFixed(1),'hits',wall);
  }
}
// the same tracks in the rain: less grip, standing water, and computer drivers who know it
for(const def of TRACKS){
  const t=new Track(def);
  let water=0; for(let i=0;i<t.n;i++) for(let d=-t.half+1;d<t.half-1;d+=1) water+=puddleAt(t.x[i]+t.lx[i]*d,t.z[i]+t.lz[i]*d)>0.5?1:0;
  const share=water/(t.n*Math.ceil(2*t.half-2))*100;
  const run=(diff,wet)=>{
    const cars=[...Array(6)].map((_,k)=>{ const c=new Car(t,t.gridSlot(k)); if(wet){ c.gripMul=WET_GRIP; c.puddle=puddleAt; } return c; });
    const drv=cars.map((c,k)=>{ const d=new Driver(t,diff,k,wet?WET_GRIP*0.97:1); c.power=d.power; return d; });
    let time=0, off=0, last=cars.map(()=>0), stuck=0; const lapT=cars.map(()=>[]);
    while(time<230){
      cars.forEach((c,k)=>{ const h=c.hint; c.step(dt,drv[k].drive(c,cars,dt)); if(c.surface) off+=dt; if(c.speed<1&&time>8) stuck+=dt;
        const lap=Math.floor(c.total/t.length); if(lap>c.lap){ c.lap=lap; lapT[k].push(time-last[k]); last[k]=time; }
        if(!isFinite(c.x+c.z+c.h)) throw new Error('NaN'); });
      for(let a=0;a<6;a++) for(let b=a+1;b<6;b++) collide(cars[a],cars[b]);
      time+=dt;
    }
    return { laps:cars.map(c=>c.lap).join(','), best:Math.min(...lapT.flat()), off, stuck };
  };
  for(const diff of [1,2]){
    const dry=run(diff,false), wet=run(diff,true);
    console.log(def.id,'diff',diff,'dry best',dry.best.toFixed(1),'| rain laps',wet.laps,'best',wet.best.toFixed(1),'offTrack s',wet.off.toFixed(1),'stuck s',wet.stuck.toFixed(1),'| puddles',share.toFixed(0)+'% of road');
    if(!(wet.best>dry.best*1.04&&wet.best<dry.best*1.3)) throw new Error('rain should cost a sensible amount of lap time');
  }
}
if(!(isWet('night',0)&&!isWet('desert',0)&&!isWet('night',1)&&isWet('desert',2))) throw new Error('weather choice');
const t=new Track(TRACKS[0]); const c=new Car(t,t.gridSlot(0)); c.walls=()=>{}; c.d=0; c.progress=()=>{};
let time=0,t100=0,t200=0;
while(time<40){c.step(dt,{throttle:1,brake:0,steer:0});time+=dt;const k=c.speed*3.6;if(!t100&&k>100)t100=time;if(!t200&&k>200)t200=time;}
console.log('0-100',t100.toFixed(1),'0-200',t200.toFixed(1),'top',(c.speed*3.6)|0);
let bd=0; while(c.speed>0.5){c.step(dt,{throttle:0,brake:1,steer:0});bd+=c.speed*dt;} console.log('brake dist',bd|0);

// handling checks: stable at speed, turns, and recovers from a handbrake slide
{
  const mk=()=>{ const c=new Car(new Track(TRACKS[0]),new Track(TRACKS[0]).gridSlot(0)); c.walls=()=>{}; c.progress=()=>{}; c.d=0; return c; };
  const run=(c,s,inp)=>{ for(let i=0;i<s*120;i++) c.step(dt,inp); };
  for(const kmh of [60,120,220]){ const c=mk(); c.vx=Math.sin(c.h)*kmh/3.6; c.vz=Math.cos(c.h)*kmh/3.6; c.omega.fill(kmh/3.6/0.34); c.gear=kmh<80?2:kmh<150?3:5;
    run(c,3,{throttle:0.5,brake:0,steer:1}); const lat=Math.abs(c.r*c.speed)/9.81, beta=Math.atan2(c.vx*Math.cos(c.h)-c.vz*Math.sin(c.h),c.forward)*57.3;
    console.log('full lock at',kmh,'latG',lat.toFixed(2),'bodyslip',beta.toFixed(1)); }
  for(const tc of [true,false]){ const c=mk(); run(c,5,{throttle:1,brake:0,steer:0}); run(c,0.6,{throttle:0.3,brake:0,steer:0.7,handbrake:true,tc}); run(c,2.5,{throttle:0.3,brake:0,steer:0,tc});
    console.log('after handbrake tc',tc,'yawRate',c.r.toFixed(2),'kmh',(c.speed*3.6)|0); }
  const c=mk(); run(c,3,{throttle:0,brake:0,steer:0}); console.log('at rest speed',c.speed.toFixed(3),'r',c.r.toFixed(3));
  run(c,2,{throttle:0,brake:1,steer:0}); console.log('reverse kmh',(c.forward*3.6).toFixed(0));
}
