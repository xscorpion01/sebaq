// the packaged app really starts and races: node tools/make-exe.mjs linux && xvfb-run -a node test/desktop.mjs
import { _electron as electron } from 'playwright-core';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const home=mkdtempSync(join(tmpdir(),'sebaq-home-'));     // a throw-away user, so saves and photos do not land in ours
const app=await electron.launch({executablePath:process.cwd()+'/release/linux64/Sebaq/sebaq',
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'],timeout:120000,
  env:{...process.env,HOME:home,XDG_CONFIG_HOME:join(home,'.config')}});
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
// photo mode: the picture goes straight into Pictures/Sebaq, with no save dialog
const frames=(n=3)=>page.evaluate(n=>new Promise(r=>{ const go=()=>n--?requestAnimationFrame(go):r(); go(); }),n);
await page.keyboard.press('Escape'); await frames(); await page.click('#photo'); await frames();
await page.keyboard.press('Enter'); await frames();
const folder=join(home,'Pictures','Sebaq'), photos=()=>{ try{ return readdirSync(folder).filter(f=>f.endsWith('.png')); }catch{ return []; } };
for(let i=0;i<120&&!photos().length;i++) await page.waitForTimeout(500);
await page.waitForTimeout(1500);
const png=photos().length?readFileSync(join(folder,photos()[0])):Buffer.alloc(0), ok=png.length>200000&&png.readUInt32BE(16)>=2000;
console.log(ok?'ok':'FAIL','photo saved to Pictures/Sebaq:',photos().join(),ok?png.readUInt32BE(16)+'x'+png.readUInt32BE(20):png.length+' bytes');
if(!ok) process.exitCode=1;
await page.keyboard.press('Backspace'); await frames(); await page.keyboard.press('Escape'); await frames();
const closed=app.waitForEvent('close',{timeout:60000});
await page.evaluate(()=>{ __sebaq.quit(); }); await page.waitForTimeout(1000);
await page.evaluate(()=>{ [...document.querySelectorAll('#rows button')].at(-1).click(); }).catch(()=>{});
await closed; console.log('closed from the menu');
console.log('errors',errors); rmSync(home,{recursive:true,force:true});
