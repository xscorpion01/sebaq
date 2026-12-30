// driving line on the road: blue where you can push, amber at the limit, red where you have to brake
import * as THREE from 'three';

export function createLine(track,grip=1){
  const n=track.n, speed=track.speedProfile(1.15*grip,0.95*grip);        // what a clean lap can carry
  const pos=[], s=[], v=[], u=[], idx=[];
  for(let i=0;i<=n;i++){
    const k=i%n, a=(k+n-1)%n, b=(k+1)%n;
    let dx=track.rx[b]-track.rx[a], dz=track.rz[b]-track.rz[a]; const l=Math.hypot(dx,dz)||1; dx/=l; dz/=l;
    for(const side of [1,-1]){
      pos.push(track.rx[k]+dz*side*0.62, 0.022, track.rz[k]-dx*side*0.62);
      s.push(i*track.ds); v.push(speed[k]); u.push(side);
    }
    if(i<n){ const p=i*2; idx.push(p,p+1,p+2, p+1,p+3,p+2); }        // faces up, so the road mirror never sees it
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('aS',new THREE.Float32BufferAttribute(s,1));
  geo.setAttribute('aV',new THREE.Float32BufferAttribute(v,1));
  geo.setAttribute('aU',new THREE.Float32BufferAttribute(u,1));
  geo.setIndex(idx);
  const uniforms={ uS:{value:0}, uV:{value:0}, uLen:{value:track.length}, uBrakeOnly:{value:0} };
  const mat=new THREE.ShaderMaterial({ uniforms, transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-6, polygonOffsetUnits:-6,
    vertexShader:`attribute float aS, aV, aU; varying float vS, vV, vU;
      void main(){ vS=aS; vV=aV; vU=aU; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader:`uniform float uS, uV, uLen, uBrakeOnly; varying float vS, vV, vU;
      void main(){
        float d=mod(vS-uS+40.,uLen)-40.;                                  // metres ahead of the car
        float fade=smoothstep(3.5,9.,d)*(1.-smoothstep(95.,150.,d));
        if(fade<=0.) discard;
        float phase=(vS+abs(vU)*0.85)/3.4, f=fract(phase), w=fwidth(phase)+1e-4;
        float chevron=mix(smoothstep(0.,w,f)*(1.-smoothstep(0.5-w,0.5,f)), 0.5, clamp((w-0.12)*5.,0.,1.));
        float over=uV-vV;                                                 // m/s faster than this spot allows
        float warm=smoothstep(-7.,-1.5,over);
        vec3 c=mix(vec3(0.02,0.42,1.0), vec3(1.0,0.55,0.0), warm);
        c=mix(c, vec3(1.0,0.02,0.0), smoothstep(0.5,5.,over));
        float a=chevron*(1.-smoothstep(0.78,1.,abs(vU)))*fade*mix(0.5,0.85,warm)*mix(1.,warm,uBrakeOnly);
        gl_FragColor=vec4(c,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const mesh=new THREE.Mesh(geo,mat); mesh.renderOrder=2; mesh.visible=false;
  return {
    mesh,
    // mode: 0 off, 1 braking zones only, 2 full line
    show(at,velocity,mode){ mesh.visible=mode>0; uniforms.uS.value=at; uniforms.uV.value=velocity; uniforms.uBrakeOnly.value=mode===1?1:0; },
  };
}
