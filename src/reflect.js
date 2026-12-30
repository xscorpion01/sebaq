// planar mirror for the rain-slicked road
import * as THREE from 'three';
export function createReflection(scene,hidden,clock,strength=1){        // less by day: a grey sky mirrored at full strength glares
  const target=new THREE.WebGLRenderTarget(4,4,{type:THREE.HalfFloatType,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter});
  const cam=new THREE.PerspectiveCamera(), matrix=new THREE.Matrix4(), dir=new THREE.Vector3(), up=new THREE.Vector3(), size=new THREE.Vector2();
  const uniforms={ reflMap:{value:target.texture}, reflMatrix:{value:matrix}, reflOn:{value:0}, uTime:clock, reflGain:{value:strength} };
  function patch(mat,puddles){
    mat.onBeforeCompile=sh=>{
      Object.assign(sh.uniforms,uniforms,{puddleMap:{value:puddles}});
      sh.vertexShader='uniform mat4 reflMatrix; varying vec4 vRefl; varying vec3 vWorld;\n'+sh.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\n vWorld=(modelMatrix*vec4(transformed,1.)).xyz; vRefl=reflMatrix*vec4(vWorld,1.);');
      sh.fragmentShader=`uniform sampler2D reflMap, puddleMap; uniform float reflOn, uTime, reflGain; varying vec4 vRefl; varying vec3 vWorld;
        // expanding rings where drops hit standing water
        vec2 drops(vec2 p){ vec2 c=floor(p), f=fract(p)-0.5; float h=fract(sin(dot(c,vec2(127.1,311.7)))*43758.5453);
          float age=fract(uTime*1.4+h*7.); vec2 q=f-(vec2(h,fract(h*13.7))-0.5)*0.4; float d=length(q)+1e-4;
          float ring=sin((d-age*0.45)*70.)*smoothstep(0.07,0.,abs(d-age*0.45))*(1.-age);
          return q/d*ring; }
`+sh.fragmentShader.replace('#include <opaque_fragment>',
        `if(reflOn>0.5){
          float wet=smoothstep(0.52,0.66,texture2D(puddleMap,vWorld.xz*0.021).r);
          vec2 wob=(texture2D(normalMap,vNormalMapUv).xy-0.5)*mix(0.05,0.006,wet)+(drops(vWorld.xz*2.3)+drops(vWorld.xz*1.7+31.))*0.012*wet*step(length(cameraPosition-vWorld),45.);
          vec3 view=normalize(cameraPosition-vWorld);
          float fres=0.05+0.95*pow(1.-clamp(view.y,0.,1.),4.);
          vec3 refl=textureLod(reflMap,vRefl.xy/vRefl.w+wob,mix(3.2,0.6,wet)).rgb;
          outgoingLight=outgoingLight*(1.-0.45*wet)+refl*reflGain*mix(0.1,1.05,wet)*(0.22+fres);
        }
        #include <opaque_fragment>`);
    };
    mat.customProgramCacheKey=()=>'wet';
  }
  return {
    patch,
    off(){ uniforms.reflOn.value=0; },
    render(renderer,camera){
      renderer.getDrawingBufferSize(size);
      const w=Math.max(64,size.x/3|0), h=Math.max(64,Math.round(w/camera.aspect));
      if(target.width!==w||target.height!==h) target.setSize(w,h);
      camera.getWorldDirection(dir); up.set(0,1,0).applyQuaternion(camera.quaternion);
      cam.position.copy(camera.position); cam.position.y*=-1;
      cam.up.set(up.x,-up.y,up.z); cam.lookAt(cam.position.x+dir.x,cam.position.y-dir.y,cam.position.z+dir.z);
      cam.fov=camera.fov; cam.aspect=camera.aspect; cam.near=camera.near; cam.far=380; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      matrix.set(0.5,0,0,0.5, 0,0.5,0,0.5, 0,0,0.5,0.5, 0,0,0,1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
      uniforms.reflOn.value=0;
      hidden.forEach(o=>o.visible=false);
      renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene,cam); renderer.setRenderTarget(null);
      hidden.forEach(o=>o.visible=true);
      uniforms.reflOn.value=1;
    },
    dispose(){ target.dispose(); }
  };
}
