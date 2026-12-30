// Luxor at sunrise: avenue of sphinxes, temple columns, the pylon gate, obelisks, feluccas on the Nile and balloons overhead
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng, canvasTex } from './util.js';

// one carved sign, roughly 18 px square
function glyph(g,r,x,y){
  const kind=r()*8|0;
  g.beginPath();
  if(kind===0){ g.arc(x+9,y+9,7,0,7); g.stroke(); g.beginPath(); g.arc(x+9,y+9,2,0,7); g.fill(); }        // sun
  else if(kind===1){ g.ellipse(x+9,y+9,9,4.5,0,0,7); g.stroke(); g.beginPath(); g.arc(x+9,y+9,2.6,0,7); g.fill(); g.beginPath(); g.moveTo(x+9,y+13); g.lineTo(x+6,y+19); g.stroke(); }  // eye
  else if(kind===2){ g.moveTo(x+1,y+17); g.lineTo(x+7,y+10); g.quadraticCurveTo(x+6,y+2,x+12,y+2); g.lineTo(x+17,y+5); g.lineTo(x+12,y+7); g.quadraticCurveTo(x+17,y+14,x+9,y+14); g.lineTo(x+9,y+18); g.stroke(); }  // bird
  else if(kind===3){ for(const dy of [5,11]){ g.moveTo(x,y+dy); for(let k=1;k<=6;k++) g.lineTo(x+k*3,y+dy+(k%2?-3:0)); } g.stroke(); }   // water
  else if(kind===4){ g.ellipse(x+9,y+5,4,4.5,0,0,7); g.moveTo(x+9,y+9); g.lineTo(x+9,y+19); g.moveTo(x+3,y+12); g.lineTo(x+15,y+12); g.stroke(); }  // ankh
  else if(kind===5){ g.moveTo(x+6,y+19); g.lineTo(x+9,y+1); g.quadraticCurveTo(x+17,y+4,x+12,y+10); g.stroke(); }   // reed
  else if(kind===6){ g.fillRect(x+2,y+3,14,5); g.strokeRect(x+4,y+11,10,7); }
  else { g.moveTo(x+1,y+14); g.bezierCurveTo(x+6,y+4,x+10,y+20,x+17,y+8); g.stroke(); }                        // serpent
}
export const carved=(bands,seed=42)=>canvasTex(256,512,(g,w,h)=>{
  const r=rng(seed);
  g.fillStyle='#cfaa78'; g.fillRect(0,0,w,h);
  for(let i=0;i<6000;i++){ g.fillStyle=r()<0.5?`rgba(120,80,40,${r()*0.18})`:`rgba(255,236,200,${r()*0.16})`; g.fillRect(r()*w,r()*h,1+r()*5,1+r()*3); }
  g.strokeStyle='rgba(98,62,30,.8)'; g.fillStyle='rgba(98,62,30,.72)'; g.lineWidth=2.2;
  for(let x=12;x<w-20;x+=36){ for(let y=78;y<h-90;y+=24) if(r()<0.88) glyph(g,r,x,y); g.fillRect(x-7,70,2,h-150); }
  if(bands) for(const [y,colour] of [[34,'#1d7c80'],[52,'#c4902f'],[h-66,'#a53f26'],[h-44,'#1d7c80']]){ g.fillStyle=colour; g.fillRect(0,y,w,13); g.fillStyle='rgba(60,30,10,.5)'; g.fillRect(0,y+13,w,3); for(let x=4;x<w;x+=16){ g.fillStyle='rgba(255,230,170,.55)'; g.fillRect(x,y+3,7,7); } }
  for(let y=0;y<h;y+=64){ g.fillStyle='rgba(70,42,20,.28)'; g.fillRect(0,y,w,2); }
});

// a ram-less sphinx resting on its plinth, facing +z
function sphinxGeometry(){
  const box=(w,h,d,x,y,z)=>new THREE.BoxGeometry(w,h,d).translate(x,y,z);
  return mergeGeometries([
    box(1.7,0.9,4.0,0,0.45,0), box(1.9,0.16,4.2,0,0.98,0),
    box(0.98,0.8,2.1,0,1.46,-0.3), box(0.9,1.05,0.62,0,1.62,0.62),
    box(0.28,0.25,1.45,0.31,1.18,1.2), box(0.28,0.25,1.45,-0.31,1.18,1.2),
    new THREE.SphereGeometry(0.62,12,8).scale(0.95,0.95,1.15).translate(0,1.5,-1.15),
    new THREE.SphereGeometry(0.29,12,10).scale(1,1.18,0.9).translate(0,2.4,0.92),
    new THREE.CylinderGeometry(0.52,0.98,1.05,4,1).rotateY(Math.PI/4).scale(1,1,0.72).translate(0,2.3,0.64),       // the striped headcloth
    box(0.2,0.7,0.14,0.34,1.92,0.98), box(0.2,0.7,0.14,-0.34,1.92,0.98),
    box(0.13,0.36,0.13,0,1.96,1.14), box(0.08,0.2,0.1,0,2.86,1.0),
  ]);
}
// papyrus column with an open capital, 11.3 m tall
function columnGeometry(){
  const profile=[[0.01,0],[1.5,0],[1.5,0.55],[1.04,0.62],[1.28,2.0],[1.18,6.6],[0.98,8.6],[1.1,8.9],[1.78,10.2],[1.82,10.55],[0.01,10.55]].map(([x,y])=>new THREE.Vector2(x,y));
  const g=new THREE.LatheGeometry(profile,18), p=g.attributes.position, uv=g.attributes.uv;
  for(let i=0;i<p.count;i++) uv.setXY(i,uv.getX(i)*2,p.getY(i)/10.55);
  return mergeGeometries([g,new THREE.BoxGeometry(2.3,0.75,2.3).translate(0,10.92,0)]);
}
// a block that narrows as it rises (pylon towers, obelisk shafts)
function tapered(w,h,d,sx,sz=sx){
  const g=new THREE.BoxGeometry(w,h,d).translate(0,h/2,0), p=g.attributes.position;
  for(let i=0;i<p.count;i++) if(p.getY(i)>h/2){ p.setX(i,p.getX(i)*sx); p.setZ(i,p.getZ(i)*sz); }
  g.computeVertexNormals(); return g;
}
// felucca: pointed hull, mast with its long yard, and a bellied lateen sail
function boatGeometry(){
  const hull=new THREE.BoxGeometry(2.8,1.1,10,1,1,10), p=hull.attributes.position;
  for(let i=0;i<p.count;i++){ const t=p.getZ(i)/5; p.setX(i,p.getX(i)*Math.sqrt(Math.max(0.01,1-t*t*0.97))*(p.getY(i)<0?0.55:1)); p.setY(i,p.getY(i)+t*t*0.75); }
  hull.computeVertexNormals();
  const A=new THREE.Vector3(0,2.3,3.9), B=new THREE.Vector3(0,12.4,-1.4), C=new THREE.Vector3(0,2.1,-4.1);
  const spar=(a,b,radius)=>{ const d=b.clone().sub(a), g=new THREE.CylinderGeometry(radius*0.6,radius,d.length(),6); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),d.clone().normalize())); g.translate((a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2); return g; };
  const rig=mergeGeometries([spar(new THREE.Vector3(0,0.3,0.6),new THREE.Vector3(0,9.6,0.6),0.13),spar(A,B,0.09),spar(new THREE.Vector3(0,2.0,0.6),C,0.08)]);
  const n=8, pos=[], idx=[], at=[];
  for(let i=0;i<=n;i++){ at[i]=[]; for(let j=0;i+j<=n;j++){
    const b=i/n, c=j/n, a=1-b-c, v=A.clone().multiplyScalar(a).addScaledVector(B,b).addScaledVector(C,c);
    at[i][j]=pos.length/3; pos.push(v.x+a*b*c*27*1.1+b*c*1.4, v.y, v.z);
  } }
  for(let i=0;i<n;i++) for(let j=0;i+j<n;j++){ idx.push(at[i][j],at[i+1][j],at[i][j+1]); if(i+j<n-1) idx.push(at[i+1][j],at[i+1][j+1],at[i][j+1]); }
  const sail=new THREE.BufferGeometry(); sail.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); sail.setIndex(idx); sail.computeVertexNormals();
  return { hull, rig, sail };
}
const gores=(a,b,c)=>canvasTex(256,128,(g,w,h)=>{
  for(let i=0;i<16;i++){ g.fillStyle=i%2?a:b; g.fillRect(i*16,0,16,h); g.fillStyle='rgba(0,0,0,.16)'; g.fillRect(i*16,0,1.5,h); }
  g.fillStyle=c; g.fillRect(0,h*0.5,w,h*0.13); g.fillRect(0,h*0.9,w,h*0.1);
},false);

export function buildLuxor({scene,track,inst,std,free,scatter,palms,tufts,rocks,dist,height,facing,bank,quality,storm=false}){
  const r=rng(2024), keep=[], animated=[];
  const at=(i,o)=>({x:track.x[i]+track.lx[i]*o,z:track.z[i]+track.lz[i]*o});
  const heading=i=>Math.atan2(track.tx[i],track.tz[i]);
  const open=p=>p.x<bank-8;                                          // on land

  const sandstone=std({map:canvasTex(256,256,(g,w,h)=>{ const q=rng(4); g.fillStyle='#c9a373'; g.fillRect(0,0,w,h); for(let i=0;i<5000;i++){ g.fillStyle=q()<0.5?`rgba(100,66,30,${q()*0.22})`:`rgba(255,232,190,${q()*0.2})`; g.fillRect(q()*w,q()*h,1+q()*4,1+q()*3); } }),roughness:0.92,flatShading:true});
  const wall=std({map:carved(false,7),roughness:0.92}), painted=std({map:carved(true,11),roughness:0.85});
  const frieze=std({map:carved(true,13),roughness:0.85}); frieze.map.repeat.set(8,0.3);            // the long face of the lintel
  const needle=std({map:carved(false,5),roughness:0.8}); needle.map.repeat.set(0.16,1); needle.map.offset.set(0.42,0);   // one column of signs per face
  const gold=std({color:0xf0bd55,metalness:1,roughness:0.24,emissive:0x2a1a02});
  const timber=std({color:0x4a3322,roughness:0.85});

  /* ---- avenue of sphinxes along the long straight ---- */
  const sphinxes=[];
  for(let i=46;i<=170;i+=7) for(const s of [1,-1]){ const p=at(i,s*(track.limit+3.6)); if(open(p)) sphinxes.push({...p,a:facing(i,s),s:1.12}); }
  inst(sphinxGeometry(),sandstone,sphinxes,quality>0); keep.push(...sphinxes);

  /* ---- the pylon: two sloping towers and a lintel over the road ---- */
  {
    const i=188%track.n, gate=new THREE.Group(), c=at(i,0); gate.position.set(c.x,0,c.z); gate.rotation.y=heading(i); scene.add(gate);
    const near=track.limit+2.4, wide=11.5, tall=19, deep=6.5;
    const part=(geo,mat,x,y,z)=>{ const m=new THREE.Mesh(geo,mat); m.position.set(x,y,z); m.castShadow=quality>0; m.receiveShadow=true; gate.add(m); return m; };
    for(const s of [1,-1]){
      const x=s*(near+wide/2);
      part(tapered(wide,tall,deep,0.84,0.66),wall,x,0,0);
      part(tapered(wide*0.9,1.1,deep*0.78,1.08),painted,x,tall,0);                // flared cornice
      for(const dx of [-2.4,2.4]) for(const face of [-1,1]){
        part(new THREE.CylinderGeometry(0.11,0.16,tall+5,6),timber,x+dx,(tall+5)/2,face*(deep/2+0.25));
        const flag=part(new THREE.PlaneGeometry(2.6,0.85).translate(1.3,0,0),std({color:dx*s<0?0xb3261e:0xf2ead8,roughness:0.8,side:THREE.DoubleSide,emissive:0x1a0806}),x+dx,tall+4.4,face*(deep/2+0.25));
        flag.castShadow=false; animated.push(t=>{ flag.rotation.y=Math.sin(t*3.1+x+dx+face)*0.28-0.3; });
      }
      keep.push({...at(i,s*(near+3)),r:10},{...at(i,s*(near+9)),r:10});
    }
    part(new THREE.BoxGeometry(near*2+1.6,2.4,3.2),frieze,0,11.6,0);
    part(tapered(near*2+1.4,0.8,3.4,1.02,1.25),sandstone,0,12.8,0);
    // the winged sun over the gateway
    const wing=new THREE.Shape(); wing.moveTo(0.7,0.35); wing.quadraticCurveTo(4,1.15,7.6,0.75); wing.quadraticCurveTo(5,0.15,3.2,-0.25); wing.quadraticCurveTo(2,-0.6,0.7,-0.35);
    const feathers=new THREE.ShapeGeometry(wing,8), teal=std({color:0x1d8a86,metalness:0.6,roughness:0.35,side:THREE.DoubleSide}), edge=gold.clone(); edge.side=THREE.DoubleSide;
    for(const face of [-1,1]){
      part(new THREE.CylinderGeometry(0.85,0.85,0.22,28).rotateX(Math.PI/2),gold,0,11.6,face*1.72);
      for(const s of [1,-1]){ const m=part(feathers,teal,0,11.6,face*1.68); m.scale.x=s; m.castShadow=false;
        const trim=part(feathers,edge,0,11.95,face*1.7); trim.scale.set(s*0.82,0.42,1); trim.castShadow=false; }
    }
  }

  /* ---- obelisks ---- */
  const shafts=[];
  for(const [i,s,o] of [[176,1,6],[176,-1,6],[300,1,9],[655,-1,9],[760,1,9],[1010,-1,8]]){
    const k=i%track.n, side=Math.abs(track.curv[k])>0.004?(track.curv[k]>0?-1:1):s, p=at(k,side*(track.limit+o));
    if(open(p)&&dist(p.x,p.z)>track.limit+3) shafts.push({...p,a:heading(k)});
  }
  inst(tapered(1.9,19,1.9,0.62),needle,shafts,quality>0);
  inst(new THREE.ConeGeometry(0.86,1.8,4).rotateY(Math.PI/4).translate(0,19.9,0),gold,shafts,false);
  inst(new THREE.BoxGeometry(3.2,1.5,3.2).translate(0,0.4,0),sandstone,shafts,false);
  keep.push(...shafts.map(p=>({...p,r:5})));

  /* ---- colonnades on the outside of two long bends ---- */
  const columns=[], beams=[];
  for(const [from,to] of [[262,400],[668,790]]){
    let turn=0; for(let i=from;i<to;i++) turn+=track.curv[i%track.n];
    const side=turn>0?-1:1;
    for(const off of [5.5,12]){
      let prev=null;
      for(let i=from;i<=to;i+=5){
        const p=at(i%track.n,side*(track.limit+off));
        if(!open(p)||dist(p.x,p.z)<track.limit+3.5){ prev=null; continue; }
        columns.push({...p,a:r()*6.28,s:1});
        if(prev){ const dx=p.x-prev.x, dz=p.z-prev.z, len=Math.hypot(dx,dz); if(len<16) beams.push({x:(p.x+prev.x)/2,z:(p.z+prev.z)/2,y:11.75,a:Math.atan2(dx,dz),sx:1.7,sy:0.95,sz:len+1.6}); }
        prev=p;
      }
    }
  }
  inst(columnGeometry(),painted,columns,quality>0);
  inst(new THREE.BoxGeometry(1,1,1),sandstone,beams,quality>1);
  keep.push(...columns);

  /* ---- mud-brick villages to the west ---- */
  const mud=canvasTex(128,128,(g,w,h)=>{ const q=rng(5); g.fillStyle='#d9c3a0'; g.fillRect(0,0,w,h); for(let i=0;i<900;i++){ g.fillStyle=`rgba(90,60,30,${q()*0.18})`; g.fillRect(q()*w,q()*h,2+q()*4,1+q()*3); } g.fillStyle='#4a3020'; for(const x of [18,56,94]) g.fillRect(x,40,16,22); g.fillStyle='#2a6a78'; g.fillRect(52,86,24,42); g.fillStyle='rgba(60,35,15,.5)'; g.fillRect(0,0,w,9); });
  const homes=[[],[],[]];
  for(const [cx,cz] of [[track.minX-150,track.maxZ-60],[track.minX-190,(track.minZ+track.maxZ)/2-40],[track.minX-60,track.minZ-170],[(track.minX+bank)/2-140,track.maxZ+190]])
    for(let k=0;k<22;k++){ const x=cx+(r()-0.5)*150, z=cz+(r()-0.5)*130; if(dist(x,z)<track.limit+40) continue; homes[k%3].push({x,z,y:height(x,z)-0.3,a:(r()*4|0)*1.571+0.2,sx:6+r()*7,sy:3.2+r()*3.8,sz:6+r()*6}); }
  const cube=new THREE.BoxGeometry(1,1,1).translate(0,0.5,0);
  ['#ffffff','#e8b890','#cfe0e0'].forEach((tint,k)=>inst(cube,std({map:mud,color:tint,roughness:0.95}),homes[k],false));

  /* ---- greenery: along the Nile, round the fields, on the far bank ---- */
  const many=quality>1?1:0.5;
  const along=(n,x0,x1,level=height)=>Array.from({length:n*many|0},()=>{ const x=x0+r()*(x1-x0), z=track.minZ-420+r()*(track.maxZ-track.minZ+840); return {x,z,y:level(x,z),a:r()*6.28,s:0.8+r()*0.55}; });
  const clearOf=list=>free(list).filter(p=>keep.every(k=>Math.hypot(k.x-p.x,k.z-p.z)>(k.r||5.5)));
  palms(clearOf(along(150,bank-17,bank-5).filter(p=>dist(p.x,p.z)>track.limit+5)));
  palms(clearOf(scatter(110*many|0,7,120)));
  palms(along(260,bank+334,bank+450,()=>0.1));
  tufts(clearOf(along(900,bank-70,bank-6).filter(p=>dist(p.x,p.z)>track.limit+3)),78,36,0.9);
  tufts(clearOf(scatter(700*many|0,2,60)),50,34,0.8);
  rocks(clearOf(scatter(130*many|0,9,190)).map(p=>({...p,s:p.s*(0.4+r())})),0xb08a62);

  /* ---- feluccas ---- */
  const boat=boatGeometry(), count=13;
  const fleet=[[boat.hull,std({color:0xf1ece0,roughness:0.6})],[boat.rig,timber],[boat.sail,std({color:0xfff6e6,roughness:0.75,side:THREE.DoubleSide,emissive:0x3a2a18})]].map(([geo,mat])=>{
    const m=new THREE.InstancedMesh(geo,mat,count); m.frustumCulled=false; scene.add(m); return m; });
  const low=track.minZ-300, span=track.maxZ-track.minZ+750;
  const sailors=Array.from({length:count},(_,k)=>({x:bank+34+(k%4)*52+r()*30, z:r()*span, v:(k%2?-1:1)*(0.8+r()*1.3), ph:r()*6.28, s:0.85+r()*0.5}));
  const dummy=new THREE.Object3D();
  animated.push(t=>{
    sailors.forEach((b,k)=>{
      dummy.position.set(b.x+Math.sin(t*0.05+b.ph)*3,-0.12+Math.sin(t*1.2+b.ph)*0.07,low+(((b.z+b.v*t)%span)+span)%span);
      dummy.rotation.set(0,(b.v>0?0:Math.PI)+Math.sin(b.ph)*0.35,Math.sin(t*0.9+b.ph)*0.03); dummy.scale.setScalar(b.s); dummy.updateMatrix();
      for(const m of fleet) m.setMatrixAt(k,dummy.matrix);
    });
    for(const m of fleet) m.instanceMatrix.needsUpdate=true;
  });

  /* ---- hot-air balloons ---- */
  if(!storm){                       // nobody flies a balloon in the rain
    const profile=[[0.9,0],[2.3,1.1],[5.3,4],[6.7,7.4],[6.4,11],[4.6,13.7],[2.2,15.1],[0.01,15.5]].map(([x,y])=>new THREE.Vector2(x,y));
    const envelope=new THREE.LatheGeometry(profile,24);
    const gondola=mergeGeometries([new THREE.BoxGeometry(1.8,1.3,1.8).translate(0,-3.6,0),...[[1,1],[1,-1],[-1,1],[-1,-1]].map(([a,b])=>new THREE.CylinderGeometry(0.035,0.035,3.3,4).rotateX(b*0.04).rotateZ(-a*0.04).translate(a*0.75,-1.45,b*0.75))]);
    const flame=std({color:0x000000,emissive:0xffa040,emissiveIntensity:4});
    const cx=(track.minX+bank)/2, cz=(track.minZ+track.maxZ)/2;
    // the first few hang where the long straight looks
    const spots=[[-70,62,track.maxZ+150],[95,104,track.maxZ+260],[-260,88,track.maxZ+90],[210,70,cz+120],[-480,130,cz+200],[-330,75,track.minZ-60],[150,150,track.minZ-260],[-120,170,cz-380],[320,120,track.maxZ+40]];
    const colours=[['#d8342a','#f6c544','#2356a8'],['#2356a8','#eee8da','#d8342a'],['#1f8a5b','#f08a24','#6d2f86']];
    const flights=colours.map((c,n)=>{
      const list=spots.filter((_,k)=>k%3===n);
      const skin=gores(...c), m=[new THREE.InstancedMesh(envelope,std({map:skin,roughness:0.65,emissive:0xffffff,emissiveMap:skin,emissiveIntensity:0.1,side:THREE.DoubleSide}),list.length),
        new THREE.InstancedMesh(gondola,timber,list.length), new THREE.InstancedMesh(new THREE.SphereGeometry(0.28,8,6).scale(1,1.8,1).translate(0,-0.9,0),flame,list.length)];
      for(const x of m){ x.frustumCulled=false; scene.add(x); }
      return { m, list:list.map(([x,y,z],k)=>({x:cx+x,y,z,ph:n*2.1+k*1.7,s:0.85+((n+k)%3)*0.18})) };
    });
    animated.push(t=>{
      for(const {m,list} of flights){
        list.forEach((b,k)=>{
          dummy.position.set(b.x+Math.sin(t*0.021+b.ph)*24, b.y+Math.sin(t*0.16+b.ph)*3.5, b.z+t*0.6*Math.sin(b.ph));
          dummy.rotation.set(0,t*0.03+b.ph,0); dummy.scale.setScalar(b.s); dummy.updateMatrix();
          for(const x of m) x.setMatrixAt(k,dummy.matrix);
        });
        for(const x of m) x.instanceMatrix.needsUpdate=true;
      }
      flame.emissiveIntensity=Math.sin(t*2.3)>0.4?5:0.6;       // the burners fire in bursts
    });
  }

  const animate=t=>{ for(const f of animated) f(t); };
  animate(0);
  return { animate };
}
