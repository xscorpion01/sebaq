import { chromium } from 'playwright-core';
const url='file://'+process.cwd()+'/dist/sebaq.html';
const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
const page=await browser.newPage({viewport:{width:1280,height:720}});
const errors=[]; page.on('pageerror',e=>errors.push(e.message)); page.on('console',m=>{ if(m.type()==='error'||m.type()==='warning') errors.push(m.text()); });
// two fake gamepads
await page.addInitScript(()=>{ const mk=i=>({index:i,id:'Fake Pad',connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))});
  window.__pads=[mk(0),mk(1)]; navigator.getGamepads=()=>window.__pads;
  window.__btn=(p,b,on)=>{ window.__pads[p].buttons[b]={pressed:on,value:on?1:0}; }; });
await page.goto(url); await page.waitForSelector("#loading",{state:"detached",timeout:120000}); await page.waitForTimeout(4000);
const tap=async(p,b)=>{ await page.evaluate(([p,b])=>__btn(p,b,true),[p,b]); await page.waitForTimeout(700); await page.evaluate(([p,b])=>__btn(p,b,false),[p,b]); await page.waitForTimeout(700); };
await page.screenshot({path:'test/menu.png'});
for(let i=0;i<3;i++){
  await page.evaluate(i=>{ __sebaq.settings.track=i; __sebaq.settings.quality2=2; },i);
  if(i===0){ await tap(0,0); }
  await tap(0,9);
  await page.waitForTimeout(2000);
  await page.evaluate(()=>{ __btn(0,7,true); __sebaq.step(120*11); });
  await page.waitForTimeout(3000);
  console.log(i, await page.evaluate(()=>({t:__sebaq.race.time,me:__sebaq.race.views[0].car.speed*3.6,n:__sebaq.race.cars.length})));
  await page.screenshot({path:`test/race${i}.png`});
  await page.evaluate(()=>__btn(0,7,false));
  await tap(0,9); await tap(0,13); await tap(0,13); await tap(0,0);
  await page.waitForTimeout(2500);
}
// two-player split screen
await tap(1,0); await tap(0,9); await page.waitForTimeout(1500);
await page.evaluate(()=>{ __btn(0,7,true); __btn(1,7,true); __sebaq.step(120*7); });
await page.waitForTimeout(2500); await page.screenshot({path:'test/split.png'});
// finish a race quickly
await page.evaluate(()=>{ for(const c of __sebaq.race.cars) if(c.local){ c.total=__sebaq.race.laps*__sebaq.race.track.length-1; c.lap=__sebaq.race.laps-1; } __sebaq.step(120*3); });
await page.waitForTimeout(3000); await page.screenshot({path:'test/results.png'});
console.log('results visible', await page.isVisible('#results'));
console.log(errors.slice(0,10));
await browser.close();
