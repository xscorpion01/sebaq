import * as THREE from 'three';
export function rng(seed){ return ()=>{ seed=(seed*16807)%2147483647; return (seed-1)/2147483646; }; }
export function canvasTex(w,h,draw,repeat=true){
  const c=document.createElement('canvas'); c.width=w; c.height=h; draw(c.getContext('2d'),w,h);
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=8;
  if(repeat){ t.wrapS=t.wrapT=THREE.RepeatWrapping; }
  return t;
}
export function noiseFill(g,w,h,base,amp,n,size,r){
  g.fillStyle=`rgb(${base})`; g.fillRect(0,0,w,h);
  for(let i=0;i<n;i++){
    const k=(r()-0.5)*amp; g.fillStyle=`rgb(${base[0]+k|0},${base[1]+k|0},${base[2]+k|0})`;
    g.fillRect(r()*w,r()*h,size*(0.5+r()),size*(0.5+r()));
  }
}
