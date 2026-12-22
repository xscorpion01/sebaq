// synthesised engine, tyre and impact sounds (no audio files needed)
let ctx, master, noiseBuf;
export function initAudio(){
  if(!ctx){
    try{ ctx=new AudioContext(); }catch{ return; }
    master=ctx.createGain(); master.gain.value=0.5;
    const comp=ctx.createDynamicsCompressor(); master.connect(comp); comp.connect(ctx.destination);
    noiseBuf=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
    const d=noiseBuf.getChannelData(0); for(let i=0;i<d.length;i++) d[i]=Math.random()*2-1;
  }
  if(ctx.state==='suspended') ctx.resume();
}
export const audioBlocked=()=>!ctx||ctx.state!=='running';
const noise=()=>{ const s=ctx.createBufferSource(); s.buffer=noiseBuf; s.loop=true; s.start(); return s; };
export function engineVoice(){
  if(!ctx) return null;
  const out=ctx.createGain(); out.gain.value=0; out.connect(master);
  const lp=ctx.createBiquadFilter(); lp.type='lowpass'; lp.connect(out);
  const shaper=ctx.createWaveShaper(); shaper.curve=Float32Array.from({length:256},(_,i)=>Math.tanh((i/128-1)*2.5)); shaper.connect(lp);
  const oscs=[[1,'sawtooth',0.5],[0.5,'square',0.3],[2.01,'sawtooth',0.18]].map(([m,type,g])=>{
    const o=ctx.createOscillator(), a=ctx.createGain(); o.type=type; a.gain.value=g; o.connect(a); a.connect(shaper); o.start(); return {o,m}; });
  const sq=ctx.createGain(); sq.gain.value=0; const bp=ctx.createBiquadFilter(); bp.type='bandpass'; bp.frequency.value=1100; bp.Q.value=6;
  const n=noise(); n.connect(bp); bp.connect(sq); sq.connect(master);
  return {
    set(rpm,thr,slip,speed,vol){
      const t=ctx.currentTime, f=rpm/60*3;
      for(const {o,m} of oscs) o.frequency.setTargetAtTime(f*m,t,0.03);
      lp.frequency.setTargetAtTime(350+rpm*0.28+thr*1400,t,0.05);
      out.gain.setTargetAtTime(vol*(0.07+thr*0.11),t,0.05);
      sq.gain.setTargetAtTime(speed>6?vol*slip*0.35:0,t,0.06);
    },
    stop(){ out.gain.value=0; sq.gain.value=0; oscs.forEach(x=>x.o.stop()); n.stop(); out.disconnect(); sq.disconnect(); }
  };
}
export function thud(v){
  if(!ctx) return; const s=ctx.createBufferSource(); s.buffer=noiseBuf;
  const f=ctx.createBiquadFilter(); f.type='lowpass'; f.frequency.value=420; const g=ctx.createGain();
  g.gain.setValueAtTime(v*0.9,ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001,ctx.currentTime+0.25);
  s.connect(f); f.connect(g); g.connect(master); s.start(); s.stop(ctx.currentTime+0.3);
}
export function beep(freq,len=0.15){
  if(!ctx) return; const o=ctx.createOscillator(), g=ctx.createGain(); o.type='square'; o.frequency.value=freq;
  g.gain.setValueAtTime(0.12,ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001,ctx.currentTime+len);
  o.connect(g); g.connect(master); o.start(); o.stop(ctx.currentTime+len);
}
