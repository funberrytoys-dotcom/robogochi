import * as T from 'three';

const TREE_KEY = 'toysberry.hearttree.v1';
const TRICK_KEY = 'toysberry.tricks.v1';

export const TREE_LEVELS = [
  { lv: 1,  name: 'Молодой росток',      cost: 0,   harvest: 5,  rewardMult: 1.00, scale: 1.00, desc: 'Тёплое Сердце в дупле · урожай 5 ✦ каждые 5 мин' },
  { lv: 2,  name: 'Живые корни',         cost: 30,  harvest: 8,  rewardMult: 1.05, scale: 1.03, desc: 'Светлячки у корней · +15% сытости от ягод' },
  { lv: 3,  name: 'Древо Дружбы',        cost: 60,  harvest: 12, rewardMult: 1.10, scale: 1.06, desc: '3 парящих рунных кристалла + гнёздышко · открывает средние трюки' },
  { lv: 4,  name: 'Поющее Древо',        cost: 100, harvest: 16, rewardMult: 1.15, scale: 1.09, desc: 'Золотой рунный круг у корней · +15% Искр в мини-играх' },
  { lv: 5,  name: 'Древо Архипелага',    cost: 150, harvest: 22, rewardMult: 1.20, scale: 1.12, desc: 'Светящиеся бутоны-фонарики · открывает погоду Древа' },
  { lv: 6,  name: 'Древо Хранителя',     cost: 220, harvest: 28, rewardMult: 1.25, scale: 1.15, desc: '6 орбитальных кристаллов · открывает Высшие трюки дракона' },
  { lv: 7,  name: 'Древо Ветров',        cost: 310, harvest: 36, rewardMult: 1.28, scale: 1.18, desc: 'Золотой рунный венец над кроной · +28% к наградам' },
  { lv: 8,  name: 'Звёздная Крона',      cost: 420, harvest: 45, rewardMult: 1.32, scale: 1.21, desc: '🌈 Открывает магию «Цветение и Звездопад» на острове!' },
  { lv: 9,  name: 'Древний Исполин',     cost: 560, harvest: 56, rewardMult: 1.36, scale: 1.24, desc: 'Двойное сияние Сердца · парящие золотые лепестки' },
  { lv: 10, name: 'Мировое Древо Сердца',cost: 750, harvest: 70, rewardMult: 1.45, scale: 1.27, desc: 'Двойная корона созвездий · +45% ко всем Искрам и урожаю!' }
];

export const TRICK_DEFS = [
  { id: 'bow',      icon: '🐾', title: 'Поклон и Урчание',       cost: 0,   minTree: 1, steps: ['Присесть', 'Наклон', 'Мурр!'],       desc: 'Ласковый поклон с золотым облаком искр',                bonus: '+15% настроения' },
  { id: 'flame',    icon: '🔥', title: 'Дыхание Пламени',        cost: 25,  minTree: 1, steps: ['Глубокий вдох', 'Жар в груди', 'Пламя!'], desc: 'Учится выдыхать ровную струю золотого огня',            bonus: '+15% к теплу Древа' },
  { id: 'fireball', icon: '☄️', title: 'Огненный Шар',           cost: 40,  minTree: 1, steps: ['Прицел', 'Сгусток огня', 'Залп!'],   desc: 'Запускает пылающий огненный шар высоко в небо',         bonus: '+15% очков в Мишенях' },
  { id: 'catch',    icon: '🫐', title: 'Ловля ягоды на лету',    cost: 65,  minTree: 1, steps: ['Подброс', 'Прыжок', 'Хвать!'],       desc: 'Подпрыгивает и ловит светящуюся ягоду пастью в воздухе', bonus: '+25% сытости от ягод' },
  { id: 'salute',   icon: '🎆', title: 'Огненный салют',         cost: 95,  minTree: 2, steps: ['Искра I', 'Искра II', 'Салют!'],     desc: 'Тройной праздничный залп стихийных искр в небо',        bonus: '+18% Искр в играх' },
  { id: 'roll',     icon: '🌀', title: 'Небесная бочка 360°',    cost: 140, minTree: 3, steps: ['Разбег', 'Взлёт', 'Бочка 360°!'],    desc: 'Взмывает в воздух и крутит идеальную бочку со звёздами', bonus: '×1.5 в Кольцах Ветра' },
  { id: 'festival', icon: '🏮', title: 'Зажечь все огни',        cost: 195, minTree: 4, steps: ['Зов Сердца', 'Волна', 'Сияние!'],    desc: 'Зажигает Древо, гирлянды и все фонари на острове разом', bonus: '+20% урожая Древа' },
  { id: 'dive',     icon: '🦅', title: 'Соколиное пике с рёвом', cost: 260, minTree: 6, steps: ['Высота', 'Сложить крылья', 'Рёв!'],  desc: 'Стремительное пикирование и могучий громовой рёв',       bonus: '+20% ко всем Искрам' }
];

export const MASTERY_RANKS = ['Неизучен', 'Новичок', 'Ученик', 'Умелец', 'Мастер', 'Грандмастер'];
export const MASTERY_XP_NEED = [0, 40, 80, 140, 220, 0]; // 480 total XP from Lv1 -> Lv5!
const TRAIN_COOLDOWN_MS = 25000;
const TRAIN_ENERGY_COST = 12;

const HARVEST_INTERVAL_MS = 300000; // Harvest ripens every 5 minutes (real idle growth!)

function loadTreeState() {
  try {
    const raw = JSON.parse(localStorage.getItem(TREE_KEY) || '{}');
    const norm = s => ({
      level: Math.min(10, Math.max(1, Number(s?.level) || 1)),
      lastHarvest: Number(s?.lastHarvest) || Date.now(),
      aura: typeof s?.aura === 'string' ? s.aura : (s?.blessing ? 'aurora' : 'off')
    });
    return { kochkar: norm(raw?.kochkar), moon: norm(raw?.moon) };
  } catch {
    const now = Date.now();
    return {
      kochkar: { level: 1, lastHarvest: now, aura: 'off' },
      moon: { level: 1, lastHarvest: now, aura: 'off' }
    };
  }
}

function loadTricks() {
  try {
    const raw = JSON.parse(localStorage.getItem(TRICK_KEY) || '{}');
    const out = {};
    for (const t of TRICK_DEFS) {
      const r = raw[t.id];
      const unlocked = t.cost === 0 ? true : Boolean(r?.unlocked);
      out[t.id] = {
        unlocked,
        mastery: Math.min(5, Math.max(unlocked ? 1 : 0, Number(r?.mastery) || (unlocked ? 1 : 0))),
        xp: Math.max(0, Number(r?.xp) || 0),
        lastTrain: Number(r?.lastTrain) || 0,
        reps: Number(r?.reps) || 0
      };
    }
    return out;
  } catch {
    const out = {};
    for (const t of TRICK_DEFS) {
      const unlocked = t.cost === 0;
      out[t.id] = { unlocked, mastery: unlocked ? 1 : 0, xp: 0, lastTrain: 0, reps: 0 };
    }
    return out;
  }
}

function makeGlowTex(c0, c1) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, c0); g.addColorStop(0.45, c1); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(c);
}

export function createTreeTricks(ctx) {
  const {
    scene, islands, games, voice, tweakStats, getStats, getActiveIsland,
    getCozyScore, onRunTrick, onTrickFeedback, onBloomChange, onIgniteLights
  } = ctx;

  const treeState = loadTreeState();
  const tricks = loadTricks();

  const saveTree = () => { try { localStorage.setItem(TREE_KEY, JSON.stringify(treeState)); } catch {} };
  const saveTricks = () => { try { localStorage.setItem(TRICK_KEY, JSON.stringify(tricks)); } catch {} };

  const root = new T.Group(); root.name = 'HeartTreeEvolutionRoot'; scene.add(root);
  const fxGroups = { kochkar: new T.Group(), moon: new T.Group() };
  root.add(fxGroups.kochkar, fxGroups.moon);

  const emGlow = makeGlowTex('rgba(210,255,235,1)', 'rgba(72,238,168,.50)');
  const ambGlow = makeGlowTex('rgba(255,244,200,1)', 'rgba(255,168,52,.55)');
  const moonGlow = makeGlowTex('rgba(244,226,255,1)', 'rgba(182,118,255,.55)');

  const emMat = new T.MeshStandardMaterial({ color: 0x56f0b0, emissive: 0x1ea870, emissiveIntensity: 1.05, roughness: 0.22 });
  const ambMat = new T.MeshStandardMaterial({ color: 0xffc858, emissive: 0xff8c1c, emissiveIntensity: 1.2, roughness: 0.24 });
  const moonMat = new T.MeshStandardMaterial({ color: 0xd496ff, emissive: 0x8640e0, emissiveIntensity: 1.1, roughness: 0.22 });
  const goldRingMat = new T.MeshStandardMaterial({ color: 0xffe6a0, emissive: 0xffae3c, emissiveIntensity: 1.15, metalness: 0.65, roughness: 0.22 });
  const fruitMat = new T.MeshStandardMaterial({ color: 0xffe47a, emissive: 0xffaa28, emissiveIntensity: 1.35, roughness: 0.18 });
  const nestMat = new T.MeshStandardMaterial({ color: 0x6b472b, roughness: 0.95 });

  const baseScales = {};
  for (const k of ['kochkar', 'moon']) {
    if (islands[k]?.tree) baseScales[k] = islands[k].tree.scale.x;
  }

  const anims = []; // { isle, kind, mesh, ... }
  const harvestFruits = { kochkar: new T.Group(), moon: new T.Group() };
  const starfallPts = { kochkar: null, moon: null };

  function makeCrystal(mat, r, h, tex, col) {
    const g = new T.Group();
    const m = new T.Mesh(new T.OctahedronGeometry(r, 0), mat);
    m.scale.set(1, h / (r * 2), 1);
    const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, color: col, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.78 }));
    sp.scale.setScalar(r * 4.8);
    g.add(m, sp);
    return g;
  }

  function clearGroup(g) { while (g.children.length) g.remove(g.children[0]); }

  function rebuildTreeVisuals(isleKey) {
    const cfg = islands[isleKey];
    if (!cfg || !cfg.tree) return;
    const isMoon = isleKey === 'moon';
    const st = treeState[isleKey];
    const lv = st.level;
    const def = TREE_LEVELS[lv - 1];
    const grp = fxGroups[isleKey];
    clearGroup(grp);
    for (let i = anims.length - 1; i >= 0; i--) {
      if (anims[i].isle === isleKey) anims.splice(i, 1);
    }

    // Scale Heart Tree smoothly with its level!
    if (baseScales[isleKey]) {
      cfg.tree.scale.setScalar(baseScales[isleKey] * def.scale);
    }

    const tx = cfg.treePos.x, tz = cfg.treePos.y, ty = cfg.baseY;
    const priMat = isMoon ? moonMat : emMat;
    const priTex = isMoon ? moonGlow : emGlow;
    const priCol = isMoon ? 0xdca8ff : 0x66f5be;

    // Lv 2+: Root fireflies dancing around trunk
    if (lv >= 2) {
      const n = lv >= 9 ? 10 : 5;
      for (let i = 0; i < n; i++) {
        const sp = new T.Sprite(new T.SpriteMaterial({ map: isMoon ? moonGlow : ambGlow, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.9 }));
        sp.scale.setScalar(0.38);
        grp.add(sp);
        anims.push({ isle: isleKey, kind: 'orbit', mesh: sp, cx: tx, cy: ty + 0.65 + (i % 3) * 0.45, cz: tz, r: 0.95 + (i % 2) * 0.42, angle: (i / n) * Math.PI * 2, speed: 0.85 + (i % 3) * 0.22 });
      }
    }

    // Lv 3+: Orbiting runic crystals + cozy canopy nest
    if (lv >= 3) {
      const n = lv >= 6 ? 6 : 3;
      for (let i = 0; i < n; i++) {
        const alt = i % 2 === 1;
        const c = makeCrystal(alt ? ambMat : priMat, 0.13, 0.40, alt ? ambGlow : priTex, alt ? 0xffcb66 : priCol);
        grp.add(c);
        anims.push({ isle: isleKey, kind: 'orbit', mesh: c, cx: tx, cy: ty + 2.45 + (lv - 3) * 0.08, cz: tz, r: 1.42 + (alt ? 0.22 : 0), angle: (i / n) * Math.PI * 2, speed: 0.62 + (i % 2) * 0.16 });
      }
      const nest = new T.Mesh(new T.TorusGeometry(0.26, 0.075, 7, 14), nestMat);
      nest.rotation.x = Math.PI / 2;
      nest.position.set(tx + 0.58, ty + 1.85, tz + 0.45);
      grp.add(nest);
    }

    // Lv 4+: Glowing ground Rune Ring at roots
    if (lv >= 4) {
      const ring = new T.Mesh(
        new T.RingGeometry(1.15, 1.32, 36),
        new T.MeshBasicMaterial({ color: isMoon ? 0xc88cff : 0x70f5be, transparent: true, opacity: 0.55, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(tx, ty + 0.04, tz);
      grp.add(ring);
      anims.push({ isle: isleKey, kind: 'spinFlat', mesh: ring, speed: 0.35 });
    }

    // Lv 5+: Hanging luminous canopy lantern buds
    if (lv >= 5) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3, r = 1.16;
        const bud = makeCrystal(ambMat, 0.085, 0.22, ambGlow, 0xffc65a);
        const by = ty + 2.18 + (i % 2) * 0.36;
        bud.position.set(tx + Math.cos(a) * r, by, tz + Math.sin(a) * r);
        grp.add(bud);
        anims.push({ isle: isleKey, kind: 'bob', mesh: bud, baseY: by, phase: i * 1.1, speed: 2.3 });
      }
    }

    // Lv 7+: Radiant spinning Druid Halo Crown (Lv 10 adds a second tilted celestial halo!)
    if (lv >= 7) {
      const crown = new T.Mesh(new T.TorusGeometry(1.22, 0.045, 10, 36), goldRingMat);
      crown.rotation.x = Math.PI / 2;
      crown.position.set(tx, ty + 3.95 * def.scale / 1.18, tz);
      grp.add(crown);
      anims.push({ isle: isleKey, kind: 'spinCrown', mesh: crown, speed: 0.95 });
      if (lv >= 10) {
        const crown2 = new T.Mesh(new T.TorusGeometry(1.52, 0.036, 10, 40), new T.MeshStandardMaterial({ color: priCol, emissive: priCol, emissiveIntensity: 1.25 }));
        crown2.rotation.set(Math.PI / 2 + 0.32, 0, 0);
        crown2.position.set(tx, ty + 4.15 * def.scale / 1.27, tz);
        grp.add(crown2);
        anims.push({ isle: isleKey, kind: 'spinCrown', mesh: crown2, speed: -0.72 });
      }
    }

    // Lv 5+ Aura: Falling magical starlight petals when aura is 'starfall' or 'aurora'!
    if (lv >= 5 && (st.aura === 'starfall' || st.aura === 'aurora')) {
      const cnt = st.aura === 'aurora' ? 54 : 34;
      const arr = new Float32Array(cnt * 3);
      const orig = [];
      for (let i = 0; i < cnt; i++) {
        const ox = cfg.center.x + (Math.random() - 0.5) * 9.5;
        const oz = cfg.center.z + (Math.random() - 0.5) * 8.5;
        const oy = ty + 0.6 + Math.random() * 5.2;
        arr[3 * i] = ox; arr[3 * i + 1] = oy; arr[3 * i + 2] = oz;
        orig.push([ox, oy, oz, Math.random() * 6.28]);
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(arr, 3));
      const pts = new T.Points(geo, new T.PointsMaterial({
        map: isMoon ? moonGlow : ambGlow,
        color: st.aura === 'aurora' ? (isMoon ? 0xe4b8ff : 0xffb8dc) : 0xffe488,
        size: st.aura === 'aurora' ? 0.44 : 0.38, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.92
      }));
      grp.add(pts);
      starfallPts[isleKey] = { pts, geo, arr, orig, baseY: ty };
    } else {
      starfallPts[isleKey] = null;
    }

    // Glowing golden harvest fruits (visible whenever harvest is ready!)
    const fg = harvestFruits[isleKey];
    clearGroup(fg);
    for (let i = 0; i < 4; i++) {
      const a = i * 1.55 + 0.4, r = 0.88 + (i % 2) * 0.25;
      const fruit = new T.Group();
      const sphere = new T.Mesh(new T.SphereGeometry(0.11, 10, 8), fruitMat);
      const halo = new T.Sprite(new T.SpriteMaterial({ map: ambGlow, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.92 }));
      halo.scale.setScalar(0.68);
      fruit.add(sphere, halo);
      const fy = ty + 2.05 + (i % 2) * 0.48;
      fruit.position.set(tx + Math.cos(a) * r, fy, tz + Math.sin(a) * r);
      fg.add(fruit);
      anims.push({ isle: isleKey, kind: 'bob', mesh: fruit, baseY: fy, phase: i * 1.7, speed: 3.1 });
    }
    grp.add(fg);

    if (isleKey === 'kochkar' && onBloomChange) {
      onBloomChange(lv >= 5 && (st.aura === 'sakura' || st.aura === 'aurora') ? 1 : 0);
    }
  }

  function getHarvestInfo(isleKey = getActiveIsland()) {
    const st = treeState[isleKey] || treeState.kochkar;
    const def = TREE_LEVELS[st.level - 1];
    const cozy = getCozyScore ? getCozyScore(isleKey) : 0;
    const cozyMult = 1 + Math.floor(cozy / 50) * 0.12 + (tricks.festival?.unlocked ? 0.20 : 0);
    const elapsed = Date.now() - st.lastHarvest;
    const cycles = Math.min(6, Math.floor(elapsed / HARVEST_INTERVAL_MS));
    const ready = cycles >= 1;
    const amount = Math.round(def.harvest * Math.max(1, cycles) * cozyMult);
    const secLeft = Math.max(0, Math.ceil((HARVEST_INTERVAL_MS - (elapsed % HARVEST_INTERVAL_MS)) / 1000));
    return { ready, amount, cycles, secLeft, cozy, cozyMult };
  }

  function collectHarvest(isleKey = getActiveIsland()) {
    const k = treeState[isleKey] ? isleKey : 'kochkar';
    const info = getHarvestInfo(k);
    if (!info.ready) return 0;
    const cfg = islands[k];
    treeState[k].lastHarvest = Date.now();
    saveTree();
    games.award(info.amount, Math.round(info.amount * 0.6));
    voice.play('win');
    cfg?.heart?.boost(1.5);
    if (cfg) {
      const hp = new T.Vector3(cfg.treePos.x, cfg.baseY + 2.3, cfg.treePos.y);
      games.burst(hp, 0xffe07a, 34, 3.2, 1.25);
      games.shockwave(hp, 0x72f5c4, 7.5, false);
    }
    tweakStats({ mood: 10, flame: 12 }, isleKey);
    return info.amount;
  }

  function upgradeTree(isleKey = getActiveIsland()) {
    const st = treeState[isleKey];
    if (st.level >= 10) return false;
    const nextDef = TREE_LEVELS[st.level];
    const prog = games.progress();
    if (prog.sparks < nextDef.cost) return false;
    prog.sparks -= nextDef.cost;
    st.level += 1;
    if (st.level === 5 && st.aura === 'off') st.aura = 'sakura';
    if (st.level >= 8) st.aura = 'aurora';
    saveTree();
    games.award(0, 22, false);
    voice.play('win');
    rebuildTreeVisuals(isleKey);
    const cfg = islands[isleKey];
    cfg?.heart?.boost(1.7);
    if (cfg) {
      const hp = new T.Vector3(cfg.treePos.x, cfg.baseY + 2.4, cfg.treePos.y);
      games.burst(hp, 0xffe48a, 42, 3.5, 1.35);
      games.burst(hp, 0x78f5c6, 26, 2.8, 1.1);
      games.shockwave(hp, 0xffe290, 9.2, false);
    }
    tweakStats({ health: 12, mood: 18, flame: 20, energy: 12 }, isleKey);
    return true;
  }

  const AURA_LABELS = { off: '🌤 Погода Древа: Обычная', sakura: '🌸 Погода Древа: Сакура', starfall: '✨ Погода Древа: Звездопад', aurora: '🌌 Погода Древа: Сияние' };
  function toggleBlessing(isleKey = getActiveIsland()) {
    const st = treeState[isleKey];
    if (st.level < 5) return false;
    const order = st.level >= 8 ? ['off', 'sakura', 'starfall', 'aurora'] : ['off', 'sakura', 'starfall'];
    st.aura = order[(order.indexOf(st.aura) + 1) % order.length];
    saveTree();
    rebuildTreeVisuals(isleKey);
    voice.play('chime', 4);
    const cfg = islands[isleKey];
    if (cfg) {
      games.burst(new T.Vector3(cfg.treePos.x, cfg.baseY + 2.6, cfg.treePos.y), 0xffb8dc, 26, 3.0, 1.1);
    }
    return st.aura;
  }

  function unlockTrick(trickId) {
    const def = TRICK_DEFS.find(t => t.id === trickId);
    const st = tricks[trickId];
    if (!def || !st || st.unlocked) return false;
    const curTreeLv = Math.max(treeState.kochkar.level, treeState.moon.level);
    if (curTreeLv < def.minTree) return false;
    const prog = games.progress();
    if (prog.sparks < def.cost) return false;
    prog.sparks -= def.cost;
    st.unlocked = true;
    st.mastery = 1;
    st.xp = 0;
    st.lastTrain = 0;
    saveTricks();
    games.award(0, 18, false);
    voice.play('win');
    return true;
  }

  function performTrick(trickId, closeModal = true, silentReward = false) {
    const def = TRICK_DEFS.find(t => t.id === trickId);
    const st = tricks[trickId];
    if (!def || !st || !st.unlocked) return false;
    st.reps = (st.reps || 0) + 1;
    // Repeating a trick on command gives a tiny +2 XP muscle-memory nudge (so real training stays essential!)
    if (!silentReward && st.mastery < 5) {
      addTrickXp(trickId, 2);
    } else {
      saveTricks();
    }
    if (closeModal) {
      const upgSheet = document.querySelector('#upgrade-sheet');
      if (upgSheet) upgSheet.hidden = true;
      const trkSheet = document.querySelector('#tricks-sheet');
      if (trkSheet) trkSheet.hidden = true;
    }
    const isleKey = getActiveIsland();
    if (trickId === 'festival' && onIgniteLights) onIgniteLights(isleKey);
    onRunTrick?.(trickId, isleKey, st.mastery);
    if (!silentReward) {
      games.award(0, 5, true); // Repeating tricks builds Bond & Mood, no free Sparks!
      tweakStats({ mood: 8, energy: -2 }, isleKey);
    }
    return true;
  }

  function addTrickXp(trickId, amount) {
    const st = tricks[trickId];
    if (!st || !st.unlocked || st.mastery >= 5) return { leveledUp: false, mastery: st?.mastery || 0 };
    st.xp += amount;
    let leveledUp = false;
    while (st.mastery < 5 && st.xp >= MASTERY_XP_NEED[st.mastery]) {
      st.xp -= MASTERY_XP_NEED[st.mastery];
      st.mastery += 1;
      leveledUp = true;
    }
    if (st.mastery >= 5) st.xp = 0;
    saveTricks();
    return { leveledUp, mastery: st.mastery };
  }

  // =========================================================================
  // INTERACTIVE 3-STEP 3D RHYTHM TRAINING DRILL (Long-Term Trick Mastery!)
  // =========================================================================
  let trainSession = null; // { trickId, step, totalXp, hits, pos, dir, speed, zoneCenter, zoneHalf }
  const trainBar = document.querySelector('#train-bar');
  const trainTitle = document.querySelector('#train-title');
  const trainStepLbl = document.querySelector('#train-step');
  const trainPips = document.querySelector('#train-pips');
  const trainCursor = document.querySelector('#train-cursor');
  const trainZone = document.querySelector('#train-zone');
  const trainHitBtn = document.querySelector('#train-hit');
  const trainCancelBtn = document.querySelector('#train-cancel');

  function stopTraining() {
    trainSession = null;
    if (trainBar) trainBar.hidden = true;
    document.body.classList.remove('in-train');
  }

  function refreshTrainUI() {
    if (!trainSession || !trainBar) return;
    const def = TRICK_DEFS.find(t => t.id === trainSession.trickId);
    const st = tricks[trainSession.trickId];
    if (trainTitle) trainTitle.textContent = `${def.icon} ${def.title} · Ур. ${st.mastery}/5`;
    const stepName = def.steps?.[trainSession.step] || `Шаг ${trainSession.step + 1}`;
    if (trainStepLbl) trainStepLbl.textContent = `Команда ${trainSession.step + 1}/3: «${stepName}»`;
    if (trainPips) {
      trainPips.innerHTML = [0, 1, 2].map(i => {
        const cls = i < trainSession.step ? (trainSession.hits[i] ? 'tp-ok' : 'tp-miss') : (i === trainSession.step ? 'tp-now' : '');
        return `<span class="train-pip ${cls}"></span>`;
      }).join('');
    }
    if (trainZone) {
      trainZone.style.left = `${(trainSession.zoneCenter - trainSession.zoneHalf) * 100}%`;
      trainZone.style.width = `${trainSession.zoneHalf * 200}%`;
    }
  }

  function startTraining(trickId) {
    const def = TRICK_DEFS.find(t => t.id === trickId);
    const st = tricks[trickId];
    if (!def || !st || !st.unlocked || st.mastery >= 5) return false;
    const isleKey = getActiveIsland();
    const curStats = getStats ? getStats(isleKey) : { energy: 100 };
    if ((curStats?.energy ?? 100) < TRAIN_ENERGY_COST) {
      voice.play('grumble');
      const hintEl = document.querySelector('#hint');
      if (hintEl) hintEl.textContent = '💤 Дракон устал — уложи его спать или угости ягодами перед тренировкой!';
      return false;
    }
    const cdLeft = Math.ceil((TRAIN_COOLDOWN_MS - (Date.now() - (st.lastTrain || 0))) / 1000);
    if (cdLeft > 0) {
      voice.play('grumble');
      const hintEl = document.querySelector('#hint');
      if (hintEl) hintEl.textContent = `⏳ Дай дракону передохнуть после трюка (${cdLeft} с)`;
      return false;
    }
    // Close sheets & open live 3D training drill!
    const upgSheet = document.querySelector('#upgrade-sheet');
    if (upgSheet) upgSheet.hidden = true;
    const trkSheet = document.querySelector('#tricks-sheet');
    if (trkSheet) trkSheet.hidden = true;

    const lv = st.mastery;
    trainSession = {
      trickId,
      step: 0,
      totalXp: 0,
      hits: [],
      pos: 0.08,
      dir: 1,
      speed: 0.85 + lv * 0.22, // Higher ranks move faster -> genuine skill curve!
      zoneCenter: 0.44 + Math.random() * 0.24,
      zoneHalf: Math.max(0.085, 0.165 - lv * 0.017) // Narrower sweet-spot at higher ranks!
    };
    if (trainBar) trainBar.hidden = false;
    document.body.classList.add('in-train');
    refreshTrainUI();
    voice.play('chime', 1);
    onTrickFeedback?.('ready', trickId, isleKey);
    return true;
  }

  function handleTrainTap() {
    if (!trainSession) return;
    const s = trainSession;
    const isleKey = getActiveIsland();
    const dist = Math.abs(s.pos - s.zoneCenter);
    let gained = 4, quality = 'miss';
    if (dist <= s.zoneHalf * 0.58) {
      gained = 18; quality = 'perfect';
      voice.play('chime', 4);
    } else if (dist <= s.zoneHalf * 1.18) {
      gained = 10; quality = 'good';
      voice.play('chime', 2);
    } else {
      gained = 4; quality = 'miss';
      voice.play('grumble');
    }
    s.totalXp += gained;
    s.hits.push(quality !== 'miss');
    onTrickFeedback?.(quality, s.trickId, isleKey);
    s.step += 1;

    if (s.step >= 3) {
      const id = s.trickId;
      const total = s.totalXp;
      const goodCount = s.hits.filter(Boolean).length;
      const st = tricks[id];
      st.lastTrain = Date.now();
      const { leveledUp, mastery } = addTrickXp(id, total);
      tweakStats({ energy: -TRAIN_ENERGY_COST, mood: goodCount >= 2 ? 14 : 6 }, isleKey);
      const earnedSparks = goodCount + (leveledUp ? 12 : 0);
      games.award(earnedSparks, 8 + goodCount * 4, earnedSparks === 0);
      stopTraining();
      if (id === 'festival' && onIgniteLights) onIgniteLights(isleKey);
      onRunTrick?.(id, isleKey, mastery, goodCount === 0);
      const def = TRICK_DEFS.find(t => t.id === id);
      const hintEl = document.querySelector('#hint');
      if (leveledUp) {
        voice.play('win');
        if (hintEl) hintEl.textContent = `🎉 Новый ранг трюка «${def.title}»: ${MASTERY_RANKS[mastery]} (★${mastery}/5)! +${earnedSparks} ✦`;
        onTrickFeedback?.('rankup', id, isleKey, mastery);
      } else {
        const need = MASTERY_XP_NEED[mastery] || 0;
        const left = Math.max(0, need - st.xp);
        if (hintEl) hintEl.textContent = `🎯 Тренировка +${total} XP${earnedSparks ? ` · +${earnedSparks} ✦` : ''}! До «${MASTERY_RANKS[mastery + 1] || 'Мастер'}» осталось ${left} XP`;
      }
      return;
    }
    // Prepare next rhythm step with slightly faster speed & fresh sweet spot
    s.speed += 0.16;
    s.zoneCenter = 0.28 + Math.random() * 0.44;
    refreshTrainUI();
  }

  trainHitBtn?.addEventListener('click', () => { voice.start(); handleTrainTap(); });
  trainCancelBtn?.addEventListener('click', () => { stopTraining(); });

  function pickAutoTrick() {
    // Autonomous repeat pool: tricks trained to at least Rank 2 (Ученик+)!
    const learned = TRICK_DEFS.filter(d => tricks[d.id]?.unlocked && tricks[d.id]?.mastery >= 2);
    if (!learned.length) return null;
    // Higher mastery tricks are more likely to be proudly shown off!
    const weighted = [];
    for (const d of learned) {
      const w = tricks[d.id].mastery;
      for (let i = 0; i < w; i++) weighted.push(d);
    }
    return weighted[Math.floor(Math.random() * weighted.length)];
  }

  function rewardMultiplier(isleKey = getActiveIsland()) {
    const def = TREE_LEVELS[(treeState[isleKey]?.level || 1) - 1];
    let mul = def.rewardMult;
    if (tricks.dive?.unlocked && tricks.dive.mastery >= 3) mul += 0.20;
    else if (tricks.dive?.unlocked) mul += 0.10;
    return mul;
  }

  function renderTreeTab(container, isleKey, onRefresh) {
    const st = treeState[isleKey];
    const curDef = TREE_LEVELS[st.level - 1];
    const nextDef = st.level < 10 ? TREE_LEVELS[st.level] : null;
    const sparks = games.progress().sparks;
    const harv = getHarvestInfo(isleKey);

    // 1. Hero Tree Level + Upgrade + Harvest + Weather Blessing Card!
    const hero = document.createElement('article');
    hero.className = 'upg-card';
    hero.style.gridColumn = '1 / -1';
    const pips = TREE_LEVELS.map(l => `<span class="up-pip${l.lv <= st.level ? ' on' : ''}">◆</span>`).join('');
    hero.innerHTML = `
      <div class="upg-top">
        <div class="upg-ico">🌳</div>
        <div class="upg-copy">
          <div class="upg-head">
            <h3>Древо Сердца · Ур. ${st.level}/10 — ${curDef.name}</h3>
            <span class="up-pips">${pips}</span>
          </div>
          <p class="upg-desc">
            ${curDef.desc}<br/>
            <b>Уют острова: ${harv.cozy}</b> (множитель урожая ×${harv.cozyMult.toFixed(2)}) · Бонус наград: <b>+${Math.round((curDef.rewardMult - 1) * 100)}%</b>
            ${nextDef ? `<br/>Следующий ур. ${nextDef.lv} (<b>${nextDef.name}</b>): ${nextDef.desc}` : '<br/><b>Достигнута вершина Мирового Древа!</b>'}
          </p>
        </div>
      </div>
      <div class="upg-foot" style="flex-wrap:wrap">
        <button type="button" class="upg-buy" id="tree-harvest-btn" ${harv.ready ? '' : 'disabled'}>
          ${harv.ready ? `✨ Собрать урожай · +${harv.amount} ✦` : `⏳ Урожай через ${harv.secLeft} с`}
        </button>
        ${st.level >= 5 ? `<button type="button" class="sky-chip" id="tree-bless-btn">${AURA_LABELS[st.aura] || AURA_LABELS.off}</button>` : ''}
        <button type="button" class="upg-buy" id="tree-lvlup-btn" ${!nextDef || sparks < nextDef.cost ? 'disabled' : ''}>
          ${nextDef ? `Улучшить до Ур. ${nextDef.lv} · ✦ ${nextDef.cost}` : 'Максимум Ур. 10 ✦'}
        </button>
      </div>`;
    hero.querySelector('#tree-harvest-btn')?.addEventListener('click', () => { collectHarvest(isleKey); onRefresh(); });
    hero.querySelector('#tree-bless-btn')?.addEventListener('click', () => { toggleBlessing(isleKey); onRefresh(); });
    hero.querySelector('#tree-lvlup-btn')?.addEventListener('click', () => { if (upgradeTree(isleKey)) onRefresh(); });
    container.append(hero);
  }

  function renderTricksTab(container, isleKey, onRefresh) {
    const sparks = games.progress().sparks;
    const maxTreeLv = Math.max(treeState.kochkar.level, treeState.moon.level);
    const curStats = getStats ? getStats(isleKey) : { energy: 100 };
    const energy = Math.round(curStats?.energy ?? 100);
    const now = Date.now();
    for (const def of TRICK_DEFS) {
      const st = tricks[def.id];
      const treeOk = maxTreeLv >= def.minTree;
      const canUnlock = !st.unlocked && treeOk && sparks >= def.cost;
      const stars = [0, 1, 2, 3, 4].map(i => `<span class="up-pip${i < st.mastery ? ' on' : ''}">★</span>`).join('');
      const need = MASTERY_XP_NEED[st.mastery] || 0;
      const pct = st.mastery >= 5 ? 100 : (need ? Math.min(100, Math.round((st.xp / need) * 100)) : 0);
      const cdLeft = Math.max(0, Math.ceil((TRAIN_COOLDOWN_MS - (now - (st.lastTrain || 0))) / 1000));
      const canTrain = st.unlocked && st.mastery < 5 && cdLeft === 0 && energy >= TRAIN_ENERGY_COST;
      const rankLabel = MASTERY_RANKS[st.mastery] || 'Новичок';

      const card = document.createElement('article');
      card.className = 'upg-card';
      card.innerHTML = `
        <div class="upg-top">
          <div class="upg-ico">${def.icon}</div>
          <div class="upg-copy">
            <div class="upg-head"><h3>${def.title}</h3><span class="up-pips">${stars}</span></div>
            <p class="upg-desc">
              ${def.desc}<br/>
              <b>Бонус (Ур. 3+):</b> ${def.bonus}
              ${!treeOk && !st.unlocked ? `<br/><span style="color:#ffae7a">Требуется Древо Ур. ${def.minTree}</span>` : ''}
            </p>
            ${st.unlocked ? `
              <div class="trk-xp-row">
                <div class="trk-xp-head"><span>${rankLabel} · Ур. ${st.mastery}/5</span><span>${st.mastery >= 5 ? 'Максимум ★' : `${st.xp} / ${need} XP`}</span></div>
                <div class="trk-xp-track"><div class="trk-xp-fill" style="width:${pct}%"></div></div>
              </div>
            ` : ''}
          </div>
        </div>
        <div class="upg-foot" style="gap:6px;flex-wrap:wrap">
          ${st.unlocked ? `
            <button type="button" class="sky-chip trk-show-btn">▶ Показать</button>
            <button type="button" class="upg-buy trk-train-btn" ${canTrain ? '' : 'disabled'}>
              ${st.mastery >= 5 ? 'Грандмастер ★5' : (cdLeft > 0 ? `⏳ Отдых ${cdLeft} с` : (energy < TRAIN_ENERGY_COST ? '💤 Нужна энергия' : `🎯 Тренировать (-${TRAIN_ENERGY_COST}⚡)`))}
            </button>
          ` : `
            <span class="upg-lv">${treeOk ? 'Новый урок' : `Древо Ур. ${def.minTree}`}</span>
            <button type="button" class="upg-buy trk-unlock-btn" ${canUnlock ? '' : 'disabled'}>Открыть урок · ✦ ${def.cost}</button>
          `}
        </div>`;

      card.querySelector('.trk-show-btn')?.addEventListener('click', () => {
        voice.start();
        performTrick(def.id, true, false);
      });
      card.querySelector('.trk-train-btn')?.addEventListener('click', () => {
        voice.start();
        startTraining(def.id);
      });
      card.querySelector('.trk-unlock-btn')?.addEventListener('click', () => {
        voice.start();
        if (unlockTrick(def.id)) onRefresh();
      });
      container.append(card);
    }
  }

  function renderTricksSheet() {
    const list = document.querySelector('#tricks-list');
    if (!list) return;
    const isleKey = getActiveIsland();
    const prog = games.progress();
    const curStats = getStats ? getStats(isleKey) : { energy: 100 };
    const learnedCnt = TRICK_DEFS.filter(d => tricks[d.id]?.unlocked).length;
    const masteredCnt = TRICK_DEFS.filter(d => tricks[d.id]?.mastery >= 5).length;
    const spEl = document.querySelector('#tricks-sparks');
    if (spEl) spEl.textContent = `✦ ${prog.sparks}`;
    const metaEl = document.querySelector('#tricks-meta');
    if (metaEl) {
      metaEl.innerHTML = `<span>🎪 Изучено: <b>${learnedCnt}/${TRICK_DEFS.length}</b> · Грандмастер: <b>${masteredCnt}</b></span><span>⚡ Энергия: <b>${Math.round(curStats?.energy ?? 100)}%</b></span>`;
    }
    list.innerHTML = '';
    renderTricksTab(list, isleKey, renderTricksSheet);
  }

  function openTricksSheet() {
    const sheet = document.querySelector('#tricks-sheet');
    if (!sheet) return;
    renderTricksSheet();
    sheet.hidden = false;
  }

  const harvestPill = document.querySelector('#harvest-pill');
  if (harvestPill) {
    harvestPill.onclick = () => {
      voice.start();
      const got = collectHarvest(getActiveIsland());
      if (got > 0) {
        const hintEl = document.querySelector('#hint');
        if (hintEl) hintEl.textContent = `✨ Собран урожай Древа Сердца: +${got} ✦ Искр!`;
      }
    };
  }
  let hudTick = 0;

  function update(dt, t) {
    // Animate live 3D trick training rhythm cursor smoothly!
    if (trainSession) {
      trainSession.pos += trainSession.dir * trainSession.speed * dt;
      if (trainSession.pos >= 0.96) { trainSession.pos = 0.96; trainSession.dir = -1; }
      else if (trainSession.pos <= 0.04) { trainSession.pos = 0.04; trainSession.dir = 1; }
      if (trainCursor) trainCursor.style.left = `${trainSession.pos * 100}%`;
    }
    hudTick += dt;
    if (hudTick > 0.6) {
      hudTick = 0;
      if (harvestPill) {
        const cur = getHarvestInfo(getActiveIsland());
        harvestPill.hidden = !cur.ready;
        if (cur.ready) harvestPill.textContent = `✨ Урожай +${cur.amount} ✦`;
      }
      // Refresh cooldown timers live if the Tricks Sheet is currently open!
      const trkSheet = document.querySelector('#tricks-sheet');
      if (trkSheet && !trkSheet.hidden) renderTricksSheet();
    }
    for (const k of ['kochkar', 'moon']) {
      const info = getHarvestInfo(k);
      if (harvestFruits[k]) harvestFruits[k].visible = info.ready;
      const sf = starfallPts[k];
      if (sf) {
        const arr = sf.arr, orig = sf.orig;
        for (let i = 0; i < orig.length; i++) {
          const [ox, , oz, ph] = orig[i];
          const fallY = ((5.2 - ((t * 0.65 + ph) % 5.2)) + sf.baseY + 0.25);
          arr[3 * i] = ox + Math.sin(t * 1.1 + ph) * 0.45;
          arr[3 * i + 1] = fallY;
          arr[3 * i + 2] = oz + Math.cos(t * 0.9 + ph) * 0.40;
        }
        sf.geo.attributes.position.needsUpdate = true;
      }
    }
    for (const a of anims) {
      if (a.kind === 'orbit') {
        const ang = a.angle + t * a.speed;
        a.mesh.position.set(a.cx + Math.cos(ang) * a.r, a.cy + Math.sin(t * 2.1 + a.angle) * 0.16, a.cz + Math.sin(ang) * a.r);
        a.mesh.rotation.y = -ang;
      } else if (a.kind === 'bob') {
        a.mesh.position.y = a.baseY + Math.sin(t * a.speed + a.phase) * 0.09;
      } else if (a.kind === 'spinFlat') {
        a.mesh.rotation.z += dt * a.speed;
      } else if (a.kind === 'spinCrown') {
        a.mesh.rotation.z += dt * a.speed;
      }
    }
  }

  // Initial build for both islands
  rebuildTreeVisuals('kochkar');
  if (islands.moon) rebuildTreeVisuals('moon');

  return {
    update,
    upgradeTree,
    collectHarvest,
    toggleBlessing,
    unlockTrick,
    performTrick,
    startTraining,
    stopTraining,
    isTraining: () => Boolean(trainSession),
    pickAutoTrick,
    openTricksSheet,
    renderTricksSheet,
    getHarvestInfo,
    rewardMultiplier,
    hasTrick: id => Boolean(tricks[id]?.unlocked),
    trickMastery: id => tricks[id]?.mastery || 0,
    treeLevel: (k = getActiveIsland()) => treeState[k]?.level || 1,
    renderTreeTab,
    renderTricksTab,
    state: () => ({ treeState, tricks })
  };
}
