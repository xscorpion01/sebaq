// the English version: every screen is walked and any Arabic still showing is reported: node test/english.mjs
import { chromium } from 'playwright-core';
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
const page=await browser.newPage({viewport:{width:1280,height:720}});
const errors=[]; page.on('pageerror',e=>errors.push(e.message)); page.on('console',m=>{ if(m.type()==='error'&&!/GL Driver|ReadPixels/.test(m.text())) errors.push(m.text().slice(0,300)); });
await page.addInitScript(()=>{
  if(!localStorage.getItem('sebaq')) localStorage.setItem('sebaq',JSON.stringify({settings:{quality2:2,ai:3,laps:2,fps:0}}));
  const mk=i=>({index:i,id:'Fake Pad',connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))});
  window.__pads=[mk(0),mk(1)]; navigator.getGamepads=()=>window.__pads;
});
const load=async()=>{ await page.waitForSelector('#loading',{state:'detached',timeout:180000}); };
// served from an address, so that what the game saves is still there after the reload (not so sure for files here)
await page.route('https://sebaq.test/**',r=>r.fulfill({path:'dist/sebaq.html',contentType:'text/html; charset=utf-8'}));
await page.goto('https://sebaq.test/'); await load();
const frames=(n=3)=>page.evaluate(n=>new Promise(r=>{ const f=()=>n--?requestAnimationFrame(f):r(); f(); }),n);
const press=async(p,b)=>{ for(const on of [true,false]){ await page.evaluate(([p,b,on])=>{ __pads[p].buttons[b]={pressed:on,value:on?1:0}; },[p,b,on]); await frames(); } };
let failed=0; const check=(name,ok,info='')=>{ console.log(ok?'ok  ':'FAIL',name,info); if(!ok) failed++; };
// visible Arabic text on the page (the button that switches back is meant to be in Arabic)
const arabic=()=>page.evaluate(()=>{
  const out=[], walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  for(let n=walk.nextNode();n;n=walk.nextNode()){
    const el=n.parentElement, text=n.textContent;
    if(/[\u0600-\u06FF]/.test(text)&&!el.closest('script,style')&&!text.includes('🔤')&&el.checkVisibility()) out.push(text.trim().slice(0,40));
  }
  return out;
});
const screen=async(name,shot)=>{ const left=await arabic(); check(name+' is all English',left.length===0,left.join(' | ')); if(shot) await page.screenshot({path:`test/english-${shot}.png`}); };
const page_=()=>page.evaluate(()=>({lang:document.documentElement.lang,dir:document.documentElement.dir,title:document.title}));

let at=await page_(); check('starts in Arabic',at.lang==='ar'&&at.dir==='rtl',JSON.stringify(at));
await page.click('text=🔤 English'); await frames();
at=await page_(); check('switches to English',at.lang==='en'&&at.dir==='ltr'&&at.title==='Sebaq',JSON.stringify(at));
await press(0,0); await press(1,0); await frames(20);
await screen('menu with two players','menu');
await page.click('text=❓ Controls'); await frames(); await screen('controls screen','help'); await press(0,0);
await page.click('text=🔑 Join with a code'); await frames(); await screen('join box'); await page.click('#cancel'); await frames();

await press(0,9); await frames(5);
await screen('countdown');
await page.evaluate(()=>{ __pads[0].buttons[7]={pressed:true,value:1}; __sebaq.step(120*9); }); await frames(5);
await screen('race screen','race');
await page.evaluate(()=>{ __pads[0].buttons[7]={pressed:false,value:0}; });
await press(0,9); await screen('pause menu');
await page.click('#photo'); await frames(5); await screen('photo mode','photo'); await press(0,1); await frames(5);
check('photo mode closes back to the pause menu',await page.isVisible('#pause'));
await press(0,9);
// finish the race: throttle down so both cars roll over the line
await page.evaluate(()=>{ for(const p of __pads) p.buttons[7]={pressed:true,value:1}; }); await frames(3);
await page.evaluate(()=>{ const R=__sebaq.race; for(const c of R.cars) if(c.local){ c.total=R.laps*R.track.length-1; c.lap=R.laps-1; } __sebaq.step(120*3); }); await frames(5);
await page.evaluate(()=>{ for(const p of __pads) p.buttons[7]={pressed:false,value:0}; });
check('results are up',await page.isVisible('#results'));
await screen('results','results');
await page.click('#watch'); await frames(5);
await screen('replay','replay');
await press(0,1); await press(0,0); await frames(5);
check('back in the menu',await page.isVisible('#menu'));

await page.click('text=🔤 العربية'); await frames();
at=await page_(); check('switches back to Arabic',at.lang==='ar'&&at.dir==='rtl'&&at.title==='سباق',JSON.stringify(at));
await page.click('text=🔤 English'); await frames();
// the new choices: rain and the time trial
await page.evaluate(()=>{ __sebaq.settings.mode=2; __sebaq.settings.weather=2; __sebaq.start(); }); await frames(5);
await screen('time trial in the rain');
await page.evaluate(()=>__sebaq.quit()); await frames(5);
await screen('menu with time trial and rain');
await page.reload(); await load(); await frames();
at=await page_(); check('the choice is remembered',at.lang==='en',JSON.stringify(at));
check('no page errors',errors.length===0,errors.slice(0,3).join(' | '));
await browser.close();
process.exit(failed?1:0);
