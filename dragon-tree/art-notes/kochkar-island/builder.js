import * as T from 'three';

const BUILDER_KEY = 'toysberry.islands.builder.v1';

export const PLOT_DEFS = [
  { id: 'pier',  icon: '⚓', title: 'Небесный пирс',       cost: 12, desc: 'Воздушный причал: нужен для полётов в гости и приёма драконов друзей, для маяка, рыбалки и гирлянды от Древа!' },
  { id: 'east',  icon: '🏝️', title: 'Восточный участок',   cost: 16, desc: 'Новый парящий участок с друидским мостиком (+2 места под декор)' },
  { id: 'west',  icon: '🏔️', title: 'Западный утёс',       cost: 20, desc: 'Второй скальный участок с мостиком за Древом (+2 места под декор)' },
  { id: 'north', icon: '🌊', title: 'Северная терраса',    cost: 28, desc: 'Высокая терраса с водопадом в облака (+2 видовых места на вершине)' }
];

export const DECOR_DEFS = [
  { id: 'flag',       icon: '🚩', title: 'Флажок-вымпел',      cost: 8,  height: 1.95, cozy: 10, desc: 'Праздничный флажок на высоком флагштоке — трепещет на ветру' },
  { id: 'lantern',    icon: '🏮', title: 'Старинный фонарь',   cost: 10, height: 1.25, cozy: 12, desc: 'Латунный фонарь на столбе с тёплым сиянием в сумерках' },
  { id: 'chest',      icon: '📦', title: 'Сундук сокровищ',    cost: 12, height: 0.72, cozy: 14, desc: 'Сундук хранителя с мерцающим золотым светом' },
  { id: 'tent',       icon: '🏕️', title: 'Уютный шатёр',       cost: 14, height: 1.42, cozy: 18, desc: 'Походный шатёр путешественника с тёплым огоньком у входа' },
  { id: 'lighthouse', icon: '🗼', title: 'Небесный маяк',      cost: 15, height: 2.55, cozy: 25, desc: 'Башня-маяк с вращающимся золотым лучом над облаками!' },
  { id: 'crystal',    icon: '🔮', title: 'Самоцветная друза',  cost: 16, height: 1.35, cozy: 22, desc: 'Кластер поющих кристаллов с мягким магическим свечением' },
  { id: 'arch',       icon: '💎', title: 'Кристальная арка',   cost: 20, height: 2.35, cozy: 30, desc: 'Волшебная арка с руническим сиянием и кристаллами' },
  { id: 'tower',      icon: '🏰', title: 'Сторожевая башня',   cost: 22, height: 2.45, cozy: 32, desc: 'Каменная башенка стража с тёплым огоньком на шпиле' },
  { id: 'fountain',   icon: '⛲', title: 'Фонтан Звёздной Росы',cost: 24, height: 1.65, cozy: 36, desc: 'Двухъярусный друидский фонтан с живыми бьющими струями воды!' },
  { id: 'statue',     icon: '🐺', title: 'Статуя Хранителя',   cost: 28, height: 2.15, cozy: 42, desc: 'Величественная статуя древнего Волка-Хранителя на рунном постаменте' }
];

export const GARLAND_DEFS = [
  { id: 'pier',  icon: '✨', title: 'Гирлянда: Древо → Пирс',   cost: 10, desc: 'Тёплые огоньки и цветные флажки от Сердца Древа прямо до причала' },
  { id: 'east',  icon: '🎏', title: 'Гирлянда: Древо → Восток', cost: 12, desc: 'Праздничная лента фонариков и вымпелов над восточным мостиком' },
  { id: 'crown', icon: '🌟', title: 'Праздничный звёздный свод', cost: 14, desc: 'Двойные гирлянды к западному утёсу и северной террасе' }
];

// Build slots in local island coordinates (dx, dz, dyOffset, plotReq, label, rotY)
const SLOT_BLUEPRINTS = [
  { id: 'main_ne',    dx:  2.75, dz: -1.65, dy: 0,    req: null,    label: 'Северо-восток плато', rot: -0.5 },
  { id: 'main_se',    dx:  1.88, dz:  1.48, dy: 0,    req: null,    label: 'Южный край плато',    rot: -2.2 },
  { id: 'main_nw',    dx: -1.65, dz: -2.25, dy: 0,    req: null,    label: 'У корней Древа',      rot:  0.6 },
  { id: 'pier_tip',   dx:  4.55, dz:  2.20, dy: 0.14, req: 'pier',  label: 'Край небесного пирса', rot: -0.8 },
  { id: 'east_front', dx:  6.25, dz:  0.42, dy: 0,    req: 'east',  label: 'Восточный участок (перед)', rot: -0.9 },
  { id: 'east_peak',  dx:  7.35, dz: -0.52, dy: 0,    req: 'east',  label: 'Восточный участок (край)',  rot:  0.65 },
  { id: 'west_mid',   dx: -5.95, dz: -1.35, dy: 0,    req: 'west',  label: 'Западный утёс (центр)',     rot:  1.1 },
  { id: 'west_edge',  dx: -6.85, dz: -2.15, dy: 0,    req: 'west',  label: 'Западный утёс (край)',      rot:  1.6 },
  { id: 'north_top',  dx:  0.45, dz: -5.95, dy: 0,    req: 'north', label: 'Северная терраса (вершина)', rot:  0.1 },
  { id: 'north_side', dx:  1.55, dz: -5.35, dy: 0,    req: 'north', label: 'Северная терраса (уступ)',   rot: -0.4 }
];

function defaultIslandState() {
  return {
    plots: { pier: false, east: false, west: false, north: false },
    garlands: { pier: false, east: false, crown: false },
    slots: {}
  };
}

function loadState() {
  try {
    const raw = JSON.parse(localStorage.getItem(BUILDER_KEY) || '{}');
    const normIsle = s => ({
      plots: { pier: Boolean(s?.plots?.pier), east: Boolean(s?.plots?.east), west: Boolean(s?.plots?.west), north: Boolean(s?.plots?.north) },
      garlands: { pier: Boolean(s?.garlands?.pier), east: Boolean(s?.garlands?.east), crown: Boolean(s?.garlands?.crown) },
      slots: (s?.slots && typeof s.slots === 'object') ? { ...s.slots } : {}
    });
    const unlocked = { flag: true };
    for (const d of DECOR_DEFS) {
      if (d.id !== 'flag') unlocked[d.id] = Boolean(raw?.unlocked?.[d.id]);
    }
    return {
      unlocked,
      islands: {
        kochkar: normIsle(raw?.islands?.kochkar),
        moon: normIsle(raw?.islands?.moon)
      }
    };
  } catch {
    const unlocked = { flag: true };
    for (const d of DECOR_DEFS) if (d.id !== 'flag') unlocked[d.id] = false;
    return {
      unlocked,
      islands: { kochkar: defaultIslandState(), moon: defaultIslandState() }
    };
  }
}

function saveState(st) {
  try { localStorage.setItem(BUILDER_KEY, JSON.stringify(st)); } catch {}
}

function makeGlowTex(c0, c1) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, c0); g.addColorStop(0.42, c1); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(c);
}

function fitModel(proto, targetHeight) {
  const wrap = new T.Group();
  const clone = proto.clone(true);
  clone.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(clone);
  const sz = box.getSize(new T.Vector3());
  const ctr = box.getCenter(new T.Vector3());
  clone.position.set(-ctr.x, -box.min.y, -ctr.z);
  const sc = targetHeight / Math.max(0.05, sz.y);
  const inner = new T.Group();
  inner.add(clone);
  inner.scale.setScalar(sc);
  inner.traverse(n => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } });
  wrap.add(inner);
  return wrap;
}

function makeBeamTex() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128;
  const x = c.getContext('2d');
  // Smooth volumetric cone fade: bright near lantern apex (top y=0), fading softly to 0 at tip (bottom y=128)
  const g = x.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0.0, 'rgba(255,244,200,0.88)');
  g.addColorStop(0.28, 'rgba(255,226,142,0.48)');
  g.addColorStop(0.68, 'rgba(255,212,120,0.14)');
  g.addColorStop(1.0, 'rgba(255,212,120,0.0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 128);
  const tex = new T.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export function createBuilder(ctx) {
  const { scene, islands, islandProto, plateau, decorModels, games, voice, tweakStats, getActiveIsland, upgrades } = ctx;
  const state = loadState();

  // Ensure new players start with generous Sparks (68) so they can immediately expand & decorate!
  const prog = games.progress();
  if (prog.sparks < 68 && !localStorage.getItem('toysberry.builder.gift.v1')) {
    games.award(68 - prog.sparks, 0, true);
    try { localStorage.setItem('toysberry.builder.gift.v1', '1'); } catch {}
  }

  const root = new T.Group(); root.name = 'IslandBuilderRoot'; scene.add(root);
  const islandGroups = {
    kochkar: { plots: new T.Group(), decor: new T.Group(), garlands: new T.Group(), pads: new T.Group() },
    moon:    { plots: new T.Group(), decor: new T.Group(), garlands: new T.Group(), pads: new T.Group() }
  };
  for (const k of Object.keys(islandGroups)) {
    const g = islandGroups[k];
    root.add(g.plots, g.decor, g.garlands, g.pads);
  }

  // Shared materials
  const barkMat  = new T.MeshStandardMaterial({ color: 0x4c3424, roughness: 0.92 });
  const ropeMat  = new T.MeshStandardMaterial({ color: 0x6f553b, roughness: 0.95 });
  const waterMat = new T.MeshBasicMaterial({ color: 0xaae6ff, transparent: true, opacity: 0.66, side: T.DoubleSide, depthWrite: false });
  const beamMat  = new T.MeshBasicMaterial({ map: makeBeamTex(), color: 0xffe8a6, transparent: true, opacity: 0.44, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
  const warmGlow = makeGlowTex('rgba(255,248,210,1)', 'rgba(255,182,74,.48)');
  const moonGlow = makeGlowTex('rgba(244,232,255,1)', 'rgba(182,126,255,.52)');

  const animItems = []; // rotating lighthouse beams, fluttering flags, twinkling garland bulbs, pulsing pads
  const popIns = [];
  const padMeshes = []; // raycastable placement rings when in placement mode
  let placingDecorId = null;

  // Compute exact world position of any build slot on an island
  function slotWorldPos(isleKey, slot) {
    const cfg = islands[isleKey];
    const c = cfg.center;
    const wx = c.x + slot.dx, wz = c.z + slot.dz;
    let wy = cfg.baseY;
    if (!slot.req) {
      const sy = cfg.surface(wx, wz);
      wy = sy > c.y - 1.2 ? sy : cfg.baseY;
    } else if (slot.req === 'pier') {
      wy = cfg.baseY + 0.14;
    } else if (slot.req === 'east') {
      wy = cfg.baseY - 0.14;
    } else if (slot.req === 'west') {
      wy = cfg.baseY - 0.04;
    } else if (slot.req === 'north') {
      wy = cfg.baseY + 0.34;
    }
    return new T.Vector3(wx, wy + (slot.dy || 0), wz);
  }

  function makeBridge(fromVec, toVec, isMoon) {
    const grp = new T.Group();
    const dir = toVec.clone().sub(fromVec);
    const len = dir.length();
    const ang = Math.atan2(dir.x, dir.z);
    const steps = Math.max(6, Math.round(len * 3.0));
    const pMat = isMoon ? new T.MeshStandardMaterial({ color: 0x524264, roughness: 0.90 }) : barkMat;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p = fromVec.clone().lerp(toVec, t);
      p.y += Math.sin(Math.PI * t) * 0.24;
      const plank = new T.Mesh(new T.BoxGeometry(0.84, 0.075, 0.24), pMat);
      plank.position.copy(p); plank.rotation.y = ang;
      plank.castShadow = plank.receiveShadow = true;
      grp.add(plank);
    }
    // Rope railings + glowing post lanterns
    for (const side of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= 4; i++) {
        const t = i / 4;
        const p = fromVec.clone().lerp(toVec, t);
        p.x += Math.cos(ang) * side * 0.44;
        p.z -= Math.sin(ang) * side * 0.44;
        p.y += Math.sin(Math.PI * t) * 0.24 + 0.46 - Math.sin(Math.PI * t) * 0.08;
        pts.push(p);
        if (i === 0 || i === 2 || i === 4) {
          const post = new T.Mesh(new T.CylinderGeometry(0.036, 0.048, 0.56, 6), pMat);
          post.position.set(p.x, p.y - 0.24, p.z);
          grp.add(post);
          if (i === 2) {
            const sp = new T.Sprite(new T.SpriteMaterial({ map: isMoon ? moonGlow : warmGlow, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.85 }));
            sp.position.set(p.x, p.y + 0.12, p.z); sp.scale.setScalar(0.58);
            grp.add(sp);
          }
        }
      }
      grp.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 12, 0.018, 5, false), ropeMat));
    }
    return grp;
  }

  function makeLandPlot(x, y, z, sc, rotY, isMoon, withWaterfall = false) {
    const g = new T.Group();
    g.position.set(x, y, z); g.rotation.y = rotY;
    const baseProto = plateau || islandProto;
    const rockLand = baseProto.clone(true);
    rockLand.scale.multiplyScalar(sc);
    rockLand.position.set(0, 0.04, 0);
    rockLand.traverse(n => {
      if (!n.isMesh) return;
      n.receiveShadow = true;
      if (isMoon && n.material?.isMeshStandardMaterial) {
        const m = n.material.clone();
        m.color.multiply(new T.Color(0.84, 0.80, 1.15));
        m.emissive = new T.Color(0x181230);
        m.emissiveIntensity = 0.22;
        n.material = m;
      }
    });
    g.add(rockLand);
    if (withWaterfall) {
      const fall = new T.Mesh(new T.PlaneGeometry(0.55, 5.6), waterMat);
      fall.position.set(0, -2.85, sc * 3.8);
      g.add(fall);
    }
    return g;
  }

  function makePier(isleKey) {
    const cfg = islands[isleKey];
    const isMoon = isleKey === 'moon';
    const c = cfg.center;
    const grp = new T.Group();
    const px = c.x + 4.15, pz = c.z + 2.02, py = cfg.baseY;
    if (decorModels.pier) {
      const m = fitModel(decorModels.pier, 0.95);
      m.position.set(px, py - 0.52, pz);
      m.rotation.y = -0.52;
      m.scale.set(1.55, 1.25, 1.85);
      grp.add(m);
    } else {
      const deck = new T.Mesh(new T.BoxGeometry(1.7, 0.14, 2.6), barkMat);
      deck.position.set(px, py + 0.04, pz); deck.rotation.y = -0.52;
      grp.add(deck);
    }
    // Tall wooden lantern & garland mooring post at the edge of the pier!
    const postPos = new T.Vector3(c.x + 4.78, py + 0.10, c.z + 2.52);
    const post = new T.Mesh(new T.CylinderGeometry(0.055, 0.075, 1.85, 7), barkMat);
    post.position.set(postPos.x, postPos.y + 0.92, postPos.z);
    const orb = new T.Mesh(new T.SphereGeometry(0.11, 10, 8), new T.MeshBasicMaterial({ color: isMoon ? 0xe4c6ff : 0xffe28a }));
    orb.position.set(postPos.x, postPos.y + 1.88, postPos.z);
    const halo = new T.Sprite(new T.SpriteMaterial({ map: isMoon ? moonGlow : warmGlow, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.9 }));
    halo.position.copy(orb.position); halo.scale.setScalar(0.85);
    grp.add(post, orb, halo);
    return grp;
  }

  function makeGarland(startVec, endVec, isMoon, sag = 0.62, count = 13) {
    const grp = new T.Group();
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const p = startVec.clone().lerp(endVec, t);
      p.y -= Math.sin(Math.PI * t) * sag;
      pts.push(p);
    }
    const curve = new T.CatmullRomCurve3(pts);
    grp.add(new T.Mesh(new T.TubeGeometry(curve, 24, 0.018, 6, false), ropeMat));

    const flagPalette = isMoon
      ? [0x9f64f0, 0xffe082, 0xd8a8ff, 0x70c4ff]
      : [0xffb444, 0x4ad69a, 0xe85a4a, 0xffe48a];
    const bulbCols = isMoon ? [0xffe8a0, 0xd2a8ff] : [0xffdd88, 0x90ffd0];
    const flagGeo = new T.BufferGeometry();
    flagGeo.setAttribute('position', new T.Float32BufferAttribute([-0.10, 0, 0, 0.10, 0, 0, 0, -0.24, 0], 3));
    flagGeo.computeVertexNormals();
    const bulbGeo = new T.SphereGeometry(0.055, 8, 6);

    for (let i = 1; i < count; i++) {
      const t = i / count;
      const pos = curve.getPoint(t);
      const tan = curve.getTangent(t);
      const yaw = Math.atan2(tan.x, tan.z) + Math.PI / 2;

      // Fluttering pennant triangle flag
      const fMat = new T.MeshStandardMaterial({ color: flagPalette[i % flagPalette.length], roughness: 0.72, side: T.DoubleSide });
      const flag = new T.Mesh(flagGeo, fMat);
      flag.position.copy(pos);
      flag.rotation.y = yaw;
      grp.add(flag);
      animItems.push({ kind: 'pennant', mesh: flag, phase: i * 0.75 + pos.x, baseY: yaw });

      // Glowing fairy-light bulb + soft halo sprite
      const bCol = bulbCols[i % bulbCols.length];
      const bulb = new T.Mesh(bulbGeo, new T.MeshBasicMaterial({ color: bCol }));
      bulb.position.set(pos.x, pos.y - 0.04, pos.z);
      const sp = new T.Sprite(new T.SpriteMaterial({ map: isMoon ? moonGlow : warmGlow, color: bCol, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.85 }));
      sp.position.copy(bulb.position);
      sp.scale.setScalar(0.52);
      grp.add(bulb, sp);
      animItems.push({ kind: 'bulb', sprite: sp, phase: i * 1.13 + pos.z });
    }
    return grp;
  }

  function makeDecorObject(decorId, isleKey) {
    const def = DECOR_DEFS.find(d => d.id === decorId);
    if (!def) return null;
    const isMoon = isleKey === 'moon';
    const grp = new T.Group();
    const proto = decorModels[decorId];
    if (proto) {
      grp.add(fitModel(proto, def.height));
    }
    if (decorId === 'lighthouse') {
      // Rotating volumetric golden lighthouse beacon + glowing lantern room!
      const topY = def.height * 0.84;
      const beacon = new T.Group();
      beacon.position.y = topY;
      const coneGeo = new T.ConeGeometry(0.75, 4.2, 16, 1, true);
      coneGeo.translate(0, -2.1, 0);
      coneGeo.rotateZ(Math.PI / 2);
      const b1 = new T.Mesh(coneGeo, beamMat);
      const b2 = new T.Mesh(coneGeo, beamMat);
      b2.rotation.y = Math.PI;
      const core = new T.Sprite(new T.SpriteMaterial({ map: isMoon ? moonGlow : warmGlow, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.95 }));
      core.scale.setScalar(1.15);
      const pt = new T.PointLight(isMoon ? 0xdcb8ff : 0xffd27a, 2.4, 8.5, 1.8);
      beacon.add(b1, b2, core, pt);
      grp.add(beacon);
      animItems.push({ kind: 'beacon', mesh: beacon, speed: 1.05 });
    } else if (decorId === 'flag') {
      animItems.push({ kind: 'flag', mesh: grp, phase: Math.random() * 6.28 });
    } else if (decorId === 'lantern') {
      // Mount brass lantern neatly on a carved wooden post with flickering glow!
      const post = new T.Mesh(new T.CylinderGeometry(0.045, 0.062, 1.15, 7), barkMat);
      post.position.set(0, 0.56, 0);
      if (grp.children[0]) {
        grp.children[0].scale.setScalar(0.45);
        grp.children[0].position.set(0, 1.02, 0);
      }
      const glow = new T.Sprite(new T.SpriteMaterial({ map: isMoon ? moonGlow : warmGlow, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.92 }));
      glow.position.set(0, 1.24, 0); glow.scale.setScalar(0.95);
      const pt = new T.PointLight(isMoon ? 0xd2a8ff : 0xffbe55, 1.6, 5.5, 1.9);
      pt.position.set(0, 1.25, 0);
      grp.add(post, glow, pt);
      animItems.push({ kind: 'bulb', sprite: glow, phase: Math.random() * 6.28 });
    } else if (decorId === 'tent') {
      const campGlow = new T.Sprite(new T.SpriteMaterial({ map: warmGlow, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.82 }));
      campGlow.position.set(0, 0.45, 0.65); campGlow.scale.setScalar(0.85);
      grp.add(campGlow);
      animItems.push({ kind: 'bulb', sprite: campGlow, phase: Math.random() * 6.28 });
    } else if (decorId === 'arch') {
      const aura = new T.Sprite(new T.SpriteMaterial({ map: isMoon ? moonGlow : warmGlow, color: isMoon ? 0xd09cff : 0x72f5c0, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.72 }));
      aura.position.set(0, def.height * 0.52, 0); aura.scale.setScalar(2.1);
      grp.add(aura);
      animItems.push({ kind: 'bulb', sprite: aura, phase: Math.random() * 6.28 });
    } else if (decorId === 'chest') {
      const glint = new T.Sprite(new T.SpriteMaterial({ map: warmGlow, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.85 }));
      glint.position.set(0, 0.52, 0); glint.scale.setScalar(0.85);
      grp.add(glint);
      animItems.push({ kind: 'bulb', sprite: glint, phase: Math.random() * 6.28 });
    } else if (decorId === 'crystal') {
      const aura = new T.Sprite(new T.SpriteMaterial({ map: isMoon ? moonGlow : warmGlow, color: isMoon ? 0xd29cff : 0x72f5d4, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.85 }));
      aura.position.set(0, def.height * 0.55, 0); aura.scale.setScalar(1.65);
      const pt = new T.PointLight(isMoon ? 0xc88cff : 0x62f5c8, 1.5, 5.5, 1.8);
      pt.position.set(0, def.height * 0.6, 0);
      grp.add(aura, pt);
      animItems.push({ kind: 'bulb', sprite: aura, phase: Math.random() * 6.28 });
    } else if (decorId === 'tower') {
      const topGlow = new T.Sprite(new T.SpriteMaterial({ map: warmGlow, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.9 }));
      topGlow.position.set(0, def.height * 0.78, 0.18); topGlow.scale.setScalar(1.05);
      const pt = new T.PointLight(0xffca68, 1.8, 6.2, 1.8);
      pt.position.set(0, def.height * 0.78, 0.2);
      grp.add(topGlow, pt);
      animItems.push({ kind: 'bulb', sprite: topGlow, phase: Math.random() * 6.28 });
    } else if (decorId === 'statue') {
      // Raise Wolf Guardian statue onto a sculpted Druid stone pedestal with golden rune ring!
      if (grp.children[0]) grp.children[0].position.y = 0.42;
      const pedMat = new T.MeshStandardMaterial({ color: isMoon ? 0x5c5878 : 0x666c72, roughness: 0.84, metalness: 0.12 });
      const base = new T.Mesh(new T.CylinderGeometry(0.68, 0.82, 0.42, 8), pedMat);
      base.position.y = 0.21; base.castShadow = base.receiveShadow = true;
      const rune = new T.Mesh(
        new T.RingGeometry(0.76, 0.88, 24),
        new T.MeshBasicMaterial({ color: isMoon ? 0xd09aff : 0xffd272, transparent: true, opacity: 0.68, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false })
      );
      rune.rotation.x = -Math.PI / 2; rune.position.y = 0.04;
      const aura = new T.Sprite(new T.SpriteMaterial({ map: isMoon ? moonGlow : warmGlow, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.65 }));
      aura.position.set(0, 1.45, 0); aura.scale.setScalar(1.8);
      grp.add(base, rune, aura);
      animItems.push({ kind: 'bulb', sprite: aura, phase: Math.random() * 6.28 });
    } else if (decorId === 'fountain') {
      // Sculpted 2-Tier Starlight Dew Fountain with animated arcing 3D water jets & shimmering droplets!
      const stMat = new T.MeshStandardMaterial({ color: isMoon ? 0x6a688c : 0x768088, roughness: 0.78, metalness: 0.14 });
      const rimMat = new T.MeshStandardMaterial({ color: isMoon ? 0xb99aff : 0xe4c272, roughness: 0.36, metalness: 0.55 });
      const poolMat = new T.MeshStandardMaterial({
        color: isMoon ? 0x90d8ff : 0x68e4ff,
        emissive: isMoon ? 0x3b68cc : 0x1a98c8,
        emissiveIntensity: 0.68, roughness: 0.12, metalness: 0.15, transparent: true, opacity: 0.88
      });
      const basin = new T.Mesh(new T.CylinderGeometry(0.95, 0.76, 0.36, 16), stMat);
      basin.position.y = 0.18; basin.castShadow = basin.receiveShadow = true;
      const basinRim = new T.Mesh(new T.TorusGeometry(0.93, 0.065, 8, 20), rimMat);
      basinRim.rotation.x = Math.PI / 2; basinRim.position.y = 0.36;
      const pool1 = new T.Mesh(new T.CylinderGeometry(0.86, 0.86, 0.06, 16), poolMat);
      pool1.position.y = 0.33;
      const col1 = new T.Mesh(new T.CylinderGeometry(0.20, 0.28, 0.78, 10), stMat);
      col1.position.y = 0.68;
      const tier2 = new T.Mesh(new T.CylinderGeometry(0.54, 0.32, 0.22, 14), stMat);
      tier2.position.y = 1.06;
      const pool2 = new T.Mesh(new T.CylinderGeometry(0.47, 0.47, 0.05, 14), poolMat);
      pool2.position.y = 1.15;
      const spire = new T.Mesh(new T.OctahedronGeometry(0.18, 0), new T.MeshStandardMaterial({
        color: isMoon ? 0xe0b4ff : 0x7effd8, emissive: isMoon ? 0x9850ee : 0x24cc96, emissiveIntensity: 1.15, roughness: 0.18
      }));
      spire.scale.set(0.8, 1.55, 0.8); spire.position.y = 1.48;
      grp.add(basin, basinRim, pool1, col1, tier2, pool2, spire);

      // 4 Arcing water stream curves from top tier down into the pool!
      const jetMat = new T.MeshBasicMaterial({ color: 0xbef2ff, transparent: true, opacity: 0.68, blending: T.AdditiveBlending, depthWrite: false });
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const curve = new T.QuadraticBezierCurve3(
          new T.Vector3(Math.cos(a) * 0.12, 1.46, Math.sin(a) * 0.12),
          new T.Vector3(Math.cos(a) * 0.56, 1.66, Math.sin(a) * 0.56),
          new T.Vector3(Math.cos(a) * 0.68, 0.36, Math.sin(a) * 0.68)
        );
        grp.add(new T.Mesh(new T.TubeGeometry(curve, 12, 0.024, 5, false), jetMat));
      }
      // 10 animated sparkling water droplets rising & arcing continuously!
      const dropGeo = new T.SphereGeometry(0.045, 6, 6);
      const dropMat = new T.MeshBasicMaterial({ color: 0xe6fbff, transparent: true, opacity: 0.92, blending: T.AdditiveBlending, depthWrite: false });
      const drops = [];
      for (let i = 0; i < 10; i++) {
        const d = new T.Mesh(dropGeo, dropMat);
        grp.add(d);
        drops.push({ mesh: d, angle: (i / 10) * Math.PI * 2, phase: i * 0.31 });
      }
      const mist = new T.Sprite(new T.SpriteMaterial({ map: isMoon ? moonGlow : warmGlow, color: 0x9ef0ff, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.72 }));
      mist.position.set(0, 1.25, 0); mist.scale.setScalar(1.65);
      const pt = new T.PointLight(0x88e8ff, 1.6, 6.0, 1.8);
      pt.position.set(0, 1.35, 0);
      grp.add(mist, pt);
      animItems.push({ kind: 'fountain', drops, spire, mist });
    }
    return grp;
  }

  function clearGroup(g) {
    while (g.children.length) g.remove(g.children[0]);
  }

  function rebuildIsland(isleKey, popNew = false) {
    const cfg = islands[isleKey];
    if (!cfg) return;
    const isMoon = isleKey === 'moon';
    const st = state.islands[isleKey];
    const grp = islandGroups[isleKey];
    const c = cfg.center;

    // Clear stale animated refs for this island
    for (let i = animItems.length - 1; i >= 0; i--) {
      if (animItems[i].isle === isleKey) animItems.splice(i, 1);
    }
    const tagAnimStart = animItems.length;

    // 1. Rebuild Unlocked Plots (Pier, East, West, North!)
    clearGroup(grp.plots);
    if (st.plots.pier) grp.plots.add(makePier(isleKey));
    if (st.plots.east) {
      const east = makeLandPlot(c.x + 6.85, cfg.baseY - 0.10, c.z - 0.08, 0.44, 0.45, isMoon, false);
      const bFrom = new T.Vector3(c.x + 3.65, cfg.surface(c.x + 3.45, c.z + 0.05), c.z + 0.05);
      const bTo   = new T.Vector3(c.x + 5.35, cfg.baseY - 0.10, c.z - 0.04);
      grp.plots.add(east, makeBridge(bFrom, bTo, isMoon));
    }
    if (st.plots.west) {
      const west = makeLandPlot(c.x - 6.35, cfg.baseY - 0.04, c.z - 1.65, 0.40, 2.1, isMoon, false);
      const bFrom = new T.Vector3(c.x - 3.65, cfg.surface(c.x - 3.35, c.z - 1.15), c.z - 1.15);
      const bTo   = new T.Vector3(c.x - 5.05, cfg.baseY - 0.02, c.z - 1.48);
      grp.plots.add(west, makeBridge(bFrom, bTo, isMoon));
    }
    if (st.plots.north) {
      const north = makeLandPlot(c.x + 0.85, cfg.baseY + 0.34, c.z - 5.75, 0.46, 3.05, isMoon, true);
      const bFrom = new T.Vector3(c.x + 0.45, cfg.surface(c.x + 0.45, c.z - 3.25), c.z - 3.25);
      const bTo   = new T.Vector3(c.x + 0.72, cfg.baseY + 0.36, c.z - 4.45);
      grp.plots.add(north, makeBridge(bFrom, bTo, isMoon));
    }

    // 2. Rebuild Placed Decorations on all unlocked slots
    clearGroup(grp.decor);
    for (const slot of SLOT_BLUEPRINTS) {
      if (slot.req && !st.plots[slot.req]) continue;
      const decorId = st.slots[slot.id];
      if (!decorId) continue;
      const obj = makeDecorObject(decorId, isleKey);
      if (!obj) continue;
      const wp = slotWorldPos(isleKey, slot);
      obj.position.copy(wp);
      obj.rotation.y = slot.rot;
      grp.decor.add(obj);
      if (popNew && popNew === slot.id) {
        obj.scale.setScalar(0.01);
        popIns.push({ group: obj, t: 0 });
      }
    }

    // Placed decor blocks the dragon's way (and the camera)
    if (ctx.onDecorChanged) {
      const list = grp.decor.children.map(o => {
        const s0 = o.scale.x; o.scale.setScalar(1); o.updateMatrixWorld(true);   // a just-placed item is still popping in
        const box = new T.Box3().setFromObject(o), size = box.getSize(new T.Vector3());
        o.scale.setScalar(s0); o.updateMatrixWorld(true);
        return { x: o.position.x - c.x, z: o.position.z - c.z, r: Math.max(0.18, 0.45 * Math.max(size.x, size.z)), top: box.max.y };
      });
      ctx.onDecorChanged(isleKey, list);
    }

    // 3. Rebuild 3D Hanging Fairy-Light & Pennant Garlands!
    clearGroup(grp.garlands);
    const treeTop = new T.Vector3(cfg.treePos.x + 0.35, cfg.baseY + 2.55, cfg.treePos.y + 0.15);
    const makePost = (pos) => {
      const p = new T.Mesh(new T.CylinderGeometry(0.045, 0.065, 1.75, 6), barkMat);
      p.position.set(pos.x, pos.y - 0.85, pos.z);
      grp.garlands.add(p);
    };
    if (st.garlands.pier) {
      const end = st.plots.pier
        ? new T.Vector3(c.x + 4.78, cfg.baseY + 1.92, c.z + 2.52)
        : new T.Vector3(c.x + 3.15, cfg.baseY + 1.65, c.z + 1.85);
      if (!st.plots.pier) makePost(end);
      grp.garlands.add(makeGarland(treeTop, end, isMoon, 0.72, 15));
    }
    if (st.garlands.east) {
      const end = st.plots.east
        ? new T.Vector3(c.x + 5.65, cfg.baseY + 1.65, c.z + 0.35)
        : new T.Vector3(c.x + 3.45, cfg.baseY + 1.65, c.z + 0.15);
      makePost(end);
      grp.garlands.add(makeGarland(treeTop, end, isMoon, 0.65, 14));
    }
    if (st.garlands.crown) {
      const endW = st.plots.west
        ? new T.Vector3(c.x - 5.45, cfg.baseY + 1.65, c.z - 1.45)
        : new T.Vector3(c.x - 3.35, cfg.baseY + 1.65, c.z - 1.25);
      const endN = st.plots.north
        ? new T.Vector3(c.x + 0.65, cfg.baseY + 2.05, c.z - 4.85)
        : new T.Vector3(c.x + 0.45, cfg.baseY + 1.75, c.z - 3.15);
      makePost(endW); makePost(endN);
      grp.garlands.add(makeGarland(treeTop, endW, isMoon, 0.55, 11));
      grp.garlands.add(makeGarland(treeTop, endN, isMoon, 0.62, 13));
    }

    for (let i = tagAnimStart; i < animItems.length; i++) animItems[i].isle = isleKey;
    rebuildPads();
  }

  // Build glowing 3D placement rings on every available slot of the active island when placing a decor!
  function rebuildPads() {
    padMeshes.length = 0;
    for (const k of Object.keys(islandGroups)) clearGroup(islandGroups[k].pads);
    if (!placingDecorId) return;
    const isleKey = getActiveIsland();
    const cfg = islands[isleKey];
    if (!cfg) return;
    const st = state.islands[isleKey];
    const grp = islandGroups[isleKey].pads;
    const isMoon = isleKey === 'moon';
    const ringCol = isMoon ? 0xd9a8ff : 0xffe07a;

    for (const slot of SLOT_BLUEPRINTS) {
      if (slot.req && !st.plots[slot.req]) continue;
      const wp = slotWorldPos(isleKey, slot);
      const pad = new T.Group();
      pad.position.set(wp.x, wp.y + 0.08, wp.z);
      const ring = new T.Mesh(
        new T.RingGeometry(0.42, 0.64, 24),
        new T.MeshBasicMaterial({ color: ringCol, transparent: true, opacity: 0.88, side: T.DoubleSide, depthWrite: false })
      );
      ring.rotation.x = -Math.PI / 2;
      // Invisible taller hit-cylinder so tapping on phone/desktop is super effortless!
      const hit = new T.Mesh(
        new T.CylinderGeometry(0.75, 0.75, 0.9, 12),
        new T.MeshBasicMaterial({ transparent: true, opacity: 0.0, depthWrite: false })
      );
      hit.position.y = 0.4;
      hit.userData = { slotId: slot.id, isleKey };
      const halo = new T.Sprite(new T.SpriteMaterial({ map: isMoon ? moonGlow : warmGlow, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.78 }));
      halo.position.y = 0.45; halo.scale.setScalar(1.25);
      pad.add(ring, hit, halo);
      grp.add(pad);
      padMeshes.push(hit);
      animItems.push({ kind: 'pad', mesh: ring, halo, isle: 'pad', phase: wp.x + wp.z });
    }
  }

  // Initial build for BOTH islands
  for (const k of Object.keys(islands)) {
    if (islands[k]) rebuildIsland(k, false);
  }

  // ---- Interactive Purchase & Placement API ----
  function spend(cost) {
    const p = games.progress();
    if (p.sparks < cost) return false;
    p.sparks -= cost;
    games.award(0, 14, false);
    return true;
  }

  function celebrate(pos, isleKey) {
    const cfg = islands[isleKey];
    voice.play('win');
    cfg?.heart?.boost?.(1.3);
    tweakStats?.({ mood: 12, health: 5 }, isleKey);
    games.burst(pos, isleKey === 'moon' ? 0xd8a8ff : 0x6cf5c2, 26, 3.0, 1.15);
    games.shockwave(pos, 0xffd878, 7.5, false);
  }

  function buyPlot(plotId, isleKey = getActiveIsland()) {
    const def = PLOT_DEFS.find(d => d.id === plotId);
    const st = state.islands[isleKey];
    if (!def || !st || st.plots[plotId]) return false;
    if (!spend(def.cost)) return false;
    st.plots[plotId] = true;
    saveState(state);
    rebuildIsland(isleKey, false);
    const fx = islands[isleKey].center.clone().add(new T.Vector3(0, 1.4, 0));
    celebrate(fx, isleKey);
    renderUI();
    return true;
  }

  function buyGarland(garId, isleKey = getActiveIsland()) {
    const def = GARLAND_DEFS.find(d => d.id === garId);
    const st = state.islands[isleKey];
    if (!def || !st || st.garlands[garId]) return false;
    if (!spend(def.cost)) return false;
    st.garlands[garId] = true;
    saveState(state);
    rebuildIsland(isleKey, false);
    const cfg = islands[isleKey];
    celebrate(new T.Vector3(cfg.treePos.x, cfg.baseY + 2.2, cfg.treePos.y), isleKey);
    renderUI();
    return true;
  }

  function unlockDecor(decorId) {
    const def = DECOR_DEFS.find(d => d.id === decorId);
    if (!def || state.unlocked[decorId]) return true;
    if (!spend(def.cost)) return false;
    state.unlocked[decorId] = true;
    saveState(state);
    voice.play('win');
    renderUI();
    return true;
  }

  function placeDecorOnSlot(slotId, decorId, isleKey = getActiveIsland()) {
    const st = state.islands[isleKey];
    if (!st) return false;
    const slot = SLOT_BLUEPRINTS.find(s => s.id === slotId);
    if (!slot || (slot.req && !st.plots[slot.req])) return false;
    if (decorId) {
      if (!state.unlocked[decorId]) return false;
      st.slots[slotId] = decorId;
    } else {
      delete st.slots[slotId];
    }
    saveState(state);
    rebuildIsland(isleKey, slotId);
    if (decorId) {
      const wp = slotWorldPos(isleKey, slot);
      celebrate(wp.clone().add(new T.Vector3(0, 0.85, 0)), isleKey);
    }
    renderUI();
    return true;
  }

  // Live 3D Click-to-Place mode!
  const placeBar = document.querySelector('#place-bar');
  const placeTitle = document.querySelector('#place-title');
  const placeDoneBtn = document.querySelector('#place-done');

  function startPlacing(decorId) {
    const def = DECOR_DEFS.find(d => d.id === decorId);
    if (!def || !state.unlocked[decorId]) return;
    placingDecorId = decorId;
    const upgSheet = document.querySelector('#upgrade-sheet');
    if (upgSheet) upgSheet.hidden = true;
    if (placeBar) placeBar.hidden = false;
    if (placeTitle) placeTitle.textContent = `Нажми на светящийся круг на острове: ${def.icon} ${def.title}`;
    rebuildPads();
  }

  function stopPlacing() {
    placingDecorId = null;
    if (placeBar) placeBar.hidden = true;
    rebuildPads();
  }
  if (placeDoneBtn) placeDoneBtn.onclick = stopPlacing;

  function handleTap(raycaster) {
    if (!placingDecorId || !padMeshes.length) return false;
    const hits = raycaster.intersectObjects(padMeshes, false);
    if (!hits.length) return false;
    const { slotId, isleKey } = hits[0].object.userData;
    placeDecorOnSlot(slotId, placingDecorId, isleKey);
    return true;
  }

  // ---- 4-Tab Workshop UI inside #upgrade-sheet ----
  let activeTab = 'plots';
  let treeTricksRef = null;
  const upgSheet = document.querySelector('#upgrade-sheet');
  const upgTitle = document.querySelector('#upg-title');
  const upgList  = document.querySelector('#upg-list');
  const upgSparks = document.querySelector('#upg-sparks');
  const upgTier  = document.querySelector('#upg-tier');
  const tabBtns  = document.querySelectorAll('#upg-tabs [data-tab]');

  function cozyScore(isleKey = getActiveIsland()) {
    const st = state.islands[isleKey];
    if (!st) return 0;
    const plots = Object.values(st.plots).filter(Boolean).length;
    const garlands = Object.values(st.garlands).filter(Boolean).length;
    const decorPts = Object.values(st.slots).reduce((acc, id) => {
      const def = DECOR_DEFS.find(d => d.id === id);
      return acc + (def?.cozy || 10);
    }, 0);
    return plots * 20 + garlands * 15 + decorPts;
  }

  function cozyTitle(score) {
    if (score >= 220) return 'Великое Святилище';
    if (score >= 150) return 'Жемчужина Облаков';
    if (score >= 95)  return 'Небесный маяк';
    if (score >= 45)  return 'Уютный уголок';
    return 'Малый островок';
  }

  function igniteAllLights(isleKey = getActiveIsland()) {
    const cfg = islands[isleKey];
    const st = state.islands[isleKey];
    if (!cfg || !st) return;
    const col = isleKey === 'moon' ? 0xdca8ff : 0xffd268;
    const hp = new T.Vector3(cfg.treePos.x, cfg.baseY + 2.4, cfg.treePos.y);
    games.burst(hp, col, 28, 3.0, 1.2);
    games.shockwave(hp, col, 8.5, false);
    for (const slot of SLOT_BLUEPRINTS) {
      if (st.slots[slot.id]) {
        const wp = slotWorldPos(isleKey, slot).add(new T.Vector3(0, 1.2, 0));
        games.burst(wp, col, 14, 2.2, 0.95);
      }
    }
  }

  tabBtns.forEach(b => {
    b.onclick = () => {
      activeTab = b.dataset.tab;
      tabBtns.forEach(x => x.classList.toggle('active', x === b));
      renderUI();
    };
  });

  function renderUI() {
    if (!upgList) return;
    const isleKey = getActiveIsland();
    const isMoon = isleKey === 'moon';
    const st = state.islands[isleKey];
    const sparks = games.progress().sparks;
    if (upgTitle) upgTitle.textContent = isMoon ? '🌙 Мастерская Лунного острова' : '🌳 Мастерская острова Кочкаря';
    if (upgSparks) upgSparks.textContent = '✦ ' + sparks;
    const plotCount = Object.values(st.plots).filter(Boolean).length;
    const decorCount = Object.keys(st.slots).length;
    const treeLv = treeTricksRef ? treeTricksRef.treeLevel(isleKey) : 1;
    const cozy = cozyScore(isleKey);
    if (upgTier) upgTier.textContent = `${cozyTitle(cozy)} · Уют ${cozy} · Древо Ур. ${treeLv}/10 · Участки ${plotCount}/4`;

    upgList.innerHTML = '';

    if (activeTab === 'plots') {
      for (const def of PLOT_DEFS) {
        const built = st.plots[def.id];
        const canBuy = !built && sparks >= def.cost;
        const card = document.createElement('article');
        card.className = 'upg-card';
        card.innerHTML = `
          <div class="upg-top">
            <div class="upg-ico">${def.icon}</div>
            <div class="upg-copy">
              <div class="upg-head"><h3>${def.title}</h3><span class="up-pips"><span class="up-pip${built ? ' on' : ''}">◆</span></span></div>
              <p class="upg-desc">${def.desc}</p>
            </div>
          </div>
          <div class="upg-foot">
            <span class="upg-lv">${built ? 'Построено на острове' : 'Новый участок'}</span>
            <button type="button" class="upg-buy" ${built || !canBuy ? 'disabled' : ''}>
              ${built ? 'Готово ✦' : `Построить · ✦ ${def.cost}`}
            </button>
          </div>`;
        const btn = card.querySelector('.upg-buy');
        if (btn && !built) btn.onclick = () => buyPlot(def.id, isleKey);
        upgList.append(card);
      }
    } else if (activeTab === 'decor') {
      const openSlots = SLOT_BLUEPRINTS.filter(s => !s.req || st.plots[s.req]);
      for (const def of DECOR_DEFS) {
        const unlocked = Boolean(state.unlocked[def.id]);
        const canBuy = !unlocked && sparks >= def.cost;
        const placedHere = openSlots.filter(s => st.slots[s.id] === def.id).length;
        const card = document.createElement('article');
        card.className = 'upg-card';
        card.innerHTML = `
          <div class="upg-top">
            <div class="upg-ico">${def.icon}</div>
            <div class="upg-copy">
              <div class="upg-head"><h3>${def.title}</h3><span class="up-pips">${placedHere ? `<span class="up-pip on">×${placedHere}</span>` : ''}</span></div>
              <p class="upg-desc">${def.desc}</p>
            </div>
          </div>
          <div class="upg-foot">
            <span class="upg-lv">${unlocked ? `Открыто · на острове: ${placedHere}` : 'Открывается для всех островов'}</span>
            <button type="button" class="upg-buy" ${!unlocked && !canBuy ? 'disabled' : ''}>
              ${unlocked ? 'Поставить на остров' : `Открыть · ✦ ${def.cost}`}
            </button>
          </div>`;
        const btn = card.querySelector('.upg-buy');
        if (btn) {
          btn.onclick = () => {
            if (!unlocked) {
              if (unlockDecor(def.id)) startPlacing(def.id);
            } else {
              startPlacing(def.id);
            }
          };
        }
        upgList.append(card);
      }
      // Show currently placed decorations on this island with 1-click remove!
      const placedSlots = openSlots.filter(s => st.slots[s.id]);
      if (placedSlots.length) {
        const box = document.createElement('article');
        box.className = 'upg-card';
        box.style.gridColumn = '1 / -1';
        box.innerHTML = `<div class="upg-head"><h3>Установлено на этом острове (${placedSlots.length}/${openSlots.length} мест)</h3></div><div class="slot-chips"></div>`;
        const chips = box.querySelector('.slot-chips');
        for (const s of placedSlots) {
          const d = DECOR_DEFS.find(x => x.id === st.slots[s.id]);
          const ch = document.createElement('button');
          ch.type = 'button'; ch.className = 'sky-chip';
          ch.textContent = `${d?.icon || '✦'} ${s.label} ✕`;
          ch.title = 'Убрать украшение с этой точки';
          ch.onclick = () => placeDecorOnSlot(s.id, null, isleKey);
          chips.append(ch);
        }
        upgList.append(box);
      }
    } else if (activeTab === 'tricks') {
      // Tab 4: Dragon Trick School (6 interactive 3D tricks!)
      if (treeTricksRef?.renderTricksTab) {
        treeTricksRef.renderTricksTab(upgList, isleKey, renderUI);
      }
    } else {
      // Tab 3: Heart Tree 1-10 Evolution + Harvest + Hanging 3D Garlands + Nest/Feast!
      if (treeTricksRef?.renderTreeTab) {
        treeTricksRef.renderTreeTab(upgList, isleKey, renderUI);
      }
      for (const def of GARLAND_DEFS) {
        const built = st.garlands[def.id];
        const canBuy = !built && sparks >= def.cost;
        const card = document.createElement('article');
        card.className = 'upg-card';
        card.innerHTML = `
          <div class="upg-top">
            <div class="upg-ico">${def.icon}</div>
            <div class="upg-copy">
              <div class="upg-head"><h3>${def.title}</h3><span class="up-pips"><span class="up-pip${built ? ' on' : ''}">◆</span></span></div>
              <p class="upg-desc">${def.desc}</p>
            </div>
          </div>
          <div class="upg-foot">
            <span class="upg-lv">${built ? 'Украшает остров' : 'Светящаяся гирлянда'}</span>
            <button type="button" class="upg-buy" ${built || !canBuy ? 'disabled' : ''}>
              ${built ? 'Развешано ✦' : `Повесить · ✦ ${def.cost}`}
            </button>
          </div>`;
        const btn = card.querySelector('.upg-buy');
        if (btn && !built) btn.onclick = () => buyGarland(def.id, isleKey);
        upgList.append(card);
      }
      // Also surface Kochkar's classic Sanctuary upgrades (Nest, Feast) right below!
      if (!isMoon && upgrades?.appendCards) {
        upgrades.appendCards(upgList, renderUI);
      }
    }
  }

  // Hook open button to render our rich 3-tab workshop!
  const upgBtn = document.querySelector('#upg-btn');
  const stUpgBtn = document.querySelector('#st-upg-btn');
  if (upgBtn && upgSheet) {
    upgBtn.onclick = () => { voice.start(); stopPlacing(); renderUI(); upgSheet.hidden = false; };
  }
  if (stUpgBtn && upgSheet) {
    stUpgBtn.onclick = () => {
      const ss = document.querySelector('#stats-sheet'); if (ss) ss.hidden = true;
      stopPlacing(); renderUI(); upgSheet.hidden = false;
    };
  }

  function update(dt, t, skyState) {
    const wind = skyState?.wind ?? 0.6;
    const isNight = skyState && (skyState.hour > 18.2 || skyState.hour < 6.4);
    for (let i = popIns.length - 1; i >= 0; i--) {
      const p = popIns[i]; p.t += dt * 2.5;
      const u = Math.min(1, p.t);
      const elastic = u >= 1 ? 1 : 1 - Math.pow(1 - u, 3) * Math.cos(u * Math.PI * 2.2);
      p.group.scale.setScalar(Math.max(0.01, elastic));
      if (u >= 1) popIns.splice(i, 1);
    }
    for (const a of animItems) {
      if (a.kind === 'beacon') {
        a.mesh.rotation.y += dt * a.speed;
      } else if (a.kind === 'flag') {
        a.mesh.rotation.z = Math.sin(t * 2.6 + a.phase) * 0.045 * (0.6 + wind);
      } else if (a.kind === 'pennant') {
        a.mesh.rotation.x = Math.sin(t * (3.2 + wind * 1.4) + a.phase) * (0.20 + 0.14 * wind);
      } else if (a.kind === 'bulb') {
        const tw = 0.72 + 0.28 * Math.sin(t * 3.4 + a.phase);
        a.sprite.material.opacity = tw * (isNight ? 1.0 : 0.78);
      } else if (a.kind === 'pad') {
        const s = 0.92 + 0.14 * Math.sin(t * 4.2 + a.phase);
        a.mesh.scale.setScalar(s);
        a.halo.position.y = 0.45 + 0.12 * Math.sin(t * 3.2 + a.phase);
      } else if (a.kind === 'fountain') {
        a.spire.rotation.y += dt * 1.4;
        a.mist.material.opacity = 0.58 + 0.24 * Math.sin(t * 2.8);
        for (const d of a.drops) {
          const u = ((t * 1.15 + d.phase) % 1);
          const rad = 0.10 + u * 0.64;
          const y = 1.48 + Math.sin(Math.PI * u) * 0.42 - u * u * 1.12;
          d.mesh.position.set(Math.cos(d.angle) * rad, Math.max(0.35, y), Math.sin(d.angle) * rad);
          d.mesh.scale.setScalar(0.65 + 0.55 * Math.sin(Math.PI * u));
        }
      }
    }
  }

  return {
    update,
    renderUI,
    handleTap,
    cozyScore,
    hasPier: (k = getActiveIsland()) => Boolean(state.islands[k]?.plots?.pier),
    igniteAllLights,
    setTreeTricks: tt => { treeTricksRef = tt; },
    openTab: tab => {
      activeTab = tab;
      tabBtns.forEach(x => x.classList.toggle('active', x.dataset.tab === tab));
      stopPlacing(); renderUI();
      if (upgSheet) upgSheet.hidden = false;
    },
    isPlacing: () => Boolean(placingDecorId),
    startPlacing,
    stopPlacing,
    buyPlot,
    buyGarland,
    unlockDecor,
    placeDecorOnSlot,
    state: () => state
  };
}
