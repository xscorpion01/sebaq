// race HUD for one view: position and gaps, lap times with a live delta, and a rev dial
import { REDLINE } from './car.js';

export function createView(root){
  const el=document.createElement('div'); el.className='view';
  el.innerHTML='<div class="tl"><div class="pos"></div><div class="lap"></div><div class="gaps"></div></div><div class="tr"><div class="times"></div><div class="delta"></div></div><canvas class="dial"></canvas><div class="note"></div>';
  root.appendChild(el);
  const last=new Map();
  return {
    el,
    // only touch the page when something changed
    set(cls,html){ if(last.get(cls)===html) return; last.set(cls,html); el.querySelector('.'+cls).innerHTML=html; },
    dial:createDial(el.querySelector('.dial')),
  };
}

const TOP=8000, START=Math.PI*0.75, SWEEP=Math.PI*1.5;
const angle=rpm=>START+SWEEP*Math.max(0,Math.min(1,rpm/TOP));

function createDial(canvas){
  const g=canvas.getContext('2d');
  let drawn='';
  return function draw({rpm,kmh,gear,abs,tc,blink}){
    const size=canvas.clientWidth, dpr=Math.min(2,window.devicePixelRatio||1);
    if(!size) return;
    const hot=rpm>REDLINE*0.92, key=[size,dpr,Math.round(rpm/40),kmh,gear,abs,tc,hot&&blink].join();
    if(key===drawn) return; drawn=key;
    if(canvas.width!==Math.round(size*dpr)) canvas.width=canvas.height=Math.round(size*dpr);
    g.setTransform(canvas.width/200,0,0,canvas.width/200,0,0);          // drawn on a 200 x 200 grid
    g.clearRect(0,0,200,200);
    g.textAlign='center'; g.textBaseline='middle';
    g.fillStyle='rgba(8,10,16,.62)'; g.beginPath(); g.arc(100,100,96,0,Math.PI*2); g.fill();
    const arc=(from,to,colour,width,radius=84)=>{ g.strokeStyle=colour; g.lineWidth=width; g.beginPath(); g.arc(100,100,radius,from,to); g.stroke(); };
    arc(START,START+SWEEP,'rgba(255,255,255,.13)',13);
    arc(angle(REDLINE*0.92),START+SWEEP,'rgba(255,59,48,.45)',13);
    arc(START,angle(rpm),hot?'#ff3b30':'#f4f6fb',13);
    // thousands
    g.font='700 13px sans-serif';
    for(let k=0;k<=8;k++){
      const a=angle(k*1000), c=Math.cos(a), s=Math.sin(a);
      g.strokeStyle='rgba(8,10,16,.9)'; g.lineWidth=2; g.beginPath(); g.moveTo(100+c*77,100+s*77); g.lineTo(100+c*91,100+s*91); g.stroke();
      g.fillStyle=k*1000>=REDLINE*0.92?'#ff6b61':'#aab4c6'; g.fillText(k,100+c*65,100+s*65);
    }
    const a=angle(rpm); g.strokeStyle='#ffcc33'; g.lineWidth=4; g.beginPath(); g.moveTo(100+Math.cos(a)*74,100+Math.sin(a)*74); g.lineTo(100+Math.cos(a)*94,100+Math.sin(a)*94); g.stroke();
    g.fillStyle='#fff'; g.font='italic 800 46px sans-serif'; g.fillText(kmh,98,96);
    g.fillStyle='#aab4c6'; g.font='700 11px sans-serif'; g.fillText('km/h',100,122);
    // gear in the gap at the bottom, flashing when it is time to change up
    g.fillStyle=hot&&blink?'#ff3b30':'rgba(255,255,255,.1)'; g.beginPath(); g.roundRect(80,142,40,40,9); g.fill();
    g.fillStyle=hot&&blink?'#fff':'#ffcc33'; g.font='800 30px sans-serif'; g.fillText(gear,100,163);
    g.font='800 11px sans-serif';
    g.fillStyle=abs?'#ffb020':'rgba(255,255,255,.18)'; g.fillText('ABS',60,166);
    g.fillStyle=tc?'#ffb020':'rgba(255,255,255,.18)'; g.fillText('TCS',140,166);
  };
}
