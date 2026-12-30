// local multiplayer: 4 gamepads, per-player options, layouts, full championship
import { chromium } from 'playwright-core';
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1280,height:720}});
const errors=[]; page.on('pageerror',e=>errors.push(e.message));
await page.addInitScript(()=>{ const mk=i=>({index:i,id:'Fake Pad',connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))});
  window.__pads=[0,1,2,3].map(mk); navigator.getGamepads=()=>window.__pads;
  window.__btn=(p,b,on)=>{ window.__pads[p].buttons[b]={pressed:on,value:on?1:0}; }; });
await page.goto('file://'+process.cwd()+'/dist/sebaq.html'); await page.waitForSelector('#loading',{state:'detached',timeout:120000}); await page.waitForTimeout(3000);
const tap=async(p,b)=>{ await page.evaluate(([p,b])=>__btn(p,b,true),[p,b]); await page.waitForTimeout(600); await page.evaluate(([p,b])=>__btn(p,b,false),[p,b]); await page.waitForTimeout(600); };
for(const p of [0,1,2,3]) await tap(p,0);
await tap(1,2); await tap(2,3);   // pad 2: manual, pad 3: traction off
console.log(await page.evaluate(()=>__sebaq.locals.map(l=>[l.dev,l.color,l.manual,l.tc])));
await page.screenshot({path:'test/lobby4.png'});
const shoot=async name=>{ await tap(0,9); await page.waitForTimeout(1500); await page.evaluate(()=>__sebaq.step(120*8)); await page.waitForTimeout(3000); await page.screenshot({path:`test/${name}.png`}); };
const toMenu=async()=>{ await tap(0,9); await tap(0,12); await tap(0,0); await page.waitForTimeout(1500); };        // up from Resume wraps to Quit
await shoot('four'); await toMenu();
await tap(3,1); await shoot('three'); await toMenu();
await tap(2,1); await page.evaluate(()=>{ __sebaq.settings.split=1; __sebaq.settings.mode=1; __sebaq.settings.laps=1; });
await shoot('side');
for(let round=0;round<4;round++){
  await page.evaluate(()=>{ const r=__sebaq.race; __sebaq.step(120*5); for(const c of r.cars) if(c.local){ c.total=r.laps*r.track.length-1; c.lap=r.laps-1; c.vx=Math.sin(c.h)*20; c.vz=Math.cos(c.h)*20; } __sebaq.step(120); });
  await page.waitForFunction(()=>__sebaq.race.over,null,{timeout:30000}); await page.waitForTimeout(3500);
  console.log('round',round,await page.evaluate(()=>({track:__sebaq.race.track.def.id,title:document.getElementById('title').textContent,pts:__sebaq.race.config.champ.points})));
  if(round===3) await page.screenshot({path:'test/champ.png'}); else { await page.waitForFunction(()=>__sebaq.race.overT>2.1,null,{timeout:90000}); await tap(0,9); await page.waitForFunction(n=>__sebaq.race.config.champ.round===n,round+1,{timeout:30000}); }
}
console.log('errors',errors); await browser.close();
