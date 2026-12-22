import * as THREE from 'three';
import { canvasTex } from './util.js';
const SKIDS=1800, PUFFS=160;
export function createEffects(scene){
  const pos=new Float32Array(SKIDS*18); let head=0;
  const sg=new THREE.BufferGeometry(); sg.setAttribute('position',new THREE.BufferAttribute(pos,3));
  const skid=new THREE.Mesh(sg,new THREE.MeshBasicMaterial({color:0x08080a,transparent:true,opacity:0.5,depthWrite:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2}));
  skid.frustumCulled=false; scene.add(skid);
  const last=new Map();
  const tex=canvasTex(64,64,g=>{ const gr=g.createRadialGradient(32,32,2,32,32,32); gr.addColorStop(0,'rgba(255,255,255,.8)'); gr.addColorStop(1,'rgba(255,255,255,0)'); g.fillStyle=gr; g.fillRect(0,0,64,64); },false);
  const puffs=[...Array(PUFFS)].map(()=>{ const s=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false,opacity:0})); s.visible=false; scene.add(s); return {s,life:0,vx:0,vz:0}; });
  let p=0, acc=0;
  return {
    update(cars,dt,desert){
      acc+=dt; const emit=acc>0.035; if(emit) acc=0;
      for(const c of cars){
        const skidding=c.slip>0.35&&!c.surface, dust=c.surface&&c.speed>6;
        const sh=Math.sin(c.h),ch=Math.cos(c.h);
        [0.86,-0.86].forEach((l,w)=>{
          const x=c.x+sh*-1.38+ch*l, z=c.z+ch*-1.38-sh*l, key=c.id+':'+w, prev=last.get(key);
          if(skidding){
            const ox=ch*0.14, oz=-sh*0.14;
            if(prev&&Math.hypot(x-prev[0],z-prev[1])>0.4){
              if(Math.hypot(x-prev[0],z-prev[1])<4){
                const y=0.018, a=[prev[0]-prev[2],y,prev[1]-prev[3]], b=[prev[0]+prev[2],y,prev[1]+prev[3]], cc=[x-ox,y,z-oz], d=[x+ox,y,z+oz];
                pos.set([...a,...b,...cc,...b,...d,...cc],head*18); head=(head+1)%SKIDS; sg.attributes.position.needsUpdate=true;
              }
              last.set(key,[x,z,ox,oz]);
            } else if(!prev) last.set(key,[x,z,ox,oz]);
          } else last.delete(key);
          if(emit&&(skidding||dust)){
            const q=puffs[p=(p+1)%PUFFS]; q.life=1; q.s.visible=true; q.s.position.set(x,0.35,z);
            q.vx=c.vx*0.15+(Math.random()-0.5)*1.5; q.vz=c.vz*0.15+(Math.random()-0.5)*1.5;
            q.s.material.color.set(dust?(desert?0xd6b380:0x9a8a68):0xdddddd);
          }
        });
      }
      for(const q of puffs){ if(q.life<=0) continue; q.life-=dt*1.1;
        q.s.position.x+=q.vx*dt; q.s.position.z+=q.vz*dt; q.s.position.y+=dt*0.8;
        q.s.scale.setScalar(0.9+(1-q.life)*3.2); q.s.material.opacity=Math.max(0,q.life)*0.4; if(q.life<=0) q.s.visible=false; }
    },
    dispose(){ sg.dispose(); skid.material.dispose(); tex.dispose(); puffs.forEach(q=>q.s.material.dispose()); }
  };
}
