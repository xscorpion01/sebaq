// driving line, rewind and frame-rate independence in the real page: node test/features.mjs
import { chromium } from 'playwright-core';
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
const page=await browser.newPage({viewport:{width:960,height:540}});
const errors=[]; page.on('pageerror',e=>errors.push(e.message)); page.on('console',m=>{ if((m.type()==='error'||m.type()==='warning')&&!/GL Driver|ReadPixels/.test(m.text())) errors.push(m.text().slice(0,400)); });
await page.addInitScript(()=>localStorage.setItem('sebaq',JSON.stringify({settings:{quality2:2,ai:3,laps:2,fps:0}})));
await page.goto('file://'+process.cwd()+'/dist/sebaq.html');
await page.waitForSelector('#loading',{state:'detached',timeout:180000});
const frames=n=>page.evaluate(n=>new Promise(r=>{ const f=()=>--n<0?r():requestAnimationFrame(f); f(); }),n);
let failed=0; const check=(name,ok,info='')=>{ console.log(ok?'ok  ':'FAIL',name,info); if(!ok) failed++; };

await page.evaluate(()=>__sebaq.start()); await frames(3);
await page.keyboard.press('KeyV');       // a key press lets the sound start
await page.waitForTimeout(1500);
const sound=await page.evaluate(()=>__sebaq.audioInfo());
check('engine worklet runs in the page',sound.state==='running'&&sound.worklet===true,JSON.stringify(sound));

// ---- driving line: arrive at a braking zone far too fast ----
const place=speed=>page.evaluate(speed=>{
  const R=__sebaq.race, t=R.track, c=R.views[0].car, v=t.speedProfile(1.15,0.95);
  let i=0, drop=0; for(let k=0;k<t.n;k++){ const d=v[k]-v[(k+55)%t.n]; if(d>drop){ drop=d; i=k; } }     // the hardest braking point
  c.x=t.rx[i]; c.z=t.rz[i]; c.h=Math.atan2(t.rx[i+4]-t.rx[i],t.rz[i+4]-t.rz[i]); c.vx=Math.sin(c.h)*speed; c.vz=Math.cos(c.h)*speed; c.hint=i; c.s=i*t.ds;
  R.views[0].yaw=c.h; R.time=4; R.freeze=true; c.model.update(c,0);
},speed);
await place(78); await frames(4); await page.screenshot({path:'test/line-fast.png'});
await place(30); await frames(4); await page.screenshot({path:'test/line-slow.png'});
await page.evaluate(()=>{ __sebaq.race.freeze=false; __sebaq.quit(); });

// ---- rewind: drive, then hold the button ----
await page.evaluate(()=>__sebaq.start()); await frames(2);
await page.evaluate(()=>__sebaq.step(120*4));                 // past the countdown
await page.keyboard.down('KeyW');
await page.evaluate(()=>__sebaq.step(120));
await page.waitForTimeout(100);
const read=()=>page.evaluate(()=>{ const R=__sebaq.race, c=R.views[0].car; return {time:+R.time.toFixed(2),total:+c.total.toFixed(1),kmh:Math.round(c.speed*3.6),hist:c.history?.length||0,others:+R.cars.find(o=>o!==c).total.toFixed(1),rewinding:!!c.rewinding}; });
// drive in real frames so the keyboard is read and history grows
for(let k=0;k<400;k++){ await frames(5); const s=await read(); if(s.time>9) break; }
const before=await read();
await page.keyboard.up('KeyW');
await page.keyboard.down('KeyZ');
for(let k=0;k<400;k++){ await frames(2); const s=await read(); if(s.time<before.time-3) break; }
const during=await read(); await page.screenshot({path:'test/rewind.png'});
await page.keyboard.up('KeyZ'); await frames(3);
const after=await read(); await frames(8); const later=await read();
check('rewind takes the race back',during.time<before.time-2.5&&during.total<before.total-20,JSON.stringify({before,during}));
check('other cars go back too in a solo race',during.others<before.others,`${before.others} -> ${during.others}`);
check('race runs on after release',later.time>after.time&&!later.rewinding,JSON.stringify({after,later}));

// ---- two players: only your own car goes back ----
await page.evaluate(()=>{ __sebaq.quit(); __sebaq.locals.push({dev:'kb2',color:1,manual:0,tc:1}); __sebaq.start(); }); await frames(2);
await page.evaluate(()=>__sebaq.step(120*4));
await page.keyboard.down('KeyW'); await page.keyboard.down('ArrowUp');
const two=()=>page.evaluate(()=>{ const R=__sebaq.race; return {time:+R.time.toFixed(2),a:+R.views[0].car.total.toFixed(1),b:+R.views[1].car.total.toFixed(1)}; });
for(let k=0;k<400;k++){ await frames(5); if((await two()).time>6) break; }
const t0=await two(); await page.keyboard.down('KeyZ');
for(let k=0;k<400;k++){ await frames(2); const s=await two(); if(s.a<t0.a-25) break; }
const t1=await two(); await page.keyboard.up('KeyZ'); await page.keyboard.up('KeyW'); await page.keyboard.up('ArrowUp');
check('split screen: only my car rewinds',t1.a<t0.a-20&&t1.b>=t0.b&&t1.time>t0.time,JSON.stringify({t0,t1}));
await page.evaluate(()=>{ __sebaq.quit(); __sebaq.locals.length=1; });

check('no page errors',!errors.length,errors.slice(0,5).join(' | '));
await browser.close(); process.exit(failed?1:0);
