// Vehicle dynamics: 4 independent wheels (combined-slip tyres, wheel inertia),
// sprung weight transfer, rear LSD, gearbox, aero. x/z world, h = heading, +yaw = left.
const G=9.81, M=1350, IZ=2100, A=1.25, B=1.35, L=A+B, TRACK_W=1.82, HCG=0.46, RW=0.356, IW=1.3;
const GEARS=[3.15,2.15,1.62,1.28,1.04,0.86], FINAL=3.7;
export const REDLINE=7600, IDLE=900;
const torque=r=>{ const u=r/REDLINE; return 500*Math.max(0.55, 1-1.1*(u-0.66)**2); };
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
// wheel order: front-left, front-right, rear-left, rear-right  (x = forward, y = left)
const WX=[A,A,-B,-B], WY=[TRACK_W/2,-TRACK_W/2,TRACK_W/2,-TRACK_W/2];
const A_PK=0.13, K_PK=0.11, TC=1.35, TB=Math.tan(Math.PI/(2*TC));
const shape=s=>Math.sin(TC*Math.atan(TB*s));
const slope=s=>Math.max(0,TC*TB*Math.cos(TC*Math.atan(TB*s))/(1+TB*TB*s*s));
const FZ0=M*G/4;

export class Car {
  constructor(track, slot){
    this.track=track; this.power=1; this.gripMul=1; this.puddle=null; this.splash=0;      // gripMul and puddle come from the weather
    this.place(slot.x,slot.z,slot.h);
    const loc=track.locate(this.x,this.z);
    this.hint=loc.i; this.s=loc.s; this.d=loc.d;
    this.total= loc.s>track.length/2 ? loc.s-track.length : loc.s;
    this.lap=0; this.lapStart=0; this.lastLap=0; this.bestLap=0; this.finished=0;
  }
  place(x,z,h){
    this.x=x; this.z=z; this.h=h; this.vx=0; this.vz=0; this.r=0;
    this.gear=1; this.rpm=IDLE; this.shift=0; this.steer=0; this.slip=0; this.impact=0;
    this.throttle=0; this.brake=0; this.surface=0; this.spin=0; this.maxS=0.58;
    this.omega=[0,0,0,0]; this.load=[FZ0,FZ0,FZ0,FZ0];
    this.axS=0; this.ayS=0; this.lon=0; this.lonV=0; this.lat=0; this.latV=0; this.tcCut=1;
    this.pitch=0; this.roll=0;
  }
  get speed(){ return Math.hypot(this.vx,this.vz); }
  get forward(){ return this.vx*Math.sin(this.h)+this.vz*Math.cos(this.h); }
  resetToTrack(){
    const t=this.track,i=this.hint;
    this.place(t.x[i],t.z[i],Math.atan2(t.tx[i],t.tz[i]));
  }
  step(dt, inp){
    let sh=Math.sin(this.h), ch=Math.cos(this.h);
    let u=this.vx*sh+this.vz*ch, v=this.vx*ch-this.vz*sh;   // forward, left
    const sp=Math.hypot(u,v);
    let thr=clamp(inp.throttle,0,1), brk=clamp(inp.brake,0,1);

    // gearbox
    if(this.shift>0) this.shift-=dt;
    if(this.gear>0 && u<1.2 && brk>0.3 && thr<0.1) this.gear=-1;
    else if(this.gear<0 && u>-1.2 && thr>0.3 && brk<0.1) this.gear=1;
    const reversing=this.gear<0;
    if(reversing){ const t=thr; thr=brk; brk=t; }
    const ratio=(reversing?3.0:GEARS[this.gear-1])*FINAL;
    const hb=!!inp.handbrake&&sp>2;
    const wheelRpm=Math.abs(this.omega[2]+this.omega[3])/2*ratio*9.549;
    const roadRpm=Math.abs(u)/RW*ratio*9.549;
    let target=Math.max(IDLE,hb?IDLE+thr*4000:wheelRpm);
    if((this.gear===1||reversing)&&!hb) target=Math.max(target, IDLE+thr*3400);   // clutch slip
    this.rpm+=(Math.min(target,REDLINE+150)-this.rpm)*Math.min(1,dt*30);
    if(!reversing && this.shift<=0){
      if(inp.manual){
        if(inp.up&&this.gear<6){this.gear++;this.shift=0.12;}
        if(inp.down&&this.gear>1&&roadRpm*GEARS[this.gear-2]/GEARS[this.gear-1]<REDLINE+300){this.gear--;this.shift=0.12;}
      } else {
        if(roadRpm>7100&&this.gear<6&&thr>0){this.gear++;this.shift=0.14;}
        else if(this.gear>1&&roadRpm*GEARS[this.gear-2]/GEARS[this.gear-1]<(thr>0.5?6200:4600)){this.gear--;this.shift=0.1;}
      }
    }

    // steering: limited by the grip available at this speed, more while sliding
    const slide=sp>4?Math.abs(Math.atan2(v,Math.abs(u))):0;
    this.maxS=Math.min(0.6, A_PK*1.05+L*(1.55*G+0.0022*sp*sp)*this.gripMul/Math.max(sp*sp,1)+slide*0.85);
    const want=-clamp(inp.steer,-1,1)*this.maxS;
    this.steer+=clamp(want-this.steer,-9*dt,9*dt);

    const assist=inp.tc!==false;
    const SUB=4, h=dt/SUB;
    this.abs=false;
    let slipMax=0, spinMax=0, offWheels=0, sumAx=0, sumAy=0;
    const tan=[this.track.tx[this.hint], this.track.tz[this.hint]];
    const across=sh*this.track.lx[this.hint]+ch*this.track.lz[this.hint];   // wheel offset across the road
    const sideways=ch*this.track.lx[this.hint]-sh*this.track.lz[this.hint];
    // standing water under each wheel
    const water=[0,0,0,0];
    if(this.puddle){ for(let w=0;w<4;w++) water[w]=this.puddle(this.x+sh*WX[w]+ch*WY[w], this.z+ch*WX[w]-sh*WY[w]); this.splash=Math.max(...water); }
    for(let n=0;n<SUB;n++){
      // sprung mass: accelerations reach the tyres through springs and dampers
      this.lonV+=(196*(this.axS-this.lon)-19.6*this.lonV)*h; this.lon+=this.lonV*h;
      this.latV+=(196*(this.ayS-this.lat)-19.6*this.latV)*h; this.lat+=this.latV*h;
      const df=2.3*u*u, dLon=M*this.lon*HCG/L/2, dLat=M*this.lat*HCG/TRACK_W;
      const fz=[ M*G*B/L/2+df*0.235-dLon-dLat*0.55, M*G*B/L/2+df*0.235-dLon+dLat*0.55,
                 M*G*A/L/2+df*0.265+dLon-dLat*0.45, M*G*A/L/2+df*0.265+dLon+dLat*0.45 ].map(f=>Math.max(150,f));
      this.load=fz;

      // engine torque through the clutch and limited slip differential
      let engine=0;
      if(this.shift<=0 && this.rpm<REDLINE && !hb) engine=thr*torque(this.rpm)*ratio*0.9*this.power*(this.boost||1);
      if(reversing) engine=u>-9?-engine*0.45:0;
      if(assist){
        const k=Math.max(this.omega[2]*RW-u, this.omega[3]*RW-u)*(reversing?-1:1)/Math.max(Math.abs(u),4);
        const cut=clamp(1-(k-K_PK*0.9)*9,0.05,1);
        this.tcCut+=(cut-this.tcCut)*Math.min(1,h*(cut<this.tcCut?80:12));
      } else this.tcCut=1;
      engine*=this.tcCut;
      const lsd=clamp((this.omega[2]-this.omega[3])*90,-900,900);

      let fx=0, fy=0, mz=0;
      for(let w=0;w<4;w++){
        const front=w<2, steer=front?this.steer:0, cs=Math.cos(steer), sn=Math.sin(steer);
        const bu=u-this.r*WY[w], bv=v+this.r*WX[w];          // contact patch velocity in body frame
        const wu=bu*cs+bv*sn, wv=-bu*sn+bv*cs;               // in wheel frame
        const off=Math.abs(this.d+WX[w]*across+WY[w]*sideways)>this.track.half+0.9;
        if(off&&n===0) offWheels++;
        const mu=(off?0.9:1.68)*this.gripMul*(1-0.1*water[w])*(1-0.07*clamp(fz[w]/FZ0-1,-1,1.5));
        const ref=Math.max(Math.abs(wu),3.5);
        const kappa=(this.omega[w]*RW-wu)/ref, alpha=Math.atan2(wv,ref);
        const sx=kappa/K_PK, sy=alpha/A_PK, sg=Math.hypot(sx,sy)||1e-6;
        const F=mu*fz[w]*shape(sg);
        const Fx=F*sx/sg, Fy=-F*sy/sg*(front?1:1.05);

        // wheel spin (semi-implicit so the stiff tyre stays stable)
        const inertia=IW+(front?0:0.055*ratio*ratio);
        const drive=front?0:engine/2+(w===2?-lsd:lsd);
        const stiff=mu*fz[w]*slope(sg)/K_PK*RW/ref;
        this.omega[w]+=h*(drive-Fx*RW)/(inertia+h*RW*stiff);
        let brake=brk*(front?2600:1550);
        if(kappa*Math.sign(wu||1)<-K_PK){ brake*=0.25; if(brk>0.4&&sp>5) this.abs=true; }   // ABS
        if(hb&&!front) brake=3200;
        const db=brake*h/inertia;
        this.omega[w]=Math.abs(this.omega[w])<=db?0:this.omega[w]-Math.sign(this.omega[w])*db;

        const Bx=Fx*cs-Fy*sn, By=Fx*sn+Fy*cs;
        fx+=Bx; fy+=By; mz+=WX[w]*By-WY[w]*Bx;
        if(off) fx-=clamp(bu/3,-1,1)*fz[w]*0.07;
        if(n===SUB-1){ if(!front||Math.abs(sy)>1.3) slipMax=Math.max(slipMax,sg*(front?0.75:1)); if(!front) spinMax=Math.max(spinMax,kappa); }
      }
      fx-=0.40*(1-0.45*(this.draft||0))*u*Math.abs(u)+clamp(u*2,-1,1)*M*G*0.012;
      const ax=fx/M, ay=fy/M;
      // stability help: resist runaway yaw when assists are on
      if(assist&&!hb&&slide>0.12) mz-=this.r*IZ*(slide-0.12)*6;
      const du=(ax+v*this.r)*h, dv=(ay-u*this.r)*h;
      u+=du; v+=dv; this.r+=mz/IZ*h; this.r*=1-h*(hb?0.1:0.25);
      sumAx+=ax; sumAy+=ay;
    }
    this.axS=sumAx/SUB; this.ayS=sumAy/SUB;

    // come to a proper stop
    if(thr<0.02 && Math.abs(u)<0.5 && Math.abs(v)<0.5){ u*=0.85; v*=0.8; this.r*=0.85; if(brk>0.05) u=0; }

    this.h+=this.r*dt;
    const s2=Math.sin(this.h), c2=Math.cos(this.h);
    this.vx=u*s2+v*c2; this.vz=u*c2-v*s2;
    this.x+=this.vx*dt; this.z+=this.vz*dt;
    this.surface=offWheels>=2?1:0;
    this.throttle=thr; this.brake=brk; this.spin=clamp(spinMax/K_PK-1,0,1);
    this.slip=sp>6?clamp((slipMax-1.15)*0.9,0,1):this.spin*(thr>0.3?1:0);
    this.pitch=-this.lon*0.0028; this.roll=this.lat*0.0042;
    this.walls();
    this.progress();
  }
  walls(){
    const t=this.track, loc=t.locate(this.x,this.z,this.hint);
    const i=loc.i, nx=t.lx[i], nz=t.lz[i];
    const sh=Math.sin(this.h), ch=Math.cos(this.h);
    let pen=0, side=0, px=0, pz=0;
    for(const [f,l] of [[2.1,1.05],[2.1,-1.05],[-2.05,1.05],[-2.05,-1.05]]){
      const ox=sh*f+ch*l, oz=ch*f-sh*l;
      const d=loc.d+ox*nx+oz*nz;
      const p=Math.abs(d)-t.limit;
      if(p>pen){ pen=p; side=Math.sign(d); px=ox; pz=oz; }
    }
    if(pen>0){
      const v=this.speed; if(v>6) this.spark=[this.x+px,this.z+pz,Math.min(1,v/45)];     // metal scraping concrete
      this.x-=nx*side*pen; this.z-=nz*side*pen;
      this.impulse(px,pz,-nx*side,-nz*side,0.25,0.12);
    }
  }
  // impulse at offset (ox,oz) along normal (nx,nz) against a static body
  impulse(ox,oz,nx,nz,e,fr){
    const pvx=this.vx+this.r*oz, pvz=this.vz-this.r*ox;
    const vn=pvx*nx+pvz*nz;
    if(vn>=0) return;
    const rn=oz*nx-ox*nz;
    const j=-(1+e)*vn/(1/M+rn*rn/IZ);
    this.vx+=j*nx/M; this.vz+=j*nz/M; this.r+=rn*j/IZ*0.6;
    const tx=-nz, tz=nx, vt=this.vx*tx+this.vz*tz;
    const jt=Math.min(Math.abs(vt),fr*j/M)*Math.sign(vt);
    this.vx-=jt*tx; this.vz-=jt*tz;
    this.impact=Math.max(this.impact,Math.min(1,-vn/14));
  }
  progress(){
    const t=this.track, loc=t.locate(this.x,this.z,this.hint);
    let ds=loc.s-this.s;
    if(ds>t.length/2) ds-=t.length; if(ds<-t.length/2) ds+=t.length;
    this.hint=loc.i; this.s=loc.s; this.d=loc.d; this.total+=ds;
  }
}

// car-to-car contact using two circles per car; ghostB = b is remote (not moved)
export function collide(a,b,ghostA,ghostB){
  if((a.x-b.x)**2+(a.z-b.z)**2>36) return;
  for(const fa of [1.2,-1.2]) for(const fb of [1.2,-1.2]){
    const ax=a.x+Math.sin(a.h)*fa, az=a.z+Math.cos(a.h)*fa;
    const bx=b.x+Math.sin(b.h)*fb, bz=b.z+Math.cos(b.h)*fb;
    let dx=ax-bx, dz=az-bz; const dist=Math.hypot(dx,dz), min=2.15;
    if(dist>=min||dist<1e-4) continue;
    dx/=dist; dz/=dist; const pen=min-dist;
    const rel=(a.vx-b.vx)*dx+(a.vz-b.vz)*dz;
    const wa=ghostA?0:(ghostB?1:0.5), wb=ghostB?0:(ghostA?1:0.5);
    a.x+=dx*pen*wa; a.z+=dz*pen*wa; b.x-=dx*pen*wb; b.z-=dz*pen*wb;
    if(rel<0){
      const j=-1.25*rel;
      a.vx+=dx*j*wa; a.vz+=dz*j*wa; b.vx-=dx*j*wb; b.vz-=dz*j*wb;
      const oa=Math.sin(a.h)*fa, oaz=Math.cos(a.h)*fa, ob=Math.sin(b.h)*fb, obz=Math.cos(b.h)*fb;
      a.r+=(oaz*dx-oa*dz)*j*wa*0.12; b.r-=(obz*dx-ob*dz)*j*wb*0.12;
      const hit=Math.min(1,-rel/14);
      a.impact=Math.max(a.impact,hit); b.impact=Math.max(b.impact,hit);
      if(rel<-1.5) a.spark=[(ax+bx)/2,(az+bz)/2,Math.min(1,-rel/10)];
    }
  }
}
