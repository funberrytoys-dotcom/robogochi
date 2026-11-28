/* Curved leaf wing with a shoulder, wrist and flexible fan. Coordinates are in the
   profile drawing's units: X runs down the back, Y is up and Z is toward us. */
async function createWingRenderer() {
  const buffer = document.createElement('canvas');
  buffer.width = 730; buffer.height = 800;
  const gl = buffer.getContext('webgl', {alpha:true, antialias:true, premultipliedAlpha:true});
  if (!gl) return null;
  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source); gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, `
    attribute vec3 point, normal; attribute vec2 uv; attribute float face, rib;
    varying vec3 n; varying vec2 tex; varying float surface, vein;
    void main() {
      float sx = point.x + .32 * point.z;
      float sy = -point.y + .34 * point.z;
      float d = dot(point, vec3(-.32,.34,1.));
      gl_Position = vec4((sx+225.)/365.-1., 1.-(sy+400.)/400., -d/950., 1.);
      tex=uv; n=normal; surface=face; vein=rib;
    }`));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, `
    precision mediump float;
    varying vec3 n; varying vec2 tex; varying float surface, vein;
    uniform sampler2D art; uniform float farWing;
    void main() {
      vec4 ink=texture2D(art,tex);
      if(surface<.5 && ink.a<.42) discard;
      vec3 norm=normalize(n);
      vec3 light=normalize(vec3(-.45,.86,.38));
      float l=dot(norm,light);
      vec3 green=ink.rgb;
      float warmth=smoothstep(.0,.24,green.r-green.g);
      vec3 coral=mix(vec3(.81,.38,.31),vec3(.96,.53,.42),smoothstep(.22,.65,green.g));
      coral=mix(coral,vec3(.98,.63,.45),warmth*.70);
      vec3 col=surface>.6?mix(vec3(.50,.54,.24),vec3(.81,.51,.31),warmth):surface<-.5?coral:green;
      col*=.77+.31*max(l,0.)+.075*max(-l,0.);
      col+=vein*(surface<-.5?vec3(.12,.075,.037):vec3(.084,.093,.031))*(.4+.6*max(l,0.));
      float rim=pow(1.-abs(dot(norm,normalize(vec3(-.32,.34,1.)))),3.);
      col+=vec3(.07,.056,.014)*rim;
      col=mix(col,col*vec3(.74,.81,.83)+vec3(.012,.026,.019),farWing);
      gl_FragColor=vec4(col,1.);
    }`));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const texture=gl.createTexture(), art=await img(wingSurface.src);
  gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,art);
  for (const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,key,gl.LINEAR);
  for (const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,key,gl.CLAMP_TO_EDGE);
  const mesh=[], indices=[], profile=[], rows=39, cols=61;
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const rad=Math.PI/180;
  // A raised midrib branches into the large lobes of the original leaf drawing.
  const ribs=[[9,248,77,190,10],[77,190,139,138,8],[139,138,224,56,5],[77,190,84,77,5],
    [139,138,227,119,5],[227,119,302,115,3],[139,138,225,164,4],[77,190,144,186,4]];
  function station(px,py) {
    const dx=px-11, dy=py-251;
    const u=clamp((.58*dx-.66*dy)/310,0,1.08);
    const chord=dx-228*u, mat=clamp(.5+chord/(265*u+28),0,1);
    let rib=0;
    for(const [x,y,ex,ey,width] of ribs){
      const vx=ex-x,vy=ey-y;
      const k=clamp(((px-x)*vx+(py-y)*vy)/(vx*vx+vy*vy),0,1);
      const d=Math.hypot(px-x-vx*k,py-y-vy*k)/(width*(1-.32*k));
      rib=Math.max(rib,Math.exp(-d*d));
    }
    const bow=Math.sin(Math.PI*mat);
    const size=Math.min(1,.12+u*3.7);
    const gridX=clamp(px/8-.5,0,52.99),gridY=clamp(py/7.74-.5,0,32.99);
    const ix=Math.floor(gridX),iy=Math.floor(gridY),fx=gridX-ix,fy=gridY-iy;
    const map=wingSurface.thickness,m=iy*54+ix;
    const depth=lerp(lerp(map[m],map[m+1],fx),lerp(map[m+54],map[m+55],fx),fy)/192;
    return {px,py,dx,dy,u,chord,mat,rib,bow,size,depth};
  }
  function vertex(px,py,offset,face){
    const s=station(px,py);mesh.push({s,offset,face});return mesh.length-1;
  }
  for(const face of [0,-1]){
    const base=mesh.length;
    for(let y=0;y<=rows;y++)for(let x=0;x<=cols;x++)vertex(426*x/cols,263*y/rows,face===0?1:-1,face);
    for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
      const a=base+y*(cols+1)+x,b=a+1,c=a+cols+1,d=c+1;
      indices.push(a,b,c,c,b,d);
    }
  }
  const edgeStart=mesh.length;
  for(const [x,y] of wingSurface.edge){vertex(x,y,1,1);vertex(x,y,-1,1)}
  for(let i=0;i<wingSurface.edge.length;i++){
    const a=edgeStart+2*i,b=edgeStart+2*((i+1)%wingSurface.edge.length);
    indices.push(a,a+1,b,b,a+1,b+1);
  }
  const attrib=gl.createBuffer(), elements=gl.createBuffer(), stride=10;
  const verts=new Float32Array(mesh.length*stride);
  gl.bindBuffer(gl.ARRAY_BUFFER,attrib);
  gl.bufferData(gl.ARRAY_BUFFER,verts.byteLength,gl.DYNAMIC_DRAW);
  for(const [name,size,offset] of [['point',3,0],['normal',3,3],['uv',2,6],['face',1,8],['rib',1,9]]){
    const id=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(id);
    gl.vertexAttribPointer(id,size,gl.FLOAT,false,stride*4,offset*4);
  }
  for(let i=0;i<mesh.length;i++){
    const {s,face}=mesh[i],k=i*stride;
    verts[k+6]=s.px/426;verts[k+7]=s.py/263;verts[k+8]=face;verts[k+9]=s.rib;
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,elements);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW);
  gl.clearColor(0,0,0,0);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
  const farLocation=gl.getUniformLocation(program,'farWing');
  const rings=128;for(let r=0;r<=rings;r++)profile.push({});
  function drawWing(t,flight,far,notice,crouch){
    const side=far?-1:1,phase=2*Math.PI*(t-3.42)*1.65-.35+(far?.06:0);
    let x=0,y=0,z=0;
    for(let r=0;r<=rings;r++){
      const u=1.10*r/rings,wrist=smooth((u-.26)/.22),outer=smooth((u-.55)/.4);
      const delayed=phase-.18-.52*wrist-.53*outer;
      const recovery= .5+.5*cos(delayed);
      const elev=(16+55*sin(delayed)+wrist*(8+8*recovery)-outer*(9+13*(1-recovery)))*rad;
      const sweep=(18-10*wrist+23*outer+recovery*(12*wrist+14*outer))*rad;
      const tx=sin(sweep)*cos(elev),ty=sin(elev),tz=side*cos(sweep)*cos(elev);
      const step=383*1.10/rings;
      if(r){x+=tx*step;y+=ty*step;z+=tz*step}
      const twist=(8+22*cos(delayed)+18*outer*sin(delayed-.65))*rad;
      // The chord runs towards the trailing edge, perpendicular to the leading spar.
      const proj=tx*cos(twist)+ty*sin(twist);
      let cx=cos(twist)-proj*tx,cy=sin(twist)-proj*ty,cz=-proj*tz;
      const len=Math.hypot(cx,cy,cz);cx/=len;cy/=len;cz/=len;
      const nx=side*(ty*cz-tz*cy),ny=side*(tz*cx-tx*cz),nz=side*(tx*cy-ty*cx);
      Object.assign(profile[r],{x,y,z,cx,cy,cz,nx,ny,nz});
    }
    const reserve=.14+.86*flight;
    for(let i=0;i<mesh.length;i++){
      const {s,offset}=mesh[i],k=i*stride;
      const pos=s.u*rings/1.1,j=Math.floor(pos),v=pos-j,a=profile[j],b=profile[j+1];
      const cx=lerp(a.cx,b.cx,v),cy=lerp(a.cy,b.cy,v),cz=lerp(a.cz,b.cz,v);
      const nx=lerp(a.nx,b.nx,v),ny=lerp(a.ny,b.ny,v),nz=lerp(a.nz,b.nz,v);
      const camber=s.size*((20+9*flight)*s.bow+3.3*s.rib);
      const thick=s.size*(.65+s.depth*(3.2+3.8*s.rib));
      const relief=camber+offset*thick;
      const fx=lerp(a.x,b.x,v)+cx*s.chord+nx*relief;
      const fy=lerp(a.y,b.y,v)+cy*s.chord+ny*relief;
      const fz=lerp(a.z,b.z,v)+cz*s.chord+nz*relief;
      const rz=side*(s.u*80+s.bow*12+relief*.65);
      const restX=s.dx*(far?.82:.96)-.18*rz;
      const restY=-s.dy*(far?1.03:.94)+.21*rz+relief*.42+(notice*8-crouch*16)*s.u;
      const scale=far?.87:1;
      verts[k]=lerp(restX,fx,reserve)*scale;
      verts[k+1]=lerp(restY,fy,reserve)*scale;
      verts[k+2]=lerp(rz,fz,reserve)*scale;
    }
    // Recompute the lighting normals from the deformed surface, including its curl.
    const sheet=(rows+1)*(cols+1);
    for(let i=0;i<2*sheet;i++){
      const local=i%sheet,col=local%(cols+1),row=Math.floor(local/(cols+1));
      const l=(col>0?i-1:i)*stride,r=(col<cols?i+1:i)*stride;
      const lo=(row>0?i-cols-1:i)*stride,hi=(row<rows?i+cols+1:i)*stride;
      const ax=verts[r]-verts[l],ay=verts[r+1]-verts[l+1],az=verts[r+2]-verts[l+2];
      const bx=verts[hi]-verts[lo],by=verts[hi+1]-verts[lo+1],bz=verts[hi+2]-verts[lo+2];
      const nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx;
      const mult=(i<sheet?side:-side)/(Math.hypot(nx,ny,nz)||1),k=i*stride;
      verts[k+3]=nx*mult;verts[k+4]=ny*mult;verts[k+5]=nz*mult;
    }
    for(let i=edgeStart;i<mesh.length;i++){const k=i*stride;verts[k+3]=-.35;verts[k+4]=.45;verts[k+5]=side*.82}
    gl.bindBuffer(gl.ARRAY_BUFFER,attrib);gl.bufferSubData(gl.ARRAY_BUFFER,0,verts);
    gl.uniform1f(farLocation,far?1:0);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0);
    const rootX=284+(far?4:0),rootY=435+(far?-10:0);
    ctx.drawImage(buffer,rootX-225,rootY-400);
    // A short tapered shoulder anchors the main vein to the dragon's back.
    const k=(Math.round(205/263*rows)*(cols+1)+Math.round(48/426*cols))*stride;
    const tipX=verts[k]+.32*verts[k+2],tipY=-verts[k+1]+.34*verts[k+2];
    const angle=Math.atan2(tipY,tipX), reach=Math.hypot(tipX,tipY);
    ctx.save();ctx.translate(rootX,rootY);ctx.rotate(angle);
    ctx.beginPath();ctx.moveTo(-8,-2);ctx.bezierCurveTo(-7,-8,7,-10,reach*.60,-5);
    ctx.quadraticCurveTo(reach*.80,-3,reach,0);ctx.quadraticCurveTo(reach*.60,1,reach*.33,5);
    ctx.bezierCurveTo(3,12,-10,7,-8,-2);
    const tone=ctx.createLinearGradient(0,-9,0,9);
    tone.addColorStop(0,far?'#658d39':'#9bbd50');tone.addColorStop(.47,far?'#577d37':'#76a23d');tone.addColorStop(1,far?'#426d32':'#4f8235');
    ctx.fillStyle=tone;ctx.fill();ctx.restore();
  }
  return drawWing;
}
