// browser check of time trial with its ghost, and of photo mode
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const context=await browser.newContext({viewport:{width:1280,height:720},acceptDownloads:true});
const errors=[];
const check=(ok,what)=>{ console.log(ok?'ok':'FAIL',what); if(!ok) process.exitCode=1; };
// a fake gamepad, and first-run settings: time trial on high graphics
await context.addInitScript(()=>{ const pad={index:0,id:'Fake Pad',connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
  window.__pad=pad; navigator.getGamepads=()=>[pad]; });
await context.addInitScript(()=>{ if(!localStorage.getItem('sebaq')) localStorage.setItem('sebaq',JSON.stringify({settings:{quality2:2,weather:0,mode:2,laps:4,ai:5,fps:0}})); });
// every load is a fresh tab, like starting the game again. The game is served from an address, not opened as a
// file: for files, headless Chrome lets two tabs of one browser see different saved data.
await context.route('https://sebaq.test/**',r=>r.fulfill({path:'dist/sebaq.html',contentType:'text/html; charset=utf-8'}));
let page=null;
const load=async()=>{
  await page?.close(); page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message)); page.on('console',m=>{ if((m.type()==='error'||m.type()==='warning')&&!/GL Driver|ReadPixels/.test(m.text())) errors.push(m.text().slice(0,300)); });
  await page.goto('https://sebaq.test/'); await page.waitForSelector('#loading',{state:'detached',timeout:180000});
};
const frames=(n=3)=>page.evaluate(n=>new Promise(r=>{ const go=()=>n--?requestAnimationFrame(go):r(); go(); }),n);
// a simple line follower drives the player's car; k scales its speed
const autodrive=()=>page.evaluate(()=>{
  const R=__sebaq.race, c=R.views[0].car, t=R.track, v=t.speedProfile(1.0,0.9), step=c.step.bind(c); window.__k=1;
  c.step=(dt,inp)=>{
    const sp=c.speed, j=(c.hint+Math.round((7+sp*0.3)/t.ds))%t.n, sh=Math.sin(c.h), ch=Math.cos(c.h);
    const x=t.x[j]+t.lx[j]*t.off[j]-c.x, z=t.z[j]+t.lz[j]*t.off[j]-c.z, f=x*sh+z*ch, l=x*ch-z*sh, turn=Math.atan(5.2*l/Math.max(9,f*f+l*l));
    const e=v[(c.hint+Math.round(sp*0.12/t.ds))%t.n]*window.__k-sp;
    step(dt,{steer:Math.max(-1,Math.min(1,-turn*1.25/c.maxS)),throttle:e>-0.5?Math.min(1,0.35+e*0.35):0,brake:e<-1.5?Math.min(1,-e*0.22):0});
  };
});
const driveTo=lap=>page.evaluate(lap=>{ const c=__sebaq.race.views[0].car; for(let i=0;i<400&&c.lap<lap;i++) __sebaq.step(120); return c.lap; },lap);

await load(); await frames();
const menu=await page.evaluate(()=>document.getElementById('rows').textContent);
check(menu.includes('ضد الزمن')&&menu.includes('حسب الحلبة'),'menu offers time trial and the weather');
await page.evaluate(()=>__sebaq.start()); await frames();
check(await page.evaluate(()=>__sebaq.race.cars.length===1&&__sebaq.race.ghost===null),'time trial: alone on the track, no ghost yet');
await autodrive();
check(await driveTo(1)===1&&await page.evaluate(()=>__sebaq.race.ghost===null),'the first lap starts from the grid, so it makes no ghost');
check(await driveTo(2)===2,'second lap done');
const made=await page.evaluate(()=>({time:__sebaq.race.ghost?.time,lap:__sebaq.race.views[0].car.lastLap,stored:Object.keys(JSON.parse(localStorage.getItem('sebaq-ghosts')||'{}'))}));
check(made.time===made.lap&&made.stored.join()==='pyramids','the flying lap became the ghost and was saved ('+made.time?.toFixed(2)+' s)');
// drive the third lap a bit slower and look at the ghost pulling away
await page.evaluate(()=>{ window.__k=0.93; __sebaq.step(120*7); }); await frames(2);         // a drawn frame moves the car models
await page.evaluate(()=>{ __sebaq.race.freeze=true; }); await frames(3);
const hud=await page.evaluate(()=>({times:document.querySelector('.view .times').textContent,delta:document.querySelector('.view .delta').textContent}));
check(hud.times.includes('الشبح')&&hud.delta.startsWith('+'),'the screen shows the ghost time and how far behind you are ('+hud.delta+')');
await page.screenshot({path:'test/ghost.png'});
await page.evaluate(()=>{ __sebaq.race.freeze=false; __sebaq.quit(); }); await frames();
check((await page.evaluate(()=>document.getElementById('record').textContent)).includes('الشبح'),'the menu shows the ghost time');
// the ghost survives a restart of the game, and rain keeps its own
await load(); await page.evaluate(()=>__sebaq.start()); await frames();
check(await page.evaluate(t=>__sebaq.race.ghost?.time===t,made.time),'the saved ghost is back after reloading');
await page.evaluate(()=>{ __sebaq.quit(); __sebaq.settings.laps=1; __sebaq.start(); }); await frames();
check(await page.evaluate(()=>__sebaq.race.laps===2),'time trial has at least two laps, so there can be a ghost');
await page.evaluate(()=>{ __sebaq.quit(); __sebaq.settings.laps=4; __sebaq.settings.weather=2; __sebaq.start(); }); await frames();
check(await page.evaluate(()=>__sebaq.race.world.wet&&__sebaq.race.ghost===null&&__sebaq.race.cars[0].gripMul<1),'in the rain: wet track, less grip, a separate ghost');
await page.evaluate(()=>__sebaq.quit());

/* ---- photo mode ---- */
const P=()=>page.evaluate(()=>{ const p=__sebaq.race.photo; return p&&{yaw:p.yaw,pitch:p.pitch,dist:p.dist,fov:p.fov,panX:p.panX,filter:p.filter,blur:p.blur}; });
const hold=async(key,ms=900)=>{ await page.keyboard.down(key); await page.waitForTimeout(ms); await frames(2); await page.keyboard.up(key); await frames(2); };
const tap=async key=>{ await page.keyboard.press(key); await frames(3); };
const button=async b=>{ await page.evaluate(b=>{ __pad.buttons[b]={pressed:true,value:1}; },b); await frames(3); await page.evaluate(b=>{ __pad.buttons[b]={pressed:false,value:0}; },b); await frames(2); };
await page.evaluate(()=>{ Object.assign(__sebaq.settings,{weather:2,mode:0,track:0}); __sebaq.start(); }); await frames(); await autodrive();
await page.evaluate(()=>{ window.__k=1; __sebaq.step(120*12); }); await frames(3);
await tap('Escape');
check(await page.isVisible('#pause')&&await page.isVisible('#photo'),'the pause menu offers photo mode');
await tap('KeyS'); await tap('KeyS'); await tap('Enter');
let at=await P();
check(at&&await page.isVisible('#photobar')&&!await page.isVisible('#hud .view')&&!await page.isVisible('#map'),'photo mode hides the race screen');
const clock=await page.evaluate(()=>__sebaq.race.time);
await hold('KeyD'); let now=await P(); check(now.yaw>at.yaw,'D orbits the camera'); at=now;
await hold('KeyE'); now=await P(); check(now.dist<at.dist,'E zooms in'); at=now;
await page.evaluate(()=>{ __pad.axes[2]=1; }); await frames(3); await page.evaluate(()=>{ __pad.axes[2]=0; }); now=await P(); check(now.panX<at.panX,'the right stick reframes'); at=now;
await button(5); now=await P(); check(now.fov<at.fov,'RB puts on a longer lens'); at=now;
await tap('KeyC'); check((await P()).blur===false,'C turns the background blur off'); await tap('KeyC');
await tap('KeyR'); check((await P()).filter===1,'R changes the filter');
await page.mouse.move(640,300); await page.mouse.down(); await page.mouse.move(520,330,{steps:5}); await page.mouse.up(); await page.mouse.wheel(0,400); await frames(3);
now=await P(); check(now.yaw!==at.yaw&&now.dist>at.dist,'drag and wheel work');
check(await page.evaluate(t=>__sebaq.race.time===t,clock),'the race stays stopped');
await page.screenshot({path:'test/photo-mode.png'});
const [download]=await Promise.all([page.waitForEvent('download',{timeout:120000}),page.keyboard.press('Enter')]);
await download.saveAs('test/photo.png');
const png=readFileSync('test/photo.png'), width=png.readUInt32BE(16), height=png.readUInt32BE(20);
check(/^sebaq-\d{8}-\d{6}\.png$/.test(download.suggestedFilename())&&width>=2000&&height>=1100,'the photo is saved at '+width+'x'+height+' ('+(png.length/1e6).toFixed(1)+' MB) as '+download.suggestedFilename());
await frames(2); check(await page.isVisible('#toast'),'and says so');
await tap('Backspace');
check(await P()===null&&await page.isVisible('#pause')&&await page.isVisible('#hud .view'),'back returns to the pause menu');
await tap('Escape'); check(await page.evaluate(()=>!__sebaq.race.paused),'and the race goes on');
await page.evaluate(()=>__sebaq.quit());

console.log('errors',errors.slice(0,8)); if(errors.length) process.exitCode=1;
await browser.close();
