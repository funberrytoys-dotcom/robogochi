'use strict';
const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d');
const TAU=2*Math.PI, sin=Math.sin, cos=Math.cos, lerp=(a,b,u)=>a+(b-a)*u;
const smooth=u=>u<=0?0:u>=1?1:u*u*(3-2*u);
const ramp=(t,a,b)=>smooth((t-a)/(b-a));
const bump=(t,a,b,c,d)=>ramp(t,a,b)*(1-ramp(t,c,d));
const ellipse=(x,y,rx,ry,angle,color)=>{ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,rx,ry,angle,0,TAU);ctx.fill()};
const path=(d,color)=>{ctx.fillStyle=color;ctx.fill(new Path2D(d))};
function stroke(d,col,w){ctx.strokeStyle=col;ctx.lineWidth=w;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke(new Path2D(d))}
async function img(src){const i=new Image();i.src=src;await i.decode();return i}
function surface(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
let head,wing,tip,backWing,underWing,backUnderWing,sky,origin,volumeWing;
function draw(p){ctx.drawImage(p.c,p.x,p.y)}
function drawBranch(){
  path('M-150 623 Q18 555 122 559 C217 554 315 609 419 610 C553 612 654 656 879 697 L879 765 C692 711 556 670 415 657 C303 647 197 599 102 598 Q-45 609 -150 676Z','#514438');
  path('M-150 625 Q-14 559 119 559 C219 554 328 613 418 611 Q598 624 880 697 L880 719 Q623 660 416 636 C301 637 204 579 104 580 Q-13 582 -150 647Z','#906842');
  path('M-120 608 Q14 550 113 553 C213 552 302 604 418 605 C536 609 612 639 716 660 Q599 641 507 631 Q439 620 402 624 C304 621 205 578 119 574 Q-7 576 -120 629Z','#7c904c');
  path('M-48 582 Q48 546 115 553 Q164 553 206 567 Q105 546 45 568 Q32 577 15 573Z','#a7af64');
  stroke('M12 603 Q74 577 131 585 M288 617 Q313 630 371 637 M545 658 Q574 658 622 678','#68533f',3);
  stroke('M564 634 Q623 617 683 552 M-20 575 Q32 554 51 520','#645740',7);
  for(const [x,y,ang,size] of [[48,529,-.9,20],[33,544,-2.9,16],[648,590,-1.6,23],[668,567,-.4,20],[642,595,2.6,21],[566,636,1,15],[84,559,-1.6,11],[463,615,-1.1,11],[681,551,-1.1,19]]){
    ctx.save();ctx.translate(x,y);ctx.rotate(ang);ctx.scale(size/20,size/20);
    path('M0 0 Q10 -15 33 -6 Q23 10 0 0','#679151');stroke('M2 0 Q15 -4 27 -5','#93a964',1);ctx.restore()
  }
}
function glimmer(x,y,r,alpha){
  ctx.save();ctx.globalAlpha=alpha;const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,'#fff9d6');g.addColorStop(.15,'#ffe699');g.addColorStop(.48,'#ffda744b');g.addColorStop(1,'#ffe38c00');ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r);ctx.restore()
}
function backdrop(t){
  ctx.drawImage(sky,0,0);for(let i=0;i<23;i++){
    const u=i*2.399;glimmer(300+279*sin(u*8.23+TAU*t*.1),420+310*cos(i*4.611+TAU*t*.1),i%4?2.4:6,.30+.24*sin(TAU*t*.3+u))
  }
}
// Legs are two-link chains. Grounded toes stay anchored as the hips breathe.
function limb(hx,hy,footX,footY,bend,front,far,flying){
  const dx=footX-hx,dy=footY-hy,dist=Math.hypot(dx,dy)||1;
  // Solve elbow / stifle from bone lengths. The joint keeps its volume during flexion.
  const upper=front ? 66 : 71, lower=front ? 66 : 69;
  const reach=Math.min(dist,upper+lower-.01);
  const along=(upper*upper-lower*lower+reach*reach)/(2*reach);
  const offset=Math.sqrt(Math.max(0,upper*upper-along*along))*(front?1:-1);
  const kx=hx+dx/dist*along+dy/dist*offset,ky=hy+dy/dist*along-dx/dist*offset;
  const w=front?19:27;const col=far?'#507e37':front?'#629b32':'#629733';
  // A continuous filled outline keeps a round thigh, tapering wrist and planted palm.
  const norm=(x,y)=>{const l=Math.hypot(x,y)||1;return [-y/l,x/l]};
  const n0=norm(kx-hx,ky-hy),n1=norm(footX-kx,footY-ky),nk=norm(footX-hx,footY-hy);
  const pt=(x,y,n,r)=>[x+n[0]*r,y+n[1]*r];
  const h=[hx,hy],k=[kx,ky],f=[footX,footY];
  const mix=(a,b,u)=>a.map((v,i)=>lerp(v,b[i],u));
  const set=(a,n,r)=>pt(...a,n,r);
  ctx.fillStyle=col;ctx.beginPath();ctx.moveTo(...set(h,n0,-w*.66));
  ctx.bezierCurveTo(...set(mix(h,k,.2),n0,-w*1.1),...set(mix(h,k,.72),n0,-w*.72),...set(k,nk,-w*.43));
  ctx.bezierCurveTo(...set(mix(k,f,.25),n1,-w*.58),...set(mix(k,f,.72),n1,-w*.24),...set(f,n1,-5));
  ctx.lineTo(...set(f,n1,7));ctx.quadraticCurveTo(...set(mix(k,f,.50),n1,w*.31),...set(k,nk,w*.42));
  ctx.bezierCurveTo(...set(mix(h,k,.78),n0,w*.55),...set(mix(h,k,.23),n0,w*.97),...set(h,n0,w*.68));ctx.closePath();ctx.fill();
  ellipse(hx,hy,w*.93,w*.70,-.38,col);
  ctx.save();ctx.translate(footX,footY);
  ctx.rotate((far?.22:.34)*flying*(front?1:-1));
  ellipse(-2,0,12,6.7,-.13,col);
  for(let i=0;i<3;i++){
    const spread=(i-1)*(7+1.7*(1-flying));
    const endX=spread-6+(front?-2:2)*flying;
    const endY=8+3*flying-Math.abs(i-1);
    stroke('M'+(spread+3)+' -1 Q'+(spread-5)+' 0 '+endX+' '+endY,far?'#c37564':'#ef8775',6.6);
  }
  ctx.restore();
}
const tailPoints=[[427,499],[477,515],[530,539],[575,565],[605,600],[622,639],[628,680],[621,717],[603,748],[574,775],[548,786],[519,795],[479,798],[451,797]];
function tail(t,f,vel){
  const pts=tailPoints.map(([x,y],i)=>{
    const u=i/(tailPoints.length-1),lag=u*u;
    return [x+lag*(10*sin(TAU*t*.3-u*2)+94*f)+u*vel*5,y+lag*(13*sin(TAU*t*.3-u*2+.6)-94*f)+u*vel*7];
  });
  function at(u){const n=u*(pts.length-1),i=Math.min(pts.length-2,Math.floor(n));return pts[i].map((v,k)=>lerp(v,pts[i+1][k],n-i))}
  for(let i=0;i<7;i++){
    const a=at(i/7),b=at((i+.5)/7),e=at((i+1)/7);
    const d='M'+a.join(' ')+' Q'+b.join(' ')+' '+e.join(' ');
    stroke(d,i%2?'#528d36':'#609638',Math.max(16,49-i*5));
    if(i%2===0 && i<6)ellipse(b[0]+(i>2?11:5),b[1]-(i>2?0:18),11-i*.6,5.5,-.23,'#f48b79')
  }
  const p=pts[pts.length-1],q=pts[pts.length-2];
  ctx.save();ctx.translate(...p);ctx.rotate(Math.atan2(p[1]-q[1],p[0]-q[0])-Math.PI);ctx.translate(-451,-797);draw(tip);ctx.restore()
}
function flap(part,t,f,side,notice,crouch){
  if(volumeWing){volumeWing(t,f,side,notice,crouch);return}
  const phase=TAU*((t-3.42)*1.65)-.35+side*.21;
  const sweep=f*(.035+.13*cos(phase))+.042*notice+.012*sin(TAU*t*.3);
  ctx.save();ctx.translate(288-side*5,428-side*4);
  ctx.rotate(sweep-side*.105);ctx.translate(-288,-428);
  // Wingtip follows the shoulder with a phase delay. Each strip stays fixed at the wing root.
  const under=side?backUnderWing:underWing, n=f>.002?110:1;
  for(let i=0;i<n;i++){
    const sx=part.w*i/n,sw=part.w/n,u=(i+.5)/n;
    const flex=sin(phase-u*.92),z=(1+f*(flex*1.04-.58)-.10*crouch)*(side?.93:1);
    if(Math.abs(z)<.008)continue;
    const sag=f*u*u*(27*cos(phase-.65)+7);
    const plate=z<0?under:part;
    ctx.save();ctx.translate(0,428+sag);ctx.scale(1,z);ctx.translate(0,-428);
    ctx.drawImage(plate.c,sx,0,Math.min(part.w-sx,sw+.6),part.h,part.x+sx,part.y,Math.min(part.w-sx,sw+.6),part.h);ctx.restore();
  }
  ctx.restore()

}
function face(t,notice,f,lean){
  const blink=Math.max(bump(t,.94,1.015,1.045,1.14),bump(t,3.16,3.23,3.27,3.35),bump(t,8.03,8.105,8.13,8.25));
  ctx.save();ctx.translate(187,372);ctx.rotate(.123*notice+.077*f+.037*lean+.012*sin(TAU*t*.3));ctx.translate(-187,-372);draw(head);
  // Painted eyelid follows the original almond-shaped amber eye.
  if(blink>.001){ctx.save();ctx.clip(new Path2D('M87 306 Q97 281 118 289 Q139 299 148 292 Q138 312 126 319 Q98 331 87 306Z'));
    const y=286+36*blink;
    path('M82 280 L151 280 L151 '+(y-8)+' Q110 '+(y+13*blink)+' 82 '+y+'Z','#77ab39');
    stroke('M88 '+(y+1)+' Q110 '+(y+10*blink)+' 143 '+(y-6),'#493e2b',3);ctx.restore()}
  ctx.restore()
}
function render(time,actorOnly=false){
  const t=((time%10)+10)%10;
  const notice=bump(t,1.4,1.97,2.69,3.16);
  const crouch=bump(t,2.78,3.22,3.26,3.65)+.65*bump(t,7.60,7.86,7.95,8.38);
  const air=bump(t,3.27,4.08,7.0,7.79);
  const wingAir=bump(t,3.10,3.76,7.10,8.03);
  const travel=bump(t,3.49,5.1,5.77,7.71);
  const flapPhase=TAU*(t-3.42)*1.65;
  const stageX=-48*travel+air*6*sin(t*1.6),stageY=-128*air-23*travel+air*6.5*sin(flapPhase-.72);
  const breathe=sin(TAU*t/2.5);
  const lift=stageY+2.2*breathe+13*crouch-4*notice;
  const torsion=air*(-.065+.034*sin(t*1.8))-.025*crouch;
  if(!actorOnly)backdrop(t);
  ctx.save();
  if(!actorOnly){
    ctx.translate(35,109);ctx.scale(.742,.742);drawBranch();
    ctx.save();ctx.globalAlpha=.22*(1-air);ellipse(318,600,104,6,.19,'#2e3821');ctx.restore();
  }
  ctx.translate(stageX,lift);
  ctx.translate(310,492);ctx.rotate(torsion);ctx.translate(-310,-492);
  function leg(x,y,fx,fy,b,fore,far){
    const lead=fore?(far?0:.075):(far?.15:.235);
    const free=bump(t,3.12+lead,3.78+lead,7.00+lead,7.63+lead);
    const landing=bump(t,6.84+lead,7.15+lead,7.35+lead,7.77+lead);
    const push=bump(t,3.09+lead,3.38+lead,3.50+lead,3.78+lead);
    // Reverse the body transform so each palm holds its own point on the bough.
    const gx=fx-stageX-310,gy=fy-lift-492;
    const contactX=310+gx*cos(torsion)+gy*sin(torsion);
    const contactY=492-gx*sin(torsion)+gy*cos(torsion);
    const swing=sin(flapPhase-.55-lead*5);
    const reachX=(fore?(far?-66:-17):(far?-35:38))+(far?5:8)*swing-(fore?19:8)*landing;
    const reachY=(fore?(far?85:105):(far?88:107))+5*cos(flapPhase-lead*4)+22*landing;
    const toeX=lerp(contactX,x+reachX,free);
    const toeY=lerp(contactY,y+reachY,free)+push*(fore?3:12);
    limb(x,y,toeX,toeY,b,fore,far,free);
  }
  tail(t,air,air*sin(flapPhase-.9));
  leg(241,472,153,562,-.5,true,true);leg(398,504,328,590,-.8,false,true);
  flap(backWing,t,wingAir,1,notice,crouch);
  path('M143 335 C192 320 195 355 211 390 C224 415 245 419 277 416 C321 408 350 432 390 441 C427 451 465 473 498 490 Q520 501 526 529 Q481 538 435 529 C376 521 355 509 315 519 C263 532 211 517 184 490 C159 471 151 435 151 401 Q151 365 143 335Z','#589337');
  path('M143 341 Q165 347 177 379 Q180 443 221 470 C260 500 296 465 331 473 Q361 480 394 506 Q358 511 326 521 C258 535 208 512 182 488 Q150 453 151 408 Q152 361 143 341Z','#f1dda1');
  path('M213 391 Q246 422 285 411 Q336 422 368 438 Q324 428 304 445 Q275 458 247 445 Q222 437 213 391Z','#3e7e34');
  for(const [x,y,a] of [[211,393,-.4],[247,413,-.5],[421,452,.2],[491,489,.16]])ellipse(x,y,13.5,7,a,'#fb8c75');
  leg(242,469,237,581,-1,true,false);leg(416,512,421,620,-1,false,false);
  flap(wing,t,wingAir,0,notice,crouch);
  face(t,notice,air,crouch);
  ctx.restore();
  const fire=bump(t,1.0,1.52,6.73,7.48);
  if(fire&&!actorOnly){const u=ramp(t,1.18,5.30);glimmer(78-39*u+8*sin(t*3.6),346-152*u+13*cos(t*3),9,fire)}
}
async function initialise(){
  const loadPart=async (name,x,y)=>{const c=await img(name+'.png');return {c,x,y,w:c.width,h:c.height}};
  const [forest,...parts]=await Promise.all([img('../../assets/depth/valley.webp'),
    loadPart('head',36,182),loadPart('wing',277,177),loadPart('tip',332,716),
    loadPart('backWing',277,177),loadPart('underWing',277,177),loadPart('backUnderWing',277,177)]);
  [head,wing,tip,backWing,underWing,backUnderWing]=parts;
  sky=surface(600,780);const p=sky.getContext('2d');p.filter='blur(2.5px) saturate(.69) brightness(.75)';p.drawImage(forest,-10,-55,620,930);p.filter='none';p.fillStyle='#143c3950';p.fillRect(0,0,600,780);
  const haze=p.createRadialGradient(275,365,20,275,365,500);haze.addColorStop(0,'#b6d8bc32');haze.addColorStop(1,'#13343e60');p.fillStyle=haze;p.fillRect(0,0,600,780);
  volumeWing=await createWingRenderer();
  const options=new URLSearchParams(location.search), fixed=options.has('capture');
  const play=options.has('family')?await familyScene():render;window.paintListik=play;play(0);origin=performance.now();
  if(!fixed){function loop(now){play((now-origin)/1000);requestAnimationFrame(loop)}requestAnimationFrame(loop)}
  function respond(){origin=performance.now()-1300}
  canvas.addEventListener('click',respond);canvas.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();respond()}});
}
initialise();
