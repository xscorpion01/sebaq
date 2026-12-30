export const DIFFICULTY=[
  {name:'سهل',  en:'Easy',  lat:0.92,brake:0.8, power:0.86},
  {name:'متوسط',en:'Medium',lat:1.07,brake:0.95,power:0.97},
  {name:'صعب',  en:'Hard',  lat:1.16,brake:1.02,power:1.03},
];
export class Driver{
  constructor(track,diff,k,grip=1){                  // grip: below 1 in the rain, so they brake earlier
    const d=DIFFICULTY[diff];
    this.skill=1-((k*37)%10)/150; this.power=d.power*(1-((k*53)%8)/100);
    this.v=track.speedProfile(d.lat*this.skill*grip,d.brake*grip);
    this.stuck=0; this.lane=((k%3)-1)*1.2; this.avoid=0; this.wet=grip<1;
  }
  drive(car,cars,dt){
    const t=car.track, n=t.n, sp=car.speed;
    const ahead=Math.round((7+sp*0.3)/t.ds), j=(car.hint+ahead)%n;
    let avoid=0, lift=1;
    const sh=Math.sin(car.h), ch=Math.cos(car.h);
    for(const o of cars){
      if(o===car) continue;
      const dx=o.x-car.x, dz=o.z-car.z, f=dx*sh+dz*ch, l=dx*ch-dz*sh;
      if(this.wet&&car.surface&&Math.abs(f)<6&&Math.abs(l)<3.5) lift=Math.min(lift,0.1);  // squeezed onto wet grass: drop back
      if(f>0&&f<6+sp*0.35&&Math.abs(l)<3){
        avoid=(l>0?-1:1)*3.2;
        if(f<7&&Math.abs(l)<1.8&&sp>o.speed) lift=0.3;
      }
    }
    this.avoid+=(avoid-this.avoid)*Math.min(1,dt*3);
    const max=t.half-2;
    const off=Math.max(-max,Math.min(max,t.off[j]+this.lane+this.avoid));
    const tx=t.x[j]+t.lx[j]*off-car.x, tz=t.z[j]+t.lz[j]*off-car.z;
    const lf=tx*sh+tz*ch, ll=tx*ch-tz*sh;
    const dist2=Math.max(9,lf*lf+ll*ll);
    const delta=Math.atan(2*2.6*ll/dist2);             // pure pursuit, + = left
    const maxS=car.maxS;
    const steer=Math.max(-1,Math.min(1,-delta*1.25/maxS));
    const target=this.v[(car.hint+Math.round(sp*0.12/t.ds))%n]*(this.wet&&car.surface?0.72:1);
    const e=target-sp;
    const out={steer,throttle:e>-0.5?Math.min(1,0.35+e*0.35)*lift:0,brake:e<-1.5?Math.min(1,-e*0.22):0,handbrake:false};
    // recovery
    if(sp<2) this.stuck+=dt; else this.stuck=Math.max(0,this.stuck-dt*2);
    if(this.stuck>2.5){ car.resetToTrack(); this.stuck=0; }
    return out;
  }
}
