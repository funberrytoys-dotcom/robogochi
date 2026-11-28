'use strict';
const sequenceDuration=17;
const params=new URLSearchParams(location.search);
const valleyCanvas=document.getElementById('valley');
const foreground=document.getElementById('foreground');
const g=foreground.getContext('2d');
const W=foreground.width,H=foreground.height;
const mix=(a,b,p)=>a+(b-a)*p;
const clamp=(p)=>Math.max(0,Math.min(1,p));
function cue(lo,hi,t){
  const p=clamp((t-lo)/(hi-lo));
  return p*p*p*(p*(6*p-15)+10);
}
const fraction=n=>n-Math.floor(n);
const hash=n=>fraction(Math.sin(n*13.17+9.1)*27831.218);
let valley,actor,tree,baby,rim,butterflies;
const pulse=(a,b,c,d,t)=>cue(a,b,t)*(1-cue(c,d,t));

function light(x,y,r,inner,outer){
  const glow=g.createRadialGradient(x,y,0,x,y,r);
  glow.addColorStop(0,inner);glow.addColorStop(1,outer);
  g.fillStyle=glow;g.fillRect(x-r,y-r,r*2,r*2);
}

function paintTree(t,climb){
  // The camera tracks the near trunk throughout the shot. The crown stays
  // above the crop, so its painted top edge never crosses the open sky.
  const left=30+climb*125,top=-368+climb*308;
  const width=1130,height=1695;
  const branchX=left+width*.406,branchY=top+height*.754;
  g.save();
  const closeup=1-cue(3.8,7.1,t);
  g.translate(410-33*closeup,820-54*closeup);
  g.scale(1+closeup*.33,1+closeup*.33);
  g.translate(-410,-820);
  g.drawImage(tree,left,top,width,height);
  g.globalCompositeOperation='screen';
  light(left+width*.56,top+height*.436,170,'#ffc47225','#fa773300');
  light(branchX+60,branchY-27,120,'#ffb34c38','#ff943000');
  g.globalCompositeOperation='source-over';

  const scale=.197;
  const toeLine=branchY-30;
  const yawn=.88*pulse(1.23,1.60,1.93,2.21,t)+.22*pulse(1.53,1.66,1.76,2.16,t);
  const search=cue(2.50,4.31,t);
  const attention=yawn*.36+search*(1.21+.19*Math.sin(t*2.2));
  const call=.26*pulse(3.22,3.29,3.38,3.50,t)+.22*pulse(4.02,4.10,4.21,4.33,t);
  const blink=Math.max(1-cue(.24,.89,t),yawn*.96,pulse(3.54,3.62,3.68,3.80,t),
    pulse(5.19,5.29,5.33,5.47,t),pulse(8.71,8.80,8.84,8.96,t));
  const sniff=.17*pulse(3.40,3.61,4.19,4.46,t);
  g.save();
  g.translate(branchX+8-climb*26,toeLine);
  g.scale(105,13);
  light(0,0,1,'#3d271959','#3d271900');
  g.restore();
  g.save();
  g.translate(branchX-13-climb*26,toeLine);
  g.scale(scale,scale);
  g.translate(-585,-955);
  g.filter='saturate(1.12) sepia(.11)';
  baby(t,attention,sniff,0,.34*pulse(1.10,1.35,1.53,1.96,t),0,.77*yawn+.52*search,blink,clamp(yawn+call));
  g.restore();
  g.drawImage(rim,left,top,width,height);
  for(let i=0;i<3;i++){
    const phase=t*(1.52+i*.16)+i*2.7;
    const wide=cue(3.8,6.5,t);
    const posX=branchX-153+Math.sin(phase)*(56+i*17)-wide*(23+i*12);
    const posY=branchY-210+i*26+Math.sin(phase*1.49+i)*(36+i*11);
    const wing=(.28+.72*Math.abs(Math.sin(t*(14.8+i*2.3)+i)))*(28-i*3);
    g.save();g.translate(posX,posY);g.rotate(.59*Math.cos(phase)+Math.sin(phase*1.49)*.32);
    g.globalAlpha=.91;
    g.drawImage(butterflies[i],-wing/2,-12,wing,24-i*2);g.restore();
  }
  g.restore();
}

const passage=[[0,654,-180],[1.40,424,-140],[2.35,321,-84],[3.75,205,-108],[6.12,-331,-208]];
function flightAcross(t){
  let i=passage.findIndex(([time])=>time>t)-1;
  if(i<0)i=passage.length-2;
  const [a,x,v]=passage[i], [b,y,w]=passage[i+1],span=b-a;
  const p=clamp((t-a)/span);
  const p2=p*p,p3=p2*p;
  return (2*p3-3*p2+1)*x+(p3-2*p2+p)*span*v+(-2*p3+3*p2)*y+(p3-p2)*span*w;
}

function paintAdult(t){
  const elapsed=t-10;
  if(elapsed<0||elapsed>ListikPassage.duration)return;
  const {flight,camera,bank,yaw}=ListikPassage.pose(elapsed);
  const c=actor(flight,0,1,camera,null,[-.06-.28*bank,yaw,1]);
  const centerX=flightAcross(elapsed);
  const centerY=418-69*cue(10.29,15.52,t)-10*bank;
  const size=.402+.087*cue(10,11.64,t)-.109*cue(13.16,16.1,t);
  g.save();
  g.translate(centerX,centerY);
  g.rotate(-.024-.073*bank);
  g.scale(size,size);
  g.filter='saturate(1.12) sepia(.10) drop-shadow(0 -2px 2px #ffd88b49)';
  g.drawImage(c,-600,-310);
  g.restore();
}

function motes(t,climb){
  g.save();
  g.globalCompositeOperation='screen';
  for(let i=0;i<48;i++){
    const deep=i%3===0;
    const speed=deep?.036:.073;
    const p=fraction(t*speed+hash(i+260));
    const x=hash(i+71)*W+44*Math.sin(t*.52+i)*(.45+p*.55);
    const y=(1-p)*H+climb*(deep?52:210);
    const alpha=Math.sin(p*Math.PI)*(.20+.63*hash(i+5));
    const size=(deep?1.2:2.2)*(.44+hash(i+17));
    if(i%7===0)light(x,y,size*6,`rgba(255,174,68,${alpha*.24})`,'#ffb76a00');
    g.fillStyle=`rgba(255,${155+Math.round(hash(i+10)*71)},92,${alpha})`;
    g.beginPath();g.ellipse(x,y,size,size*(.58+hash(i)*.6),Math.sin(i+t),0,Math.PI*2);g.fill();
  }
  g.restore();
}

function paint(t){
  if(!valley)return;
  const climb=cue(4.30,10.82,t);
  const settle=cue(10.82,17,t);
  valley.drawSequence(t+3.40,{x:mix(.32,-.68,climb)+settle*.14,y:mix(-.81,4.6,climb)+settle*.21});
  g.clearRect(0,0,W,H);
  paintAdult(t);
  paintTree(t,climb);
  motes(t,climb);
  g.save();
  const shade=g.createRadialGradient(352,533,260,359,593,745);
  shade.addColorStop(0,'#21162e00');shade.addColorStop(1,'#26133375');
  g.fillStyle=shade;g.fillRect(0,0,W,H);g.restore();
  paintVineTitle(g,t);
}

const proxy={t:0};
const timeline=gsap.timeline({paused:true});
timeline.to(proxy,{t:sequenceDuration,duration:sequenceDuration,ease:'none',onUpdate:()=>paint(proxy.t)});
window.__timelines={sunset:timeline};

async function bitmap(source){
  const img=new Image();img.src=source;await img.decode();return img;
}
function softenTrunk(image){
  const canvas=document.createElement('canvas');
  canvas.width=image.width;canvas.height=image.height;
  const brush=canvas.getContext('2d');
  brush.filter='saturate(1.16) contrast(1.05) brightness(.96) sepia(.09)';
  brush.drawImage(image,0,0);
  brush.filter='none';
  brush.globalCompositeOperation='destination-in';
  const side=brush.createLinearGradient(0,0,canvas.width,0);
  side.addColorStop(0,'transparent');side.addColorStop(.12,'black');side.addColorStop(1,'black');
  brush.fillStyle=side;brush.fillRect(0,0,canvas.width,canvas.height);
  return canvas;
}
async function start(){
  const [view,trunkImage,babyImage,rimImage,atlas,...insects]=await Promise.all([
    GroveValley.mount(valleyCanvas,{preview:true,sequence:{water:[sunsetAssets.waves,sunsetAssets.swell]}}),
    ...['tree','baby','rim','atlas','flutter0','flutter1','flutter2'].map(key=>bitmap(sunsetAssets[key]))
  ]);
  actor=createListikRenderer(atlas,rigData);
  baby=await makeHatchling(babyImage,g);
  tree=softenTrunk(trunkImage);rim=rimImage;valley=view;butterflies=insects;
  window.renderSunset=t=>paint(Math.min(sequenceDuration,Math.max(0,t)));
  paint(proxy.t);
  if(params.has('play')||(!params.has('capture')&&!window.__hyperframes)){
    timeline.play(0);
    const soundtrack=sunsetAssets.soundtrack?new Audio(sunsetAssets.soundtrack):null;
    foreground.addEventListener('click',()=>{
      if(soundtrack){
        soundtrack.currentTime=0;
        soundtrack.play().catch(()=>{});
      }
      timeline.restart();
    });
  }
}
start().catch(error=>{window.sunsetError=error.message;console.error(error);});
