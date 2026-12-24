import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTex } from './util.js';

// smooth value along the car from a table of [z, ...values]
function sample(table,z){
  let i=0; while(i<table.length-2&&z>table[i+1][0]) i++;
  const p0=table[Math.max(0,i-1)], p1=table[i], p2=table[i+1], p3=table[Math.min(table.length-1,i+2)];
  const t=Math.max(0,Math.min(1,(z-p1[0])/(p2[0]-p1[0])));
  return p1.map((_,k)=>{ const m1=(p2[k]-p0[k])/2, m2=(p3[k]-p1[k])/2, t2=t*t, t3=t2*t;
    return (2*t3-3*t2+1)*p1[k]+(t3-2*t2+t)*m1+(-2*t3+3*t2)*p2[k]+(t3-t2)*m2; });
}
// skin a list of closed cross sections
function loft(rings){
  const n=rings[0].length, pos=[], idx=[];
  for(const r of rings) for(const p of r) pos.push(...p);
  for(let i=0;i<rings.length-1;i++) for(let j=0;j<n;j++){
    const a=i*n+j, b=i*n+(j+1)%n, c=a+n, d=b+n; idx.push(a,c,b, b,c,d);
  }
  for(const [ri,flip] of [[0,false],[rings.length-1,true]]){           // end caps
    const base=pos.length/3, r=rings[ri], mid=[0,0,0];
    for(const p of r){ pos.push(...p); for(let k=0;k<3;k++) mid[k]+=p[k]/n; }
    pos.push(...mid);
    for(let j=0;j<n;j++){ const a=base+j, b=base+(j+1)%n; flip?idx.push(base+n,b,a):idx.push(base+n,a,b); }
  }
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const mirrorRing=(half)=>[...half, ...half.slice(1,-1).reverse().map(([x,y,z])=>[-x,y,z])];
//           z     half width, deck, shoulder, sill
const HULL=[[-2.32,0.80,0.90,0.84,0.40],[-2.15,0.93,1.00,0.93,0.31],[-1.6,0.99,1.00,0.95,0.27],[-1.1,0.98,0.98,0.94,0.25],[-0.4,0.91,0.93,0.86,0.25],
  [0.4,0.91,0.91,0.84,0.25],[1.1,0.96,0.86,0.89,0.26],[1.6,0.97,0.79,0.86,0.27],[2.05,0.90,0.68,0.70,0.29],[2.33,0.72,0.55,0.52,0.36]];
function hull(){
  const rings=[];
  for(let i=0;i<=110;i++){
    const z=-2.32+4.65*i/110, [,w,top,sh,sill]=sample(HULL,z);
    const near=Math.min(Math.abs(z-1.38),Math.abs(z+1.38)), arch=near<0.45?0.355+Math.sqrt(0.45**2-near**2):0;
    const lift=y=>Math.max(y,arch);
    const curve=new THREE.CatmullRomCurve3([[0,top],[w*0.5,top-0.01],[w*0.8,sh+0.015],[w*0.96,sh-0.05],[w,(sh+sill)/2+0.05],[w*0.965,sill+0.08]].map(p=>new THREE.Vector3(p[0],p[1],0)),false,'centripetal');
    const half=curve.getPoints(16).map((p,k)=>[p.x, k>6?lift(p.y):p.y, z]);
    half.push([w*(arch?0.66:0.86),lift(sill),z],[0,sill,z]);
    rings.push(mirrorRing(half));
  }
  return loft(rings);
}
//             z    half width, roof height
const CABIN=[[-1.5,0.66,0.95],[-0.9,0.69,1.22],[-0.4,0.66,1.33],[0.2,0.65,1.33],[0.65,0.69,1.19],[1.2,0.73,0.87]];
function cabinRings(from,to,steps,ring){ return [...Array(steps+1)].map((_,i)=>{ const z=from+(to-from)*i/steps; return ring(z,...sample(CABIN,z).slice(1)); }); }
const glassShell=()=>loft(cabinRings(-1.5,1.2,40,(z,w,y)=>mirrorRing([[0,y,z],[w*0.55,y-0.012,z],[w*0.83,y-0.05,z],[w*0.95,y-0.12,z],[w*1.14,0.84,z],[0,0.82,z]])));
const roofPanel=()=>loft(cabinRings(-0.72,0.34,16,(z,w,y)=>mirrorRing([[0,y+0.012,z],[w*0.55,y,z],[w*0.8,y-0.035,z],[0,y-0.05,z]])));
const box=(w,h,d,x,y,z)=>new THREE.BoxGeometry(w,h,d).translate(x,y,z);
const flat=g=>{ const n=g.index?g.toNonIndexed():g; n.deleteAttribute('uv'); return n; };
const merge=l=>mergeGeometries(l.map(flat));

let shared;
function parts(){
  if(shared) return shared;
  const paint=merge([hull(),roofPanel(), box(1.8,0.045,0.34,0,1.17,-2.02),
    box(0.22,0.1,0.14,0.99,1.02,0.72), box(0.22,0.1,0.14,-0.99,1.02,0.72)]);
  const glass=glassShell();
  const trim=merge([box(1.95,0.14,0.4,0,0.26,2.07), box(1.95,0.2,0.3,0,0.33,-2.12), box(2.02,0.14,2.0,0,0.27,0),
    box(0.07,0.22,0.18,0.6,1.06,-2.02), box(0.07,0.22,0.18,-0.6,1.06,-2.02), box(0.6,0.12,0.05,0,0.43,2.335), box(1.5,0.22,0.06,0,0.45,-2.36), ...[-0.45,-0.15,0.15,0.45].map(x=>box(0.04,0.16,0.25,x,0.27,-2.28)),
    ...[0.68,-0.68].map(x=>new THREE.CylinderGeometry(0.09,0.09,0.2,12).rotateX(Math.PI/2).translate(x,0.42,-2.34))]);
  const head=merge([box(0.3,0.07,0.06,0.48,0.51,2.335), box(0.3,0.07,0.06,-0.48,0.51,2.335)]);
  const tail=merge([box(0.62,0.09,0.06,0.55,0.8,-2.335), box(0.62,0.09,0.06,-0.55,0.8,-2.335), box(0.5,0.03,0.05,0,0.8,-2.335)]);
  const tyre=new THREE.LatheGeometry([[0.23,-0.15],[0.31,-0.155],[0.35,-0.11],[0.355,0],[0.35,0.11],[0.31,0.155],[0.23,0.15]].map(p=>new THREE.Vector2(...p)),24).rotateZ(Math.PI/2);
  const spokes=[new THREE.TorusGeometry(0.235,0.022,6,24).rotateY(Math.PI/2).translate(0.13,0,0), new THREE.CylinderGeometry(0.06,0.06,0.06,10).rotateZ(Math.PI/2).translate(0.13,0,0)];
  for(let i=0;i<5;i++) spokes.push(box(0.035,0.23,0.055,0.13,0.115,0).rotateX(i*Math.PI*2/5));
  const rim=merge(spokes);
  const disc=new THREE.CylinderGeometry(0.2,0.2,0.04,18).rotateZ(Math.PI/2);
  const shadow=canvasTex(128,256,g=>{ g.filter='blur(12px)'; g.fillStyle='rgba(0,0,0,.75)'; g.fillRect(22,22,84,212); },false);
  const plate=canvasTex(128,48,(g,w,h)=>{ g.fillStyle='#f4f4f4'; g.fillRect(0,0,w,h); g.fillStyle='#3a9bdc'; g.fillRect(0,0,w,15); g.fillStyle='#111'; g.textAlign='center'; g.textBaseline='middle'; g.font='bold 12px sans-serif'; g.fillText('مصر  EGYPT',w/2,8); g.font='bold 23px sans-serif'; g.fillText('س ب ق ١٢٣',w/2,32); },false);
  const plateGeo=new THREE.PlaneGeometry(0.5,0.19).rotateY(Math.PI).translate(0,0.67,-2.375);
  return shared={paint,glass,trim,head,tail,tyre,rim,disc,shadow,plate,plateGeo};
}

export function buildCar(color,quality){
  const p=parts(), g=new THREE.Group(), body=new THREE.Group(); g.add(body);
  const paint=new THREE.MeshPhysicalMaterial({color,metalness:0.55,roughness:0.32,clearcoat:1,clearcoatRoughness:0.06});
  const glass=new THREE.MeshPhysicalMaterial({color:0x0a0f16,metalness:0.9,roughness:0.05});
  const trim=new THREE.MeshStandardMaterial({color:0x121316,roughness:0.55,metalness:0.3});
  const head=new THREE.MeshStandardMaterial({color:0xffffff,emissive:0xfff2cc,emissiveIntensity:1.5});
  const tail=new THREE.MeshStandardMaterial({color:0x550000,emissive:0xff1a10,emissiveIntensity:0.7});
  const rubber=new THREE.MeshStandardMaterial({color:0x17171a,roughness:0.92});
  const alloy=new THREE.MeshStandardMaterial({color:0xcfd3da,metalness:0.95,roughness:0.22});
  const iron=new THREE.MeshStandardMaterial({color:0x6a6d74,metalness:0.8,roughness:0.45});
  const mesh=(geo,mat,parent=body)=>{ const m=new THREE.Mesh(geo,mat); m.castShadow=quality>0; parent.add(m); return m; };
  mesh(p.paint,paint); mesh(p.glass,glass); mesh(p.trim,trim); mesh(p.head,head); mesh(p.tail,tail);
  const plateMat=new THREE.MeshStandardMaterial({map:p.plate,roughness:0.5});
  mesh(p.plateGeo,plateMat);
  const wheels=[];
  for(const [x,z] of [[0.86,1.38],[-0.86,1.38],[0.86,-1.38],[-0.86,-1.38]]){
    const hub=new THREE.Group(), spin=new THREE.Group(); hub.position.set(x,0.355,z); hub.add(spin); g.add(hub);
    mesh(p.tyre,rubber,spin); const rm=mesh(p.rim,alloy,spin), dc=mesh(p.disc,iron,spin);
    if(x<0){ rm.rotation.y=Math.PI; }
    dc.castShadow=rm.castShadow=false; wheels.push({hub,spin,front:z>0});
  }
  const sh=new THREE.Mesh(new THREE.PlaneGeometry(2.7,5.3).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({map:p.shadow,transparent:true,depthWrite:false}));
  sh.position.y=0.03; g.add(sh);
  return { group:g, tail,
    update(c,dt){
      g.position.set(c.x,0,c.z); g.rotation.y=c.h;
      const fwd=c.forward;
      wheels.forEach((w,i)=>{ w.spin.rotation.x+=(c.mine&&c.omega?c.omega[[0,1,2,3][i]]:fwd/0.355)*dt; if(w.front) w.hub.rotation.y=c.steer; });
      body.rotation.set(c.mine?c.pitch:0,0,c.mine?-c.roll:0);      // suspension
      tail.emissiveIntensity=c.brake>0.1?3.5:0.7;
    },
    dispose(){ for(const m of [paint,glass,trim,head,tail,rubber,alloy,iron,plateMat]) m.dispose(); } };
}
