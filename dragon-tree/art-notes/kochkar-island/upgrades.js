import * as T from 'three';

const UPG_KEY='toysberry.kochkar.upgrades.v1';

export const UPGRADE_DEFS=[
  {
    id:'island',
    icon:'🏝️',
    title:'Расширение острова',
    levels:[
      {name:'Восточная терраса',cost:12,desc:'Парящая скала с друидским мостиком и фонарями'},
      {name:'Западный кристальный утёс',cost:24,desc:'Вторая парящая терраса с лианами и рунами'},
      {name:'Великий архипелаг',cost:42,desc:'Расширение плато, северный балкон и водопад'}
    ]
  },
  {
    id:'tree',
    icon:'🌳',
    title:'Сердце Древа',
    levels:[
      {name:'Живые руны коры',cost:10,desc:'Древо растёт, вокруг кроны парят 3 кристалла'},
      {name:'Цветущая крона',cost:22,desc:'Светящиеся бутоны-фонарики и усиленная аура'},
      {name:'Великое Древо Жизни',cost:38,desc:'Золотой венец друидов и 6 духовных кристаллов'}
    ]
  },
  {
    id:'nest',
    icon:'🛏️',
    title:'Гнездо отдыха',
    levels:[
      {name:'Мшистая лежанка',cost:10,desc:'Уютный венок ветвей и мягкого мха для сна'},
      {name:'Тёплый очаг камней',cost:20,desc:'Тлеющие янтарные камни греют больное крыло'},
      {name:'Кристальный шатёр',cost:36,desc:'Арка из живых лиан и аметистовых кристаллов'}
    ]
  },
  {
    id:'feast',
    icon:'🫐',
    title:'Поляна ягод и огня',
    levels:[
      {name:'Ягодные кусты',cost:10,desc:'Волшебные кусты с сияющими лесными ягодами'},
      {name:'Чаша изобилия',cost:20,desc:'Каменная чаша с ягодами и тёплыми фонариками'},
      {name:'Алтарь Пламени',cost:36,desc:'Древняя жаровня с живым огнём и обелисками'}
    ]
  }
];

const TIER_NAMES=[
  'Малый островок',
  'Оживающая роща',
  'Друидская обитель',
  'Цветущее святилище',
  'Великий остров Древа'
];

function loadLevels(){
  try{
    const raw=JSON.parse(localStorage.getItem(UPG_KEY)||'{}');
    return {
      island:Math.min(3,Math.max(0,Number(raw.island)||0)),
      tree:Math.min(3,Math.max(0,Number(raw.tree)||0)),
      nest:Math.min(3,Math.max(0,Number(raw.nest)||0)),
      feast:Math.min(3,Math.max(0,Number(raw.feast)||0))
    };
  }catch{return {island:0,tree:0,nest:0,feast:0}}
}

function saveLevels(lv){
  try{localStorage.setItem(UPG_KEY,JSON.stringify(lv))}catch{}
}

function makeGlowTex(c0,c1){
  const c=document.createElement('canvas');c.width=c.height=64;
  const x=c.getContext('2d'),g=x.createRadialGradient(32,32,2,32,32,30);
  g.addColorStop(0,c0);g.addColorStop(.45,c1);g.addColorStop(1,'rgba(0,0,0,0)');
  x.fillStyle=g;x.fillRect(0,0,64,64);
  return new T.CanvasTexture(c);
}

export function createUpgrades(ctx){
  const {scene,plateau,tree,treePos,surface,rockProto,islandProto,pulseHeart,voice,games,tweakStats}=ctx;
  const levels=loadLevels();
  const root=new T.Group();root.name='IslandUpgradesRoot';scene.add(root);

  // Give brand-new players a generous starter Spark gift (36 Sparks) so upgrades can be enjoyed right away!
  const prog=games.progress();
  const totalStart=levels.island+levels.tree+levels.nest+levels.feast;
  if(totalStart===0&&prog.sparks<36&&!localStorage.getItem('toysberry.kochkar.gift.v1')){
    games.award(36-prog.sparks,0,true);
    try{localStorage.setItem('toysberry.kochkar.gift.v1','1')}catch{}
  }

  // Shared lightweight stylized Druid materials
  const barkMat=new T.MeshStandardMaterial({color:0x4b3324,roughness:.92});
  const mossMat=new T.MeshStandardMaterial({color:0x3f7a44,roughness:.95});
  const stoneMat=new T.MeshStandardMaterial({color:0x57616d,roughness:.9});
  const goldMat=new T.MeshStandardMaterial({color:0xe5b85c,roughness:.35,metalness:.55});
  const emMat=new T.MeshStandardMaterial({color:0x4ee8a8,emissive:0x1fa870,emissiveIntensity:1.05,roughness:.2,metalness:.15});
  const amMat=new T.MeshStandardMaterial({color:0xc980ff,emissive:0x7e34cc,emissiveIntensity:.95,roughness:.22,metalness:.15});
  const ambMat=new T.MeshStandardMaterial({color:0xffb84d,emissive:0xff7b1c,emissiveIntensity:1.25,roughness:.25});
  const berryMat=new T.MeshStandardMaterial({color:0xe83062,emissive:0x7a1230,emissiveIntensity:.65,roughness:.35});
  const waterMat=new T.MeshBasicMaterial({color:0xaee6ff,transparent:true,opacity:.68,side:T.DoubleSide,depthWrite:false});

  const emGlow=makeGlowTex('rgba(210,255,235,1)','rgba(72,238,168,.45)');
  const ambGlow=makeGlowTex('rgba(255,244,200,1)','rgba(255,152,48,.48)');

  // Per-zone dynamic containers & animated references
  const zoneGroups={island:new T.Group(),tree:new T.Group(),nest:new T.Group(),feast:new T.Group()};
  Object.values(zoneGroups).forEach(g=>root.add(g));
  const orbiters=[];
  const flames=[];
  const popIns=[];
  const baseTreeScale=tree.scale.x;
  const basePlateauScale=plateau.scale.x;
  let targetTreeMul=1,curTreeMul=1;
  let targetPlateauMul=1,curPlateauMul=1;

  function clearGroup(g){
    while(g.children.length)g.remove(g.children[0]);
  }

  function makeCrystal(mat,radius=.16,height=.48,glowTex=emGlow,glowColor=0x5ef5b8){
    const grp=new T.Group();
    const m=new T.Mesh(new T.OctahedronGeometry(radius,0),mat);
    m.scale.set(1,height/(radius*2),1);
    const sp=new T.Sprite(new T.SpriteMaterial({map:glowTex,color:glowColor,transparent:true,blending:T.AdditiveBlending,depthWrite:false,opacity:.72}));
    sp.scale.setScalar(radius*4.4);
    grp.add(m,sp);
    return grp;
  }

  function makeBridge(fromVec,toVec){
    const grp=new T.Group();
    const dir=toVec.clone().sub(fromVec);
    const len=dir.length();
    const angle=Math.atan2(dir.x,dir.z);
    const steps=Math.max(5,Math.round(len*2.8));
    for(let i=0;i<=steps;i++){
      const t=i/steps;
      const p=fromVec.clone().lerp(toVec,t);
      p.y+=Math.sin(Math.PI*t)*.24;
      const plank=new T.Mesh(new T.BoxGeometry(.76,.07,.24),barkMat);
      plank.position.copy(p);plank.rotation.y=angle;
      plank.castShadow=plank.receiveShadow=true;
      grp.add(plank);
    }
    // Side rope/vine rails & 2 warm druid lantern posts
    for(const side of [-1,1]){
      const post=new T.Mesh(new T.CylinderGeometry(.04,.055,.65,6),barkMat);
      const mid=fromVec.clone().lerp(toVec,.5);
      post.position.set(mid.x+Math.cos(angle)*side*.42,mid.y+.42,mid.z-Math.sin(angle)*side*.42);
      const orb=makeCrystal(ambMat,.08,.18,ambGlow,0xffbe55);
      orb.position.set(post.position.x,post.position.y+.36,post.position.z);
      grp.add(post,orb);
    }
    return grp;
  }

  function makeTerrace(x,y,z,scale,rotY,withWaterfall=false){
    const g=new T.Group();
    g.position.set(x,y,z);g.rotation.y=rotY;
    const base=islandProto.clone(true);
    base.scale.multiplyScalar(scale);
    base.traverse(n=>{if(n.isMesh){n.castShadow=false;n.receiveShadow=true;}});
    g.add(base);
    // Glowing emerald Druid crystal spire perched on the sculpted rock terrace
    const spire=makeCrystal(emMat,.18,.68,emGlow,0x58f2b8);
    spire.position.set(0,.42,0);g.add(spire);
    orbiters.push({mesh:spire,mode:'bob',baseY:.42,phase:x+z,speed:2.1});
    if(withWaterfall){
      const fall=new T.Mesh(new T.PlaneGeometry(.46,5.2),waterMat);
      fall.position.set(0,-2.65,1.15);
      g.add(fall);
    }
    return g;
  }

  function rebuildZone(id,animatePop=false){
    const lv=levels[id];
    const g=zoneGroups[id];
    clearGroup(g);
    // Clean stale animated refs for this zone
    for(let i=orbiters.length-1;i>=0;i--)if(orbiters[i].zone===id)orbiters.splice(i,1);
    for(let i=flames.length-1;i>=0;i--)if(flames[i].zone===id)flames.splice(i,1);

    if(id==='island'){
      targetPlateauMul=lv>=3?1.13:lv===2?1.06:lv===1?1.03:1.0;
      if(lv>=1){
        // Eastern satellite terrace + wooden Druid bridge
        const east=makeTerrace(6.15,-.35,1.15,.30,.4,false);
        const bridgeE=makeBridge(new T.Vector3(3.65,surface(3.4,.85),0.85),new T.Vector3(5.05,-.22,1.05));
        g.add(east,bridgeE);
      }
      if(lv>=2){
        // Western crystal cliff terrace + curved walkway
        const west=makeTerrace(-6.15,-.18,-1.55,.28,2.1,false);
        const bridgeW=makeBridge(new T.Vector3(-3.55,surface(-3.2,-.95),-1.05),new T.Vector3(-5.05,-.05,-1.40));
        g.add(west,bridgeW);
      }
      if(lv>=3){
        // Grand northern sanctuary balcony with cascading waterfall + 4 floating boundary rune crystals!
        const north=makeTerrace(.45,.28,-5.75,.34,3.1,true);
        const bridgeN=makeBridge(new T.Vector3(.25,surface(.2,-3.0),-3.05),new T.Vector3(.40,.35,-4.45));
        g.add(north,bridgeN);
        for(let i=0;i<4;i++){
          const a=i*Math.PI/2+.55;
          const r=4.65;
          const cry=makeCrystal(i%2?ambMat:emMat,.15,.46,i%2?ambGlow:emGlow,i%2?0xffc864:0x58f2b8);
          cry.position.set(Math.cos(a)*r,.95,Math.sin(a)*r);
          g.add(cry);
          orbiters.push({zone:id,mesh:cry,mode:'bob',baseY:.95,phase:i*1.5,speed:1.9});
        }
      }
    }

    if(id==='tree'){
      targetTreeMul=1+lv*.085; // Up to 1.255x grander Ancient Heart Tree!
      const tx=treePos.x,tz=treePos.y,ty=surface(tx,tz);
      if(lv>=1){
        const n=lv>=3?6:3;
        for(let i=0;i<n;i++){
          const c=makeCrystal(i%2?emMat:ambMat,.13,.38,i%2?emGlow:ambGlow,i%2?0x66f5be:0xffc660);
          g.add(c);
          orbiters.push({zone:id,mesh:c,mode:'orbit',cx:tx,cy:ty+2.35+lv*.22,cz:tz,r:1.35+lv*.16,angle:(i/n)*Math.PI*2,speed:.65+(i%2)*.18});
        }
      }
      if(lv>=2){
        // Luminous hanging druid crystal lanterns around the canopy
        for(let i=0;i<5;i++){
          const a=(i/5)*Math.PI*2+.4,r=1.08;
          const lan=makeCrystal(ambMat,.09,.24,ambGlow,0xffbe55);
          lan.position.set(tx+Math.cos(a)*r,ty+2.15+(i%2)*.35,tz+Math.sin(a)*r);
          g.add(lan);
          orbiters.push({zone:id,mesh:lan,mode:'bob',baseY:lan.position.y,phase:i*1.3,speed:2.4});
        }
      }
      if(lv>=3){
        // Radiant spinning Druid Halo Crown above the Heart Tree canopy!
        const crown=new T.Mesh(
          new T.TorusGeometry(1.18,.045,10,36),
          new T.MeshStandardMaterial({color:0xffe49e,emissive:0xffa938,emissiveIntensity:1.15,metalness:.65,roughness:.25})
        );
        crown.rotation.x=Math.PI/2;
        crown.position.set(tx,ty+3.85,tz);
        g.add(crown);
        orbiters.push({zone:id,mesh:crown,mode:'spin',baseY:ty+3.85,phase:0,speed:1.1});
      }
    }

    if(id==='nest'){
      // Cozy resting sanctuary tucked safely at (+1.95, -0.35) away from Kochkar's walk stops
      const nx=2.05,nz=-.15,ny=surface(nx,nz);
      if(lv>=1){
        const ring=new T.Mesh(new T.TorusGeometry(.78,.15,8,20),barkMat);
        ring.rotation.x=Math.PI/2;ring.position.set(nx,ny+.08,nz);
        const bed=new T.Mesh(new T.CylinderGeometry(.72,.76,.10,16),mossMat);
        bed.position.set(nx,ny+.05,nz);
        g.add(ring,bed);
      }
      if(lv>=2){
        // Warm glowing ember hearthstones circling the mossy nest
        for(let i=0;i<6;i++){
          const a=(i/6)*Math.PI*2;
          const st=new T.Mesh(new T.DodecahedronGeometry(.14,0),stoneMat);
          st.position.set(nx+Math.cos(a)*.92,ny+.09,nz+Math.sin(a)*.92);
          const gem=new T.Mesh(new T.OctahedronGeometry(.065,0),ambMat);
          gem.position.set(st.position.x,ny+.22,st.position.z);
          g.add(st,gem);
        }
      }
      if(lv>=3){
        // 3 arching Druid amethyst crystal pillars creating a royal sleeping shrine!
        for(let i=0;i<3;i++){
          const a=(i/3)*Math.PI*2+.5;
          const px=nx+Math.cos(a)*1.02,pz=nz+Math.sin(a)*1.02;
          const pillar=new T.Mesh(new T.CylinderGeometry(.06,.11,1.15,6),barkMat);
          pillar.position.set(px,ny+.56,pz);
          pillar.rotation.z=Math.cos(a)*.22;pillar.rotation.x=-Math.sin(a)*.22;
          const cry=makeCrystal(amMat,.13,.36,emGlow,0xd48cff);
          cry.position.set(px-Math.cos(a)*.12,ny+1.22,pz-Math.sin(a)*.12);
          g.add(pillar,cry);
          orbiters.push({zone:id,mesh:cry,mode:'bob',baseY:ny+1.22,phase:i*2.1,speed:2.0});
        }
      }
    }

    if(id==='feast'){
      // Sunlit Feast & Dragonfire Altar at (-1.55, +1.55) safely outside walk circuit
      const fx=-1.52,fz=1.52,fy=surface(fx,fz);
      if(lv>=1){
        for(let i=0;i<3;i++){
          const a=i*2.1+.4,bx=fx+Math.cos(a)*.46,bz=fz+Math.sin(a)*.46;
          const bush=new T.Mesh(new T.DodecahedronGeometry(.26,1),mossMat);
          bush.position.set(bx,fy+.18,bz);bush.scale.set(1.1,.85,1.1);
          g.add(bush);
          for(let b=0;b<4;b++){
            const br=new T.Mesh(new T.SphereGeometry(.055,8,6),berryMat);
            br.position.set(bx+Math.cos(b*1.6)*.18,fy+.28+(b%2)*.08,bz+Math.sin(b*1.6)*.18);
            g.add(br);
          }
        }
      }
      if(lv>=2){
        // Carved stone Druid feast bowl overflowing with luminous berries
        const ped=new T.Mesh(new T.CylinderGeometry(.32,.42,.26,8),stoneMat);
        ped.position.set(fx,fy+.13,fz);
        const rim=new T.Mesh(new T.TorusGeometry(.34,.065,8,18),goldMat);
        rim.rotation.x=Math.PI/2;rim.position.set(fx,fy+.28,fz);
        g.add(ped,rim);
        for(let b=0;b<7;b++){
          const br=new T.Mesh(new T.SphereGeometry(.072,10,8),berryMat);
          br.position.set(fx+Math.cos(b*2.3)*.15,fy+.31+(b%2)*.07,fz+Math.sin(b*2.3)*.15);
          g.add(br);
        }
      }
      if(lv>=3){
        // Living Dragonfire Brazier & twin crystal obelisks!
        const brazier=new T.Mesh(new T.CylinderGeometry(.26,.18,.52,8),stoneMat);
        brazier.position.set(fx+.82,fy+.26,fz-.25);
        const fireCore=makeCrystal(ambMat,.14,.36,ambGlow,0xff8e2c);
        fireCore.position.set(fx+.82,fy+.72,fz-.25);
        g.add(brazier,fireCore);
        flames.push({zone:id,mesh:fireCore,baseY:fy+.72});
        for(const s of [-1,1]){
          const ob=new T.Mesh(new T.ConeGeometry(.12,.88,5),stoneMat);
          ob.position.set(fx+.82+s*.45,fy+.44,fz-.25-s*.18);
          const tip=makeCrystal(emMat,.09,.24,emGlow,0x58f2b8);
          tip.position.set(ob.position.x,fy+.96,ob.position.z);
          g.add(ob,tip);
          orbiters.push({zone:id,mesh:tip,mode:'bob',baseY:fy+.96,phase:s*2,speed:2.2});
        }
      }
    }

    if(animatePop&&g.children.length){
      g.scale.setScalar(.01);
      popIns.push({group:g,t:0});
    }
  }

  // Initial build of any saved upgrades
  for(const def of UPGRADE_DEFS)rebuildZone(def.id,false);
  curTreeMul=targetTreeMul;tree.scale.setScalar(baseTreeScale*curTreeMul);
  curPlateauMul=targetPlateauMul;plateau.scale.setScalar(basePlateauScale*curPlateauMul);

  // UI Wiring for #upgrade-sheet
  const upgBtn=document.querySelector('#upg-btn');
  const upgSheet=document.querySelector('#upgrade-sheet');
  const closeUpg=document.querySelector('#close-upg');
  const upgList=document.querySelector('#upg-list');
  const upgSparks=document.querySelector('#upg-sparks');
  const upgTier=document.querySelector('#upg-tier');
  const stUpgBtn=document.querySelector('#st-upg-btn');

  function totalLevel(){return levels.island+levels.tree+levels.nest+levels.feast}
  function tierName(){return TIER_NAMES[Math.min(TIER_NAMES.length-1,Math.floor(totalLevel()/3))]}

  function buy(id){
    const def=UPGRADE_DEFS.find(d=>d.id===id);
    if(!def||levels[id]>=3)return;
    const next=def.levels[levels[id]];
    const p=games.progress();
    if(p.sparks<next.cost)return;
    voice.start();
    // Spend sparks cleanly
    p.sparks-=next.cost;
    games.award(0,18,false); // saves progress + grants Bond XP!
    levels[id]++;
    saveLevels(levels);
    rebuildZone(id,true);
    voice.play('win');
    pulseHeart.boost(1.45);
    tweakStats?.({mood:14,health:8,flame:12});
    // Celebratory 3D burst at upgraded zone!
    const fxPos=id==='tree'
      ?pulseHeart.worldPos(new T.Vector3())
      :id==='nest'?new T.Vector3(2.05,surface(2.05,-.15)+.8,-.15)
      :id==='feast'?new T.Vector3(-1.52,surface(-1.52,1.52)+.8,1.52)
      :new T.Vector3(0,1.2,0);
    games.burst(fxPos,0x6cf5c2,26,3.2,1.2);
    games.shockwave(fxPos,0xffd47a,8.5,false);
    renderUI();
  }

  function renderUI(){
    if(!upgList)return;
    const sparks=games.progress().sparks;
    if(upgSparks)upgSparks.textContent='✦ '+sparks;
    if(upgTier)upgTier.textContent=`${tierName()} · Улучшено ${totalLevel()} / 12`;
    upgList.innerHTML='';
    for(const def of UPGRADE_DEFS){
      const lv=levels[def.id];
      const next=lv<3?def.levels[lv]:null;
      const canBuy=Boolean(next&&sparks>=next.cost);
      const pips=[0,1,2].map(i=>`<span class="up-pip${i<lv?' on':''}">◆</span>`).join('');
      const card=document.createElement('article');
      card.className='upg-card';
      card.innerHTML=`
        <div class="upg-top">
          <div class="upg-ico">${def.icon}</div>
          <div class="upg-copy">
            <div class="upg-head"><h3>${def.title}</h3><span class="up-pips">${pips}</span></div>
            <p class="upg-desc">${next?`<b>${next.name}:</b> ${next.desc}`:'Максимальный уровень — зона сияет во всей красе!'}</p>
          </div>
        </div>
        <div class="upg-foot">
          <span class="upg-lv">Уровень ${lv} / 3</span>
          <button type="button" class="upg-buy" ${!next||!canBuy?'disabled':''}>
            ${next?`Улучшить · ✦ ${next.cost}`:'Максимум ✦'}
          </button>
        </div>`;
      const btn=card.querySelector('.upg-buy');
      if(btn&&next)btn.onclick=()=>buy(def.id);
      upgList.append(card);
    }
  }

  if(upgBtn&&upgSheet){
    upgBtn.onclick=()=>{voice.start();renderUI();upgSheet.hidden=false};
    upgSheet.addEventListener('click',e=>{if(e.target===upgSheet)upgSheet.hidden=true});
  }
  if(closeUpg&&upgSheet)closeUpg.onclick=()=>{upgSheet.hidden=true};
  if(stUpgBtn&&upgSheet){
    stUpgBtn.onclick=()=>{
      const ss=document.querySelector('#stats-sheet');if(ss)ss.hidden=true;
      renderUI();upgSheet.hidden=false;
    };
  }

  function update(dt,t){
    // Smooth plateau & Heart-Tree growth transitions!
    if(Math.abs(targetTreeMul-curTreeMul)>.0005){
      curTreeMul+=(targetTreeMul-curTreeMul)*(1-Math.exp(-dt*4));
      tree.scale.setScalar(baseTreeScale*curTreeMul);
    }
    if(Math.abs(targetPlateauMul-curPlateauMul)>.0005){
      curPlateauMul+=(targetPlateauMul-curPlateauMul)*(1-Math.exp(-dt*3.5));
      plateau.scale.setScalar(basePlateauScale*curPlateauMul);
    }
    // Spring pop-in animation for newly built upgrades
    for(let i=popIns.length-1;i>=0;i--){
      const p=popIns[i];p.t+=dt*2.4;
      const u=Math.min(1,p.t);
      const elastic=u>=1?1:1-Math.pow(1-u,3)*Math.cos(u*Math.PI*2.2);
      p.group.scale.setScalar(Math.max(.01,elastic));
      if(u>=1)popIns.splice(i,1);
    }
    // Animate orbiting crystals, floating lanterns & spinning Druid crown
    for(const o of orbiters){
      if(o.mode==='orbit'){
        o.angle+=dt*o.speed;
        o.mesh.position.set(o.cx+Math.cos(o.angle)*o.r,o.cy+Math.sin(t*2.2+o.angle)*.16,o.cz+Math.sin(o.angle)*o.r);
        o.mesh.rotation.y+=dt*1.8;
      }else if(o.mode==='bob'){
        o.mesh.position.y=o.baseY+Math.sin(t*o.speed+o.phase)*.09;
        o.mesh.rotation.y+=dt*1.2;
      }else if(o.mode==='spin'){
        o.mesh.rotation.z+=dt*o.speed;
        o.mesh.position.y=o.baseY+Math.sin(t*1.6)*.06;
      }
    }
    for(const f of flames){
      const s=.92+.18*Math.sin(t*11+f.baseY)+.08*Math.cos(t*19);
      f.mesh.scale.set(s,s*1.15,s);
      f.mesh.rotation.y+=dt*3.2;
    }
  }

  function appendCards(container,onAfterBuy){
    const sparks=games.progress().sparks;
    for(const def of UPGRADE_DEFS){
      if(def.id==='island'||def.id==='tree')continue;
      const lv=levels[def.id];
      const next=lv<3?def.levels[lv]:null;
      const canBuy=Boolean(next&&sparks>=next.cost);
      const pips=[0,1,2].map(i=>`<span class="up-pip${i<lv?' on':''}">◆</span>`).join('');
      const card=document.createElement('article');
      card.className='upg-card';
      card.innerHTML=`
        <div class="upg-top">
          <div class="upg-ico">${def.icon}</div>
          <div class="upg-copy">
            <div class="upg-head"><h3>${def.title}</h3><span class="up-pips">${pips}</span></div>
            <p class="upg-desc">${next?`<b>${next.name}:</b> ${next.desc}`:'Максимальный уровень — зона сияет во всей красе!'}</p>
          </div>
        </div>
        <div class="upg-foot">
          <span class="upg-lv">Уровень ${lv} / 3</span>
          <button type="button" class="upg-buy" ${!next||!canBuy?'disabled':''}>
            ${next?`Улучшить · ✦ ${next.cost}`:'Максимум ✦'}
          </button>
        </div>`;
      const btn=card.querySelector('.upg-buy');
      if(btn&&next)btn.onclick=()=>{buy(def.id);onAfterBuy?.()};
      container.append(card);
    }
  }

  return {
    update,
    renderUI,
    appendCards,
    buy,
    levels:()=>({...levels}),
    bonuses:()=>({
      sleepBonus:1+levels.nest*.30,
      feedBonus:1+levels.feast*.25,
      flameBonus:1+levels.tree*.30
    })
  };
}
