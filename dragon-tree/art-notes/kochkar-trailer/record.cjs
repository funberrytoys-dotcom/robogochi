// Films the takes for the Kochkar trailer straight from the game (1080x1920, 30 fps, GPU Chrome, clean frame without UI).
// Every take is a short scripted shot: the story is driven by the game's own QA helpers (window.koa), the camera is set
// every frame. The takes run in story order, so the game state carries over from one to the next.
//   node record.cjs [take ...]           -> takes/<name>.mp4   (no names = all takes)
//   node record.cjs --still [take ...]   -> qa/still-<name>-<n>.jpg, three frames per take, for checking the framing
const {chromium}=require('../../../tamagotchi/node_modules/playwright-core');
const {spawn}=require('child_process');
const {once}=require('events'),path=require('path'),{pathToFileURL}=require('url');
const FPS=30,OUT=path.join(__dirname,'takes'),QA=path.join(__dirname,'qa');

(async()=>{
  const args=process.argv.slice(2),still=args.includes('--still'),only=args.filter(a=>a!=='--still');
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--ignore-gpu-blocklist','--use-angle=d3d11']});
  const page=await browser.newPage({viewport:{width:1080,height:1920},deviceScaleFactor:1});
  page.on('console',m=>{if(m.type()==='error')console.log('console:',m.text())});
  page.on('pageerror',e=>console.log('pageerror:',e.message));
  const url=pathToFileURL(path.resolve(__dirname,'../../kochkar/index.html')).href+'?qa=1';
  const run=(fn,arg)=>page.evaluate(fn,arg);

  // records sec seconds; each frame: act(t,u) in the page (t seconds since start, u 0..1), then one game step and a screenshot
  async function rec(name,sec,act){
    const n=Math.round(sec*FPS),src=typeof act==='string'?act:act.toString().replace(/^[^{]*\{/,'').replace(/\}\s*$/,'');
    const skip=only.length&&!only.includes(name);
    const keep=still?new Set([Math.round(n*.15),Math.round(n*.5),Math.round(n*.9)]):null;
    let enc=null,done=null;
    if(!skip&&!still){
      enc=spawn('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','image2pipe','-vcodec','mjpeg','-framerate',String(FPS),'-i','pipe:0',
        '-an','-c:v','libx264','-preset','medium','-crf','15','-pix_fmt','yuv420p',path.join(OUT,name+'.mp4')],{stdio:['pipe','ignore','inherit']});
      done=once(enc,'close');
    }
    let k=0;
    for(let i=0;i<n;i++){
      // skipped takes still play out (fast, no pictures) so the story state is right for the next take
      await run(([src,t,u,draw])=>{(new Function('t','u',src))(t,u);koa.step(1/30,draw)},[src,i/FPS,i/(n-1),!skip]);
      if(skip)continue;
      if(enc){const buf=await page.screenshot({type:'jpeg',quality:93});if(!enc.stdin.write(buf))await once(enc.stdin,'drain')}
      else if(keep.has(i))await page.screenshot({path:path.join(QA,`still-${name}-${k++}.jpg`),type:'jpeg',quality:75});
    }
    if(enc){enc.stdin.end();await done}
    if(!skip)console.log(still?'stills':'take',name,sec+'s');
  }
  const sky=(h,w,settle=4)=>run(([h,w,s])=>{koa.sky(h,w);koa.step(s,false)},[h,w,settle]);
  // camera that follows the dragon: distance, height above, look-at height, orbit angle from its facing, ground-level or body
  const follow=(dist,h,ty,orbit,ground)=>`const w=koa.where(),a=(w.facing||0)+(${orbit});const c=[w.pos[0],${ground?'w.pos[1]':'w.height'}+${ty},w.pos[2]];
    koa.cam([c[0]+Math.sin(a)*${dist},c[1]+${h},c[2]+Math.cos(a)*${dist}],c);`;
  const SM='const s=u*u*(3-2*u),L=(a,b)=>a.map((v,i)=>v+(b[i]-v)*s);';

  await page.goto(url);await page.waitForFunction(()=>window.koa,null,{timeout:60000});
  await run(()=>{localStorage.setItem('toysberry.kochkar.hatched','0');localStorage.setItem('toysberry.kochkar.stage','baby');localStorage.removeItem('toysberry.kochkar.upgrades')});
  await page.goto(url);await page.waitForFunction(()=>window.koa,null,{timeout:60000});
  await run(()=>{koa.ui(false);const w=koa.where();window.E=[w.egg[0],w.pos[1],w.egg[1]];window.H=w.heart});

  // ================= the mystery: a stormy night, the Heart Tree keeps the egg safe =================
  await sky(23.4,4,6);
  await run(()=>koa.eggAura(.9));
  await rec('i-wide',3.8,SM+`const C=[-1.0,.6,.2],d=[.62,.17,.77],r=17-4.5*s;koa.cam(C.map((v,i)=>v+d[i]*r),C);`);
  await rec('i-tree',3.8,SM+`koa.cam(L([H[0]+2.9,H[1]+.1,H[2]+3.3],[E[0]+2.3,E[1]+.95,E[2]+2.2]),L(H,[E[0],E[1]+.34,E[2]]));`);
  await rec('i-egg',3.8,SM+`koa.cam(L([E[0]+1.95,E[1]+.95,E[2]+1.7],[E[0]+1.3,E[1]+.6,E[2]+1.12]),[E[0]-.05,E[1]+.33,E[2]]);`);
  // the storm clears and the sun comes up
  await rec('i-dawn',3.8,SM+`koa.sky(+(2.4+4.1*u).toFixed(3),0);koa.eggAura(.9*(1-u));koa.cam(L([H[0]-1.5,H[1]+.2,H[2]+8.6],[H[0]-1.2,H[1]+.1,H[2]+7.4]),[H[0]+.7,H[1]-.5,H[2]]);`);

  // ================= the baby =================
  await sky(6.4,0,.5);await run(()=>koa.eggAura(0));
  await rec('hatch',3.8,(t,u)=>{  // three taps, glowing cracks, the cap flies off, the baby pops out
    koa.cam([E[0]+1.15,E[1]+.82,E[2]+.98],[E[0]-.02,E[1]+.30+.06*Math.min(1,t/2.2),E[2]]);
    for(const tt of [.25,.8,1.3])if(Math.abs(t-tt)<1/60)koa.tapEgg();
    if(Math.abs(t-1.7)<1/60)koa.hatchNow();
  });
  const S=[.35,.6];await run(S=>{window.S=S},S);
  await run(()=>{koa.step(1.2,false);koa.place(S[0],S[1],Math.PI/2);koa.act('idle',30);koa.step(.4,false)});
  await rec('baby',3.0,follow('1.25-.15*u','.12','.30','-.35+.5*u'));
  await sky(18.7,0,2);
  await run(()=>{koa.place(S[0],S[1],Math.PI/2);koa.act('idle',30);koa.step(.2,false)});
  await rec('feed',7.0,`if(t<1/60)koa.feedNow();`+follow('1.6','.25','.28','-.9+.3*u'));
  // play: the fire-lantern mini-game at dusk, the baby shoots whatever lantern is in view
  await sky(20.5,0,2);
  await run(()=>{koa.clearFeed();koa.place(S[0],S[1],Math.PI);koa.act('idle',30);koa.sparks(0);koa.games.startGame('fire');koa.step(1.0,false)});
  await rec('play',3.6,`for(const tt of [.2,1.0,1.8,2.6])if(Math.abs(t-tt)<1/60)koa.shoot();
    koa.cam([S[0]+.9+.3*u,1.2,S[1]+4.5-.4*u],[S[0]-.1,1.8,S[1]-.6]);`);
  await run(()=>{koa.games.stopGame?.();koa.step(.5,false)});
  await sky(1.5,0,3);
  await run(()=>{koa.place(S[0],S[1],Math.PI/2);koa.act('idle',30);koa.step(.3,false)});
  await rec('sleep',4.4,`if(t<1/60)koa.sleepNow();`+follow('1.7','.45','.22','-.3+.2*u',true));

  // ================= growing up =================
  await sky(10.6,0,2.5);
  await run(()=>{koa.act('idle',30);koa.step(2.5,false);koa.place(S[0],S[1],Math.PI/2);koa.step(.2,false)});
  await rec('teen',2.6,`if(Math.abs(t-.35)<1/60)koa.evolveTo('teen');`+follow('2.3+.6*u','.75','.42','.15'));
  await sky(18.7,0,1);
  await rec('elder',3.6,`if(Math.abs(t-.35)<1/60)koa.evolveTo('elder');`+follow('3.4+4.2*(u*u*(3-2*u))','.2+.6*u','.7+.4*u','.4+.25*u'));
  await run(()=>{koa.act('idle',30);koa.step(1,false);koa.fly()});
  await rec('fly',6.5,(t,u)=>{
    const w=koa.where(),a=w.facing+1.9-.5*u;const c=[w.pos[0],w.height+.9,w.pos[2]];
    koa.cam([c[0]+Math.sin(a)*7.2,c[1]+.4,c[2]+Math.cos(a)*7.2],c);
  });

  // ================= visiting a friend: the neighbour's island, his Heart Tree in pink bloom =================
  await run(()=>{koa.step(8,false);koa.act('idle',30)});
  await sky(13.8,0,3);
  await run(async()=>{koa.bloom(1);await koa.guest({x:-.9,z:.7,facing:1.75,scale:3.2});await koa.guest({model:'baby',x:-1.45,z:1.75,facing:1.9,scale:.85});
    koa.landAt(4.4,-.6,1.5,.25,2.6,2.6);koa.step(.05,false)});
  await rec('visit',4.6,SM+`if(Math.abs(t-2.15)<1/60)koa.guestAct(0,'angry',1.6);if(Math.abs(t-2.3)<1/60)koa.guestAct(1,'purr',1.6);
    if(Math.abs(t-2.9)<1/60)koa.act('purr',1.8);
    koa.cam(L([6.6,2.8,8.4],[6.0,2.55,7.7]),[.25,1.35,.75]);`);
  await run(()=>{koa.guestsClear();koa.bloom(0);koa.act('idle',30);koa.step(.5,false)});

  // ================= upgrades: the Heart Tree grows, then the island =================
  await sky(20.5,0,2.5);
  await run(()=>{koa.place(1.6,-.9,2.4);koa.act('idle',30);koa.step(.3,false);koa.sparks(9999)});
  await rec('tree',3.4,SM+`for(const tt of [.3,1.2,2.1])if(Math.abs(t-tt)<1/60)koa.buy('tree');
    koa.cam(L([H[0]+3.6,H[1]+.7,H[2]+3.3],[H[0]+2.8,H[1]+.9,H[2]+2.6]),[H[0]+.15,H[1]-.1,H[2]]);`);
  await sky(18.7,0,1.5);
  await rec('island',3.4,SM+`for(const tt of [.3,1.2,2.1])if(Math.abs(t-tt)<1/60)koa.buy('island');
    koa.cam(L([17.5,5.2,3.0],[15.5,4.4,2.4]),[0,-.4,-.6]);`);

  // ================= a living world: the same island through the day and the weather =================
  await run(()=>{koa.place(.4,-.2,.9);koa.act('idle',60);koa.step(.3,false)});
  const WEATHER=[['w-day',13.8,0],['w-sunset',18.7,0],['w-night',1.5,0],['w-rain',13.8,3],['w-storm',23.4,4]];
  for(const [k,[name,h,wt]] of WEATHER.entries()){
    await sky(h,wt,7);await run(()=>{koa.place(.4,-.2,.9);koa.act('idle',60)});
    const a=k/WEATHER.length,b=(k+1)/WEATHER.length;   // one slow camera drift across all five cuts
    await rec(name,1.1,`const g=${a}+(${b}-${a})*u;koa.cam([6.2-1.4*g,2.9-.3*g,9.6-1.2*g],[-.5,1.0,0]);`);
  }
  await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
