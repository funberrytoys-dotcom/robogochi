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

const GAME_COSTS={fire:0,forage:0,echo:0,fireflies:35,fishing:55,rings:80,mosaic:110,storm:145};

function loadProgress(){
  try{
    const raw=JSON.parse(localStorage.getItem(STORE_KEY)||'{}');
    return {
      sparks:Number(raw.sparks)||0,
      bond:Number(raw.bond)||0,
      unlocked:{
        fire:true,forage:true,echo:true,
        fireflies:Boolean(raw.unlocked?.fireflies),
        fishing:Boolean(raw.unlocked?.fishing),
        rings:Boolean(raw.unlocked?.rings),
        mosaic:Boolean(raw.unlocked?.mosaic),
        storm:Boolean(raw.unlocked?.storm)
      },
      best:{
        fire:Number(raw.best?.fire)||0,
        forage:Number(raw.best?.forage)||0,
        echo:Number(raw.best?.echo)||0,
        fireflies:Number(raw.best?.fireflies)||0,
        fishing:Number(raw.best?.fishing)||0,
        rings:Number(raw.best?.rings)||0,
        mosaic:Number(raw.best?.mosaic)||0,
        storm:Number(raw.best?.storm)||0
      }
    };
  }catch{
    return {
      sparks:0,bond:0,
      unlocked:{fire:true,forage:true,echo:true,fireflies:false,fishing:false,rings:false,mosaic:false,storm:false},
      best:{fire:0,forage:0,echo:0,fireflies:0,fishing:0,rings:0,mosaic:0,storm:0}
    };
  }
}

function saveProgress(p){
  try{localStorage.setItem(STORE_KEY,JSON.stringify(p))}catch{}
}

export function createMiniGames(ctx){
  const {scene,camera,canvas,surface,carrier,pulseHeart,voice,getMuzzlePos,onAimAndFire,onEatBerry,onCelebrate,onStateChange,onFlyToRing,data}=ctx;
  let bonusProvider=null;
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
  const ringGeo=new T.RingGeometry(.2,.24,48);   // thin: grown 5x a thick ring reads as a white bubble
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
    actionBar:document.querySelector('#game-action-bar'),
    actionBtn:document.querySelector('#game-action-btn'),
    mosaicWrap:document.querySelector('#mosaic-wrap'),
    mosaicGrid:document.querySelector('#mosaic-grid'),
    resultCard:document.querySelector('#game-result'),
    resTitle:document.querySelector('#gr-title'),
    resScore:document.querySelector('#gr-score'),
    resReward:document.querySelector('#gr-reward'),
    resAgain:document.querySelector('#gr-again'),
    resDone:document.querySelector('#gr-done')
  };

  function renderProgressUI(){
    if(els.bondPill){
      els.bondPill.innerHTML=`<span class="bp-lvl">Ур. ${bondLevel()}<span class="bp-title"> · ${bondTitle()}</span></span><span class="bp-sparks" title="Искры Сердца">✦ ${progress.sparks}</span><span class="bp-more">▾</span>`;
    }
    const sheetSparks=document.querySelector('#games-sparks');
    if(sheetSparks)sheetSparks.textContent=`✦ ${progress.sparks}`;
    document.querySelectorAll('[data-best]').forEach(el=>{
      const k=el.getAttribute('data-best');
      const cost=GAME_COSTS[k]||0;
      const unlocked=Boolean(progress.unlocked?.[k]);
      const v=progress.best[k]||0;
      el.textContent=!unlocked?`Закрыто · ✦ ${cost}`:(v?`Рекорд: ${v}`:'Новый вызов');
    });
    document.querySelectorAll('[data-game]').forEach(btn=>{
      const k=btn.getAttribute('data-game');
      const cost=GAME_COSTS[k]||0;
      const unlocked=Boolean(progress.unlocked?.[k]);
      if(unlocked){
        btn.disabled=false;
        btn.textContent='Играть';
        btn.classList.remove('locked');
      }else{
        btn.disabled=progress.sparks<cost;
        btn.textContent=`Открыть · ✦ ${cost}`;
        btn.classList.add('locked');
      }
    });
  }

  function unlockGame(type){
    const cost=GAME_COSTS[type]||0;
    if(progress.unlocked[type])return true;
    if(progress.sparks<cost)return false;
    progress.sparks-=cost;
    progress.unlocked[type]=true;
    saveProgress(progress);
    renderProgressUI();
    voice.play('win');
    pulseHeart.boost(1.2);
    return true;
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
    if(els.actionBar)els.actionBar.hidden=true;
    if(els.mosaicWrap)els.mosaicWrap.hidden=true;
    if(els.mosaicWrap)els.mosaicWrap.hidden=true;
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
    const mult=bonusProvider?.rewardMultiplier?.()||1;
    const care=bonusProvider?.careMultiplier?.()||1;
    // Honest economy: 0 score -> 0 Sparks! Well-fed & happy dragon grants +20%, hungry dragon -30%!
    const finalSparks=score>0?Math.max(1,Math.round(sparksEarned*mult*care)):0;
    const prevBest=progress.best[type]||0;
    const isRecord=score>prevBest;
    if(isRecord)progress.best[type]=score;
    award(finalSparks,score>0?bondEarned:0);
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
    if(els.actionBar)els.actionBar.hidden=true;
    if(els.mosaicWrap)els.mosaicWrap.hidden=true;
    if(els.resultCard){
      els.resTitle.textContent=headline;
      els.resScore.textContent=`Счёт: ${score}`+(isRecord?' · Новый рекорд!':'');
      const careNote=care>1.05?' · Забота +20%!':(care<0.95?' · Голоден (−30%)':'');
      const treeNote=mult>1.02?` (×${mult.toFixed(2)} Древо)`:'';
      els.resReward.textContent=finalSparks>0?`+${finalSparks} ✦ Искр${treeNote} · +${bondEarned} Дружбы${careNote}`:'Набери очки, чтобы заработать Искры ✦';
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
  // GAME 4: CLOUD FIREFLIES («Облачные светлячки» — Relaxing Pop, 4+)
  // =========================================================================
  const BUBBLE_COLS=[0x72f5c6,0xffd670,0xff8ec4,0x82d8ff,0xd49eff];
  function spawnFirefly(g){
    const portrait=innerWidth<innerHeight;
    const golden=Math.random()<.22;
    const col=golden?0xffe066:BUBBLE_COLS[Math.floor(Math.random()*BUBBLE_COLS.length)];
    const grp=new T.Group();
    const r=golden?.30:.36;
    const shell=new T.Mesh(
      new T.SphereGeometry(r,16,12),
      new T.MeshStandardMaterial({color:col,emissive:col,emissiveIntensity:golden?1.1:.65,roughness:.12,metalness:.1,transparent:true,opacity:.78})
    );
    const core=new T.Mesh(new T.OctahedronGeometry(r*.38,0),new T.MeshBasicMaterial({color:0xffffff}));
    const halo=new T.Sprite(new T.SpriteMaterial({map:softTex,color:col,transparent:true,blending:T.AdditiveBlending,depthWrite:false,opacity:.85}));
    halo.scale.setScalar(r*3.6);
    const hit=new T.Mesh(new T.SphereGeometry(portrait?.72:.60,10,8),new T.MeshBasicMaterial({visible:false}));
    grp.add(shell,core,halo,hit);
    const ang=Math.random()*Math.PI*2;
    const rad=(portrait?1.4:1.8)+Math.random()*(portrait?1.6:2.2);
    const startY=.35+Math.random()*.8;
    grp.position.set(Math.cos(ang)*rad,startY,Math.sin(ang)*rad);
    root.add(grp);

    const item={
      grp,shell,core,halo,hit,golden,col,
      baseX:grp.position.x,baseZ:grp.position.z,y:startY,
      rise:golden?.58:.34+Math.random()*.18,
      phase:Math.random()*6.28,alive:true,born:0
    };
    hit.userData.onHit=()=>{
      if(!active||active.type!=='fireflies'||active.ended||!item.alive)return;
      item.alive=false;
      const wp=item.grp.getWorldPosition(new T.Vector3());
      root.remove(item.grp);
      const hi=hitTargets.indexOf(hit);if(hi>=0)hitTargets.splice(hi,1);
      const gi=g.bubbles.indexOf(item);if(gi>=0)g.bubbles.splice(gi,1);
      g.popped++;
      const pts=item.golden?30:10;
      g.score+=pts;
      voice.play('chime',g.popped%6);
      pulseHeart.boost(item.golden?.55:.22);
      burst(wp,item.col,item.golden?24:14,2.4,item.golden?1.1:0.9);
      shockwave(wp,item.col,item.golden?6.2:4.5,false);
      spawnFirefly(g);
      updateFirefliesHUD(g);
    };
    hitTargets.push(hit);
    g.bubbles.push(item);
  }
  function updateFirefliesHUD(g){
    els.hudStat.textContent=`Светлячки: ${g.popped} · Счёт: ${g.score}`;
    els.hudTimer.textContent=`${Math.ceil(Math.max(0,g.time))} с`;
    els.hudSub.textContent='Лопай разноцветные пузыри-светлячки · Золотые дают ×3!';
  }
  function startFirefliesGame(){
    const g={type:'fireflies',time:32,score:0,popped:0,bubbles:[]};
    active=g;
    for(let i=0;i<7;i++)spawnFirefly(g);
    els.hudTitle.textContent='Облачные светлячки';
    updateFirefliesHUD(g);
    els.hud.hidden=false;
    els.runeBar.hidden=true;
    els.actionBar.hidden=true;
    onStateChange?.('fireflies');
  }

  // =========================================================================
  // GAME 5: SKY PIER FISHING («Небесная рыбалка» — Timing & Cloud Koi!)
  // =========================================================================
  const FISH_TYPES=[
    {name:'Облачный карп',col:0x66e8ff,em:0x2299cc,pts:25,sparks:5,scale:.95},
    {name:'Янтарный скат',col:0xffb84d,em:0xcc6a14,pts:40,sparks:7,scale:1.12},
    {name:'Лунный лосось',col:0xd48cff,em:0x7e34cc,pts:55,sparks:9,scale:1.18},
    {name:'Золотой небесный дракончик-карп!',col:0xffe466,em:0xffa818,pts:85,sparks:13,scale:1.30}
  ];
  function makeSkyFishMesh(def){
    const g=new T.Group();
    const mat=new T.MeshStandardMaterial({color:def.col,emissive:def.em,emissiveIntensity:.75,roughness:.25,metalness:.2});
    const body=new T.Mesh(new T.SphereGeometry(.22,12,10),mat);
    body.scale.set(.58,.72,1.65);
    const tail=new T.Mesh(new T.ConeGeometry(.20,.32,4),mat);
    tail.rotation.x=-Math.PI/2;tail.position.z=-.40;tail.scale.set(.35,1,1);
    const finL=new T.Mesh(new T.ConeGeometry(.12,.22,4),mat);
    finL.rotation.z=1.2;finL.position.set(.16,-.02,.04);
    const finR=finL.clone();finR.rotation.z=-1.2;finR.position.x=-.16;
    const glow=new T.Sprite(new T.SpriteMaterial({map:goldTex,color:def.col,transparent:true,blending:T.AdditiveBlending,depthWrite:false,opacity:.78}));
    glow.scale.setScalar(.95);
    g.add(body,tail,finL,finR,glow);
    g.scale.setScalar(def.scale);
    return g;
  }
  function startFishingGame(){
    const baseY=surface(0,0);
    const hasPier=Boolean(bonusProvider?.hasPier?.());
    const rodAnchor=new T.Vector3(3.38,baseY+.32,2.92);
    const bobBase=new T.Vector3(5.25,baseY-.58,4.45);
    const g={
      type:'fishing',castsLeft:5,caught:0,score:0,earnedSparks:0,hasPier,
      state:'waiting', // waiting | bite | reeling
      waitTimer:1.4+Math.random()*1.8,biteTimer:0,biteWindow:1.45,
      rodAnchor,bobBase,bobY:bobBase.y,curFishDef:FISH_TYPES[0],
      swimmers:[],lineGeo:null,bobber:null,ringMesh:null
    };
    active=g;

    // 3D Wooden Fishing Rod perched cleanly on the front bollard of the Sky Pier!
    const rodGroup=new T.Group();
    rodGroup.position.copy(rodAnchor);
    const rodMat=new T.MeshStandardMaterial({color:0x6b4728,roughness:.85});
    const rod=new T.Mesh(new T.CylinderGeometry(.022,.052,2.5,7),rodMat);
    rod.position.set(.68,.78,.56);
    rod.rotation.set(.52,0,-.68);
    rodGroup.add(rod);
    const tipWorld=rodAnchor.clone().add(new T.Vector3(1.52,1.56,1.22));
    g.tipWorld=tipWorld;

    // Fishing line from rod tip to bobber
    const lineGeo=new T.BufferGeometry().setFromPoints([tipWorld,bobBase]);
    const line=new T.Line(lineGeo,new T.LineBasicMaterial({color:0xfff2cc,transparent:true,opacity:.85}));
    g.lineGeo=lineGeo;

    // Glowing Red-Gold Bobber floating in the clouds!
    const bobber=new T.Group();
    bobber.position.copy(bobBase);
    const topBall=new T.Mesh(new T.SphereGeometry(.14,12,10),new T.MeshStandardMaterial({color:0xff4455,emissive:0xcc1a2a,emissiveIntensity:.65}));
    const botBall=new T.Mesh(new T.SphereGeometry(.12,12,10),new T.MeshStandardMaterial({color:0xfff2d0,emissive:0xffcc66,emissiveIntensity:.5}));
    botBall.position.y=-.08;
    const bHalo=new T.Sprite(new T.SpriteMaterial({map:goldTex,color:0x78e8ff,transparent:true,blending:T.AdditiveBlending,depthWrite:false,opacity:.75}));
    bHalo.scale.setScalar(.95);
    bobber.add(topBall,botBall,bHalo);
    g.bobber=bobber;g.bHalo=bHalo;

    // Rippling cloud ring around bobber
    const ripple=new T.Mesh(
      new T.RingGeometry(.38,.48,28),
      new T.MeshBasicMaterial({color:0x9cecff,transparent:true,opacity:.65,side:T.DoubleSide,blending:T.AdditiveBlending,depthWrite:false})
    );
    ripple.rotation.x=-Math.PI/2;
    ripple.position.set(bobBase.x,bobBase.y-.04,bobBase.z);
    g.ringMesh=ripple;

    // 4 swimming 3D Cloud Koi circling below the bobber!
    for(let i=0;i<4;i++){
      const def=FISH_TYPES[i%FISH_TYPES.length];
      const fm=makeSkyFishMesh(def);
      root.add(fm);
      g.swimmers.push({mesh:fm,angle:i*1.57,rad:.95+i*.22,speed:.75+i*.15,yOff:-.35-(i%2)*.18});
    }
    root.add(rodGroup,line,bobber,ripple);

    // Big pull button + canvas tap anywhere!
    if(els.actionBtn&&els.actionBar){
      els.actionBtn.textContent='🎣 Ждём поклёвку…';
      els.actionBtn.classList.remove('bite-now');
      els.actionBtn.onclick=()=>triggerFishPull(g);
      els.actionBar.hidden=false;
    }
    els.hudTitle.textContent='Небесная рыбалка'+(hasPier?' · ⚓ ×1.5':'');
    updateFishingHUD(g,hasPier?'⚓ Бонус Пирса ×1.5! Нажми «ТЯНИ!», когда поплавок уйдёт в облака!':'Построй ⚓ Пирс для бонуса ×1.5! Жди поклёвки и жми «ТЯНИ!»');
    els.hud.hidden=false;
    els.runeBar.hidden=true;
    onStateChange?.('fishing');
  }
  function updateFishingHUD(g,sub){
    els.hudStat.textContent=`Улов: ${g.caught} · Счёт: ${g.score}`;
    els.hudTimer.textContent=`Забросов: ${g.castsLeft}`;
    if(sub)els.hudSub.textContent=sub;
  }
  function triggerFishPull(g){
    if(!active||active.type!=='fishing'||active.ended||g.state==='reeling')return;
    if(g.state==='bite'){
      const def=g.curFishDef;
      const pm=g.hasPier?1.5:1.0;
      g.state='reeling';
      g.caught++;g.castsLeft--;
      const pts=Math.round(def.pts*pm);
      g.score+=pts;g.earnedSparks+=Math.round(def.sparks*pm);
      voice.play('win');
      burst(g.bobber.position,def.col,26,3.0,1.15);
      shockwave(g.bobber.position,def.col,6.0,true);
      // Launch gleaming 3D caught fish in a grand golden arc straight to the dragon!
      const fishObj=makeSkyFishMesh(def);
      fishObj.position.copy(g.bobber.position);
      fxRoot.add(fishObj);
      const targetPos=carrier.position.clone().add(new T.Vector3(0,1.0,0));
      projectiles.push({
        kind:'fish',mesh:fishObj,from:g.bobber.position.clone(),to:targetPos,
        t:0,dur:.78,arc:2.1,trail:0,
        onHit(){
          burst(targetPos,def.col,20,2.4,1.05);
          pulseHeart.boost(.55);
          onEatBerry?.(g.bobber.position);
          if(!active||active.type!=='fishing'||active.ended)return;
          if(g.castsLeft<=0){
            finishGame('fishing',g.score,`Улов с небесного пирса: ${g.caught} рыб!`,Math.max(12,g.earnedSparks+6),16+g.caught*5,true);
          }else{
            g.state='waiting';
            g.waitTimer=1.2+Math.random()*1.8;
            if(els.actionBtn){els.actionBtn.textContent='🎣 Ждём поклёвку…';els.actionBtn.classList.remove('bite-now');}
            updateFishingHUD(g,'Забросили снова! Жди всплеска поплавка…');
          }
        }
      });
      if(els.actionBtn){els.actionBtn.textContent=`✨ Пойман: ${def.name}!`;els.actionBtn.classList.remove('bite-now');}
      updateFishingHUD(g,`Пойман ${def.name} (+${def.pts} очк.)!`);
    }else{
      // Pulled too early
      voice.play('fail');
      burst(g.bobber.position,0x99d8ff,10,1.8,.75);
      g.waitTimer=1.1+Math.random()*1.4;
      updateFishingHUD(g,'Рано дёрнул! Дождись, пока поплавок уйдёт в облака и загорится «ТЯНИ!»');
    }
  }

  // =========================================================================
  // GAME 6: SKY RINGS («Кольца Ветра» — 3D Aerial Ring Flight Arcade, 7+)
  // =========================================================================
  function buildRingMesh(ang,rad,y,golden,isPreview){
    const col=golden?0xffd858:0x5ef5be;
    const grp=new T.Group();
    grp.position.set(Math.cos(ang)*rad,y,Math.sin(ang)*rad);
    grp.lookAt(0,y,0);
    grp.rotateY(Math.PI/2);
    const torus=new T.Mesh(
      new T.TorusGeometry(.92,.075,12,32),
      new T.MeshStandardMaterial({color:col,emissive:col,emissiveIntensity:isPreview?.42:1.25,roughness:.18,metalness:.35,transparent:isPreview,opacity:isPreview?.38:1})
    );
    const inner=new T.Mesh(
      new T.RingGeometry(.1,.86,28),
      new T.MeshBasicMaterial({color:col,transparent:true,opacity:isPreview?.07:.20,side:T.DoubleSide,blending:T.AdditiveBlending,depthWrite:false})
    );
    const hit=new T.Mesh(new T.SphereGeometry(1.18,10,8),new T.MeshBasicMaterial({visible:false}));
    grp.add(torus,inner,hit);
    return {grp,torus,inner,hit,golden,col,ang,rad,y,alive:true,born:0};
  }
  function spawnSkyRing(g){
    if(g.previewRing){
      root.remove(g.previewRing.grp);
      g.previewRing=null;
    }
    const spec=g.nextSpec||{ang:.3,rad:3.8,y:2.6,golden:false};
    const item=buildRingMesh(spec.ang,spec.rad,spec.y,spec.golden,false);
    root.add(item.grp);
    item.hit.userData.onHit=()=>flyThroughRing(g,item,false);
    hitTargets.push(item.hit);
    g.activeRing=item;

    // Preview next ring along the aerial track!
    const nextAng=spec.ang+.95+Math.random()*.55;
    const nextRad=3.2+Math.random()*1.3;
    const nextY=2.0+Math.random()*2.0;
    const nextGolden=(g.ringCount+1)%3===2;
    g.nextSpec={ang:nextAng,rad:nextRad,y:nextY,golden:nextGolden};
    const prev=buildRingMesh(nextAng,nextRad,nextY,nextGolden,true);
    root.add(prev.grp);
    g.previewRing=prev;
  }
  function flyThroughRing(g,item,withRoll=false){
    if(!active||active.type!=='rings'||active.ended||!item||!item.alive)return;
    item.alive=false;
    const wp=item.grp.getWorldPosition(new T.Vector3());
    root.remove(item.grp);
    const hi=hitTargets.indexOf(item.hit);if(hi>=0)hitTargets.splice(hi,1);
    g.ringCount++;
    g.combo=Math.min(5,g.combo+1);
    const rollMul=withRoll?1.5:1.0;
    const pts=Math.round((item.golden?35:20)*g.combo*rollMul);
    g.score+=pts;
    voice.play('hit',g.combo);
    pulseHeart.boost(item.golden?.65:.35);
    burst(wp,item.col,withRoll?32:20,3.2,withRoll?1.25:1.0);
    shockwave(wp,item.col,withRoll?8.5:6.2,false);
    onFlyToRing?.(wp,withRoll);
    spawnSkyRing(g);
    updateRingsHUD(g);
  }
  function updateRingsHUD(g){
    els.hudStat.textContent=`Кольца: ${g.ringCount} · Счёт: ${g.score}`+(g.combo>1?` · ×${g.combo}`:'');
    els.hudTimer.textContent=`${Math.ceil(Math.max(0,g.time))} с`;
    els.hudSub.textContent=g.hasRoll?'Жми на сияющее кольцо или кнопку «🌀 Бочка» для ×1.5 очков!':'Нажимай на сияющие Кольца Ветра в небе — дракон пролетит сквозь них!';
  }
  function startRingsGame(){
    const hasRoll=Boolean(bonusProvider?.hasTrick?.('roll'));
    const g={type:'rings',time:35,score:0,ringCount:0,combo:0,lastAngle:.3,activeRing:null,hasRoll};
    active=g;
    spawnSkyRing(g);
    if(els.actionBtn&&els.actionBar){
      els.actionBtn.textContent=hasRoll?'🌀 Пролететь с Бочкой (×1.5!)':'🪁 Лететь сквозь кольцо!';
      els.actionBtn.classList.add('bite-now');
      els.actionBtn.onclick=()=>flyThroughRing(g,g.activeRing,hasRoll);
      els.actionBar.hidden=false;
    }
    els.hudTitle.textContent='Кольца Ветра';
    updateRingsHUD(g);
    els.hud.hidden=false;
    els.runeBar.hidden=true;
    onStateChange?.('rings');
  }

  // =========================================================================
  // GAME 7: RUNE MOSAIC («Мозаика Рун» — 6×6 Match-3 Puzzle over 3D Island!)
  // =========================================================================
  const MOSAIC_GEMS=[
    {ico:'🔥',bg:'linear-gradient(145deg,#ff9442,#a83214)',bd:'#ffd088',col:0xff9c42},
    {ico:'🌿',bg:'linear-gradient(145deg,#4ce699,#186b44)',bd:'#9effcc',col:0x52f0a0},
    {ico:'💧',bg:'linear-gradient(145deg,#5cc8ff,#1b549c)',bd:'#b8ebff',col:0x66ccff},
    {ico:'🌙',bg:'linear-gradient(145deg,#c97cff,#582296)',bd:'#ecc8ff',col:0xd488ff},
    {ico:'⭐',bg:'linear-gradient(145deg,#ffe46b,#c47e16)',bd:'#fff4b8',col:0xffe466}
  ];
  function findMosaicMatches(board){
    const matched=new Set();
    for(let r=0;r<6;r++){
      let run=1;
      for(let c=1;c<=6;c++){
        if(c<6&&board[r*6+c]===board[r*6+c-1]&&board[r*6+c]>=0)run++;
        else{if(run>=3)for(let k=0;k<run;k++)matched.add(r*6+c-1-k);run=1;}
      }
    }
    for(let c=0;c<6;c++){
      let run=1;
      for(let r=1;r<=6;r++){
        if(r<6&&board[r*6+c]===board[(r-1)*6+c]&&board[r*6+c]>=0)run++;
        else{if(run>=3)for(let k=0;k<run;k++)matched.add((r-1-k)*6+c);run=1;}
      }
    }
    return matched;
  }
  function fillMosaicBoard(){
    const b=new Array(36).fill(0);
    for(let i=0;i<36;i++){
      let gem;
      do{
        gem=Math.floor(Math.random()*5);
        const r=Math.floor(i/6),c=i%6;
        const badH=c>=2&&b[i-1]===gem&&b[i-2]===gem;
        const badV=r>=2&&b[i-6]===gem&&b[i-12]===gem;
        if(!badH&&!badV)break;
      }while(true);
      b[i]=gem;
    }
    return b;
  }
  function updateMosaicHUD(g,sub){
    els.hudStat.textContent=`Счёт: ${g.score}`+(g.combo>1?` · Комбо ×${g.combo}`:'');
    els.hudTimer.textContent=`Ходов: ${g.moves}`;
    if(sub)els.hudSub.textContent=sub;
  }
  function renderMosaicBoard(g){
    if(!els.mosaicGrid)return;
    els.mosaicGrid.innerHTML='';
    for(let i=0;i<36;i++){
      const gem=MOSAIC_GEMS[g.board[i]]||MOSAIC_GEMS[0];
      const cell=document.createElement('button');
      cell.type='button';
      cell.className='mos-cell'+(g.selected===i?' sel':'')+(g.flashSet?.has(i)?' pop':'');
      cell.style.background=gem.bg;
      cell.style.borderColor=gem.bd;
      cell.textContent=gem.ico;
      cell.onclick=()=>handleMosaicTap(g,i);
      els.mosaicGrid.append(cell);
    }
  }
  function handleMosaicTap(g,idx){
    if(!active||active.type!=='mosaic'||active.ended||g.busy)return;
    if(g.selected===null){g.selected=idx;renderMosaicBoard(g);return;}
    if(g.selected===idx){g.selected=null;renderMosaicBoard(g);return;}
    const r1=Math.floor(g.selected/6),c1=g.selected%6,r2=Math.floor(idx/6),c2=idx%6;
    if(Math.abs(r1-r2)+Math.abs(c1-c2)!==1){g.selected=idx;renderMosaicBoard(g);return;}
    const a=g.selected,b=idx;g.selected=null;
    [g.board[a],g.board[b]]=[g.board[b],g.board[a]];
    const m=findMosaicMatches(g.board);
    if(!m.size){
      [g.board[a],g.board[b]]=[g.board[b],g.board[a]];
      voice.play('fail');
      updateMosaicHUD(g,'Нужно собрать 3 или больше одинаковых рун в ряд!');
      renderMosaicBoard(g);
      return;
    }
    g.moves--;g.combo=0;g.busy=true;
    resolveMosaicCascade(g);
  }
  function resolveMosaicCascade(g){
    const m=findMosaicMatches(g.board);
    if(!m.size){
      g.busy=false;g.flashSet=null;renderMosaicBoard(g);
      if(g.moves<=0){
        const sp=Math.max(14,Math.round(g.score/14));
        finishGame('mosaic',g.score,'Мозаика Древа собрана!',sp,Math.max(16,Math.round(g.score/18)),true);
      }
      return;
    }
    g.combo++;
    const pts=m.size*12*g.combo+(m.size>=4?30:0);
    g.score+=pts;
    g.flashSet=m;
    const firstGem=MOSAIC_GEMS[g.board[[...m][0]]]||MOSAIC_GEMS[0];
    voice.play('chime',(g.combo+m.size)%6);
    pulseHeart.boost(.45+.2*g.combo);
    const hp=pulseHeart.worldPos(new T.Vector3());
    burst(hp,firstGem.col,14+m.size*3,2.5,1.0);
    if(m.size>=4){shockwave(hp,firstGem.col,7.0,false);onCelebrate?.();}
    updateMosaicHUD(g,g.combo>1?`Каскад ×${g.combo}! +${pts} очков!`:`Собрано ${m.size} рун! +${pts} очков`);
    renderMosaicBoard(g);
    setTimeout(()=>{
      if(!active||active.type!=='mosaic'||active.ended)return;
      for(const idx of m)g.board[idx]=-1;
      for(let c=0;c<6;c++){
        let write=5;
        for(let r=5;r>=0;r--){
          if(g.board[r*6+c]>=0){g.board[write*6+c]=g.board[r*6+c];if(write!==r)g.board[r*6+c]=-1;write--;}
        }
        while(write>=0){g.board[write*6+c]=Math.floor(Math.random()*5);write--;}
      }
      resolveMosaicCascade(g);
    },260);
  }
  function startMosaicGame(){
    const g={type:'mosaic',moves:16,score:0,combo:0,selected:null,busy:false,flashSet:null,board:fillMosaicBoard()};
    active=g;
    els.hudTitle.textContent='Мозаика Рун';
    updateMosaicHUD(g,'Меняй соседние руны местами — собирай линии по 3, 4 и 5 в ряд!');
    renderMosaicBoard(g);
    els.hud.hidden=false;
    els.runeBar.hidden=true;
    els.actionBar.hidden=true;
    if(els.mosaicWrap)els.mosaicWrap.hidden=false;
    onStateChange?.('mosaic');
  }

  // =========================================================================
  // GAME 8: STORM DASH («Гонка сквозь Шторм» — High-Speed Lightning Challenge!)
  // =========================================================================
  function spawnStormObj(g){
    const portrait=innerWidth<innerHeight;
    const isHazard=Math.random()<.30;
    const grp=new T.Group();
    const ang=Math.random()*Math.PI*2;
    const rad=(portrait?1.8:2.2)+Math.random()*1.8;
    const baseY=1.4+Math.random()*2.0;
    const col=isHazard?0x6824b8:0xffe44d;
    const core=new T.Mesh(
      isHazard?new T.TorusKnotGeometry(.22,.075,28,6):new T.OctahedronGeometry(.28,0),
      new T.MeshStandardMaterial({color:col,emissive:isHazard?0x420e88:0xffaa14,emissiveIntensity:1.35,roughness:.18})
    );
    const halo=new T.Sprite(new T.SpriteMaterial({map:isHazard?softTex:goldTex,color:isHazard?0x9c4dff:0xfff088,transparent:true,blending:T.AdditiveBlending,depthWrite:false,opacity:.9}));
    halo.scale.setScalar(isHazard?1.25:1.35);
    const hit=new T.Mesh(new T.SphereGeometry(portrait?.72:.60,10,8),new T.MeshBasicMaterial({visible:false}));
    grp.add(core,halo,hit);
    root.add(grp);

    const item={grp,core,halo,hit,isHazard,ang,rad,baseY,speed:(.72+Math.random()*.55)*(Math.random()<.5?1:-1),phase:Math.random()*6.28,alive:true,born:0};
    hit.userData.onHit=()=>{
      if(!active||active.type!=='storm'||active.ended||!item.alive)return;
      item.alive=false;
      const wp=item.grp.getWorldPosition(new T.Vector3());
      root.remove(item.grp);
      const hi=hitTargets.indexOf(hit);if(hi>=0)hitTargets.splice(hi,1);
      const gi=g.objs.indexOf(item);if(gi>=0)g.objs.splice(gi,1);
      if(item.isHazard){
        g.lives--;g.combo=0;
        voice.play('fail');
        triggerFlash(wp,0x9933ff,5.0);
        burst(wp,0x9c4dff,24,3.2,1.1);
        updateStormHUD(g,'⚡ Ой! Тёмный вихрь сбил серию! Собирай только золотые молнии!');
        if(g.lives<=0){
          const sp=Math.max(12,Math.round(g.score/14));
          finishGame('storm',g.score,'Шторм утих!',sp,Math.max(14,g.caught*3),g.caught>0);
          return;
        }
      }else{
        g.caught++;g.combo=Math.min(6,g.combo+1);
        const pts=25*g.combo;
        g.score+=pts;
        voice.play('hit',g.combo);
        triggerFlash(wp,0xffe866,5.2);
        burst(wp,0xffe466,26,3.5,1.2);
        shockwave(wp,0xfff088,7.2,false);
        onFlyToRing?.(wp,g.combo>=3);
        updateStormHUD(g,`⚡ Молния ×${g.combo}! +${pts} очков!`);
      }
      spawnStormObj(g);
    };
    hitTargets.push(hit);
    g.objs.push(item);
  }
  function updateStormHUD(g,sub){
    els.hudStat.textContent=`⚡ ${g.caught} · Счёт: ${g.score}`+(g.combo>1?` · ×${g.combo}`:'');
    els.hudTimer.textContent=`${'♥'.repeat(g.lives)} · ${Math.ceil(Math.max(0,g.time))} с`;
    if(sub)els.hudSub.textContent=sub;
  }
  function startStormGame(){
    const g={type:'storm',time:30,lives:3,score:0,caught:0,combo:0,objs:[]};
    active=g;
    for(let i=0;i<6;i++)spawnStormObj(g);
    els.hudTitle.textContent='Гонка сквозь Шторм';
    updateStormHUD(g,'Лови ЗОЛОТЫЕ звёздные молнии ⚡ — не трогай фиолетовые вихри!');
    els.hud.hidden=false;
    els.runeBar.hidden=true;
    els.actionBar.hidden=true;
    onStateChange?.('storm');
  }

  // =========================================================================
  // START / INTERACTION / TICK
  // =========================================================================
  function startGame(type){
    voice.start();
    if(!progress.unlocked[type]){
      if(!unlockGame(type))return;
    }
    stopGame(false);
    if(els.sheet)els.sheet.hidden=true;
    if(type==='fire')startFireGame();
    else if(type==='forage')startForageGame();
    else if(type==='echo')startEchoGame();
    else if(type==='fireflies')startFirefliesGame();
    else if(type==='fishing')startFishingGame();
    else if(type==='rings')startRingsGame();
    else if(type==='mosaic')startMosaicGame();
    else if(type==='storm')startStormGame();
  }

  // Pointer click hit-test for 3D mini-game objects
  function handleTap(clientX,clientY){
    if(!active||active.ended)return false;
    if(active.type==='fishing'){triggerFishPull(active);return true;}
    if(!hitTargets.length)return false;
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
    }else if(active.type==='fireflies'){
      active.time-=dt;
      for(const b of active.bubbles){
        if(!b.alive)continue;
        b.born=Math.min(1,b.born+dt*3.2);
        b.y+=b.rise*dt;
        if(b.y>4.4)b.y=.35;
        b.grp.position.set(
          b.baseX+Math.sin(t*1.5+b.phase)*.48,
          b.y,
          b.baseZ+Math.cos(t*1.3+b.phase)*.42
        );
        b.grp.scale.setScalar(b.born*(.94+.09*Math.sin(t*3.8+b.phase)));
        b.core.rotation.y+=dt*3.0;
      }
      updateFirefliesHUD(active);
      if(active.time<=0){
        const sp=Math.max(10,Math.round(active.score/12));
        finishGame('fireflies',active.score,'Светлячки разлетелись по небу!',sp,Math.max(12,active.popped*2),true);
      }
    }else if(active.type==='fishing'){
      // Animate circling Cloud Koi below the pier!
      for(const s of active.swimmers){
        s.angle+=dt*s.speed;
        const r=active.state==='bite'?s.rad*.42:s.rad;
        const fx=active.bobBase.x+Math.cos(s.angle)*r;
        const fz=active.bobBase.z+Math.sin(s.angle)*r;
        s.mesh.position.set(fx,active.bobBase.y+s.yOff+Math.sin(t*3+s.angle)*.08,fz);
        s.mesh.rotation.y=-s.angle;
      }
      if(active.state==='waiting'){
        active.waitTimer-=dt;
        active.bobY=active.bobBase.y+Math.sin(t*3.2)*.07;
        active.ringMesh.scale.setScalar(1+.12*Math.sin(t*2.6));
        if(active.waitTimer<=0){
          active.state='bite';
          active.biteTimer=active.biteWindow;
          const roll=Math.random();
          active.curFishDef=roll<.15?FISH_TYPES[3]:roll<.42?FISH_TYPES[2]:roll<.72?FISH_TYPES[1]:FISH_TYPES[0];
          voice.play('chime',5);
          burst(active.bobber.position,0x99f2ff,14,2.2,.85);
          if(els.actionBtn){els.actionBtn.textContent='🎣 КЛЮЁТ! ТЯНИ СЕЙЧАС!';els.actionBtn.classList.add('bite-now');}
          updateFishingHUD(active,'⚡ КЛЮЁТ! Жми «ТЯНИ!» или тапай по экрану!');
        }
      }else if(active.state==='bite'){
        active.biteTimer-=dt;
        active.bobY=active.bobBase.y-.28+Math.sin(t*26)*.06;
        active.ringMesh.scale.setScalar(1.35+.35*Math.sin(t*18));
        if(active.biteTimer<=0){
          active.state='waiting';
          active.waitTimer=1.2+Math.random()*1.6;
          voice.play('fail');
          if(els.actionBtn){els.actionBtn.textContent='🎣 Сорвалась… ждём снова';els.actionBtn.classList.remove('bite-now');}
          updateFishingHUD(active,'Рыбка ушла в облака! Ждём следующую поклёвку…');
        }
      }
      active.bobber.position.y=active.bobY;
      active.lineGeo.setFromPoints([active.tipWorld,active.bobber.position]);
    }else if(active.type==='rings'){
      active.time-=dt;
      const item=active.activeRing;
      if(item&&item.alive){
        item.born=Math.min(1,item.born+dt*4);
        item.grp.scale.setScalar(item.born*(1+.06*Math.sin(t*5.5)));
        item.torus.rotation.z+=dt*2.4;
      }
      if(active.previewRing)active.previewRing.torus.rotation.z-=dt*1.2;
      updateRingsHUD(active);
      if(active.time<=0){
        const sp=Math.max(12,Math.round(active.score/14));
        finishGame('rings',active.score,active.ringCount>=6?'Повелитель небесных ветров!':'Полёт сквозь кольца завершён',sp,Math.max(14,active.ringCount*4),active.ringCount>0);
      }
    }else if(active.type==='storm'){
      active.time-=dt;
      for(const o of active.objs){
        if(!o.alive)continue;
        o.born=Math.min(1,o.born+dt*3.8);
        o.ang+=o.speed*dt;
        o.grp.position.set(Math.cos(o.ang)*o.rad,o.baseY+Math.sin(t*3.2+o.phase)*.36,Math.sin(o.ang)*o.rad);
        o.grp.scale.setScalar(o.born);
        o.core.rotation.y+=dt*(o.isHazard?4.5:3.2);
        o.core.rotation.x+=dt*2.2;
      }
      updateStormHUD(active);
      if(active.time<=0){
        const sp=Math.max(18,Math.round(active.score/13));
        finishGame('storm',active.score,active.caught>=8?'Повелитель молний!':'Шторм пройден!',sp,Math.max(18,active.caught*4),active.caught>0);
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
    unlockGame,
    setBonusProvider: fn => { bonusProvider = fn; },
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
