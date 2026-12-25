// Turns the Khronos "Car Concept" (CC BY 4.0) into two light game models.
// Removes logos, bakes transforms, groups moving parts, simplifies and compresses.
// usage: node tools/prepare-car.mjs path/to/CarConcept.glb
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { weld, simplify, quantize, reorder, prune, getBounds } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { writeFileSync } from 'node:fs';

await MeshoptSimplifier.ready; await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder,'meshopt.decoder':MeshoptDecoder});
const src=await io.read(process.argv[2]);
const OUT='src/assets/car/';
const SCALE=2.6/2.8, SHIFT=-0.134;                       // wheelbase and axle position of the physics

const REMOVE=/License|Emblem/;                             // logos / trademarks
const WHEEL=/^Wheel(Front|Rear)(L|R)$/;
function partOf(node){
  for(let n=node;n;n=n.getParentNode?.()){
    const name=n.getName();
    if(name==='InteriorSteeringCylinder') return 'steering';
    const m=name.match(WHEEL);
    if(m) return (/BrakePad/.test(node.getName())?'hub':'wheel')+m[1][0]+m[2];
  }
  return 'body';
}

// gather triangles per (part, material) in game space
function collect(skip){
  const groups=new Map();
  src.getRoot().listScenes()[0].traverse(node=>{
    const mesh=node.getMesh(); if(!mesh||REMOVE.test(node.getName())||skip(node)) return;
    const part=partOf(node), m=node.getWorldMatrix();
    const det=m[0]*(m[5]*m[10]-m[6]*m[9])-m[4]*(m[1]*m[10]-m[2]*m[9])+m[8]*(m[1]*m[6]-m[2]*m[5]);
    for(const prim of mesh.listPrimitives()){
      const mat=prim.getMaterial()?.getName()||'Plastic';
      const key=part+'|'+mat.replace(/ Carmine$/,'');
      let g=groups.get(key); if(!g) groups.set(key,g={part,mat:mat.replace(/ Carmine$/,''),pos:[],nor:[],uv0:[],uv1:[],idx:[]});
      const P=prim.getAttribute('POSITION'), N=prim.getAttribute('NORMAL'), A=prim.getAttribute('TEXCOORD_0'), B=prim.getAttribute('TEXCOORD_1');
      const base=g.pos.length/3, v=[0,0,0];
      for(let i=0;i<P.getCount();i++){
        P.getElement(i,v);
        const x=m[0]*v[0]+m[4]*v[1]+m[8]*v[2]+m[12], y=m[1]*v[0]+m[5]*v[1]+m[9]*v[2]+m[13], z=m[2]*v[0]+m[6]*v[1]+m[10]*v[2]+m[14];
        g.pos.push(x*SCALE,y*SCALE,z*SCALE+SHIFT);
        N.getElement(i,v);
        const nx=m[0]*v[0]+m[4]*v[1]+m[8]*v[2], ny=m[1]*v[0]+m[5]*v[1]+m[9]*v[2], nz=m[2]*v[0]+m[6]*v[1]+m[10]*v[2], l=Math.hypot(nx,ny,nz)||1;
        g.nor.push(nx/l,ny/l,nz/l);
        if(A){ const t=A.getElement(i,[0,0]); g.uv0.push(t[0],t[1]); } else g.uv0.push(0,0);
        if(B){ const t=B.getElement(i,[0,0]); g.uv1.push(t[0],t[1]); } else g.uv1.push(0,0);
      }
      const I=prim.getIndices(), count=I?I.getCount():P.getCount();
      for(let i=0;i<count;i+=3){
        const t=[0,1,2].map(k=>base+(I?I.getScalar(i+k):i+k));
        if(det<0) t.reverse();
        g.idx.push(...t);
      }
    }
  });
  return groups;
}

const pivots={};
src.getRoot().listScenes()[0].traverse(n=>{
  const m=n.getName().match(WHEEL); if(!m) return;
  const t=n.getWorldTranslation(), p=[t[0]*SCALE,t[1]*SCALE,t[2]*SCALE+SHIFT];
  pivots['wheel'+m[1][0]+m[2]]=p; pivots['hub'+m[1][0]+m[2]]=p;
});

// where the removed licence plate sat, so the game can mount its own
let plate=null;
src.getRoot().listScenes()[0].traverse(n=>{
  if(!/License/.test(n.getName())||!n.getMesh()) return;
  const b=getBounds(n), c=[0,1,2].map(k=>(b.min[k]+b.max[k])/2*SCALE);
  plate={center:[c[0],c[1],b.min[2]*SCALE+SHIFT], width:(b.max[0]-b.min[0])*SCALE, height:(b.max[1]-b.min[1])*SCALE};
});

// steering wheel: pivot = centre of the ring, axis = its plane normal (smallest principal axis)
function steeringFrame(g){
  const n=g.pos.length/3, c=[0,0,0];
  for(let i=0;i<n;i++) for(let k=0;k<3;k++) c[k]+=g.pos[i*3+k]/n;
  const C=[[0,0,0],[0,0,0],[0,0,0]];
  for(let i=0;i<n;i++) for(let a=0;a<3;a++) for(let b=0;b<3;b++) C[a][b]+=(g.pos[i*3+a]-c[a])*(g.pos[i*3+b]-c[b])/n;
  const tr=C[0][0]+C[1][1]+C[2][2]; let v=[0,0.3,1];
  for(let it=0;it<200;it++){ const w=[0,1,2].map(a=>tr*v[a]-(C[a][0]*v[0]+C[a][1]*v[1]+C[a][2]*v[2])), l=Math.hypot(...w); v=w.map(x=>x/l); }
  if(v[2]<0) v=v.map(x=>-x);
  return { c, axis:v };
}

async function build(name,skip,ratio,error){
  const groups=collect(skip);
  const doc=new Document(), buf=doc.createBuffer(), scene=doc.createScene();
  const mats=new Map(), nodes=new Map();
  let steer=null;
  const ring=[...groups.values()].filter(g=>g.part==='steering').sort((a,b)=>b.pos.length-a.pos.length)[0];
  if(ring){ steer=steeringFrame(ring); pivots.steering=steer.c; }
  for(const g of groups.values()){
    let node=nodes.get(g.part);
    if(!node){ node=doc.createNode(g.part).setMesh(doc.createMesh(g.part)); nodes.set(g.part,node); scene.addChild(node);
      if(pivots[g.part]) node.setTranslation(pivots[g.part]);
      node.setExtras({pivot:pivots[g.part]||[0,0,0],axis:g.part==='steering'?steer.axis:null,plate:g.part==='body'?plate:null}); }
    const p=pivots[g.part]||[0,0,0];
    const pos=new Float32Array(g.pos); for(let i=0;i<pos.length;i++) pos[i]-=p[i%3];
    if(!mats.has(g.mat)) mats.set(g.mat,doc.createMaterial(g.mat));
    const acc=(type,arr)=>doc.createAccessor().setType(type).setArray(arr).setBuffer(buf);
    node.getMesh().addPrimitive(doc.createPrimitive().setMaterial(mats.get(g.mat))
      .setAttribute('POSITION',acc('VEC3',pos)).setAttribute('NORMAL',acc('VEC3',new Float32Array(g.nor)))
      .setAttribute('TEXCOORD_0',acc('VEC2',new Float32Array(g.uv0))).setAttribute('TEXCOORD_1',acc('VEC2',new Float32Array(g.uv1)))
      .setIndices(acc('SCALAR',new Uint32Array(g.idx))));
  }
  await doc.transform(weld(), simplify({simplifier:MeshoptSimplifier,ratio,error}), prune({keepAttributes:true,keepLeaves:true}),
    reorder({encoder:MeshoptEncoder}), quantize({quantizePosition:14,quantizeNormal:8,quantizeTexcoord:12,pattern:/^(POSITION|NORMAL)$/}));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method:EXTMeshoptCompression.EncoderMethod.FILTER});
  const out=await io.writeBinary(doc);
  writeFileSync(OUT+name,out);
  let tris=0; for(const m of doc.getRoot().listMeshes()) for(const p of m.listPrimitives()) tris+=p.getIndices().getCount()/3;
  console.log(name,(out.length/1024|0)+' KB',tris+' tris', 'parts',[...nodes.keys()].join(','),'materials',[...mats.keys()].join(', '));
  return {pivots,steer};
}

await build('hero.glb', n=>false, 0.5, 0.0015);
const hidden=/Interior(Pedal|Floor|DashSides|Pillar|SteeringHandle|SteeringDashColumn)|InteriorDoor[LR]0[2-6]|Engine|BodyWindshieldWipers|HoodInterior|HoodUnder|RearPanels$/;
await build('lite.glb', n=>hidden.test(n.getName()), 0.07, 0.03);
console.log(pivots,plate);

// textures used by the game's own materials
const byName=Object.fromEntries(src.getRoot().listMaterials().map(m=>[m.getName(),m]));
const save=async(file,tex,size,q=82)=>{ const out=await sharp(tex.getImage()).resize(size,size,{fit:'inside',withoutEnlargement:true}).webp({quality:q}).toBuffer(); writeFileSync(OUT+file,out); console.log(file,(out.length/1024|0)+' KB'); };
await save('ao.webp',byName['Paint 1 Carmine'].getOcclusionTexture(),1024,80);
await save('flakes.webp',byName['Paint 1 Carmine'].getNormalTexture(),128,95);
await save('weave.webp',byName['Interior 1'].getNormalTexture(),64,95);
await save('tread.webp',byName['Tiretread'].getNormalTexture(),512,90);
await save('sidewall.webp',byName['Tireside'].getNormalTexture(),512,85);
await save('dash.webp',byName['Dashboard'].getEmissiveTexture(),512,90);
