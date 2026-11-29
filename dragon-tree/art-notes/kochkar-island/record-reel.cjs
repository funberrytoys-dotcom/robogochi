// Fast vertical 9:16 mobile showcase reel of Kochkar Island with full WoW Druid UI & Dragon in the Leaves music.
const {chromium}=require('../../../tamagotchi/node_modules/playwright-core');
const {spawn,spawnSync}=require('child_process');
const {once}=require('events'),fs=require('fs'),os=require('os'),path=require('path'),{pathToFileURL}=require('url');

(async()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'kochkar-reel-'));
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
  const fps=18;
  let encoder;
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
    const url=pathToFileURL(path.resolve(__dirname,'../../kochkar/index.html')).href+'?qa=1';
    await page.goto(url);
    await page.waitForFunction(()=>window.koa);
    await page.evaluate(()=>koa.step(.05,true));
    console.log('Loaded scene, starting capture...');

    const video=path.join(temp,'scene.mp4');
    encoder=spawn('ffmpeg',[
      '-hide_banner','-loglevel','error','-y',
      '-f','image2pipe','-vcodec','mjpeg','-framerate',String(fps),'-i','pipe:0',
      '-vf','scale=720:1558:flags=lanczos',
      '-an','-c:v','libx264','-preset','fast','-crf','19','-pix_fmt','yuv420p',video
    ],{stdio:['pipe','ignore','inherit']});
    const done=once(encoder,'close');
    let frames=0;

    async function clickEl(sel){
      await page.evaluate(s=>document.querySelector(s)?.click(),sel);
    }

    async function record(label,sec){
      const total=Math.round(sec*fps);
      console.log(`Recording ${label} (${sec}s, ${total} frames)...`);
      for(let i=0;i<total;i++){
        await page.evaluate(dt=>koa.step(dt,true),1/fps);
        const buf=await page.screenshot({type:'jpeg',quality:88});
        if(!encoder.stdin.write(buf))await once(encoder.stdin,'drain');
        frames++;
      }
    }

    async function seek(targetPhase){
      await page.evaluate(key=>{
        for(let i=0;i<600&&koa.status().phase!==key;i++)koa.step(.15,false);
      },targetPhase);
    }

    // 1. Establishing shot of Kochkar & Heart Tree (1.8s)
    await record('1-intro',1.8);

    // 2. Smooth quadruped walk across the mossy plateau (2.4s)
    await seek('walk');
    await record('2-walk',2.4);

    // 3. Golden Fire Breath! (1.8s)
    await clickEl('#fire-btn');
    await record('3-fire',1.8);

    // 4. WoW Druid Parameters Sheet (1.8s)
    await clickEl('#bond-pill');
    await record('4-stats',1.8);
    await clickEl('#close-stats');

    // 5. Takeoff -> Sweeping Wings Flight -> Injured Wing Fall (4.2s)
    await seek('takeoff');
    await record('5-flight',4.2);

    // 6. Digging into moss with billowing dust -> Sleeping with glowing z Z z Z! (4.2s)
    await seek('idle');
    await clickEl('#sleep-btn');
    await record('6-dig-sleep',4.2);

    // 7. Wake up with Berries! (2.0s)
    await clickEl('#feed');
    await record('7-wake-feed',2.0);

    encoder.stdin.end();
    if((await done)[0])throw Error('Video encode failed');

    const dur=frames/fps;
    const music=path.resolve(__dirname,'../../музыка/Dragon in the Leaves.mp3');
    const out=path.resolve(__dirname,'Кочкарь — вертикальный ролик.mp4');
    const fadeOut=Math.max(0,dur-1.5).toFixed(2);
    const res=spawnSync('ffmpeg',[
      '-y','-hide_banner','-loglevel','error',
      '-i',video,'-i',music,
      '-map','0:v:0','-map','1:a:0',
      '-c:v','copy','-c:a','aac','-b:a','160k',
      '-af',`afade=t=in:st=0:d=0.7,afade=t=out:st=${fadeOut}:d=1.5,volume=0.88`,
      '-movflags','+faststart','-shortest',out
    ],{stdio:'inherit'});
    if(res.status)throw Error('Audio mux failed');
    console.log('REEL_OK:',JSON.stringify({frames,seconds:+dur.toFixed(1),mb:+(fs.statSync(out).size/1e6).toFixed(2),out}));
  }finally{
    if(encoder&&!encoder.stdin.destroyed)encoder.stdin.end();
    await browser.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1});
