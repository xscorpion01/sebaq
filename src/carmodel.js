import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTex } from './util.js';

// side profile (x = length, y = height) extruded across the width
function profile(pts,width,bevel){
  const s=new THREE.Shape(); s.moveTo(pts[0][0],pts[0][1]);
  for(let i=1;i<pts.length;i++){ const p=pts[i]; if(p.length===4) s.quadraticCurveTo(...p.slice(0,2),...p.slice(2)); else s.lineTo(...p); }
  const g=new THREE.ExtrudeGeometry(s,{depth:width-2*bevel,bevelEnabled:true,bevelSize:bevel,bevelThickness:bevel,bevelSegments:3,curveSegments:10});
  g.translate(0,0,-(width-2*bevel)/2); g.rotateY(-Math.PI/2); return g;   // +x of profile -> +z (front)
}
// pinch the sides towards the roof / nose for a less boxy shape
function taper(g,fn){ const p=g.attributes.position; for(let i=0;i<p.count;i++) p.setX(i,p.getX(i)*fn(p.getY(i),p.getZ(i))); g.computeVertexNormals(); return g; }
const box=(w,h,d,x,y,z)=>new THREE.BoxGeometry(w,h,d).translate(x,y,z);
const flat=g=>{ const n=g.index?g.toNonIndexed():g; n.deleteAttribute('uv'); return n; };
const merge=l=>mergeGeometries(l.map(flat));

let shared;
function parts(){
  if(shared) return shared;
  const body=taper(profile([[-2.2,0.35],[-2.26,0.72],[-2.15,0.93],[-1.3,0.98],[0.2,0.93],[1.0,0.88],[1.7,0.82,2.1,0.66],[2.3,0.5,2.24,0.34],[1.95,0.24],[-1.95,0.24]],1.92,0.11),
    (y,z)=>1-Math.max(0,Math.abs(z)-1.5)*0.14-Math.max(0,y-0.8)*0.22);
  const glass=taper(profile([[-1.35,0.94],[-0.75,1.32,-0.3,1.33],[0.3,1.33],[1.0,0.9]],1.62,0.05),y=>1-Math.max(0,y-0.95)*0.5);
  const roof=taper(profile([[-0.82,1.29],[-0.35,1.385],[0.3,1.375],[0.46,1.29]],1.3,0.04),y=>1-Math.max(0,y-1.3)*0.4);
  const paint=merge([body,roof, box(1.78,0.05,0.36,0,1.14,-2.02),
    box(0.22,0.1,0.14,0.98,1.02,0.72), box(0.22,0.1,0.14,-0.98,1.02,0.72)]);
  const trim=merge([box(1.95,0.14,0.4,0,0.26,2.07), box(1.95,0.2,0.3,0,0.33,-2.12), box(2.02,0.14,2.0,0,0.27,0),
    box(0.07,0.2,0.2,0.6,1.02,-2.02), box(0.07,0.2,0.2,-0.6,1.02,-2.02), box(1.1,0.2,0.06,0,0.5,2.3), box(1.5,0.22,0.06,0,0.45,-2.36), ...[-0.45,-0.15,0.15,0.45].map(x=>box(0.04,0.16,0.25,x,0.27,-2.28)),
    ...[0.68,-0.68].map(x=>new THREE.CylinderGeometry(0.09,0.09,0.2,12).rotateX(Math.PI/2).translate(x,0.42,-2.34)),
    ...[1,-1].flatMap(x=>[1.38,-1.38].map(z=>new THREE.CylinderGeometry(0.46,0.46,0.06,20,1,false,0,Math.PI).rotateX(Math.PI/2).rotateY(Math.PI/2).rotateX(0).translate(x*0.945,0.36,z)))]);
  const head=merge([box(0.45,0.09,0.08,0.62,0.66,2.2), box(0.45,0.09,0.08,-0.62,0.66,2.2)]);
  const tail=merge([box(0.62,0.09,0.06,0.55,0.8,-2.32), box(0.62,0.09,0.06,-0.55,0.8,-2.32), box(0.5,0.03,0.05,0,0.8,-2.32)]);
  const tyre=new THREE.LatheGeometry([[0.23,-0.15],[0.31,-0.155],[0.35,-0.11],[0.355,0],[0.35,0.11],[0.31,0.155],[0.23,0.15]].map(p=>new THREE.Vector2(...p)),24).rotateZ(Math.PI/2);
  const spokes=[new THREE.TorusGeometry(0.235,0.022,6,24).rotateY(Math.PI/2).translate(0.13,0,0), new THREE.CylinderGeometry(0.06,0.06,0.06,10).rotateZ(Math.PI/2).translate(0.13,0,0)];
  for(let i=0;i<5;i++) spokes.push(box(0.035,0.23,0.055,0.13,0.115,0).rotateX(i*Math.PI*2/5));
  const rim=merge(spokes);
  const disc=new THREE.CylinderGeometry(0.2,0.2,0.04,18).rotateZ(Math.PI/2);
  const shadow=canvasTex(128,256,g=>{ g.filter='blur(12px)'; g.fillStyle='rgba(0,0,0,.75)'; g.fillRect(22,22,84,212); },false);
  const plate=canvasTex(128,48,(g,w,h)=>{ g.fillStyle='#f4f4f4'; g.fillRect(0,0,w,h); g.fillStyle='#3a9bdc'; g.fillRect(0,0,w,15); g.fillStyle='#111'; g.textAlign='center'; g.textBaseline='middle'; g.font='bold 12px sans-serif'; g.fillText('مصر  EGYPT',w/2,8); g.font='bold 23px sans-serif'; g.fillText('س ب ق ١٢٣',w/2,32); },false);
  const plateGeo=new THREE.PlaneGeometry(0.5,0.19).rotateY(Math.PI).translate(0,0.67,-2.385);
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
  let roll=0,pitch=0;
  return { group:g, tail,
    update(c,dt){
      g.position.set(c.x,0,c.z); g.rotation.y=c.h;
      const fwd=c.forward;
      for(const w of wheels){ w.spin.rotation.x+=fwd/0.355*dt; if(w.front) w.hub.rotation.y=c.steer; }
      const k=Math.min(1,dt*8);
      roll+=(THREE.MathUtils.clamp(-c.r*fwd*0.0025,-0.05,0.05)-roll)*k;   // body leans out of the corner
      pitch+=(THREE.MathUtils.clamp(-(c.axS||0)*0.0022,-0.03,0.035)-pitch)*k;
      body.rotation.set(pitch,0,-roll);
      tail.emissiveIntensity=c.brake>0.1?3.5:0.7;
    },
    dispose(){ for(const m of [paint,glass,trim,head,tail,rubber,alloy,iron,plateMat]) m.dispose(); } };
}
