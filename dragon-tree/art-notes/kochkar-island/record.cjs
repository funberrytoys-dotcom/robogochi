// Record actual game frames and schedule the game's Web Audio voices on the same clock.
const {chromium}=require('../../../tamagotchi/node_modules/playwright-core');
const {spawn,spawnSync}=require('child_process');
const {once}=require('events'),fs=require('fs'),os=require('os'),path=require('path'),{pathToFileURL}=require('url');
(async()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'kochkar-film-'));
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
 const fps=24;
 let encoder;
 try{
 const page=await browser.newPage({viewport:{width:864,height:688}});
 await page.addInitScript(()=>{
   window.captureTime=0;window.silentSkip=false;
   window.AudioContext=function(){
     const ac=new OfflineAudioContext(2,48000*40,48000);
     window.renderVoice=()=>ac.startRendering();
     return new Proxy(ac,{get(obj,key){if(key==='currentTime')return window.captureTime;if(key==='state')return window.silentSkip&&document.querySelector('#mood')?.textContent!==window.listenFor?'suspended':'running';if(key==='resume'||key==='suspend')return async()=>{};const val=Reflect.get(obj,key,obj);return typeof val==='function'?val.bind(obj):val;}});
   };
 });
 await page.goto(pathToFileURL(path.resolve(__dirname,'../../kochkar/index.html')).href+'?qa=1');
 await page.waitForFunction(()=>window.koa);await page.evaluate(()=>koa.step(.01));await page.click('#sound');
 await page.waitForTimeout(180);
 const video=path.join(temp,'scene.mp4'),pcm=path.join(temp,'audio.f32');
 encoder=spawn('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate',String(fps),'-i','pipe:0','-an','-c:v','libx264','-preset','veryfast','-crf','19','-pix_fmt','yuv420p',video],{stdio:['pipe','ignore','inherit']});
 const done=once(encoder,'close');let frames=0;
 async function seek(state){await page.evaluate(key=>{window.listenFor=key==='grumble'?'Ворчит себе под нос':null;window.silentSkip=true;for(let i=0;i<900&&koa.status().phase!==key;i++)koa.step(.15,false);window.silentSkip=false;if(koa.status().phase!==key)throw Error(key)},state)}
 async function record(sec){
   for(let i=0;i<Math.round(sec*fps);i++){
     if(frames===0){await page.mouse.move(390,360);await page.mouse.down()}
     if(frames<46)await page.mouse.move(390+frames*.65,360-frames*.14);
     if(frames===46)await page.mouse.up();
     const jpeg=await page.evaluate(([t,dt])=>{
       window.captureTime=t;koa.step(dt);
       const scene=document.querySelector('canvas'),plate=window.filmCanvas||=document.createElement('canvas');
       if(plate.width!==scene.width||plate.height!==scene.height){plate.width=scene.width;plate.height=scene.height}
       const g=plate.getContext('2d');g.drawImage(scene,0,0);
       const wash=g.createLinearGradient(0,plate.height-85,0,plate.height);wash.addColorStop(0,'transparent');wash.addColorStop(1,'#17202eb8');g.fillStyle=wash;g.fillRect(0,plate.height-85,plate.width,85);
       g.fillStyle='#fff2d9';g.font='26px Georgia';g.fillText(document.querySelector('#mood').textContent,25,plate.height-28);
       g.shadowBlur=5;g.shadowColor='#34293a';g.font='36px Georgia';g.fillText('Кочкарь',24,52);g.shadowBlur=0;
       return plate.toDataURL('image/jpeg',.92).split(',')[1];
     },[frames/fps,1/fps]);
     const frame=Buffer.from(jpeg,'base64');
     if(!encoder.stdin.write(frame))await once(encoder.stdin,'drain');
     frames++;
   }
 }
 await record(1.8);await seek('grumble');await record(2.4);await seek('walk');await record(1.5);
 await seek('takeoff');await record(10.55);
 await seek('dig');await record(3.4);
 await page.click('#feed');await record(7.3);
 encoder.stdin.end();if((await done)[0])throw Error('Frame export');
 const audio=await page.evaluate(async duration=>{
    const buffer=await renderVoice(),len=Math.floor(duration*48000),stereo=new Float32Array(len*2);
    for(let ch=0;ch<2;ch++){const a=buffer.getChannelData(ch);for(let i=0;i<len;i++)stereo[2*i+ch]=a[i];}
    const bytes=new Uint8Array(stereo.buffer);let s='';for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(s);
 },frames/fps);
 fs.writeFileSync(pcm,Buffer.from(audio,'base64'));
 const out=path.join(__dirname,'Кочкарь — остров над облаками.mp4');
 const res=spawnSync('ffmpeg',['-y','-hide_banner','-loglevel','error','-i',video,'-f','f32le','-ar','48000','-ac','2','-i',pcm,'-c:v','copy','-c:a','aac','-b:a','160k','-movflags','+faststart','-shortest',out],{stdio:'inherit'});
 if(res.status)throw Error('Audio mux');console.log(frames,frames/fps,out);
 }finally{if(encoder&&!encoder.stdin.destroyed)encoder.stdin.end();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
