import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng, canvasTex, noiseFill } from './util.js';

const THEMES={
  desert:{ elev:38, azim:135, turb:6, ray:1.2, exposure:0.55, sun:0xfff0d8, sunI:2.6, hemi:[0xbfd6ff,0xa07a48,0.7],
           ground:[196,160,108], fog:[0xd9c49c,300,1900], wall:['#d8d2c4','#b5452f'] },
  coast:{ elev:9, azim:250, turb:5, ray:2.4, exposure:0.6, sun:0xffb470, sunI:2.8, hemi:[0x9fb8ff,0x5a5040,0.8],
          ground:[104,122,62], fog:[0xd8a98c,250,1800], wall:['#e8e8ea','#2862b8'] },
  night:{ elev:-6, azim:200, turb:2, ray:0.4, exposure:0.9, sun:0x8fa8ff, sunI:0.55, hemi:[0x39477a,0x201a14,0.9],
          ground:[46,44,44], fog:[0x0b0e1c,80,900], wall:['#9a9a9e','#c9a227'] },
};

// strip along the track between lateral offsets o1..o2 at heights y1..y2
function ribbon(t,o1,o2,y1,y2,vScale,filter){
  const pos=[],uv=[],idx=[]; let k=0;
  for(let i=0;i<t.n;i++){
    if(filter&&!filter(i)) continue;
    const j=(i+1)%t.n, v0=i*t.ds/vScale, v1=(i+1)*t.ds/vScale;
    for(const [s,v] of [[i,v0],[j,v1]]){
      pos.push(t.x[s]+t.lx[s]*o1,y1,t.z[s]+t.lz[s]*o1, t.x[s]+t.lx[s]*o2,y2,t.z[s]+t.lz[s]*o2);
      uv.push(0,v,1,v);
    }
    idx.push(k,k+1,k+2, k+1,k+3,k+2); k+=4;
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}

export function buildWorld(renderer, track, quality){
  const th=THEMES[track.def.theme], night=track.def.theme==='night', r=rng(12345);
  const scene=new THREE.Scene();
  const add=(geo,mat,shadow=false,rec=false)=>{ const m=new THREE.Mesh(geo,mat); m.castShadow=shadow; m.receiveShadow=rec; scene.add(m); return m; };
  const std=o=>new THREE.MeshStandardMaterial(o);

  // sky + environment reflections
  const sunDir=new THREE.Vector3().setFromSphericalCoords(1,THREE.MathUtils.degToRad(90-(night?35:th.elev)),THREE.MathUtils.degToRad(th.azim));
  const envScene=new THREE.Scene();
  if(!night){
    const makeSky=()=>{ const s=new Sky(); s.scale.setScalar(6000); const u=s.material.uniforms;
      u.rayleigh.value=th.ray; u.mieCoefficient.value=0.0025*th.turb; u.mieDirectionalG.value=0.8; u.sunPosition.value.copy(sunDir); return s; };
    scene.add(makeSky()); envScene.add(makeSky());
    envScene.add(new THREE.Mesh(new THREE.CircleGeometry(900,24).rotateX(-Math.PI/2).translate(0,-8,0),new THREE.MeshBasicMaterial({color:new THREE.Color().setRGB(th.ground[0]/255,th.ground[1]/255,th.ground[2]/255,THREE.SRGBColorSpace).multiplyScalar(0.6)})));
  } else {
    scene.background=new THREE.Color(0x0b0e1c);
    const st=[]; for(let i=0;i<1500;i++){ const a=r()*6.283,e=0.08+r()*1.4; st.push(Math.cos(a)*Math.cos(e)*3000,Math.sin(e)*3000,Math.sin(a)*Math.cos(e)*3000); }
    scene.add(new THREE.Points(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(st,3)),new THREE.PointsMaterial({color:0xcfd8ff,size:1.6,sizeAttenuation:false,fog:false})));
    add(new THREE.SphereGeometry(70,24,16),new THREE.MeshBasicMaterial({color:0xf2efdc,fog:false})).position.set(-900,1100,-2200);
    envScene.background=new THREE.Color(0x141a34);
    for(let i=0;i<60;i++){ const p=new THREE.Mesh(new THREE.BoxGeometry(2,2,2),new THREE.MeshBasicMaterial({color:new THREE.Color(r()<0.6?0xffb45a:0x9fc4ff).multiplyScalar(6)})); const a=r()*6.283; p.position.set(Math.cos(a)*40,3+r()*22,Math.sin(a)*40); envScene.add(p); }
  }
  const pm=new THREE.PMREMGenerator(renderer);
  const envRT=pm.fromScene(envScene,0,0.1,8000); pm.dispose();
  scene.environment=envRT.texture; scene.environmentIntensity=night?1:0.45;
  scene.fog=new THREE.Fog(th.fog[0],th.fog[1],th.fog[2]);

  scene.add(new THREE.HemisphereLight(th.hemi[0],th.hemi[1],th.hemi[2]));
  const sun=new THREE.DirectionalLight(th.sun,th.sunI);
  if(quality>0){
    sun.castShadow=true; const size=quality>1?2048:1024; sun.shadow.mapSize.set(size,size);
    const c=sun.shadow.camera; c.left=c.bottom=-60; c.right=c.top=60; c.near=1; c.far=400; sun.shadow.bias=-0.0004; sun.shadow.normalBias=0.03;
  }
  scene.add(sun,sun.target);

  const cx=(track.minX+track.maxX)/2, cz=(track.minZ+track.maxZ)/2;
  const gtex=canvasTex(512,512,(g,w,h)=>noiseFill(g,w,h,th.ground,34,9000,4,r)); gtex.repeat.set(500,500);
  const coast=track.def.theme==='coast';
  const ground=add(new THREE.PlaneGeometry(6000,6000).rotateX(-Math.PI/2),std({map:gtex,roughness:1}),false,true);
  ground.position.set(cx,-0.06,cz);
  if(coast){ // the sea lies to the west of the circuit
    const sea=add(new THREE.PlaneGeometry(3000,6000).rotateX(-Math.PI/2),std({color:0x14506e,roughness:0.12,metalness:0.6}));
    sea.position.set(track.minX-70-1500,0,cz);
  }

  const road=canvasTex(512,512,(g,w,h)=>{
    noiseFill(g,w,h,[62,62,66],36,22000,2,r);
    g.fillStyle='rgba(20,20,22,.25)'; g.fillRect(w*0.22,0,w*0.16,h); g.fillRect(w*0.62,0,w*0.16,h);
    g.fillStyle='#e8e6df'; g.fillRect(8,0,9,h); g.fillRect(w-17,0,9,h);
    g.fillRect(w/2-3,0,6,h*0.45);
  });
  add(ribbon(track,track.half,-track.half,0,0,track.def.width),std({map:road,roughness:night?0.42:0.82,metalness:night?0.25:0.05}),false,true);
  // runoff shoulders
  const shoulder=canvasTex(128,128,(g,w,h)=>noiseFill(g,w,h,night?[70,66,62]:track.def.theme==='desert'?[168,132,88]:[92,104,58],40,1500,3,r));
  for(const s of [1,-1]) add(ribbon(track,s>0?track.limit:-track.half,s>0?track.half:-track.limit,-0.02,-0.02,6),std({map:shoulder,roughness:1}),false,true);

  // kerbs through the corners
  const kerb=canvasTex(16,64,(g,w,h)=>{ g.fillStyle='#d62b20'; g.fillRect(0,0,w,h/2); g.fillStyle='#f2f2f2'; g.fillRect(0,h/2,w,h/2); });
  const corner=i=>{ for(let k=-4;k<=4;k++) if(Math.abs(track.curv[(i+k+track.n)%track.n])>0.008) return true; return false; };
  for(const s of [1,-1]) add(ribbon(track,s>0?track.half+0.9:-track.half+0.1,s>0?track.half-0.1:-track.half-0.9,0.025,0.025,3,corner),std({map:kerb,roughness:0.6}),false,true);

  // barriers
  const wall=canvasTex(64,256,(g,w,h)=>{ g.fillStyle=th.wall[0]; g.fillRect(0,0,w,h); g.fillStyle=th.wall[1]; g.fillRect(0,0,w,h*0.3); g.fillStyle='rgba(0,0,0,.25)'; g.fillRect(0,h-6,w,6); });
  wall.center.set(0.5,0.5);
  const wm=std({map:wall,roughness:0.7,side:THREE.DoubleSide});
  for(const s of [1,-1]){
    const g=ribbon(track,s*(track.limit+0.05),s*(track.limit+0.05),0,1.0,8);
    add(g,wm,quality>1,true);
    add(ribbon(track,s*(track.limit+0.05),s*(track.limit+0.5),1.0,1.0,8),std({color:0x8a8a8e,side:THREE.DoubleSide}));
  }

  // start line + gantry
  const hd=Math.atan2(track.tx[0],track.tz[0]);
  const chk=canvasTex(256,32,(g)=>{ for(let x=0;x<16;x++)for(let y=0;y<2;y++){ g.fillStyle=(x+y)%2?'#111':'#eee'; g.fillRect(x*16,y*16,16,16);} });
  const line=add(new THREE.PlaneGeometry(track.def.width,2).rotateX(-Math.PI/2),std({map:chk,roughness:0.6}),false,true);
  line.position.set(track.x[0],0.012,track.z[0]); line.rotation.y=hd;
  const gantry=new THREE.Group(); gantry.position.set(track.x[0],0,track.z[0]); gantry.rotation.y=hd; scene.add(gantry);
  const steel=std({color:0x30343c,metalness:0.8,roughness:0.35});
  for(const s of [1,-1]){ const p=new THREE.Mesh(new THREE.BoxGeometry(0.5,7,0.5),steel); p.position.set(s*(track.half+1.5),3.5,0); p.castShadow=true; gantry.add(p); }
  const banner=canvasTex(1024,128,(g,w,h)=>{ g.fillStyle='#14161c'; g.fillRect(0,0,w,h); g.fillStyle='#ffcc33'; g.font='bold 84px sans-serif'; g.textAlign='center'; g.textBaseline='middle'; g.fillText(track.def.name,w/2,h/2+4); },false);
  const bm=new THREE.MeshBasicMaterial({map:banner});
  const beam=new THREE.Mesh(new THREE.BoxGeometry(track.def.width+3.5,1.6,0.4),[steel,steel,steel,steel,bm,bm]); beam.position.y=6.6; beam.castShadow=true; gantry.add(beam);

  // free space test for scenery
  const clear=(x,z,m)=>{ for(let i=0;i<track.n;i+=3){ if((track.x[i]-x)**2+(track.z[i]-z)**2<(track.limit+m)**2) return false; }
    return !coast||x>track.minX-55; };
  const scatter=(count,margin,spread)=>{ const out=[]; let guard=0;
    while(out.length<count&&guard++<count*30){ const i=r()*track.n|0, s=r()<0.5?1:-1, o=s*(track.limit+margin+r()*r()*spread);
      const x=track.x[i]+track.lx[i]*o+(r()-0.5)*6, z=track.z[i]+track.lz[i]*o+(r()-0.5)*6;
      if(clear(x,z,margin)) out.push({x,z,a:r()*6.283,s:0.75+r()*0.6}); }
    return out; };
  const inst=(geo,mat,list,shadow=quality>0)=>{ const m=new THREE.InstancedMesh(geo,mat,list.length), d=new THREE.Object3D();
    list.forEach((p,i)=>{ d.position.set(p.x,p.y||0,p.z); d.rotation.y=p.a||0; d.scale.setScalar(p.s||1); d.updateMatrix(); m.setMatrixAt(i,d.matrix); });
    m.castShadow=shadow; scene.add(m); return m; };

  // grandstands with crowd along the main straight
  const crowd=canvasTex(512,128,(g,w,h)=>{ g.fillStyle='#3a3d45'; g.fillRect(0,0,w,h);
    for(let i=0;i<2600;i++){ g.fillStyle=`hsl(${r()*360},60%,${35+r()*45}%)`; g.fillRect(r()*w,(r()*8|0)*16+3+r()*3,4,8); } });
  const stands=[];
  for(let k=-1;k<=2;k++){
    const i=(k*16+track.n)%track.n, h=Math.atan2(track.tx[i],track.tz[i]);
    for(const s of [-1,1]){
      const o=s*(track.limit+9), x=track.x[i]+track.lx[i]*o, z=track.z[i]+track.lz[i]*o;
      if(!clear(x,z,4)) continue;
      const g=new THREE.Group(); g.position.set(x,0,z); g.rotation.y=h+(s>0?-Math.PI/2:Math.PI/2); scene.add(g);
      const slope=new THREE.Mesh(new THREE.PlaneGeometry(26,11),std({map:crowd,roughness:1})); slope.rotation.x=-1.0; slope.position.set(0,3.4,0); g.add(slope);
      const roof=new THREE.Mesh(new THREE.BoxGeometry(27,0.3,8),std({color:0xc8ccd4,metalness:0.4,roughness:0.5})); roof.position.set(0,9.4,-3); roof.castShadow=true; g.add(roof);
      const back=new THREE.Mesh(new THREE.BoxGeometry(26,9,0.4),std({color:0x555a66})); back.position.set(0,4.5,-4.8); g.add(back);
      stands.push({x,z});
    }
  }
  const free=l=>l.filter(p=>stands.every(s=>Math.hypot(s.x-p.x,s.z-p.z)>20));

  // palms
  const trunk=new THREE.CylinderGeometry(0.16,0.3,6,6).translate(0,3,0);
  const fr=[]; for(let i=0;i<8;i++){ const g=new THREE.ConeGeometry(0.55,3.6,4).scale(1,1,0.15).rotateZ(-Math.PI/2).translate(1.8,0,0).rotateZ(-0.35).rotateY(i*Math.PI/4); g.translate(0,6,0); fr.push(g); }
  const fronds=mergeGeometries(fr);
  const palms=(list)=>{ inst(trunk,std({color:night?0x4a3a28:0x8a6a44,roughness:1}),list); inst(fronds,std({color:night?0x1f3d22:0x3f7a34,roughness:0.8,side:THREE.DoubleSide}),list); };

  if(track.def.theme==='desert'){
    palms(free(scatter(150,4,50)));
    const rock=new THREE.DodecahedronGeometry(1.2,0).scale(1.4,0.8,1);
    inst(rock,std({color:0xa8865c,roughness:1,flatShading:true}),free(scatter(260,3,120)));
    const stone=canvasTex(256,256,(g,w,h)=>{ noiseFill(g,w,h,[201,166,108],30,2500,5,r); g.fillStyle='rgba(90,60,30,.35)'; for(let y=0;y<h;y+=10) g.fillRect(0,y,w,2); });
    stone.repeat.set(3,3);
    const pm2=std({map:stone,roughness:1,flatShading:true});
    for(const [x,z,s] of [[cx+120,cz+720,230],[cx+430,cz+620,175],[cx-190,cz+800,130]]){
      const p=add(new THREE.ConeGeometry(s,s*0.95,4,1),pm2); p.position.set(x,s*0.475,z); p.rotation.y=Math.PI/4+0.15;
    }
  } else if(coast){
    palms(free(scatter(190,3,25)));
    const leaves=mergeGeometries([new THREE.IcosahedronGeometry(2.2,1).translate(0,4,0),new THREE.IcosahedronGeometry(1.6,1).translate(0.9,5.2,0.4)]);
    const list=free(scatter(340,14,150));
    inst(new THREE.CylinderGeometry(0.25,0.35,3,6).translate(0,1.5,0),std({color:0x5a432c}),list);
    inst(leaves,std({color:0x35602a,roughness:1,flatShading:true}),list);
  } else {
    // lit city blocks
    const win=canvasTex(128,256,(g,w,h)=>{ g.fillStyle='#000'; g.fillRect(0,0,w,h); for(let y=6;y<h-6;y+=14)for(let x=6;x<w-8;x+=16){ if(r()<0.42){ g.fillStyle=r()<0.75?'#ffc66e':'#a8d0ff'; g.fillRect(x,y,9,8);} } });
    for(let v=0;v<4;v++){
      const w=14+v*3,h=18+v*11;
      inst(new THREE.BoxGeometry(w,h,w).translate(0,h/2,0),std({color:0x2a2c36,emissive:0xffffff,emissiveMap:win,emissiveIntensity:0.9,roughness:0.6}),
        free(scatter(55,w*0.8+2,110)).map(p=>({...p,a:Math.round(p.a/1.571)*1.571,s:1})),false);
    }
    palms(free(scatter(60,2,6)));
    const poles=[],lamps=[],pools=[];
    for(let i=0,k=0;i<track.n;i+=14,k++){ const s=k%2?1:-1, o=s*(track.limit+0.8);
      const x=track.x[i]+track.lx[i]*o, z=track.z[i]+track.lz[i]*o; poles.push({x,z});
      lamps.push({x:x-track.lx[i]*s*1.4,z:z-track.lz[i]*s*1.4,y:7.6});
      pools.push({x:track.x[i]+track.lx[i]*s*track.half*0.45,z:track.z[i]+track.lz[i]*s*track.half*0.45,y:0.05}); }
    inst(new THREE.CylinderGeometry(0.1,0.16,7.8,6).translate(0,3.9,0),steel,poles,false);
    inst(new THREE.SphereGeometry(0.4,8,6),new THREE.MeshBasicMaterial({color:new THREE.Color(0xffc474).multiplyScalar(2.5)}),lamps,false);
    const glow=canvasTex(128,128,(g)=>{ const gr=g.createRadialGradient(64,64,0,64,64,64); gr.addColorStop(0,'rgba(255,180,90,.55)'); gr.addColorStop(1,'rgba(255,180,90,0)'); g.fillStyle=gr; g.fillRect(0,0,128,128); },false);
    inst(new THREE.PlaneGeometry(17,17).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({map:glow,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false}),pools,false);
  }
  // distant hills
  if(track.def.theme!=='night'){
    const hill=std({color:track.def.theme==='desert'?0xb89462:0x4d6448,roughness:1,flatShading:true});
    for(let i=0;i<46;i++){ const a=i/46*6.283+r()*0.1, d=1300+r()*350, h=50+r()*110;
      const x=cx+Math.cos(a)*d, z=cz+Math.sin(a)*d;
      if(coast&&Math.cos(a)<-0.35) continue;
      if(track.def.theme==='desert'&&z>cz+500&&Math.abs(x-cx)<600) continue;
      add(new THREE.ConeGeometry(h*2.6,h,7),hill).position.set(x,h/2-3,z); }
  }

  return { scene, sun, sunDir, night, exposure:th.exposure,
    focus(x,z){ sun.target.position.set(x,0,z); sun.position.set(x+sunDir.x*150,Math.max(40,sunDir.y*150),z+sunDir.z*150); },
    dispose(){ scene.traverse(o=>{ o.geometry?.dispose(); for(const m of [o.material].flat()){ if(m){ m.map?.dispose(); m.emissiveMap?.dispose(); m.dispose(); } } }); envRT.dispose(); sun.shadow.map?.dispose(); } };
}
