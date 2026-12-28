// procedurally painted surfaces (albedo, normal, foliage, signs)
import * as THREE from 'three';
import { rng, canvasTex } from './util.js';

// tileable value noise, fbm in [0,1]
export function fbm(size,base,octaves,r){
  const out=new Float32Array(size*size); let amp=1, total=0, cells=base;
  for(let o=0;o<octaves;o++){
    const grid=Float32Array.from({length:cells*cells},()=>r());
    for(let y=0;y<size;y++){
      const fy=y/size*cells, y0=fy|0, ty=fy-y0, sy=ty*ty*(3-2*ty);
      for(let x=0;x<size;x++){
        const fx=x/size*cells, x0=fx|0, tx=fx-x0, sx=tx*tx*(3-2*tx), x1=(x0+1)%cells, y1=(y0+1)%cells;
        const a=grid[y0*cells+x0]+(grid[y0*cells+x1]-grid[y0*cells+x0])*sx, b=grid[y1*cells+x0]+(grid[y1*cells+x1]-grid[y1*cells+x0])*sx;
        out[y*size+x]+=(a+(b-a)*sy)*amp;
      }
    }
    total+=amp; amp*=0.55; cells*=2;
  }
  for(let i=0;i<out.length;i++) out[i]/=total;
  return out;
}
export function dataTex(size,fill,srgb=true){
  const d=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++){ const c=fill(x,y,y*size+x), i=(y*size+x)*4; d[i]=c[0]; d[i+1]=c[1]; d[i+2]=c[2]; d[i+3]=c[3]??255; }
  const t=new THREE.DataTexture(d,size,size); t.wrapS=t.wrapT=THREE.RepeatWrapping;
  t.magFilter=THREE.LinearFilter; t.minFilter=THREE.LinearMipmapLinearFilter; t.generateMipmaps=true; t.anisotropy=8;
  if(srgb) t.colorSpace=THREE.SRGBColorSpace; t.needsUpdate=true; return t;
}
export function normalFrom(h,size,strength){
  return dataTex(size,(x,y)=>{
    const dx=(h[y*size+(x+1)%size]-h[y*size+(x+size-1)%size])*strength, dy=(h[((y+1)%size)*size+x]-h[((y+size-1)%size)*size+x])*strength, l=Math.hypot(dx,dy,1);
    return [(-dx/l*0.5+0.5)*255,(-dy/l*0.5+0.5)*255,(1/l*0.5+0.5)*255];
  },false);
}
export function asphalt(){
  const r=rng(77), S=512, big=fbm(S,4,4,r), grain=fbm(S,128,2,r), stones=fbm(S,256,1,r);
  const map=dataTex(S,(x,y,i)=>{
    const speck=stones[i]>0.76?17:stones[i]<0.22?-11:0;
    const v=73+(big[i]-0.5)*26+(grain[i]-0.5)*26+speck;
    return [v+1,v+1,v+1];
  });
  const h=grain.map((g,i)=>g*0.6+stones[i]*0.4);
  return { map, normal:normalFrom(h,S,1.5) };
}
export function sand(){
  const r=rng(31), S=512, big=fbm(S,4,5,r), warp=fbm(S,8,3,r), fine=fbm(S,128,2,r);
  const map=dataTex(S,(x,y,i)=>{ const v=(big[i]-0.5)*44+(fine[i]-0.5)*30; return [190+v,164+v*0.92,124+v*0.78]; });
  const h=new Float32Array(S*S); for(let y=0;y<S;y++) for(let x=0;x<S;x++){ const i=y*S+x; h[i]=Math.sin((y/S*22+warp[i]*6)*Math.PI*2)*0.14+fine[i]*0.42; }
  return { map, normal:normalFrom(h,S,1.2) };
}
export function scrub(){
  const r=rng(53), S=512, big=fbm(S,4,5,r), mid=fbm(S,32,3,r), fine=fbm(S,128,2,r);
  const map=dataTex(S,(x,y,i)=>{ const dry=Math.max(0,Math.min(1,(big[i]-0.45)*4)), v=(mid[i]-0.5)*55+(fine[i]-0.5)*55; return [78+dry*62+v,104+dry*18+v,46+dry*24+v*0.6]; });
  return { map, normal:normalFrom(fine,S,2) };
}
// foliage cut-outs
export const frondTex=()=>canvasTex(128,512,g=>{
  g.strokeStyle='#8a7a34'; g.lineWidth=5; g.beginPath(); g.moveTo(64,512); g.lineTo(64,20); g.stroke();
  const r=rng(5);
  for(let y=14;y<500;y+=9) for(const s of [-1,1]){
    const len=60*Math.sin(Math.PI*Math.min(1,(y+30)/540))+6;
    g.strokeStyle=`hsl(${82+r()*26},${45+r()*20}%,${22+r()*16}%)`; g.lineWidth=5+r()*3; g.lineCap='round';
    g.beginPath(); g.moveTo(64,y); g.quadraticCurveTo(64+s*len*0.6,y-4,64+s*len,y-26-r()*14); g.stroke();
  }
},false);
export const leafTex=(hue)=>canvasTex(256,256,g=>{
  const r=rng(9);
  for(let i=0;i<900;i++){ const a=r()*6.283, d=Math.sqrt(r())*112, x=128+Math.cos(a)*d, y=128+Math.sin(a)*d*0.85;
    g.fillStyle=`hsl(${hue+r()*26},${34+r()*26}%,${16+r()*22+(128-y)*0.07}%)`; g.save(); g.translate(x,y); g.rotate(r()*6.283); g.beginPath(); g.ellipse(0,0,10+r()*6,4+r()*3,0,0,7); g.fill(); g.restore(); }
},false);
export const tuftTex=(hue,light)=>canvasTex(256,128,g=>{
  const r=rng(13);
  for(let i=0;i<190;i++){ const x=30+r()*196, h=30+r()*90*(1-Math.abs(x-128)/150);
    g.strokeStyle=`hsl(${hue+r()*18},${30+r()*22}%,${light+r()*20}%)`; g.lineWidth=1.5+r()*2.5;
    g.beginPath(); g.moveTo(x,128); g.quadraticCurveTo(x+(r()-0.5)*20,128-h*0.6,x+(r()-0.5)*56,128-h); g.stroke(); }
},false);
export const fenceTex=()=>canvasTex(64,64,g=>{ g.strokeStyle='rgba(120,128,140,.92)'; g.lineWidth=1.7; for(let k=-64;k<=128;k+=16){ g.beginPath(); g.moveTo(k,0); g.lineTo(k+64,64); g.moveTo(k,64); g.lineTo(k+64,0); g.stroke(); } });
// trackside advertising for made-up businesses: Arabic name, background, lettering, English name
export const BRANDS=[['بنزين الصقر','#0b3d91','#ffd23f','Falcon Fuel'],['كاوتش النمر','#151515','#ff8c1a','Tiger Tyres'],['شاي العصاري','#8f1d1d','#fff1d0','Sunset Tea'],['عصير القصب أبو علي','#1f6b2a','#f4ffd8','Abu Ali Cane Juice'],['كشري الأسطى','#e9e4d8','#b0201a','El Osta Koshary'],['سباق GP','#d81f26','#ffffff','Sebaq GP']];
export const signTex=([name,bg,fg])=>canvasTex(512,96,(g,w,h)=>{ g.fillStyle=bg; g.fillRect(0,0,w,h); g.fillStyle=fg; g.fillRect(0,0,w,6); g.fillRect(0,h-6,w,6);
  g.font='bold 54px sans-serif'; g.textAlign='center'; g.textBaseline='middle'; g.fillText(name,w/2,h/2+3,w-30); },false);
export function facade(variant){
  const r=rng(101+variant*13), lit=[['#ffcf85','#ffb65c'],['#cfe4ff','#8fb8ff'],['#ffe9bd','#ffd27a']][variant%3];
  const rows=20, cols=8, W=256, H=640;
  const draw=(g,emissive)=>{
    g.fillStyle=emissive?'#000':['#3a3430','#2b303a','#4a3f36','#30343c'][variant%4]; g.fillRect(0,0,W,H);
    const q=rng(7+variant);
    for(let y=0;y<rows;y++){ const floorLit=q(); for(let x=0;x<cols;x++){
      const on=q()<(floorLit>0.85?0.85:0.3), px=x*32+6, py=y*32+7;
      if(emissive){ if(on){ g.fillStyle=lit[q()*2|0]; g.globalAlpha=0.45+q()*0.55; g.fillRect(px,py,20,18); g.globalAlpha=1; g.fillStyle='#000'; g.fillRect(px+9,py,2,18); if(q()<0.3) g.fillRect(px,py,20,7); } }
      else { g.fillStyle='#11151d'; g.fillRect(px,py,20,18); g.fillStyle='rgba(255,255,255,.12)'; g.fillRect(px-2,py+19,24,3); }
    } }
  };
  return { map:canvasTex(W,H,g=>draw(g,false)), glow:canvasTex(W,H,g=>draw(g,true)) };
}

// sixteen painted spectators (8 x 2 cells), drawn as camera-facing cards in the stands
export function crowdAtlas(){
  const W=96, H=160;
  return canvasTex(W*8,H*2,g=>{
    const r=rng(77), pick=l=>l[r()*l.length|0];
    const shirts=['#c4362b','#2455a8','#ded9cc','#23252e','#2f7a4e','#d99b20','#5d6b78','#763f86','#f0f0f0','#40332c','#b85d30','#25859a','#962030','#f2c63f','#ffffff','#e2583e'];
    const skins=['#c68863','#a86b45','#8d5524','#d9a579','#6f4326'], hair=['#17110d','#2a1a10','#0c0c0e','#4a2e17','#6d6a66'];
    const limb=(colour,width,...p)=>{ g.strokeStyle=colour; g.lineWidth=width; g.lineCap=g.lineJoin='round'; g.beginPath(); g.moveTo(p[0],p[1]); for(let i=2;i<p.length;i+=2) g.lineTo(p[i],p[i+1]); g.stroke(); };
    const oval=(x,y,rx,ry,colour,from=0,to=Math.PI*2)=>{ g.fillStyle=colour; g.beginPath(); g.ellipse(x,y,rx,ry,0,from,to); g.fill(); };
    for(let n=0;n<16;n++){
      g.save(); g.translate((n%8)*W,(n/8|0)*H); g.beginPath(); g.rect(1,1,W-2,H-2); g.clip();
      const shirt=shirts[n], skin=pick(skins), head=r(), up=n%5===2||n%7===4, flag=n===3||n===12;
      // lap, then torso with sloped shoulders
      limb(pick(['#22252e','#2b3550','#4a4038','#15161a']),17,36,150,36,128); limb('#1d2028',17,60,150,60,128);
      g.fillStyle=shirt; g.beginPath(); g.moveTo(31,134); g.lineTo(21,82); g.quadraticCurveTo(20,63,39,60); g.lineTo(57,60); g.quadraticCurveTo(76,63,75,82); g.lineTo(65,134); g.closePath(); g.fill();
      const side=g.createLinearGradient(20,0,76,0); side.addColorStop(0,'rgba(0,0,0,.42)'); side.addColorStop(0.35,'rgba(0,0,0,0)'); side.addColorStop(0.65,'rgba(255,255,255,.08)'); side.addColorStop(1,'rgba(0,0,0,.36)');
      g.fillStyle=side; g.fill();
      // arms: resting, or thrown up to cheer
      if(up||flag){ limb(shirt,13,25,76,12,52); limb(skin,9,12,52,16,22); oval(16,19,6,7,skin); }
      else { limb(shirt,13,25,76,19,108); limb(skin,9,19,108,36,126); }
      if(up){ limb(shirt,13,71,76,84,52); limb(skin,9,84,52,80,22); oval(80,19,6,7,skin); }
      else { limb(shirt,13,71,76,77,108); limb(skin,9,77,108,60,126); }
      // neck, head, then hair, cap or headscarf
      limb(skin,12,48,62,48,52);
      const scarf=head<0.22, scarfColour=pick(['#e7ddd0','#31415f','#7b2d3b','#1c1c22','#5a7f74']);
      if(scarf){ oval(48,38,19,21,scarfColour); g.fillStyle=scarfColour; g.beginPath(); g.moveTo(31,42); g.lineTo(34,72); g.lineTo(62,72); g.lineTo(65,42); g.fill(); }
      oval(48,37,13,16,skin);
      if(!scarf){
        if(head<0.45){ const cap=pick(shirts); oval(48,28,15,12,cap,Math.PI,Math.PI*2); g.fillStyle=cap; g.fillRect(34,26,28,5); }
        else if(head<0.93){ oval(48,30,14.5,12,pick(hair),Math.PI*0.95,Math.PI*2.05); }
      }
      oval(43,38,1.8,1.8,'#1b120d'); oval(53,38,1.8,1.8,'#1b120d');
      if(flag){
        limb('#d8d8d8',3,16,20,16,2);
        for(const [k,c] of ['#ce1126','#ffffff','#111111'].entries()){ g.fillStyle=c; g.fillRect(17,2+k*9,42,9); }
        oval(38,15.5,4,3.5,'#c8a02a');
      }
      g.restore();
    }
  },false);
}
