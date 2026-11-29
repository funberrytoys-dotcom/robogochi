import {audioUrl} from '../assets.js';

// Web Audio: three ElevenLabs voice samples, background music and small synthesised
// sounds (steps, crunches, chimes, fireworks). Starts on the first touch (browser rule).
export function createAudio(){
  let ctx=null,bus,musicGain,noise,enabled=localStorage.getItem('island.sound')!=='off',bgm=null;
  const decoded={},loading={},env={};let voice=null;
  const listeners=new Set();

  function buildEnvelope(buf){
    const ch=buf.getChannelData(0),step=Math.max(1,Math.floor(buf.sampleRate/60)),n=Math.ceil(ch.length/step),e=new Float32Array(n);let peak=1e-4;
    for(let i=0;i<n;i++){let s=0;const a=i*step,b=Math.min(ch.length,a+step);for(let j=a;j<b;j++)s+=ch[j]*ch[j];e[i]=Math.sqrt(s/Math.max(1,b-a));peak=Math.max(peak,e[i])}
    for(let i=0;i<n;i++)e[i]=Math.min(1,e[i]/peak);return e;
  }
  function load(key,file){
    loading[key]=fetch(audioUrl(file)).then(r=>r.arrayBuffer()).then(b=>ctx.decodeAudioData(b)).then(v=>{decoded[key]=v;env[key]=buildEnvelope(v);return v}).catch(()=>null);
  }
  function start(){
    if(!ctx){
      ctx=new AudioContext();bus=ctx.createGain();bus.gain.value=enabled?.7:0;
      const limiter=ctx.createDynamicsCompressor();limiter.threshold.value=-10;bus.connect(limiter).connect(ctx.destination);
      musicGain=ctx.createGain();musicGain.gain.value=0;musicGain.connect(limiter);
      noise=ctx.createBuffer(1,ctx.sampleRate*3,ctx.sampleRate);const a=noise.getChannelData(0);let last=0;
      for(let i=0;i<a.length;i++){last=(last+.11*(Math.random()*2-1))/1.075;a[i]=last*2.7}
      for(const k of ['roar','grumble','purr'])load(k,k);
      fetch(audioUrl('music')).then(r=>r.arrayBuffer()).then(b=>ctx.decodeAudioData(b)).then(buf=>{
        const src=ctx.createBufferSource();src.buffer=buf;src.loop=true;src.connect(musicGain);src.start();bgm=src;
        musicGain.gain.setTargetAtTime(enabled?.2:0,ctx.currentTime,.8);
      }).catch(()=>{});
    }
    if(ctx.state!=='running')ctx.resume().catch(()=>{});
  }
  function setEnabled(on){
    enabled=on;localStorage.setItem('island.sound',on?'on':'off');
    if(ctx){bus.gain.setTargetAtTime(on?.7:0,ctx.currentTime,.05);musicGain.gain.setTargetAtTime(on?.2:0,ctx.currentTime,.2)}
    listeners.forEach(f=>f(on));
  }
  const ready=()=>enabled&&ctx&&ctx.state==='running';
  function filtered(src,dur,gain,from,to,type='lowpass',attack=.05,delay=0){
    const t=ctx.currentTime+delay,f=ctx.createBiquadFilter(),g=ctx.createGain();
    f.type=type;f.Q.value=.8;f.frequency.setValueAtTime(from,t);f.frequency.exponentialRampToValueAtTime(Math.max(30,to),t+dur);
    g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(gain,t+attack);g.gain.exponentialRampToValueAtTime(.0001,t+dur);
    src.connect(f).connect(g).connect(bus);src.onended=()=>{src.disconnect();f.disconnect();g.disconnect()};src.start(t);src.stop(t+dur+.05);
  }
  function hiss(dur,gain,from,to,type,attack,delay,rate=1){const n=ctx.createBufferSource();n.buffer=noise;n.loop=true;n.playbackRate.value=rate;filtered(n,dur,gain,from,to,type,attack,delay)}
  function tone(freq,dur=.3,gain=.2,type='triangle',delay=0,slide=1){
    const t=ctx.currentTime+delay,o=ctx.createOscillator(),g=ctx.createGain();
    o.type=type;o.frequency.setValueAtTime(freq,t);if(slide!==1)o.frequency.exponentialRampToValueAtTime(freq*slide,t+dur);
    g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(gain,t+.015);g.gain.exponentialRampToValueAtTime(.0001,t+dur);
    o.connect(g).connect(bus);o.onended=()=>{o.disconnect();g.disconnect()};o.start(t);o.stop(t+dur+.05);
  }
  function duck(sec){if(!musicGain||!enabled)return;const t=ctx.currentTime;musicGain.gain.setTargetAtTime(.08,t,.08);musicGain.gain.setTargetAtTime(.2,t+sec,.5)}
  const scale=[523.25,587.33,659.25,783.99,880,1046.5,1174.7];
  function play(name,arg=0){
    if(!ready())return;
    switch(name){
      case 'step':hiss(.22,.22,420,90,'lowpass',.01,0,.9);tone(80,.18,.18,'sine',0,.6);return;
      case 'crunch':for(let i=0;i<3;i++)hiss(.09,.35,2600,900,'bandpass',.005,i*.11,1.6);return;
      case 'pop':tone(520+arg*60,.14,.2,'sine',0,1.6);return;
      case 'chime':{const f=scale[Math.abs(arg)%scale.length];tone(f,.5,.18);tone(f*2,.35,.06,'sine',.02);return}
      case 'gem':tone(1318,.12,.14,'square',0);tone(1760,.25,.12,'triangle',.07);return;
      case 'level':[0,2,4,5,6].forEach((n,i)=>tone(scale[n],.4,.18,'triangle',i*.09));return;
      case 'whoosh':hiss(.6,.3,500,3000,'bandpass',.2,0,1.3);return;
      case 'firework':hiss(.8,.45,3000,300,'lowpass',.005,0,1.2);tone(90,.5,.3,'sine',0,.4);for(let i=0;i<5;i++)hiss(.06,.2,5000,3000,'highpass',.003,.15+i*.07+Math.random()*.05,2);return;
      case 'flame':hiss(.9,.5,1800,300,'bandpass',.04,0,1.1);return;
      case 'wing':hiss(.4,.3,700,200,'lowpass',.05,0,.8);return;
      case 'yawn':tone(240,1.1,.12,'sawtooth',0,.55);hiss(1,.12,900,300,'lowpass',.3,0,.7);return;
      case 'thunder':hiss(3,.5,600,60,'lowpass',.02,0,.6);return;
      case 'snore':
        if(decoded.purr){const s=ctx.createBufferSource();s.buffer=decoded.purr;s.playbackRate.value=.72;filtered(s,3,.35,700,300,'lowpass',.4)}
        hiss(1.3,.14,520,240,'lowpass',.4,0,.88);return;
    }
    if(loading[name]&&!decoded[name]){loading[name].then(v=>v&&play(name,arg));return}
    if(decoded[name]){
      const s=ctx.createBufferSource(),g=ctx.createGain(),t=ctx.currentTime,rate=(arg||1)*(.97+Math.random()*.06);
      s.buffer=decoded[name];s.playbackRate.value=rate;g.gain.value=({roar:.75,grumble:.8,purr:.95})[name]||.8;
      s.connect(g).connect(bus);s.onended=()=>{s.disconnect();g.disconnect()};s.start(t);
      const dur=decoded[name].duration/rate;voice={key:name,t,dur};duck(dur);
    }
  }
  // Voice loudness right now (0..1) so the jaw can move with the sound.
  function jaw(){
    if(!ctx||!voice)return 0;const e=ctx.currentTime-voice.t;if(e<0||e>voice.dur){voice=null;return 0}
    const a=env[voice.key];return a?a[Math.min(a.length-1,Math.floor(e/voice.dur*a.length))]:.5;
  }
  return {start,play,jaw,setEnabled,get enabled(){return enabled},onChange:f=>listeners.add(f),
    suspend(){ctx?.suspend().catch(()=>{})},resume(){if(ctx&&enabled)ctx.resume().catch(()=>{})}};
}
