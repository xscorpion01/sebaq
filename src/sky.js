// a painted sunrise sky (equirectangular, linear HDR) with the sun exactly where the light comes from
import * as THREE from 'three';

const smooth=(a,b,v)=>{ const t=Math.max(0,Math.min(1,(v-a)/(b-a))); return t*t*(3-2*t); };
const hash=(x,y)=>{ let h=Math.imul(x|0,374761393)+Math.imul(y|0,668265263)|0; h=Math.imul(h^(h>>>13),1274126177); return ((h^(h>>>16))>>>0)/4294967296; };
function noise(x,y){
  const i=Math.floor(x), j=Math.floor(y), fx=x-i, fy=y-j, sx=fx*fx*(3-2*fx), sy=fy*fy*(3-2*fy);
  const a=hash(i,j), b=hash(i+1,j), c=hash(i,j+1), d=hash(i+1,j+1);
  return a+(b-a)*sx+(c-a)*sy+(a-b-c+d)*sx*sy;
}
const fbm=(x,y)=>{ let v=0, amp=0.5; for(let o=0;o<5;o++){ v+=noise(x,y)*amp; x=x*2.03+17.1; y=y*2.11+9.2; amp*=0.5; } return v; };
const mix=(out,colour,t)=>{ out[0]+=(colour[0]-out[0])*t; out[1]+=(colour[1]-out[1])*t; out[2]+=(colour[2]-out[2])*t; return out; };

export function dawnSky(sun,W=2048,H=1024){
  const data=new Uint16Array(W*H*4), half=THREE.DataUtils.toHalfFloat, one=half(1);
  const flat=Math.hypot(sun.x,sun.z)||1, sx=sun.x/flat, sz=sun.z/flat;
  const horizon=[0,0,0], row=Math.floor(H*0.47);
  for(let y=0;y<H;y++){
    const el=(0.5-(y+0.5)/H)*Math.PI, ce=Math.cos(el), up=Math.sin(el);
    for(let x=0;x<W;x++){
      const ph=((x+0.5)/W-0.5)*Math.PI*2, dx=ce*Math.cos(ph), dz=ce*Math.sin(ph);
      const s=dx*sun.x+up*sun.y+dz*sun.z;                                      // cosine of the angle to the sun
      const toward=((Math.cos(ph)*sx+Math.sin(ph)*sz)+1)/2, warm=toward*toward*toward;
      const low=mix([0.78,0.5,0.62],[1.5,0.66,0.27],warm), middle=mix([0.34,0.43,0.78],[0.86,0.6,0.56],toward*toward);
      const h=Math.max(0,up);
      const c=h<0.14?mix(low,middle,smooth(0,0.14,h)):mix(middle,[0.075,0.16,0.43],smooth(0.14,0.8,h));
      if(s>0){ const halo=Math.pow(s,260)*2.2, wide=Math.pow(s,14)*0.42; c[0]+=halo*1.5+wide; c[1]+=halo*0.8+wide*0.46; c[2]+=halo*0.35+wide*0.18; }
      // high cloud streaks lit from below by the rising sun
      if(up>0.012&&up<0.62){
        const k=1/(up+0.11), u=dx*k, v=dz*k;
        const n=fbm(u*0.9+fbm(u*0.5,v*0.5)*1.8, v*2.6);
        const cover=smooth(0.5,0.8,n)*smooth(0.012,0.07,up)*(1-smooth(0.34,0.62,up));
        if(cover>0){
          const lit=mix([0.5,0.34,0.56],[1.75,0.72,0.36],toward*toward);
          const rim=Math.pow(Math.max(0,s),8); lit[0]+=rim*1.2; lit[1]+=rim*0.6; lit[2]+=rim*0.2;
          mix(c,lit,cover*0.88);
        }
      }
      // the sun's disk
      if(s>0.9995){ const d=smooth(0.99968,0.99982,s); c[0]+=38*d; c[1]+=22*d; c[2]+=9*d; }
      // under the horizon only reflections see it: warm earth
      if(up<0) mix(c,[0.16,0.11,0.075],smooth(0,0.12,-up));
      const i=(y*W+x)*4; data[i]=half(c[0]); data[i+1]=half(c[1]); data[i+2]=half(c[2]); data[i+3]=one;
      if(y===row) for(let k=0;k<3;k++) horizon[k]+=Math.min(2,c[k])/W;
    }
  }
  const tex=new THREE.DataTexture(data,W,H,THREE.RGBAFormat,THREE.HalfFloatType);
  Object.assign(tex,{mapping:THREE.EquirectangularReflectionMapping,colorSpace:THREE.LinearSRGBColorSpace,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,flipY:true,needsUpdate:true});
  return {tex,horizon:new THREE.Color(...horizon)};
}

// a rainy ceiling: low grey cloud, darker bellies, and a paler patch where the sun hides behind it
export function stormSky(sun,W=1024,H=512){
  const data=new Uint16Array(W*H*4), half=THREE.DataUtils.toHalfFloat, one=half(1);
  const horizon=[0,0,0], row=Math.floor(H*0.47);
  for(let y=0;y<H;y++){
    const el=(0.5-(y+0.5)/H)*Math.PI, ce=Math.cos(el), up=Math.sin(el);
    for(let x=0;x<W;x++){
      const ph=((x+0.5)/W-0.5)*Math.PI*2, dx=ce*Math.cos(ph), dz=ce*Math.sin(ph);
      const h=Math.max(0,up), s=Math.max(0,dx*sun.x+up*sun.y+dz*sun.z);
      const c=mix([0.34,0.37,0.41],[0.13,0.155,0.2],smooth(0,0.75,h));
      // the cloud deck, seen flatter and flatter toward the horizon
      const k=1/(h+0.16), u=dx*k, v=dz*k;
      const big=fbm(u*0.85+3.1, v*0.85+7.7), fine=fbm(u*2.6+fbm(u,v)*1.6, v*2.6);
      const dark=smooth(0.42,0.68,big*0.65+fine*0.35), pale=smooth(0.5,0.78,fine)*(1-dark), far=smooth(0.02,0.16,h);
      mix(c,[0.055,0.066,0.088],dark*0.82*far); mix(c,[0.55,0.57,0.61],pale*0.7*far);
      const glow=(Math.pow(s,10)*0.34+Math.pow(s,90)*0.3)*(1-dark*0.7); c[0]+=glow*1.05; c[1]+=glow; c[2]+=glow*0.95;
      if(up<0) mix(c,[0.055,0.052,0.05],smooth(0,0.1,-up));
      const i=(y*W+x)*4; data[i]=half(c[0]); data[i+1]=half(c[1]); data[i+2]=half(c[2]); data[i+3]=one;
      if(y===row) for(let n=0;n<3;n++) horizon[n]+=c[n]/W;
    }
  }
  const tex=new THREE.DataTexture(data,W,H,THREE.RGBAFormat,THREE.HalfFloatType);
  Object.assign(tex,{mapping:THREE.EquirectangularReflectionMapping,colorSpace:THREE.LinearSRGBColorSpace,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,flipY:true,needsUpdate:true});
  return {tex,horizon:new THREE.Color(...horizon)};
}
