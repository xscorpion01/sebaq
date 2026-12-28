// the whole race kept in memory, and a TV director to watch it again
export const RRATE=30;
const KEEP=RRATE*60*10;                       // the last ten minutes
const BLEND=['x','z','vx','vz','r','steer','brake','throttle','rpm','slip','spin','pitch','roll'];
const HOLD=['gear','surface'];
const SIZE=BLEND.length+HOLD.length+5;        // plus heading and four wheel speeds

const turn=(a,b,k)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*k;

export function createRecorder(cars){
  const all=cars.slice(), frames=[];
  const write=(c,d,o)=>{ for(const k of BLEND) d[o++]=c[k]; for(const k of HOLD) d[o++]=c[k]; d[o++]=c.h; for(let w=0;w<4;w++) d[o++]=c.omega[w]; };
  return {
    cars:all, frames,
    record(t){
      while(frames.length&&frames[frames.length-1].t>=t) frames.pop();      // time was rewound: that history never happened
      const d=new Float32Array(all.length*SIZE); all.forEach((c,i)=>write(c,d,i*SIZE));
      frames.push({t,d}); if(frames.length>KEEP) frames.shift();
    },
    // put every car where it was at time t
    apply(t){
      let lo=0, hi=frames.length-1;
      while(lo<hi){ const mid=(lo+hi+1)>>1; if(frames[mid].t<=t) lo=mid; else hi=mid-1; }
      const a=frames[lo], b=frames[Math.min(frames.length-1,lo+1)], k=b.t>a.t?Math.max(0,Math.min(1,(t-a.t)/(b.t-a.t))):0;
      all.forEach((c,i)=>{
        let o=i*SIZE; const mix=()=>{ const v=a.d[o]+(b.d[o]-a.d[o])*k; o++; return v; };
        for(const n of BLEND) c[n]=mix();
        for(const n of HOLD) c[n]=a.d[o++];
        c.h=turn(a.d[o],b.d[o],k); o++;
        for(let w=0;w<4;w++) c.omega[w]=mix();
        c.spark=null; c.impact=0;
      });
    },
    // the live cars, to hand back when the replay ends
    hold(){
      const live=all.map(c=>Object.fromEntries([...BLEND,...HOLD,'h'].map(k=>[k,c[k]]).concat([['omega',c.omega.slice()]])));
      return ()=>all.forEach((c,i)=>Object.assign(c,live[i]));
    }
  };
}

// cuts between cameras beside the road and ones that travel with the car
const SHOTS=['side','side','wheel','side','drone','side','front','side','heli','side','hood'];
export function createDirector(track){
  const L=track.length, spots=[];
  for(let s=40,k=0;s<L-20;s+=85,k++){
    const i=Math.round(s/track.ds)%track.n, side=k%2?1:-1, kind=k%3;          // on the kerb, at the wall, up high
    const off=side*(kind===0?track.half+1.4:track.limit-0.7);                  // always inside the barriers, clear of scenery
    spots.push({s,x:track.x[i]+track.lx[i]*off,z:track.z[i]+track.lz[i]*off,y:kind===0?0.55:kind===1?2.1:6.5});
  }
  let n=0, shot=null, age=0, fresh=false, hint=null, s=0;
  const look={x:0,y:0,z:0}, seat={x:0,z:0};
  // how far round the lap the watched car is
  const locate=car=>{
    let p=track.locate(car.x,car.z,hint);
    if(Math.hypot(car.x-track.x[p.i],car.z-track.z[p.i])>track.limit+8) p=track.locate(car.x,car.z);
    hint=p.i; s=p.s;
  };
  const cut=()=>{
    shot={kind:SHOTS[n++%SHOTS.length],side:1}; age=0; fresh=true;
    if(shot.kind==='side') shot.spot=spots.reduce((a,b)=>(b.s-s-40+2*L)%L<(a.s-s-40+2*L)%L?b:a);
  };
  return {
    get kind(){ return shot?.kind; },
    skip(){ cut(); },
    reset(){ shot=null; hint=null; },
    // aim cam at the car for this frame; returns true on the first frame of a new shot
    update(cam,car,dt,cars){
      locate(car);
      if(!shot) cut();
      age+=dt;
      if(shot.kind==='side'){
        const past=((s-shot.spot.s+L*1.5)%L)-L*0.5;
        if(past>38||age>9) cut();
      } else if(age>(shot.kind==='wheel'||shot.kind==='hood'?3.5:4.5)) cut();
      const sh=Math.sin(car.h), ch=Math.cos(car.h), at=(f,l)=>({x:car.x+sh*f+ch*l, z:car.z+ch*f-sh*l});
      const place=()=>{
        switch(shot.kind){
          case 'side': { const d=Math.hypot(shot.spot.x-car.x,shot.spot.z-car.z,shot.spot.y); return { pos:shot.spot, aim:at(0.3,0), fov:Math.max(7,Math.min(52,Math.atan(4.4/d)*114.6)) }; }
          case 'wheel': return { pos:{...at(-2.7,1.5*shot.side),y:0.55}, aim:at(3,0.6*shot.side), fov:64, lag:60 };
          case 'front': return { pos:{...at(8,1.5*shot.side),y:0.9}, aim:at(0,0), fov:40, lag:30 };
          case 'hood': return { pos:{...at(0.55,0),y:1.16}, aim:at(12,0), y:0.75, fov:72, lag:60 };
          case 'heli': return { pos:{x:car.x+10,y:16,z:car.z+11}, aim:at(3,0), fov:38 };
          default: {
            const to=at(-11,0), k=fresh?1:1-Math.exp(-dt*5); seat.x+=(to.x-seat.x)*k; seat.z+=(to.z-seat.z)*k;
            return { pos:{x:seat.x,y:3.6,z:seat.z}, aim:at(2,0), fov:50 };
          }
        }
      };
      // low cameras that travel with the car need a clear view of it: no other car on the line of sight
      const blocked=v=>(shot.kind==='wheel'||shot.kind==='front')&&cars.some(o=>{
        if(o===car) return false;
        const dx=car.x-v.pos.x, dz=car.z-v.pos.z, ox=o.x-v.pos.x, oz=o.z-v.pos.z, k=Math.max(0,Math.min(1,(ox*dx+oz*dz)/(dx*dx+dz*dz)));
        return Math.hypot(ox-dx*k,oz-dz*k)<2.8;
      });
      let view=place();
      if(blocked(view)){ shot.side*=-1; fresh=true; view=place(); if(blocked(view)){ cut(); view=place(); if(blocked(view)){ shot.kind='drone'; view=place(); } } }
      const { pos, aim, y=0.6, fov=45, lag=14 }=view;
      const k=fresh?1:1-Math.exp(-dt*lag);
      look.x+=(aim.x-look.x)*k; look.y+=(y-look.y)*k; look.z+=(aim.z-look.z)*k;
      cam.position.set(pos.x,pos.y,pos.z); cam.lookAt(look.x,look.y,look.z);
      cam.userData.fov=fov;
      const was=fresh; fresh=false; return was;
    }
  };
}
