// lap deltas and gaps, checked against cars moving at known speeds
import { startTiming, mark, passedAt, endLap, lapDelta } from '../src/timing.js';

const LENGTH=2000, DT=1/120;
let failed=0;
const check=(name,value,want,tol)=>{ const ok=Math.abs(value-want)<=tol; if(!ok) failed++; console.log(ok?'ok  ':'FAIL',name,value?.toFixed?.(3),'want',want); };

// one car at a steady speed per lap, starting just behind the line like the grid does
function drive(speeds,startAt=-12){
  const car={total:startAt,lap:0,lapStart:0,bestLap:0,finished:0}; startTiming(car);
  let time=0; const deltas=[];
  speeds.forEach((v,n)=>{
    while(car.total<LENGTH*(n+1)){
      time+=DT; car.total+=v*DT;
      if(Math.floor(car.total/LENGTH)>car.lap){ car.lap++; const lapTime=time-car.lapStart; car.lapStart=time; const best=!car.bestLap||lapTime<car.bestLap; endLap(car,best); if(best) car.bestLap=lapTime; }
      mark(car,time,LENGTH);
      if(car.total>=LENGTH*n+1000&&deltas[n]===undefined) deltas[n]=lapDelta(car,time,LENGTH);
    }
  });
  return { car, time, deltas };
}

const a=drive([50,50,40,62.5]);
check('no delta before a lap is finished',a.deltas[0]===null?0:1,0,0);
check('same pace as best: about zero at mid lap',a.deltas[1],-12/50,0.05);      // the first lap included the run to the line
check('slower lap shows time lost',a.deltas[2],1000/40-1000/50,0.05);
check('faster lap shows time gained',a.deltas[3],1000/62.5-1000/50,0.05);

const lead=drive([50,50]).car, chase=drive([50,50],-62).car;            // the same pace, 50 m (one second) apart
check('gap to the car ahead',(1000+62)/50-passedAt(lead,1000),1,0.02);
check('a place not reached yet has no time',passedAt(chase,1e6)===null?0:1,0,0);

// a rewind moves the car back: the times are written again on the way forward
const car={total:0,lap:0,lapStart:0,bestLap:0,finished:0}; startTiming(car);
for(let t=0;t<4;t+=DT){ car.total=t*50; mark(car,t,LENGTH); }
car.total=50; mark(car,10,LENGTH);
for(let t=10;t<12;t+=DT){ car.total=50+(t-10)*50; mark(car,t,LENGTH); }
check('after rewind the new time counts',passedAt(car,100),11,0.02);

process.exit(failed?1:0);
