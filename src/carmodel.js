// The playable car: a detailed model with a cockpit nearby, a light one far away.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import heroGlb from './assets/car/hero.glb';
import liteGlb from './assets/car/lite.glb';
import aoUrl from './assets/car/ao.webp';
import flakesUrl from './assets/car/flakes.webp';
import weaveUrl from './assets/car/weave.webp';
import treadUrl from './assets/car/tread.webp';
import sidewallUrl from './assets/car/sidewall.webp';
import dashUrl from './assets/car/dash.webp';
import { canvasTex } from './util.js';

let templates, shared, plate, steerAxis, dashImage;
const WHEELS=['FL','FR','RL','RR'];
const SHELL=new Set(['Paint 1','Paint 2','Plastic','Glass','Tiretread']);
// far away the small materials are folded together to save draw calls
const LITE={'Interior 1':'Plastic','Interior 2':'Plastic','Panel Sides':'Plastic',Floormat:'Plastic',Dashboard:'Plastic',Hardware:'Plastic',Mechanical:'Plastic',Tireside:'Tiretread',Rim1:'Plastic',Disc:'Rim2',Signallight:'Plastic',Mirror:'Paint 2'};

const image=url=>new Promise((res,rej)=>{ const i=new Image(); i.onload=()=>res(i); i.onerror=rej; i.src=url; });
async function texture(url,{repeat=[1,1],offset=[0,0],srgb=false,channel=0}={}){
  const t=new THREE.Texture(await image(url)); t.flipY=false; t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=8;
  t.repeat.set(...repeat); t.offset.set(...offset); t.channel=channel; if(srgb) t.colorSpace=THREE.SRGBColorSpace; t.needsUpdate=true; return t;
}

async function parts(glb,remap){
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const gltf=await loader.parseAsync(glb.slice().buffer,'');
  gltf.scene.updateMatrixWorld(true);
  const out={};
  for(const node of gltf.scene.children){
    const {pivot,axis,plate:p}=node.userData; if(p) plate=p; if(axis) steerAxis=new THREE.Vector3(...axis).normalize();
    const byMat={};
    node.traverse(o=>{ if(!o.isMesh) return;
      const g=new THREE.BufferGeometry();
      for(const [name,a] of Object.entries(o.geometry.attributes)){          // undo quantisation
        const f=new Float32Array(a.count*a.itemSize);
        for(let i=0;i<a.count;i++){ f[i*a.itemSize]=a.getX(i); f[i*a.itemSize+1]=a.getY(i); if(a.itemSize>2) f[i*a.itemSize+2]=a.getZ(i); }
        g.setAttribute(name,new THREE.BufferAttribute(f,a.itemSize));
      }
      g.setIndex(o.geometry.index); g.applyMatrix4(o.matrixWorld); g.translate(-pivot[0],-pivot[1],-pivot[2]);
      let mat=o.material.name; if(remap) mat=remap[mat]||mat;
      (byMat[mat]??=[]).push(g);
    });
    out[node.name]={pivot, meshes:Object.entries(byMat).map(([mat,list])=>({mat,geo:list.length>1?mergeGeometries(list):list[0]}))};
  }
  return out;
}

export async function loadCarAssets(){
  const [ao,flakes,weave,tread,sidewall]=await Promise.all([
    texture(aoUrl,{channel:1}), texture(flakesUrl,{repeat:[30,30]}), texture(weaveUrl,{repeat:[100,200]}),
    texture(treadUrl,{repeat:[1,4],offset:[0,1.5]}), texture(sidewallUrl)]);
  dashImage=await image(dashUrl);
  templates={ hero:await parts(heroGlb), lite:await parts(liteGlb,LITE) };
  const std=o=>new THREE.MeshStandardMaterial({aoMap:ao,...o});
  const n=(map,s)=>({normalMap:map,normalScale:new THREE.Vector2(s,s)});
  shared={ ao, flakes, weave,
    Glass:new THREE.MeshStandardMaterial({color:0x0b141c,metalness:0.9,roughness:0.03,transparent:true,opacity:0.72,depthWrite:false,envMapIntensity:1.8}),
    'Paint 2':new THREE.MeshPhysicalMaterial({color:0x0a0a0c,metalness:0.6,roughness:0.32,clearcoat:1,clearcoatRoughness:0.05,aoMap:ao}),
    Plastic:std({color:0x0b0b0d,roughness:0.62,metalness:0.1}),
    Mechanical:std({color:0x101012,roughness:0.6,metalness:0.8}),
    'Interior 1':std({color:0x1c1d22,emissive:0x0b0c0f,roughness:0.55,...n(weave,0.4)}),
    'Interior 2':std({color:0x22232a,emissive:0x0c0c10,roughness:0.5,...n(weave,0.4)}),
    'Panel Sides':std({color:0x18191e,emissive:0x08090b,roughness:0.45}),
    Floormat:std({color:0x101012,emissive:0x050506,roughness:0.95}),
    Hardware:std({color:0x55575c,metalness:1,roughness:0.42}),
    Mirror:std({color:0xffffff,metalness:1,roughness:0.02}),
    Signallight:std({color:0x2a1000,emissive:0xff7a00,emissiveIntensity:0.15}),
    Headlight:std({color:0x111111,emissive:0xfff3d6,emissiveIntensity:5}),
    Brake:std({color:0xb00d0d,metalness:0.8,roughness:0.28}),
    Disc:std({color:0x8b8e94,metalness:1,roughness:0.45}),
    Tireside:std({color:0x111113,roughness:0.78,...n(sidewall,1)}),
    Tiretread:std({color:0x0b0b0c,roughness:0.86,...n(tread,1)}),
    Rim1:std({color:0x50545c,metalness:0.95,roughness:0.3}),
    Rim2:std({color:0xb8bcc4,metalness:1,roughness:0.22}),
    shadow:new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,map:canvasTex(128,256,g=>{ g.filter='blur(11px)'; g.fillStyle='rgba(0,0,0,.82)'; g.beginPath(); g.roundRect(24,20,80,216,28); g.fill(); },false)}),
    shadowGeo:new THREE.PlaneGeometry(2.75,5.0).rotateX(-Math.PI/2),
    plateMat:new THREE.MeshStandardMaterial({roughness:0.45,map:canvasTex(256,96,(g,w,h)=>{ g.fillStyle='#f4f4f4'; g.fillRect(0,0,w,h); g.fillStyle='#3a9bdc'; g.fillRect(0,0,w,30); g.fillStyle='#111'; g.textAlign='center'; g.textBaseline='middle'; g.font='bold 22px sans-serif'; g.fillText('مصر  EGYPT',w/2,16); g.font='bold 46px sans-serif'; g.fillText('س ب ق ١٢٣',w/2,64); },false)}),
  };
}

// digital instrument panel drawn over the model's dashboard artwork
function dashboard(){
  const cv=document.createElement('canvas'); cv.width=512; cv.height=128;
  const g=cv.getContext('2d'), tex=new THREE.CanvasTexture(cv);
  tex.flipY=false; tex.colorSpace=THREE.SRGBColorSpace;
  let last='';
  const draw=(kmh,gear,rpm)=>{
    const key=kmh+'|'+gear+'|'+Math.round(rpm*16); if(key===last) return; last=key;
    g.fillStyle='#000'; g.fillRect(0,0,512,128); g.drawImage(dashImage,0,0,512,128);
    g.fillStyle='#000'; g.fillRect(84,10,150,100); g.fillRect(250,16,110,92);
    for(let i=0;i<14;i++){ g.fillStyle=i/14<rpm?(i>10?'#fff':'#ddd'):'#222'; g.fillRect(90+i*10,100-i*5,7,8+i*5); }
    g.fillStyle='#fff'; g.textAlign='center'; g.font='bold 58px sans-serif'; g.fillText(kmh,304,80);
    g.font='bold 34px sans-serif'; g.fillText(gear,222,46);
    tex.needsUpdate=true;
  };
  draw(0,1,0.1);
  return { tex, draw };
}

export function buildCar(color,quality,{interior=true,near=quality>2?45:24}={}){
  const g=new THREE.Group(), body=new THREE.Group(); g.add(body);
  const c=new THREE.Color(color);
  const own={
    'Paint 1':new THREE.MeshPhysicalMaterial({color:c,metalness:0.62,roughness:0.3,clearcoat:1,clearcoatRoughness:0.025,normalMap:shared.flakes,normalScale:new THREE.Vector2(0.12,0.12),aoMap:shared.ao}),
    'Interior 3':new THREE.MeshStandardMaterial({color:c.clone().multiplyScalar(0.45),emissive:c.clone().multiplyScalar(0.04),roughness:0.5,normalMap:shared.weave,aoMap:shared.ao}),
    Brakelight:new THREE.MeshStandardMaterial({color:0x200000,emissive:0xff1206,emissiveIntensity:1.2}),
  };
  const dash=interior?dashboard():null;
  own.Dashboard=new THREE.MeshStandardMaterial({color:0x000000,roughness:0.3,emissive:0xff8a2a,emissiveMap:dash?.tex||null,emissiveIntensity:dash?2.2:0});
  // the driver's own cabin lights itself from its baked shading, or it is a black hole in cockpit view
  const cabin=[];
  if(interior===true){
    const lit=(name,m,colour,glow)=>{ m.color.set(colour); m.emissive.set(glow); m.emissiveMap=shared.ao; m.emissiveIntensity=0.1; own[name]=m; cabin.push(m); };
    // dark leather with only a trace of the paint colour: colours mix in linear light, where a few percent of
    // red is already several times brighter than the leather and turns whole panels into red patches
    const leather=new THREE.Color(0x222228).lerp(c,0.008);
    lit('Interior 3',own['Interior 3'],leather,leather.clone().multiplyScalar(1.2));
    lit('Interior 1',shared['Interior 1'].clone(),0x2c2e36,0x3c4050);
    lit('Interior 2',shared['Interior 2'].clone(),0x30323c,0x50545f);
    lit('Panel Sides',shared['Panel Sides'].clone(),0x25272f,0x30343f);
    lit('Floormat',shared.Floormat.clone(),0x161618,0x18181c);
  }
  const material=name=>own[name]||shared[name]||shared.Plastic;
  const wheels=[], glass=[]; let steering=null;

  function level(set,detail){
    const root=new THREE.Group(), steerG=new THREE.Group(), lw=[];
    const fill=(part,parent,cast)=>{ for(const {mat,geo} of set[part]?.meshes||[]){ const m=new THREE.Mesh(geo,material(mat)); m.name=mat; m.castShadow=cast&&quality>0&&SHELL.has(mat); m.receiveShadow=detail; parent.add(m); if(mat==='Glass') glass.push(m); } };
    fill('body',root,true);
    if(set.steering){ steerG.position.set(...set.steering.pivot); root.add(steerG); fill('steering',steerG,false); }
    for(const id of WHEELS){
      const w=set['wheel'+id]; const hub=new THREE.Group(), spin=new THREE.Group(); hub.position.set(...w.pivot); hub.add(spin); root.add(hub);
      fill('wheel'+id,spin,true); fill('hub'+id,hub,false); lw.push({hub,spin,front:id[0]==='F'});
    }
    wheels.push(lw); if(detail) steering=steerG;
    return root;
  }
  const lod=new THREE.LOD();
  if(quality>0&&interior!=='lite') { lod.addLevel(level(templates.hero,true),0); lod.addLevel(level(templates.lite,false),near); }
  else lod.addLevel(level(templates.lite,false),0);
  body.add(lod);
  const swap=lod.levels[1], home=swap?.distance;

  if(plate){ const p=new THREE.Mesh(new THREE.PlaneGeometry(plate.width,plate.height).rotateY(Math.PI),shared.plateMat); p.position.set(plate.center[0],plate.center[1],plate.center[2]-0.012); body.add(p); }
  const sh=new THREE.Mesh(shared.shadowGeo,shared.shadow); sh.name='blob'; sh.position.set(0,0.025,-0.05); sh.renderOrder=1; g.add(sh);

  const q=new THREE.Quaternion(); let spinAngle=[0,0,0,0];
  return { group:g,
    // driver's eye for the cockpit camera (car space)
    eye:new THREE.Vector3(0,1.05,0),
    // distance at which the light model takes over (no argument: back to normal)
    detail(far){ if(swap) swap.distance=far??home; },
    // while the camera of this view sits in the seat: no glass in the way, cabin lit
    inside(on,glow=1.5){ for(const m of glass) m.visible=!on; for(const m of cabin) m.emissiveIntensity=on?glow:0.1; },
    update(car,dt){
      g.position.set(car.x,0,car.z); g.rotation.y=car.h;
      const fwd=car.forward;
      for(let i=0;i<4;i++) spinAngle[i]=(spinAngle[i]+(car.mine&&car.omega?car.omega[i]:fwd/0.356)*dt)%(Math.PI*2);
      for(const set of wheels) set.forEach((w,i)=>{ w.spin.rotation.x=spinAngle[i]; if(w.front) w.hub.rotation.y=car.steer; });
      if(steering&&steerAxis) steering.quaternion.copy(q.setFromAxisAngle(steerAxis,-Math.max(-2.2,Math.min(2.2,car.steer*5))));
      body.rotation.set(car.mine?car.pitch||0:0,0,car.mine?-(car.roll||0):0);      // suspension
      own.Brakelight.emissiveIntensity=car.brake>0.1?7:1.2;
      dash?.draw(Math.round(car.speed*3.6),car.gear<0?'R':car.gear||1,Math.min(1,(car.rpm||900)/7600));
    },
    dispose(){ for(const m of Object.values(own)) m.dispose(); dash?.tex.dispose(); } };
}
