import * as T from 'three';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = x => {
  x = clamp(x, 0, 1);
  return x * x * (3 - 2 * x);
};
const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

function makeGlowSpriteTexture(stops) {
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(48, 48, 2, 48, 48, 46);
  for (const [p, col] of stops) grad.addColorStop(p, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, 96, 96);
  return new T.CanvasTexture(c);
}

/**
 * Two full interactive 3D minigames directly on Kochkar's island:
 *  1. "Ягода в пасть" (berry) — catch the opening moment to toss berries into Kochkar's jaw.
 *  2. "Огненный тир" (fire)  — grounded by his lame wing, Kochkar blasts floating rune targets with fire.
 */
export function createMinigames({ scene, camera, canvas, controls, nav, surface, voice, motion, onPuff }) {
  const root = new T.Group();
  root.visible = false;
  scene.add(root);

  // Shared particle burst system (sparks, berry juice, target splinters)
  const MAX_SPARKS = 48;
  const sparkGeo = new T.IcosahedronGeometry(0.065, 0);
  const sparkMat = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 });
  const sparkMesh = new T.InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS);
  sparkMesh.frustumCulled = false;
  sparkMesh.count = 0;
  const sparkDummy = new T.Object3D();
  const sparkColor = new T.Color(0xffd166);
  for (let i = 0; i < MAX_SPARKS; i++) sparkMesh.setColorAt(i, sparkColor);
  root.add(sparkMesh);
  const sparks = [];

  function burst(pos, count, colors, speed = 2.8, life = 0.72) {
    for (let i = 0; i < count; i++) {
      if (sparks.length >= MAX_SPARKS) sparks.shift();
      const a = Math.random() * Math.PI * 2;
      const el = (Math.random() - 0.15) * Math.PI * 0.7;
      const sp = speed * (0.45 + Math.random() * 0.85);
      sparks.push({
        x: pos.x, y: pos.y, z: pos.z,
        vx: Math.cos(a) * Math.cos(el) * sp,
        vy: Math.sin(el) * sp + 1.1,
        vz: Math.sin(a) * Math.cos(el) * sp,
        age: 0, life: life * (0.75 + Math.random() * 0.5),
        size: 0.55 + Math.random() * 0.9,
        color: colors[i % colors.length]
      });
    }
  }

  // ---------------------------------------------------------------------------
  // BERRY GAME 3D PROPS (ready berry + thrown parabolic berry)
  // ---------------------------------------------------------------------------
  function buildBerryMesh() {
    const g = new T.Group();
    const bMat = new T.MeshStandardMaterial({ color: 0xe32d53, emissive: 0x520918, emissiveIntensity: 0.45, roughness: 0.32 });
    const lMat = new T.MeshStandardMaterial({ color: 0x58a644, roughness: 0.6 });
    const core = new T.Mesh(new T.SphereGeometry(0.115, 14, 10), bMat);
    g.add(core);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI * 0.5 + 0.4;
      const nub = new T.Mesh(new T.SphereGeometry(0.068, 10, 8), bMat);
      nub.position.set(Math.cos(a) * 0.065, -0.025 + (i % 2) * 0.04, Math.sin(a) * 0.065);
      g.add(nub);
    }
    const leaf1 = new T.Mesh(new T.SphereGeometry(0.08, 8, 6), lMat);
    leaf1.scale.set(0.65, 0.22, 1.45);
    leaf1.position.set(0.02, 0.12, 0.02);
    leaf1.rotation.y = 0.5;
    g.add(leaf1);
    return g;
  }

  const readyBerry = buildBerryMesh();
  const thrownBerry = buildBerryMesh();
  readyBerry.visible = false;
  thrownBerry.visible = false;
  root.add(readyBerry, thrownBerry);

  // Subtle glowing mouth cue halo during berry open window
  const cueTex = makeGlowSpriteTexture([
    [0, 'rgba(255,220,130,0.65)'],
    [0.45, 'rgba(255,155,65,0.28)'],
    [1, 'rgba(255,120,40,0)']
  ]);
  const mouthCue = new T.Sprite(new T.SpriteMaterial({
    map: cueTex, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0
  }));
  mouthCue.visible = false;
  root.add(mouthCue);

  // ---------------------------------------------------------------------------
  // FIRE TARGET GAME 3D PROPS (floating rune targets, fireball, 3D aim reticle)
  // ---------------------------------------------------------------------------
  const fireTex = makeGlowSpriteTexture([
    [0, 'rgba(255,248,196,0.96)'],
    [0.22, 'rgba(255,180,55,0.78)'],
    [0.55, 'rgba(255,82,16,0.34)'],
    [1, 'rgba(220,38,8,0)']
  ]);

  function buildTargetMesh() {
    const g = new T.Group();
    // Outer stone-wood ring
    const ring = new T.Mesh(
      new T.TorusGeometry(0.46, 0.065, 10, 24),
      new T.MeshStandardMaterial({ color: 0x5c4637, roughness: 0.78, metalness: 0.1 })
    );
    g.add(ring);
    // Warm parchment face disc
    const disc = new T.Mesh(
      new T.CylinderGeometry(0.42, 0.42, 0.06, 20),
      new T.MeshStandardMaterial({ color: 0xf4dec0, emissive: 0x4f2a14, emissiveIntensity: 0.32, roughness: 0.65 })
    );
    disc.rotation.x = Math.PI / 2;
    g.add(disc);
    // Painted concentric bullseye rings (front & back)
    const redMat = new T.MeshBasicMaterial({ color: 0xd93c2a });
    const goldMat = new T.MeshBasicMaterial({ color: 0xffc857 });
    for (const s of [-1, 1]) {
      const r1 = new T.Mesh(new T.RingGeometry(0.20, 0.33, 20), redMat);
      r1.position.z = s * 0.036;
      if (s < 0) r1.rotation.y = Math.PI;
      g.add(r1);
      const bull = new T.Mesh(new T.CircleGeometry(0.14, 16), goldMat);
      bull.position.z = s * 0.038;
      if (s < 0) bull.rotation.y = Math.PI;
      g.add(bull);
    }
    // Glowing floating charm halo
    const glow = new T.Sprite(new T.SpriteMaterial({
      map: fireTex, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.48
    }));
    glow.scale.setScalar(1.35);
    g.add(glow);
    g.userData.glow = glow;
    return g;
  }

  // Aim reticle in 3D space
  const reticle = new T.Group();
  const retOuter = new T.Mesh(
    new T.RingGeometry(0.24, 0.30, 28),
    new T.MeshBasicMaterial({ color: 0xffcf70, transparent: true, opacity: 0.88, side: T.DoubleSide, depthTest: false })
  );
  const retInner = new T.Mesh(
    new T.CircleGeometry(0.06, 16),
    new T.MeshBasicMaterial({ color: 0xff6b26, transparent: true, opacity: 0.92, side: T.DoubleSide, depthTest: false })
  );
  reticle.add(retOuter, retInner);
  reticle.renderOrder = 60;
  reticle.visible = false;
  root.add(reticle);

  // Dynamic 3D fireball with core, ember puffs, and moving point light
  const fireball = new T.Group();
  const fbCore = new T.Mesh(
    new T.IcosahedronGeometry(0.18, 1),
    new T.MeshBasicMaterial({ color: 0xfff3b0 })
  );
  const fbShell = new T.Mesh(
    new T.IcosahedronGeometry(0.27, 1),
    new T.MeshBasicMaterial({ color: 0xff6a14, transparent: true, opacity: 0.72 })
  );
  const fbLight = new T.PointLight(0xff7d1c, 0, 7.5, 1.5);
  fireball.add(fbCore, fbShell, fbLight);
  const fbTrail = [];
  for (let i = 0; i < 8; i++) {
    const sp = new T.Sprite(new T.SpriteMaterial({
      map: fireTex, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.85
    }));
    fireball.add(sp);
    fbTrail.push(sp);
  }
  fireball.visible = false;
  root.add(fireball);

  // ---------------------------------------------------------------------------
  // DOM ELEMENTS (bound lazily from scene.html)
  // ---------------------------------------------------------------------------
  const elHud = document.querySelector('#game-hud');
  const elTitle = document.querySelector('#game-title');
  const elStats = document.querySelector('#game-stats');
  const elExit = document.querySelector('#game-exit');
  const elCard = document.querySelector('#game-card');
  const elCardTitle = document.querySelector('#game-card-title');
  const elCardDesc = document.querySelector('#game-card-desc');
  const elCardScore = document.querySelector('#game-card-score');
  const elStartBtn = document.querySelector('#game-start');
  const elReplayBtn = document.querySelector('#game-replay');
  const elSwitchBtn = document.querySelector('#game-switch');
  const elCloseBtn = document.querySelector('#game-close');
  const elControls = document.querySelector('#game-controls');
  const elTossBtn = document.querySelector('#game-toss');
  const elMeterFill = document.querySelector('#game-meter-fill');
  const elMeterWrap = document.querySelector('#game-meter');
  const elControlHint = document.querySelector('#game-control-hint');
  const elToast = document.querySelector('#game-toast');
  const elFooter = document.querySelector('footer');
  const elMood = document.querySelector('#mood');

  let toastTimer = 0;
  function showToast(text, tone = 'gold') {
    if (!elToast) return;
    elToast.textContent = text;
    elToast.dataset.tone = tone;
    elToast.hidden = false;
    toastTimer = 1.25;
  }

  // ---------------------------------------------------------------------------
  // STATE MACHINE
  // ---------------------------------------------------------------------------
  let active = null;        // null | 'berry' | 'fire'
  let stage = 'idle';       // 'idle' | 'intro' | 'play' | 'result'
  let gameTime = 0;
  let score = 0;
  let streak = 0;
  let bestStreak = 0;

  // Saved island state to restore cleanly upon exit
  const savedCamPos = new T.Vector3();
  const savedCamTarget = new T.Vector3();
  let savedOrbitEnabled = true;
  let onExitCallback = null;

  // Camera framing targets during minigames
  const camGoalPos = new T.Vector3();
  const camGoalLook = new T.Vector3();
  const dragonAnchor = new T.Vector2(0, 0.12);
  let dragonDesiredYaw = -0.35;
  let aimYaw = 0;
  let aimPitch = 0;
  let fireIntensity = 0;

  // Berry game specifics
  const BERRY_TOTAL = 5;
  let berriesLeft = BERRY_TOTAL;
  let mouthState = 'closed'; // 'closed' | 'telegraph' | 'open' | 'closing'
  let mouthTimer = 0;
  let mouthDur = 1.1;
  let openAmt = 0;
  let chewTimer = 0;
  let proudTimer = 0;
  let missTimer = 0;
  let berryFlight = null; // { mode: 'arc'|'bounce', t, dur, p0, p1, vel, pos }

  // Fire game specifics
  const FIRE_TOTAL_TARGETS = 6;
  const FIRE_TOTAL_SHOTS = 9;
  let shotsLeft = FIRE_TOTAL_SHOTS;
  let waveIndex = 0;
  let targets = []; // { mesh, basePos, pos, phase, mode, alive, radius, spawnU }
  let activeFireball = null; // { pos, vel, targetPt, age, maxAge }
  let fireAnimAge = -1;
  const FIRE_ANIM_DUR = 0.72;
  let pendingShotTarget = null;
  let draggingAim = false;
  let pointerStart = null;
  const aimPoint3D = new T.Vector3(0, 2.0, -3.5);
  const raycaster = new T.Raycaster();
  const ndc = new T.Vector2();
  const tmpV = new T.Vector3();
  const tmpV2 = new T.Vector3();
  const mouthWorldPos = new T.Vector3();
  const mouthWorldDir = new T.Vector3();

  function clearTargets() {
    for (const t of targets) root.remove(t.mesh);
    targets = [];
  }

  function spawnWave(waveIdx, anchorPos, baseYaw, groundY) {
    clearTargets();
    const portrait = camera.aspect < 0.78;
    const spread = portrait ? 1.85 : 2.95;
    const fwd = new T.Vector3(Math.sin(baseYaw), 0, Math.cos(baseYaw));
    const right = new T.Vector3(Math.cos(baseYaw), 0, -Math.sin(baseYaw));
    const configs = [
      // Wave 0: two calm hovering targets
      [
        { side: -0.68, dist: 5.0, h: 2.05, mode: 'bob', phase: 0.2 },
        { side: 0.72, dist: 5.3, h: 2.55, mode: 'bob', phase: 2.1 }
      ],
      // Wave 1: gentle horizontal drift
      [
        { side: -0.55, dist: 5.4, h: 2.45, mode: 'sway', phase: 0.6 },
        { side: 0.62, dist: 5.6, h: 1.95, mode: 'sway', phase: 3.4 }
      ],
      // Wave 2: lively wind figure-8
      [
        { side: -0.48, dist: 5.5, h: 2.75, mode: 'loop', phase: 0.0 },
        { side: 0.56, dist: 5.7, h: 2.05, mode: 'loop', phase: 2.4 }
      ]
    ];
    const list = configs[waveIdx % configs.length];
    for (const cfg of list) {
      const mesh = buildTargetMesh();
      const basePos = new T.Vector3(anchorPos.x, groundY + cfg.h, anchorPos.y)
        .addScaledVector(fwd, cfg.dist)
        .addScaledVector(right, cfg.side * spread);
      mesh.position.copy(basePos);
      mesh.scale.setScalar(0.01);
      root.add(mesh);
      targets.push({
        mesh,
        basePos,
        pos: basePos.clone(),
        right: right.clone(),
        phase: cfg.phase,
        mode: cfg.mode,
        alive: true,
        radius: 0.78,
        spawnU: 0
      });
    }
  }

  function updateHud() {
    if (!active) return;
    if (active === 'berry') {
      elTitle.textContent = 'Ягода в пасть';
      elStats.textContent = `Поймал: ${score}/${BERRY_TOTAL} · Осталось: ${berriesLeft}`;
    } else {
      elTitle.textContent = 'Огненный тир';
      elStats.textContent = `Мишени: ${score}/${FIRE_TOTAL_TARGETS} · Огонь: ${shotsLeft}`;
    }
  }

  function showIntro() {
    stage = 'intro';
    elCard.hidden = false;
    elCardScore.hidden = true;
    elStartBtn.hidden = false;
    elReplayBtn.hidden = true;
    elSwitchBtn.hidden = true;
    elControls.hidden = true;
    if (active === 'berry') {
      elCardTitle.textContent = 'Ягода в пасть';
      elCardDesc.textContent = 'Поймай момент, когда Кочкарь широко откроет пасть, и брось ягоду касанием или свайпом вверх. Больное крыло не мешает хорошему аппетиту!';
      elMood.textContent = 'Ждёт угощения';
    } else {
      elCardTitle.textContent = 'Огненный тир';
      elCardDesc.textContent = 'Хромое крыло не пускает в небо — Кочкарь бьёт огнём прямо с острова! Коснись небесной мишени или наведи пальцем и отпусти.';
      elMood.textContent = 'Готовит огонь с земли';
    }
    updateHud();
  }

  function startPlay() {
    voice.start();
    stage = 'play';
    gameTime = 0;
    score = 0;
    streak = 0;
    bestStreak = 0;
    fireIntensity = 0;
    aimYaw = 0;
    aimPitch = 0;
    elCard.hidden = true;
    elControls.hidden = false;
    if (elToast) elToast.hidden = true;

    if (active === 'berry') {
      berriesLeft = BERRY_TOTAL;
      mouthState = 'closed';
      mouthTimer = 0;
      mouthDur = 0.85;
      openAmt = 0;
      chewTimer = 0;
      proudTimer = 0;
      missTimer = 0;
      berryFlight = null;
      readyBerry.visible = true;
      thrownBerry.visible = false;
      mouthCue.visible = true;
      reticle.visible = false;
      fireball.visible = false;
      elTossBtn.hidden = false;
      elMeterWrap.hidden = false;
      elControlHint.textContent = 'Коснись экрана или потяни вверх, когда пасть раскрыта';
      elMood.textContent = 'Присматривается к ягоде';
    } else {
      shotsLeft = FIRE_TOTAL_SHOTS;
      waveIndex = 0;
      activeFireball = null;
      fireAnimAge = -1;
      pendingShotTarget = null;
      readyBerry.visible = false;
      thrownBerry.visible = false;
      mouthCue.visible = false;
      fireball.visible = false;
      reticle.visible = true;
      elTossBtn.hidden = true;
      elMeterWrap.hidden = true;
      elControlHint.textContent = 'Коснись мишени или потяни пальцем — выстрел огнём';
      elMood.textContent = 'Выцеливает мишень';
      const gY = surface(dragonAnchor.x, dragonAnchor.y);
      spawnWave(0, dragonAnchor, dragonDesiredYaw, gY);
      if (targets[0]) aimPoint3D.copy(targets[0].basePos);
    }
    updateHud();
  }

  function showResult() {
    stage = 'result';
    readyBerry.visible = false;
    reticle.visible = false;
    mouthCue.visible = false;
    elControls.hidden = true;
    elCard.hidden = false;
    elCardScore.hidden = false;
    elStartBtn.hidden = true;
    elReplayBtn.hidden = false;
    elSwitchBtn.hidden = false;
    elSwitchBtn.textContent = active === 'berry' ? 'Огненный тир' : 'Ягода в пасть';

    if (active === 'berry') {
      elCardTitle.textContent = score >= 4 ? 'Отличный улов!' : score >= 2 ? 'Неплохой перекус!' : 'Ягоды улетели мимо';
      elCardScore.textContent = `${score} из ${BERRY_TOTAL} поймано` + (bestStreak >= 2 ? ` · Серия ×${bestStreak}` : '');
      elCardDesc.textContent = score >= 4
        ? 'Кочкарь сыто мурчит и гордо хлопает здоровым крылом, бережно прижимая раненое.'
        : score >= 2
          ? 'Старый каменный дракон доволен, хоть пара ягод и отскочила от бронированного носа.'
          : 'Кочкарь недовольно ворчит — попробуй бросать чуть раньше, в самом начале раскрытия пасти.';
      elMood.textContent = score >= 3 ? 'Довольно урчит' : 'Ворчит на промах';
      voice.play(score >= 3 ? 'purr' : 'grumble');
    } else {
      const hitAll = score >= FIRE_TOTAL_TARGETS;
      elCardTitle.textContent = hitAll ? 'Все мишени сбиты!' : score >= 3 ? 'Меткое пламя!' : 'Огонь утих';
      elCardScore.textContent = `${score} из ${FIRE_TOTAL_TARGETS} мишеней` + (bestStreak >= 2 ? ` · Серия ×${bestStreak}` : '');
      elCardDesc.textContent = hitAll
        ? 'Даже с больным крылом Кочкарь остаётся хозяином неба над своим островом!'
        : score >= 3
          ? 'Хорошая пристрелка с земли — каменный дракон уверенно держит оборону плато.'
          : 'Мишени увернулись на ветру. Нажимай прямо на фонарь, чтобы поймать его в огонь!';
      elMood.textContent = hitAll ? 'Победно рычит' : score >= 3 ? 'Довольно урчит' : 'Переводит дух';
      voice.play(hitAll ? 'roar' : score >= 3 ? 'purr' : 'grumble');
    }
  }

  function start(mode, dragonPos, dragonFacing, onExit) {
    voice.start();
    if (!active) {
      savedCamPos.copy(camera.position);
      savedCamTarget.copy(controls.target);
      savedOrbitEnabled = controls.enabled;
    }
    onExitCallback = onExit || onExitCallback;
    active = mode;
    root.visible = true;
    controls.enabled = false;
    elHud.hidden = false;
    if (elFooter) elFooter.hidden = true;
    clearTargets();
    sparks.length = 0;
    sparkMesh.count = 0;

    // Place Kochkar cleanly on a safe open spot near the center of the plateau
    dragonAnchor.copy(nav.nearest(new T.Vector2(0.05, 0.14)));
    if (mode === 'berry') {
      // Face camera side (southeast-front) so open jaw & wing asymmetry read dramatically
      dragonDesiredYaw = 0.42;
    } else {
      // Face open clear sky sector (northeast-right) where targets float against sunset horizon
      dragonDesiredYaw = -0.58;
    }

    showIntro();
  }

  function exit() {
    if (!active) return;
    active = null;
    stage = 'idle';
    root.visible = false;
    readyBerry.visible = false;
    thrownBerry.visible = false;
    mouthCue.visible = false;
    reticle.visible = false;
    fireball.visible = false;
    fbLight.intensity = 0;
    fireIntensity = 0;
    berryFlight = null;
    activeFireball = null;
    clearTargets();
    sparks.length = 0;
    sparkMesh.count = 0;

    elHud.hidden = true;
    elCard.hidden = true;
    elControls.hidden = true;
    if (elToast) elToast.hidden = true;
    if (elFooter) elFooter.hidden = false;

    camera.position.copy(savedCamPos);
    controls.target.copy(savedCamTarget);
    controls.enabled = savedOrbitEnabled;
    controls.update();

    if (onExitCallback) onExitCallback();
  }

  // ---------------------------------------------------------------------------
  // ACTIONS: BERRY TOSS & FIRE SHOT
  // ---------------------------------------------------------------------------
  function tossBerry() {
    if (active !== 'berry' || stage !== 'play') return false;
    if (berryFlight || berriesLeft <= 0) return false;
    voice.start();
    voice.play('toss');
    berriesLeft--;
    updateHud();

    // Launch from ready berry position toward Kochkar's live 3D mouth
    motion.getMouthWorld(mouthWorldPos, mouthWorldDir);
    const p0 = readyBerry.position.clone();
    const p1 = mouthWorldPos.clone().addScaledVector(mouthWorldDir, 0.08);
    p1.y -= 0.04;

    berryFlight = {
      mode: 'arc',
      t: 0,
      dur: 0.42,
      p0,
      p1,
      pos: p0.clone(),
      vel: new T.Vector3()
    };
    readyBerry.visible = false;
    thrownBerry.visible = true;
    thrownBerry.position.copy(p0);
    return true;
  }

  function screenToAimPoint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = (clientX - rect.left) / Math.max(1, rect.width);
    const y = (clientY - rect.top) / Math.max(1, rect.height);
    ndc.set(x * 2 - 1, 1 - y * 2);

    // First check generous screen-space magnetism onto any alive target (great for mobile thumbs!)
    let bestTarget = null;
    let bestPx = 56;
    for (const t of targets) {
      if (!t.alive) continue;
      tmpV.copy(t.pos).project(camera);
      const sx = (tmpV.x * 0.5 + 0.5) * rect.width + rect.left;
      const sy = (-tmpV.y * 0.5 + 0.5) * rect.height + rect.top;
      const d = Math.hypot(clientX - sx, clientY - sy);
      if (d < bestPx) {
        bestPx = d;
        bestTarget = t;
      }
    }
    if (bestTarget) return bestTarget.pos.clone();

    // Otherwise intersect a vertical aiming plane ~5.3m in front of Kochkar
    raycaster.setFromCamera(ndc, camera);
    const fwd = new T.Vector3(Math.sin(dragonDesiredYaw), 0, Math.cos(dragonDesiredYaw));
    const planeCenter = new T.Vector3(dragonAnchor.x, surface(dragonAnchor.x, dragonAnchor.y) + 2.0, dragonAnchor.y)
      .addScaledVector(fwd, 5.3);
    const plane = new T.Plane().setFromNormalAndCoplanarPoint(fwd.clone().negate(), planeCenter);
    const hit = new T.Vector3();
    if (raycaster.ray.intersectPlane(plane, hit)) {
      hit.y = clamp(hit.y, surface(dragonAnchor.x, dragonAnchor.y) + 0.6, surface(dragonAnchor.x, dragonAnchor.y) + 4.8);
      return hit;
    }
    return planeCenter;
  }

  function shootFireAt(targetPoint) {
    if (active !== 'fire' || stage !== 'play') return false;
    if (shotsLeft <= 0 || fireAnimAge >= 0 || activeFireball) return false;
    voice.start();
    shotsLeft--;
    updateHud();
    aimPoint3D.copy(targetPoint);
    pendingShotTarget = targetPoint.clone();
    fireAnimAge = 0;
    voice.play('crouch', 0.7);
    return true;
  }

  function launchFireball(targetPt) {
    motion.getMouthWorld(mouthWorldPos, mouthWorldDir);
    const startPos = mouthWorldPos.clone().addScaledVector(mouthWorldDir, 0.14);
    const dir = targetPt.clone().sub(startPos).normalize();
    activeFireball = {
      pos: startPos.clone(),
      vel: dir.multiplyScalar(13.2),
      targetPt: targetPt.clone(),
      age: 0,
      maxAge: 0.95
    };
    fireball.visible = true;
    fireball.position.copy(startPos);
    fireball.scale.setScalar(1);
    fbLight.intensity = 4.2;
    voice.play('fire', 1.05);
    if (onPuff) onPuff(0.55);
  }

  // ---------------------------------------------------------------------------
  // POINTER & BUTTON BINDINGS
  // ---------------------------------------------------------------------------
  if (elStartBtn) elStartBtn.onclick = () => startPlay();
  if (elReplayBtn) elReplayBtn.onclick = () => startPlay();
  if (elSwitchBtn) elSwitchBtn.onclick = () => {
    const next = active === 'berry' ? 'fire' : 'berry';
    start(next, dragonAnchor, dragonDesiredYaw, onExitCallback);
  };
  if (elExit) elExit.onclick = () => exit();
  if (elCloseBtn) elCloseBtn.onclick = () => exit();
  if (elTossBtn) elTossBtn.onclick = e => {
    e.stopPropagation();
    tossBerry();
  };

  function handlePointerDown(e) {
    if (!active || stage !== 'play') return false;
    pointerStart = { x: e.clientX, y: e.clientY, time: performance.now() };
    if (active === 'fire') {
      draggingAim = true;
      aimPoint3D.copy(screenToAimPoint(e.clientX, e.clientY));
    }
    return true;
  }

  function handlePointerMove(e) {
    if (!active || stage !== 'play') return false;
    if (active === 'fire' && draggingAim) {
      aimPoint3D.copy(screenToAimPoint(e.clientX, e.clientY));
      return true;
    }
    if (active === 'berry' && pointerStart) {
      // Swipe upward anywhere on canvas tosses immediately!
      if (pointerStart.y - e.clientY > 28) {
        pointerStart = null;
        tossBerry();
        return true;
      }
    }
    return false;
  }

  function handlePointerUp(e) {
    if (!active || stage !== 'play') return false;
    if (active === 'berry' && pointerStart) {
      const dy = pointerStart.y - e.clientY;
      const dist = Math.hypot(e.clientX - pointerStart.x, dy);
      pointerStart = null;
      if (dist < 22 || dy > 14) tossBerry();
      return true;
    }
    if (active === 'fire' && draggingAim) {
      draggingAim = false;
      pointerStart = null;
      const pt = screenToAimPoint(e.clientX, e.clientY);
      shootFireAt(pt);
      return true;
    }
    pointerStart = null;
    return false;
  }

  // ---------------------------------------------------------------------------
  // FRAME TICK
  // ---------------------------------------------------------------------------
  function update(dt, dragonPos, dragonFacing, groundY) {
    if (!active) return null;
    gameTime += dt;

    if (toastTimer > 0) {
      toastTimer -= dt;
      if (toastTimer <= 0 && elToast) elToast.hidden = true;
    }

    // Update particle bursts
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.age += dt;
      if (s.age >= s.life) {
        sparks.splice(i, 1);
        continue;
      }
      s.vy -= 5.2 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
    }
    sparkMesh.count = sparks.length;
    for (let i = 0; i < sparks.length; i++) {
      const s = sparks[i];
      const u = s.age / s.life;
      sparkDummy.position.set(s.x, s.y, s.z);
      sparkDummy.scale.setScalar(s.size * (1 - u));
      sparkDummy.rotation.set(s.age * 7, i, s.age * 5);
      sparkDummy.updateMatrix();
      sparkMesh.setMatrixAt(i, sparkDummy.matrix);
      sparkMesh.setColorAt(i, sparkColor.setHex(s.color));
    }
    if (sparks.length) {
      sparkMesh.instanceMatrix.needsUpdate = true;
      if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
    }

    const portrait = camera.aspect < 0.78;
    const camK = 1 - Math.exp(-dt * 4.5);

    // =========================================================================
    // BERRY TOSS UPDATE
    // =========================================================================
    if (active === 'berry') {
      const fwd = new T.Vector3(Math.sin(dragonDesiredYaw), 0, Math.cos(dragonDesiredYaw));
      const right = new T.Vector3(Math.cos(dragonDesiredYaw), 0, -Math.sin(dragonDesiredYaw));
      const dist = portrait ? 7.6 : 6.1;
      camGoalLook.set(dragonPos.x, groundY + (portrait ? 0.92 : 1.05), dragonPos.y);
      camGoalPos.copy(camGoalLook)
        .addScaledVector(fwd, dist * 0.92)
        .addScaledVector(right, dist * 0.36);
      camGoalPos.y = groundY + (portrait ? 1.85 : 1.72);
      camera.position.lerp(camGoalPos, camK);
      controls.target.lerp(camGoalLook, camK);
      camera.lookAt(controls.target);

      // Position ready berry cleanly in lower foreground
      if (readyBerry.visible) {
        const toCam = camera.position.clone().sub(controls.target).normalize();
        const camRight = new T.Vector3().crossVectors(new T.Vector3(0, 1, 0), toCam).normalize();
        const camUp = new T.Vector3().crossVectors(toCam, camRight).normalize();
        readyBerry.position.copy(camera.position)
          .addScaledVector(toCam, -2.05)
          .addScaledVector(camUp, portrait ? -0.58 : -0.44)
          .addScaledVector(camRight, 0.05 * Math.sin(gameTime * 2.5));
        readyBerry.rotation.y = gameTime * 1.9;
        readyBerry.rotation.z = 0.14 * Math.sin(gameTime * 3.1);
      }

      if (chewTimer > 0) chewTimer = Math.max(0, chewTimer - dt);
      if (proudTimer > 0) proudTimer = Math.max(0, proudTimer - dt);
      if (missTimer > 0) missTimer = Math.max(0, missTimer - dt);

      // Rhythmic mouth open/close state machine during play
      if (stage === 'play') {
        if (chewTimer > 0.15) {
          openAmt += (0 - openAmt) * (1 - Math.exp(-dt * 16));
        } else {
          mouthTimer += dt;
          if (mouthTimer >= mouthDur) {
            mouthTimer = 0;
            const roundTight = clamp((BERRY_TOTAL - berriesLeft) * 0.05, 0, 0.22);
            if (mouthState === 'closed') {
              mouthState = 'telegraph';
              mouthDur = 0.38;
            } else if (mouthState === 'telegraph') {
              mouthState = 'open';
              mouthDur = 1.08 - roundTight;
            } else if (mouthState === 'open') {
              mouthState = 'closing';
              mouthDur = 0.26;
            } else {
              mouthState = 'closed';
              mouthDur = 0.85 + Math.random() * 0.65;
            }
          }
          const mu = clamp(mouthTimer / Math.max(1e-4, mouthDur), 0, 1);
          let targetOpen = 0;
          if (mouthState === 'telegraph') targetOpen = 0.24 * smooth(mu);
          else if (mouthState === 'open') targetOpen = 0.85 + 0.15 * Math.sin(mu * Math.PI);
          else if (mouthState === 'closing') targetOpen = 0.85 * (1 - smooth(mu));
          openAmt += (targetOpen - openAmt) * (1 - Math.exp(-dt * 15));
        }

        // Update timing meter bar & glowing mouth cue
        if (elMeterFill) {
          elMeterFill.style.transform = `scaleX(${clamp(openAmt, 0.04, 1).toFixed(3)})`;
          elMeterFill.dataset.hot = openAmt >= 0.52 ? '1' : '0';
        }
        motion.getMouthWorld(mouthWorldPos, mouthWorldDir);
        mouthCue.position.copy(mouthWorldPos).addScaledVector(mouthWorldDir, 0.12);
        mouthCue.scale.setScalar(0.55 + 0.48 * openAmt);
        mouthCue.material.opacity = openAmt > 0.35 ? (openAmt - 0.35) * 0.95 : 0;

        // Track thrown berry slightly with Kochkar's head
        if (berryFlight && berryFlight.mode === 'arc') {
          berryFlight.t += dt;
          const u = clamp(berryFlight.t / berryFlight.dur, 0, 1);
          motion.getMouthWorld(mouthWorldPos, mouthWorldDir);
          const liveTarget = mouthWorldPos.clone().addScaledVector(mouthWorldDir, 0.06);
          liveTarget.y -= 0.04;
          berryFlight.pos.lerpVectors(berryFlight.p0, liveTarget, u);
          berryFlight.pos.y += Math.sin(Math.PI * u) * 1.15;
          thrownBerry.position.copy(berryFlight.pos);
          thrownBerry.rotation.x += dt * 11;
          thrownBerry.rotation.y += dt * 7;

          // Subtle head track toward approaching berry
          aimPitch = clamp(0.18 * Math.sin(Math.PI * u), -0.2, 0.3);

          if (u >= 1) {
            if (openAmt >= 0.46) {
              // CAUGHT IN MOUTH!
              score++;
              streak++;
              bestStreak = Math.max(bestStreak, streak);
              chewTimer = 1.15;
              proudTimer = 1.35;
              thrownBerry.visible = false;
              berryFlight = null;
              burst(liveTarget, 16, [0xffd166, 0xff6b8a, 0xfff1c1], 2.5, 0.65);
              voice.play('catch');
              if (streak >= 2) voice.play('purr', 0.72);
              showToast(openAmt >= 0.85 ? 'В самый раз! ★' : 'Точно в пасть!', 'good');
              elMood.textContent = 'Смакует ягоду';
              mouthState = 'closed';
              mouthTimer = 0;
              mouthDur = 0.75;
              updateHud();
            } else {
              // BOUNCED OFF CLOSED SNOUT!
              streak = 0;
              missTimer = 0.95;
              berryFlight.mode = 'bounce';
              berryFlight.t = 0;
              berryFlight.dur = 0.85;
              berryFlight.vel.copy(mouthWorldDir).multiplyScalar(2.4);
              berryFlight.vel.y = 2.0;
              berryFlight.vel.x += (Math.random() - 0.5) * 1.2;
              burst(liveTarget, 10, [0xe32d53, 0xa8927d], 1.9, 0.5);
              voice.play('miss');
              voice.play('grumble', 0.75);
              showToast('Пасть закрыта — отскок!', 'miss');
              elMood.textContent = 'Фыркает от промаха';
            }
          }
        } else if (berryFlight && berryFlight.mode === 'bounce') {
          berryFlight.t += dt;
          berryFlight.vel.y -= 7.8 * dt;
          berryFlight.pos.addScaledVector(berryFlight.vel, dt);
          const floorY = surface(berryFlight.pos.x, berryFlight.pos.z) + 0.09;
          if (berryFlight.pos.y < floorY) {
            berryFlight.pos.y = floorY;
            berryFlight.vel.y = Math.abs(berryFlight.vel.y) * 0.42;
            berryFlight.vel.x *= 0.65;
            berryFlight.vel.z *= 0.65;
          }
          thrownBerry.position.copy(berryFlight.pos);
          thrownBerry.rotation.x += dt * 8;
          if (berryFlight.t >= berryFlight.dur) {
            thrownBerry.visible = false;
            berryFlight = null;
          }
        } else {
          aimPitch *= Math.exp(-dt * 6);
          if (berriesLeft > 0 && chewTimer < 0.35 && missTimer < 0.3) {
            readyBerry.visible = true;
          } else if (berriesLeft <= 0 && chewTimer <= 0.05 && missTimer <= 0.05) {
            showResult();
          }
        }
      } else {
        openAmt += ((stage === 'intro' ? 0.16 : 0) - openAmt) * (1 - Math.exp(-dt * 6));
        mouthCue.material.opacity = 0;
      }

      fireIntensity = 0;
      return {
        phase: 'game_berry',
        anchor: dragonAnchor,
        desiredYaw: dragonDesiredYaw,
        aimYaw: 0,
        aimPitch,
        fireIntensity: 0,
        gamePose: {
          mode: 'berry',
          openAmt,
          chewAmt: chewTimer > 0 ? clamp(chewTimer / 0.85, 0, 1) : 0,
          proud: proudTimer > 0 ? clamp(proudTimer / 1.1, 0, 1) : 0,
          miss: missTimer > 0 ? clamp(missTimer / 0.8, 0, 1) : 0,
          snappy: true
        }
      };
    }

    // =========================================================================
    // FIRE TARGET PRACTICE UPDATE
    // =========================================================================
    if (active === 'fire') {
      const fwd = new T.Vector3(Math.sin(dragonDesiredYaw), 0, Math.cos(dragonDesiredYaw));
      const right = new T.Vector3(Math.cos(dragonDesiredYaw), 0, -Math.sin(dragonDesiredYaw));
      const backDist = portrait ? 7.4 : 6.1;
      camGoalLook.set(dragonPos.x, groundY + 1.65, dragonPos.y).addScaledVector(fwd, 2.8);
      camGoalPos.set(dragonPos.x, groundY + (portrait ? 3.15 : 2.75), dragonPos.y)
        .addScaledVector(fwd, -backDist)
        .addScaledVector(right, portrait ? 1.55 : 2.35);
      camera.position.lerp(camGoalPos, camK);
      controls.target.lerp(camGoalLook, camK);
      camera.lookAt(controls.target);

      if (proudTimer > 0) proudTimer = Math.max(0, proudTimer - dt);

      // Animate floating rune targets
      let aliveCount = 0;
      for (const t of targets) {
        if (!t.alive) continue;
        aliveCount++;
        t.spawnU = clamp(t.spawnU + dt * 2.4, 0, 1);
        const sc = smooth(t.spawnU);
        const ph = gameTime * 1.45 + t.phase;
        t.pos.copy(t.basePos);
        if (t.mode === 'bob') {
          t.pos.y += Math.sin(ph) * 0.28;
        } else if (t.mode === 'sway') {
          t.pos.addScaledVector(t.right, Math.sin(ph * 0.85) * 0.85);
          t.pos.y += Math.cos(ph * 1.1) * 0.22;
        } else {
          t.pos.addScaledVector(t.right, Math.sin(ph * 1.05) * 0.95);
          t.pos.y += Math.sin(ph * 2.1) * 0.36;
        }
        t.mesh.position.copy(t.pos);
        t.mesh.scale.setScalar(sc);
        t.mesh.lookAt(dragonPos.x, t.pos.y, dragonPos.y);
        t.mesh.rotation.z = Math.sin(ph * 0.9) * 0.08;
        if (t.mesh.userData.glow) {
          t.mesh.userData.glow.material.opacity = 0.40 + 0.16 * Math.sin(gameTime * 5 + t.phase);
        }
      }

      // Advance wave or finish round
      if (stage === 'play') {
        if (aliveCount === 0 && !activeFireball && fireAnimAge < 0) {
          if (score >= FIRE_TOTAL_TARGETS) {
            showResult();
          } else {
            waveIndex++;
            const gY = surface(dragonAnchor.x, dragonAnchor.y);
            spawnWave(waveIndex, dragonAnchor, dragonDesiredYaw, gY);
            if (targets[0]) aimPoint3D.copy(targets[0].basePos);
            showToast(`Волна ${waveIndex + 1}!`, 'gold');
          }
        } else if (shotsLeft <= 0 && !activeFireball && fireAnimAge < 0 && stage === 'play') {
          showResult();
        }
      }

      // Compute head/neck aim angles toward aimPoint3D relative to Kochkar's facing
      const toAimX = aimPoint3D.x - dragonPos.x;
      const toAimZ = aimPoint3D.z - dragonPos.y;
      const toAimY = aimPoint3D.y - (groundY + 1.05);
      const horiz = Math.max(0.2, Math.hypot(toAimX, toAimZ));
      const worldAimYaw = Math.atan2(toAimX, toAimZ);
      const relYaw = clamp(angleDiff(worldAimYaw, dragonFacing), -0.82, 0.82);
      const relPitch = clamp(Math.atan2(toAimY, horiz), -0.35, 0.50);
      aimYaw += (relYaw - aimYaw) * (1 - Math.exp(-dt * 9.5));
      aimPitch += (relPitch - aimPitch) * (1 - Math.exp(-dt * 9.5));

      // Reticle floats at aimPoint3D facing camera
      if (reticle.visible) {
        reticle.position.copy(aimPoint3D);
        reticle.lookAt(camera.position);
        const pulse = 1 + 0.08 * Math.sin(gameTime * 6.5);
        reticle.scale.setScalar(pulse);
      }

      // Fire breath sequence (inhale -> release fireball -> recoil)
      let fireU = -1;
      if (fireAnimAge >= 0) {
        fireAnimAge += dt;
        fireU = clamp(fireAnimAge / FIRE_ANIM_DUR, 0, 1);
        fireIntensity = Math.sin(clamp((fireU - 0.05) / 0.72, 0, 1) * Math.PI);
        if (pendingShotTarget && fireU >= 0.30) {
          const targetPt = pendingShotTarget;
          pendingShotTarget = null;
          launchFireball(targetPt);
        }
        if (fireAnimAge >= FIRE_ANIM_DUR) {
          fireAnimAge = -1;
          fireU = -1;
        }
      } else {
        fireIntensity *= Math.exp(-dt * 7);
      }

      // Move active 3D fireball & test segment-vs-sphere collisions with floating targets (zero tunneling)
      if (activeFireball) {
        const prevPos = tmpV.copy(activeFireball.pos);
        activeFireball.age += dt;
        activeFireball.pos.addScaledVector(activeFireball.vel, dt);
        fireball.position.copy(activeFireball.pos);
        fbCore.rotation.set(gameTime * 12, gameTime * 9, 0);
        fbShell.rotation.set(-gameTime * 8, gameTime * 11, 0);
        const tailDir = activeFireball.vel.clone().normalize().negate();
        for (let i = 0; i < fbTrail.length; i++) {
          const f = i / (fbTrail.length - 1);
          fbTrail[i].position.copy(tailDir).multiplyScalar(0.12 + f * 0.95);
          fbTrail[i].position.x += Math.sin(gameTime * 24 + i * 1.9) * 0.06 * f;
          fbTrail[i].position.y += Math.cos(gameTime * 21 + i * 1.4) * 0.06 * f;
          fbTrail[i].scale.setScalar((0.68 - 0.44 * f) * (0.9 + 0.15 * Math.sin(gameTime * 26 + i)));
          fbTrail[i].material.opacity = 0.82 * (1 - f * 0.75);
        }

        const seg = tmpV2.copy(activeFireball.pos).sub(prevPos);
        const segLenSq = Math.max(1e-6, seg.lengthSq());
        let hitTarget = null;
        for (const t of targets) {
          if (!t.alive) continue;
          const proj = clamp(t.pos.clone().sub(prevPos).dot(seg) / segLenSq, 0, 1);
          const closest = prevPos.clone().addScaledVector(seg, proj);
          if (closest.distanceTo(t.pos) <= t.radius) {
            hitTarget = t;
            break;
          }
        }
        if (hitTarget) {
          hitTarget.alive = false;
          hitTarget.mesh.visible = false;
          score++;
          streak++;
          bestStreak = Math.max(bestStreak, streak);
          proudTimer = 1.1;
          burst(hitTarget.pos, 22, [0xffd166, 0xff7b22, 0xd93c2a, 0xf4dec0], 3.8, 0.85);
          voice.play('hit', 1.1);
          if (score >= FIRE_TOTAL_TARGETS) voice.play('roar', 0.92);
          showToast(streak >= 2 ? `Сбито! Серия ×${streak}` : 'Точное попадание!', 'good');
          elMood.textContent = 'Меткий огненный залп';
          activeFireball = null;
          fireball.visible = false;
          fbLight.intensity = 0;
          updateHud();
        } else if (activeFireball.age >= activeFireball.maxAge) {
          streak = 0;
          burst(activeFireball.pos, 10, [0xff8c2b, 0xffd166], 1.8, 0.45);
          activeFireball = null;
          fireball.visible = false;
          fbLight.intensity = 0;
          showToast('Огонь прошёл мимо', 'miss');
        }
      }

      // Smoothly turn Kochkar's body partially toward current aim
      const desiredBodyYaw = dragonDesiredYaw + clamp(angleDiff(worldAimYaw, dragonDesiredYaw), -0.45, 0.45);

      return {
        phase: 'game_fire',
        anchor: dragonAnchor,
        desiredYaw: desiredBodyYaw,
        aimYaw,
        aimPitch,
        fireIntensity,
        gamePose: {
          mode: 'fire',
          fireU,
          proud: proudTimer > 0 ? clamp(proudTimer / 0.9, 0, 1) : 0,
          snappy: true
        }
      };
    }

    return null;
  }

  // QA & debug inspection helpers
  function qaState() {
    return {
      active,
      stage,
      score,
      streak,
      berriesLeft,
      shotsLeft,
      openAmt,
      aliveTargets: targets.filter(t => t.alive).length,
      fireballActive: Boolean(activeFireball)
    };
  }

  function qaAction(cmd) {
    if (cmd === 'start' && stage === 'intro') {
      startPlay();
      return true;
    }
    if (cmd === 'toss' && active === 'berry' && stage === 'play') {
      return tossBerry();
    }
    if (cmd === 'shootFirst' && active === 'fire' && stage === 'play') {
      const t = targets.find(x => x.alive);
      if (t) return shootFireAt(t.pos.clone());
      return false;
    }
    if (cmd === 'replay' && stage === 'result') {
      startPlay();
      return true;
    }
    return false;
  }

  return {
    start,
    exit,
    update,
    isActive: () => Boolean(active),
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    qaState,
    qaAction
  };
}
