import * as T from 'three';
// Mask is drawn on the inside of the sculpted hollow. Coordinates are in the supplied GLB.
export function heartwood(tree,model){
  const time={value:0},beat={value:0};
  model.traverse(n=>{
    if(!n.isMesh)return;
    n.castShadow=n.receiveShadow=true;const mat=n.material;mat.metalness=0;mat.roughness=.92;
    mat.onBeforeCompile=s=>{
      s.uniforms.woodTime=time;s.uniforms.woodBeat=beat;
      s.vertexShader='varying vec3 woodLocal;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nwoodLocal=position;');
      s.fragmentShader='uniform float woodTime;uniform float woodBeat;varying vec3 woodLocal;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
        vec2 p=(woodLocal.xy-vec2(.003,.541))/vec2(.050,.042);
        p/=1.+.050*woodBeat;
        p.y+=.06;
        float p2=dot(p,p)-1.;
        float shape=p2*p2*p2-p.x*p.x*p.y*p.y*p.y;
        float front=smoothstep(.001,.014,woodLocal.z);
        float inside=(1.-smoothstep(-.06,.075,shape))*front;
        float rim=exp(-7.*abs(shape))*(1.-smoothstep(1.40,1.66,length(p)));
        float grain=.52+.48*sin(9.*atan(p.x,p.y+.001)+length(p)*14.-woodTime*1.7);
        float core=exp(-dot(p-vec2(-.08,.04),p-vec2(-.08,.04))*4.7);
        vec3 amber=mix(vec3(.64,.065,.018),vec3(1.76,.54,.075),core+.22*grain);
        outgoingLight+=inside*amber*(.46+1.42*woodBeat)+rim*front*vec3(.33,.11,.032)*(.28+woodBeat);
        #include <opaque_fragment>`);
    };
  });
  const sap=new T.PointLight(0xff8b4a,0,2,2);sap.position.set(.003,.545,.115);model.add(sap);
  return t=>{const x=(t%2.65)/2.65;
    const crest=Math.exp(-Math.pow((x-.18)/.11,2))+.46*Math.exp(-Math.pow((x-.44)/.14,2));
    beat.value=.14+crest;time.value=t;sap.intensity=.035+.14*crest;
  };
}
