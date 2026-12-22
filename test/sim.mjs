// headless check: AI drives every track, physics sanity numbers
import {TRACKS,Track} from '../src/tracks.js';
import {Car,collide} from '../src/car.js';
import {Driver} from '../src/ai.js';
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
const t=new Track(TRACKS[0]); const c=new Car(t,t.gridSlot(0)); c.walls=()=>{}; c.d=0; c.progress=()=>{};
let time=0,t100=0,t200=0;
while(time<40){c.step(dt,{throttle:1,brake:0,steer:0});time+=dt;const k=c.speed*3.6;if(!t100&&k>100)t100=time;if(!t200&&k>200)t200=time;}
console.log('0-100',t100.toFixed(1),'0-200',t200.toFixed(1),'top',(c.speed*3.6)|0);
let bd=0; while(c.speed>0.5){c.step(dt,{throttle:0,brake:1,steer:0});bd+=c.speed*dt;} console.log('brake dist',bd|0);
