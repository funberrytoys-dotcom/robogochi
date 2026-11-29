// The old drake has a breath layer, ElevenLabs voiced throat with 60 Hz jaw envelope,
// layered earth-digging & cozy snore-purr, body impacts, and musical mini-game chimes.
export function makeVoice(data){
  let ctx, bus, musicGain, bgmNode, noise, enabled=true, musicOn=true, decoded={},loading={},envelopes={};
  let activeVoice=null; // {key, startTime, duration}
  const button=document.querySelector('#sound');
  function show(){button.textContent=enabled&&ctx?'Звук вкл.':'Включить звук';button.setAttribute('aria-pressed',String(Boolean(enabled&&ctx)));}

  function startBgm(){
    if(!ctx||!decoded.bgm||bgmNode)return;
    const src=ctx.createBufferSource();
    src.buffer=decoded.bgm;src.loop=true;
    src.connect(musicGain);src.start(0);
    bgmNode=src;
    musicGain.gain.setTargetAtTime(enabled&&musicOn?.24:0,ctx.currentTime,.35);
  }

  function duckMusic(sec=2.0){
    if(!ctx||!musicGain||!enabled||!musicOn)return;
    const t=ctx.currentTime;
    musicGain.gain.setTargetAtTime(.11,t,.08);
    musicGain.gain.setTargetAtTime(.24,t+sec,.45);
  }

  function buildEnvelope(buf){
    const ch=buf.getChannelData(0),sr=buf.sampleRate,step=Math.max(1,Math.floor(sr/60));
    const n=Math.ceil(ch.length/step),env=new Float32Array(n);let peak=1e-4;
    for(let i=0;i<n;i++){
      let sum=0,s=i*step,e=Math.min(ch.length,s+step);
      for(let j=s;j<e;j++)sum+=ch[j]*ch[j];
      const rms=Math.sqrt(sum/Math.max(1,e-s));env[i]=rms;if(rms>peak)peak=rms;
    }
    for(let i=0;i<n;i++)env[i]=Math.min(1,env[i]/peak);
    return env;
  }

  function start(){
    if(!ctx){
      ctx=new AudioContext();bus=ctx.createGain();bus.gain.value=.62;
      const limiter=ctx.createDynamicsCompressor();limiter.threshold.value=-12;bus.connect(limiter).connect(ctx.destination);
      musicGain=ctx.createGain();musicGain.gain.value=0;musicGain.connect(limiter);
      noise=ctx.createBuffer(1,ctx.sampleRate*4,ctx.sampleRate);
      const a=noise.getChannelData(0);let last=0;
      for(let i=0;i<a.length;i++){last=(last+.11*(Math.random()*2-1))/1.075;a[i]=last*2.7;}
      for(const key of ['roar','grumble','purr','baby-purr','baby-grumble','baby-roar','baby-hatch','baby-yawn']){
        if(!data[key])continue;
        const b=Uint8Array.from(atob(data[key]),c=>c.charCodeAt(0));
        loading[key]=ctx.decodeAudioData(b.buffer).then(v=>{decoded[key]=v;envelopes[key]=buildEnvelope(v);return v}).catch(()=>null);
      }
      if(data.bgm){
        const b=Uint8Array.from(atob(data.bgm),c=>c.charCodeAt(0));
        loading.bgm=ctx.decodeAudioData(b.buffer).then(v=>{decoded.bgm=v;startBgm();return v}).catch(()=>null);
      }
    }
    if(enabled)ctx.resume().catch(()=>{});
    if(musicGain)musicGain.gain.setTargetAtTime(enabled&&musicOn?.24:0,ctx.currentTime,.25);
    show();
  }
  button.onclick=()=>{if(ctx)enabled=!enabled;start();bus.gain.setTargetAtTime(enabled?.62:0,ctx.currentTime,.04);if(musicGain)musicGain.gain.setTargetAtTime(enabled&&musicOn?.24:0,ctx.currentTime,.18);show();if(enabled)play('sigh')};

  function band(source,duration,gain,peak,end,type='lowpass',attack=.08,delay=0){
    const t=ctx.currentTime+delay,f=ctx.createBiquadFilter(),g=ctx.createGain();
    f.type=type;f.Q.value=.75;f.frequency.setValueAtTime(peak,t);f.frequency.exponentialRampToValueAtTime(Math.max(30,end),t+duration);
    g.gain.setValueAtTime(.001,t);g.gain.exponentialRampToValueAtTime(gain,t+attack);g.gain.exponentialRampToValueAtTime(.001,t+duration);
    source.connect(f).connect(g).connect(bus);source.onended=()=>{source.disconnect();f.disconnect();g.disconnect()};
    source.start(t);source.stop(t+duration+.03);
  }

  function tone(freq,dur=.35,gain=.22,type='triangle',delay=0){
    if(!enabled||ctx?.state!=='running')return;
    const t=ctx.currentTime+delay,osc=ctx.createOscillator(),g=ctx.createGain();
    osc.type=type;osc.frequency.setValueAtTime(freq,t);
    g.gain.setValueAtTime(.001,t);g.gain.exponentialRampToValueAtTime(gain,t+.018);g.gain.exponentialRampToValueAtTime(.001,t+dur);
    osc.connect(g).connect(bus);osc.onended=()=>{osc.disconnect();g.disconnect()};
    osc.start(t);osc.stop(t+dur+.03);
  }

  const penta=[293.66,329.63,392.00,440.00,523.25,587.33,659.25];
  // The baby and the teen have their own little voice (ElevenLabs), the teen a bit lower.
  let voiceKind='elder';
  function setVoice(kind){voiceKind=kind}
  function play(name,arg=0){
    let rateMul=1;
    if(voiceKind!=='elder'&&['roar','grumble','purr','hatch','yawn'].includes(name)&&data['baby-'+name]){name='baby-'+name;rateMul=voiceKind==='teen'?.82:1}
    if((name==='hatch'||name==='yawn')&&!name.startsWith('baby-'))return;
    if(!enabled||ctx?.state!=='running')return;
    if(name==='chime'){const f=penta[Math.abs(arg)%penta.length];tone(f,.55,.26,'triangle',0);tone(f*2,.38,.09,'sine',.02);return;}
    if(name==='hit'){const f=penta[Math.min(penta.length-1,2+Math.floor(arg))];tone(f,.36,.24,'triangle',0);tone(f*1.5,.28,.14,'sine',.04);return;}
    if(name==='pop'){tone(420+arg*35,.16,.18,'sine',0);tone(640+arg*40,.14,.10,'triangle',.04);return;}
    if(name==='win'){[0,2,4,5].forEach((n,i)=>tone(penta[n],.55,.22,'triangle',i*.095));return;}
    if(name==='fail'){tone(195,.32,.20,'sawtooth',0);tone(148,.42,.18,'triangle',.12);return;}
    if(name==='fireball'){
      const n=ctx.createBufferSource();n.buffer=noise;n.loop=true;n.playbackRate.value=1.25;
      band(n,.64,.48,1950,220,'bandpass',.03);
      tone(142,.36,.20,'sawtooth',0);return;
    }

    // Multi-layered rich earth burrowing & gravel crumbling Foley
    if(name==='dig'){
      const t=ctx.currentTime;
      // 1. Deep soil scoop & scrape
      const n1=ctx.createBufferSource();n1.buffer=noise;n1.loop=true;n1.playbackRate.value=.85+Math.random()*.22;
      band(n1,.72,.44,1250,160,'bandpass',.04,0);
      // 2. Crisp crumbling pebbles & dirt clods cascade
      for(let i=0;i<3;i++){
        const np=ctx.createBufferSource();np.buffer=noise;np.loop=true;np.playbackRate.value=1.8+Math.random()*.8;
        band(np,.18,.24,2600,620,'bandpass',.012,.06+i*.15);
      }
      // 3. Heavy earthy sub-thud
      const osc=ctx.createOscillator();osc.type='sine';
      osc.frequency.setValueAtTime(86,t);osc.frequency.exponentialRampToValueAtTime(38,t+.32);
      band(osc,.34,.36,240,70,'lowpass',.015,0);
      return;
    }

    // Cozy underground snore-purr («храп-урчание») layered with ElevenLabs purr sample!
    if(name==='snore'){
      const t=ctx.currentTime;
      const snoreBuf=voiceKind!=='elder'&&decoded['baby-purr']?decoded['baby-purr']:decoded.purr;
      if(snoreBuf){
        const sample=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain();
        sample.buffer=snoreBuf;sample.playbackRate.value=(snoreBuf===decoded.purr?.70:.86)+Math.random()*.05;
        f.type='lowpass';f.frequency.setValueAtTime(520,t);
        g.gain.setValueAtTime(.001,t);g.gain.exponentialRampToValueAtTime(.46,t+.45);g.gain.exponentialRampToValueAtTime(.001,t+3.2);
        sample.connect(f).connect(g).connect(bus);
        sample.onended=()=>{sample.disconnect();f.disconnect();g.disconnect()};
        sample.start(t);sample.stop(t+3.3);
      }
      // Warm rhythmic snoring nasal inhale + soft rumble exhale
      const n=ctx.createBufferSource();n.buffer=noise;n.loop=true;n.playbackRate.value=.88;
      band(n,1.35,.19,520,240,'lowpass',.42,0);
      const n2=ctx.createBufferSource();n2.buffer=noise;n2.loop=true;n2.playbackRate.value=.72;
      band(n2,1.65,.22,380,150,'lowpass',.35,1.25);
      const osc=ctx.createOscillator();osc.type='sawtooth';
      osc.frequency.setValueAtTime(52,t+1.1);osc.frequency.exponentialRampToValueAtTime(38,t+2.75);
      const lfo=ctx.createOscillator(),depth=ctx.createGain();
      lfo.frequency.value=18;depth.gain.value=8;lfo.connect(depth).connect(osc.frequency);
      lfo.start(t+1.1);lfo.stop(t+2.8);lfo.onended=()=>{lfo.disconnect();depth.disconnect()};
      band(osc,1.7,.15,260,110,'lowpass',.35,1.1);
      return;
    }

    if(loading[name]&&!decoded[name]){loading[name].then(v=>{if(v)play(name,arg)});return}
    if(decoded[name]){
      const sample=ctx.createBufferSource(),g=ctx.createGain(),t=ctx.currentTime;
      const rate=(.97+Math.random()*.05)*rateMul;
      sample.buffer=decoded[name];sample.playbackRate.value=rate;
      g.gain.setValueAtTime(({roar:.90,grumble:.81,purr:.86,'baby-purr':.9,'baby-grumble':.85,'baby-roar':.85,'baby-hatch':.95,'baby-yawn':.9})[name]||.8,t);
      sample.connect(g).connect(bus);sample.onended=()=>{sample.disconnect();g.disconnect()};sample.start(t);
      const dur=decoded[name].duration/rate;
      activeVoice={key:name,startTime:t,duration:dur};
      duckMusic(dur);
      return;
    }
    if(name==='roar'||name==='grumble')name='growl';
    const scale=.92+Math.random()*.15;
    const impact=['step','land','berry'].includes(name);
    const dur=({growl:2.15,purr:2.4,sigh:2.15,wing:.48,step:.33,land:.84,berry:.21,thunder:3.3})[name]||1;
    const n=ctx.createBufferSource();n.buffer=noise;n.loop=true;n.playbackRate.value=scale;
    const cutoff=({sigh:1400,step:460,land:1250,berry:1200,wing:780,growl:550,purr:330,thunder:640})[name]||700;
    band(n,dur,name==='land'?.75:name==='step'?.39:.24,cutoff,impact?110:210,'lowpass',impact?.019:dur*.27);
    if(['growl','purr','land','step','thunder'].includes(name)){
      const osc=ctx.createOscillator();osc.type=impact||name==='thunder'?'sine':'sawtooth';
      const base=({growl:57,purr:44,land:84,step:89,thunder:50})[name]*scale;
      osc.frequency.setValueAtTime(base,ctx.currentTime);osc.frequency.exponentialRampToValueAtTime(base*.58,ctx.currentTime+dur);
      const lfo=ctx.createOscillator(),depth=ctx.createGain();lfo.frequency.value=name==='purr'?23:11;depth.gain.value=base*.14;lfo.connect(depth).connect(osc.frequency);lfo.start();lfo.stop(ctx.currentTime+dur);
      lfo.onended=()=>{lfo.disconnect();depth.disconnect()};band(osc,dur,impact?.45:.17,420,140,'lowpass',impact?.012:.20);
    }
  }

  function jawSignal(){
    if(!ctx||!activeVoice)return null;
    const elapsed=ctx.currentTime-activeVoice.startTime;
    if(elapsed<0||elapsed>activeVoice.duration){activeVoice=null;return null}
    const env=envelopes[activeVoice.key];
    const progress=elapsed/Math.max(.01,activeVoice.duration);
    const idx=env?Math.min(env.length-1,Math.floor(progress*env.length)):0;
    return {active:true,key:activeVoice.key,level:env?env[idx]:.5,progress};
  }

  function setMusic(on){
    musicOn=Boolean(on);
    if(ctx&&musicGain)musicGain.gain.setTargetAtTime(enabled&&musicOn?.24:0,ctx.currentTime,.25);
  }

  return {start,play,setVoice,jawSignal,setMusic,isMusicOn:()=>musicOn,quiet(){if(ctx)ctx.suspend().catch(()=>{})},resume(){if(ctx&&enabled)ctx.resume().catch(()=>{})}};
}
