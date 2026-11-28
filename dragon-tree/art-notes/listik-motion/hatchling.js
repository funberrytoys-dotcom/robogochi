/* Juvenile rig: the original painted face and feet are pinned to different
   regions of the mesh, so the little dragon can lean without sliding its toes. */
async function makeHatchling(source, target) {
  const plate=document.createElement('canvas');
  plate.width=900;plate.height=660;
  const gl=plate.getContext('webgl',{alpha:true,premultipliedAlpha:true,antialias:true});
  const image=source||await img(hatchlingArt);
  const drawing=target||ctx;
  if(!gl) return ()=>drawing.drawImage(image,0,0,1536,1024);
  function shader(type,src){
    const sh=gl.createShader(type);gl.shaderSource(sh,src);gl.compileShader(sh);
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
    return sh;
  }
  const program=gl.createProgram();
  gl.attachShader(program,shader(gl.VERTEX_SHADER,`
    attribute vec2 a; varying vec2 uv;
    uniform float t,interest,reach,hop,squash,land,stretch,yawn;
    mat2 rot(float v){return mat2(cos(v),sin(v),-sin(v),cos(v));}
    float band(float a,float b,float c,float d,float x){
      return smoothstep(a,b,x)*(1.-smoothstep(c,d,x));
    }
    void main(){
      uv=a;vec2 q=a*vec2(1536.,1024.),p=q;
      float top=1.-smoothstep(535.,910.,q.y);
      float head=(1.-smoothstep(630.,788.,q.x))*(1.-smoothstep(424.,635.,q.y));
      float tail=smoothstep(1050.,1320.,q.x)*(1.-smoothstep(765.,846.,q.y));
      float wing=smoothstep(704.,775.,q.x)*(1.-smoothstep(1120.,1180.,q.x))*(1.-smoothstep(532.,628.,q.y));
      float leftPaw=band(411.,476.,613.,696.,q.x)*smoothstep(639.,909.,q.y);
      float otherPaw=band(182.,228.,358.,424.,q.x)*smoothstep(692.,900.,q.y);
      // Breathing travels through breast and throat. Four planted toes carry the weight.
      p.y+=top*(4.*sin(3.14*t)+27.*squash-18.*stretch+27.*land);
      p.x+=top*(-21.*interest+8.*squash);
      vec2 neck=vec2(461.,508.);
      float angle=.155*interest-.06*squash+.06*stretch+.022*sin(t*2.25);
      p+=(rot(angle)*(q-neck)-(q-neck))*head;
      float jaw=(1.-smoothstep(284.,433.,q.x))*band(354.,421.,467.,530.,q.y);
      p.y+=jaw*yawn*43.;
      vec2 stem=vec2(1050.,699.);
      float wag=.105*sin(3.14*t-.6)+.17*stretch-.13*land;
      p+=(rot(wag)*(q-stem)-(q-stem))*tail;
      vec2 fold=vec2(734.,595.);
      float flutter=(.038+.08*interest+.16*hop)*sin(8.7*t-.9*smoothstep(740.,1100.,q.x));
      p+=(rot(flutter)*(q-fold)-(q-fold))*wing;
      p.x+=leftPaw*(-84.*reach+12.*hop);
      p.y+=leftPaw*(-91.*reach-14.*hop);
      p.y+=otherPaw*(-12.*interest+10.*stretch);
      gl_Position=vec4(2.*(p.x+62.)/1660.-1.,1.-2.*(p.y+90.)/1217.,0.,1.);
    }`));
  gl.attachShader(program,shader(gl.FRAGMENT_SHADER,`
    precision mediump float;uniform sampler2D art; uniform float blink;
    uniform highp float yawn;
    varying vec2 uv;
    void main(){
      vec4 c=texture2D(art,uv);
      if(c.a<.008)discard;
      vec2 p=uv*vec2(1536.,1024.);
      bool nearEye=p.x>294.&&p.x<503.&&p.y>224.&&p.y<362.;
      bool farEye=p.x>168.&&p.x<210.&&p.y>207.&&p.y<309.;
      if(blink>.001&&(nearEye||farEye)){
        float ink=max(smoothstep(.015,.065,c.r-c.g),smoothstep(.71,.92,min(c.r,c.g)));
        float lo=nearEye?226.:209.,hi=nearEye?361.:303.;
        float lidY=mix(lo-7.,hi+3.,blink);
        float cover=(1.-smoothstep(lidY-1.,lidY+1.,p.y))*ink;
        vec3 lid=mix(vec3(.52,.665,.202),vec3(.44,.59,.185),smoothstep(lo,hi,p.y));
        float lash=1.-smoothstep(1.,5.5,abs(p.y-lidY));
        lid=mix(lid,vec3(.29,.23,.13),lash*.87);
        c.rgb=mix(c.rgb,lid,cover);
        float eyeX=nearEye?(p.x-304.)/181.:(p.x-169.)/49.;
        float closedLine=(nearEye?299.:247.)+sin(clamp(eyeX,0.,1.)*3.14159)*(nearEye?30.:9.);
        float lidShape=smoothstep(0.,.10,eyeX)*(1.-smoothstep(.90,1.,eyeX));
        float line=(1.-smoothstep(2.9,6.2,abs(p.y-closedLine)))*lidShape;
        c.rgb=mix(c.rgb,vec3(.28,.21,.116),line*smoothstep(.74,.93,blink));
      }
      if(yawn>.025&&p.x>153.&&p.x<306.){
        float x=(p.x-153.)/153.;
        float arc=pow(max(0.,sin(x*3.14159)),.74);
        float lip=357.+23.*sin(x*2.35)-3.8*sin(x*6.);
        float lower=lip+yawn*53.*arc;
        float mask=smoothstep(lip-1.5,lip+1.2,p.y)*(1.-smoothstep(lower-1.4,lower+1.2,p.y));
        vec3 inner=mix(vec3(.185,.080,.096),vec3(.41,.16,.20),clamp((p.y-lip)/48.,0.,1.));
        vec2 tongue=(p-vec2(230.,lower-4.))/vec2(42.,15.);
        inner=mix(inner,vec3(.85,.38,.39),(1.-smoothstep(.76,1.03,length(tongue)))*yawn);
        c.rgb=mix(c.rgb,inner,mask*smoothstep(.025,.13,yawn));
      }
      gl_FragColor=vec4(c.rgb*c.a,c.a);
    }`));
  gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const pos=[],ids=[],cols=64,rows=48;
  for(let r=0;r<=rows;r++)for(let c=0;c<=cols;c++)pos.push(c/cols,r/rows);
  for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
    const i=r*(cols+1)+c,j=i+cols+1;
    ids.push(i,i+1,j,j,i+1,j+1);
  }
  const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(pos),gl.STATIC_DRAW);
  const attr=gl.getAttribLocation(program,'a');gl.enableVertexAttribArray(attr);gl.vertexAttribPointer(attr,2,gl.FLOAT,false,0,0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(ids),gl.STATIC_DRAW);
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
  for(const v of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,v,gl.LINEAR);
  for(const v of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,v,gl.CLAMP_TO_EDGE);
  const keys=['t','interest','reach','hop','squash','land','stretch','blink','yawn'];
  const uniforms=keys.map(n=>gl.getUniformLocation(program,n));
  return function pose(...weights){
    uniforms.forEach((uniform,i)=>gl.uniform1f(uniform,weights[i]??0));gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES,ids.length,gl.UNSIGNED_SHORT,0);drawing.drawImage(plate,-62,-90,1660,1217);
  }
}

async function familyScene(){
  const baby=await makeHatchling();
  return function family(time){
    const t=((time%10)+10)%10;
    const wide=bump(t,3.8,6.4,8.7,10.0);
    const zoom=lerp(1.51,.620,wide);
    const cx=lerp(266,530,wide),cy=lerp(501,471,wide);
    const interested=bump(t,.72,1.55,2.28,2.75)+.7*bump(t,5.7,6.5,8,8.8);
    const reach=bump(t,1.12,1.70,1.92,2.47);
    const squash=bump(t,2.7,3.05,3.12,3.30);
    const flight=ramp(t,3.16,3.75),hop=4*flight*(1-flight);
    const land=bump(t,3.62,3.83,3.88,4.19);
    const stretch=bump(t,3.06,3.26,3.35,3.58);
    const blink=Math.max(bump(t,.31,.39,.42,.53),bump(t,2.84,2.94,2.98,3.09),bump(t,4.8,4.89,4.92,5.04),bump(t,8.55,8.64,8.66,8.79));
    backdrop(t);
    ctx.save();ctx.translate(300,390);ctx.scale(zoom,zoom);ctx.translate(-cx,-cy);
    // The taller bough reveals the adult when the camera pulls back.
    ctx.save();ctx.translate(455,125);ctx.scale(.76,.76);drawBranch();render(t,true);ctx.restore();
    path('M-300 683 Q-40 633 128 623 Q240 615 335 621 Q457 627 548 592 Q470 651 336 650 Q131 635 -18 667 Q-160 697 -300 720Z','#725941');
    path('M-285 675 Q-36 621 130 617 Q234 610 336 618 Q463 624 548 592 Q487 631 362 633 Q225 623 148 631 Q-75 643 -285 699Z','#92a766');
    path('M-30 641 Q75 618 186 617 Q232 615 268 618 Q172 618 123 624 Q33 627 -30 649Z','#b2bc78');
    const bounceBack=bump(t,8.7,9.2,9.28,9.75);
    const dx=21*flight*(1-ramp(t,8.7,9.74));
    const y=623-37*hop-14*bounceBack;
    ctx.save();ctx.globalAlpha=.15*(1-.72*hop);ellipse(265+dx,626,112,4.5,0,'#253c34');ctx.restore();
    ctx.save();ctx.translate(272+dx,y);ctx.scale(-.251,.251);ctx.translate(-760,-937);
    baby(t,interested,reach,hop,squash,land,stretch,blink);ctx.restore();
    const u=ramp(t,.42,2.7),light=bump(t,.26,.72,2.53,3.12);
    if(light){const fx=454-55*sin(u*Math.PI)+5*sin(t*4);glimmer(fx,477-14*cos(u*Math.PI)+9*sin(t*3),7,light)}
    ctx.restore();
  }
}
