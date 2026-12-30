// skid marks, tyre smoke, dust, wet spray, sparks, exhaust pops and headlight beams
import * as THREE from 'three';
const SKIDS=1800;

// one draw call per pool: every particle is a soft round point sized in metres
function pool(scene,count,blending){
  const pos=new Float32Array(count*3), col=new Float32Array(count*4), size=new Float32Array(count);
  const geo=new THREE.BufferGeometry();
  const attr=(name,array,n)=>{ const a=new THREE.BufferAttribute(array,n); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name,a); return a; };
  const attrs=[attr('position',pos,3),attr('tint',col,4),attr('size',size,1)];
  const mat=new THREE.ShaderMaterial({ transparent:true, depthWrite:false, blending, uniforms:{uScale:{value:500}},
    vertexShader:`attribute float size; attribute vec4 tint; uniform float uScale; varying vec4 vTint;
      void main(){ vTint=tint; vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv;
        gl_PointSize=size>0.?clamp(size*uScale*projectionMatrix[1][1]/max(0.1,-mv.z),1.,480.):0.; }`,
    fragmentShader:`varying vec4 vTint; void main(){ float a=smoothstep(0.5,0.08,length(gl_PointCoord-0.5));
      gl_FragColor=vec4(vTint.rgb,vTint.a*a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
  const points=new THREE.Points(geo,mat); points.frustumCulled=false; scene.add(points);
  const view=new THREE.Vector4();
  points.onBeforeRender=renderer=>{ renderer.getCurrentViewport(view); mat.uniforms.uScale.value=view.w*0.5; mat.uniformsNeedUpdate=true; };
  const list=Array.from({length:count},()=>({life:0})); let next=0;
  return {
    emit(o){ const i=next=(next+1)%count; Object.assign(list[i],{vx:0,vy:0,vz:0,grow:0,gravity:0,drag:0,alpha:1},o,{max:o.life}); },
    update(dt){
      for(let i=0;i<count;i++){
        const q=list[i];
        if(q.life<=0){ size[i]=0; continue; }
        q.life-=dt;
        const k=Math.max(0,q.life/q.max), slow=Math.max(0,1-q.drag*dt);
        q.vx*=slow; q.vz*=slow; q.vy-=q.gravity*dt;
        q.x+=q.vx*dt; q.y+=q.vy*dt; q.z+=q.vz*dt;
        if(q.gravity&&q.y<0.03){ q.y=0.03; q.vy*=-0.35; }
        pos[i*3]=q.x; pos[i*3+1]=q.y; pos[i*3+2]=q.z;
        col[i*4]=q.color.r; col[i*4+1]=q.color.g; col[i*4+2]=q.color.b;
        col[i*4+3]=q.alpha*Math.min(1,k*1.6)*Math.min(1,(1-k)*8+0.25);
        size[i]=q.life>0?q.size+q.grow*(1-k):0;
      }
      for(const a of attrs) a.needsUpdate=true;
    },
    dispose(){ geo.dispose(); mat.dispose(); }
  };
}

// light thrown on the road by a pair of headlights
function beamTexture(){
  const w=128, h=256, c=document.createElement('canvas'); c.width=w; c.height=h;
  const g=c.getContext('2d'), img=g.createImageData(w,h);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    const t=y/(h-1), u=x/(w-1)-0.5;
    const along=Math.min(1,t/0.16)*Math.pow(1-t,1.7), sigma=0.055+0.16*t;
    const across=Math.exp(-(((u-0.085-0.05*t)/sigma)**2))+Math.exp(-(((u+0.085+0.05*t)/sigma)**2));
    const edge=Math.max(0,1-Math.pow(Math.abs(u)*2,4));
    const v=Math.min(255,along*across*edge*235), i=(y*w+x)*4;
    img.data[i]=img.data[i+1]=img.data[i+2]=v; img.data[i+3]=255;
  }
  g.putImageData(img,0,0);
  const tex=new THREE.CanvasTexture(c); tex.colorSpace=THREE.SRGBColorSpace; return tex;
}

export function createEffects(scene,{theme,cars:grid,wet=theme==='night'}){
  const night=theme==='night', desert=theme==='desert'||theme==='luxor';
  const pos=new Float32Array(SKIDS*18); let head=0;
  const sg=new THREE.BufferGeometry(); sg.setAttribute('position',new THREE.BufferAttribute(pos,3));
  const skid=new THREE.Mesh(sg,new THREE.MeshBasicMaterial({color:0x08080a,transparent:true,opacity:0.5,depthWrite:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2}));
  skid.frustumCulled=false; scene.add(skid);
  const smoke=pool(scene,700,THREE.NormalBlending), glow=pool(scene,420,THREE.AdditiveBlending);
  const colour=hex=>new THREE.Color(hex), hdr=(r,g,b)=>new THREE.Color(r,g,b);
  // in the rain sand throws up as mud, and the spray is a grey veil by day
  const TYRE=colour(0xdcdcdc), DUST=colour(wet?(desert?0x8a6e4c:0x5c5244):desert?0xd2b488:0x97896a), SPRAY=colour(night?0x9aa8c4:0xcfd6e0),
        SPARK=hdr(9,4.2,1.1), FLAME=hdr(7,2.4,0.5), BLUE=hdr(1.2,2.2,7);
  const last=new Map(), gears=new Map();

  const beams=[];
  let beamGeo, beamMat;
  if(night){
    beamGeo=new THREE.PlaneGeometry(9,26).rotateX(-Math.PI/2).translate(0,0.035,15);
    beamMat=new THREE.MeshBasicMaterial({map:beamTexture(),color:hdr(0.16,0.145,0.12),transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4});
    for(const c of grid){ const m=new THREE.Mesh(beamGeo,beamMat); c.model.group.add(m); beams.push(m); }
  }
  let acc=0;
  const rnd=(a,b)=>a+Math.random()*(b-a);

  return {
    update(cars,dt){
      acc+=dt; const emit=acc>0.033; if(emit) acc%=0.033;
      for(const c of cars){
        if(c.rewinding){ last.delete(c.id+':0'); last.delete(c.id+':1'); gears.delete(c.id); c.spark=null; continue; }     // no marks while running backwards
        const speed=c.speed, sh=Math.sin(c.h), ch=Math.cos(c.h);
        // a wet road takes no rubber and gives no tyre smoke: a sliding or splashing car just throws more water
        const skidding=!wet&&c.slip>0.35&&!c.surface, dust=c.surface&&speed>6, spray=wet&&!c.surface&&speed>14;
        const splash=wet&&!c.surface&&speed>9&&c.splash>0.45, thrown=spray?1+Math.min(1,c.slip)*0.8:0;
        const at=(side,back,y)=>({x:c.x+sh*back+ch*side, y, z:c.z+ch*back-sh*side});
        [0.86,-0.86].forEach((side,w)=>{
          const {x,z}=at(side,-1.38,0), key=c.id+':'+w, prev=last.get(key);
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
          if(!emit) return;
          const drift={vx:c.vx*0.18+rnd(-0.8,0.8), vz:c.vz*0.18+rnd(-0.8,0.8)};
          if(skidding) smoke.emit({x,y:0.3,z,...drift,vy:rnd(0.4,1.1),drag:1.2,life:rnd(0.8,1.3),size:0.7,grow:3.2,color:TYRE,alpha:0.3*Math.min(1,c.slip*1.6)});
          if(dust) smoke.emit({x,y:0.3,z,...drift,vy:rnd(0.3,1.2),drag:1,life:rnd(0.9,1.5),size:0.9,grow:3.8,color:DUST,alpha:0.42});
          if(spray) smoke.emit({x,y:0.25,z,vx:c.vx*0.55+rnd(-1,1),vz:c.vz*0.55+rnd(-1,1),vy:rnd(0.5,1.6),drag:2.2,life:rnd(0.35,0.6),size:0.45,grow:2.3*thrown,color:SPRAY,alpha:Math.min(0.16,speed*0.0032)*thrown});
          if(splash) smoke.emit({x,y:0.2,z,vx:c.vx*0.4+ch*side*rnd(1,3),vz:c.vz*0.4-sh*side*rnd(1,3),vy:rnd(1.4,3),gravity:7,drag:1.2,life:rnd(0.3,0.55),size:0.35,grow:1.7,color:SPRAY,alpha:Math.min(0.42,speed*0.012)*c.splash});
        });
        if(c.spark){
          const [x,z,hit]=c.spark; c.spark=null;
          for(let i=0,n=2+hit*9|0;i<n;i++) glow.emit({x,y:rnd(0.25,0.7),z,vx:c.vx*rnd(0.2,0.75)+rnd(-5,5),vz:c.vz*rnd(0.2,0.75)+rnd(-5,5),vy:rnd(0.5,5),gravity:14,life:rnd(0.2,0.55),size:rnd(0.07,0.15),color:SPARK});
        }
        const gear=gears.get(c.id);
        if(gear>0&&c.gear>gear&&c.throttle>0.7) for(const side of [0.38,-0.38]){
          for(let i=0;i<4;i++) glow.emit({...at(side,-2.2-i*0.12,0.46),vx:c.vx-sh*rnd(1,5),vz:c.vz-ch*rnd(1,5),vy:rnd(-0.2,0.3),life:rnd(0.07,0.14),size:rnd(0.2,0.42),grow:0.2,color:i?FLAME:BLUE,alpha:0.9});
        }
        gears.set(c.id,c.gear);
      }
      smoke.update(dt); glow.update(dt);
    },
    dispose(){ sg.dispose(); skid.material.dispose(); smoke.dispose(); glow.dispose(); beams.forEach(b=>b.removeFromParent()); beamGeo?.dispose(); beamMat?.map.dispose(); beamMat?.dispose(); }
  };
}
