const {chromium}=require('../../../tamagotchi/node_modules/playwright-core');
const {pathToFileURL}=require('url'),path=require('path'),fs=require('fs');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
 const page=await browser.newPage({viewport:{width:1060,height:695}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 const url=pathToFileURL(path.resolve(__dirname,'../../kochkar/index.html')).href+'?qa=1';
 await page.goto(url);await page.waitForFunction(()=>window.koa);
 const step=n=>page.evaluate(s=>window.koa.step(s,false),n);
 const shot=async file=>{await page.evaluate(()=>{koa.step(0);koa.step(0)});return page.screenshot({path:path.join(__dirname,file+'.jpg'),quality:90})};
 const first=await step(.1);await shot('island-view');
 if(!/Дремлет|Греет/.test(await page.locator('#mood').textContent()))throw Error('Unreadable mood text');
 await page.click('#sound');
 if(await page.locator('#sound').getAttribute('aria-pressed')!=='true')throw Error('Sound was not enabled');
 const states=new Set();let result,slept=false;
 for(let i=0;i<320;i++){
   result=await step(.25);states.add(result.phase);
   if(!result.safe||result.clearance<-.005)throw Error('Collision at '+JSON.stringify(result));
   if(result.phase==='fly'&&result.age>1&&!states.has('photo')){await shot('flight');states.add('photo')}
   if(result.phase==='sleep'&&!slept){
     const body=await page.evaluate(()=>koa.bounds());
     if(body.low>body.ground-.8)throw Error('Sleeping dragon above ground');
     await shot('sleep');slept=true;await page.click('#feed')
   }
   if(slept&&result.phase==='idle'&&states.has('purr'))break;
 }
 for(const key of ['walk','takeoff','fly','fall','recover','dig','sleep','wake','seek','eat','purr'])if(!states.has(key))throw Error('Missing '+key+' in '+[...states]);
 if(await page.locator('#feed').isDisabled())throw Error('Feed never recovered');
 await page.click('summary');await page.check('#bones');await page.click('summary');
 if(!(await step(.1)).bones)throw Error('Skeleton overlay');
 await shot('bones');
 await page.click('summary');await page.uncheck('#bones');await page.click('summary');
 await page.click('summary');await page.selectOption('#hour','23.4');await page.selectOption('#weather','4');
 await page.click('summary');const storm=await step(4);await shot('storm');
 if(storm.sky.weather!==4||storm.sky.hour!==23.4)throw Error('Weather');
 await page.mouse.move(390,310);await page.mouse.down();await page.mouse.move(590,340,{steps:12});await page.mouse.up();
 const orbit=await step(.1);if(Math.abs(orbit.camera[0]-first.camera[0])<.1)throw Error('Orbit');
 const phone=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1.5});
 await phone.goto(url);await phone.waitForFunction(()=>window.koa);
 await phone.evaluate(()=>koa.step(.15));await phone.screenshot({path:path.join(__dirname,'mobile.jpg'),quality:88});
 await phone.tap('#feed');const fed=await phone.evaluate(()=>koa.step(.25));if(fed.phase!=='seek')throw Error('Touch feed');
 const session=await phone.context().newCDPSession(phone);
 const touch=(type,points)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y,id])=>({x,y,id}))});
 const before=fed.camera;
 await touch('touchStart',[[120,410,1],[240,410,2]]);
 await touch('touchMove',[[90,410,1],[270,410,2]]);
 await touch('touchMove',[[65,410,1],[295,410,2]]);
 await touch('touchEnd',[]);
 const zoom=await phone.evaluate(()=>koa.step(.16));if(Math.hypot(...zoom.camera)>=Math.hypot(...before)-.1)throw Error('Pinch');
 if(errors.length)throw Error(errors.join('\n'));console.log(JSON.stringify({states:[...states],storm:storm.sky,triangles:first.triangles,zoom:zoom.camera},null,2));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
