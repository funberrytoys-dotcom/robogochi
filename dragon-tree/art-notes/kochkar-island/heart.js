import * as T from 'three';
// Mask is drawn on the inside of the sculpted hollow. Coordinates are in the supplied GLB.
export function heartwood(tree,model,opts={}){
  const lunar=Boolean(opts.lunar);
  const time={value:0},beat={value:0};
  const cLo=lunar?'vec3(.24,.10,.62)':'vec3(.70,.085,.022)';
  const cHi=lunar?'vec3(.92,.68,1.95)':'vec3(1.95,.66,.12)';
  const cRim=lunar?'vec3(.28,.22,.56)':'vec3(.38,.14,.04)';
  const tag=lunar?'|heartLunar':'|heartAmber';
  model.traverse(n=>{
    if(!n.isMesh)return;
    n.castShadow=n.receiveShadow=true;
    const mat=lunar?n.material.clone():n.material;
    if(lunar)n.material=mat;
    mat.metalness=0;mat.roughness=.90;
    mat.onBeforeCompile=s=>{
      s.uniforms.woodTime=time;s.uniforms.woodBeat=beat;
      s.vertexShader='varying vec3 woodLocal;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nwoodLocal=position;');
      s.fragmentShader='uniform float woodTime;uniform float woodBeat;varying vec3 woodLocal;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
        vec2 p=(woodLocal.xy-vec2(.003,.541))/vec2(.050,.042);
        p/=1.+.055*woodBeat;
        p.y+=.06;
        float p2=dot(p,p)-1.;
        float shape=p2*p2*p2-p.x*p.x*p.y*p.y*p.y;
        float front=smoothstep(.001,.014,woodLocal.z);
        float inside=(1.-smoothstep(-.06,.075,shape))*front;
        float rim=exp(-7.*abs(shape))*(1.-smoothstep(1.40,1.66,length(p)));
        float grain=.52+.48*sin(9.*atan(p.x,p.y+.001)+length(p)*14.-woodTime*1.7);
        float core=exp(-dot(p-vec2(-.08,.04),p-vec2(-.08,.04))*4.7);
        vec3 amber=mix(${cLo},${cHi},core+.24*grain);
        outgoingLight+=inside*amber*(.52+1.55*woodBeat)+rim*front*${cRim}*(.32+woodBeat);
        #include <opaque_fragment>`);
    };
    mat.customProgramCacheKey=()=>tag;
    mat.needsUpdate=true;
  });
  // Soft volumetric additive glow halo sitting inside the sculpted heart hollow
  const hc=document.createElement('canvas');hc.width=hc.height=128;
  const hx=hc.getContext('2d'),hg=hx.createRadialGradient(64,64,4,64,64,62);
  if(lunar){
    hg.addColorStop(0,'rgba(240,224,255,.94)');hg.addColorStop(.32,'rgba(170,124,255,.46)');hg.addColorStop(.68,'rgba(102,72,220,.12)');hg.addColorStop(1,'rgba(102,72,220,0)');
  }else{
    hg.addColorStop(0,'rgba(255,215,130,.92)');hg.addColorStop(.32,'rgba(255,130,52,.42)');hg.addColorStop(.68,'rgba(210,64,24,.10)');hg.addColorStop(1,'rgba(210,64,24,0)');
  }
  hx.fillStyle=hg;hx.fillRect(0,0,128,128);
  const haloMat=new T.SpriteMaterial({map:new T.CanvasTexture(hc),transparent:true,blending:T.AdditiveBlending,depthWrite:false,opacity:.55});
  const halo=new T.Sprite(haloMat);
  halo.position.set(.003,.545,.075);halo.scale.setScalar(.24);model.add(halo);

  const sap=new T.PointLight(lunar?0xb894ff:0xff8e47,0,6.5,1.8);sap.position.set(.003,.545,.15);model.add(sap);
  let surge=0;
  const pulse=(t,dt=.016)=>{
    surge*=Math.exp(-dt*2.4);
    const x=(t%2.65)/2.65;
    const crest=Math.exp(-Math.pow((x-.18)/.11,2))+.46*Math.exp(-Math.pow((x-.44)/.14,2));
    const level=.16+crest+surge*1.6;
    beat.value=level;time.value=t;
    sap.intensity=.18+.65*crest+surge*2.6;
    halo.scale.setScalar(.22+.055*crest+surge*.24);
    haloMat.opacity=Math.min(.95,.36+.26*crest+surge*.45);
  };
  pulse.boost=(v=1)=>{surge=Math.min(1.6,surge+v);};
  pulse.worldPos=out=>halo.getWorldPosition(out||new T.Vector3());
  return pulse;
}
