// The old drake has a breath layer, a voiced throat, real-time speech envelope and body impacts.
export function makeVoice(data){
  let ctx, bus, noise, enabled=true, decoded={}, loading={}, envelopes={};
  let simClock=0;
  let activeVoice={key:null, start:0, duration:0, rate:1};
  const button=document.querySelector('#sound');
  function show(){button.textContent=enabled&&ctx?'Звук вкл.':'Включить звук';button.setAttribute('aria-pressed',String(Boolean(enabled&&ctx)));}
  function buildEnvelope(buffer){
    const ch=buffer.getChannelData(0), sr=buffer.sampleRate;
    const fps=60, win=Math.max(1,Math.floor(sr/fps)), count=Math.max(1,Math.ceil(ch.length/win));
    const env=new Float32Array(count);
    let peak=.0001;
    for(let i=0;i<count;i++){
      const s=i*win, e=Math.min(ch.length,s+win);
      let sum=0;
      for(let j=s;j<e;j++)sum+=ch[j]*ch[j];
      const rms=Math.sqrt(sum/Math.max(1,e-s));
      env[i]=rms;if(rms>peak)peak=rms;
    }
    let smooth=0;
    for(let i=0;i<count;i++){
      const n=Math.min(1,Math.pow(env[i]/peak,.72));
      smooth=smooth*.45+n*.55;
      env[i]=smooth;
    }
    return {env, fps, duration:buffer.duration};
  }
  function start(){
    if(!ctx){
      ctx=new AudioContext();bus=ctx.createGain();bus.gain.value=.62;
      const limiter=ctx.createDynamicsCompressor();limiter.threshold.value=-12;bus.connect(limiter).connect(ctx.destination);
      noise=ctx.createBuffer(1,ctx.sampleRate*4,ctx.sampleRate);
      const a=noise.getChannelData(0);let last=0;
      for(let i=0;i<a.length;i++){last=(last+.11*(Math.random()*2-1))/1.075;a[i]=last*2.7;}
      for(const key of ['roar','grumble','purr']){
        const b=Uint8Array.from(atob(data[key]),c=>c.charCodeAt(0));
        loading[key]=ctx.decodeAudioData(b.buffer).then(v=>{decoded[key]=v;envelopes[key]=buildEnvelope(v);return v;}).catch(()=>null);
      }
    }
    if(enabled)ctx.resume().catch(()=>{});show();
  }
  button.onclick=()=>{if(ctx)enabled=!enabled;start();bus.gain.setTargetAtTime(enabled?.62:0,ctx.currentTime,.04);show();if(enabled)play('sigh')};
  function band(source,duration,gain,peak,end,type='lowpass',attack=.08,delay=0){
    const t=ctx.currentTime+delay,f=ctx.createBiquadFilter(),g=ctx.createGain();
    f.type=type;f.Q.value=.72;f.frequency.setValueAtTime(peak,t);f.frequency.exponentialRampToValueAtTime(Math.max(20,end),t+duration);
    g.gain.setValueAtTime(.001,t);g.gain.exponentialRampToValueAtTime(Math.max(.002,gain),t+Math.max(.004,attack));g.gain.exponentialRampToValueAtTime(.001,t+duration);
    source.connect(f).connect(g).connect(bus);source.onended=()=>{source.disconnect();f.disconnect();g.disconnect()};
    source.start(t);source.stop(t+duration+.02);
  }
  function tone(freqA,freqB,dur,gain,wave='sine',delay=0){
    const t=ctx.currentTime+delay,osc=ctx.createOscillator(),g=ctx.createGain();
    osc.type=wave;osc.frequency.setValueAtTime(freqA,t);osc.frequency.exponentialRampToValueAtTime(Math.max(20,freqB),t+dur);
    g.gain.setValueAtTime(.001,t);g.gain.exponentialRampToValueAtTime(Math.max(.002,gain),t+Math.min(.02,dur*.2));g.gain.exponentialRampToValueAtTime(.001,t+dur);
    osc.connect(g).connect(bus);osc.onended=()=>{osc.disconnect();g.disconnect()};
    osc.start(t);osc.stop(t+dur+.02);
  }
  function registerVoice(key,rate=1){
    const dur=envelopes[key]?.duration||({roar:2.75,grumble:2.05,purr:2.45})[key]||2.0;
    activeVoice={key,start:simClock,duration:dur/rate,rate};
  }
  function play(name,intensity=1){
    if(name==='roar'||name==='grumble'||name==='purr'){
      const rate=.97+Math.random()*.05;
      registerVoice(name,rate);
      if(!enabled||ctx?.state!=='running')return;
      if(loading[name]&&!decoded[name]){loading[name].then(v=>{if(v)play(name,intensity)});return}
      if(decoded[name]){
        const sample=ctx.createBufferSource(),g=ctx.createGain(),t=ctx.currentTime;
        sample.buffer=decoded[name];sample.playbackRate.value=rate;
        g.gain.setValueAtTime((({roar:.92,grumble:.82,purr:.88})[name]||.85)*intensity,t);
        sample.connect(g).connect(bus);sample.onended=()=>{sample.disconnect();g.disconnect()};sample.start(t);
        return;
      }
    }
    if(!enabled||ctx?.state!=='running')return;
    const scale=.92+Math.random()*.15;
    if(name==='fire'){
      const n=ctx.createBufferSource();n.buffer=noise;n.loop=true;n.playbackRate.value=1.25*scale;
      band(n,.82,.72*intensity,2650,220,'lowpass',.045);
      const n2=ctx.createBufferSource();n2.buffer=noise;n2.loop=true;n2.playbackRate.value=2.1*scale;
      band(n2,.58,.32*intensity,1900,480,'bandpass',.03);
      tone(138*scale,46,.42,.36*intensity,'sawtooth');
      return;
    }
    if(name==='hit'){
      const n=ctx.createBufferSource();n.buffer=noise;n.loop=true;n.playbackRate.value=1.6*scale;
      band(n,.34,.52*intensity,2100,260,'bandpass',.012);
      tone(520*scale,880,.18,.22*intensity,'triangle');
      tone(290*scale,110,.26,.32*intensity,'sine');
      return;
    }
    if(name==='toss'){
      const n=ctx.createBufferSource();n.buffer=noise;n.loop=true;n.playbackRate.value=1.8*scale;
      band(n,.18,.22*intensity,1800,720,'bandpass',.02);
      tone(320*scale,540,.13,.12*intensity,'sine');
      return;
    }
    if(name==='catch'){
      play('berry',intensity);
      tone(440,660,.16,.18*intensity,'triangle',.04);
      tone(660,880,.20,.15*intensity,'sine',.10);
      return;
    }
    if(name==='miss'){
      const n=ctx.createBufferSource();n.buffer=noise;n.loop=true;n.playbackRate.value=.85*scale;
      band(n,.18,.26*intensity,620,180,'lowpass',.01);
      tone(210*scale,125,.19,.24*intensity,'triangle');
      return;
    }
    if(name==='crouch'){
      const n=ctx.createBufferSource();n.buffer=noise;n.loop=true;n.playbackRate.value=.78*scale;
      band(n,.45,.28*intensity,520,150,'lowpass',.09);
      return;
    }
    if(name==='roar'||name==='grumble')name='growl';
    const impact=['step','land','dig','berry'].includes(name);
    const dur=({growl:2.15,purr:2.4,sigh:2.15,snore:2.9,wing:.48,step:.31,land:.92,dig:.58,berry:.21,thunder:3.3})[name]||1;
    const n=ctx.createBufferSource();n.buffer=noise;n.loop=true;n.playbackRate.value=scale;
    const cutoff=({sigh:1400,snore:680,step:440,land:1320,dig:1400,berry:1200,wing:820,growl:550,purr:330,thunder:640})[name]||600;
    const gainBase=(name==='land'?.82:name==='step'?.38:name==='wing'?.30:.24)*intensity;
    band(n,dur,gainBase,cutoff,impact?105:210,'lowpass',impact?.018:dur*.27);
    if(['growl','purr','snore','land','step','thunder'].includes(name)){
      const osc=ctx.createOscillator();osc.type=impact||name==='thunder'?'sine':'sawtooth';
      const base=({growl:57,purr:44,snore:48,land:78,step:82,thunder:50})[name]*scale;
      osc.frequency.setValueAtTime(base,ctx.currentTime);osc.frequency.exponentialRampToValueAtTime(base*.56,ctx.currentTime+dur);
      const lfo=ctx.createOscillator(),depth=ctx.createGain();lfo.frequency.value=name==='purr'?23:11;depth.gain.value=base*.14;lfo.connect(depth).connect(osc.frequency);lfo.start();lfo.stop(ctx.currentTime+dur);
      lfo.onended=()=>{lfo.disconnect();depth.disconnect()};band(osc,dur,(impact?.46:.17)*intensity,420,130,'lowpass',impact?.012:.20);
    }
  }
  function advance(dt){simClock+=dt;}
  function jawSignal(){
    const {key,start:s,duration,rate}=activeVoice;
    if(!key||duration<=0)return {active:false,key:null,level:0,progress:0};
    const elapsed=simClock-s;
    if(elapsed<0||elapsed>duration)return {active:false,key:null,level:0,progress:1};
    const progress=elapsed/duration;
    const rec=envelopes[key];
    if(rec){
      const idx=Math.min(rec.env.length-1,Math.max(0,Math.floor(elapsed*rate*rec.fps)));
      return {active:true,key,level:rec.env[idx],progress};
    }
    // Deterministic shaped envelope when AudioContext has not decoded yet (e.g., muted start or QA).
    const rise=Math.min(1,progress/.16), fall=Math.min(1,(1-progress)/.22);
    const gate=rise*fall;
    let level=0;
    if(key==='roar')level=gate*(.68+.32*Math.sin(progress*15.5)*Math.sin(progress*6.2));
    else if(key==='grumble')level=gate*(.38+.36*Math.pow(.5+.5*Math.sin(progress*19.0),1.6));
    else if(key==='purr')level=gate*(.26+.18*Math.sin(progress*28.0));
    return {active:true,key,level:Math.max(0,Math.min(1,level)),progress};
  }
  return {start,play,advance,jawSignal,quiet(){if(ctx)ctx.suspend().catch(()=>{})},resume(){if(ctx&&enabled)ctx.resume().catch(()=>{})}};
}
