import * as THREE from 'three';

export const TRACKS = [
  { id:'pyramids', name:'حلبة الأهرامات', en:'Pyramids Circuit', theme:'desert', width:15, runoff:7, scale:1.7,
    pts:[[0,0],[0,100],[0,200],[30,275],[120,305],[215,280],[240,200],[185,135],[195,60],[285,25],[335,-70],[290,-160],[180,-175],[80,-150],[15,-95]] },
  { id:'coast', name:'طريق الساحل', en:'Coast Road', theme:'coast', width:14, runoff:5, scale:1.8,
    pts:[[0,0],[0,120],[10,230],[70,300],[160,290],[190,215],[150,150],[170,80],[260,70],[330,130],[410,110],[420,20],[360,-50],[370,-140],[300,-200],[180,-180],[130,-110],[60,-140],[10,-100]] },
  { id:'cairo', name:'القاهرة بالليل', en:'Cairo by Night', theme:'night', width:13, runoff:2.5, scale:1.7,
    pts:[[0,0],[0,110],[0,200],[25,235],[80,240],[180,240],[220,215],[225,160],[255,130],[330,130],[360,100],[360,-40],[335,-75],[250,-80],[215,-105],[205,-170],[170,-200],[60,-200],[10,-170],[0,-100]] },
  { id:'luxor', name:'الأقصر وقت الشروق', en:'Luxor Sunrise', theme:'luxor', width:14, runoff:6, scale:1.7,
    pts:[[0,0],[0,90],[0,180],[0,262],[-18,312],[-70,335],[-130,322],[-168,282],[-163,232],[-128,207],[-120,170],[-148,140],[-205,128],[-250,92],[-258,30],[-232,-35],[-178,-62],[-135,-45],[-100,-70],[-95,-135],[-55,-172],[-8,-160],[6,-100]] },
];

export class Track {
  constructor(def){
    this.def=def; this.half=def.width/2; this.limit=this.half+def.runoff;
    const curve=new THREE.CatmullRomCurve3(def.pts.map(p=>new THREE.Vector3(p[0]*def.scale,0,p[1]*def.scale)),true,'centripetal');
    this.length=curve.getLength();
    const n=this.n=Math.round(this.length/2); this.ds=this.length/n;
    const pts=curve.getSpacedPoints(n); pts.pop();
    this.x=pts.map(p=>p.x); this.z=pts.map(p=>p.z);
    this.tx=[]; this.tz=[]; this.lx=[]; this.lz=[]; this.curv=[];
    for(let i=0;i<n;i++){
      const a=pts[(i-1+n)%n], b=pts[(i+1)%n];
      let dx=b.x-a.x, dz=b.z-a.z; const l=Math.hypot(dx,dz); dx/=l; dz/=l;
      this.tx[i]=dx; this.tz[i]=dz; this.lx[i]=dz; this.lz[i]=-dx;   // left normal
    }
    for(let i=0;i<n;i++){
      const j=(i+3)%n,k=(i-3+n)%n;
      let d=Math.atan2(this.tx[j],this.tz[j])-Math.atan2(this.tx[k],this.tz[k]);
      d=Math.atan2(Math.sin(d),Math.cos(d));
      this.curv[i]=d/(6*this.ds);                                     // + = left
    }
    this.racingLine();
    this.minX=Math.min(...this.x); this.maxX=Math.max(...this.x);
    this.minZ=Math.min(...this.z); this.maxZ=Math.max(...this.z);
  }
  // relax lateral offsets to minimise curvature (used by the AI)
  racingLine(){
    const n=this.n, off=new Float64Array(n), max=this.half-1.8, k=5;
    for(let it=0;it<500;it++){
      for(let i=0;i<n;i++){
        const a=(i-k+n)%n, b=(i+k)%n;
        const mx=(this.x[a]+this.lx[a]*off[a]+this.x[b]+this.lx[b]*off[b])/2;
        const mz=(this.z[a]+this.lz[a]*off[a]+this.z[b]+this.lz[b]*off[b])/2;
        const t=(mx-this.x[i])*this.lx[i]+(mz-this.z[i])*this.lz[i];
        off[i]=Math.max(-max,Math.min(max,off[i]+(t-off[i])*0.5));
      }
    }
    this.off=off;
    const rx=[],rz=[];
    for(let i=0;i<n;i++){ rx[i]=this.x[i]+this.lx[i]*off[i]; rz[i]=this.z[i]+this.lz[i]*off[i]; }
    this.rx=rx; this.rz=rz;
    const rc=[];
    for(let i=0;i<n;i++){
      const a=(i-4+n)%n,b=(i+4)%n;
      const h1=Math.atan2(rx[i]-rx[a],rz[i]-rz[a]), h2=Math.atan2(rx[b]-rx[i],rz[b]-rz[i]);
      const d=Math.atan2(Math.sin(h2-h1),Math.cos(h2-h1));
      rc[i]=Math.abs(d)/(4*this.ds);
    }
    this.rcurv=rc;
  }
  speedProfile(latG, brakeG){
    const n=this.n, v=[];
    for(let i=0;i<n;i++){
      // grip grows with speed because of downforce
      const a=latG*9.81, k=this.rcurv[i], denom=k-latG*0.00012;
      v[i]= denom>1e-4 ? Math.min(95,Math.sqrt(a/denom)) : 95;
    }
    for(let it=0;it<2;it++) for(let i=n-1;i>=0;i--){
      const nx=v[(i+1)%n];
      v[i]=Math.min(v[i],Math.sqrt(nx*nx+2*brakeG*9.81*this.ds));
    }
    return v;
  }
  // nearest sample; hint keeps the search local
  locate(x,z,hint){
    const n=this.n; let best=0,bd=1e18;
    const test=i=>{ const d=(this.x[i]-x)**2+(this.z[i]-z)**2; if(d<bd){bd=d;best=i;} };
    if(hint==null){ for(let i=0;i<n;i++) test(i); }
    else for(let k=-15;k<=15;k++) test((hint+k+n)%n);
    const dx=x-this.x[best], dz=z-this.z[best];
    const d=dx*this.lx[best]+dz*this.lz[best];
    let along=dx*this.tx[best]+dz*this.tz[best];
    along=Math.max(-this.ds,Math.min(this.ds,along));
    return { i:best, d, s:(best*this.ds+along+this.length)%this.length };
  }
  gridSlot(k){
    const back=10+k*6.5, side=(k%2?-1:1)*3;
    const i=(this.n-Math.round(back/this.ds))%this.n;
    return { x:this.x[i]+this.lx[i]*side, z:this.z[i]+this.lz[i]*side, h:Math.atan2(this.tx[i],this.tz[i]), i };
  }
}
