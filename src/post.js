// Cinematic pipeline, run once per split-screen view:
// HDR scene (MSAA) -> ambient occlusion -> bloom -> sun shafts -> grade to screen.
import * as THREE from 'three';

const VERT=`varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;
const tri=new THREE.BufferGeometry();
tri.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0],3));
tri.setAttribute('uv',new THREE.Float32BufferAttribute([0,0, 2,0, 0,2],2));
const quad=new THREE.Mesh(tri); quad.frustumCulled=false;
const flatCam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);

const pass=(uniforms,fragment,extra={})=>new THREE.ShaderMaterial({uniforms:Object.fromEntries(Object.entries(uniforms).map(([k,v])=>[k,{value:v}])),
  vertexShader:VERT, fragmentShader:'varying vec2 vUv;\n'+fragment, depthTest:false, depthWrite:false, toneMapped:false, ...extra});

const AO=()=>pass({tDepth:null,proj:new THREE.Matrix4(),invProj:new THREE.Matrix4(),texel:new THREE.Vector2()},`
uniform sampler2D tDepth; uniform mat4 proj, invProj; uniform vec2 texel;
vec3 viewPos(vec2 uv){ vec4 p=invProj*vec4(uv*2.-1., texture2D(tDepth,uv).x*2.-1., 1.); return p.xyz/p.w; }
void main(){
  float d=texture2D(tDepth,vUv).x; if(d>=0.99999){ gl_FragColor=vec4(1.); return; }
  vec3 p=viewPos(vUv);
  vec3 l=viewPos(vUv-vec2(texel.x,0.))-p, r=viewPos(vUv+vec2(texel.x,0.))-p, b=viewPos(vUv-vec2(0.,texel.y))-p, t=viewPos(vUv+vec2(0.,texel.y))-p;
  vec3 dx=abs(l.z)<abs(r.z)?-l:r, dy=abs(b.z)<abs(t.z)?-b:t;
  vec3 n=normalize(cross(dx,dy));
  float radius=0.9, rUv=radius*proj[1][1]/(-p.z)*0.5;
  if(rUv<texel.y*2.||-p.z>140.){ gl_FragColor=vec4(1.); return; }
  rUv=min(rUv,0.12);
  float noise=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))));
  float occ=0.;
  for(int i=0;i<12;i++){
    float f=(float(i)+0.5)/12., a=float(i)*2.39996+noise*6.2831;
    vec2 o=vec2(cos(a)*proj[0][0]/proj[1][1], sin(a))*rUv*sqrt(f);
    vec3 v=viewPos(vUv+o)-p; float d2=dot(v,v);
    occ+=max(0.,dot(n,v)*inversesqrt(d2+1e-4)-0.12)*max(0.,1.-d2/(radius*radius*2.));
  }
  float ao=clamp(1.-occ/12.*2.6,0.,1.);
  gl_FragColor=vec4(vec3(mix(ao,1.,smoothstep(80.,140.,-p.z))),1.);
}`);

const AOBLUR=()=>pass({tAO:null,tDepth:null,texel:new THREE.Vector2(),near:0.2,far:9000},`
uniform sampler2D tAO,tDepth; uniform vec2 texel; uniform float near,far;
float lin(vec2 uv){ float d=texture2D(tDepth,uv).x; return near*far/(far-d*(far-near)); }
void main(){
  float c=lin(vUv), sum=0., w=0.;
  for(int x=-2;x<2;x++) for(int y=-2;y<2;y++){ vec2 uv=vUv+(vec2(x,y)+0.5)*texel; float k=max(0.001,1.-abs(lin(uv)-c)/(0.03*c+0.1)); sum+=texture2D(tAO,uv).x*k; w+=k; }
  gl_FragColor=vec4(vec3(sum/w),1.);
}`);

const DOWN=()=>pass({tex:null,texel:new THREE.Vector2(),threshold:0},`
uniform sampler2D tex; uniform vec2 texel; uniform float threshold;
vec3 s(float x,float y){ return min(texture2D(tex,vUv+texel*vec2(x,y)).rgb,vec3(9.)); }
void main(){
  vec3 c=s(0.,0.)*0.125+(s(-2.,-2.)+s(2.,-2.)+s(-2.,2.)+s(2.,2.))*0.03125+(s(0.,-2.)+s(-2.,0.)+s(2.,0.)+s(0.,2.))*0.0625+(s(-1.,-1.)+s(1.,-1.)+s(-1.,1.)+s(1.,1.))*0.125;
  if(threshold>0.){ float b=max(c.r,max(c.g,c.b)); float soft=clamp(b-threshold*0.6,0.,threshold*0.8); soft=soft*soft/(threshold*1.6+1e-4); c*=max(soft,b-threshold)/max(b,1e-4); }
  gl_FragColor=vec4(c,1.);
}`);
const UP=()=>pass({tex:null,texel:new THREE.Vector2(),strength:1},`
uniform sampler2D tex; uniform vec2 texel; uniform float strength;
vec3 s(float x,float y){ return texture2D(tex,vUv+texel*vec2(x,y)).rgb; }
void main(){
  vec3 c=s(0.,0.)*4.+(s(-1.,0.)+s(1.,0.)+s(0.,-1.)+s(0.,1.))*2.+s(-1.,-1.)+s(1.,-1.)+s(-1.,1.)+s(1.,1.);
  gl_FragColor=vec4(c/16.*strength,1.);
}`,{blending:THREE.AdditiveBlending,transparent:true});

const RAYS=()=>pass({tColor:null,tDepth:null,sun:new THREE.Vector2(),aspect:1},`
uniform sampler2D tColor,tDepth; uniform vec2 sun; uniform float aspect;
void main(){
  vec2 step=(sun-vUv)/40.; vec2 uv=vUv; vec3 sum=vec3(0.); float decay=1.;
  float noise=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715)))); uv+=step*noise;
  for(int i=0;i<40;i++){
    if(texture2D(tDepth,uv).x>=0.99999){ vec2 q=(uv-sun)*vec2(aspect,1.); sum+=min(texture2D(tColor,uv).rgb,vec3(2.2))*exp(-dot(q,q)*44.)*decay; }
    decay*=0.965; uv+=step;
  }
  gl_FragColor=vec4(sum/30.,1.);
}`);

const FINAL=()=>pass({tColor:null,tAO:null,tBloom:null,tRays:null,tDepth:null,useAO:0,bloom:0.2,rays:0,exposure:1,speed:0,time:0,drops:0,rewind:0,near:0.2,far:9000,dof:0,focus:8,bars:0,
  saturation:1.08,contrast:1.05,tint:new THREE.Vector3(1,1,1),shadows:new THREE.Vector3(0,0,0),sun:new THREE.Vector2(),flare:0,aspect:1},`
uniform sampler2D tColor,tAO,tBloom,tRays,tDepth;
uniform float useAO,bloom,rays,exposure,speed,time,saturation,contrast,flare,aspect,drops,rewind,near,far,dof,focus,bars; uniform vec3 tint,shadows; uniform vec2 sun;
float viewZ(vec2 uv){ return near*far/(far-texture2D(tDepth,uv).x*(far-near)); }
float confusion(float z){ return clamp(abs(1./focus-1./z)*dof-0.1,0.,1.); }        // how out of focus a point at this depth is
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
// drops on the glass: bend the picture behind each bead; the wiper sweep clears them and they collect again
vec2 glass(vec2 uv){
  vec2 p=uv*vec2(aspect,1.);
  float sweep=atan(p.x-0.5*aspect,p.y+0.15)/2.6+0.5;          // angle around the wiper pivot, 0..1
  float since=fract(time/2.4-sweep*0.45);                      // time since the blade passed this spot
  vec2 off=vec2(0.);
  for(int layer=0;layer<2;layer++){
    vec2 g=p*(layer==0?13.:27.)+float(layer)*17.3, c=floor(g), f=fract(g)-0.5;
    float h=hash(c); if(h>0.45||since<h*1.6) continue;
    vec2 q=f-(vec2(hash(c+1.3),hash(c+7.1))-0.5)*0.45;
    q.y*=0.85;
    float d=length(q)/(0.09+0.17*hash(c+3.7)); if(d<1.) off-=q*(1.-d*d*d)*(layer==0?0.075:0.045);
  }
  return off;
}
vec3 aces(vec3 c){
  c*=exposure/0.6;
  c=mat3(0.59719,0.07600,0.02840, 0.35458,0.90834,0.13383, 0.04823,0.01566,0.83777)*c;
  c=(c*(c+0.0245786)-0.000090537)/(c*(0.983729*c+0.4329510)+0.238081);
  return clamp(mat3(1.60475,-0.10208,-0.00327, -0.53108,1.10813,-0.07276, -0.07367,-0.00605,1.07602)*c,0.,1.);
}
void main(){
  vec2 at=vUv; float bead=0.;
  if(drops>0.5){
    float z=near*far/(far-texture2D(tDepth,vUv).x*(far-near));
    if(z>2.8){ vec2 off=glass(vUv); at+=off; bead=min(1.,length(off)*40.); }     // not over the cabin itself
  }
  vec2 d=at-vec2(0.5,0.46); float edge=smoothstep(0.12,0.72,length(d*vec2(1.,1.15)));
  float amt=speed*edge*edge;
  vec3 c=vec3(0.);
  float noise=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))));
  if(amt>0.0008){
    for(int i=0;i<10;i++){ float k=(float(i)+noise)/10.; c+=texture2D(tColor,at-d*amt*k).rgb; }
    c/=10.;
  } else c=texture2D(tColor,at).rgb;
  // a touch of lens fringing toward the corners
  float ca=dot(d,d)*0.0035;
  c.r=mix(c.r,texture2D(tColor,at-d*ca).r,0.6*(1.-edge*speed*8.)); c.b=mix(c.b,texture2D(tColor,at+d*ca).b,0.6*(1.-edge*speed*8.));
  c+=vec3(0.035,0.04,0.055)*bead;
  float soft=0.;
  if(dof>0.){                        // photo mode: the lens's depth of field, gathered over a disc
    float z0=viewZ(at), sum=1.; soft=confusion(z0);
    for(int i=0;i<64;i++){
      float r=sqrt((float(i)+0.5)/64.), a=float(i)*2.39996+noise*6.2831;
      vec2 uv=at+vec2(cos(a)/aspect,sin(a))*r*0.022;
      float z=viewZ(uv), k=confusion(z);
      if(z>z0) k=min(k,soft);        // what is behind only shows through as far as this point is blurred itself
      k=smoothstep(r-0.15,r+0.05,k); c+=texture2D(tColor,uv).rgb*k; sum+=k;
    }
    c/=sum;
  }
  if(useAO>0.5) c*=mix(1.,texture2D(tAO,vUv).x,0.92*(1.-soft));
  c+=texture2D(tBloom,vUv).rgb*bloom;
  if(rays>0.) c+=texture2D(tRays,vUv).rgb*rays;
  if(flare>0.){
    float vis=step(0.99999,texture2D(tDepth,sun).x)*step(abs(sun.x-0.5),0.5)*step(abs(sun.y-0.5),0.5);
    vec2 q=(vUv-sun)*vec2(aspect,1.);
    c+=vec3(1.,0.82,0.6)*vis*flare*(exp(-dot(q,q)*60.)*0.5+exp(-abs(q.y)*90.)*exp(-q.x*q.x*4.)*0.18);
    vec2 g=(vUv-(vec2(1.)-sun))*vec2(aspect,1.); float r=length(g);
    c+=vec3(0.35,0.5,1.)*vis*flare*(smoothstep(0.085,0.07,r)*smoothstep(0.045,0.075,r))*0.09;
  }
  c=aces(c);
  float l=dot(c,vec3(0.2126,0.7152,0.0722));
  c=mix(vec3(l),c,saturation)*tint+shadows*(1.-l)*(1.-l);
  c=clamp((c-0.5)*contrast+0.5,0.,1.);
  if(rewind>0.5){ float grey=dot(c,vec3(0.299,0.587,0.114)); c=mix(c,vec3(grey)*vec3(0.82,0.92,1.12),0.75)*(0.9+0.1*sin(vUv.y*420.+time*40.)); }   // old tape running backwards
  vec2 v=(vUv-0.5)*vec2(aspect>1.?1.:aspect,1.);
  c*=1.-smoothstep(0.35,0.95,length(v))*(0.34+speed*4.);
  c=mix(c*12.92,1.055*pow(c,vec3(1./2.4))-0.055,step(0.0031308,c));
  gl_FragColor=vec4((c+(noise-0.5)/255.)*step(bars,vUv.y)*step(vUv.y,1.-bars),1.);
}`);

export function createPost(renderer){
  const mats={ao:AO(),aoBlur:AOBLUR(),down:DOWN(),up:UP(),rays:RAYS(),final:FINAL()};
  const sets=new Map(), v=new THREE.Vector3();
  const rt=(w,h,o={})=>new THREE.WebGLRenderTarget(Math.max(1,w|0),Math.max(1,h|0),{type:THREE.HalfFloatType,depthBuffer:false,...o});
  function targets(w,h){
    const key=w+'x'+h; let t=sets.get(key); if(t) return t;
    if(sets.size>5){ sets.forEach(free); sets.clear(); }
    const main=rt(w,h,{depthBuffer:true,samples:4}); main.depthTexture=new THREE.DepthTexture(w,h,THREE.UnsignedIntType);
    t={ main, ao:rt(w/2,h/2,{type:THREE.UnsignedByteType}), aoBlur:rt(w/2,h/2,{type:THREE.UnsignedByteType}), rays:rt(w/4,h/4),
      mips:[2,4,8,16,32].map(k=>rt(w/k,h/k)) };
    sets.set(key,t); return t;
  }
  function free(t){ t.main.depthTexture.dispose(); [t.main,t.ao,t.aoBlur,t.rays,...t.mips].forEach(x=>x.dispose()); }
  function draw(mat,target,values,clear=false){
    for(const [k,val] of Object.entries(values)) mat.uniforms[k].value=val;
    quad.material=mat; renderer.setRenderTarget(target); if(clear) renderer.clear(); renderer.render(quad,flatCam);
  }
  return {
    // rect = [x, y from bottom, width, height] in CSS pixels
    render(scene,camera,rect,level,look){
      const pr=renderer.getPixelRatio(), W=Math.floor(rect[2]*pr), H=Math.floor(rect[3]*pr);
      const t=targets(W,H), autoClear=renderer.autoClear;
      renderer.setRenderTarget(t.main); renderer.clear(); renderer.render(scene,camera);
      renderer.autoClear=false;
      const depth=t.main.depthTexture;
      if(level>=2){
        mats.ao.uniforms.proj.value.copy(camera.projectionMatrix); mats.ao.uniforms.invProj.value.copy(camera.projectionMatrixInverse);
        mats.ao.uniforms.texel.value.set(2/W,2/H); draw(mats.ao,t.ao,{tDepth:depth});
        mats.aoBlur.uniforms.texel.value.set(2/W,2/H); draw(mats.aoBlur,t.aoBlur,{tAO:t.ao.texture,tDepth:depth,near:camera.near,far:camera.far});
      }
      let src=t.main;
      t.mips.forEach((m,i)=>{ mats.down.uniforms.texel.value.set(1/src.width,1/src.height); draw(mats.down,m,{tex:src.texture,threshold:i?0:look.threshold}); src=m; });
      for(let i=t.mips.length-1;i>0;i--){ mats.up.uniforms.texel.value.set(1/t.mips[i].width,1/t.mips[i].height); draw(mats.up,t.mips[i-1],{tex:t.mips[i].texture,strength:0.85}); }
      // where is the sun on screen?
      v.copy(camera.position).addScaledVector(look.sunDir,1000).project(camera);
      const sunFront=v.z<1&&!look.night&&Math.abs(v.x)<1.6&&Math.abs(v.y)<1.6;
      mats.final.uniforms.sun.value.set(v.x*0.5+0.5,v.y*0.5+0.5);
      const shafts=level>=3&&sunFront;
      if(shafts){ mats.rays.uniforms.sun.value.copy(mats.final.uniforms.sun.value); draw(mats.rays,t.rays,{tColor:t.main.texture,tDepth:depth,aspect:W/H}); }
      renderer.setRenderTarget(null);
      renderer.setViewport(...rect); renderer.setScissor(...rect); renderer.setScissorTest(true);
      const u=mats.final.uniforms;
      u.tint.value.set(...look.tint); u.shadows.value.set(...look.shadows);
      for(const [k,val] of Object.entries({tColor:t.main.texture,tAO:t.aoBlur.texture,tBloom:t.mips[0].texture,tRays:t.rays.texture,tDepth:depth,
        useAO:level>=2?1:0,bloom:look.bloom,rays:shafts?look.rays:0,exposure:look.exposure,speed:look.speed||0,time:look.time||0,drops:look.drops?1:0,rewind:look.rewind||0,near:camera.near,far:camera.far,
        saturation:look.saturation,contrast:look.contrast,flare:sunFront?look.flare:0,aspect:W/H,dof:look.dof||0,focus:look.focus||8,bars:look.bars||0})) u[k].value=val;
      quad.material=mats.final; renderer.render(quad,flatCam);
      renderer.autoClear=autoClear;
    },
    // let go of render targets no longer needed, such as the big ones used for a photo
    trim(){ sets.forEach(free); sets.clear(); },
    dispose(){ sets.forEach(free); sets.clear(); Object.values(mats).forEach(m=>m.dispose()); }
  };
}
