// the replay keeps what happened and gives the live cars back untouched
import { createRecorder, createDirector, RRATE } from '../src/replay.js';
import { TRACKS, Track } from '../src/tracks.js';
import { Car } from '../src/car.js';
import { Driver } from '../src/ai.js';

let failed=0;
const check=(name,ok,extra='')=>{ if(!ok) failed++; console.log(ok?'ok  ':'FAIL',name,extra); };

const track=new Track(TRACKS[0]);
const cars=[0,1,2].map(k=>new Car(track,track.gridSlot(k))), drivers=cars.map((c,k)=>new Driver(track,1,k));
const rec=createRecorder(cars), seen=[];
let t=0;
const drive=seconds=>{ for(let i=0;i<seconds*120;i++){ t+=1/120; cars.forEach((c,k)=>c.step(1/120,drivers[k].drive(c,cars,1/120))); if(i%(120/RRATE)===0){ rec.record(t); seen.push({t,x:cars[0].x,z:cars[0].z,h:cars[0].h}); } } };
drive(20);
const end={x:cars[0].x,z:cars[0].z,speed:cars[0].speed};
const back=rec.hold();
const at=seen[300];
rec.apply(at.t);
check('a moment comes back where it was',Math.hypot(cars[0].x-at.x,cars[0].z-at.z)<0.05,Math.hypot(cars[0].x-at.x,cars[0].z-at.z).toFixed(3)+' m');
const b=seen[301]; rec.apply((at.t+b.t)/2);
check('between two samples the car is between them',Math.hypot(cars[0].x-(at.x+b.x)/2,cars[0].z-(at.z+b.z)/2)<0.05);
rec.apply(-100); check('before the start gives the first frame',Math.hypot(cars[0].x-seen[0].x,cars[0].z-seen[0].z)<0.05);
back();
check('the live car is handed back',cars[0].x===end.x&&cars[0].z===end.z&&cars[0].speed===end.speed);
const count=rec.frames.length; t-=5; rec.record(t);
check('rewinding the race drops the history after it',rec.frames.length<count&&rec.frames.at(-1).t===t,`${count} -> ${rec.frames.length}`);

// every shot keeps a sensible camera that looks at the car
const director=createDirector(track), cam={position:{set(x,y,z){ this.x=x; this.y=y; this.z=z; }}, userData:{}, lookAt(x,y,z){ this.target={x,y,z}; }};
t+=5; const kinds=new Set(); let worst=0, low=9e9;
for(let i=0;i<60*120;i++){
  cars.forEach((c,k)=>c.step(1/120,drivers[k].drive(c,cars,1/120)));
  if(i%2) continue;
  director.update(cam,cars[0],1/60,cars); kinds.add(director.kind);
  worst=Math.max(worst,Math.hypot(cam.position.x-cars[0].x,cam.position.z-cars[0].z)); low=Math.min(low,cam.position.y);
}
check('all the camera kinds appear',['side','wheel','drone','front','heli','hood'].every(k=>kinds.has(k)),[...kinds].join(' '));
check('the camera never loses the car',worst<140,worst.toFixed(0)+' m at most');
check('the camera stays above the road',low>=0.5,low.toFixed(2));
process.exit(failed?1:0);
