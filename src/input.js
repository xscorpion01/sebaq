// devices: 'pad0'..'pad3', 'kb1' (WASD), 'kb2' (arrows)
const keys=new Set(), pressed=new Set();
const typing=e=>e.target?.tagName==='INPUT';
addEventListener('keydown',e=>{ if(typing(e)) return; if(e.code.startsWith('Arrow')||['Space','Enter','NumpadEnter'].includes(e.code)) e.preventDefault(); if(!e.repeat) pressed.add(e.code); keys.add(e.code); });
addEventListener('keyup',e=>keys.delete(e.code));
addEventListener('blur',()=>keys.clear());

const KB={
  kb1:{up:'KeyW',down:'KeyS',left:'KeyA',right:'KeyD',hand:'Space',cam:'KeyC',reset:'KeyR',look:'KeyV',undo:'KeyZ',gu:'KeyE',gd:'KeyQ',ok:['Enter','Space'],back:['Backspace'],start:['Escape','KeyP'],prev:'KeyQ',next:'KeyE'},
  kb2:{up:'ArrowUp',down:'ArrowDown',left:'ArrowLeft',right:'ArrowRight',hand:'ControlRight',cam:'Period',reset:'Comma',look:'Slash',undo:'KeyM',gu:'ShiftRight',gd:'ControlRight',ok:['NumpadEnter','ShiftRight'],back:['Delete'],start:[],prev:'Comma',next:'Period'},
};
const prevButtons=[[],[],[],[]], kbSteer={kb1:0,kb2:0};
let last=performance.now();
export const padName=i=>navigator.getGamepads?.()[i]?.id||'';

// returns {dev:{...state}} for every connected device, with edge-triggered "hit" flags
export function pollInput(){
  const now=performance.now(), dt=Math.min(0.05,(now-last)/1000); last=now;
  const out={};
  const pads=navigator.getGamepads?navigator.getGamepads():[];
  for(let i=0;i<4;i++){
    const p=pads[i]; if(!p||!p.connected){ prevButtons[i]=[]; continue; }
    const b=p.buttons.map(x=>x.pressed), val=n=>p.buttons[n]?.value||0, hit=n=>b[n]&&!prevButtons[i][n];
    let sx=p.axes[0]||0; const sy=p.axes[1]||0;
    const soft=v=>Math.abs(v||0)<0.14?0:v;
    sx=Math.abs(sx)<0.06?0:Math.sign(sx)*Math.min(1,(Math.abs(sx)-0.06)/0.9)**1.12;
    const nav=[b[12]||sy<-0.6, b[13]||sy>0.6, b[14]||(p.axes[0]||0)<-0.6, b[15]||(p.axes[0]||0)>0.6];
    const was=prevButtons[i].nav||[];
    out['pad'+i]={ steer:b[14]?-1:b[15]?1:sx, throttle:val(7), brake:val(6), handbrake:!!b[0], look:!!b[1], rewind:!!b[8],
      up:hit(5), down:hit(4), cam:hit(3), reset:hit(2), ok:hit(0), back:hit(1), start:hit(9), prev:hit(4), next:hit(5),
      navUp:nav[0]&&!was[0], navDown:nav[1]&&!was[1], navLeft:nav[2]&&!was[2], navRight:nav[3]&&!was[3],
      tilt:-soft(sy), zoom:val(7)-val(6), panX:soft(p.axes[2]), panY:-soft(p.axes[3]) };     // photo mode camera
    b.nav=nav; prevButtons[i]=b;
  }
  for(const id of ['kb1','kb2']){
    const m=KB[id], k=c=>keys.has(c), h=c=>pressed.has(c), any=l=>l.some(h);
    const dir=(k(m.right)?1:0)-(k(m.left)?1:0);
    let s=kbSteer[id];
    const rate=(dir===0||Math.sign(dir)!==Math.sign(s))?10:5.5;
    s+=Math.max(-rate*dt,Math.min(rate*dt,dir-s)); kbSteer[id]=s;
    out[id]={ steer:s, throttle:k(m.up)?1:0, brake:k(m.down)?1:0, handbrake:k(m.hand), look:k(m.look), rewind:k(m.undo),
      up:h(m.gu), down:h(m.gd), cam:h(m.cam), reset:h(m.reset), ok:any(m.ok), back:any(m.back), start:any(m.start),
      prev:h(m.prev), next:h(m.next), navUp:h(m.up), navDown:h(m.down), navLeft:h(m.left), navRight:h(m.right),
      tilt:(k(m.up)?1:0)-(k(m.down)?1:0), zoom:(k(m.gu)?1:0)-(k(m.gd)?1:0), lens:h(m.look) };
  }
  pressed.clear();
  return out;
}
export function rumble(dev,strong,weak,ms=120,left=0,right=0){
  if(!dev.startsWith('pad')) return;
  const a=navigator.getGamepads?.()[+dev[3]]?.vibrationActuator;
  const body={duration:ms,strongMagnitude:Math.min(1,strong),weakMagnitude:Math.min(1,weak)};
  const triggers=(left||right)&&!!a?.effects?.includes('trigger-rumble');      // Xbox impulse triggers
  a?.playEffect?.(triggers?'trigger-rumble':'dual-rumble',triggers?{...body,leftTrigger:left,rightTrigger:right}:body).catch(()=>{});
}
