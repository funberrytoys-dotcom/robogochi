// The rig uses the original 1536 × 1024 illustration as its coordinate system.
'use strict';
const view = document.querySelector('canvas');
const stage = view.getContext('2d');
const duration = 8;
const tau = Math.PI * 2;
const smooth = (lo, hi, x) => {
  const s = Math.max(0, Math.min(1, (x-lo)/(hi-lo)));
  return s*s*(3-2*s);
};
function envelope(t, a, b, c, d) {
  return smooth(a,b,t)*(1-smooth(c,d,t));
}
function surface(w,h) {
  return Object.assign(document.createElement('canvas'), {width:w,height:h});
}
async function bitmap(src) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}
// Cuts run through transparent space except at the wing sockets. Both copies
// of a socket share the torso's transform until the wing clears the shoulder.
const farCut = 'M0 80 H409 V178 L382 200 371 227 377 273 374 344 367 382 Q338 420 330 475 L313 501 302 512 292 529 274 554 261 619 170 767 H0 Z';
const nearCut = 'M650 525 L631 459 650 428 698 381 735 326 768 228 792 179 828 134 846 79 876 -12 H1540 V673 L1442 664 1371 533 1320 490 1250 576 1213 577 1180 547 1141 511 1084 478 1016 482 975 506 947 538 911 517 869 493 804 480 758 497 720 511 700 531 Z';
function layers(image) {
  const paths=[new Path2D(farCut),new Path2D(nearCut)];
  const body=surface(image.width,image.height), p=body.getContext('2d');
  p.drawImage(image,0,0);
  const wings=paths.map(path=>{
    const c=surface(image.width,image.height), q=c.getContext('2d');
    q.fill(path);q.lineWidth=4;q.stroke(path);
    q.globalCompositeOperation='source-in';q.drawImage(image,0,0);
    p.globalCompositeOperation='destination-out';p.fill(path);
    return c;
  });
  return [...wings,body];
}
const vertex = `
attribute vec2 xy;
uniform float time, part;
varying vec2 uv;
varying float shade;
const float TAU=6.283185307;
float cue(float t,float a,float b,float c,float d){
  return smoothstep(a,b,t)*(1.-smoothstep(c,d,t));
}
mat2 turn(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
void main(){
  uv=xy/vec2(1536.,1024.);
  float t=time, phase=TAU*t/8.;
  float watch=cue(t,.8,1.9,2.65,4.1);
  float brace=cue(t,2.,2.83,2.9,3.65);
  float lift=cue(t,2.83,3.89,4.35,6.25);
  float breath=sin(2.*phase-.2);
  // With four planted feet, movement falls to zero below the ankles.
  float support=1.-smoothstep(572.,795.,xy.y);
  vec2 weight=vec2(-11.*watch+13.*brace-8.*lift+2.*breath,
                   14.*brace-13.*lift-4.5*breath);
  vec2 p=xy+weight*support;
  shade=1.;
  if(part<1.5){
    bool near=part>.5;
    vec2 socket=near?vec2(650.,518.):vec2(347.,458.);
    vec2 delta=xy-socket;
    float span=near?length(delta*vec2(1.,.86)):length(delta);
    float free=smoothstep(45.,near?360.:210.,span);
    float tip=near?smoothstep(160.,816.,delta.x):smoothstep(60.,345.,-delta.x);
    float lag=(near?.06:.23)+.28*tip;
    float open=cue(t-lag,2.65,3.82,4.4,6.54);
    float tuck=cue(t-lag,1.93,2.69,2.70,3.42);
    float settle=cue(t-lag,5.0,5.65,5.8,6.9);
    float folded=.80+.14*tuck-.83*open+.09*settle+.025*sin(phase*2.-tip);
    // Wrist sweeps in depth. Outer fingers lose projected length as the
    // surface turns edge-on; the lower membrane follows the wrist later.
    float contraction=(near?.34:.29)*folded;
    vec2 q=delta;
    q.x*=1.-contraction*(.5+.5*tip);
    float angle=(near?1.:-1.)*(.165*folded+.018*sin(2.*phase-tip));
    q=turn(angle)*q;
    float membrane=smoothstep(-320.,60.,delta.y)*tip;
    q.y+=folded*(near?65.:35.)*membrane;
    q.y+=tip*14.*sin(2.*phase-2.4*tip);
    p+=free*(q-delta);
    shade=1.-free*folded*(.055+.105*membrane);
  }else{
    // The long neck bows from its base. Head and antlers travel together.
    float neck=(1.-smoothstep(246.,486.,xy.y))*(1.-smoothstep(735.,920.,xy.x));
    vec2 n=xy-vec2(424.,468.);
    float angle=.122*watch-.09*lift+.019*breath;
    p+=neck*(turn(angle)*n-n+vec2(-12.*watch,-9.*lift+5.*watch));
    float mane=exp(-pow((xy.x-603.)/83.,2.)-pow((xy.y-305.)/98.,2.));
    p+=mane*vec2(8.*sin(2.*phase-.8)+6.*lift,6.*sin(2.*phase-1.5));
    // Motion travels down the bend and reaches the heavy flower last.
    float outer=smoothstep(993.,1320.,xy.x)*smoothstep(602.,729.,xy.y);
    float flower=smoothstep(795.,925.,xy.y)*smoothstep(570.,790.,xy.x);
    float wave=sin(phase-.2);
    p+=outer*vec2(22.*wave,10.*sin(phase-1.));
    vec2 v=xy-vec2(1268.,819.);
    p+=flower*((turn(.096*sin(phase-1.)-.037*watch)*v-v)
                +vec2(17.*sin(phase-.7),-13.*lift));
  }
  vec2 pixel=(p-vec2(768.,512.))*.689+vec2(600.,400.);
  gl_Position=vec4(pixel.x/600.-1.,1.-pixel.y/400.,0.,1.);
}`;
const fragment = `
precision highp float;
uniform sampler2D art;
uniform float time,part;
varying vec2 uv;
varying float shade;
void main(){
  vec4 c=texture2D(art,uv);
  vec2 p=uv*vec2(1536.,1024.);
  float blink=max(1.-smoothstep(0.,.13,abs(time-.61)),1.-smoothstep(0.,.15,abs(time-5.42)));
  if(part>1.5 && p.x>447. && p.x<472. && p.y>188. && p.y<203.){
    float lid=clamp((191.3+blink*12.-.15*(p.x-451.)-p.y),0.,1.);
    float eye=smoothstep(.03,.16,c.r-c.g);
    c.rgb=mix(c.rgb,vec3(.14,.26,.13)*c.a,lid*eye);
  }
  gl_FragColor=vec4(c.rgb*shade,c.a);
}`;
function dragonRenderer(image){
  const c=surface(view.width,view.height), gl=c.getContext('webgl',{premultipliedAlpha:true,antialias:true});
  if(!gl) throw new Error('Для просмотра нужен WebGL.');
  const program=gl.createProgram();
  for(const [kind,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
    const sh=gl.createShader(kind);gl.shaderSource(sh,source);gl.compileShader(sh);
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    gl.attachShader(program,sh);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const coords=[],indices=[];
  const cols=96,rows=64;
  for(let y=0;y<=rows;y++)for(let x=0;x<=cols;x++)coords.push(x*16,y*16);
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
    const i=y*(cols+1)+x;
    indices.push(i,i+1,i+cols+1,i+1,i+cols+2,i+cols+1);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(coords),gl.STATIC_DRAW);
  const attr=gl.getAttribLocation(program,'xy');gl.enableVertexAttribArray(attr);gl.vertexAttribPointer(attr,2,gl.FLOAT,false,0,0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  const textures=layers(image).map(layer=>{
    const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,layer);
    for(const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,key,gl.LINEAR);
    for(const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,key,gl.CLAMP_TO_EDGE);
    return tex;
  });
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  const clock=gl.getUniformLocation(program,'time'),part=gl.getUniformLocation(program,'part');
  return t=>{
    gl.clear(gl.COLOR_BUFFER_BIT);gl.uniform1f(clock,t);
    textures.forEach((tex,i)=>{gl.uniform1f(part,i);gl.bindTexture(gl.TEXTURE_2D,tex);gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0)});
    return c;
  };
}
function forestPerch(forest) {
  const backdrop=surface(view.width,view.height),p=backdrop.getContext('2d');
  p.filter='blur(5px) saturate(.60)';p.drawImage(forest,0,forest.height*.16,forest.width,forest.width*.68,-12,-12,1224,824);p.filter='none';
  p.fillStyle='#28484b63';p.fillRect(0,0,1200,800);
  const mist=p.createRadialGradient(510,290,15,510,290,720);
  mist.addColorStop(0,'#eef2d57a');mist.addColorStop(1,'#294e4600');p.fillStyle=mist;p.fillRect(0,0,1200,800);
  const wood=p.createLinearGradient(0,625,34,830);wood.addColorStop(0,'#749052');wood.addColorStop(.16,'#6b7950');wood.addColorStop(.34,'#656b48');wood.addColorStop(.7,'#4f5742');wood.addColorStop(1,'#36463e');
  p.fillStyle=wood;
  const top='M-25 673 Q108 659 193 634 Q237 626 287 631 Q354 624 408 624 Q481 616 531 605 Q580 604 639 591 Q726 591 781 579 Q888 574 982 554 Q1091 553 1220 524';
  p.fill(new Path2D(top+' L1220 637 Q1000 649 826 667 Q610 692 422 741 Q237 800 -25 840 Z'));
  p.lineWidth=5;p.strokeStyle='#95a662';p.stroke(new Path2D(top));
  p.strokeStyle='#aaa47860';p.lineWidth=3;
  for(const line of ['M-10 733 Q92 706 151 702 Q204 706 245 678 Q301 660 347 664','M64 780 Q170 746 218 741 Q276 743 309 720 Q367 696 406 696','M-10 740 Q80 723 137 708','M470 678 Q511 668 553 659 Q598 650 622 651 Q664 655 713 637','M877 630 Q917 612 963 609 Q1030 617 1118 581']){
    p.stroke(new Path2D(line));
  }
  let seed=4852;
  function random(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
  const ridge=[[-25,673],[193,634],[287,631],[408,624],[531,605],[639,591],[781,579],[982,554],[1220,524]];
  for(let i=0;i<340;i++){
    const x=random()*1230-20;
    const k=ridge.findIndex(point=>point[0]>x),a=ridge[k-1],b=ridge[k];
    const y=a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0])+3+random()*9;
    const w=2+random()*9,h=1+random()*4,lean=(random()-.5)*7;
    p.fillStyle=['#8c9c5c','#849454','#a0a367','#75864f'][i%4];
    p.beginPath();p.ellipse(x+lean,y,w,h,-.25+random()*.3,0,tau);p.fill();
  }
  for(const [x,y,r] of [[222,643,37],[375,649,43],[530,617,27],[700,617,33]]){
    p.save();p.translate(x,y);p.scale(r,4);const a=p.createRadialGradient(0,0,0,0,0,1);a.addColorStop(0,'#263c2b7d');a.addColorStop(1,'#263c2b00');p.fillStyle=a;p.fillRect(-1,-1,2,2);p.restore();
  }
  return backdrop;
}
async function initialise(){
  const [image,forest]=await Promise.all([bitmap('listik-high-dragon.png'),bitmap('../../assets/depth/forest.webp')]);
  const pose=dragonRenderer(image),back=forestPerch(forest);
  function paint(time){
    const t=((time%duration)+duration)%duration,phase=t*tau/duration;
    stage.drawImage(back,0,0);
    for(let i=0;i<22;i++){
      const x=(i*153+52)%1220+Math.sin(phase+i)*16,y=(i*91+17)%590+Math.cos(phase+i*2)*13;
      stage.fillStyle='rgba(255,237,167,'+(.25+.19*Math.sin(phase+i))+')';
      stage.beginPath();stage.arc(x,y,1+i%3*.55,0,tau);stage.fill();
    }
    stage.drawImage(pose(t),0,0);
  }
  window.paintHighDragon=paint;paint(0);
  if(!location.search.includes('capture')){
    const started=performance.now();
    requestAnimationFrame(function loop(now){paint((now-started)/1000);requestAnimationFrame(loop)});
  }
}
initialise().catch(e=>{window.animationError=String(e);stage.fillStyle='white';stage.font='22px sans-serif';stage.fillText(e.message,30,60)});
