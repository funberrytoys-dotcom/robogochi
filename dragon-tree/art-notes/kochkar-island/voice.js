// The old drake has a breath layer, a voiced throat and a separate body impact.
export function makeVoice(data){
  let ctx, bus, noise, enabled=true, decoded={},loading={};
  const button=document.querySelector('#sound');
  function show(){button.textContent=enabled&&ctx?'Звук вкл.':'Включить звук';button.setAttribute('aria-pressed',String(Boolean(enabled&&ctx)));}
  function start(){
    if(!ctx){
      ctx=new AudioContext();bus=ctx.createGain();bus.gain.value=.62;
      const limiter=ctx.createDynamicsCompressor();limiter.threshold.value=-12;bus.connect(limiter).connect(ctx.destination);
      noise=ctx.createBuffer(1,ctx.sampleRate*4,ctx.sampleRate);
      const a=noise.getChannelData(0);let last=0;
      for(let i=0;i<a.length;i++){last=(last+.11*(Math.random()*2-1))/1.075;a[i]=last*2.7;}
      for(const key of ['roar','grumble','purr']){
        const b=Uint8Array.from(atob(data[key]),c=>c.charCodeAt(0));
        loading[key]=ctx.decodeAudioData(b.buffer).then(v=>decoded[key]=v).catch(()=>null);
      }
    }
    if(enabled)ctx.resume().catch(()=>{});show();
  }
  button.onclick=()=>{if(ctx)enabled=!enabled;start();bus.gain.setTargetAtTime(enabled?.62:0,ctx.currentTime,.04);show();if(enabled)play('sigh')};
  function band(source,duration,gain,peak,end,type='lowpass',attack=.08){
    const t=ctx.currentTime,f=ctx.createBiquadFilter(),g=ctx.createGain();
    f.type=type;f.Q.value=.72;f.frequency.setValueAtTime(peak,t);f.frequency.exponentialRampToValueAtTime(end,t+duration);
    g.gain.setValueAtTime(.001,t);g.gain.exponentialRampToValueAtTime(gain,t+attack);g.gain.exponentialRampToValueAtTime(.001,t+duration);
    source.connect(f).connect(g).connect(bus);source.onended=()=>{source.disconnect();f.disconnect();g.disconnect()};
    source.start(t);source.stop(t+duration+.02);
  }
  function play(name){
    if(!enabled||ctx?.state!=='running')return;
    if(loading[name]&&!decoded[name]){loading[name].then(v=>{if(v)play(name)});return}
    if(decoded[name]){
      const sample=ctx.createBufferSource(),g=ctx.createGain(),t=ctx.currentTime;
      sample.buffer=decoded[name];sample.playbackRate.value=.97+Math.random()*.05;
      g.gain.setValueAtTime(({roar:.90,grumble:.81,purr:.86})[name],t);
      sample.connect(g).connect(bus);sample.onended=()=>{sample.disconnect();g.disconnect()};sample.start(t);
      return;
    }
    if(name==='roar'||name==='grumble')name='growl';
    const scale=.92+Math.random()*.15;
    const impact=['step','land','dig','berry'].includes(name);
    const dur=({growl:2.15,purr:2.4,sigh:2.15,snore:2.9,wing:.48,step:.33,land:.84,dig:.58,berry:.21,thunder:3.3})[name]||1;
    const n=ctx.createBufferSource();n.buffer=noise;n.loop=true;n.playbackRate.value=scale;
    const cutoff=({sigh:1400,snore:680,step:460,land:1250,dig:1400,berry:1200,wing:780,growl:550,purr:330,thunder:640})[name];
    band(n,dur,name==='land'?.75:name==='step'?.39:.24,cutoff,impact?110:210,'lowpass',impact?.019:dur*.27);
    if(['growl','purr','snore','land','step','thunder'].includes(name)){
      const osc=ctx.createOscillator();osc.type=impact||name==='thunder'?'sine':'sawtooth';
      const base=({growl:57,purr:44,snore:48,land:84,step:89,thunder:50})[name]*scale;
      osc.frequency.setValueAtTime(base,ctx.currentTime);osc.frequency.exponentialRampToValueAtTime(base*.58,ctx.currentTime+dur);
      const lfo=ctx.createOscillator(),depth=ctx.createGain();lfo.frequency.value=name==='purr'?23:11;depth.gain.value=base*.14;lfo.connect(depth).connect(osc.frequency);lfo.start();lfo.stop(ctx.currentTime+dur);
      lfo.onended=()=>{lfo.disconnect();depth.disconnect()};band(osc,dur,impact?.45:.17,420,140,'lowpass',impact?.012:.20);
    }
  }
  return {start,play,quiet(){if(ctx)ctx.suspend().catch(()=>{})},resume(){if(ctx&&enabled)ctx.resume().catch(()=>{})}};
}
