// headless check of the time-trial ghost: record a flying lap, play it back, save and load it
import {TRACKS,Track} from '../src/tracks.js';
import {Car} from '../src/car.js';
import {Driver} from '../src/ai.js';
import {startTiming,mark,endLap} from '../src/timing.js';
import {sample,pack,poseAt,ghostDelta,loadGhost,saveGhost,GHOST_RATE} from '../src/ghost.js';
const dt=1/120, check=(ok,what)=>{ if(!ok) throw new Error(what); console.log('ok',what); };

const track=new Track(TRACKS[0]), car=new Car(track,track.gridSlot(0)), driver=new Driver(track,1,0);
car.power=driver.power; startTiming(car); car.path=[];
let time=0, ghost=null; const truth=[];
while(time<300&&car.lap<2){
  car.step(dt,driver.drive(car,[car],dt)); time+=dt;
  const lap=Math.floor(car.total/track.length);
  if(lap>car.lap){ car.lap=lap; car.lastLap=time-car.lapStart; car.lapStart=time; const trace=car.trace; endLap(car,true);
    if(lap>=2) ghost=pack(car.path,trace,car.lastLap);
    car.path=[]; }
  mark(car,time,track.length); sample(car,time-car.lapStart);
  if(car.lap===1) truth.push([time-car.lapStart,car.x,car.z]);
}
check(ghost&&ghost.path.length/4>=Math.floor(ghost.time*GHOST_RATE),'a flying lap was recorded ('+ghost?.time.toFixed(2)+' s, '+JSON.stringify(ghost).length+' bytes)');
let worst=0; for(const [t,x,z] of truth){ const p=poseAt(ghost,t); if(p) worst=Math.max(worst,Math.hypot(p.x-x,p.z-z)); }
check(worst<0.3,'playback stays on the driven line (worst '+worst.toFixed(2)+' m)');
check(poseAt(ghost,-1)===null&&poseAt(ghost,ghost.time+1)===null,'no ghost before the lap or after it');
const mid=poseAt(ghost,ghost.time/2);
check(Math.abs(mid.speed)>10&&Math.abs(mid.steer)<=0.5,'the ghost has speed and steering to animate its wheels');

// the same lap compared against itself is level; a car that is one second late reads +1
const at=(j,late)=>ghostDelta(ghost,{lap:1,total:track.length+j*5,finished:0},ghost.trace[j]+late,track.length);
check(Math.abs(at(100,0))<0.02&&Math.abs(at(300,1)-1)<0.02,'the gap to the ghost is in seconds');

const data=new Map(), store={ getItem:k=>data.get(k)??null, setItem:(k,v)=>data.set(k,v) };
check(loadGhost('pyramids',store)===null,'no ghost to start with');
saveGhost('pyramids',ghost,store); saveGhost('coast/rain',ghost,store);
check(loadGhost('pyramids',store).time===ghost.time&&loadGhost('coast/rain',store)&&!loadGhost('coast',store),'ghosts are kept per track and weather');
const back=loadGhost('pyramids',store);
check(Math.abs(poseAt(back,10).x-poseAt(ghost,10).x)<1e-9&&ghostDelta(back,{lap:0,total:52,finished:0},9,track.length)!==undefined,'a saved ghost plays back the same');
store.setItem('sebaq-ghosts','{"pyramids":{"v":1,"time":"x"}}'); check(loadGhost('pyramids',store)===null,'a broken save is ignored');
store.setItem('sebaq-ghosts','not json'); check(loadGhost('pyramids',store)===null,'unreadable storage is ignored');
