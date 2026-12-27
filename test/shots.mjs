// screenshots for checking the look: node test/shots.mjs [quality] [tracks]
import { chromium } from 'playwright-core';
const Q=+(process.argv[2]??3), tracks=(process.argv[3]||'0,1,2,3').split(',').map(Number);
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const page=await browser.newPage({viewport:{width:1280,height:720}});
const errors=[]; page.on('pageerror',e=>errors.push(e.message)); page.on('console',m=>{ if((m.type()==='error'||m.type()==='warning')&&!/GL Driver|ReadPixels/.test(m.text())) errors.push(m.text().slice(0,400)); });
await page.addInitScript(q=>localStorage.setItem('sebaq',JSON.stringify({settings:{quality2:q,ai:5,laps:2,fps:0}})),Q);
await page.goto('file://'+process.cwd()+'/dist/sebaq.html');
await page.waitForSelector('#loading',{state:'detached',timeout:180000});
const wait=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r)))));
for(const t of tracks){
  await page.evaluate(t=>{ __sebaq.settings.track=t; __sebaq.start(); },t);
  await wait();
  await page.evaluate(()=>{ __sebaq.race.freeze=true; __sebaq.step(120*9); });
  await wait(); await page.screenshot({path:`test/shot-${t}-chase.png`});
  await page.evaluate(()=>{ __sebaq.race.views[0].mode=4; }); await wait(); await page.screenshot({path:`test/shot-${t}-cockpit.png`});
  await page.evaluate(()=>{ __sebaq.race.views[0].mode=0; __sebaq.photo=c=>({pos:[c.x+Math.sin(c.h+0.75)*6.2,1.25,c.z+Math.cos(c.h+0.75)*6.2],at:[c.x,0.55,c.z],fov:42}); });
  await wait(); await page.screenshot({path:`test/shot-${t}-beauty.png`});
  await page.evaluate(()=>{ __sebaq.photo=null; __sebaq.quit(); });
}
console.log('errors',errors.slice(0,8)); await browser.close();
