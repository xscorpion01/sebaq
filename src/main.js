import * as THREE from 'three';
import { TRACKS, Track } from './tracks.js';
import { Car, collide, REDLINE } from './car.js';
import { Driver, DIFFICULTY } from './ai.js';
import { buildWorld } from './world.js';
import { buildCar, loadCarAssets } from './carmodel.js';
import { createEffects } from './effects.js';
import { createPost } from './post.js';
import { initAudio, audioBlocked, audioInfo, engineVoice, ambience, rewindSound, thud, beep } from './audio.js';
import { RATE, record, apply } from './rewind.js';
import { pollInput, rumble, padName } from './input.js';
import { createView } from './hud.js';
import { startTiming, mark, passedAt, endLap, lapDelta } from './timing.js';
import { RRATE, createRecorder, createDirector } from './replay.js';
import { hostRoom, joinRoom } from './net.js';
import { L, setLang } from './lang.js';
import { WET_GRIP, isWet, puddleAt } from './weather.js';
import { sample, pack, poseAt, ghostDelta, loadGhost, saveGhost } from './ghost.js';
import { buildGhostCar } from './ghostcar.js';

const $=id=>document.getElementById(id);
const COLORS=[['#d81f26','أحمر','Red'],['#1454d8','أزرق','Blue'],['#f2b705','أصفر','Yellow'],['#0f9d58','أخضر','Green'],['#e8e8ec','أبيض','White'],['#17181d','أسود','Black'],['#ff6a00','برتقالي','Orange'],['#8e2fd6','بنفسجي','Purple']];
const colourName=i=>L(COLORS[i][1],COLORS[i][2]);
const DT=1/120;

const store={ get(){ try{ return JSON.parse(localStorage.getItem('sebaq')||'{}'); }catch{ return {}; } }, set(v){ try{ localStorage.setItem('sebaq',JSON.stringify(v)); }catch{} } };
const saved=store.get();
const settings={ track:0, weather:0, laps:3, ai:5, diff:1, quality2:2, fps:1, mode:0, split:0, catchup:1, line:2, lang:'ar', ...saved.settings };
setLang(settings.lang);
const POINTS=[10,8,6,5,4,3,2,1];
let champ=null;           // {round, total, points:{key:n}, first}
const newPlayer=(dev,color)=>({manual:0,tc:1,...prefs?.[dev],dev,color});
const records=saved.records||{};
const recordKey=(id,wet)=>wet?id+'/rain':id;                  // wet laps have their own record book
const wetNow=()=>isWet(TRACKS[settings.track].theme,settings.weather);
const prefs={...saved.players};
const save=()=>{ for(const l of locals) prefs[l.dev]={manual:l.manual,tc:l.tc}; store.set({settings,records,players:prefs}); };

const renderer=new THREE.WebGLRenderer({canvas:$('gl'),antialias:false,powerPreference:'high-performance'});
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.shadowMap.type=THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate=false;
const post=createPost(renderer);

let locals=[];           // {dev,color}
let net=null, members=new Map(), lobbyPlayers=[];
let race=null, focus=0, message=null;          // message: [Arabic, English]
let backdrop=null;       // world shown behind the menu

/* ---------------- menu ---------------- */
const freeColor=()=>{ const used=new Set([...locals.map(l=>l.color),...lobbyPlayers.filter(p=>p.owner!==net?.id).map(p=>p.color)]); let c=0; while(used.has(c)&&c<7)c++; return c; };
const isClient=()=>net&&!net.host;
const devName=d=>d==='kb1'?L('كيبورد (WASD)','Keyboard (WASD)'):d==='kb2'?L('كيبورد (أسهم)','Keyboard (arrows)'):L('دراع ','Gamepad ')+(+d[3]+1);

const desktop=navigator.userAgent.includes('Electron');
function rows(){
  const c=isClient();
  const set=(label,key,values,opts={})=>({ label, value:values[settings[key]], disabled:opts.host&&c,
    change:d=>{ const n=values.length; settings[key]=(settings[key]+d+n)%n; save(); if(key==='track'||key==='quality2'||key==='weather') showBackdrop(); syncLobby(); } });
  const num=(label,key,min,max)=>({ label, value:Math.max(min,settings[key]), disabled:c, change:d=>{ const n=max-min+1; settings[key]=min+((Math.max(min,settings[key])-min+d)%n+n)%n; save(); syncLobby(); } });
  const list=[
    { label:c?L('مستني صاحب الغرفة يبدأ…','Waiting for the host…'):L('🏁 ابدأ السباق','🏁 Start race'), cls:'go', disabled:c, act:startPressed },
    set(L('الحلبة','Track'),'track',TRACKS.map(t=>L(t.name,t.en)),{host:true}),
    set(L('الجو','Weather'),'weather',[L('حسب الحلبة','Track default'),L('صافي','Clear'),L('مطر','Rain')],{host:true}),
    num(L('عدد اللفات','Laps'),'laps',settings.mode===2?2:1,10),       // a ghost needs a second lap
    settings.mode===2?{label:L('عربيات الكمبيوتر','Computer cars'),value:'—',disabled:true,change(){}}:num(L('عربيات الكمبيوتر','Computer cars'),'ai',0,7),
    set(L('المستوى','Difficulty'),'diff',DIFFICULTY.map(d=>L(d.name,d.en)),{host:true}),
    set(L('النظام','Mode'),'mode',[L('سباق واحد','Single race'),L(`بطولة (${TRACKS.length} حلبات)`,`Championship (${TRACKS.length} tracks)`),L('ضد الزمن (شبح)','Time trial (ghost)')],{host:true}),
    set(L('خط السباق','Racing line'),'line',[L('مقفول','Off'),L('وقت الفرملة بس','Braking only'),L('كامل','Full')]),
    set(L('تقسيم الشاشة (لاعبين)','Split screen (2 players)'),'split',[L('فوق وتحت','Top / bottom'),L('جنب بعض','Side by side')]),
    set(L('مساعدة المتأخر','Catch-up help'),'catchup',[L('مقفولة','Off'),L('شغالة','On')],{host:true}),
    set(L('الجرافيكس','Graphics'),'quality2',[L('خفيف','Low'),L('متوسط','Medium'),L('عالي','High'),L('خرافي','Ultra')]),
    set(L('عداد الـ FPS','FPS counter'),'fps',[L('مخفي','Hidden'),L('ظاهر','Shown')]),
  ];
  if(!net) list.push({label:L('🌐 اعمل غرفة أونلاين','🌐 Host an online room'),act:createRoom},{label:L('🔑 ادخل غرفة بالكود','🔑 Join with a code'),act:askCode});
  else list.push({label:L('خروج من الغرفة','Leave the room'),act:()=>leaveRoom(null)});
  // each language offers the other one, in its own letters
  list.push({label:L('🔤 English','🔤 العربية'),act:switchLanguage});
  list.push({label:L('❓ التحكم','❓ Controls'),act:()=>{ $('help').hidden=false; }});
  // the desktop app is already full screen (F11 toggles) and needs a way out from a gamepad
  if(desktop) list.push({label:L('🚪 اقفل اللعبة','🚪 Quit game'),act:()=>window.close()});
  else list.push({label:L('⛶ ملء الشاشة (F)','⛶ Full screen (F)'),act:fullscreen});
  return list;
}
function renderMenu(){
  if(race||!backdrop) return;
  const list=rows(); focus=Math.min(focus,list.length-1);
  $('rows').replaceChildren(...list.map((r,i)=>{
    const el=document.createElement('button'); el.className='row '+(r.cls||'')+(i===focus?' focus':'')+(r.disabled?' off':'');
    el.innerHTML=r.change?`<span>${r.label}</span><span class="val"><b data-d="-1">‹</b> ${r.value} <b data-d="1">›</b></span>`:`<span>${r.label}</span>`;
    el.onclick=e=>{ initAudio(); focus=i; if(!r.disabled){ if(r.change) r.change(+(e.target.dataset.d||1)); else r.act(); } renderMenu(); };
    return el;
  }));
  $('rows').children[focus]?.scrollIntoView({block:'nearest'});
  if(isClient()){ const own=lobbyPlayers.filter(p=>p.owner===net.id); own.forEach((p,i)=>{ if(locals[i]) locals[i].color=p.color; }); }
  const card=(i,l)=>`<div class="slot on" style="--c:${COLORS[l.color][0]}"><b>${L('لاعب','Player')} ${i+1}</b><span>${devName(l.dev)}</span><span>${colourName(l.color)}</span><small>${l.manual?L('مانيوال','Manual'):L('أوتوماتيك','Automatic')} · ${l.tc?L('تماسك شغال','traction on'):L('تماسك مقفول','traction off')}</small></div>`;
  const slots=[0,1,2,3].map(i=>locals[i]?card(i,locals[i]):`<div class="slot"><b>${L('لاعب','Player')} ${i+1}</b><span>${L('دوس <b>A</b> على دراع تاني','Press <b>A</b> on another pad')}</span><small>${L('أو Enter / Shift يمين','or Enter / Right Shift')}</small></div>`);
  const others=lobbyPlayers.filter(p=>p.owner!==net?.id).map(p=>`<div class="slot on" style="--c:${COLORS[p.color][0]}"><b>${L('أونلاين','Online')}</b><span>${colourName(p.color)}</span></div>`);
  $('players').innerHTML=slots.join('')+others.join('');
  const pads=[...(navigator.getGamepads?.()||[])].filter(p=>p?.connected);
  $('pads').textContent=L(`· دراعات متوصلة: ${pads.length}`,`· Gamepads: ${pads.length}`)+(pads.some(p=>p.mapping!=='standard')?L(' — ⚠ فيه دراع أزراره ممكن تطلع ملخبطة، حوّله لوضع XInput',' — ⚠ one pad may have mixed-up buttons: switch it to XInput mode'):'');
  $('room').innerHTML=net?`${L('كود الغرفة','Room code')}: <b dir="ltr">${net.code}</b><br><small>${net.host?L('ابعت الكود لصحابك','Send the code to your friends'):L('انت متوصل','Connected')}</small>`:'';
  const tr=TRACKS[settings.track], best=records[recordKey(tr.id,wetNow())];
  const ghost=settings.mode===2?loadGhost(recordKey(tr.id,wetNow())):null;
  $('record').textContent=(best?`${L('أحسن لفة في','Best lap on')} ${L(tr.name,tr.en)}${wetNow()?L(' في المطر',' in the rain'):''}: ${fmt(best)}`:'')
    +(ghost?`${best?' · ':''}${L('الشبح','Ghost')}: ${fmt(ghost.time)}`:'');
  $('msg').textContent=message?L(...message):'';
  syncShowroom();
}
// the signs around the track are painted in the chosen language, so the showroom is built again
function switchLanguage(){ settings.lang=settings.lang==='en'?'ar':'en'; save(); setLang(settings.lang); showBackdrop(); }
function fullscreen(){ if(document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(()=>{}); }
addEventListener('keydown',e=>{ initAudio(); if(e.code==='KeyF'&&e.target.tagName!=='INPUT') fullscreen(); });
addEventListener('pointerdown',initAudio);

// the showroom behind the menu: the players' cars parked on the start straight, the camera circling whoever is choosing
const BAYS=[[0,0],[-12,-1.8],[12,1.8],[-24,1.8]];          // metres along the road and across it
function showBackdrop(){
  backdrop?.dispose();
  renderer.shadowMap.enabled=settings.quality2>0;
  const track=new Track(TRACKS[settings.track]);
  const world=buildWorld(renderer,track,settings.quality2,1,wetNow());
  const base=track.n-Math.round(14/track.ds);
  const bays=BAYS.map(([along,across])=>{ const i=(base+Math.round(along/track.ds))%track.n;
    return { x:track.x[i]+track.lx[i]*across, z:track.z[i]+track.lz[i]*across, h:Math.atan2(track.tx[i],track.tz[i])+0.35 }; });
  const cars=[];
  // a soft light from behind the camera, so the side of the car facing us is never a black shape
  const fill=new THREE.DirectionalLight(0xd6e4ff,world.night?0.6:1.4); world.scene.add(fill,fill.target);
  backdrop={track,world,bays,cars,fill,t:0,focus:0,aim:{...bays[0]},cam:new THREE.PerspectiveCamera(36,1,0.3,9000), dispose(){ cars.forEach(c=>c.model.dispose()); world.dispose(); }};
  syncShowroom();
}
// one parked car per player, repainted as they change colour
function syncShowroom(){
  const b=backdrop; if(!b) return;
  const colours=(locals.length?locals.map(l=>l.color):[0]).concat(lobbyPlayers.filter(p=>p.owner!==net?.id).map(p=>p.color)).slice(0,BAYS.length);
  const first=!b.cars.length, drop=c=>{ b.world.scene.remove(c.model.group); c.model.dispose(); };
  colours.forEach((colour,i)=>{
    if(b.cars[i]?.colour===colour) return;
    if(b.cars[i]) drop(b.cars[i]);
    if(!first) b.focus=i;
    const bay=b.bays[i], model=buildCar(COLORS[colour][0],settings.quality2,{interior:false,near:30});
    model.update({...bay,forward:0,speed:0,steer:i%2?-0.2:0.2,brake:0,gear:1,rpm:900},0);         // wheels turned a little, for show
    b.world.scene.add(model.group); b.cars[i]={colour,model};
  });
  while(b.cars.length>colours.length){ drop(b.cars.pop()); b.focus=0; }
}

/* ---------------- online ---------------- */
function syncLobby(){
  if(!net) return;
  if(net.host){
    lobbyPlayers=[...locals.map(l=>({owner:net.id,color:l.color})), ...[...members].flatMap(([owner,list])=>list.map(p=>({owner,color:p.color})))];
    const used=new Set();
    for(const p of lobbyPlayers){ while(used.has(p.color)&&used.size<8) p.color=(p.color+1)%8; used.add(p.color); }
    let li=0; for(const p of lobbyPlayers) if(p.owner===net.id) locals[li++].color=p.color;
    net.send({t:'lobby',players:lobbyPlayers,settings:{track:settings.track,weather:settings.weather,laps:settings.laps,ai:settings.ai,diff:settings.diff,mode:settings.mode,catchup:settings.catchup}});
  } else net.send({t:'players',list:locals.map(l=>({color:l.color}))});
}
function ensurePlayer(){ const dev=Object.keys(pollInput()).find(d=>d.startsWith('pad'))||'kb1'; if(!locals.length) locals.push(newPlayer(dev,0)); }
async function createRoom(){
  ensurePlayer();
  message=['بعمل الغرفة…','Creating the room…']; renderMenu();
  try{
    net=await hostRoom({
      onData(d,from){
        if(d.t==='players'){ members.set(from,d.list.slice(0,4).map(p=>({color:(p.color|0)&7}))); syncLobby(); renderMenu(); }
        else if(d.t==='s'&&race){ applyStates(d.c,from); net.send(d,from); }
      },
      onLeave(from){ members.delete(from); if(race){ dropOwner(from); net.send({t:'drop',owner:from}); } syncLobby(); renderMenu(); },
    });
    message=null; syncLobby();
  }catch(e){ message=['مقدرتش أعمل الغرفة — اتأكد من النت',"Couldn't create the room. Check your internet connection."]; }
  renderMenu();
}
function askCode(){ $('codebox').hidden=false; $('code').value=''; $('code').focus(); }
async function doJoin(){
  const code=$('code').value.trim(); $('codebox').hidden=true; $('code').blur(); if(!code) return;
  ensurePlayer(); message=['بدخل الغرفة…','Joining the room…']; renderMenu();
  try{
    net=await joinRoom(code,{
      onData(d){
        if(d.t==='lobby'){ lobbyPlayers=d.players; const t=settings.track, w=settings.weather; Object.assign(settings,d.settings); if((t!==settings.track||w!==settings.weather)&&!race) showBackdrop(); renderMenu(); }
        else if(d.t==='start') startRace(d.config);
        else if(d.t==='s'&&race) applyStates(d.c);
        else if(d.t==='drop'&&race) dropOwner(d.owner);
        else if(d.t==='menu'&&race) endRace();
      },
      onClose(){ leaveRoom(['الغرفة اتقفلت','The room was closed']); },
    });
    message=null; syncLobby();
  }catch(e){ message=['الغرفة مش موجودة أو الاتصال فشل','Room not found, or the connection failed']; }
  renderMenu();
}
$('helpok').onclick=()=>{ $('help').hidden=true; };
$('join').onclick=doJoin; $('cancel').onclick=()=>{ $('codebox').hidden=true; $('code').blur(); };
$('code').onkeydown=e=>{ if(e.key==='Enter') doJoin(); if(e.key==='Escape') $('cancel').onclick(); };
function leaveRoom(msg){ net?.close(); net=null; members.clear(); lobbyPlayers=[]; message=msg; if(race) endRace(); renderMenu(); }

/* ---------------- race ---------------- */
function startPressed(dev,nextRound){
  if(isClient()) return;
  if(!locals.length) locals.push(newPlayer(typeof dev==='string'?dev:(Object.keys(pollInput()).find(d=>d.startsWith('pad'))||'kb1'),freeColor()));
  syncLobby(); save();
  if(!nextRound) champ=settings.mode===1?{round:0,total:TRACKS.length,points:{},first:settings.track}:null;
  const grid=[];
  if(net) lobbyPlayers.forEach(p=>grid.push({owner:p.owner,color:p.color}));
  else locals.forEach(l=>grid.push({owner:'local',color:l.color}));
  const count={}; for(const g of grid){ g.li=count[g.owner]??0; count[g.owner]=g.li+1; }
  const humans=grid.length, trial=settings.mode===2, ai=trial?0:Math.min(settings.ai,8-Math.min(humans,8));
  const used=new Set(grid.map(g=>g.color)); let col=0;
  for(const g of grid) g.key=g.owner+':'+g.li;
  for(let k=0;k<ai;k++){ while(used.has(col)&&col<8) col++; const color=col<8?col:k%8; used.add(color); grid.unshift({owner:net?net.id:'local',color,ai:true,key:'ai'+k}); }   // AI starts in front
  if(champ&&champ.round) grid.sort((a,b)=>(champ.points[a.key]||0)-(champ.points[b.key]||0));   // leader starts last
  const track=champ?(champ.first+champ.round)%TRACKS.length:settings.track;
  const config={track,wet:isWet(TRACKS[track].theme,settings.weather),trial,laps:trial?Math.max(2,settings.laps):settings.laps,diff:settings.diff,catchup:settings.catchup,champ,grid};
  net?.send({t:'start',config});
  startRace(config);
}

function startRace(config){
  if(race) endRace(true);
  backdrop?.dispose(); backdrop=null;
  renderer.shadowMap.enabled=settings.quality2>0;
  const track=new Track(TRACKS[config.track]);
  const me=net?net.id:'local';
  // split screen: small views keep the detailed model only for the car right in front of the camera
  const players=config.grid.filter(g=>g.owner===me&&!g.ai).length;
  const near=players>2?12:players===2?18:undefined;
  const wet=!!config.wet, grip=wet?WET_GRIP:1;
  const world=buildWorld(renderer,track,settings.quality2,players,wet);
  const cars=config.grid.map((g,idx)=>{
    const car=new Car(track,track.gridSlot(idx)); car.gripMul=grip; car.puddle=wet?puddleAt:null; car.id=idx; car.key=g.key; car.draft=0; car.owner=g.owner; car.isAI=!!g.ai; car.color=g.color;
    car.mine=g.owner===me; startTiming(car); car.path=[];
    car.name=g.ai?L('كمبيوتر '+colourName(g.color),colourName(g.color)+' (CPU)'):(car.mine?L('لاعب ','Player ')+(g.li+1):L('أونلاين '+colourName(g.color),colourName(g.color)+' (online)'));
    if(g.ai&&car.mine){ car.driver=new Driver(track,config.diff,idx,grip*(wet?0.97:1)); car.power=car.driver.power; }
    car.model=buildCar(COLORS[g.color][0],settings.quality2,{interior:!g.ai&&car.mine,near}); world.scene.add(car.model.group);
    if(!g.ai&&car.mine) car.local=locals[g.li];
    return car;
  });
  const views=cars.filter(c=>c.local).map(car=>{
    const ui=createView($('hud'));
    if(world.night&&cars.filter(c=>c.local).length<3){ const l=new THREE.SpotLight(0xfff0d0,16,70,0.5,0.6,1.1); l.position.set(0,0.9,2); l.target.position.set(0,0.1,22); car.model.group.add(l,l.target); }
    return { car, ui, el:ui.el, cam:new THREE.PerspectiveCamera(62,1,0.2,9000), mode:0, yaw:car.h, init:false, note:'', noteT:0, resetCd:0 };
  });
  if(views.length>2) world.sun.castShadow=false;          // shadows cost a pass per view
  // photo mode's own lamp, switched off until then (adding a light later would rebuild every shader)
  const lamp=new THREE.DirectionalLight(0xdce6ff,0); world.scene.add(lamp,lamp.target);
  if(config.trial) for(const v of views){ v.ghost=buildGhostCar(settings.quality2); world.scene.add(v.ghost.group); }   // one each: every player is at a different spot on the lap
  if(!views.length){ const el=document.createElement('div'); $('hud').appendChild(el); }
  initAudio();
  for(const v of views) v.car.voice=engineVoice();
  race={ rivals:(cars.some(c=>!c.local)?[0,1,2]:[]).map(()=>({voice:engineVoice(true),car:null})), ambient:ambience(world.wet), tape:rewindSound(), config, track, world, cars, views, lamp, laps:config.laps, grip, ghostKey:recordKey(track.def.id,wet), ghost:config.trial?loadGhost(recordKey(track.def.id,wet)):null, fx:createEffects(world.scene,{theme:track.def.theme,cars,wet}), time:-3.6, recorded:0, rec:createRecorder(cars), recAcc:0, netAcc:0, paused:false, over:false, firstFinish:0, lastCount:4, pauseFocus:0 };
  cars.forEach(c=>c.model.update(c,0));
  document.body.classList.remove('watching'); $('replay').hidden=true;
  document.body.classList.add('racing'); $('menu').hidden=true; $('results').hidden=true; $('pause').hidden=true; $('map').hidden=false;
}
function endRace(restarting){
  if(!race) return;
  race.cars.forEach(c=>{ c.voice?.stop(); c.model.dispose(); });
  race.views.forEach(v=>v.ghost?.dispose());
  race.rivals.forEach(r=>r.voice?.stop()); race.ambient?.stop(); race.tape?.stop();
  race.fx.dispose(); race.world.dispose(); race=null;
  $('hud').replaceChildren(); $('results').hidden=true; $('pause').hidden=true; $('map').hidden=true; $('replay').hidden=true; $('photobar').hidden=true; $('toast').hidden=true; document.body.classList.remove('watching','photo');
  if(!restarting){ document.body.classList.remove('racing'); $('menu').hidden=false; showBackdrop(); syncLobby(); renderMenu(); }
}
function quitRace(){ if(isClient()) leaveRoom(''); else { net?.send({t:'menu'}); endRace(); } }
function dropOwner(owner){
  for(const c of race.cars.filter(c=>c.owner===owner)) race.world.scene.remove(c.model.group);
  race.cars=race.cars.filter(c=>c.owner!==owner);
}
const rnd=v=>Math.round(v*1000)/1000;
function sendStates(){
  const c=race.cars.filter(c=>c.mine).map(c=>[c.id,rnd(c.x),rnd(c.z),rnd(c.h),rnd(c.vx),rnd(c.vz),rnd(c.r),rnd(c.steer),rnd(c.brake),rnd(c.total),rnd(c.finished),rnd(c.slip),c.surface,c.lap]);
  if(c.length) net.send({t:'s',c});
}
function applyStates(list,from){
  for(const a of list){
    const car=race.cars.find(c=>c.id===a[0]);
    if(!car||car.mine||(from&&car.owner!==from)||!a.every(Number.isFinite)) continue;
    const [,x,z,h,vx,vz,r,steer,brake,total,finished,slip,surface,lap]=a;
    car.net={x,z,h,age:0}; Object.assign(car,{vx,vz,r,steer,brake,total,finished,slip,surface,lap});
  }
}
function followNet(c,dt){
  const n=c.net; if(!n) return; n.age+=dt; const age=Math.min(n.age,0.25);
  const px=n.x+c.vx*age, pz=n.z+c.vz*age, ph=n.h+c.r*age;
  const far=Math.hypot(px-c.x,pz-c.z)>8, k=far?1:Math.min(1,dt*10);
  c.x+=c.vx*dt; c.z+=c.vz*dt;
  c.x+=(px-c.x)*k; c.z+=(pz-c.z)*k; c.h+=Math.atan2(Math.sin(ph-c.h),Math.cos(ph-c.h))*k;
}

const fmt=t=>{ const m=t/60|0; return `${m}:${(t-m*60).toFixed(2).padStart(5,'0')}`; };
// seconds into the lap the ghost is compared on. On the first lap it starts as the car crosses the line, not on the grid
function lapClock(c){ if(c.finished) return null; const from=c.lap?c.lapStart:passedAt(c,0); return from==null?null:race.time-from; }
const order=()=>[...race.cars].sort((a,b)=>(a.finished&&b.finished)?a.finished-b.finished:a.finished?-1:b.finished?1:b.total-a.total);
function note(car,text,secs=2){ const v=race.views.find(v=>v.car===car); if(v){ v.note=text; v.noteT=secs; } }

function slipstream(c,cars){
  if(c.speed<25) return 0;
  const sh=Math.sin(c.h), ch=Math.cos(c.h); let best=0;
  for(const o of cars){ if(o===c) continue; const dx=o.x-c.x, dz=o.z-c.z, f=dx*sh+dz*ch, l=dx*ch-dz*sh;
    if(f>3&&f<28&&Math.abs(l)<1.9&&o.speed>20) best=Math.max(best,1-(f-3)/25); }
  return best;
}
function step(dt,inputs){
  const R=race; R.time+=dt;
  const go=R.time>=0;
  for(const c of R.cars){
    if(!c.mine){ followNet(c,dt); continue; }
    if(c.rewinding) continue;
    let inp;
    if(c.local){ const d=inputs[c.local.dev]||{steer:0,throttle:0,brake:0}; inp={...d, manual:c.local.manual===1, tc:c.local.tc===1, up:c.up, down:c.down}; c.up=c.down=false;
      if(c.finished) inp={...c.auto.drive(c,R.cars,dt)}; }
    else inp=c.driver.drive(c,R.cars,dt);
    if(c.finished){ inp.throttle*=0.5; }
    if(!go){ c.rpm+=((900+(inp.throttle||0)*5500)-c.rpm)*Math.min(1,dt*8); c.throttle=inp.throttle; continue; }
    c.draft=slipstream(c,R.cars);
    c.boost=1;
    if(R.config.catchup&&c.local){ const lead=Math.max(...R.cars.filter(o=>!o.isAI).map(o=>o.total)); c.boost=1+Math.max(0,Math.min(1,(lead-c.total-40)/200))*0.15; }
    c.step(dt,inp);
  }
  for(let i=0;i<R.cars.length;i++) for(let j=i+1;j<R.cars.length;j++){
    const a=R.cars[i], b=R.cars[j];
    if((a.mine||b.mine)&&!a.rewinding&&!b.rewinding) collide(a,b,!a.mine,!b.mine);
  }
  if(R.time>-2&&!R.over){ R.recAcc+=dt; if(R.recAcc>=1/RRATE){ R.recAcc%=1/RRATE; R.rec.record(R.time); } }     // for the replay
  if(!go) return;
  R.recorded+=dt;
  if(R.recorded>=1/RATE){ R.recorded%=1/RATE; for(const c of R.cars) if(c.mine&&!c.rewinding) record(c,R.time); }
  for(const c of R.cars){
    if(!c.mine||c.rewinding) continue;
    const lap=Math.floor(c.total/R.track.length);
    if(lap>c.lap&&!c.finished){
      c.lap=lap; c.lastLap=R.time-c.lapStart; c.lapStart=R.time;
      const best=!c.bestLap||c.lastLap<c.bestLap, trace=c.trace; endLap(c,best); if(best) c.bestLap=c.lastLap;
      if(c.local){ const id=recordKey(R.track.def.id,R.world.wet);
        // a lap that used rewind does not go into the record book
        if(!c.rewound&&(!records[id]||c.lastLap<records[id])){ records[id]=c.lastLap; save(); note(c,L('رقم قياسي! ','New record! ')+fmt(c.lastLap),3); }
        else note(c,lap===R.laps-1?L('آخر لفة!','Final lap!'):fmt(c.lastLap)); beep(880); }
      // the ghost is a flying lap (not the first, which starts from the grid), driven without rewinding
      if(R.config.trial&&c.local&&lap>=2&&!c.rewound&&(!R.ghost||c.lastLap<R.ghost.time)){
        R.ghost=pack(c.path,trace,c.lastLap); saveGhost(R.ghostKey,R.ghost); R.newGhost=true;
        const v=R.views.find(v=>v.car===c); if(v&&v.noteT<=0) note(c,L('شبح جديد! ','New ghost! ')+fmt(c.lastLap),3);
      }
      c.path=[];
      c.rewound=false;
      if(lap>=R.laps){ c.finished=R.time; if(c.local){ c.auto=new Driver(R.track,0,c.id,R.grip); note(c,L('خلصت السباق!','Finished!'),5); } }
    }
  }
  for(const c of R.cars) if(!c.rewinding){ mark(c,R.time,R.track.length); if(R.config.trial&&c.local&&!c.finished) sample(c,R.time-c.lapStart); }
}

// hold the rewind button to take back the last seconds. Alone against the computer the whole race goes back;
// with other people racing only your own car does, and it costs you the time. True while the race itself runs backwards.
function rewind(inputs,dt){
  const R=race, solo=!net&&R.cars.filter(c=>!c.isAI).length===1;
  let world=false;
  for(const v of R.views){
    const c=v.car, held=!R.paused&&!R.over&&!c.finished&&R.time>0&&!!inputs[c.local.dev]?.rewind;
    if(v.cursor==null){
      if(!held||!(c.history?.length>RATE)) continue;
      v.from=v.cursor=c.history.length-1;
    }
    // each press takes back at least 1.2 s, and as far as it is held
    const least=Math.max(0,v.from-RATE*1.2), more=held||v.cursor>least;
    v.cursor=more?Math.max(held?0:least,v.cursor-dt*RATE*2.2):Math.round(v.cursor);
    for(const o of solo?R.cars:[c]){
      o.rewinding=more; o.up=o.down=false;
      if(!(o.history?.length>v.cursor)) continue;
      const at=apply(o,v.cursor);
      if(solo&&o===c){ R.time=at; if(R.firstFinish>at) R.firstFinish=0; }
      if(!more){ o.history.length=v.cursor+1; if(o.driver) o.driver.stuck=0; }
    }
    c.rewound=true;
    if(!more) v.cursor=null; else world||=solo;
  }
  return world;
}

function showResults(){
  const R=race, ch=R.config.champ;
  if(!R.over){ R.over=true;
    if(ch){ R.final=order(); R.gain=new Map(); R.final.forEach((c,i)=>{ R.gain.set(c,POINTS[i]||0); ch.points[c.key]=(ch.points[c.key]||0)+(POINTS[i]||0); }); champ=ch; } }
  $('results').hidden=false;
  const last=ch&&ch.round>=ch.total-1;
  const rows=ch?(last?[...R.final].sort((a,b)=>ch.points[b.key]-ch.points[a.key]):R.final):order();
  $('title').textContent=ch?(last?`${L('🏆 بطل البطولة','🏆 Champion')}: ${rows[0].name}`:L(`الجولة ${ch.round+1} من ${ch.total}`,`Round ${ch.round+1} of ${ch.total}`)):R.config.trial&&R.ghost?`${R.newGhost?L('👻 شبح جديد','👻 New ghost'):L('👻 الشبح','👻 Ghost')} ${fmt(R.ghost.time)}`:L('النتيجة','Results');
  $('again').textContent=ch&&!last?L('السباق الجاي (Start)','Next race (Start)'):L('سباق تاني (Start)','Race again (Start)');
  $('table').innerHTML=`<tr><th>#</th><th>${L('السواق','Driver')}</th><th>${L('الوقت','Time')}</th><th>${L('أحسن لفة','Best lap')}</th>${ch?`<th>${L('النقط','Points')}</th>`:''}</tr>`+rows.map((c,i)=>`<tr class="${c.local?'me':''}"><td>${i+1}</td><td><i style="background:${COLORS[c.color][0]}"></i>${c.name}</td><td dir="ltr">${c.finished?fmt(c.finished):'—'}</td><td dir="ltr">${c.bestLap?fmt(c.bestLap):''}</td>${ch?`<td dir="ltr">${ch.points[c.key]} (+${R.gain.get(c)})</td>`:''}</tr>`).join('');
  $('again').hidden=$('tomenu').hidden=isClient();
  $('watch').hidden=R.rec.frames.length<RRATE*2;
  $('wait').hidden=!isClient(); $('leave').hidden=!net;
}
/* ---------------- replay ---------------- */
function freshEffects(){ race.fx.dispose(); race.fx=createEffects(race.world.scene,{theme:race.track.def.theme,cars:race.cars,wet:race.world.wet}); }
function startReplay(){
  const R=race; if(R.replay||R.rec.frames.length<RRATE*2) return;
  const list=order(), mine=list.find(c=>c.local)||list[0];
  R.replay={ t:R.rec.frames[0].t, restore:R.rec.hold(), cam:new THREE.PerspectiveCamera(45,1,0.25,9000), director:createDirector(R.track), list, target:list.indexOf(mine), ear:null };
  freshEffects();
  R.world.sun.castShadow=settings.quality2>0; R.world.guide.show(0,0,0);
  R.cars.forEach(c=>c.model.detail(55));
  $('results').hidden=true; $('replay').hidden=false; document.body.classList.add('watching');
}
function stopReplay(){
  const R=race; R.replay.restore(); R.replay=null; freshEffects();
  R.world.sun.castShadow=settings.quality2>0&&R.views.length<=2;
  R.cars.forEach(c=>{ c.model.detail(); c.model.update(c,0); });
  $('replay').hidden=true; document.body.classList.remove('watching'); $('results').hidden=false;
}
function replayFrame(inputs,dt){
  const R=race, V=R.replay, first=R.rec.frames[0].t, last=R.rec.frames.at(-1).t;
  let rate=1;
  for(const s of Object.values(inputs)){
    if(s.back||s.start){ stopReplay(); return; }
    if(s.ok) V.director.skip();
    if(s.reset){ V.target=(V.target+1)%V.list.length; V.director.reset(); }
    if(s.throttle>0.5) rate=4; else if(s.brake>0.5) rate=0.3;
  }
  const step=dt*rate;
  V.t+=step;
  if(V.t>last+1.5){ V.t=first; freshEffects(); V.director.reset(); }
  R.rec.apply(Math.min(V.t,last));
  R.cars.forEach(c=>c.model.update(c,step));
  R.world.animate(V.t); R.world.startLights(V.t); R.fx.update(R.cars,step);
  if(!R.cars.includes(V.list[V.target])) V.target=V.list.findIndex(c=>R.cars.includes(c));     // someone left the room
  const car=V.list[V.target], cut=V.director.update(V.cam,car,step,R.cars);
  R.world.focus(car.x,car.z); R.world.wind(0,0);
  mirrorOn=true; renderView(R.world,V.cam,[0,0,size[0],size[1]]);
  $('rname').textContent=car.name+(rate>1?'  ⏩':rate<1?'  🐢':'');
  // heard from the camera
  const p=V.cam.position, dir=V.cam.getWorldDirection(new THREE.Vector3()), still=cut||!V.ear||dt<=0;
  const ear={ x:p.x, z:p.z, h:Math.atan2(dir.x,dir.z), vx:still?0:(p.x-V.ear.x)/dt, vz:still?0:(p.z-V.ear.z)/dt };
  V.ear=ear;
  for(const c of R.cars) if(c.local){ const o=hear(c,ear);
    c.voice?.set({rpm:c.rpm*o.pitch,load:c.throttle,gear:c.gear,slip:c.slip*o.near,speed:V.director.kind==='hood'?c.speed:0,vol:Math.min(1,o.near*o.near*1.3),side:o.side}); }
  soundscape(false,dt,[ear]);
}

function again(){ const ch=race?.config.champ; const next=ch&&ch.round<ch.total-1; if(next){ champ=ch; champ.round++; } startPressed(undefined,next); }
$('again').onclick=again;
$('tomenu').onclick=quitRace; $('watch').onclick=startReplay; $('leave').onclick=()=>{ if(net) leaveRoom(null); else endRace(); };

function setPause(p){ race.paused=p; race.pauseFocus=0; $('pause').hidden=!p; $('restart').hidden=!!isClient(); $('photo').hidden=!!net; paintPause(); }   // online the world doesn't stop, so no photos
const pauseButtons=()=>[$('resume'),$('restart'),$('photo'),$('quit')].filter(b=>!b.hidden);
function paintPause(){ pauseButtons().forEach((b,i)=>b.classList.toggle('focus',i===race.pauseFocus)); }
$('resume').onclick=()=>setPause(false); $('photo').onclick=()=>startPhoto(); $('restart').onclick=()=>{ const ch=race.config.champ; if(ch){ champ=ch; startPressed(undefined,true); } else startPressed(); }; $('quit').onclick=quitRace;

/* ---------------- photo mode ---------------- */
// stop the race, fly a camera around your car and save the picture
const FILTERS=[
  {name:['طبيعي','Natural'],look:{}},
  {name:['سينما','Cinema'],look:{saturation:0.92,contrast:1.14,tint:[1.06,1,0.9],shadows:[0,0.014,0.03],bars:0.105}},
  {name:['أبيض وأسود','Black and white'],look:{saturation:0,contrast:1.18,tint:[1,1,1],shadows:[0,0,0]}},
  {name:['دافي','Warm'],look:{saturation:1.18,contrast:1.06,tint:[1.1,1,0.85],shadows:[0.012,0.004,0]}},
];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function startPhoto(){
  const R=race; if(net||R.photo) return;
  const v=R.views.find(v=>v.car.local.dev===R.pauseDev)||R.views[0]; if(!v) return;
  const c=v.car, p=v.cam.position, dx=p.x-c.x, dy=p.y-0.65, dz=p.z-c.z, far=Math.hypot(dx,dy,dz), seat=v.mode===4;
  // start where the race camera was; from the driver's seat, step outside to the front of the car
  R.photo={ car:c, yaw:seat?c.h+0.75:Math.atan2(dx,dz), pitch:seat?0.1:Math.asin(clamp(dy/far,-0.04,1)), dist:seat?6.5:clamp(far,3.2,12),
    fov:46, panX:0, panY:0, filter:0, blur:true, toast:0, drag:null, cam:new THREE.PerspectiveCamera(46,1,0.2,9000) };
  R.cars.forEach(o=>o.model.detail(60)); R.world.sun.castShadow=settings.quality2>0;
  $('pause').hidden=true; $('photobar').hidden=false; document.body.classList.add('photo');
}
function stopPhoto(){
  const R=race; R.photo=null;
  R.cars.forEach(o=>o.model.detail()); R.world.sun.castShadow=settings.quality2>0&&R.views.length<=2; R.lamp.intensity=0;
  $('photobar').hidden=true; $('toast').hidden=true; document.body.classList.remove('photo');
  setPause(true); R.pauseFocus=pauseButtons().indexOf($('photo')); paintPause();
}
function drawPhoto(){
  const R=race, P=R.photo, c=P.car, cam=P.cam, [W,H]=size, flat=Math.cos(P.pitch)*P.dist;
  cam.position.set(c.x+Math.sin(P.yaw)*flat, Math.max(0.2,0.65+Math.sin(P.pitch)*P.dist), c.z+Math.cos(P.yaw)*flat);
  cam.lookAt(c.x+Math.cos(P.yaw)*P.panX, 0.65+P.panY, c.z-Math.sin(P.yaw)*P.panX);           // the right stick slides the car around the frame
  cam.userData.fov=P.fov;
  // like a photographer's reflector: light from the camera's side, so the car is never a black shape
  R.lamp.position.set(cam.position.x,cam.position.y+3,cam.position.z); R.lamp.target.position.set(c.x,0.6,c.z); R.lamp.intensity=R.world.night?0.7:R.world.wet?0.9:0.8;
  const focus=Math.hypot(cam.position.x-c.x,cam.position.y-0.65,cam.position.z-c.z);
  R.world.focus(c.x,c.z); R.world.wind(0,0); R.world.guide.show(0,0,0); mirrorOn=true;
  renderView(R.world,cam,[0,0,W,H],0,false,false,{...FILTERS[P.filter].look,dof:P.blur?focus*0.95:0,focus});
}
function takePhoto(){
  const [W,H,ratio]=size, big=Math.max(ratio,Math.min(2,2560/W));       // at least 1440p wide, whatever the window
  renderer.setPixelRatio(big); renderer.setSize(W,H); drawPhoto();
  renderer.domElement.toBlob(savePhoto,'image/png');                    // copies the canvas now, before anything draws over it
  renderer.setPixelRatio(ratio); renderer.setSize(W,H); post.trim(); drawPhoto();
  const flash=$('flash'); flash.hidden=true; void flash.offsetWidth; flash.hidden=false; beep(2400,0.04);
}
function savePhoto(blob){
  const say=text=>{ if(!race?.photo) return; $('toast').textContent=text; $('toast').hidden=false; race.photo.toast=3; };
  if(!blob) return say(L('الصورة متحفظتش','Could not save the photo'));
  const d=new Date(), two=n=>String(n).padStart(2,'0'), a=document.createElement('a');
  a.href=URL.createObjectURL(blob); a.download=`sebaq-${d.getFullYear()}${two(d.getMonth()+1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}.png`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  say(desktop?L('📷 اتحفظت في الصور، فولدر Sebaq','📷 Saved in Pictures, Sebaq folder'):L('📷 الصورة اتنزلت','📷 Photo downloaded'));
}
function photoFrame(inputs,dt){
  const R=race, P=R.photo; let shoot=false;
  for(const [dev,s] of Object.entries(inputs)){
    if(s.back||s.start){ stopPhoto(); return; }
    P.yaw+=(s.steer||0)*dt*1.9;
    P.pitch=clamp(P.pitch+(s.tilt||0)*dt*1.1,-0.04,1.35);
    P.dist=clamp(P.dist*Math.exp(-(s.zoom||0)*dt*1.1),3,45);
    P.panX=clamp(P.panX-(s.panX||0)*dt*2,-3,3); P.panY=clamp(P.panY+(s.panY||0)*dt*1.5,-0.6,2.5);
    if(dev.startsWith('pad')&&(s.next||s.prev)) P.fov=clamp(P.fov+(s.next?-8:8),14,78);        // RB: longer lens
    if(s.lens) P.fov=P.fov>22?P.fov-16:78;
    if(s.cam) P.blur=!P.blur;
    if(s.reset) P.filter=(P.filter+1)%FILTERS.length;
    if(s.ok) shoot=true;
  }
  if(shoot) takePhoto(); else drawPhoto();
  R.cars.forEach(c=>c.voice?.set({rpm:c.rpm,load:0,vol:0})); soundscape(true,dt);
  if(P.toast>0&&(P.toast-=dt)<=0) $('toast').hidden=true;
  const label=`${L('العدسة','Lens')} ${Math.round(12/Math.tan(P.fov*Math.PI/360))}mm · ${L('الفلتر','Filter')}: ${L(...FILTERS[P.filter].name)} · ${L('تمويه الخلفية','Background blur')}: ${P.blur?L('شغال','on'):L('مقفول','off')}`;
  if($('photomode').textContent!==label) $('photomode').textContent=label;
}
// the mouse works too: drag to orbit, wheel to zoom
$('gl').addEventListener('pointerdown',e=>{ const P=race?.photo; if(P){ P.drag=[e.clientX,e.clientY]; $('gl').setPointerCapture(e.pointerId); } });
$('gl').addEventListener('pointermove',e=>{ const P=race?.photo; if(!P?.drag) return; P.yaw-=(e.clientX-P.drag[0])*0.006; P.pitch=clamp(P.pitch+(e.clientY-P.drag[1])*0.004,-0.04,1.35); P.drag=[e.clientX,e.clientY]; });
addEventListener('pointerup',()=>{ if(race?.photo) race.photo.drag=null; });
addEventListener('wheel',e=>{ const P=race?.photo; if(P) P.dist=clamp(P.dist*Math.exp(e.deltaY*0.001),3,45); },{passive:true});

/* ---------------- camera, HUD, rendering ---------------- */
function camera(v,inp,dt){
  const c=v.car, cam=v.cam;
  const shot=window.__sebaq?.photo?.(c);
  if(shot){ cam.position.set(...shot.pos); cam.lookAt(...shot.at); cam.userData.fov=shot.fov; return; }
  const fwd=c.forward, velYaw=fwd>8?Math.atan2(c.vx,c.vz):c.h;
  const target=c.h+Math.atan2(Math.sin(velYaw-c.h),Math.cos(velYaw-c.h))*0.3;
  v.yaw+=Math.atan2(Math.sin(target-v.yaw),Math.cos(target-v.yaw))*(v.init?1-Math.exp(-dt*14):1);
  const back=inp?.look?Math.PI:0;
  if(v.mode===4){
    const y=c.h+back, e=c.model.eye;
    cam.position.copy(e); c.model.group.updateMatrixWorld(); c.model.group.localToWorld(cam.position);
    cam.lookAt(cam.position.x+Math.sin(y)*10,cam.position.y-1,cam.position.z+Math.cos(y)*10);
  } else if(v.mode<2){
    const dist=v.mode===0?6.6:10, hgt=v.mode===0?2.2:3.6, y=v.yaw+back;
    cam.position.set(c.x-Math.sin(y)*dist,hgt,c.z-Math.cos(y)*dist);
    cam.lookAt(c.x+Math.sin(y)*4,0.9,c.z+Math.cos(y)*4);
  } else {
    const y=c.h+back, f=v.mode===2?0.35:2.4, hgt=v.mode===2?1.55:0.75;
    cam.position.set(c.x+Math.sin(c.h)*f*(back?-1:1),hgt,c.z+Math.cos(c.h)*f*(back?-1:1));
    cam.lookAt(cam.position.x+Math.sin(y)*10,hgt-0.25,cam.position.z+Math.cos(y)*10);
  }
  // small shake at speed and on kerbs/grass
  const shake=(c.surface?0.035:0)*Math.min(1,c.speed/20)+Math.max(0,c.speed-55)*0.0003;
  cam.position.x+=(Math.random()-0.5)*shake; cam.position.y+=(Math.random()-0.5)*shake;
  cam.userData.fov=(v.mode<2?60:v.mode===4?64:70)+Math.min(14,c.speed*0.16);
  v.init=true;
}
function layout(n,w,h){
  if(n<=1) return [[0,0,w,h]];
  if(n===2) return settings.split===1?[[0,0,w/2,h],[w/2,0,w/2,h]]:[[0,0,w,h/2],[0,h/2,w,h/2]];
  return [[0,0,w/2,h/2],[w/2,0,w/2,h/2],[0,h/2,w/2,h/2],[w/2,h/2,w/2,h/2]];
}
function hud(v,rect,standing){
  const c=v.car, ui=v.ui, [x,y,w,h]=rect, t=Math.max(0,race.time), place=standing.indexOf(c);
  Object.assign(v.el.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});
  v.el.classList.toggle('small',h<520||w<760);
  ui.set('pos',`${place+1}<small>/${standing.length}</small>`);
  ui.set('lap',`${L('لفة','Lap')} ${Math.max(1,Math.min(race.laps,c.lap+1))}/${race.laps}`);
  const ghost=race.ghost, clock=ghost?lapClock(c):null;
  ui.set('times',`<b>${fmt(c.finished||t)}</b><small>${L('اللفة','This lap')} ${fmt(c.finished?c.lastLap:t-c.lapStart)}</small>${c.bestLap?`<small>${L('الأحسن','Best')} ${fmt(c.bestLap)}</small>`:''}${ghost?`<small class="ghost">${L('الشبح','Ghost')} ${fmt(ghost.time)}</small>`:''}`);
  const d=clock!=null?ghostDelta(ghost,c,clock,race.track.length):lapDelta(c,t,race.track.length);
  ui.set('delta',d==null?'':`<span class="${d>0?'up':'down'}">${d>0?'+':'−'}${Math.abs(d).toFixed(2)}</span>`);
  // seconds to the car ahead (▲) and the car behind (▼)
  const gap=(mark,other,was)=>was==null?'':`<div>${mark}<i style="background:${COLORS[other.color][0]}"></i>${Math.min(99,Math.max(0,t-was)).toFixed(1)}</div>`;
  const ahead=standing[place-1], behind=standing[place+1];
  let gaps='';
  if(t>3&&!c.finished){
    if(ahead&&!ahead.finished) gaps+=gap('▲',ahead,passedAt(ahead,c.total));
    if(behind&&!behind.finished) gaps+=gap('▼',behind,passedAt(c,behind.total));
  }
  ui.set('gaps',gaps);
  ui.dial({rpm:c.rpm,kmh:Math.round(c.speed*3.6),gear:c.gear<0?'R':c.gear,abs:c.abs,tc:c.tcCut<0.9,blink:(performance.now()/90|0)%2===0});
  let text=v.noteT>0?v.note:'';
  if(v.cursor!=null) text=L('⏪ رجوع الزمن','⏪ Rewind');
  else if(race.time<0) text=race.time>-3?String(Math.ceil(-race.time)):L('استعد','Get ready');
  else if(race.time<1) text=L('انطلق!','GO!');
  else if(!text&&c.draft>0.3) text=L('سلِبستريم »','Slipstream »');
  else if(!text){ const t2=race.track, along=Math.sin(c.h)*t2.tx[c.hint]+Math.cos(c.h)*t2.tz[c.hint]; if(along<-0.3&&c.speed>3) text=L('عكس الاتجاه ⚠','Wrong way ⚠'); }
  ui.set('note',text);
}
function minimap(){
  const cv=$('map'), g=cv.getContext('2d'), t=race.track, W=cv.width;
  const span=Math.max(t.maxX-t.minX,t.maxZ-t.minZ), k=(W-20)/span;
  // +x is to the driver's left when heading +z, so mirror x to read like a real map
  const px=x=>W/2-(x-(t.minX+t.maxX)/2)*k, pz=z=>W/2-(z-(t.minZ+t.maxZ)/2)*k;
  g.clearRect(0,0,W,W); g.lineJoin='round';
  g.beginPath(); for(let i=0;i<t.n;i+=3){ i?g.lineTo(px(t.x[i]),pz(t.z[i])):g.moveTo(px(t.x[i]),pz(t.z[i])); } g.closePath();
  g.strokeStyle='rgba(0,0,0,.6)'; g.lineWidth=9; g.stroke(); g.strokeStyle='#eee'; g.lineWidth=4; g.stroke();
  g.fillStyle='#ffcc33'; g.fillRect(px(t.x[0])-4,pz(t.z[0])-4,8,8);
  if(race.ghost) for(const v of race.views){ const t=lapClock(v.car), p=t==null?null:poseAt(race.ghost,t);
    if(p){ g.beginPath(); g.arc(px(p.x),pz(p.z),7,0,7); g.lineWidth=3; g.strokeStyle='#6fd8ff'; g.stroke(); } }
  for(const c of race.cars){ g.beginPath(); g.arc(px(c.x),pz(c.z),c.local?7:5,0,7); g.fillStyle=COLORS[c.color][0]; g.fill(); g.lineWidth=2; g.strokeStyle=c.local?'#fff':'#000'; g.stroke(); }
}

let size=[0,0,0], resScale=1, frameAvg=16, resWait=0;
// keep split screen smooth: drop resolution when frames get slow, restore when there is headroom
function adapt(ms){
  frameAvg+=(Math.min(ms,100)-frameAvg)*0.05; resWait-=ms;
  if(resWait>0) return;
  if(frameAvg>19&&resScale>0.55){ resScale=Math.max(0.55,resScale-0.1); resWait=1500; }
  else if(frameAvg<17.5&&resScale<1){ resScale=Math.min(1,resScale+0.05); resWait=4000; }
}
function resize(){
  const w=innerWidth,h=innerHeight, pr=[0.75,Math.min(devicePixelRatio,1),Math.min(devicePixelRatio,1.15),Math.min(devicePixelRatio,1.5)][settings.quality2]*(race?resScale:1);
  if(size[0]!==w||size[1]!==h||size[2]!==pr){ size=[w,h,pr]; renderer.setPixelRatio(pr); renderer.setSize(w,h); }
}
let mirrorOn=true;
function renderView(world,cam,rect,speed=0,cockpit=false,rewinding=false,extra=null){       // extra: photo mode's lens and filter
  const [x,y,w,h]=rect, view=[x,size[1]-y-h,w,h];
  const aspect=w/h, fov=cam.userData.fov||(cam.userData.fov=cam.fov);
  if(cam.aspect!==aspect||cam.userData.applied!==fov){ cam.userData.applied=fov; cam.aspect=aspect; cam.fov=aspect>2.4?fov*0.75:aspect<1.1?Math.min(95,fov*1.18):fov; cam.updateProjectionMatrix(); }
  cam.updateMatrixWorld();
  renderer.shadowMap.needsUpdate=true;
  if(world.mirror){ if(mirrorOn) world.mirror.render(renderer,cam); else world.mirror.off(); }
  if(settings.quality2===0&&!extra){       // lightest: straight to the screen
    renderer.setViewport(...view); renderer.setScissor(...view); renderer.setScissorTest(true);
    renderer.toneMappingExposure=world.look.exposure; renderer.render(world.scene,cam);
  } else post.render(world.scene,cam,view,Math.max(1,settings.quality2),{...world.look,speed,drops:cockpit&&world.wet,time:performance.now()/1000%600,rewind:rewinding?1:0,...extra});
}

/* ---------------- main loop ---------------- */
function menuFrame(inputs,dt){
  let dirty=false;
  if(!$('codebox').hidden&&Object.entries(inputs).some(([d,s])=>d.startsWith('pad')&&s.back)) $('cancel').click();
  if(!$('help').hidden){ if(Object.values(inputs).some(s=>s.ok||s.back||s.start)) $('help').hidden=true; }
  else if($('codebox').hidden){
    for(const [dev,s] of Object.entries(inputs)){
      const li=locals.findIndex(l=>l.dev===dev), list=rows();
      if(s.ok){
        initAudio();
        if(li<0&&locals.length<4){ locals.push(newPlayer(dev,freeColor())); rumble(dev,0.5,0.5); syncLobby(); }
        else { const r=list[focus]; if(r&&!r.disabled){ r.change?r.change(1):r.act(dev); } }
        dirty=true;
      }
      if(race) return;
      if(s.back&&li>=0){ locals.splice(li,1); syncLobby(); dirty=true; }
      if(li>=0&&(s.prev||s.next)){ const used=new Set(lobbyPlayers.concat(locals).map(p=>p.color)); let c=locals[li].color; for(let k=0;k<8;k++){ c=(c+(s.next?1:7))%8; if(!used.has(c)) break; } locals[li].color=c; syncLobby(); dirty=true; }
      if(li>=0&&(s.reset||s.cam)){ const l=locals[li]; if(s.reset) l.manual^=1; else l.tc^=1; save(); dirty=true; }
      if(s.navUp||s.navDown){ focus=(focus+(s.navDown?1:-1)+list.length)%list.length; dirty=true; }
      if((s.navLeft||s.navRight)&&list[focus]?.change&&!list[focus].disabled){ list[focus].change(s.navRight?1:-1); dirty=true; }
      if(s.start&&li>=0){ startPressed(dev); if(race) return; }
    }
  }
  if(dirty) renderMenu();
  const b=backdrop; if(!b) return;
  b.t+=dt;
  const bay=b.bays[b.focus], glide=1-Math.exp(-dt*2.5), [W,H]=size;
  b.aim.x+=(bay.x-b.aim.x)*glide; b.aim.z+=(bay.z-b.aim.z)*glide;
  const a=bay.h+0.75+b.t*0.14;
  b.cam.position.set(b.aim.x+Math.sin(a)*6.8,1.45+Math.sin(b.t*0.11)*0.55,b.aim.z+Math.cos(a)*6.8);
  b.cam.lookAt(b.aim.x,0.55,b.aim.z);
  b.fill.target.position.set(b.aim.x,0.55,b.aim.z); b.fill.position.copy(b.cam.position).setY(3);
  b.cam.setViewOffset(W,H,Math.min($('menu').offsetWidth,W*0.45)/2,H*0.06,W,H);       // centre the car in the part the menu leaves free
  b.world.focus(b.aim.x,b.aim.z); b.world.animate(b.t);
  mirrorOn=true; renderView(b.world,b.cam,[0,0,W,H]);
}

// how a car sounds from a listener: how far, how loud, Doppler shift and left or right
function hear(c,e){
  const d=Math.hypot(c.x-e.x,c.z-e.z), x=(c.x-e.x)/(d||1), z=(c.z-e.z)/(d||1), away=(c.vx-e.vx)*x+(c.vz-e.vz)*z;
  return { d, near:Math.max(0,1-d/120), pitch:Math.max(0.85,Math.min(1.15,340/(340+away))), side:-(x*Math.cos(e.h)-z*Math.sin(e.h))*Math.min(1,d/6)*0.8 };
}
// the other cars heard from the nearest player on this screen, the crowd, and the rewind tape
function soundscape(frozen,dt,ears=race.views.length?race.views.map(v=>v.car):[order()[0]]){
  const R=race, heard=[];
  for(const c of R.cars){
    if(c.local) continue;
    let e=ears[0], d=1e9;
    for(const ear of ears){ const q=Math.hypot(c.x-ear.x,c.z-ear.z); if(q<d){ d=q; e=ear; } }
    if(d<120) heard.push({c,d,e});
  }
  heard.sort((a,b)=>a.d-b.d); heard.length=Math.min(heard.length,R.rivals.length);
  // a voice stays with its car while that car is still among the nearest
  for(const r of R.rivals) if(r.car&&!heard.some(h=>h.c===r.car)) r.car=null;
  for(const h of heard) if(!R.rivals.some(r=>r.car===h.c)) R.rivals.find(r=>!r.car).car=h.c;
  for(const r of R.rivals){
    const h=heard.find(h=>h.c===r.car);
    if(!h||frozen){ r.voice?.set({rpm:900,load:0,vol:0}); continue; }
    const {c,e}=h, o=hear(c,e);
    // online cars only send their motion, so their revs are guessed from speed
    const rpm=c.mine?c.rpm:2800+(c.speed%17)/17*4300;
    r.voice?.set({rpm:rpm*o.pitch,load:c.mine?c.throttle||0:0.7,vol:o.near*o.near*0.9/Math.sqrt(Math.max(1,ears.length)),side:o.side});
  }
  let stand=1e9; for(const e of ears) for(const s of R.world.stands) stand=Math.min(stand,Math.hypot(s.x-e.x,s.z-e.z));
  R.ambient?.set(Math.max(0,1-stand/90),frozen?0:1,dt);
  R.tape?.set(!frozen&&R.views.some(v=>v.cursor!=null));
}

function raceFrame(inputs,dt){
  const R=race;
  if(R.photo){ photoFrame(inputs,dt); return; }
  for(const s of Object.values(inputs)) if(s.start&&!R.over){ setPause(!R.paused); break; }
  if(R.paused){
    for(const [dev,s] of Object.entries(inputs)){
      const b=pauseButtons();
      if(s.navUp||s.navDown){ R.pauseFocus=(R.pauseFocus+(s.navDown?1:-1)+b.length)%b.length; paintPause(); }
      if(s.ok){ R.pauseDev=dev; b[R.pauseFocus].click(); break; }
      if(s.back){ setPause(false); break; }
    }
    if(race!==R||R.photo) return;
  } else if(R.over){
    if(R.overT>1&&Object.values(inputs).some(s=>s.cam)){ startReplay(); if(R.replay) return; }
    for(const s of Object.values(inputs)) if((s.ok||s.start)&&R.overT>2){ if(!isClient()){ if(s.start||race.config.champ) again(); else quitRace(); } break; }
    if(race!==R) return;
  }
  const frozen=(R.paused&&!net)||R.freeze;
  for(const v of R.views){
    const c=v.car, s=inputs[c.local.dev]||{};
    if(!R.paused){
      if(s.cam&&!R.over) v.mode=(v.mode+1)%5;
      if(s.up) c.up=true; if(s.down) c.down=true;
      v.resetCd-=dt;
      if(s.reset&&v.resetCd<=0&&R.time>0&&!c.finished&&!c.rewinding){ c.resetToTrack(); v.resetCd=3; v.init=false; }
    }
    v.noteT-=dt;
  }
  if(!frozen){
    const back=rewind(inputs,dt);
    if(!back&&dt>0){
      // the whole frame in slices no longer than a physics step, so fast screens never show a frame standing still
      const drive=R.paused?{}:inputs, n=Math.max(1,Math.ceil(dt/DT-0.05));
      for(let i=0;i<n;i++) step(dt/n,drive);
    }
    const count=Math.ceil(-R.time);
    if(count<R.lastCount&&count>=0&&count<4){ R.lastCount=count; beep(count===0?1320:660,count===0?0.5:0.18); if(!count) R.ambient?.cheer(); }
    if(net){ R.netAcc+=dt; if(R.netAcc>=1/30){ R.netAcc=0; sendStates(); } }
    R.cars.forEach(c=>c.model.update(c,c.rewinding?-dt:dt));
    R.world.animate(R.time);
    R.fx.update(R.cars,back?0:dt);
  }
  for(const v of R.views){
    const c=v.car, s=inputs[c.local.dev];
    if(c.impact>0.08){ thud(c.impact); rumble(c.local.dev,c.impact,c.impact,180); }
    else if(!frozen&&!c.rewinding){
      const rough=c.surface&&c.speed>8, strong=rough?0.25:0, weak=rough?0.35:c.slip>0.4?c.slip*0.45:0;
      const left=c.abs?0.45:0, right=c.spin>0.2&&c.throttle>0.3?Math.min(0.5,c.spin*0.5):0;   // triggers: locking under braking, spinning under power
      if(strong||weak||left||right) rumble(c.local.dev,strong,weak,60,left,right);
    }
    c.impact=0;
    c.voice?.set({rpm:c.rpm,load:c.throttle||0,gear:c.gear,slip:c.slip,speed:c.speed,surface:c.surface,shifting:c.shift>0,vol:frozen?0:(v.cursor!=null?0.35:1)/Math.sqrt(R.views.length)});
    camera(v,s,dt);
  }
  soundscape(frozen,dt);
  // finish
  const humans=R.cars.filter(c=>!c.isAI);
  if(!R.firstFinish&&humans.some(c=>c.finished)){ R.firstFinish=R.time; R.ambient?.cheer(); }
  if(!R.over&&R.firstFinish&&(humans.every(c=>c.finished)||R.time-R.firstFinish>90)){ R.overT=0; R.paused=false; $('pause').hidden=true; showResults(); }
  if(R.over){ R.overT+=dt; if((R.overT%1)<dt) showResults(); }

  const [W,H]=size, rects=layout(R.views.length,W,H), standing=order();
  mirrorOn=R.views.length<3; R.world.startLights(R.time);
  R.views.forEach((v,i)=>{ if(R.views.length>2) v.el.classList.add(i%2?'rc':'lc'); R.world.focus(v.car.x,v.car.z);
    const inside=v.mode===4; v.car.model.inside(inside,R.world.cabinGlow);
    R.world.wind(v.car.vx,v.car.vz); R.world.guide.show(v.car.s,v.car.speed,v.car.finished?0:settings.line);
    if(v.ghost){ const t=R.ghost?lapClock(v.car):null; v.ghost.show(t==null?null:poseAt(R.ghost,t),frozen?0:dt,v.cam); }
    renderView(R.world,v.cam,rects[i],Math.max(0,Math.min(1,(v.car.speed-28)/55))*(inside?0.035:0.06),inside,v.cursor!=null); hud(v,rects[i],standing);
    v.ghost?.hide(); v.car.model.inside(false); });
  if(R.views.length===3||!R.views.length){           // spare screen follows the leader
    const lead=standing[0]; R.tv||={car:lead,cam:new THREE.PerspectiveCamera(55,1,0.3,9000),mode:1,yaw:lead.h,init:false};
    R.tv.car=lead; camera(R.tv,null,dt); R.world.focus(lead.x,lead.z); R.world.wind(lead.vx,lead.vz); R.world.guide.show(0,0,0); renderView(R.world,R.tv.cam,rects[3]||rects[0]);
  }
  $('map').className='n'+Math.max(1,R.views.length)+(settings.split===1&&R.views.length===2?' side':'');
  minimap();
}

let prev=performance.now(), meterT=0, meterN=0;
{ const gl=renderer.getContext(), info=gl.getExtension('WEBGL_debug_renderer_info');
  const name=info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):'';
  $('gpu').hidden=!/swiftshader|llvmpipe|basic render/i.test(name); }
function frame(now){
  const dt=Math.min(0.1,Math.max(0,(now-prev)/1000)); prev=now;
  if(race&&!race.photo&&!document.hidden) adapt(dt*1000);          // a photo may take its time to draw
  resize();
  const inputs=pollInput();
  if(race?.replay) replayFrame(inputs,dt); else if(race) raceFrame(inputs,dt); else menuFrame(inputs,dt);
  $('sound').hidden=!audioBlocked();
  meterT+=dt; meterN++;
  if(meterT>0.5){ const m=$('fps'); m.hidden=!settings.fps; m.textContent=`${Math.round(meterN/meterT)} FPS${race&&resScale<1?' · '+Math.round(resScale*100)+'%':''}`; meterT=0; meterN=0; }
}
addEventListener('gamepaddisconnected',e=>{ const dev='pad'+e.gamepad.index; if(race){ if(!race.replay&&race.views.some(v=>v.car.local.dev===dev)&&!race.paused) setPause(true); } else { locals=locals.filter(l=>l.dev!==dev); syncLobby(); renderMenu(); } });
addEventListener('gamepadconnected',()=>renderMenu());

loadCarAssets().then(()=>{ $('loading').remove(); showBackdrop(); renderMenu(); renderer.setAnimationLoop(frame); })
  .catch(e=>{ $('loading').textContent=L('حصل خطأ في التحميل: ','Loading failed: ')+e.message; console.error(e); });
window.__sebaq={ audioInfo, photo:null, start:()=>{ if(!locals.length) locals.push(newPlayer('kb1',0)); startPressed('kb1'); }, quit:()=>endRace(), get race(){ return race; }, get net(){ return net; }, get locals(){ return locals; }, settings, step:n=>{ for(let i=0;i<n;i++) step(DT,{}); },
  stats:()=>{ const i=renderer.info; i.autoReset=false; i.reset(); frame(performance.now()); const s={calls:i.render.calls,triangles:i.render.triangles,textures:i.memory.textures,geometries:i.memory.geometries}; i.autoReset=true; return s; } };
