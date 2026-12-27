// draw calls and triangles for one frame, per track, with 1 and 4 players: node test/perf.mjs [quality]
import { chromium } from 'playwright-core';
const Q=+(process.argv[2]??2);
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const errors=[];
for(const players of [1,4]){
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(([q,n])=>{ localStorage.setItem('sebaq',JSON.stringify({settings:{quality2:q,ai:6,laps:2}}));
    const mk=i=>({index:i,id:'Fake Pad',connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))});
    window.__pads=[0,1,2,3].slice(0,n).map(mk); navigator.getGamepads=()=>window.__pads; },[Q,players]);
  await page.goto('file://'+process.cwd()+'/dist/sebaq.html'); await page.waitForSelector('#loading',{state:'detached',timeout:180000});
  const press=async(p,b)=>{ for(const on of [true,false]){ await page.evaluate(([p,b,on])=>{ __pads[p].buttons[b]={pressed:on,value:on?1:0}; },[p,b,on]); await page.waitForFunction(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))); } };
  for(let p=0;p<players;p++) await press(p,0);
  for(const track of [0,1,2,3]){
    await page.evaluate(t=>{ __sebaq.settings.track=t; },track);
    await press(0,9);
    await page.waitForFunction(()=>__sebaq.race,null,{timeout:120000});
    await page.evaluate(()=>{ __sebaq.race.freeze=true; __sebaq.step(120*8); });
    console.log(`players ${players} track ${track}`,JSON.stringify(await page.evaluate(()=>__sebaq.stats())));
    await page.evaluate(()=>__sebaq.quit());
  }
  await page.close();
}
console.log('errors',errors); await browser.close();
