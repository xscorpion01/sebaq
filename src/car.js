// Vehicle dynamics: bicycle model with Pacejka-like tyres, weight transfer,
// friction circle, gearbox, downforce. x/z world, h = heading, + yaw = left.
const G=9.81, M=1350, IZ=1900, A=1.25, B=1.35, L=A+B, HCG=0.45, RW=0.34;
const GEARS=[3.15,2.15,1.62,1.28,1.04,0.86], FINAL=3.7;
export const REDLINE=7600, IDLE=900;
const torque=r=>{ const u=r/REDLINE; return 480*Math.max(0.55, 1-1.1*(u-0.66)**2); };
const tyre=a=>Math.sin(1.4*Math.atan(12*a));
const clamp=(v,a,b)=>v<a?a:v>b?b:v;

export class Car {
  constructor(track, slot){
    this.track=track; this.power=1; this.gripMul=1;
    this.place(slot.x,slot.z,slot.h);
    const loc=track.locate(this.x,this.z);
    this.hint=loc.i; this.s=loc.s; this.d=loc.d;
    this.total= loc.s>track.length/2 ? loc.s-track.length : loc.s;
    this.lap=0; this.lapStart=0; this.lastLap=0; this.bestLap=0; this.finished=0;
  }
  place(x,z,h){
    this.x=x; this.z=z; this.h=h; this.vx=0; this.vz=0; this.r=0;
    this.gear=1; this.rpm=IDLE; this.shift=0; this.steer=0; this.slip=0; this.impact=0;
    this.throttle=0; this.brake=0; this.surface=0; this.axS=0; this.spin=0;
  }
  get speed(){ return Math.hypot(this.vx,this.vz); }
  get forward(){ return this.vx*Math.sin(this.h)+this.vz*Math.cos(this.h); }
  resetToTrack(){
    const t=this.track,i=this.hint;
    this.place(t.x[i],t.z[i],Math.atan2(t.tx[i],t.tz[i]));
  }
  step(dt, inp){
    const sh=Math.sin(this.h), ch=Math.cos(this.h);
    let u=this.vx*sh+this.vz*ch;          // forward
    let v=this.vx*ch-this.vz*sh;          // left
    const sp=Math.hypot(u,v);
    let thr=clamp(inp.throttle,0,1), brk=clamp(inp.brake,0,1);
    const off=Math.abs(this.d)>this.track.half+0.8;
    this.surface=off?1:0;
    const mu=(off?0.85:1.6)*this.gripMul;

    // gearbox
    if(this.shift>0) this.shift-=dt;
    if(this.gear>0 && u<1.2 && brk>0.3 && thr<0.1) this.gear=-1;
    else if(this.gear<0 && u>-1.2 && thr>0.3 && brk<0.1) this.gear=1;
    const reversing=this.gear<0;
    if(reversing){ const t=thr; thr=brk; brk=t; }
    const ratio=(reversing?3.0:GEARS[this.gear-1])*FINAL;
    const wheelRpm=Math.abs(u)/RW*ratio*9.549;
    let target=Math.max(IDLE,wheelRpm);
    if(this.gear===1||reversing) target=Math.max(target, IDLE+thr*3200);
    this.rpm+=(Math.min(target,REDLINE+150)-this.rpm)*Math.min(1,dt*18);
    if(!reversing && this.shift<=0){
      if(inp.manual){
        if(inp.up&&this.gear<6){this.gear++;this.shift=0.18;}
        if(inp.down&&this.gear>1&&wheelRpm*GEARS[this.gear-2]/GEARS[this.gear-1]<REDLINE+300){this.gear--;this.shift=0.18;}
      } else {
        if(wheelRpm>7100&&this.gear<6&&thr>0){this.gear++;this.shift=0.22;}
        else if(this.gear>1&&wheelRpm*GEARS[this.gear-2]/GEARS[this.gear-1]<(thr>0.5?6200:4600)){this.gear--;this.shift=0.15;}
      }
    }

    // steering: limited by the grip available at this speed, more while sliding
    const slide=sp>4?Math.abs(Math.atan2(v,Math.abs(u))):0;
    const maxS=Math.min(0.58, 0.115+L*(mu*G+0.0019*sp*sp)/Math.max(sp*sp,1)+slide*0.8);
    const want=-clamp(inp.steer,-1,1)*maxS;
    this.steer+=clamp(want-this.steer,-3.2*dt,3.2*dt);
    const d=this.steer;

    // loads
    const df=2.1*u*u, shiftW=M*this.axS*HCG/L;
    const Fzf=Math.max(800, M*G*B/L - shiftW + df*0.47);
    const Fzr=Math.max(800, M*G*A/L + shiftW + df*0.53);

    // longitudinal
    let drive=0;
    if(this.shift<=0 && this.rpm<REDLINE) drive=thr*torque(this.rpm)*ratio*0.9/RW*this.power*(this.boost||1);
    if(reversing) drive=u>-9?-drive*0.45:0;
    const lim=mu*Fzr;
    this.spin=0;
    if(Math.abs(drive)>lim*0.82){               // traction control
      if(inp.tc===false){ this.spin=Math.min(1,Math.abs(drive)/lim-0.82); drive=Math.sign(drive)*lim*0.95; }
      else drive=Math.sign(drive)*lim*0.82;
    }
    const dirU=clamp(u*2,-1,1);
    let Fbf=-dirU*Math.min(brk*17000*0.62, mu*Fzf*0.97);   // ABS
    let Fbr=-dirU*Math.min(brk*17000*0.38, mu*Fzr*0.9);
    const hb=inp.handbrake&&sp>2;
    if(hb) Fbr=-dirU*lim*0.45;
    const Fxr=drive+Fbr, Fxf=Fbf;

    // lateral (friction circle)
    const au=Math.max(Math.abs(u),3);
    const af=Math.atan2(v+A*this.r,au)-d*(u<-0.5?-1:1);
    const ar=Math.atan2(v-B*this.r,au);
    const capF=Math.sqrt(Math.max((mu*Fzf)**2-Fxf*Fxf*0.6,(mu*Fzf*0.45)**2));
    let capR=Math.sqrt(Math.max((mu*Fzr)**2-Fxr*Fxr*0.55,(mu*Fzr*0.5)**2))*1.06;
    if(hb) capR*=0.38;
    if(this.spin>0) capR*=1-0.5*this.spin;
    const Fyf=-tyre(af)*capF, Fyr=-tyre(ar)*capR;

    const drag=0.40*(1-0.45*(this.draft||0))*u*Math.abs(u) + (off?0.09:0.013)*M*G*dirU*(off?Math.min(1,sp/8):1);
    const ax=(Fxr+Fxf*Math.cos(d)-Fyf*Math.sin(d)-drag)/M;
    const ay=(Fyf*Math.cos(d)+Fxf*Math.sin(d)+Fyr)/M;
    let rd=(A*(Fyf*Math.cos(d)+Fxf*Math.sin(d))-B*Fyr)/IZ;

    let nu=u+(ax+v*this.r)*dt, nv=v+(ay-u*this.r)*dt;
    this.r+=rd*dt;
    // stability help
    this.r*=1-dt*(hb?0.2:0.5+(slide>0.35?1.2:0));
    // kinematic blend at walking pace
    const k=clamp(1-sp/6,0,1);
    if(k>0){
      const rk=nu*Math.tan(d)/L;
      this.r+=(rk-this.r)*k*Math.min(1,dt*15);
      nv+=(rk*B-nv)*k*Math.min(1,dt*15);
    }
    if(brk>0.05 && u!==0 && Math.sign(nu)!==Math.sign(u) && thr<0.05) nu=0;
    if(thr<0.02 && Math.abs(nu)<0.3 && Math.abs(nv)<0.3 && !hb){ nu*=0.9; nv*=0.9; this.r*=0.9; }
    this.axS+=(ax-this.axS)*Math.min(1,dt*9);

    this.h+=this.r*dt;
    const s2=Math.sin(this.h), c2=Math.cos(this.h);
    this.vx=nu*s2+nv*c2; this.vz=nu*c2-nv*s2;
    this.x+=this.vx*dt; this.z+=this.vz*dt;
    this.throttle=thr; this.brake=reversing?thr*0:brk;
    this.slip=sp>6?clamp((Math.max(Math.abs(ar),Math.abs(af)*0.7)-0.11)*5+this.spin+(hb?0.4:0),0,1):this.spin;
    this.walls();
    this.progress();
  }
  walls(){
    const t=this.track, loc=t.locate(this.x,this.z,this.hint);
    const i=loc.i, nx=t.lx[i], nz=t.lz[i];
    const sh=Math.sin(this.h), ch=Math.cos(this.h);
    let pen=0, side=0, px=0, pz=0;
    for(const [f,l] of [[2.2,0.95],[2.2,-0.95],[-2.2,0.95],[-2.2,-0.95]]){
      const ox=sh*f+ch*l, oz=ch*f-sh*l;
      const d=loc.d+ox*nx+oz*nz;
      const p=Math.abs(d)-t.limit;
      if(p>pen){ pen=p; side=Math.sign(d); px=ox; pz=oz; }
    }
    if(pen>0){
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
    let dx=ax-bx, dz=az-bz; const dist=Math.hypot(dx,dz), min=2.0;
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
    }
  }
}
