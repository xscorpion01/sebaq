import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import desertHdr from './assets/desert.hdr';
import coastHdr from './assets/coast.hdr';
import nightHdr from './assets/night.hdr';
import waterUrl from './assets/water.jpg';
import { rng, canvasTex } from './util.js';
import { fbm, dataTex, asphalt, sand, scrub, frondTex, leafTex, tuftTex, fenceTex, signTex, facade, crowdAtlas, BRANDS } from './textures.js';
import { lang, L } from './lang.js';
import { createReflection } from './reflect.js';
import { createLine } from './line.js';
import { dawnSky, stormSky } from './sky.js';
import { puddleNoise, WET_GRIP } from './weather.js';
import { buildLuxor } from './luxor.js';

// sunU = horizontal position of the sun inside each sky photo
const THEMES={
  desert:{ hdr:desertHdr, sunU:0.5996, elev:28, exposure:0.95, bg:1.25, env:0.95, sun:0xffe6c4, sunI:2.7, hemi:[0xd8e4ff,0xb08050,0.2], fog:[380,3400], trim:['#e8e0cc','#b5452f'],
          look:{bloom:0.14,threshold:1.7,rays:0.45,flare:0.5,saturation:1.1,contrast:1.06,tint:[1.035,1.0,0.945],shadows:[0.006,0.006,0.012]} },
  coast:{ hdr:coastHdr, sunU:0.0557, elev:15, exposure:0.98, bg:1.0, env:1.1, sun:0xffbc7a, sunI:2.7, hemi:[0x9fb8ff,0x5a5040,0.3], fog:[250,2300], trim:['#e8e8ea','#2862b8'],
          look:{bloom:0.16,threshold:1.6,rays:0.55,flare:0.6,saturation:1.12,contrast:1.06,tint:[1.05,0.99,0.95],shadows:[0.0,0.008,0.02]} },
  night:{ hdr:nightHdr, sunU:0.2822, elev:40, exposure:1.3, bg:0.45, env:1.45, sun:0x9fb4ff, sunI:1.15, hemi:[0x6a7ab8,0x4a3828,1.45], fog:[110,1150], trim:['#9a9a9e','#c9a227'],
          look:{bloom:0.45,threshold:1.3,rays:0,flare:0,saturation:1.15,contrast:1.07,tint:[0.96,0.99,1.08],shadows:[0.0,0.004,0.022]} },
  // no photo: the sunrise sky is painted by sky.js
  luxor:{ sunU:0.556, elev:16, exposure:1.05, bg:1.0, env:0.95, sun:0xffb575, sunI:3.3, hemi:[0xe4cfe0,0xa87448,0.62], fog:[260,2600], trim:['#e8dcc0','#9c3d28'],
          look:{bloom:0.18,threshold:1.45,rays:0.6,flare:0.6,saturation:1.1,contrast:1.05,tint:[1.05,0.99,0.93],shadows:[0.012,0.006,0.014]} },
};
const sunOf=th=>{ const el=THREE.MathUtils.degToRad(th.elev), ph=(th.sunU-0.5)*Math.PI*2; return new THREE.Vector3(Math.cos(el)*Math.cos(ph),Math.sin(el),Math.cos(el)*Math.sin(ph)); };

const cache=new Map();
const once=(k,f)=>{ let v=cache.get(k); if(!v) cache.set(k,v=f()); return v; };
function sky(theme){
  return once('sky-'+theme,()=>{
    if(!THEMES[theme].hdr) return dawnSky(sunOf(THEMES[theme]));
    const d=new HDRLoader().parse(THEMES[theme].hdr.slice().buffer);
    const tex=new THREE.DataTexture(d.data,d.width,d.height,THREE.RGBAFormat,d.type);
    Object.assign(tex,{mapping:THREE.EquirectangularReflectionMapping,colorSpace:THREE.LinearSRGBColorSpace,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,flipY:true,needsUpdate:true});
    // average colour just above the horizon, so distance fog blends into the photo
    const c=[0,0,0], row=Math.floor(d.height*0.47);
    for(let x=0;x<d.width;x++) for(let k=0;k<3;k++) c[k]+=Math.min(2,THREE.DataUtils.fromHalfFloat(d.data[(row*d.width+x)*4+k]))/d.width;
    return {tex,horizon:new THREE.Color(...c)};
  });
}
let waterImg;
function waterTex(across=180){
  waterImg||=Object.assign(new Image(),{src:waterUrl});
  const t=new THREE.Texture(waterImg); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(across,360); t.anisotropy=8;
  if(waterImg.complete&&waterImg.width) t.needsUpdate=true; else waterImg.addEventListener('load',()=>t.needsUpdate=true,{once:true});
  return t;
}

// strip along the track between lateral offsets o1..o2 at heights y1..y2
function ribbon(t,o1,o2,y1,y2,vScale,filter){
  const pos=[],uv=[],idx=[]; let k=0;
  const f1=typeof o1==='function'?o1:()=>o1, f2=typeof o2==='function'?o2:()=>o2;
  for(let i=0;i<t.n;i++){
    if(filter&&!filter(i)) continue;
    const j=(i+1)%t.n;
    for(const [s,v] of [[i,i*t.ds/vScale],[j,(i+1)*t.ds/vScale]]){
      const a=f1(s), b=f2(s);
      pos.push(t.x[s]+t.lx[s]*a,y1,t.z[s]+t.lz[s]*a, t.x[s]+t.lx[s]*b,y2,t.z[s]+t.lz[s]*b);
      uv.push(0,v,1,v);
    }
    idx.push(k,k+1,k+2, k+1,k+3,k+2); k+=4;
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}

// distance from any point to the circuit, using buckets
function trackDistance(track,reach){
  const cell=reach, map=new Map(), key=(a,b)=>a*65536+b;
  for(let i=0;i<track.n;i+=3){ const k=key(Math.floor(track.x[i]/cell),Math.floor(track.z[i]/cell)); (map.get(k)||map.set(k,[]).get(k)).push(i); }
  return (x,z)=>{ let best=reach*reach; const a=Math.floor(x/cell), b=Math.floor(z/cell);
    for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++) for(const p of map.get(key(a+i,b+j))||[]) best=Math.min(best,(track.x[p]-x)**2+(track.z[p]-z)**2);
    return Math.sqrt(best); };
}

// wet: is it raining (by default only Cairo's night is)
export function buildWorld(renderer, track, quality, players=1, wet){
  const kind=track.def.theme, th=THEMES[kind], night=kind==='night', coast=kind==='coast', desert=kind==='desert', luxor=kind==='luxor', sandy=desert||luxor, r=rng(12345);
  const rainy=wet??night, storm=rainy&&!night;          // storm: rain by day, under a grey sky
  const scene=new THREE.Scene();
  const add=(geo,mat,shadow=false,rec=false)=>{ const m=new THREE.Mesh(geo,mat); m.castShadow=shadow; m.receiveShadow=rec; scene.add(m); return m; };
  const std=o=>new THREE.MeshStandardMaterial(o);
  const cx=(track.minX+track.maxX)/2, cz=(track.minZ+track.maxZ)/2;

  /* ---- sky, light ---- */
  const photo=storm?once('storm-'+kind,()=>stormSky(sunOf(th))):sky(kind);
  const sunDir=sunOf(th);
  scene.background=photo.tex; scene.backgroundIntensity=storm?1:th.bg;
  const pm=new THREE.PMREMGenerator(renderer);
  let envRT;
  if(night){   // coloured city lights to reflect in the paint
    const env=new THREE.Scene(); env.background=new THREE.Color(0x141a34);
    for(let i=0;i<80;i++){ const p=new THREE.Mesh(new THREE.BoxGeometry(1.5,1+r()*5,1.5),new THREE.MeshBasicMaterial({color:new THREE.Color(r()<0.55?0xffb45a:r()<0.5?0x9fc4ff:0xff4f9a).multiplyScalar(5)})); const a=r()*6.283; p.position.set(Math.cos(a)*40,1+r()*22,Math.sin(a)*40); env.add(p); }
    envRT=pm.fromScene(env,0,0.1,8000);
  } else envRT=pm.fromEquirectangular(photo.tex);
  pm.dispose();
  scene.environment=envRT.texture; scene.environmentIntensity=storm?1.15:th.env;
  const fogColor=night?new THREE.Color(0x0d1020):photo.horizon.clone().multiplyScalar(storm?1:th.bg);
  scene.fog=storm?new THREE.Fog(fogColor,110,Math.min(1500,th.fog[1]*0.6)):new THREE.Fog(fogColor,th.fog[0],th.fog[1]);
  scene.add(storm?new THREE.HemisphereLight(0xc4d0e0,0x6c665c,0.85):new THREE.HemisphereLight(th.hemi[0],th.hemi[1],th.hemi[2]));
  const sun=storm?new THREE.DirectionalLight(0xd4ddea,0.55):new THREE.DirectionalLight(th.sun,th.sunI);
  const reach=quality>2?90:60;
  if(quality>0){
    sun.castShadow=true; const size=[0,1024,2048,4096][quality]/(players>1?2:1); sun.shadow.mapSize.set(size,size);     // smaller views need less
    const c=sun.shadow.camera; c.left=c.bottom=-reach; c.right=c.top=reach; c.near=1; c.far=500; sun.shadow.bias=-0.0004; sun.shadow.normalBias=0.03; sun.shadow.radius=2;
  }
  scene.add(sun,sun.target);

  /* ---- land ---- */
  const dist=trackDistance(track,120);
  const noiseA=once('terrain-noise',()=>fbm(256,6,5,rng(404)));
  const noise=(x,z,scale)=>{ const u=((x/scale)%1+1)%1*255, v=((z/scale)%1+1)%1*255, x0=u|0, y0=v|0, tx=u-x0, ty=v-y0, x1=(x0+1)&255, y1=(y0+1)&255;
    return (noiseA[y0*256+x0]*(1-tx)+noiseA[y0*256+x1]*tx)*(1-ty)+(noiseA[y1*256+x0]*(1-tx)+noiseA[y1*256+x1]*tx)*ty; };
  const smooth=(a,b,v)=>{ const t=Math.max(0,Math.min(1,(v-a)/(b-a))); return t*t*(3-2*t); };
  const shore=track.minX-48;
  const bank=track.maxX+45, far=bank+320;          // the Nile runs along the east side
  const height=(x,z)=>{
    if(night) return 0;
    const away=smooth(track.limit+9,track.limit+100,dist(x,z));
    if(coast&&x<shore+18) return -smooth(shore+18,shore-30,x)*3;
    if(luxor){
      if(x>bank-20) return -smooth(bank-20,bank+8,x)*3.5;
      return (Math.max(0,noise(x,z,520)-0.45)*30*smooth(bank-60,bank-300,x)+Math.max(0,noise(x+300,z,150)-0.5)*4*smooth(bank-20,bank-90,x))*away;
    }
    let h=desert? Math.max(0,noise(x,z,620)-0.42)*34+Math.max(0,noise(x+300,z,170)-0.5)*7
                : Math.max(0,noise(x,z,700)-0.36)*70*smooth(shore+30,shore+260,x)+noise(x,z,90)*1.6;
    if(desert) h*=1-0.85*Math.max(0,1-Math.hypot(x-cx-110,z-cz-720)/680);   // flat plateau for the pyramids
    return h*away;
  };
  let ground;
  if(night){
    const paving=once('paving',()=>canvasTex(256,256,g=>{ g.fillStyle='#38353a'; g.fillRect(0,0,256,256); g.strokeStyle='#27252a'; g.lineWidth=3; for(let y=0;y<256;y+=32) for(let x=(y/32%2)*32-32;x<256;x+=64) g.strokeRect(x,y,64,32); }));
    paving.repeat.set(1200,1200);
    ground=add(new THREE.PlaneGeometry(6000,6000).rotateX(-Math.PI/2),std({map:paving,roughness:0.75}),false,true); ground.position.set(cx,-0.06,cz);
  } else {
    const soil=once(sandy?'soil-desert':'soil-coast',sandy?sand:scrub);
    const rep=sandy?14:9;        // metres per tile
    // irrigated fields between the desert and the river
    const CROPS=[[0.3,0.74,0.2],[0.46,0.9,0.24],[1.0,0.9,0.42],[0.62,0.5,0.38],[0.26,0.62,0.22]];
    const terrainMat=std({map:soil.map,normalMap:soil.normal,normalScale:new THREE.Vector2(0.55,0.55),roughness:0.96,vertexColors:true});
    soil.map.repeat.set(1,1); soil.normal.repeat.set(1,1);
    const x0=coast?shore-140:track.minX-650, x1=luxor?bank+12:track.maxX+650, z0=track.minZ-650, z1=track.maxZ+950;
    const step=7, nx=Math.ceil((x1-x0)/step), nz=Math.ceil((z1-z0)/step), chunk=40;
    for(let a=0;a<nx;a+=chunk) for(let b=0;b<nz;b+=chunk){       // tiles so off-screen ground is culled
      const w=Math.min(chunk,nx-a), d=Math.min(chunk,nz-b), pos=[], uv=[], col=[], idx=[];
      for(let j=0;j<=d;j++) for(let i=0;i<=w;i++){
        const x=x0+(a+i)*step, z=z0+(b+j)*step, h=height(x,z);
        pos.push(x,h-0.07,z); uv.push(x/rep,z/rep);
        const tone=0.82+noise(x+900,z+100,260)*0.36;
        if(coast&&x<shore+22){ const s=smooth(shore+22,shore,x); col.push(tone*(1+s*1.3),tone*(1+s*0.65),tone*(1+s*0.9)); }
        else if(luxor){
          const green=smooth(bank-240,bank-130,x+(noise(x,z,90)-0.5)*90)*smooth(track.limit+2,track.limit+12,dist(x,z));
          const crop=CROPS[Math.abs((Math.floor(x/31)*7+Math.floor(z/47)*13)%CROPS.length)], wet=1-0.45*smooth(bank-9,bank+2,x);
          col.push((tone+(crop[0]*tone-tone)*green)*wet,(tone*0.97+(crop[1]*tone-tone*0.97)*green)*wet,(tone*0.93+(crop[2]*tone-tone*0.93)*green)*wet);
        }
        else col.push(tone,tone*(desert?0.98:1),tone*(desert?0.95:0.94));
      }
      for(let j=0;j<d;j++) for(let i=0;i<w;i++){ const p=j*(w+1)+i; idx.push(p,p+w+1,p+1, p+1,p+w+1,p+w+2); }
      const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2)); g.setAttribute('color',new THREE.Float32BufferAttribute(col,3)); g.setIndex(idx); g.computeVertexNormals();
      add(g,terrainMat,false,true);
    }
    // flat land beyond the detailed tiles
    const farTex=soil.map.clone(); farTex.repeat.set(6000/rep,6000/rep); farTex.needsUpdate=true;
    ground=add(new THREE.PlaneGeometry(6000,6000).rotateX(-Math.PI/2),std({map:farTex,roughness:1}),false,false); ground.position.set(coast?shore-140+3000:luxor?bank+8-3000:cx,coast||luxor?-4:-0.6,cz);
    if(luxor){   // the far bank of the Nile
      const green=add(new THREE.PlaneGeometry(2600,6000).rotateX(-Math.PI/2),std({color:0x57702c,roughness:1})); green.position.set(far+10+1300,0.1,cz);
      const lip=add(new THREE.PlaneGeometry(14,6000).rotateX(-Math.PI/2).rotateZ(0.2),std({color:0x8a6e48,roughness:1})); lip.position.set(far+4,-0.9,cz);
    }
    // mountain ridges on the horizon
    const ridge=(rad,tall,colour,phase)=>{
      const seg=220, pos=[], idx=[];
      for(let i=0;i<=seg;i++){ const a=i/seg*Math.PI*2, h=(0.25+noise(Math.cos(a)*900+phase,Math.sin(a)*900,640)**2*2.2)*tall, c=Math.cos(a), s=Math.sin(a);
        const hide=coast?smooth(-0.55,-0.15,c):luxor?1-0.7*smooth(0.3,0.85,c):1;      // low hills where the sun comes up
        pos.push(cx+c*rad,-8,cz+s*rad, cx+c*(rad+170),h*hide*0.55-6,cz+s*(rad+170), cx+c*(rad+360),h*hide-10,cz+s*(rad+360)); }
      for(let i=0;i<seg;i++) for(let k=0;k<2;k++){ const p=i*3+k; idx.push(p,p+3,p+1, p+1,p+3,p+4); }
      const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); g.setIndex(idx); g.computeVertexNormals();
      add(g,std({color:colour,roughness:1,side:THREE.DoubleSide}));
    };
    ridge(1550,desert?85:luxor?135:190,desert?0xb8946a:luxor?0xc08456:0x4c6050,0);
    ridge(1950,desert?150:luxor?240:300,desert?0xa98d74:luxor?0xa8705a:0x5a6878,555);
  }
  let water=null;
  if(coast){
    water=waterTex();
    const sea=add(new THREE.PlaneGeometry(3000,6000).rotateX(-Math.PI/2),std({color:0x145470,roughness:0.1,metalness:0.75,normalMap:water,normalScale:new THREE.Vector2(0.75,0.75)}));
    sea.position.set(shore-10-1500,-0.55,cz);
  }
  if(luxor){
    water=waterTex(20);
    const nile=add(new THREE.PlaneGeometry(344,6000).rotateX(-Math.PI/2),std({color:0x23524a,roughness:0.09,metalness:0.8,normalMap:water,normalScale:new THREE.Vector2(0.5,0.5)}));
    nile.position.set(bank+164,-0.62,cz);
  }

  /* ---- road ---- */
  const tar=once('asphalt',asphalt);
  const paint=once('lines',()=>canvasTex(512,512,(g,w,h)=>{
    g.fillStyle='rgba(234,232,222,.96)'; g.fillRect(9,0,10,h); g.fillRect(w-19,0,10,h); g.fillRect(w/2-3,0,6,h*0.42);
    const q=rng(3); g.globalCompositeOperation='destination-out';
    for(let i=0;i<2600;i++){ g.fillStyle=`rgba(0,0,0,${q()*0.7})`; g.fillRect(q()<0.5?q()*30:w-30+q()*30,q()*h,1+q()*2,1+q()*3); }
  }));
  tar.map.repeat.set(4,4); tar.normal.repeat.set(4,4);
  tar.map.anisotropy=tar.normal.anisotropy=Math.min(16,renderer.capabilities.getMaxAnisotropy());
  const roadMat=std({map:tar.map,normalMap:tar.normal,normalScale:new THREE.Vector2(0.3,0.3),color:night?(rainy?0x6c6c80:0x8c8a90):storm?0x7a7d85:luxor?0xfff0dc:0xffffff,roughness:rainy?0.45:night?0.74:0.82,metalness:0});
  if(night){ roadMat.envMap=envRT.texture; roadMat.envMapIntensity=rainy?0.45:0.2; }
  if(storm){ roadMat.envMap=envRT.texture; roadMat.envMapIntensity=0.55; roadMat.roughness=0.36; }
  const road=add(ribbon(track,track.half,-track.half,0,0,track.def.width),roadMat,false,true);
  const lines=add(ribbon(track,track.half,-track.half,0.006,0.006,track.def.width),std({map:paint,transparent:true,depthWrite:false,roughness:0.55,polygonOffset:true,polygonOffsetFactor:-1}),false,true);
  // rubber laid down along the racing line
  const rubber=once('rubber',()=>{ const n=fbm(256,6,4,rng(8));
    return canvasTex(128,512,(g,w,h)=>{ const q=rng(6); for(let i=0;i<240;i++){ const lane=q()<0.5?34:94, x=lane+(q()-0.5)*26, y=q()*h, len=60+q()*260; g.strokeStyle=`rgba(8,8,9,${0.04+q()*0.09})`; g.lineWidth=2+q()*7; g.beginPath(); g.moveTo(x,y); g.lineTo(x+(q()-0.5)*6,y+len); g.stroke(); g.beginPath(); g.moveTo(x,y-h); g.lineTo(x+(q()-0.5)*6,y+len-h); g.stroke(); } }); });
  const groove=add(ribbon(track,i=>track.off[i]+2.1,i=>track.off[i]-2.1,0.004,0.004,26),std({map:rubber,transparent:true,depthWrite:false,roughness:0.45,polygonOffset:true,polygonOffsetFactor:-1}),false,true);
  // runoff shoulders
  const verge=sandy?once('soil-desert',sand):night?tar:once('asphalt',asphalt);
  const vergeMat=sandy?std({map:verge.map,normalMap:verge.normal,normalScale:new THREE.Vector2(0.35,0.35),color:0xd2c6b4,roughness:1}):std({map:tar.map,color:night?0x8a8070:coast?0xb8a890:0xffffff,roughness:0.95});
  const shoulders=[1,-1].map(s=>add(ribbon(track,s>0?track.limit:-track.half,s>0?track.half:-track.limit,-0.015,-0.015,6),vergeMat,false,true));
  // raised kerbs through the corners
  const kerb=once('kerb',()=>canvasTex(16,64,(g,w,h)=>{ g.fillStyle='#c9241b'; g.fillRect(0,0,w,h/2); g.fillStyle='#eeeeea'; g.fillRect(0,h/2,w,h/2); }));
  const corner=i=>{ for(let k=-4;k<=4;k++) if(Math.abs(track.curv[(i+k+track.n)%track.n])>0.008) return true; return false; };
  const kerbMat=std({map:kerb,roughness:0.5,polygonOffset:true,polygonOffsetFactor:-2});
  const kerbs=[];
  for(const s of [1,-1]){
    kerbs.push(add(ribbon(track,s>0?track.half+0.55:-track.half+0.1,s>0?track.half-0.1:-track.half-0.55,s>0?0.07:0.012,s>0?0.012:0.07,3,corner),kerbMat,false,true));
    kerbs.push(add(ribbon(track,s>0?track.half+1.05:-track.half-0.55,s>0?track.half+0.55:-track.half-1.05,s>0?0.0:0.07,s>0?0.07:0.0,3,corner),kerbMat,false,true));
  }

  const guide=createLine(track,rainy?WET_GRIP:1); scene.add(guide.mesh);

  /* ---- barriers, fence, advertising ---- */
  const concrete=once('barrier-'+kind,()=>canvasTex(128,256,(g,w,h)=>{ g.fillStyle=th.trim[0]; g.fillRect(0,0,w,h); g.fillStyle=th.trim[1]; g.fillRect(w*0.62,0,w*0.38,h/2);
    const q=rng(2); for(let i=0;i<1400;i++){ g.fillStyle=`rgba(40,35,30,${q()*0.18})`; g.fillRect(q()*w,q()*h,1+q()*3,1+q()*3); } g.fillStyle='rgba(0,0,0,.28)'; g.fillRect(0,0,w,3); g.fillStyle='rgba(30,20,10,.22)'; g.fillRect(0,0,w*0.14,h); }));
  const wallMat=std({map:concrete,roughness:0.8,side:THREE.DoubleSide});
  for(const s of [1,-1]){
    const L=track.limit;
    add(ribbon(track,s*(L+0.02),s*(L+0.18),0,0.34,8),wallMat,false,true);
    add(ribbon(track,s*(L+0.18),s*(L+0.24),0.34,1.02,8),wallMat,quality>1,true);
    add(ribbon(track,s*(L+0.24),s*(L+0.5),1.02,1.02,8),wallMat,false,true);
    add(ribbon(track,s*(L+0.5),s*(L+0.6),1.02,0,8),wallMat);
  }
  const fence=once('fence',fenceTex); fence.repeat.set(1,3);
  const fenceMat=std({map:fence,transparent:true,alphaTest:0.25,side:THREE.DoubleSide,roughness:0.5,metalness:0.6});
  for(const s of [1,-1]){ const g=ribbon(track,s*(track.limit+0.42),s*(track.limit+0.42),1.02,3.2,1.1); add(g,fenceMat); }
  const steel=std({color:0x3a4048,metalness:0.85,roughness:0.35});

  // scenery placement helpers
  const clear=(x,z,m)=>dist(x,z)>=track.limit+m&&(!coast||x>shore+6)&&(!luxor||x<bank-8);
  const scatter=(count,margin,spread)=>{ const out=[]; let guard=0;
    while(out.length<count&&guard++<count*30){ const i=r()*track.n|0, s=r()<0.5?1:-1, o=s*(track.limit+margin+r()*r()*spread);
      const x=track.x[i]+track.lx[i]*o+(r()-0.5)*6, z=track.z[i]+track.lz[i]*o+(r()-0.5)*6;
      if(clear(x,z,margin*0.8)) out.push({x,z,y:height(x,z),a:r()*6.283,s:0.75+r()*0.6}); }
    return out; };
  const dummy=new THREE.Object3D();
  function inst(geo,mat,list,shadow=quality>0,colours){
    const cells=new Map();             // one instanced mesh per map square, so culling works
    list.forEach((p,i)=>{ const k=Math.floor(p.x/360)+','+Math.floor(p.z/360); (cells.get(k)||cells.set(k,[]).get(k)).push([p,i]); });
    for(const group of cells.values()){
      const m=new THREE.InstancedMesh(geo,mat,group.length);
      group.forEach(([p,i],n)=>{ dummy.position.set(p.x,p.y||0,p.z); dummy.rotation.set(0,p.a||0,0); if(p.sx) dummy.scale.set(p.sx,p.sy,p.sz); else dummy.scale.setScalar(p.s||1); dummy.updateMatrix(); m.setMatrixAt(n,dummy.matrix); if(colours) m.setColorAt(n,colours[i]); });
      m.castShadow=shadow; m.receiveShadow=false; m.computeBoundingSphere(); scene.add(m);
    }
  }
  const facing=(i,s)=>{ const h=Math.atan2(track.tx[i],track.tz[i]); return h+(s>0?-Math.PI/2:Math.PI/2); };

  // fence posts and sponsor boards
  const posts=[]; for(let i=0;i<track.n;i+=3) for(const s of [1,-1]){ const o=s*(track.limit+0.46); posts.push({x:track.x[i]+track.lx[i]*o,z:track.z[i]+track.lz[i]*o}); }
  inst(new THREE.CylinderGeometry(0.045,0.055,3.3,5).translate(0,1.65,0),steel,posts,false);
  const brands=BRANDS.map(([name,bg,fg,en])=>[L(name,en),bg,fg]);
  const boards=brands.map((b,k)=>once('sign-'+lang()+k,()=>signTex(b)));
  const perBrand=boards.map(()=>[]);
  for(let i=20,k=0;i<track.n-10;i+=23,k++){ const s=k%2?1:-1, o=s*(track.limit+0.14), x=track.x[i]+track.lx[i]*o, z=track.z[i]+track.lz[i]*o; perBrand[k%boards.length].push({x,z,y:0.66,a:facing(i,s),s:1}); }
  perBrand.forEach((list,k)=>list.length&&inst(new THREE.PlaneGeometry(4.6,0.62),std({map:boards[k],roughness:0.45,emissive:0xffffff,emissiveMap:boards[k],emissiveIntensity:night?0.55:0.04}),list,false));

  /* ---- start line, gantry, start lights ---- */
  const hd=Math.atan2(track.tx[0],track.tz[0]);
  const chk=once('chequer',()=>canvasTex(256,32,g=>{ for(let x=0;x<16;x++)for(let y=0;y<2;y++){ g.fillStyle=(x+y)%2?'#111':'#eee'; g.fillRect(x*16,y*16,16,16);} }));
  const flatPlane=(w,d,mat,x,z,y)=>{ const m=add(new THREE.PlaneGeometry(w,d).rotateX(-Math.PI/2),mat,false,true); m.position.set(x,y,z); m.rotation.y=hd; return m; };
  const lineMat=std({map:chk,roughness:0.6,polygonOffset:true,polygonOffsetFactor:-3});
  const startLine=flatPlane(track.def.width,2,lineMat,track.x[0],track.z[0],0.012);
  const boxMat=std({color:0xe8e8e0,roughness:0.6,polygonOffset:true,polygonOffsetFactor:-3});
  const grid=[]; for(let k=0;k<8;k++){ const g=track.gridSlot(k); grid.push(flatPlane(2.6,0.16,boxMat,g.x+track.tx[g.i]*2.9,g.z+track.tz[g.i]*2.9,0.012)); }
  const gantry=new THREE.Group(); gantry.position.set(track.x[0],0,track.z[0]); gantry.rotation.y=hd; scene.add(gantry);
  const part=(geo,mat,x,y,z,shadow=true)=>{ const m=new THREE.Mesh(geo,mat); m.position.set(x,y,z); m.castShadow=shadow; gantry.add(m); return m; };
  part(mergeGeometries([1,-1].flatMap(s=>[-0.45,0.45].map(dz=>new THREE.CylinderGeometry(0.16,0.2,7.6,8).translate(s*(track.half+2),3.8,dz)))),steel,0,0,0);
  const banner=once('banner-'+lang()+track.def.id,()=>canvasTex(1024,128,(g,w,h)=>{ g.fillStyle='#10131a'; g.fillRect(0,0,w,h); g.fillStyle='#ffcc33'; g.fillRect(0,h-8,w,8); g.font='bold 80px sans-serif'; g.textAlign='center'; g.textBaseline='middle'; g.fillText(L(track.def.name,track.def.en),w/2,h/2); },false));
  const bm=std({map:banner,emissive:0xffffff,emissiveMap:banner,emissiveIntensity:night?0.8:0.25,roughness:0.5});
  part(new THREE.BoxGeometry(track.def.width+4.6,1.5,0.5),[steel,steel,steel,steel,bm,bm],0,6.9,0);
  const lamps=[];
  const casing=std({color:0x0b0b0d,roughness:0.4,metalness:0.6});
  part(mergeGeometries([0,1,2,3,4].map(i=>new THREE.BoxGeometry(0.72,1.3,0.3).translate((2-i)*1.15,5.45,0))),casing,0,0,0,false);
  for(let i=0;i<5;i++){
    const mat=std({color:0x1a0404,emissive:0xff1a0a,emissiveIntensity:0}), x=(2-i)*1.15;
    part(mergeGeometries([5.75,5.15].flatMap(y=>[-0.18,0.18].map(z=>new THREE.SphereGeometry(0.22,12,8).scale(1,1,0.4).translate(x,y,z)))),mat,0,0,0,false);
    lamps.push(mat);
  }

  /* ---- grandstands with a crowd ---- */
  const clock={value:0};
  const people=once('crowd',crowdAtlas);
  const fans=std({map:people,roughness:0.92,alphaTest:0.45,alphaToCoverage:true,emissive:0xffffff,emissiveMap:people,emissiveIntensity:night?0.09:0});
  // each card turns to face whichever camera is drawing, and some of the crowd hops
  fans.onBeforeCompile=sh=>{
    sh.uniforms.uTime=clock;
    sh.vertexShader='uniform float uTime; attribute float cell;\n'+sh.vertexShader
      .replace('#include <uv_vertex>',`#include <uv_vertex>
      vMapUv=vec2((mod(cell,8.)+uv.x)/8.,(1.-floor(cell/8.)+uv.y)/2.); vEmissiveMapUv=vMapUv;`)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 at=instanceMatrix[3].xyz; vec2 eye=cameraPosition.xz-at.xz;
        vec3 right=normalize(vec3(eye.y,0.,-eye.x)+vec3(1e-5,0.,0.));
        float ph=fract(sin(dot(at.xz,vec2(12.9898,78.233)))*43758.5453);
        float hop=step(0.62,ph)*max(0.,sin(uTime*(5.+ph*5.)+ph*40.))*0.16;
        mat3 M=mat3(instanceMatrix);
        transformed=transpose(M)*(right*position.x+vec3(0.,position.y+hop,0.))/length(M[0]);
      #endif`);
  };
  fans.customProgramCacheKey=()=>'crowd-cards';
  const stands=[];
  const seatMat=std({color:0x757a84,roughness:0.85}), roofMat=std({color:0xe4e7ee,metalness:0.55,roughness:0.35}), under=std({color:0x22252c,roughness:0.9});
  const chairs=['#1d5fb4','#b3261e','#d29a1a'].map((colour,k)=>std({roughness:0.55,map:once('chair-'+k,()=>{
    const t=canvasTex(64,32,g=>{ g.fillStyle='#4a4f58'; g.fillRect(0,0,64,32); g.fillStyle=colour; g.beginPath(); g.roundRect(9,3,46,29,9); g.fill(); g.fillStyle='rgba(255,255,255,.18)'; g.fillRect(14,6,36,4); });
    t.repeat.set(30,1); return t; })}));
  const fascia=brands.map((b,k)=>once('fascia-'+lang()+k,()=>{ const t=signTex(b); t.wrapS=THREE.RepeatWrapping; t.repeat.set(5,1); return t; }))
    .map(t=>std({map:t,roughness:0.5,emissive:0xffffff,emissiveMap:t,emissiveIntensity:night?0.6:0.05}));
  const steps=mergeGeometries(Array.from({length:7},(_,row)=>new THREE.BoxGeometry(27,0.75*(row+1),1.1).translate(0,0.375*(row+1),2.4-row*1.1)));
  const backs=mergeGeometries(Array.from({length:7},(_,row)=>new THREE.PlaneGeometry(26.6,0.36).translate(0,0.75*(row+1)+0.18,2.4-row*1.1-0.42)));
  const poles=mergeGeometries([-13.5,0,13.5].map(px=>new THREE.CylinderGeometry(0.12,0.12,4,6).translate(px,7.3,-5)));
  let standNo=0;
  for(let k=-1;k<=2;k++){
    const i=(k*16+track.n)%track.n, h=Math.atan2(track.tx[i],track.tz[i]);
    for(const s of [-1,1]){
      const o=s*(track.limit+8), x=track.x[i]+track.lx[i]*o, z=track.z[i]+track.lz[i]*o;
      if(!clear(x,z,4)) continue;
      const g=new THREE.Group(); g.position.set(x,0,z); g.rotation.y=h+(s>0?-Math.PI/2:Math.PI/2); scene.add(g);
      const piece=(geo,mat,px,py,pz,sh=false)=>{ const m=new THREE.Mesh(geo,mat); m.position.set(px,py,pz); m.castShadow=sh&&quality>0; m.receiveShadow=true; g.add(m); };
      piece(steps,seatMat,0,0,0); piece(backs,chairs[standNo%chairs.length],0,0,0);
      piece(new THREE.BoxGeometry(28,0.22,8.6),roofMat,0,9.3,-1.6,true); piece(new THREE.PlaneGeometry(28,8.6).rotateX(Math.PI/2),under,0,9.18,-1.6);
      piece(new THREE.BoxGeometry(28,0.8,0.14),fascia[standNo++%fascia.length],0,8.98,2.76);
      piece(new THREE.BoxGeometry(27,9.3,0.3),under,0,4.65,-5.3,true);
      piece(poles,steel,0,0,0);
      g.updateMatrixWorld();
      const seats=[], v=new THREE.Vector3();
      for(let row=0;row<7;row++) for(let c=0;c<32;c++){ if(r()<(quality>1?0.14:0.5)) continue;
        v.set(-12.9+c*0.83+(r()-0.5)*0.22,0.75*(row+1)-0.2,2.4-row*1.1+0.05); g.localToWorld(v);
        seats.push({p:v.clone(),s:0.9+r()*0.2,cell:r()*16|0,tone:(night?0.85:0.6)+r()*0.32}); }
      if(seats.length){
        const card=new THREE.PlaneGeometry(0.74,1.22).translate(0,0.55,0);
        card.setAttribute('cell',new THREE.InstancedBufferAttribute(Float32Array.from(seats,q=>q.cell),1));
        const m=new THREE.InstancedMesh(card,fans,seats.length), dummy=new THREE.Object3D(), tone=new THREE.Color();
        seats.forEach((q,n)=>{ dummy.position.copy(q.p); dummy.rotation.y=g.rotation.y; dummy.scale.setScalar(q.s); dummy.updateMatrix(); m.setMatrixAt(n,dummy.matrix); m.setColorAt(n,tone.setScalar(q.tone)); });
        m.receiveShadow=true; m.computeBoundingSphere(); scene.add(m);
      }
      stands.push({x,z});
    }
  }
  const free=l=>l.filter(p=>stands.every(s=>Math.hypot(s.x-p.x,s.z-p.z)>22));

  /* ---- vegetation ---- */
  const many=quality>1?1:0.5;
  const bark=once('bark',()=>canvasTex(64,128,(g,w,h)=>{ g.fillStyle='#7a5c3c'; g.fillRect(0,0,w,h); for(let y=0;y<h;y+=11){ g.fillStyle='#4c361f'; g.fillRect(0,y,w,3); g.fillStyle='#96754e'; g.fillRect(0,y+4,w,2); } }));
  const palms=list=>{
    const path=new THREE.CatmullRomCurve3([new THREE.Vector3(0,0,0),new THREE.Vector3(0.12,2.4,0),new THREE.Vector3(0.42,4.6,0),new THREE.Vector3(0.82,6.4,0)]);
    const trunk=new THREE.TubeGeometry(path,8,0.2,7,false);
    const fr=[];
    for(let i=0;i<11;i++){
      const g=new THREE.PlaneGeometry(1.5,4.2,2,8); g.translate(0,2.1,0);
      const p=g.attributes.position, lift=i%3===0?0.75:0.15+((i*7)%5)*0.08;
      for(let k=0;k<p.count;k++){ const x=p.getX(k), t=p.getY(k)/4.2; p.setXYZ(k, x, (lift*t-0.95*t*t)*3.6-Math.abs(x)*0.35, t*3.9); }
      g.rotateY(i*Math.PI*2/11+(i%2)*0.2); g.translate(0.82,6.45,0); fr.push(g);
    }
    const crown=mergeGeometries(fr); crown.computeVertexNormals();
    inst(trunk,std({map:bark,roughness:1}),list);
    inst(crown,std({map:once('frond',frondTex),alphaTest:0.45,side:THREE.DoubleSide,roughness:0.75,color:night?0x9ab098:0xffffff,emissive:night?0x050a04:0x0a1204}),list);
  };
  const tufts=(list,hue,light,size)=>{
    const a=new THREE.PlaneGeometry(1.8*size,0.9*size).translate(0,0.45*size,0);
    const g=mergeGeometries([a,a.clone().rotateY(Math.PI/3),a.clone().rotateY(-Math.PI/3)]);
    const n=g.attributes.normal; for(let i=0;i<n.count;i++) n.setXYZ(i,0,1,0);
    inst(g,std({map:once('tuft-'+hue,()=>tuftTex(hue,light)),alphaTest:0.4,side:THREE.DoubleSide,roughness:1}),list,false);
  };
  const rocks=(list,colour)=>{
    const g=new THREE.IcosahedronGeometry(1,2); const p=g.attributes.position, v=new THREE.Vector3();
    for(let i=0;i<p.count;i++){ v.fromBufferAttribute(p,i); const k=0.72+0.55*Math.abs(Math.sin(v.x*3.1+v.y*1.7)*Math.cos(v.z*2.3+v.x*1.1)); p.setXYZ(i,v.x*k*1.3,v.y*k*0.75,v.z*k); }
    g.computeVertexNormals();
    inst(g,std({color:colour,roughness:0.95,flatShading:true}),list);
  };

  let scenery=null;
  if(luxor){
    scenery=buildLuxor({scene,track,inst,std,free,scatter,palms,tufts,rocks,dist,height,facing,bank,quality,storm});
  } else if(desert){
    palms(free(scatter(150*many|0,5,55)));
    tufts(free(scatter(1500*many|0,2,75)),44,28,1);
    rocks(free(scatter(240*many|0,4,160)).map(p=>({...p,s:p.s*(0.4+r()*1.3)})),0xa98a62);
    const stone=once('stone',()=>canvasTex(256,256,(g,w,h)=>{ g.fillStyle='#c9a46c'; g.fillRect(0,0,w,h); const q=rng(4); for(let y=0;y<h;y+=32) for(let x=(y/32%2)*24-48;x<w;x+=48){ g.fillStyle=`hsl(35,${38+q()*14}%,${50+q()*17}%)`; g.fillRect(x+1,y+1,46,30); } for(let i=0;i<2500;i++){ g.fillStyle=`rgba(70,45,20,${q()*0.3})`; g.fillRect(q()*w,q()*h,2,2); } }));
    const block=std({map:stone,color:0xd2b48c,roughness:1});
    const courses=[];
    for(const [x,z,s,n] of [[cx+110,cz+720,340,52],[cx+480,cz+600,260,40],[cx-280,cz+830,190,32]]){
      const hh=s*0.63/n;
      for(let i=0;i<n;i++){ const w=s*(1-i/(n+0.6)); courses.push({x,z,y:i*hh+hh/2-0.5,sx:w,sy:hh*1.02,sz:w,a:0.35}); }
    }
    const cube=new THREE.BoxGeometry(1,1,1); const uv=cube.attributes.uv; for(let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)*14,uv.getY(i));
    inst(cube,block,courses,false);
  } else if(coast){
    palms(free(scatter(130*many|0,4,28)));
    const pine=[]; const q=rng(21);
    for(let i=0;i<14;i++){ const c=new THREE.PlaneGeometry(2.9,2.6); c.rotateX((q()-0.5)*1.5); c.rotateY(q()*6.283); c.translate((q()-0.5)*2.6,4.3+(q()-0.35)*2.6,(q()-0.5)*2.6); pine.push(c); }
    const crown=mergeGeometries(pine); { const p=crown.attributes.position, n=crown.attributes.normal, v=new THREE.Vector3(); for(let i=0;i<p.count;i++){ v.set(p.getX(i),p.getY(i)-3.4,p.getZ(i)).normalize(); n.setXYZ(i,v.x,v.y,v.z); } }
    const trees=free(scatter(560*many|0,13,190));
    inst(new THREE.CylinderGeometry(0.16,0.3,4.2,7).translate(0,2.1,0),std({map:bark,color:0xa89080,roughness:1}),trees);
    inst(crown,std({map:once('leaves',()=>leafTex(84)),alphaTest:0.45,side:THREE.DoubleSide,roughness:0.85,emissive:0x060a02}),trees);
    tufts(free(scatter(2400*many|0,2,70)),78,20,0.8);
    rocks(Array.from({length:150},()=>{ const x=shore-8+r()*20, z=track.minZ-300+r()*(track.maxZ-track.minZ+600); return {x,z,y:height(x,z)-0.2,a:r()*6.3,s:0.5+r()*2}; }),0x6e6a66);
  } else {
    // lit city blocks
    const unit=new THREE.BoxGeometry(1,1,1).translate(0,0.5,0);
    // one material per block: the top and bottom faces sample a bare patch of wall
    for(let i=8;i<16;i++) unit.attributes.uv.setXY(i,0.004,0.004);
    unit.clearGroups();
    for(let v=0;v<4;v++){
      const f=once('facade-'+v,()=>facade(v));
      const side=std({map:f.map,emissive:0xffffff,emissiveMap:f.glow,emissiveIntensity:1.25,roughness:0.55,metalness:0.2}), roof=std({color:0x17181e,roughness:0.9});
      const w=15+v*3, h=20+v*12;
      const list=free(scatter(48*many+10|0,w*0.8+2,120)).map(p=>({...p,a:Math.round(p.a/1.571)*1.571,sx:w,sy:h*(0.8+r()*0.45),sz:w}));
      inst(unit,side,list,false);
      inst(new THREE.BoxGeometry(0.3,0.14,0.3).translate(0,1.02,0),roof,list,false);
    }
    // domes and minarets on the skyline
    const stone=std({color:0x8a7a62,roughness:0.8,emissive:0x3a2a14}), tip=std({color:0x0a2a18,emissive:0x2cff8a,emissiveIntensity:1.6});
    const domes=free(scatter(7,28,100)).map(p=>({...p,s:1}));
    inst(mergeGeometries([new THREE.BoxGeometry(14,9,14).translate(0,4.5,0),new THREE.CylinderGeometry(5,5,3,16).translate(0,10.5,0),new THREE.SphereGeometry(5,20,10,0,Math.PI*2,0,Math.PI/2).scale(1,1.25,1).translate(0,12,0)]),stone,domes,false);
    const towers=domes.map(p=>({...p,x:p.x+10,z:p.z+4}));
    inst(mergeGeometries([new THREE.CylinderGeometry(1.2,1.5,22,8).translate(0,11,0),new THREE.CylinderGeometry(2,2,0.7,8).translate(0,22,0),new THREE.CylinderGeometry(0.8,0.9,8,8).translate(0,26,0),new THREE.ConeGeometry(1.1,4,8).translate(0,32,0)]),stone,towers,false);
    inst(new THREE.TorusGeometry(2,0.09,6,24).rotateX(Math.PI/2).translate(0,22.7,0),tip,towers,false);
    // neon billboards
    const neon=boards.map((t,k)=>std({color:0x000000,emissive:0xffffff,emissiveMap:t,emissiveIntensity:1.7}));
    const signs=boards.map(()=>[]);
    for(let i=40,k=0;i<track.n;i+=53,k++){ const s=k%2?-1:1, o=s*(track.limit+5), x=track.x[i]+track.lx[i]*o, z=track.z[i]+track.lz[i]*o; if(clear(x,z,3)) signs[k%signs.length].push({x,z,y:6,a:facing(i,s)}); }
    signs.forEach((list,k)=>{ if(!list.length) return; inst(new THREE.PlaneGeometry(10,1.9),neon[k],list,false); inst(new THREE.BoxGeometry(0.2,6,0.2).translate(0,-3.9,-0.2),steel,list,false); });
    palms(free(scatter(60,3,8)));
    // street lamps
    const poles=[],heads=[],pools=[];
    for(let i=0,k=0;i<track.n;i+=10,k++){ const s=k%2?1:-1, o=s*(track.limit+0.9);
      const x=track.x[i]+track.lx[i]*o, z=track.z[i]+track.lz[i]*o; poles.push({x,z,a:facing(i,s)});
      heads.push({x:x-track.lx[i]*s*1.9,z:z-track.lz[i]*s*1.9,y:8.1,a:facing(i,s)});
      pools.push({x:track.x[i]+track.lx[i]*s*track.half*0.4,z:track.z[i]+track.lz[i]*s*track.half*0.4,y:0.03}); }
    inst(mergeGeometries([new THREE.CylinderGeometry(0.1,0.17,8.4,8).translate(0,4.2,0),new THREE.BoxGeometry(0.1,0.1,2).translate(0,8.3,0.95)]),steel,poles,false);
    inst(new THREE.BoxGeometry(0.42,0.18,0.75),std({color:0x222222,emissive:0xffc77a,emissiveIntensity:7}),heads,false);
    const glow=once('glow',()=>canvasTex(128,128,g=>{ const gr=g.createRadialGradient(64,64,0,64,64,64); gr.addColorStop(0,'rgba(255,205,150,.12)'); gr.addColorStop(1,'rgba(255,180,90,0)'); g.fillStyle=gr; g.fillRect(0,0,128,128); },false));
    // small separate pools: big ones washed the whole wet road brown
    inst(new THREE.PlaneGeometry(12,12).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({map:glow,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false}),pools,false);
  }

  /* ---- rain: streaks that wrap around whichever camera is drawing ---- */
  let rain=null;
  if(rainy&&quality>0){
    const count=quality>1?3200:1400, pos=new Float32Array(count*6), end=new Float32Array(count*2);
    for(let i=0;i<count;i++){ const x=r()*36, y=r()*18, z=r()*36; pos.set([x,y,z,x,y,z],i*6); end[i*2+1]=1; }
    const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(pos,3)); g.setAttribute('aEnd',new THREE.BufferAttribute(end,1));
    // glowing against the night, a pale grey veil against a day sky
    rain=new THREE.LineSegments(g,new THREE.ShaderMaterial({ transparent:true, depthWrite:false, blending:night?THREE.AdditiveBlending:THREE.NormalBlending,
      uniforms:{uTime:clock,uWind:{value:new THREE.Vector3()},uColor:{value:new THREE.Color(...(night?[0.5,0.6,0.85]:[0.66,0.7,0.78]))},uAlpha:{value:night?0.34:0.3}},
      vertexShader:`attribute float aEnd; uniform float uTime; uniform vec3 uWind; varying float vA;
        void main(){
          vec3 box=vec3(36.,18.,36.), fall=vec3(1.6,-19.,0.7);
          vec3 rel=mod(position+fall*uTime-cameraPosition+box*0.5,box)-box*0.5;
          vec3 w=cameraPosition+rel-(fall-uWind)*0.03*aEnd;
          float d=length(rel); vA=smoothstep(2.5,6.,d)*(1.-smoothstep(11.,18.,d))*(1.-aEnd*0.85);
          gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
        }`,
      fragmentShader:`uniform vec3 uColor; uniform float uAlpha; varying float vA; void main(){ gl_FragColor=vec4(uColor,vA*uAlpha); }` }));
    rain.frustumCulled=false; scene.add(rain);
  }

  /* ---- wet road ---- */
  let mirror=null;
  if(rainy&&quality>1){
    mirror=createReflection(scene,[road,lines,groove,ground,startLine,...shoulders,...kerbs,...grid,...(rain?[rain]:[])],clock,night?1:0.92);
    const puddles=once('puddles',()=>{ const n=puddleNoise(); return dataTex(256,(x,y,i)=>[n[i]*255,0,0],false); });
    mirror.patch(roadMat,puddles);
  }
  // rain soaks everything it falls on: ground, verges and walls turn darker and shinier
  if(storm){
    const soaked=new Set([roadMat]);
    scene.traverse(o=>{ const m=o.material; if(!o.isMesh||!m?.isMeshStandardMaterial||soaked.has(m)) return; soaked.add(m);
      if(o===water) return;
      m.color.multiplyScalar(0.74); m.roughness=Math.max(0.08,m.roughness*0.72);
    });
  }

  const look=storm?{...th.look,rays:0,flare:0,bloom:0.16,threshold:1.5,saturation:0.92,contrast:1.05,tint:[0.975,0.995,1.025],shadows:[0.002,0.007,0.016]}:th.look;
  return { scene, sun, sunDir, night, wet:rainy, cabinGlow:storm?2.6:1.5, mirror, guide, stands, look:{...look,exposure:storm?1.02:th.exposure,sunDir,night},
    animate(t){ clock.value=t+10; if(water) water.offset.set(t*0.006,t*0.011); scenery?.animate(t+10); },
    wind(x,z){ rain?.material.uniforms.uWind.value.set(x,0,z); },     // makes rain streak past a fast camera
    // t = race clock: five red lamps come on, one a half-second, and all go out at the start
    startLights(t){ const lit=t<0?Math.min(5,Math.floor((t+3.2)/0.55)+1):0; lamps.forEach((m,i)=>m.emissiveIntensity=i<lit?9:0); },
    focus(x,z){ const snap=reach*2/(sun.shadow.mapSize.x||1024); x=Math.round(x/snap)*snap; z=Math.round(z/snap)*snap;
      sun.target.position.set(x,0,z); sun.position.set(x+sunDir.x*200,sunDir.y*200,z+sunDir.z*200); },
    dispose(){ scene.traverse(o=>{ o.geometry?.dispose(); for(const m of [o.material].flat()){ if(m){ m.map?.dispose(); m.emissiveMap?.dispose(); m.normalMap?.dispose(); m.dispose(); } } if(o.isInstancedMesh) o.dispose(); }); envRT.dispose(); mirror?.dispose(); scene.background=null; sun.shadow.map?.dispose(); } };
}
