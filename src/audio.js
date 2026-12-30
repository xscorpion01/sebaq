// every sound is synthesised here (no audio files): engines, tyres, wind, rain, the crowd, impacts
let ctx, master, noiseBuf, ready, worklet=null;
export const audioInfo=()=>({state:ctx?.state,worklet});

// a V8 built one bang at a time: eight cylinders firing into two exhaust pipes of unequal length
const ENGINE=`
const ORDER=[0,1,1,0,1,0,0,1], TRIM=[1,0.84,1.08,0.9,0.97,1.12,0.88,1.03];   // uneven left/right order: the V8 burble
class Engine extends AudioWorkletProcessor{
  static get parameterDescriptors(){ return [{name:'rpm',defaultValue:900,automationRate:'k-rate'},{name:'load',defaultValue:0,automationRate:'k-rate'}]; }
  constructor(){
    super();
    this.rpm=900; this.load=0; this.phase=0; this.n=0; this.amp=1; this.bank=0; this.w=0; this.pop=0; this.on=true;
    this.pipe=[new Float32Array(2048),new Float32Array(2048)]; this.damp=[0,0];
    this.delay=[Math.min(2047,Math.round(sampleRate*0.0046)),Math.min(2047,Math.round(sampleRate*0.0057))];
    this.lp1=0; this.lp2=0; this.inPrev=0; this.outPrev=0;
    this.port.onmessage=e=>{ if(e.data==='bang') this.pop=1.3; else this.on=false; };
  }
  process(inputs,outputs,params){
    const out=outputs[0][0], rpm=params.rpm[0], load=params.load[0], dt=1/sampleRate;
    const cut=Math.min(sampleRate*0.4,240+this.rpm*0.4+this.load*2400), k=1-Math.exp(-6.2832*cut*dt);
    for(let i=0;i<out.length;i++){
      this.rpm+=(rpm-this.rpm)*0.0016; this.load+=(load-this.load)*0.0016;
      this.phase+=this.rpm/15*dt;                       // four bangs per revolution
      if(this.phase>=1){ this.phase%=1; this.n=(this.n+1)&7; this.bank=ORDER[this.n]; this.amp=TRIM[this.n]*(0.9+Math.random()*0.2); }
      const p=this.phase, push=p<0.5?Math.sin(6.2832*p)*(1-p):-0.2*Math.sin(6.2832*(p-0.5));
      const hiss=Math.random()*2-1;
      let x=push*this.amp*(0.5+0.5*this.load)+hiss*(p<0.5?0.05+0.15*this.load:0.012);
      // unburnt fuel popping in the pipes on a lifted throttle
      if(this.load<0.08&&this.rpm>3800&&Math.random()<dt*8) this.pop=Math.max(this.pop,0.4+Math.random()*0.7);
      if(this.pop>0.001){ x+=hiss*this.pop*1.5; this.pop*=1-dt*85; }
      let y=0;
      for(let s=0;s<2;s++){
        const buf=this.pipe[s];
        this.damp[s]+=(buf[(this.w-this.delay[s])&2047]-this.damp[s])*0.45;
        const v=(this.bank===s?x:x*0.2)-this.damp[s]*0.55;
        buf[this.w]=v; y+=v;
      }
      this.w=(this.w+1)&2047;
      y=Math.tanh(y*(1.15+this.load*1.6));
      this.lp1+=(y-this.lp1)*k; this.lp2+=(this.lp1-this.lp2)*k;
      const o=this.lp2-this.inPrev+0.996*this.outPrev; this.inPrev=this.lp2; this.outPrev=o;
      out[i]=o;
    }
    return this.on;
  }
}
registerProcessor('sebaq-engine',Engine);
`;

export function initAudio(){
  if(!ctx){
    try{ ctx=new AudioContext(); }catch{ return; }
    master=ctx.createGain(); master.gain.value=0.55;
    const comp=ctx.createDynamicsCompressor(); master.connect(comp); comp.connect(ctx.destination);
    noiseBuf=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
    const d=noiseBuf.getChannelData(0); for(let i=0;i<d.length;i++) d[i]=Math.random()*2-1;
    const url='data:text/javascript;charset=utf-8,'+encodeURIComponent(ENGINE);      // a blob: URL will not load from a file:// page
    ready=(ctx.audioWorklet?ctx.audioWorklet.addModule(url).then(()=>true,()=>false):Promise.resolve(false)).then(ok=>worklet=ok);
  }
  if(ctx.state==='suspended') ctx.resume();
}
export const audioBlocked=()=>!ctx||ctx.state!=='running';

const to=(param,value,time=0.05)=>param.setTargetAtTime(value,ctx.currentTime,time);
const gain=(value,into)=>{ const g=ctx.createGain(); g.gain.value=value; g.connect(into); return g; };
const filter=(type,freq,q,into)=>{ const f=ctx.createBiquadFilter(); f.type=type; f.frequency.value=freq; f.Q.value=q; f.connect(into); return f; };
const noise=(...into)=>{ const s=ctx.createBufferSource(); s.buffer=noiseBuf; s.loop=true; for(const n of into) s.connect(n); s.start(0,Math.random()*1.5); return s; };

// the engine proper; a plain oscillator stands in where audio worklets are unavailable
function motor(worklet,into){
  if(worklet){
    const node=new AudioWorkletNode(ctx,'sebaq-engine',{numberOfInputs:0,outputChannelCount:[1]});
    node.connect(into);
    return { set(rpm,load){ to(node.parameters.get('rpm'),rpm,0.02); to(node.parameters.get('load'),load,0.03); }, bang(){ node.port.postMessage('bang'); }, stop(){ node.port.postMessage('stop'); node.disconnect(); } };
  }
  const lp=filter('lowpass',900,1,into);
  const oscs=[[1,'sawtooth'],[0.5,'square']].map(([m,type])=>{ const o=ctx.createOscillator(); o.type=type; o.connect(gain(0.3,lp)); o.start(); return {o,m}; });
  return { set(rpm,load){ for(const {o,m} of oscs) to(o.frequency,rpm/15*m,0.03); to(lp.frequency,350+rpm*0.28+load*1400); }, bang(){}, stop(){ oscs.forEach(x=>x.o.stop()); lp.disconnect(); } };
}

// one car's sound. A rival is only an engine heard from outside; your own car also has tyres, road and wind
export function engineVoice(rival=false){
  if(!ctx) return null;
  const pan=ctx.createStereoPanner(); pan.connect(master);
  const out=gain(0,pan);
  let engine=null, dead=false, lastGear=1;
  ready.then(ok=>{ if(!dead) engine=motor(ok,out); });
  const extra=[], channel=(node)=>{ const g=gain(0,master); node(g); extra.push(g); return g; };
  let squeal, wind, road, gravel, tones;
  if(!rival){
    squeal=channel(g=>{ tones=[filter('bandpass',900,11,g),filter('bandpass',1480,14,g)]; extra.push(noise(...tones)); });
    wind=channel(g=>extra.push(noise(filter('bandpass',620,0.5,g))));
    road=channel(g=>extra.push(noise(filter('lowpass',190,0.7,g))));
    gravel=channel(g=>extra.push(noise(filter('bandpass',1700,1.2,g))));
  }
  return {
    set({rpm,load,gear=1,slip=0,speed=0,vol=1,surface=0,side=0,shifting=false}){
      if(engine){
        engine.set(Math.max(700,rpm),shifting?0.12:load);
        if(gear>lastGear&&lastGear>0&&load>0.7&&vol>0) engine.bang();         // the crack of a fast upshift
      }
      lastGear=gear;
      to(out.gain,vol*(0.2+load*0.22)); to(pan.pan,Math.max(-1,Math.min(1,side)),0.08);
      if(rival) return;
      const rolling=Math.min(1,speed/75);
      to(squeal.gain,speed>6?vol*slip*0.3:0,0.06);
      to(tones[0].frequency,840+speed*5,0.1); to(tones[1].frequency,1380+speed*7,0.1);
      to(wind.gain,vol*rolling*rolling*0.32,0.2);
      to(road.gain,vol*rolling*0.5,0.15);
      to(gravel.gain,surface&&speed>4?vol*Math.min(1,speed/30)*(0.1+Math.random()*0.3):0,0.02);
    },
    stop(){ dead=true; out.gain.value=0; engine?.stop(); for(const n of extra){ n.stop?.(); n.disconnect(); } out.disconnect(); pan.disconnect(); }
  };
}

// the sound of the place: a crowd near the grandstands, and rain when it falls
export function ambience(raining){
  if(!ctx) return null;
  const crowd=gain(0,master), rain=gain(0,master);
  const sources=[noise(filter('bandpass',640,0.9,crowd),filter('bandpass',1500,1.6,gain(0.55,crowd)))];
  if(raining) sources.push(noise(filter('highpass',1800,0.5,filter('lowpass',7000,0.5,rain))));
  let swell=0, wave=0.5;
  return {
    // near: 0..1 how close the listener is to a stand
    set(near,vol,dt){
      wave=Math.max(0.2,Math.min(1,wave+(Math.random()-0.5)*dt*4)); swell=Math.max(0,swell-dt*0.35);
      to(crowd.gain,vol*near*(0.09+0.07*wave+swell*0.3),0.25); to(rain.gain,raining?vol*0.11:0,0.3);
    },
    cheer(){ swell=1; },
    stop(){ crowd.gain.value=rain.gain.value=0; sources.forEach(s=>s.stop()); crowd.disconnect(); rain.disconnect(); }
  };
}

// tape spooling backwards while time rewinds
export function rewindSound(){
  if(!ctx) return null;
  const out=gain(0,master), band=filter('bandpass',900,3,out);
  const o=ctx.createOscillator(), lfo=ctx.createOscillator(), depth=ctx.createGain();
  o.type='sawtooth'; o.frequency.value=420; lfo.type='sawtooth'; lfo.frequency.value=-11; depth.gain.value=260;
  lfo.connect(depth); depth.connect(o.frequency); o.connect(gain(0.35,band)); o.start(); lfo.start();
  const n=noise(band);
  return { set(on){ to(out.gain,on?0.22:0,0.04); }, stop(){ out.gain.value=0; o.stop(); lfo.stop(); n.stop(); out.disconnect(); } };
}

export function thud(v){
  if(!ctx) return; const t=ctx.currentTime;
  const hit=(node,level,len)=>{ const g=ctx.createGain(); g.gain.setValueAtTime(level,t); g.gain.exponentialRampToValueAtTime(0.001,t+len); g.connect(master); node(g); };
  hit(g=>{ const s=noise(filter('lowpass',420,0.7,g)); s.stop(t+0.3); },v*0.9,0.25);
  hit(g=>{ const s=noise(filter('highpass',2500,0.7,g)); s.stop(t+0.12); },v*v*0.35,0.1);          // bodywork crunch
  hit(g=>{ const o=ctx.createOscillator(); o.frequency.setValueAtTime(95,t); o.frequency.exponentialRampToValueAtTime(40,t+0.2); o.connect(g); o.start(); o.stop(t+0.25); },v*0.6,0.22);
}
export function beep(freq,len=0.15){
  if(!ctx) return; const o=ctx.createOscillator(), g=ctx.createGain(); o.type='square'; o.frequency.value=freq;
  g.gain.setValueAtTime(0.12,ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001,ctx.currentTime+len);
  o.connect(g); g.connect(master); o.start(); o.stop(ctx.currentTime+len);
}
