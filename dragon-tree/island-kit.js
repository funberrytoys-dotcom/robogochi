(() => {
  'use strict';
  const canvas=document.querySelector('#island-view');
  const status=document.querySelector('#island-status');
  const form=document.querySelector('#island-form');
  const gl=canvas.getContext('webgl',{antialias:true});
  if(!gl){status.value='Для конструктора нужен WebGL.';return;}
  const tau=2*Math.PI;
  const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
  const lerp=(a,b,t)=>a+(b-a)*t;
  function union(a,b,r){
    const overlap=Math.max(r-Math.abs(a-b),0)/r;
    return Math.min(a,b)-overlap*overlap*r*.25;
  }
  const circle=(x,z,r)=>Math.hypot(x,z)-r;
  const shapes={
    disc:(x,z)=>circle(x,z,1.23),
    bar:(x,z)=>{
      const u=Math.abs(x)-1.19,v=Math.abs(z)-.48;
      return Math.hypot(Math.max(0,u),Math.max(0,v))+Math.min(0,Math.max(u,v))-.21;
    },
    wedge:(x,z)=>(Math.hypot(x/1.23,z/.74+.35*x)-1)*.78,
    lobes:(x,z)=>union(union(circle(x+.56,z+.28,.75),circle(x-.58,z+.26,.70),.30),circle(x,z-.55,.67),.32),
    crescent:(x,z)=>Math.max(circle(x,z,1.25),-circle(x+.52,z,.92)),
    ring:(x,z)=>Math.max(circle(x,z,1.24),-circle(x,z,.41))
  };
  const climates={
    forest:{top:[.39,.60,.27],rock:[.26,.32,.32]},
    crystal:{top:[.25,.60,.52],rock:[.28,.35,.43]},
    snow:{top:[.78,.87,.88],rock:[.36,.44,.51]}
  };
  const edges=[[-2.5,4.75],[-2.46,.52],[-2.15,2.15]];
  const sizes=[68,33,43];
  // Two participating volumes use the silhouette and smooth-union approach
  // of Biplanes' island_bases.py. The satellite carries its local rotation.
  function archetype(type,angle,size){
    const shape=shapes[type],c=Math.cos(angle),s=Math.sin(angle);
    return (x,z)=>shape((x*c+z*s)/size,(z*c-x*s)/size)*size;
  }
  function edgeAlong(sdf,sign){
    let x=2.1;
    while(x>.0&&sdf(x*sign,0)>0)x-=.01;
    return x*sign;
  }
  function mould(sdf,x,y,z,seed,depth){
    const vertical=Math.max(0,-y/depth);
    const top=.057*Math.cos(x*6+z*5)+.038*Math.sin(z*9-x*3);
    const chipped=.058*Math.sin(x*19+seed)*Math.cos(z*20-seed)+.031*Math.sin(z*36+x*13);
    const ridges=.085*Math.sin(x*17+z*16+seed)+.072*Math.sin(x*37-z*11);
    const taper=.53*vertical+.68*vertical**2.8;
    const side=sdf(x,z)+chipped+ridges*clamp(-y*1.9,0,1)+taper;
    const bottom=-depth+.19*Math.sin(x*8+seed)*Math.cos(z*8)+.21*Math.cos(z*14-x*3);
    return -union(-side,-Math.max(y-top,bottom-y),.12);
  }
  function build(){
    const angle=Number(form.elements.turn.value)*tau/360;
    const major=archetype(form.elements.base.value,0,1.23);
    const minor=archetype(form.elements.module.value,angle,.91);
    const offset=edgeAlong(major,1)-edgeAlong(minor,-1)-.29;
    const mainClimate=climates[form.elements.climate.value];
    const sideClimate=climates[form.elements.satellite.value];
    function distance(x,y,z){
      return union(mould(major,x,y,z,1.83,2.0),mould(minor,x-offset,y+.015,z,7.43,1.73),.32);
    }
    const [nx,ny,nz]=sizes,grid=new Float32Array(nx*ny*nz);
    const coord=(axis,i)=>lerp(...edges[axis],i/(sizes[axis]-1));
    const id=(x,y,z)=>(z*ny+y)*nx+x;
    for(let z=0;z<nz;z++)for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
      grid[id(x,y,z)]=distance(coord(0,x),coord(1,y),coord(2,z));
    }

    const mesh=[];
    const corners=[[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]];
    const tetra=[[0,5,1,6],[0,1,2,6],[0,2,3,6],[0,3,7,6],[0,7,4,6],[0,4,5,6]];
    const subtract=(a,b)=>a.map((v,i)=>v-b[i]);
    const dot=(a,b)=>a.reduce((v,n,i)=>v+n*b[i],0);
    function emit(a,b,c,outside,paint){
      const u=subtract(b,a),v=subtract(c,a);
      let n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
      if(dot(n,subtract(outside,a))<0){[b,c]=[c,b];n=n.map(v=>-v);}
      const length=Math.hypot(...n);
      if(length<1e-6)return;
      n=n.map(v=>v/length);
      const p=a.map((v,i)=>(v+b[i]+c[i])/3);
      const stain=.87+.13*Math.sin(Math.floor(p[0]*13)*3.74+Math.floor(p[2]*11)*2.67)**2;
      const blend=clamp(.50+(major(p[0],p[2])-minor(p[0]-offset,p[2]))*2.6,0,1);
      const grass=clamp((n[1]-.27)*2.9,0,1)*clamp((p[1]+.37)*5,0,1);
      const colour=paint??mainClimate.rock.map((rock,i)=>{
        const dirt=lerp(rock,sideClimate.rock[i],blend);
        const turf=lerp(mainClimate.top[i],sideClimate.top[i],blend);
        return lerp(dirt,turf,grass)*stain;
      });
      for(const vertex of [a,b,c])mesh.push(...vertex,...n,...colour);
    }
    function join(a,b){
      const fraction=a[3]/(a[3]-b[3]);
      return [lerp(a[0],b[0],fraction),lerp(a[1],b[1],fraction),lerp(a[2],b[2],fraction)];
    }
    for(let z=0;z<nz-1;z++)for(let y=0;y<ny-1;y++)for(let x=0;x<nx-1;x++){
      const values=corners.map(([dx,dy,dz])=>grid[id(x+dx,y+dy,z+dz)]);
      if(values.every(v=>v<0)||values.every(v=>v>=0))continue;
      const cube=corners.map(([dx,dy,dz],i)=>[coord(0,x+dx),coord(1,y+dy),coord(2,z+dz),values[i]]);
      for(const indices of tetra){
        const inside=indices.filter(i=>values[i]<0).map(i=>cube[i]);
        const outside=indices.filter(i=>values[i]>=0).map(i=>cube[i]);
        if(inside.length===1){
          emit(...outside.map(p=>join(inside[0],p)),outside[0].slice(0,3));
        }else if(inside.length===3){
          emit(...inside.map(p=>join(p,outside[0])),outside[0].slice(0,3));
        }else if(inside.length===2){
          const a=join(inside[0],outside[0]),b=join(inside[0],outside[1]);
          const c=join(inside[1],outside[0]),d=join(inside[1],outside[1]);
          emit(a,b,c,outside[0].slice(0,3));
          emit(b,c,d,outside[1].slice(0,3));
        }
      }
    }
    function cone(x,y,z,r,h,color,turn=0){
      const tip=[x,y+h,z];
      for(let i=0;i<7;i++){
        const a=tau*i/7+turn,b=tau*(i+1)/7+turn,c=(a+b)*.5;
        emit([x+r*Math.cos(a),y,z+r*Math.sin(a)],[x+r*Math.cos(b),y,z+r*Math.sin(b)],
             tip,[x+(r+.15)*Math.cos(c),y,z+(r+.15)*Math.sin(c)],color);
      }
    }
    const sites=[[-.79,.24],[-.48,-.57],[-.20,.68],[.38,-.58],[.79,.34],[offset-.37,-.37],[offset+.12,.20],[offset+.55,-.21]];
    sites.forEach(([x,z],i)=>{
      const near=major(x,z)<minor(x-offset,z)?mainClimate:sideClimate;
      if(distance(x,-.12,z)>-.035)return;
      let y=.15;
      while(y>-.16&&distance(x,y,z)>0)y-=.009;
      const h=.37+.11*Math.sin(i*13.2+2)**2;
      cone(x,y-.012,z,.034,h,[.25,.21,.16],i);
      const foliage=near.top.map((v,k)=>v*[.71,.80,.74][k]);
      cone(x,y+h*.25,z,.14,h*.49,foliage,i*.8);
      cone(x,y+h*.48,z,.11,h*.48,foliage.map(v=>v*1.13),i*.7);
      cone(x,y+h*.68,z,.085,h*.37,foliage.map(v=>v*1.22),i*.6);
    });
    return new Float32Array(mesh);
  }

  function shader(type,source){
    const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
    return s;
  }
  const program=gl.createProgram();
  gl.attachShader(program,shader(gl.VERTEX_SHADER,`
    attribute vec3 mesh,normal,albedo;
    uniform vec2 orbit;
    uniform float aspect;
    varying vec3 paint;
    void main(){
      float cy=cos(orbit.x),sy=sin(orbit.x),cx=cos(orbit.y),sx=sin(orbit.y);
      vec3 p=mesh-vec3(.7,-.60,0.);
      vec3 yaw=vec3(p.x*cy+p.z*sy,p.y,p.z*cy-p.x*sy);
      vec3 rotated=vec3(yaw.x,yaw.y*cx-yaw.z*sx,yaw.y*sx+yaw.z*cx);
      float distance=7.-rotated.z;
      gl_Position=vec4(rotated.x*2.61/max(1.,aspect),rotated.y*2.61*min(1.,aspect),rotated.z*-.16,distance);
      float light=max(.0,dot(normalize(vec3(-.64,.81,.40)),normal));
      paint=albedo*(.62+.48*light)+vec3(.10,.14,.18)*(.28+.22*light);
    }`));
  gl.attachShader(program,shader(gl.FRAGMENT_SHADER,`
    precision mediump float;
    varying vec3 paint;
    void main(){gl_FragColor=vec4(paint,1.);}
  `));
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  const buffer=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  ['mesh','normal','albedo'].forEach((name,i)=>{
    const location=gl.getAttribLocation(program,name);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location,3,gl.FLOAT,false,36,i*12);
  });
  const orbitUniform=gl.getUniformLocation(program,'orbit'),aspectUniform=gl.getUniformLocation(program,'aspect');
  let data,orbit=.38,tilt=.51,grab=null,frame=0;
  function draw(){
    gl.clearColor(.12,.21,.28,1);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform2f(orbitUniform,orbit,tilt);
    gl.uniform1f(aspectUniform,canvas.width/canvas.height);
    if(data)gl.drawArrays(gl.TRIANGLES,0,data.length/9);
  }
  function refresh(){
    frame=0;
    data=build();
    gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
    status.value=form.elements.turn.value+'° · '+(data.length/27).toLocaleString('ru')+' треугольников';
    draw();
  }
  new ResizeObserver(()=>{
    const dpr=Math.min(devicePixelRatio||1,1.5);
    canvas.width=canvas.clientWidth*dpr;canvas.height=canvas.clientHeight*dpr;
    gl.viewport(0,0,canvas.width,canvas.height);
    draw();
  }).observe(canvas);
  form.addEventListener('input',()=>{
    if(!frame)frame=requestAnimationFrame(refresh);
  });
  canvas.addEventListener('pointerdown',event=>{
    if(!event.isPrimary||event.button!==0)return;
    canvas.setPointerCapture(event.pointerId);
    grab=[event.clientX,event.clientY];canvas.dataset.dragging='';
  });
  canvas.addEventListener('pointermove',event=>{
    if(!grab||!event.isPrimary)return;
    orbit+=(event.clientX-grab[0])*.009;
    tilt=clamp(tilt+(event.clientY-grab[1])*.008,-.80,1.22);
    grab=[event.clientX,event.clientY];draw();
  });
  canvas.addEventListener('lostpointercapture',()=>{grab=null;delete canvas.dataset.dragging;});
  document.querySelector('#island-download').onclick=()=>{
    const obj=['o Island'],faces=[],vertexIDs=new Map();
    for(let i=0;i<data.length;i+=27){
      const face=[];
      for(let j=i;j<i+27;j+=9){
        const vertex=Array.from(data.slice(j,j+3),coordinate=>(Math.round(coordinate*1e5)/1e5).toString()).join(' ');
        if(!vertexIDs.has(vertex)){
          vertexIDs.set(vertex,vertexIDs.size+1);
          obj.push('v '+vertex);
        }
        face.push(vertexIDs.get(vertex));
      }
      if(new Set(face).size===3)faces.push('f '+face.join(' '));
    }
    obj.push(...faces);
    const url=URL.createObjectURL(new Blob([obj.join('\n')],{type:'text/plain'}));
    const link=document.createElement('a');link.href=url;link.download='dragon-tree-island.obj';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  };
  refresh();
})();
