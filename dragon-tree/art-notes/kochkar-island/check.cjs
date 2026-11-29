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
 let maxRoarJaw=0,maxEatJaw=0,maxGrumbleJaw=0,walkSamples=0;
 for(let i=0;i<360;i++){
   result=await step(.25);states.add(result.phase);
   if(!result.safe||result.clearance<-.005)throw Error('Collision at '+JSON.stringify(result));
   if(result.phase==='angry')maxRoarJaw=Math.max(maxRoarJaw,result.jawDeg||0);
   if(result.phase==='eat')maxEatJaw=Math.max(maxEatJaw,result.jawDeg||0);
   if(result.phase==='grumble')maxGrumbleJaw=Math.max(maxGrumbleJaw,result.jawDeg||0);
   if(result.phase==='walk')walkSamples++;
   if(result.phase==='fly'&&result.age>1&&!states.has('photo')){await shot('flight');states.add('photo')}
   if(result.phase==='sleep'&&!slept){
     const body=await page.evaluate(()=>koa.bounds());
     if(body.low>body.ground-.8)throw Error('Sleeping dragon above ground');
     await shot('sleep');slept=true;await page.click('#feed')
   }
   if(slept&&result.phase==='idle'&&states.has('purr'))break;
 }
 for(const key of ['walk','takeoff','fly','fall','recover','dig','sleep','wake','seek','eat','purr'])if(!states.has(key))throw Error('Missing '+key+' in '+[...states]);
 if(walkSamples<3)throw Error('Walk samples too low: '+walkSamples);
 if(maxRoarJaw<15)throw Error('Roar jaw did not open wide enough: '+maxRoarJaw);
 if(maxEatJaw<10)throw Error('Eat jaw did not chew: '+maxEatJaw);
 if(await page.locator('#feed').isDisabled())throw Error('Feed never recovered');
 await page.click('summary');await page.check('#bones');await page.click('summary');
 if(!(await step(.1)).bones)throw Error('Skeleton overlay');
 await shot('bones');
 await page.click('summary');await page.uncheck('#bones');await page.click('summary');
 await page.click('summary');await page.selectOption('#hour','23.4');await page.selectOption('#weather','4');
 await page.click('summary');const storm=await step(4);await shot('storm');
 if(storm.sky.weather!==4||storm.sky.hour!==23.4)throw Error('Weather');
 await page.click('summary');await page.selectOption('#hour','18.7');await page.selectOption('#weather','1');await page.click('summary');
 await step(.5);
 await page.mouse.move(390,310);await page.mouse.down();await page.mouse.move(590,340,{steps:12});await page.mouse.up();
 const orbit=await step(.1);if(Math.abs(orbit.camera[0]-first.camera[0])<.1)throw Error('Orbit');

 // Minigame 1: Berry Catch (desktop)
 await page.click('#play-berry');
 let gs=(await step(.2)).game;
 if(gs.active!=='berry'||gs.stage!=='intro')throw Error('Berry intro failed: '+JSON.stringify(gs));
 await page.click('#game-start');
 for(let i=0;i<40;i++){
   gs=(await step(.1)).game;
   if(gs.openAmt>=.72)break;
 }
 if(gs.openAmt<.6)throw Error('Berry mouth never opened: '+JSON.stringify(gs));
 await shot('game-berry');
 await page.click('#game-toss');
 gs=(await step(.75)).game;
 if(gs.score<1||gs.berriesLeft!==4)throw Error('Berry catch failed: '+JSON.stringify(gs));
 await page.click('#game-exit');
 const afterBerry=await step(.2);
 if(afterBerry.game.active!==null||afterBerry.phase!=='idle')throw Error('Berry exit failed: '+JSON.stringify(afterBerry));

 // Minigame 2: Fire Target Practice (desktop)
 await page.click('#play-fire');
 gs=(await step(.2)).game;
 if(gs.active!=='fire'||gs.stage!=='intro')throw Error('Fire intro failed: '+JSON.stringify(gs));
 await page.click('#game-start');
 gs=(await step(.6)).game;
 if(gs.aliveTargets<2)throw Error('Fire targets missing: '+JSON.stringify(gs));
 await shot('game-fire');
 const fired=await page.evaluate(()=>koa.gameAction('shootFirst'));
 if(!fired)throw Error('Fire shot did not trigger');
 gs=(await step(1.1)).game;
 if(gs.score<1||gs.shotsLeft!==8)throw Error('Fire target hit failed: '+JSON.stringify(gs));
 await page.click('#game-exit');
 const afterFire=await step(.2);
 if(afterFire.game.active!==null||afterFire.phase!=='idle')throw Error('Fire exit failed: '+JSON.stringify(afterFire));

 // Vertical mobile screen 390x844 (touch feed, pinch zoom, and both minigames)
 const phone=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1.5});
 phone.on('pageerror',e=>errors.push('mobile: '+e.message));phone.on('console',m=>{if(m.type()==='error')errors.push('mobile: '+m.text())});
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

 // Mobile minigames smoke & screenshots
 await phone.tap('#play-berry');await phone.evaluate(()=>koa.step(.2));
 await phone.tap('#game-start');
 for(let i=0;i<36;i++){const st=await phone.evaluate(()=>koa.step(.1,false).game);if(st.openAmt>=.72)break;}
 await phone.evaluate(()=>koa.step(0));
 await phone.screenshot({path:path.join(__dirname,'mobile-berry.jpg'),quality:88});
 await phone.tap('#game-exit');
 const mBack1=await phone.evaluate(()=>koa.step(.15));
 if(mBack1.game.active!==null)throw Error('Mobile berry exit failed');

 await phone.tap('#play-fire');await phone.evaluate(()=>koa.step(.2));
 await phone.tap('#game-start');
 await phone.evaluate(()=>koa.step(.6));
 await phone.screenshot({path:path.join(__dirname,'mobile-fire.jpg'),quality:88});
 await phone.tap('#game-exit');
 const mBack2=await phone.evaluate(()=>koa.step(.15));
 if(mBack2.game.active!==null)throw Error('Mobile fire exit failed');

 if(errors.length)throw Error(errors.join('\n'));
 console.log(JSON.stringify({
   states:[...states],
   jaw:{maxRoarJaw:Math.round(maxRoarJaw),maxEatJaw:Math.round(maxEatJaw),maxGrumbleJaw:Math.round(maxGrumbleJaw)},
   storm:storm.sky,
   triangles:first.triangles,
   zoom:zoom.camera
 },null,2));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
