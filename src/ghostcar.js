// the ghost on screen: a see-through copy of the car, bright at its edges and faint in the middle
import * as THREE from 'three';
import { buildCar } from './carmodel.js';

export function buildGhostCar(quality){
  const model=buildCar('#66ccff',quality,{interior:false,near:30});
  const fade={value:1};
  const mat=new THREE.ShaderMaterial({ transparent:true, uniforms:{uFade:fade},
    vertexShader:`varying vec3 vN, vView;
      void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalMatrix*normal; vView=-mv.xyz; gl_Position=projectionMatrix*mv; }`,
    fragmentShader:`uniform float uFade; varying vec3 vN, vView;
      void main(){
        float rim=pow(1.-abs(dot(normalize(vN),normalize(vView))),2.);
        gl_FragColor=vec4(vec3(0.22,0.7,1.)*(0.45+rim*2.2), (0.16+rim*0.62)*uFade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  model.group.traverse(o=>{ if(!o.isMesh) return; if(o.name==='blob'){ o.visible=false; return; } o.material=mat; o.castShadow=o.receiveShadow=false; });
  model.group.visible=false;
  return {
    group:model.group,
    hide(){ model.group.visible=false; },
    // pose from poseAt(), or null to hide. It fades as it nears the camera, so it never blocks the road ahead
    show(pose,dt,camera){
      model.group.visible=!!pose; if(!pose) return;
      model.update(pose,dt);
      fade.value=Math.max(0.1,Math.min(1,(camera.position.distanceTo(model.group.position)-4)/14));
    },
    dispose(){ model.group.removeFromParent(); model.dispose(); mat.dispose(); }
  };
}
