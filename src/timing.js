// when each car passed each point of the race: gives live lap deltas and gaps in seconds
const GAP=10, LAP=5;                       // metres per bin

export function startTiming(car){ car.passed=[]; car.mark=-1; car.trace=[]; car.traceAt=-1; car.bestTrace=null; }

// call every physics step with the race clock
export function mark(car,time,length){
  const k=Math.floor(car.total/GAP);
  if(k!==car.mark){ for(let i=Math.max(0,car.mark+1);i<=k;i++) car.passed[i]=time; car.mark=k; }     // going back just moves the mark
  const j=Math.floor((car.total-car.lap*length)/LAP);
  if(j>=0&&j!==car.traceAt){ car.trace[j]=time-car.lapStart; car.traceAt=j; }
}

// race clock when this car was at race distance `total`, or null if it has not been there
export function passedAt(car,total){
  const k=Math.floor(total/GAP), a=car.passed[k];
  if(a===undefined) return null;
  const b=car.passed[k+1];
  return b===undefined?a:a+(b-a)*(total/GAP-k);
}

export function endLap(car,isBest){ if(isBest) car.bestTrace=car.trace; car.trace=[]; car.traceAt=-1; }

// seconds behind (+) or ahead (-) of this car's best lap at the same spot
export function lapDelta(car,time,length){
  const best=car.bestTrace; if(!best||car.finished) return null;
  const along=(car.total-car.lap*length)/LAP, j=Math.floor(along);
  if(j<0||best[j]===undefined) return null;
  const a=best[j], b=best[j+1]??car.bestLap;
  return (time-car.lapStart)-(a+(b-a)*(along-j));
}
