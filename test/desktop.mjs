// the packaged app really starts and races: node tools/make-exe.mjs linux && xvfb-run -a node test/desktop.mjs
import { _electron as electron } from 'playwright-core';
const app=await electron.launch({executablePath:process.cwd()+'/release/linux64/Sebaq/sebaq',
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'],timeout:120000});
const page=await app.firstWindow();
const errors=[]; page.on('pageerror',e=>errors.push(e.message)); page.on('console',m=>{ if(m.type()==='error') errors.push(m.text().slice(0,300)); });
await page.waitForSelector('#loading',{state:'detached',timeout:180000});
console.log('window',await app.evaluate(({BrowserWindow})=>{ const w=BrowserWindow.getAllWindows()[0]; return {title:w.getTitle(),fullscreen:w.isFullScreen(),visible:w.isVisible()}; }));
console.log('menu',await page.evaluate(()=>[...document.querySelectorAll('#rows button')].map(b=>b.textContent.trim()).slice(-3)));
await page.evaluate(()=>__sebaq.start());
await page.waitForFunction(()=>__sebaq.race,null,{timeout:120000});
await page.evaluate(()=>__sebaq.step(120*8));
console.log('race',await page.evaluate(()=>({time:+__sebaq.race.time.toFixed(1),cars:__sebaq.race.cars.length})));
await page.waitForTimeout(1500);
console.log('sound',await page.evaluate(()=>__sebaq.audioInfo()));
await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
await page.screenshot({path:'test/desktop.png'});
const closed=app.waitForEvent('close',{timeout:60000});
await page.evaluate(()=>{ __sebaq.quit(); }); await page.waitForTimeout(1000);
await page.evaluate(()=>{ [...document.querySelectorAll('#rows button')].at(-1).click(); }).catch(()=>{});
await closed; console.log('closed from the menu');
console.log('errors',errors);
