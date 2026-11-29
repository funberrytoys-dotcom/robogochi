import * as T from 'three';

const STORE_KEY='toysberry.kochkar.v1';
const RUNE_DEFS=[
  {id:0,name:'Янтарь',color:0xffb247,hex:'#ffb247',note:0},
  {id:1,name:'Изумруд',color:0x4ce699,hex:'#4ce699',note:2},
  {id:2,name:'Сапфир',color:0x58c7ff,hex:'#58c7ff',note:4},
  {id:3,name:'Аметист',color:0xd884ff,hex:'#d884ff',note:5}
];
const BOND_TITLES=[
  'Присматривается',
  'Любопытствует',
  'Доверяет тебе',
  'Друг рощи',
  'Хранитель Сердца',
  'Огненный союзник'
];

function makeGlowTex(inner,mid,outer){
  const c=document.createElement('canvas');c.width=c.height=128;
  const x=c.getContext('2d'),g=x.createRadialGradient(64,64,4,64,64,62);
  g.addColorStop(0,inner);g.addColorStop(.38,mid);g.addColorStop(1,outer);
  x.fillStyle=g;x.fillRect(0,0,128,128);
  return new T.CanvasTexture(c);
}

function loadProgress(){
  try{
    const raw=JSON.parse(localStorage.getItem(STORE_KEY)||'{}');
    return {
      sparks:Number(raw.sparks)||0,
      bond:Number(raw.bond)||0,
      best:{
        fire:Number(raw.best?.fire)||0,
        forage:Number(raw.best?.forage)||0,
        echo:Number(raw.best?.echo)||0
      }
    };
  }catch{return {sparks:0,bond:0,best:{fire:0,forage:0,echo:0}}}
}

function saveProgress(p){
  try{localStorage.setItem(STORE_KEY,JSON.stringify(p))}catch{}
}

export function createMiniGames(ctx){
  const {scene,camera,canvas,surface,carrier,pulseHeart,voice,getMuzzlePos,onAimAndFire,onEatBerry,onCelebrate,onStateChange,data}=ctx;
  const progress=loadProgress();
  const root=new T.Group();root.name='MiniGamesRoot';scene.add(root);
  const fxRoot=new T.Group();fxRoot.name='IslandFXRoot';scene.add(fxRoot);

  // Shared procedural glow textures
  const fireTex=makeGlowTex('rgba(255,250,210,1)','rgba(255,130,36,.72)','rgba(255,48,12,0)');
  const goldTex=makeGlowTex('rgba(255,248,205,1)','rgba(255,196,86,.62)','rgba(255,140,36,0)');
  const softTex=makeGlowTex('rgba(255,255,255,1)','rgba(255,255,255,.45)','rgba(255,255,255,0)');

  // Arcadia Effects 2.0 Flipbook Atlases (base64 WebP baked into standalone data)
  const texLoader=new T.TextureLoader();
  function makeAtlasBase(key){
    if(!data||!data[key])return null;
    const t=texLoader.load('data:image/webp;base64,'+data[key]);
    t.colorSpace=T.SRGBColorSpace;
    t.wrapS=t.wrapT=T.ClampToEdgeWrapping;
    t.generateMipmaps=false;
    t.minFilter=T.LinearFilter;
    t.magFilter=T.LinearFilter;
    return t;
  }
  const atlasFireball=makeAtlasBase('fx-fireball');
  const atlasBurst=makeAtlasBase('fx-fireburst');
  const atlasFlame=makeAtlasBase('fx-flamethrower');

  function cloneFlipTex(base,cols,rows){
    if(!base)return null;
    const t=base.clone();
    t.image=base.image;
    t.needsUpdate=true;
    t.repeat.set(1/cols,1/rows);
    t.offset.set(0,1-1/rows);
    return t;
  }
  function setFlipFrame(tex,idx,cols,rows){
    if(!tex)return;
    const c=idx%cols,r=Math.floor(idx/cols)%rows;
    tex.offset.set(c/cols,1-(r+1)/rows);
  }

  // Crossed-ribbon geometry for 3D volumetric flamethrower jet (z=0 at muzzle, z=+1 at flame tip)
  const flameRibbonGeo=(()=>{
    const g=new T.PlaneGeometry(1,1);
    g.translate(.5,0,0);
    g.rotateY(-Math.PI/2);
    return g;
  })();

  // Transient 3D particles, rings, flipbook bursts, flame streams & projectiles
  const sparks=[];
  const rings=[];
  const flipBursts=[];
  const flameStreams=[];
  const projectiles=[];
  const sparkGeo=new T.OctahedronGeometry(.055,0);
  const ringGeo=new T.RingGeometry(.16,.24,32);
  const _pA=new T.Vector3(),_pB=new T.Vector3(),_dirV=new T.Vector3(),_lookV=new T.Vector3();

  // Dynamic point light for active fireballs / explosions
  const flashLight=new T.PointLight(0xff8e36,0,8.5,1.8);
  flashLight.position.set(0,2,0);fxRoot.add(flashLight);
  let flashPower=0;

  function triggerFlash(pos,color=0xff8e36,power=3.2){
    flashLight.position.copy(pos);
    flashLight.color.setHex(color);
    flashPower=Math.max(flashPower,power);
  }

  function burst(pos,color=0xffb84d,count=18,speed=2.4,scale=1){
    const mat=new T.MeshBasicMaterial({color,transparent:true,opacity:1,blending:T.AdditiveBlending,depthWrite:false});
    for(let i=0;i<count;i++){
      const m=new T.Mesh(sparkGeo,mat.clone());
      m.position.copy(pos);
      const a=Math.random()*Math.PI*2,el=(Math.random()-.25)*Math.PI*.85,sp=speed*(.45+Math.random()*.85);
      const v=new T.Vector3(Math.cos(a)*Math.cos(el)*sp,Math.sin(el)*sp+.9,Math.sin(a)*Math.cos(el)*sp);
      const s=scale*(.55+Math.random()*.9);
      m.scale.setScalar(s);
      fxRoot.add(m);
      sparks.push({mesh:m,vel:v,life:0,max:.48+Math.random()*.42,scale:s,grav:3.4});
    }
  }

  function shockwave(pos,color=0xffc864,maxScale=6.5,flat=false){
    const mat=new T.MeshBasicMaterial({color,transparent:true,opacity:.9,side:T.DoubleSide,blending:T.AdditiveBlending,depthWrite:false});
    const m=new T.Mesh(ringGeo,mat);
    m.position.copy(pos);
    if(flat)m.rotation.x=-Math.PI/2;
    else m.lookAt(camera.position);
    fxRoot.add(m);
    rings.push({mesh:m,life:0,max:.52,maxScale,flat});
  }

  function spawnFireBurst(pos,scale=2.55){
    if(!atlasBurst)return;
    const tex=cloneFlipTex(atlasBurst,4,4);
    const mat=new T.SpriteMaterial({map:tex,transparent:true,depthWrite:false,opacity:1});
    const sp=new T.Sprite(mat);
    sp.position.copy(pos);
    sp.scale.set(scale,scale,1);
    fxRoot.add(sp);
    flipBursts.push({sprite:sp,tex,mat,cols:4,rows:4,frames:16,life:0,dur:.64,scale});
  }

  function startFlameBreath(getPose,duration=1.65,scaleK=1.0){
    const group=new T.Group();
    const len=4.25*scaleK,wid=1.95*scaleK;
    const texA=cloneFlipTex(atlasFlame,4,3);
    const texB=cloneFlipTex(atlasFlame,4,3);
    const mats=[];
    if(texA){
      const mainMat=new T.MeshBasicMaterial({map:texA,transparent:true,depthWrite:false,side:T.DoubleSide,opacity:.98});
      const coreMat=new T.MeshBasicMaterial({map:texB,color:0xffe6a8,transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,opacity:.78});
      mats.push(mainMat,coreMat);
      for(let i=0;i<3;i++){
        const m=new T.Mesh(flameRibbonGeo,mainMat);
        m.rotation.z=i*(Math.PI/3);
        m.scale.set(wid,wid,len);
        group.add(m);
      }
      for(let i=0;i<2;i++){
        const c=new T.Mesh(flameRibbonGeo,coreMat);
        c.rotation.z=i*(Math.PI/2)+Math.PI/4;
        c.scale.set(wid*.68,wid*.68,len*.92);
        group.add(c);
      }
    }
    const muzzleGlow=new T.Sprite(new T.SpriteMaterial({map:fireTex,color:0xffbe55,transparent:true,blending:T.AdditiveBlending,depthWrite:false,opacity:.95}));
    muzzleGlow.scale.setScalar(.95*scaleK);
    muzzleGlow.position.set(0,0,.18*scaleK);
    group.add(muzzleGlow);
    mats.push(muzzleGlow.material);

    const p0=getPose();
    group.position.copy(p0.origin);
    _lookV.copy(p0.origin).add(p0.dir);
    group.lookAt(_lookV);
    fxRoot.add(group);
    flameStreams.push({group,texA,texB,mats,getPose,life:0,dur:duration,scaleK,sparkT:0,len});
  }

  function launchFireball(fromPos,toPos,onHit,color=0xff8624){
    const group=new T.Group();group.position.copy(fromPos);
    let fbTex=null,fbSprite=null;
    if(atlasFireball){
      fbTex=cloneFlipTex(atlasFireball,4,3);
      fbSprite=new T.Sprite(new T.SpriteMaterial({map:fbTex,transparent:true,depthWrite:false,opacity:1}));
      fbSprite.scale.set(2.15,1.08,1);
      group.add(fbSprite);
      const glow=new T.Sprite(new T.SpriteMaterial({map:fireTex,color,transparent:true,blending:T.AdditiveBlending,depthWrite:false,opacity:.65}));
      glow.scale.setScalar(1.15);
      group.add(glow);
    }else{
      const core=new T.Mesh(new T.SphereGeometry(.12,14,10),new T.MeshBasicMaterial({color:0xfff3b8}));
      const halo=new T.Sprite(new T.SpriteMaterial({map:fireTex,color,transparent:true,blending:T.AdditiveBlending,depthWrite:false,opacity:.95}));
      halo.scale.setScalar(.82);
      group.add(core,halo);
    }
    fxRoot.add(group);
    triggerFlash(fromPos,0xff8b2c,4.0);
    const dist=fromPos.distanceTo(toPos);
    const duration=T.MathUtils.clamp(dist/7.8,.32,.58);
    projectiles.push({
      kind:'fireball',mesh:group,fbTex,fbSprite,from:fromPos.clone(),to:toPos.clone(),prev:fromPos.clone(),
      t:0,dur:duration,arc:.22+dist*.04,trail:0,
      onHit(){
        spawnFireBurst(toPos,2.95);
        onHit?.();
      }
    });
  }

  function launchBerryArc(fromPos,toPos,onArrive){
    const group=new T.Group();group.position.copy(fromPos);
    const bMat=new T.MeshStandardMaterial({color:0xe8335d,emissive:0x661028,emissiveIntensity:.6,roughness:.35});
    for(let i=0;i<5;i++){
      const s=new T.Mesh(new T.SphereGeometry(.065,10,8),bMat);
      s.position.set(Math.cos(i*1.3)*.07,(i%2)*.05,Math.sin(i*1.3)*.07);
      group.add(s);
    }
    const halo=new T.Sprite(new T.SpriteMaterial({map:goldTex,color:0xff7599,transparent:true,blending:T.AdditiveBlending,depthWrite:false,opacity:.85}));
    halo.scale.setScalar(.62);group.add(halo);
    fxRoot.add(group);
    projectiles.push({kind:'berry',mesh:group,from:fromPos.clone(),to:toPos.clone(),t:0,dur:.56,arc:1.35,trail:0,onHit:onArrive});
  }

  // Progression helpers
  function bondLevel(){return Math.min(BOND_TITLES.length,1+Math.floor(progress.bond/45))}
  function bondTitle(){return BOND_TITLES[bondLevel()-1]}

  const els={
    bondPill:document.querySelector('#bond-pill'),
    gamesBtn:document.querySelector('#games-btn'),
    sheet:document.querySelector('#games-sheet'),
    closeSheet:document.querySelector('#close-games'),
    hud:document.querySelector('#game-hud'),
    hudTitle:document.querySelector('#gh-title'),
    hudStat:document.querySelector('#gh-stat'),
    hudTimer:document.querySelector('#gh-timer'),
    hudSub:document.querySelector('#gh-sub'),
    hudExit:document.querySelector('#gh-exit'),
    runeBar:document.querySelector('#rune-bar'),
    resultCard:document.querySelector('#game-result'),
    resTitle:document.querySelector('#gr-title'),
    resScore:document.querySelector('#gr-score'),
    resReward:document.querySelector('#gr-reward'),
    resAgain:document.querySelector('#gr-again'),
    resDone:document.querySelector('#gr-done')
  };

  function renderProgressUI(){
    if(els.bondPill){
      els.bondPill.innerHTML=`<span class="bp-lvl">Ур. ${bondLevel()} · ${bondTitle()}</span><span class="bp-sparks" title="Искры Сердца">✦ ${progress.sparks}</span><span class="bp-more">▾</span>`;
    }
    document.querySelectorAll('[data-best]').forEach(el=>{
      const k=el.getAttribute('data-best');
      const v=progress.best[k]||0;
      el.textContent=v?`Рекорд: ${v}`:'Новый вызов';
    });
  }

  function award(sparksEarned=0,bondEarned=0,silent=false){
    progress.sparks+=Math.max(0,Math.round(sparksEarned));
    progress.bond+=Math.max(0,Math.round(bondEarned));
    saveProgress(progress);
    renderProgressUI();
    if(!silent&&sparksEarned>0&&els.bondPill){
      els.bondPill.classList.remove('pop');
      void els.bondPill.offsetWidth;
      els.bondPill.classList.add('pop');
    }
  }

  // Active mini-game state
  let active=null; // null | {type, ...}
  const hitTargets=[]; // array of invisible or visible hit meshes with userData.onHit
  const raycaster=new T.Raycaster();

  function clearGameObjects(){
    while(root.children.length){
      const ch=root.children.pop();
      ch.traverse(n=>{
        if(n.geometry&&n.geometry!==sparkGeo&&n.geometry!==ringGeo)n.geometry.dispose?.();
        if(n.material){
          if(Array.isArray(n.material))n.material.forEach(m=>m.dispose?.());
          else n.material.dispose?.();
        }
      });
    }
    hitTargets.length=0;
  }

  function hideAllGameUI(){
    if(els.hud)els.hud.hidden=true;
    if(els.runeBar)els.runeBar.hidden=true;
    if(els.resultCard)els.resultCard.hidden=true;
  }

  function stopGame(showPicker=false){
    const wasActive=Boolean(active);
    active=null;
    clearGameObjects();
    hideAllGameUI();
    if(els.sheet)els.sheet.hidden=!showPicker;
    if(wasActive&&onStateChange)onStateChange(null);
  }

  function finishGame(type,score,headline,sparksEarned,bondEarned,isWin=true){
    const prevBest=progress.best[type]||0;
    const isRecord=score>prevBest;
    if(isRecord)progress.best[type]=score;
    award(sparksEarned,bondEarned);
    if(isWin){
      voice.play('win');
      pulseHeart.boost(1.45);
      const hp=pulseHeart.worldPos(new T.Vector3());
      burst(hp,0xffcf6e,26,3.2,1.25);
      shockwave(hp,0xffd072,9,false);
      onCelebrate?.();
    }
    active={type,ended:true};
    clearGameObjects();
    if(els.hud)els.hud.hidden=true;
    if(els.runeBar)els.runeBar.hidden=true;
    if(els.resultCard){
      els.resTitle.textContent=headline;
      els.resScore.textContent=`Счёт: ${score}`+(isRecord?' · Новый рекорд!':'');
      els.resReward.textContent=`+${sparksEarned} ✦ Искр · +${bondEarned} Дружбы`;
      els.resAgain.onclick=()=>startGame(type);
      els.resultCard.hidden=false;
    }
  }

  // =========================================================================
  // GAME 1: FIRE TARGETS («Огненные мишени»)
  // =========================================================================
  function spawnLantern(g){
    const portrait=innerWidth<innerHeight;
    const bonus=Math.random()<.24;
    const angle=Math.random()*Math.PI*2;
    const radius=portrait?(1.65+Math.random()*.95):(2.15+Math.random()*1.45);
    const baseY=portrait?(1.45+Math.random()*1.65):(1.25+Math.random()*1.55);
    const group=new T.Group();
    const color=bonus?0xff4d6d:0xffbc49;
    const coreMat=new T.MeshStandardMaterial({
      color,emissive:bonus?0xff244c:0xff8c1a,emissiveIntensity:1.15,roughness:.22,metalness:.25
    });
    const core=new T.Mesh(new T.OctahedronGeometry(bonus?.21:.24,0),coreMat);
    const frame=new T.Mesh(
      new T.TorusGeometry(bonus?.31:.34,.024,8,24),
      new T.MeshStandardMaterial({color:0xffe2a8,emissive:color,emissiveIntensity:.55,metalness:.7,roughness:.25})
    );
    const halo=new T.Sprite(new T.SpriteMaterial({
      map:goldTex,color:bonus?0xff6688:0xffbe55,transparent:true,blending:T.AdditiveBlending,depthWrite:false,opacity:.85
    }));
    halo.scale.setScalar(bonus?1.15:1.05);
    const hit=new T.Mesh(new T.SphereGeometry(portrait?.68:.56,10,8),new T.MeshBasicMaterial({visible:false}));
    group.add(core,frame,halo,hit);
    root.add(group);

    const item={
      group,core,frame,halo,hit,bonus,
      angle,radius,baseY,
      speed:(bonus?.52:.30)*(Math.random()<.5?1:-1),
      bobPhase:Math.random()*6.28,
      alive:true,born:0
    };
    hit.userData.onHit=()=>{
      if(!active||active.type!=='fire'||active.ended||!item.alive)return;
      item.alive=false;
      const targetPos=item.group.getWorldPosition(new T.Vector3());
      const muzzlePos=getMuzzlePos();
      onAimAndFire?.(targetPos);
      voice.play('fireball');
      launchFireball(muzzlePos,targetPos,()=>{
        if(!item.group.parent)return;
        root.remove(item.group);
        const idx=hitTargets.indexOf(hit);if(idx>=0)hitTargets.splice(idx,1);
        const gi=g.lanterns.indexOf(item);if(gi>=0)g.lanterns.splice(gi,1);
        if(!active||active.type!=='fire'||active.ended)return;
        g.combo=g.comboTimer>0?Math.min(5,g.combo+1):1;
        g.comboTimer=3.4;
        const pts=(item.bonus?25:10)*g.combo;
        g.score+=pts;g.hits++;
        voice.play('hit',g.combo);
        pulseHeart.boost(item.bonus?.65:.35);
        triggerFlash(targetPos,item.bonus?0xff4d7a:0xffaa3b,4.2);
        burst(targetPos,item.bonus?0xff6188:0xffca5a,item.bonus?26:18,3.2,item.bonus?1.2:1);
        shockwave(targetPos,item.bonus?0xff6a8e:0xffd066,item.bonus?7.5:5.5,false);
        spawnLantern(g);
        updateFireHUD(g);
      },item.bonus?0xff4d6d:0xff8e2b);
    };
    hitTargets.push(hit);
    g.lanterns.push(item);
  }

  function updateFireHUD(g){
    els.hudStat.textContent=`Счёт: ${g.score}`+(g.combo>1?` · ×${g.combo}`:'');
    els.hudTimer.textContent=`${Math.ceil(Math.max(0,g.time))} с`;
    els.hudSub.textContent=g.combo>1?`Серия ×${g.combo}! Жми по фонарям в небе`:'Нажимай на летающие фонари — Кочкарь сбивает их огнём';
  }

  function startFireGame(){
    const g={type:'fire',time:35,score:0,hits:0,combo:1,comboTimer:0,lanterns:[]};
    active=g;
    for(let i=0;i<4;i++)spawnLantern(g);
    els.hudTitle.textContent='Огненные мишени';
    updateFireHUD(g);
    els.hud.hidden=false;
    els.runeBar.hidden=true;
    onStateChange?.('fire');
  }

  // =========================================================================
  // GAME 2: BERRY FORAGING («Сбор лесных ягод»)
  // =========================================================================
  function buildForageSpots(){
    const candidates=[
      [-1.75,-1.55],[-2.85,.95],[-1.15,1.55],[.55,1.72],
      [2.15,1.25],[2.85,-.15],[1.95,-1.65],[-.45,-1.85],
      [-2.15,-.35],[1.35,.55],[-.95,-.95],[2.45,.62]
    ];
    const valid=[];
    for(const [x,z] of candidates){
      const y=surface(x,z);
      if(y>-1.55&&y<1.2)valid.push({x,y,z});
    }
    // Shuffle and pick 8 nicely distributed spots
    for(let i=valid.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [valid[i],valid[j]]=[valid[j],valid[i]];
    }
    return valid.slice(0,Math.min(8,valid.length));
  }

  function startForageGame(){
    const spots=buildForageSpots();
    const g={type:'forage',time:40,found:0,total:spots.length,berries:[]};
    active=g;
    const bMat=new T.MeshStandardMaterial({color:0xf02e65,emissive:0x881035,emissiveIntensity:.85,roughness:.3});
    const lMat=new T.MeshStandardMaterial({color:0x60b850,emissive:0x1b4218,emissiveIntensity:.4,roughness:.55});

    spots.forEach((sp,idx)=>{
      const group=new T.Group();
      group.position.set(sp.x,sp.y+.08,sp.z);
      for(let i=0;i<6;i++){
        const b=new T.Mesh(new T.SphereGeometry(.095,12,8),bMat);
        b.position.set(Math.cos(i*2.1)*.13,.07+(i%2)*.085,Math.sin(i*2.1)*.13);
        group.add(b);
      }
      const lf=new T.Mesh(new T.SphereGeometry(.11,8,6),lMat);
      lf.scale.set(.7,.25,1.6);lf.position.set(0,.22,0);group.add(lf);

      const beacon=new T.Sprite(new T.SpriteMaterial({
        map:goldTex,color:0xff7aa8,transparent:true,blending:T.AdditiveBlending,depthWrite:false,opacity:.78
      }));
      beacon.position.set(0,.34,0);beacon.scale.setScalar(.85);group.add(beacon);

      const hit=new T.Mesh(new T.SphereGeometry(innerWidth<innerHeight?.62:.50,10,8),new T.MeshBasicMaterial({visible:false}));
      hit.position.y=.18;group.add(hit);
      root.add(group);

      const item={group,beacon,hit,phase:idx*1.1,alive:true};
      hit.userData.onHit=()=>{
        if(!active||active.type!=='forage'||active.ended||!item.alive)return;
        item.alive=false;
        const startPos=item.group.getWorldPosition(new T.Vector3()).add(new T.Vector3(0,.16,0));
        root.remove(item.group);
        const hi=hitTargets.indexOf(hit);if(hi>=0)hitTargets.splice(hi,1);
        g.found++;
        voice.play('pop',g.found);
        burst(startPos,0xff6e9c,14,2.1,.9);
        shockwave(startPos,0x7ef2a6,4.2,true);
        const mouthTarget=carrier.position.clone().add(new T.Vector3(0,.85,0));
        launchBerryArc(startPos,mouthTarget,()=>{
          const mp=carrier.position.clone().add(new T.Vector3(0,.88,0));
          burst(mp,0xffd27a,14,2.0,.85);
          pulseHeart.boost(.35);
          onEatBerry?.(startPos);
          if(active&&active.type==='forage'&&!active.ended&&g.found>=g.total){
            const bonusTime=Math.ceil(g.time);
            const score=g.found*15+bonusTime*2;
            finishGame('forage',score,'Все ягоды собраны!',18+bonusTime,28,true);
          }
        });
        updateForageHUD(g);
      };
      hitTargets.push(hit);
      g.berries.push(item);
    });

    els.hudTitle.textContent='Сбор лесных ягод';
    updateForageHUD(g);
    els.hud.hidden=false;
    els.runeBar.hidden=true;
    onStateChange?.('forage');
  }

  function updateForageHUD(g){
    els.hudStat.textContent=`Ягоды: ${g.found} / ${g.total}`;
    els.hudTimer.textContent=`${Math.ceil(Math.max(0,g.time))} с`;
    els.hudSub.textContent='Вращай остров и нажимай на сияющие кусты ягод';
  }

  // =========================================================================
  // GAME 3: HEARTWOOD ECHO («Эхо Сердца» — Musical Rune Memory)
  // =========================================================================
  function startEchoGame(){
    const g={
      type:'echo',
      round:1,
      maxRounds:4,
      lives:2,
      score:0,
      phase:'intro', // intro | demo | input | success | replay
      timer:.75,
      seq:[],
      stepIdx:0,
      runes:[]
    };
    active=g;

    const portrait=innerWidth<innerHeight;
    const arcPositions=portrait
      ?[[-1.24,.90],[-.42,1.38],[.46,1.36],[1.26,.86]]
      :[[-1.55,.85],[-.55,1.42],[.62,1.38],[1.55,.78]];
    RUNE_DEFS.forEach((def,i)=>{
      const [rx,rz]=arcPositions[i];
      const ry=Math.max(-.9,surface(rx,rz));
      const group=new T.Group();
      group.position.set(rx,ry,rz);

      const ped=new T.Mesh(
        new T.CylinderGeometry(.22,.28,.12,6),
        new T.MeshStandardMaterial({color:0x363b48,roughness:.85,metalness:.15})
      );
      ped.position.y=.06;

      const crysMat=new T.MeshStandardMaterial({
        color:def.color,emissive:def.color,emissiveIntensity:.38,roughness:.18,metalness:.2
      });
      const crystal=new T.Mesh(new T.OctahedronGeometry(.22,0),crysMat);
      crystal.scale.set(.78,1.55,.78);
      crystal.position.y=.62;

      const halo=new T.Sprite(new T.SpriteMaterial({
        map:softTex,color:def.color,transparent:true,blending:T.AdditiveBlending,depthWrite:false,opacity:.45
      }));
      halo.position.y=.62;halo.scale.setScalar(.85);

      const hit=new T.Mesh(new T.SphereGeometry(.48,10,8),new T.MeshBasicMaterial({visible:false}));
      hit.position.y=.58;

      group.add(ped,crystal,halo,hit);
      root.add(group);

      const rune={def,group,crystal,crysMat,halo,hit,lit:0,baseY:.62};
      hit.userData.onHit=()=>handleEchoInput(g,i);
      hitTargets.push(hit);
      g.runes.push(rune);
    });

    // Build / wire HUD rune buttons
    if(els.runeBar){
      els.runeBar.innerHTML='';
      RUNE_DEFS.forEach((def,i)=>{
        const b=document.createElement('button');
        b.type='button';
        b.className='rune-pad';
        b.style.setProperty('--rc',def.hex);
        b.dataset.rune=String(i);
        b.textContent=def.name;
        b.onclick=()=>handleEchoInput(g,i);
        els.runeBar.append(b);
      });
      els.runeBar.hidden=false;
    }

    els.hudTitle.textContent='Эхо Сердца';
    prepareEchoRound(g);
    els.hud.hidden=false;
    onStateChange?.('echo');
  }

  function flashRune(g,idx,strong=false){
    const r=g.runes[idx];if(!r)return;
    r.lit=strong?1.35:1.0;
    voice.play('chime',r.def.note);
    pulseHeart.boost(strong?.55:.32);
    const wp=r.crystal.getWorldPosition(new T.Vector3());
    triggerFlash(wp,r.def.color,2.8);
    burst(wp,r.def.color,strong?16:10,1.9,.85);
    shockwave(wp,r.def.color,strong?5.2:3.8,false);
    const btn=els.runeBar?.querySelector(`[data-rune="${idx}"]`);
    if(btn){
      btn.classList.add('lit');
      setTimeout(()=>btn.classList.remove('lit'),360);
    }
  }

  function prepareEchoRound(g){
    const len=g.round+2; // 3, 4, 5, 6
    g.seq=Array.from({length:len},()=>Math.floor(Math.random()*4));
    g.stepIdx=0;
    g.phase='intro';
    g.timer=.85;
    updateEchoHUD(g,'Слушай и запоминай мелодию Древа…');
  }

  function updateEchoHUD(g,sub){
    els.hudStat.textContent=`Раунд ${g.round}/${g.maxRounds} · Счёт: ${g.score}`;
    els.hudTimer.textContent='♥'.repeat(g.lives)+'♡'.repeat(Math.max(0,2-g.lives));
    if(sub)els.hudSub.textContent=sub;
  }

  function handleEchoInput(g,idx){
    if(!active||active.type!=='echo'||active.ended||g.phase!=='input')return;
    const expected=g.seq[g.stepIdx];
    if(idx===expected){
      flashRune(g,idx,true);
      g.stepIdx++;
      g.score+=15;
      if(g.stepIdx>=g.seq.length){
        g.score+=25*g.round;
        onCelebrate?.();
        pulseHeart.boost(1.1);
        if(g.round>=g.maxRounds){
          finishGame('echo',g.score,'Сердце Древа поёт в унисон!',28+g.lives*6,35,true);
        }else{
          g.round++;
          g.phase='success';
          g.timer=1.25;
          updateEchoHUD(g,'Верно! Древо готовит новый аккорд…');
        }
      }else{
        updateEchoHUD(g,`Повтори руны: ${g.stepIdx} / ${g.seq.length}`);
      }
    }else{
      voice.play('fail');
      g.lives--;
      const wp=g.runes[idx].crystal.getWorldPosition(new T.Vector3());
      burst(wp,0xff4455,14,2.2,.9);
      if(g.lives<=0){
        finishGame('echo',g.score,'Мелодия оборвалась',Math.max(6,Math.floor(g.score/10)),12,false);
      }else{
        g.stepIdx=0;
        g.phase='replay';
        g.timer=1.05;
        updateEchoHUD(g,'Ой, другая нота! Повторяю мелодию…');
      }
    }
  }

  // =========================================================================
  // START / INTERACTION / TICK
  // =========================================================================
  function startGame(type){
    voice.start();
    stopGame(false);
    if(els.sheet)els.sheet.hidden=true;
    if(type==='fire')startFireGame();
    else if(type==='forage')startForageGame();
    else if(type==='echo')startEchoGame();
  }

  // Pointer click hit-test for 3D mini-game objects
  function handleTap(clientX,clientY){
    if(!active||active.ended||!hitTargets.length)return false;
    const rect=canvas.getBoundingClientRect();
    const nx=((clientX-rect.left)/rect.width)*2-1;
    const ny=1-((clientY-rect.top)/rect.height)*2;
    raycaster.setFromCamera(new T.Vector2(nx,ny),camera);
    const hits=raycaster.intersectObjects(hitTargets,false);
    if(hits.length&&hits[0].object.userData.onHit){
      hits[0].object.userData.onHit();
      return true;
    }
    return false;
  }

  function update(dt,t){
    // 1. Update point light flash
    if(flashPower>.01){
      flashPower*=Math.exp(-dt*7.5);
      flashLight.intensity=flashPower;
    }else flashLight.intensity=0;

    // 2. Update spark particles
    for(let i=sparks.length-1;i>=0;i--){
      const s=sparks[i];s.life+=dt;
      if(s.life>=s.max){
        fxRoot.remove(s.mesh);s.mesh.material.dispose();sparks.splice(i,1);continue;
      }
      const p=s.life/s.max;
      s.vel.y-=s.grav*dt;
      s.mesh.position.addScaledVector(s.vel,dt);
      s.mesh.rotation.x+=dt*5;s.mesh.rotation.y+=dt*4;
      s.mesh.scale.setScalar(s.scale*(1-p));
      s.mesh.material.opacity=1-p*p;
    }

    // 3. Update shockwave rings
    for(let i=rings.length-1;i>=0;i--){
      const r=rings[i];r.life+=dt;
      if(r.life>=r.max){
        fxRoot.remove(r.mesh);r.mesh.material.dispose();rings.splice(i,1);continue;
      }
      const p=r.life/r.max;
      const e=1-Math.pow(1-p,3);
      r.mesh.scale.setScalar(.5+e*r.maxScale);
      r.mesh.material.opacity=(1-p)*.85;
      if(!r.flat)r.mesh.lookAt(camera.position);
    }

    // 3b. Update Arcadia Effects flipbook fire bursts
    for(let i=flipBursts.length-1;i>=0;i--){
      const b=flipBursts[i];b.life+=dt;
      if(b.life>=b.dur){
        fxRoot.remove(b.sprite);b.tex.dispose();b.mat.dispose();flipBursts.splice(i,1);continue;
      }
      const p=b.life/b.dur;
      const frame=Math.min(b.frames-1,Math.floor(p*b.frames));
      setFlipFrame(b.tex,frame,b.cols,b.rows);
      b.sprite.scale.setScalar(b.scale*(.88+.26*p));
    }

    // 3c. Update 3D crossed-ribbon flamethrower streams
    for(let i=flameStreams.length-1;i>=0;i--){
      const f=flameStreams[i];f.life+=dt;
      if(f.life>=f.dur){
        fxRoot.remove(f.group);
        f.texA?.dispose();f.texB?.dispose();
        for(const m of f.mats)m.dispose();
        flameStreams.splice(i,1);continue;
      }
      const u=f.life/f.dur;
      const p=f.getPose();
      f.group.position.copy(p.origin);
      _lookV.copy(p.origin).add(p.dir);
      f.group.lookAt(_lookV);
      // Punchy ignition thrust -> roaring pulse -> clean dissipation
      const grow=Math.min(1,u/.15);
      const fade=u>.78?Math.max(0,1-(u-.78)/.22):1;
      const pulse=1+.08*Math.sin(f.life*28);
      f.group.scale.set((.55+.45*grow)*pulse,(.55+.45*grow)*pulse,Math.max(.08,grow*pulse));
      if(f.texA){
        const fr=Math.floor(f.life*20)%12;
        setFlipFrame(f.texA,fr,4,3);
        setFlipFrame(f.texB,(fr+5)%12,4,3);
        f.mats[0].opacity=.96*fade;
        f.mats[1].opacity=.72*fade;
      }
      if(f.mats[2])f.mats[2].opacity=.92*fade*pulse;
      // Flickering dynamic light along the flame cone
      _dirV.copy(p.origin).addScaledVector(p.dir,1.15*f.scaleK*grow);
      triggerFlash(_dirV,0xff7f22,(3.8+1.1*Math.sin(f.life*34))*fade);
      // Stream roaring golden sparks out through the flame jet
      f.sparkT+=dt;
      if(f.sparkT>=.026&&u<.82){
        f.sparkT=0;
        const m=new T.Mesh(sparkGeo,new T.MeshBasicMaterial({color:Math.random()>.35?0xffca54:0xff6a1a,transparent:true,opacity:1,blending:T.AdditiveBlending,depthWrite:false}));
        m.position.copy(p.origin).addScaledVector(p.dir,.25*f.scaleK);
        const sp=(4.8+Math.random()*3.8)*f.scaleK;
        const v=p.dir.clone().multiplyScalar(sp);
        v.x+=(Math.random()-.5)*1.4;v.y+=(Math.random()-.3)*1.2;v.z+=(Math.random()-.5)*1.4;
        const sc=(.65+Math.random()*.75)*f.scaleK;
        m.scale.setScalar(sc);
        fxRoot.add(m);
        sparks.push({mesh:m,vel:v,life:0,max:.32+Math.random()*.28,scale:sc,grav:.8});
      }
    }

    // 4. Update projectiles (fireballs & flying berries)
    for(let i=projectiles.length-1;i>=0;i--){
      const pr=projectiles[i];pr.t+=dt;
      const u=Math.min(1,pr.t/pr.dur);
      const pos=pr.from.clone().lerp(pr.to,u);
      pos.y+=Math.sin(Math.PI*u)*pr.arc;
      pr.mesh.position.copy(pos);
      if(pr.kind==='fireball'){
        if(pr.fbTex&&pr.fbSprite){
          setFlipFrame(pr.fbTex,Math.floor(pr.t*26)%12,4,3);
          // Rotate directional fireball sprite in screen space so blazing head ALWAYS leads!
          _pA.copy(pr.prev).project(camera);
          _pB.copy(pos).project(camera);
          const dx=(_pB.x-_pA.x)*camera.aspect,dy=_pB.y-_pA.y;
          if(dx*dx+dy*dy>1e-7)pr.fbSprite.material.rotation=Math.atan2(dy,dx);
        }
        pr.prev.copy(pos);
        triggerFlash(pos,0xff8b2c,3.4);
        pr.trail+=dt;
        if(pr.trail>=.020){
          pr.trail=0;
          burst(pos,0xffaa3b,2,.95,.68);
        }
      }else{
        pr.mesh.rotation.y+=dt*7;
        pr.mesh.rotation.x+=dt*4;
      }
      if(u>=1){
        fxRoot.remove(pr.mesh);
        pr.fbTex?.dispose();
        projectiles.splice(i,1);
        pr.onHit?.();
      }
    }

    // 5. Active mini-game loop
    if(!active||active.ended)return;

    if(active.type==='fire'){
      active.time-=dt;
      if(active.comboTimer>0){
        active.comboTimer-=dt;
        if(active.comboTimer<=0)active.combo=1;
      }
      for(const l of active.lanterns){
        l.born=Math.min(1,l.born+dt*3.5);
        l.angle+=l.speed*dt;
        const x=Math.cos(l.angle)*l.radius,z=Math.sin(l.angle)*l.radius;
        const y=l.baseY+Math.sin(t*2.4+l.bobPhase)*.28;
        l.group.position.set(x,y,z);
        l.group.scale.setScalar(l.born);
        l.core.rotation.y+=dt*2.2;l.core.rotation.x+=dt*1.1;
        l.frame.rotation.x+=dt*2.6;l.frame.rotation.y-=dt*1.8;
      }
      updateFireHUD(active);
      if(active.time<=0){
        const sparksEarned=Math.max(8,Math.round(active.score/14));
        const bondEarned=Math.max(10,active.hits*3);
        finishGame('fire',active.score,active.hits>=8?'Меткое пламя!':'Тренировка огня завершена',sparksEarned,bondEarned,active.hits>0);
      }
    }else if(active.type==='forage'){
      active.time-=dt;
      for(const b of active.berries){
        if(!b.alive)continue;
        b.beacon.position.y=.34+Math.sin(t*3.2+b.phase)*.09;
        const sc=.78+.18*Math.sin(t*4+b.phase);
        b.beacon.scale.setScalar(sc);
      }
      updateForageHUD(active);
      if(active.time<=0){
        const score=active.found*15;
        finishGame('forage',score,active.found?'Ягодный улов!':'Время вышло',Math.max(6,active.found*3),Math.max(8,active.found*3),active.found>0);
      }
    }else if(active.type==='echo'){
      for(let i=0;i<active.runes.length;i++){
        const r=active.runes[i];
        r.lit=Math.max(0,r.lit-dt*2.4);
        r.crystal.position.y=r.baseY+Math.sin(t*2.2+i*1.4)*.07+r.lit*.12;
        r.crystal.rotation.y+=dt*(1.1+r.lit*4.5);
        r.crysMat.emissiveIntensity=.35+r.lit*2.2;
        r.halo.scale.setScalar(.82+r.lit*.95);
        r.halo.material.opacity=.40+r.lit*.55;
      }
      if(active.phase==='intro'||active.phase==='replay'){
        active.timer-=dt;
        if(active.timer<=0){
          active.phase='demo';
          active.stepIdx=0;
          active.timer=.1;
        }
      }else if(active.phase==='demo'){
        active.timer-=dt;
        if(active.timer<=0){
          if(active.stepIdx<active.seq.length){
            flashRune(active,active.seq[active.stepIdx],false);
            active.stepIdx++;
            active.timer=.66;
          }else{
            active.phase='input';
            active.stepIdx=0;
            updateEchoHUD(active,`Твой ход! Повтори ${active.seq.length} руны`);
          }
        }
      }else if(active.phase==='success'){
        active.timer-=dt;
        if(active.timer<=0)prepareEchoRound(active);
      }
    }
  }

  // Wire UI buttons
  if(els.gamesBtn){
    els.gamesBtn.onclick=()=>{
      voice.start();
      renderProgressUI();
      if(els.sheet)els.sheet.hidden=!els.sheet.hidden;
    };
  }
  if(els.closeSheet)els.closeSheet.onclick=()=>{if(els.sheet)els.sheet.hidden=true};
  if(els.hudExit)els.hudExit.onclick=()=>stopGame(false);
  if(els.resDone)els.resDone.onclick=()=>stopGame(false);
  document.querySelectorAll('[data-game]').forEach(btn=>{
    btn.onclick=()=>startGame(btn.getAttribute('data-game'));
  });
  if(els.sheet){
    els.sheet.addEventListener('click',e=>{if(e.target===els.sheet)els.sheet.hidden=true});
  }

  renderProgressUI();

  return {
    isActive:()=>Boolean(active&&!active.ended),
    type:()=>active?.type||null,
    startGame,
    // Filming: the dragon shoots the nearest live lantern, as if the player had tapped it.
    shoot(){
      const v=new T.Vector3();let best=null,bd=1.6;   // the live lantern closest to the middle of the screen
      for(const t of hitTargets){if(!t.userData.onHit||!t.parent?.parent)continue;t.getWorldPosition(v).project(camera);
        const d=Math.hypot(v.x,v.y*.8);if(v.z<1&&d<bd){bd=d;best=t}}
      best?.userData.onHit();return Boolean(best);
    },
    stopGame,
    handleTap,
    update,
    burst,
    shockwave,
    launchFireball,
    spawnFireBurst,
    startFlameBreath,
    triggerFlash,
    award,
    progress:()=>progress
  };
}
