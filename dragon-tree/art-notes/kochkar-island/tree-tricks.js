import * as T from 'three';

const TREE_KEY = 'toysberry.hearttree.v1';
const TRICK_KEY = 'toysberry.tricks.v1';

export const TREE_LEVELS = [
  { lv: 1,  name: 'Молодой росток',      cost: 0,   harvest: 6,  rewardMult: 1.00, scale: 1.00, desc: 'Тёплое Сердце в дупле · пассивный урожай 6 ✦' },
  { lv: 2,  name: 'Живые корни',         cost: 18,  harvest: 9,  rewardMult: 1.05, scale: 1.03, desc: 'Светлячки у корней · +15% сытости от ягод' },
  { lv: 3,  name: 'Древо Дружбы',        cost: 30,  harvest: 12, rewardMult: 1.10, scale: 1.06, desc: '3 парящих рунных кристалла + гнёздышко · открывает средние трюки' },
  { lv: 4,  name: 'Поющее Древо',        cost: 45,  harvest: 15, rewardMult: 1.15, scale: 1.09, desc: 'Золотой рунный круг у корней · +15% Искр в мини-играх' },
  { lv: 5,  name: 'Древо Архипелага',    cost: 65,  harvest: 19, rewardMult: 1.20, scale: 1.12, desc: 'Светящиеся бутоны-фонарики · 🌱 Семя соседних островов' },
  { lv: 6,  name: 'Древо Хранителя',     cost: 90,  harvest: 24, rewardMult: 1.25, scale: 1.15, desc: '6 орбитальных кристаллов · открывает Высшие трюки дракона' },
  { lv: 7,  name: 'Древо Ветров',        cost: 120, harvest: 29, rewardMult: 1.28, scale: 1.18, desc: 'Золотой рунный венец над кроной · +28% к наградам' },
  { lv: 8,  name: 'Звёздная Крона',      cost: 160, harvest: 35, rewardMult: 1.32, scale: 1.21, desc: '🌈 Открывает магию «Цветение и Звездопад» на острове!' },
  { lv: 9,  name: 'Древний Исполин',     cost: 210, harvest: 41, rewardMult: 1.36, scale: 1.24, desc: 'Двойное сияние Сердца · парящие золотые лепестки' },
  { lv: 10, name: 'Мировое Древо Сердца',cost: 280, harvest: 50, rewardMult: 1.45, scale: 1.27, desc: 'Двойная корона созвездий · +45% ко всем Искрам и урожаю!' }
];

export const TRICK_DEFS = [
  { id: 'bow',       icon: '🐾', title: 'Поклон и Урчание',      cost: 0,  minTree: 1, desc: 'Ласковый поклон с золотым облаком искр (+15% к настроению)', bonus: '+15% настроения' },
  { id: 'catch',     icon: '🫐', title: 'Ловля ягоды на лету',   cost: 14, minTree: 1, desc: 'Подпрыгивает и ловит светящуюся ягоду пастью в воздухе',     bonus: '+25% сытости от ягод' },
  { id: 'salute',    icon: '🎆', title: 'Огненный салют',        cost: 22, minTree: 2, desc: 'Тройной праздничный залп стихийных искр в небо над островом', bonus: '+15% очков в Мишенях' },
  { id: 'roll',      icon: '🌀', title: 'Небесная бочка 360°',   cost: 32, minTree: 3, desc: 'Взмывает в воздух и крутит идеальную бочку со шлейфом звёзд', bonus: '×1.5 в Кольцах Ветра' },
  { id: 'festival',  icon: '🏮', title: 'Зажечь все огни',       cost: 45, minTree: 4, desc: 'Мощный импульс зажигает Древо, гирлянды и все фонари разом!', bonus: '+20% урожая Древа' },
  { id: 'dive',      icon: '🦅', title: 'Соколиное пике с рёвом',cost: 60, minTree: 6, desc: 'Стремительное пикирование со сложенными крыльями и громовой рёв', bonus: '+20% к Искрам' }
];

const HARVEST_INTERVAL_MS = 45000; // Harvest ripens every 45s (and accumulates offline!)

function loadTreeState() {
  try {
    const raw = JSON.parse(localStorage.getItem(TREE_KEY) || '{}');
    const norm = s => ({
      level: Math.min(10, Math.max(1, Number(s?.level) || 1)),
      lastHarvest: Number(s?.lastHarvest) || (Date.now() - HARVEST_INTERVAL_MS),
      aura: typeof s?.aura === 'string' ? s.aura : (s?.blessing ? 'aurora' : 'off')
    });
    return { kochkar: norm(raw?.kochkar), moon: norm(raw?.moon) };
  } catch {
    const now = Date.now() - HARVEST_INTERVAL_MS;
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
      out[t.id] = {
        unlocked: t.cost === 0 ? true : Boolean(r?.unlocked),
        mastery: Math.min(3, Math.max(0, Number(r?.mastery) || (t.cost === 0 ? 1 : 0)))
      };
    }
    return out;
  } catch {
    const out = {};
    for (const t of TRICK_DEFS) out[t.id] = { unlocked: t.cost === 0, mastery: t.cost === 0 ? 1 : 0 };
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
    scene, islands, games, voice, tweakStats, getActiveIsland,
    getCozyScore, onRunTrick, onBloomChange, onIgniteLights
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
    const st = treeState[isleKey];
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
    const info = getHarvestInfo(isleKey);
    if (!info.ready) return 0;
    const cfg = islands[isleKey];
    treeState[isleKey].lastHarvest = Date.now();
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
    saveTricks();
    games.award(0, 16, false);
    voice.play('win');
    return true;
  }

  function performTrick(trickId, closeModal = true) {
    const def = TRICK_DEFS.find(t => t.id === trickId);
    const st = tricks[trickId];
    if (!def || !st || !st.unlocked) return false;
    if (st.mastery < 3) {
      st.mastery += 1;
      saveTricks();
    }
    if (closeModal) {
      const sheet = document.querySelector('#upgrade-sheet');
      if (sheet) sheet.hidden = true;
    }
    const isleKey = getActiveIsland();
    if (trickId === 'festival' && onIgniteLights) onIgniteLights(isleKey);
    onRunTrick?.(trickId, isleKey, st.mastery);
    games.award(4, 10, false);
    tweakStats({ mood: 14, energy: -4 }, isleKey);
    return true;
  }

  function rewardMultiplier(isleKey = getActiveIsland()) {
    const def = TREE_LEVELS[(treeState[isleKey]?.level || 1) - 1];
    let mul = def.rewardMult;
    if (tricks.dive?.unlocked) mul += 0.20;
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
    for (const def of TRICK_DEFS) {
      const st = tricks[def.id];
      const treeOk = maxTreeLv >= def.minTree;
      const canUnlock = !st.unlocked && treeOk && sparks >= def.cost;
      const stars = [0, 1, 2].map(i => `<span class="up-pip${i < st.mastery ? ' on' : ''}">★</span>`).join('');
      const card = document.createElement('article');
      card.className = 'upg-card';
      card.innerHTML = `
        <div class="upg-top">
          <div class="upg-ico">${def.icon}</div>
          <div class="upg-copy">
            <div class="upg-head"><h3>${def.title}</h3><span class="up-pips">${stars}</span></div>
            <p class="upg-desc">${def.desc}<br/><b>Бонус:</b> ${def.bonus}${!treeOk && !st.unlocked ? `<br/><span style="color:#ffae7a">Требуется Древо Ур. ${def.minTree}</span>` : ''}</p>
          </div>
        </div>
        <div class="upg-foot">
          <span class="upg-lv">${st.unlocked ? (st.mastery >= 3 ? 'Мастер трюка!' : `Обучение ${st.mastery}/3`) : (treeOk ? 'Готов к обучению' : `Древо Ур. ${def.minTree}`)}</span>
          <button type="button" class="upg-buy" ${st.unlocked ? '' : (canUnlock ? '' : 'disabled')}>
            ${st.unlocked ? (st.mastery < 3 ? 'Тренировать ▶' : 'Выполнить ▶') : `Выучить · ✦ ${def.cost}`}
          </button>
        </div>`;
      const btn = card.querySelector('.upg-buy');
      if (btn) {
        btn.onclick = () => {
          if (st.unlocked) performTrick(def.id, true);
          else if (unlockTrick(def.id)) onRefresh();
        };
      }
      container.append(card);
    }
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
    hudTick += dt;
    if (hudTick > 0.6) {
      hudTick = 0;
      if (harvestPill) {
        const cur = getHarvestInfo(getActiveIsland());
        harvestPill.hidden = !cur.ready;
        if (cur.ready) harvestPill.textContent = `✨ Урожай +${cur.amount} ✦`;
      }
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
    getHarvestInfo,
    rewardMultiplier,
    hasTrick: id => Boolean(tricks[id]?.unlocked),
    treeLevel: (k = getActiveIsland()) => treeState[k]?.level || 1,
    renderTreeTab,
    renderTricksTab,
    state: () => ({ treeState, tricks })
  };
}
