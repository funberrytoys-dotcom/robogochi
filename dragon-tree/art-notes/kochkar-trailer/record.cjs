// Films the takes for the Kochkar trailer straight from the game (1080x1920, 30 fps, GPU Chrome, clean frame without UI).
// Every take is a short scripted shot: the story is driven by the game's own QA helpers (window.koa), the camera is set
// every frame. Usage: node record.cjs [take ...]   (no names = all takes) -> takes/<name>.mp4
const {chromium}=require('../../../tamagotchi/node_modules/playwright-core');
const {spawn}=require('child_process');
const {once}=require('events'),path=require('path'),{pathToFileURL}=require('url');
const FPS=30,OUT=path.join(__dirname,'takes');
const lerp=(a,b,t)=>a+(b-a)*t,sm=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)};
const mix=(a,b,t)=>a.map((v,i)=>lerp(v,b[i],t));

(async()=>{
  const only=process.argv.slice(2);
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--ignore-gpu-blocklist','--use-angle=d3d11']});
  const page=await browser.newPage({viewport:{width:1080,height:1920},deviceScaleFactor:1});
  page.on('console',m=>{if(m.type()==='error')console.log('console:',m.text())});
  const url=pathToFileURL(path.resolve(__dirname,'../../kochkar/index.html')).href+'?qa=1';
  async function fresh(){
    await page.goto(url);await page.waitForFunction(()=>window.koa,null,{timeout:60000});
    await page.evaluate(()=>{
      koa.ui(false);
      const h=document.querySelector('#hour'),w=document.querySelector('#weather');   // a fixed warm sunset, clear sky
      if(h){h.value='18.7';h.dispatchEvent(new Event('change'))}
      if(w){w.value='0';w.dispatchEvent(new Event('change'))}
      koa.step(.6,true);
    });
  }
  // records sec seconds; each frame: act(t,u) in the page (t seconds since start, u 0..1), then one game step and a screenshot
  async function rec(name,sec,act){
    if(only.length&&!only.includes(name))return false;
    const file=path.join(OUT,name+'.mp4');
    const enc=spawn('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','image2pipe','-vcodec','mjpeg','-framerate',String(FPS),'-i','pipe:0',
      '-an','-c:v','libx264','-preset','medium','-crf','15','-pix_fmt','yuv420p',file],{stdio:['pipe','ignore','inherit']});
    const done=once(enc,'close');const n=Math.round(sec*FPS);
    for(let i=0;i<n;i++){
      await page.evaluate(([src,t,u])=>{(new Function('t','u',src))(t,u);koa.step(1/30,true)},[act.toString().replace(/^[^{]*\{/,'').replace(/\}\s*$/,''),i/FPS,i/(n-1)]);
      const buf=await page.screenshot({type:'jpeg',quality:93});
      if(!enc.stdin.write(buf))await once(enc.stdin,'drain');
    }
    enc.stdin.end();await done;console.log('take',name,sec+'s');return true;
  }
  const W=()=>page.evaluate(()=>koa.where());

  // ---------- the egg ----------
  await page.goto(url);await page.waitForFunction(()=>window.koa,null,{timeout:60000});
  await page.evaluate(()=>{localStorage.setItem('toysberry.kochkar.hatched','0');localStorage.setItem('toysberry.kochkar.stage','baby')});
  await fresh();
  let w=await W();const E=[w.egg[0],w.pos[1],w.egg[1]];
  await page.evaluate(E=>{window.E=E},E);
  await rec('egg',3.2,(t,u)=>{   // slow push-in on the egg in its nest, the Heart Tree behind
    const s=u*u*(3-2*u),p=[E[0]+1.95-.7*s,E[1]+.95-.38*s,E[2]+1.7-.62*s];koa.cam(p,[E[0]-.05,E[1]+.33,E[2]]);
  });
  await rec('hatch',3.8,(t,u)=>{  // three taps, glowing cracks, the cap flies off, the baby pops out
    const p=[E[0]+1.2,E[1]+.55,E[2]+1.02];koa.cam(p,[E[0]-.02,E[1]+.34+.06*Math.min(1,t/2.2),E[2]]);
    for(const [k,tt] of [[1,.25],[2,.8],[3,1.3]])if(Math.abs(t-tt)<1/60)koa.tapEgg();
    if(Math.abs(t-1.7)<1/60)koa.hatchNow();
  });
  // ---------- the baby ----------
  const follow=(dist,h,ty,orbit,ground)=>`const w=koa.where(),a=(w.facing||0)+(${orbit});const c=[w.pos[0],${ground?'w.pos[1]':'w.height'}+${ty},w.pos[2]];
    koa.cam([c[0]+Math.sin(a)*${dist},c[1]+${h},c[2]+Math.cos(a)*${dist}],c);`;
  // the little one goes into the open meadow, facing the camera with the Heart Tree behind
  const S=[.35,.6];
  await page.evaluate(S=>{koa.step(1.2,false);koa.place(S[0],S[1],Math.PI/2);koa.act('idle',30);koa.step(.4,false)},S);
  await rec('baby',3.0,new Function('t','u',follow('1.25-.15*u','.12','.30','-.35+.5*u')));
  await page.evaluate(S=>{koa.place(S[0],S[1],Math.PI/2);koa.act('idle',30);koa.step(.2,false)},S);
  await rec('feed',7.0,new Function('t','u',`if(t<1/60)koa.feedNow();`+follow('1.6','.25','.28','-.9+.3*u')));
  await page.evaluate(S=>{koa.clearFeed();koa.place(S[0],S[1],.2);koa.act('idle',30);koa.step(.3,false)},S);
  await rec('fire',3.2,new Function('t','u',`if(Math.abs(t-.25)<1/60)koa.fireNow();`+follow('3.0','.35','.75','1.35+.1*u')));
  await page.evaluate(S=>{koa.place(S[0],S[1],Math.PI/2);koa.act('idle',30);koa.step(.3,false)},S);
  await rec('sleep',4.4,new Function('t','u',`if(t<1/60)koa.sleepNow();`+follow('1.7','.45','.22','-.3+.2*u',true)));
  // ---------- growing up ----------
  await page.evaluate(S=>{koa.act('idle',30);koa.step(2.5,false);koa.place(S[0],S[1],Math.PI/2);koa.step(.2,false)},S);
  await rec('teen',2.6,new Function('t','u',`if(Math.abs(t-.35)<1/60)koa.evolveTo('teen');`+follow('2.3+.6*u','.75','.42','.15')));
  await rec('elder',3.6,new Function('t','u',`if(Math.abs(t-.35)<1/60)koa.evolveTo('elder');`+follow('3.4+4.2*(u*u*(3-2*u))','.2+.6*u','.7+.4*u','.4+.25*u')));
  // ---------- the elder flies ----------
  await page.evaluate(()=>{koa.act('idle',30);koa.step(1,false);koa.fly()});
  await rec('fly',6.5,(t,u)=>{
    const w=koa.where(),a=w.facing+1.9-.5*u;const c=[w.pos[0],w.height+.9,w.pos[2]];
    koa.cam([c[0]+Math.sin(a)*7.2,c[1]+.4,c[2]+Math.cos(a)*7.2],c);
  });
  // ---------- upgrades: the Heart Tree and the island grow ----------
  await page.evaluate(()=>{koa.step(8,false);koa.act('idle',30);koa.place(1.6,-.9,2.4);koa.step(.3,false);koa.sparks(9999)});
  await rec('upgrade',4.2,(t,u)=>{
    const w=koa.where(),H=w.heart,s=u*u*(3-2*u);
    koa.cam([H[0]+3.6-1.0*s,H[1]+.6,H[2]+3.3-.8*s],[H[0]+.15,H[1]-.25,H[2]]);
    if(Math.abs(t-.4)<1/60)koa.buy('tree');if(Math.abs(t-1.6)<1/60)koa.buy('tree');if(Math.abs(t-2.8)<1/60)koa.buy('island');
  });
  // ---------- a wide look at the island with the elder ----------
  await rec('island',4.0,(t,u)=>{
    const a=.55+.35*u,R=13.5-1.5*u;koa.cam([Math.sin(a)*R,3.6+1.2*u,Math.cos(a)*R],[-.4,.5,0]);
  });
  await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
