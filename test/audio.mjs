// renders the engine synth offline, checks its level and pitch, and writes test/engine.wav: node test/audio.mjs
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync } from 'node:fs';
const code=readFileSync('src/audio.js','utf8').match(/const ENGINE=`([\s\S]*?)`;\n/)[1];
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome'});
const page=await browser.newPage();
await page.goto('file://'+process.cwd()+'/src/index.html');
const data=await page.evaluate(async code=>{
  const rate=44100, ctx=new OfflineAudioContext(1,rate*9,rate);
  await ctx.audioWorklet.addModule('data:text/javascript;charset=utf-8,'+encodeURIComponent(code));      // as the game loads it
  const node=new AudioWorkletNode(ctx,'sebaq-engine',{numberOfInputs:0,outputChannelCount:[1]}), g=new GainNode(ctx,{gain:0.6});
  node.connect(g); g.connect(ctx.destination);
  const rpm=node.parameters.get('rpm'), load=node.parameters.get('load');
  const path=(p,points)=>{ p.setValueAtTime(points[0][1],0); for(const [t,v] of points.slice(1)) p.linearRampToValueAtTime(v,t); };
  path(rpm,[[0,900],[1.4,900],[1.8,5200],[2.4,1100],[3,3000],[4.6,7300],[4.75,5300],[6.3,7300],[6.4,7200],[8.2,3600],[9,3000]]);
  path(load,[[0,0.05],[1.4,0.05],[1.45,1],[1.8,1],[1.85,0],[2.95,0],[3,1],[6.3,1],[6.35,0],[9,0]]);
  ctx.suspend(4.62).then(()=>{ node.port.postMessage('bang'); ctx.resume(); });
  return Array.from((await ctx.startRendering()).getChannelData(0));
},code);
await browser.close();

const rate=44100; let failed=0;
const check=(name,ok,info='')=>{ console.log(ok?'ok  ':'FAIL',name,info); if(!ok) failed++; };
const rms=(a,b)=>Math.sqrt(data.slice(a*rate|0,b*rate|0).reduce((s,v)=>s+v*v,0)/((b-a)*rate));
const peak=data.reduce((m,v)=>Math.max(m,Math.abs(v)),0);
check('finite and not clipping',data.every(Number.isFinite)&&peak<1.2,'peak '+peak.toFixed(2));
check('idle is quieter than full throttle',rms(0.5,1.4)>0.01&&rms(3.5,4.5)>rms(0.5,1.4),`idle ${rms(0.5,1.4).toFixed(3)} flat out ${rms(3.5,4.5).toFixed(3)}`);
// strongest repetition rate around a moment (autocorrelation)
const pitch=(at)=>{ const x=data.slice(at*rate|0,(at+0.12)*rate|0); let best=0,lag=0;
  for(let l=rate/700|0;l<rate/40;l++){ let s=0; for(let i=0;i+l<x.length;i++) s+=x[i]*x[i+l]; s/=x.length-l; if(s>best){ best=s; lag=l; } } return rate/lag; };
const idle=pitch(0.8);        // 900 rpm: four bangs a turn = 60 Hz (or half, the two-bank rhythm)
check('idle pitch follows the firing rate',[30,60,120].some(f=>Math.abs(idle-f)<f*0.12),idle.toFixed(1)+' Hz');

const wav=Buffer.alloc(44+data.length*2);
wav.write('RIFF',0); wav.writeUInt32LE(36+data.length*2,4); wav.write('WAVEfmt ',8); wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22);
wav.writeUInt32LE(rate,24); wav.writeUInt32LE(rate*2,28); wav.writeUInt16LE(2,32); wav.writeUInt16LE(16,34); wav.write('data',36); wav.writeUInt32LE(data.length*2,40);
const scale=0.9/Math.max(peak,0.01); data.forEach((v,i)=>wav.writeInt16LE(Math.round(Math.max(-1,Math.min(1,v*scale))*32767),44+i*2));
writeFileSync('test/engine.wav',wav);
process.exit(failed?1:0);
