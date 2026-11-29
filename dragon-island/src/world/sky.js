import * as T from 'three';

// Sky dome (shader ported from the Borodino/Biplanes sky), sun + moon light, distant ridge
// panorama, cloud banks and rain. Daytime by default: the demo should stay bright.
const PRESETS=[ // cover, wind, wet, dim
  [.22,.28,0,0],[.46,.55,0,.10],[.64,1.55,0,.20],[.85,1,.84,.42],[.94,1.8,1,.56]
];
export const WEATHER_NAMES=['Ясно','Облачно','Ветер','Дождь','Гроза'];

export function makeSky(scene,assets,{isMobile=false}={}){
  const {frag,palette:rawPalette,noise,clouds,horizon}=assets;
  noise.wrapS=noise.wrapT=T.RepeatWrapping;noise.premultiplyAlpha=false;
  const U={};
  for(const [,type,key] of frag.matchAll(/uniform (\w+) (\w+)/g)){
    U[key]={value:type==='vec3'?new T.Color():type==='vec2'?new T.Vector2():type==='vec4'?new T.Vector4():0};
  }
  U.cloud_noise.value=noise;U.sun_dir.value=new T.Vector3();U.moon_dir.value=new T.Vector3();U.lightning_dir.value=new T.Vector3(-.8,.3,-.5);
  U.moon_phase.value=.79;U.moon_scale.value=1.5;U.nebula_col_a.value.set('#816caa');U.nebula_col_b.value.set('#2c828a');
  const dome=new T.Mesh(new T.SphereGeometry(100,isMobile?24:40,isMobile?16:26),new T.ShaderMaterial({
    uniforms:U,depthWrite:false,side:T.BackSide,fragmentShader:frag,
    vertexShader:'varying vec3 vDir; void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}'
  }));
  dome.renderOrder=-100;scene.add(dome);

  const hemi=new T.HemisphereLight(0xffffff,0x8f8278,1.5),sun=new T.DirectionalLight(0xffe0ac,1.7),rim=new T.DirectionalLight(0x96d2f5,1.25);
  rim.position.set(4.5,4.2,-6.5);
  sun.castShadow=true;const sm=isMobile?1024:2048;sun.shadow.mapSize.set(sm,sm);sun.shadow.radius=isMobile?1.8:2.6;
  Object.assign(sun.shadow.camera,{left:-6.2,right:6.2,top:6.2,bottom:-6.2,near:.1,far:26});
  sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=.022;sun.shadow.bias=-.00028;
  const softbox=new T.DirectionalLight(0xffe4c1,.92);softbox.position.set(-3,3,6);
  scene.add(hemi,sun,rim,softbox);scene.fog=new T.FogExp2(0xefc09d,.017);

  horizon.wrapS=T.MirroredRepeatWrapping;horizon.colorSpace=T.SRGBColorSpace;
  const distant=new T.ShaderMaterial({uniforms:{art:{value:horizon},lightTint:{value:new T.Color()},air:{value:new T.Color()}},
    vertexShader:'varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`uniform sampler2D art; uniform vec3 lightTint,air; varying vec2 st;
      void main(){vec4 c=texture2D(art,vec2(2.62-st.x*3.,st.y));vec3 lit=c.rgb*lightTint;
      gl_FragColor=vec4(mix(lit,air,.12),c.a*smoothstep(0.,.23,st.y));
      #include <colorspace_fragment>
      }`,side:T.BackSide,transparent:true,depthWrite:false});
  const ridge=new T.Mesh(new T.CylinderGeometry(46,46,24,isMobile?48:96,1,true),distant);ridge.position.y=-2.6;ridge.renderOrder=-80;scene.add(ridge);

  const banks=[];
  for(let i=0;i<(isMobile?9:16);i++){
    const a=i*2.39996,distance=17+(i%5)*4,tex=clouds[i%3];tex.colorSpace=T.SRGBColorSpace;
    const c=new T.Sprite(new T.SpriteMaterial({map:tex,transparent:true,depthWrite:false,opacity:.48}));
    const w=12+(i%4)*3;c.scale.set(w,w*tex.image.height/tex.image.width*.55,1);
    c.position.set(Math.cos(a)*distance,-5.5+(i%6)*1.2,Math.sin(a)*distance);
    scene.add(c);banks.push({c,a,distance});
  }

  const drops=isMobile?90:180,coords=new Float32Array(drops*6),seeds=Array.from({length:drops},()=>[Math.random()*16-8,Math.random()*11,Math.random()*16-8]);
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(coords,3));
  const rain=new T.LineSegments(geo,new T.LineBasicMaterial({color:0xcadfed,transparent:true,opacity:.52,depthWrite:false}));
  rain.frustumCulled=false;scene.add(rain);

  const colors={sky_zenith:'zenith',sky_upper:'upper',sky_mid:'mid',sky_lower:'lower',sky_horizon:'horizon',sun_disc_col:'sun_disc',sun_glow_col:'sun_glow',cloud_lit_col:'cloud_lit',cloud_shadow_col:'cloud_shd',cloud_rim_col:'cloud_rim'};
  const palette=rawPalette.map(row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[k,typeof v==='string'?new T.Color(v):v])));
  const tmp=new T.Color();
  let hour=10.6,timeFlow=.004,weather=0,clock=0,flash=0,stormAt=0,drift=0,wet=0,cover=.22,wind=.28,dim=0;
  const state={wind,weather,hour,flash,wet,night:0};

  function update(dt,camera,audio){
    clock+=dt;hour=(hour+dt*timeFlow)%24;
    const p=PRESETS[weather],k=1-Math.exp(-dt*.85);
    cover+=(p[0]-cover)*k;wind+=(p[1]-wind)*k;wet+=(p[2]-wet)*k;dim+=(p[3]-dim)*k;
    let j=palette.findIndex(row=>row.h>hour);if(j<1)j=palette.length-1;
    const a=palette[j-1],b=palette[j],t=(hour-a.h)/(b.h-a.h);
    const number=key=>T.MathUtils.lerp(a[key],b[key],t);
    const color=(key,out)=>out.copy(a[key]).lerp(b[key],t);
    for(const [key,src] of Object.entries(colors))color(src,U[key].value).multiplyScalar(1-.55*dim);
    const dusk=Math.exp(-Math.pow((hour-19.15)/1.4,2));
    U.sky_upper.value.lerp(tmp.set('#45478b'),dusk*.77);U.sky_mid.value.lerp(tmp.set('#9b8bb5'),dusk*.72);
    U.cloud_shadow_col.value.lerp(tmp.set('#706fa0'),dusk*.73);
    const sunE=number('sun_e');
    distant.uniforms.lightTint.value.setRGB(.26+.90*sunE,.33+.81*sunE,.53+.69*sunE).multiplyScalar(1-.42*dim);
    distant.uniforms.air.value.copy(U.sky_horizon.value);
    for(const [key,src] of Object.entries({sun_alpha:'sun_a',moon_alpha:'moon',stars_strength:'stars',nebula_strength:'nebula',sun_rays_strength:'rays'}))U[key].value=number(src);
    const angle=(hour-6)/12*Math.PI;
    U.sun_dir.value.set(Math.cos(angle)*.39,Math.sin(angle)*.65+.26,-.86).normalize();
    U.moon_dir.value.set(-.78,.32,-.48).normalize();
    U.TIME.value=clock;U.cloud_cover.value=cover;drift+=dt*wind;U.cloud_drift.value.set(drift*.0028,drift*.0011);U.cloud_morph.value=clock*.11;
    flash*=Math.exp(-dt*5);if(weather===4&&clock>stormAt){flash=.85;stormAt=clock+6+Math.random()*8;audio?.play('thunder')}
    U.lightning_flash.value=flash;dome.position.copy(camera.position);
    color('fog_col',scene.fog.color);scene.fog.density=.012+dim*.015;
    color('amb_col',hemi.color).lerp(tmp.set(0xc0ddff),.58);hemi.intensity=1.18+sunE*.52;
    color('sun_col',sun.color);sun.intensity=(.92+sunE*1.55)*(1-.72*dim)+flash*1.2;
    sun.color.lerp(tmp.set('#ffdfab'),dusk*.78);
    const night=number('moon');
    sun.position.set(T.MathUtils.lerp(-5.2+Math.cos(angle)*3.8,-5.5,night),T.MathUtils.lerp(4.4+Math.max(0,Math.sin(angle))*3.8,5.6,night),T.MathUtils.lerp(2.6-Math.sin(angle)*1.4,2.8,night));
    sun.intensity*=1.55;
    rim.intensity=1.85+night*.75;softbox.intensity=.65+sunE*.52;
    for(const {c,a,distance} of banks){c.position.x=Math.cos(a+drift*.0015)*distance;c.position.z=Math.sin(a+drift*.0015)*distance;color('cloud_lit',c.material.color).lerp(U.cloud_shadow_col.value,.15+dim*.27)}
    rain.visible=wet>.08;
    if(rain.visible){
      geo.setDrawRange(0,2*Math.floor(drops*wet));
      seeds.forEach(([x,y,z],i)=>{const h=((y-clock*7.4)%11+11)%11-2;coords.set([x+h*.14,h,z,x+(h+.29)*.14,h+.29,z],i*6)});
      geo.attributes.position.needsUpdate=true;
    }
    Object.assign(state,{wind,weather,hour,flash,wet,night});
    return state;
  }
  return {
    update,state,sun,
    setHour(h){hour=((h%24)+24)%24},
    setTimeFlow(v){timeFlow=v},
    setWeather(i){weather=Math.max(0,Math.min(PRESETS.length-1,i))},
    get hour(){return hour},get weather(){return weather}
  };
}
