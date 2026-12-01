import * as T from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { createDragonMotion } from './dragon-motion.js';
import { heartwood } from './heart.js';

const DEW_KEY = 'toysberry.dew.v1';
export const DEW_COST = 180;

function loadDew() {
  try {
    const raw = JSON.parse(localStorage.getItem(DEW_KEY) || '{}');
    return { owned: Boolean(raw.owned), hatched: Boolean(raw.hatched), taps: Number(raw.taps) || 0 };
  } catch {
    return { owned: false, hatched: false, taps: 0 };
  }
}

export function createDewIsland(ctx) {
  const { scene, plateau, treeModelRaw, babyModelRaw, rockProto, hueShift, games, voice, tweakStats } = ctx;
  const st = loadDew();
  const save = () => { try { localStorage.setItem(DEW_KEY, JSON.stringify(st)); } catch {} };

  const center = new T.Vector3(-14.2, 1.15, -10.2);
  const group = new T.Group(); group.name = 'DewIslandRoot'; scene.add(group);

  // Sculpted Azure Floating Island (seamless clone of plateau tinted with crisp sky-aqua dew moss!)
  const isle = plateau.clone(true);
  isle.position.copy(center);
  isle.rotation.y = -0.85;
  isle.traverse(n => {
    if (!n.isMesh) return;
    n.receiveShadow = true; n.castShadow = false;
    if (n.material?.isMeshStandardMaterial) {
      const m = n.material.clone();
      m.onBeforeCompile = n.material.onBeforeCompile;
      m.color.multiply(new T.Color(0.76, 1.04, 1.18));
      m.emissive = new T.Color(0x0c2432);
      m.emissiveIntensity = 0.22;
      n.material = m;
    }
  });
  group.add(isle);
  isle.updateMatrixWorld(true);

  const ray = new T.Raycaster(), down = new T.Vector3(0, -1, 0);
  function surface(x, z) {
    ray.set(new T.Vector3(x, center.y + 5.5, z), down);
    return ray.intersectObject(isle, true)[0]?.point.y ?? center.y - 8;
  }
  const baseY = surface(center.x, center.z);

  // Cascading Sky Waterfall plunging cleanly off the front-right cliff lip of Dew Island!
  const fallMat = new T.MeshBasicMaterial({ color: 0x8ef0ff, transparent: true, opacity: 0.66, side: T.DoubleSide, depthWrite: false });
  const waterfall = new T.Mesh(new T.PlaneGeometry(0.82, 6.2), fallMat);
  waterfall.position.set(center.x + 3.25, baseY - 3.45, center.z + 3.35);
  waterfall.rotation.y = 0.65;
  group.add(waterfall);

  // Azure Dew Heart Tree
  let tree = null, heart = null;
  const treePos = new T.Vector2(center.x - 2.35, center.z - 0.15);
  if (treeModelRaw) {
    const rawT = treeModelRaw.clone(true);
    const wrap = new T.Group(); wrap.add(rawT);
    const box = new T.Box3().setFromObject(rawT), sz = box.getSize(new T.Vector3()), ctr = box.getCenter(new T.Vector3());
    rawT.position.sub(new T.Vector3(ctr.x, box.min.y, ctr.z));
    wrap.scale.setScalar(3.35 / Math.max(0.1, sz.y));
    wrap.position.set(treePos.x, surface(treePos.x, treePos.y) - 0.04, treePos.y);
    wrap.rotation.y = 0.55;
    heart = heartwood(wrap, rawT, { lunar: true });
    hueShift(wrap, { value: 1 }, { from: 0.30, to: 0.52, width: 0.22, sat: 1.3 });
    tree = wrap;
    group.add(tree);
  }

  // Perimeter boulders tinted with cool wet slate
  const avoid = [{ x: -2.35, z: -0.15, r: 1.25 }];
  if (rockProto) {
    for (const [rx, rz, sc, ang] of [[-1.7, -1.4, 0.9, 0.4], [2.2, -1.1, 0.85, 1.5], [1.9, 1.2, 0.55, 2.2], [-2.1, 1.1, 0.5, 3.1]]) {
      const wx = center.x + rx, wz = center.z + rz, ry = surface(wx, wz);
      if (ry < center.y - 0.9) continue;
      const r = rockProto.clone(true);
      r.scale.multiplyScalar(sc); r.rotation.y = ang; r.position.set(wx, ry - 0.05, wz);
      r.traverse(n => { if (n.isMesh && n.material?.isMeshStandardMaterial) { const m = n.material.clone(); m.color.multiply(new T.Color(0.74, 0.96, 1.12)); n.material = m; } });
      group.add(r);
      avoid.push({ x: rx, z: rz, r: 0.45 + 0.45 * sc });
    }
  }

  // Glowing Azure Egg (visible after island is purchased and before hatching!)
  const eggGroup = new T.Group();
  const eggPos = new T.Vector3(center.x + 0.35, surface(center.x + 0.35, center.z + 0.25), center.z + 0.25);
  eggGroup.position.copy(eggPos);
  const eggMat = new T.MeshStandardMaterial({ color: 0x58dcff, emissive: 0x1688b8, emissiveIntensity: 0.55, roughness: 0.28, metalness: 0.15 });
  const eggMesh = new T.Mesh(new T.SphereGeometry(0.42, 18, 14), eggMat);
  eggMesh.scale.set(0.84, 1.18, 0.84); eggMesh.position.y = 0.46; eggMesh.castShadow = true;
  const nestRing = new T.Mesh(new T.TorusGeometry(0.48, 0.11, 8, 18), new T.MeshStandardMaterial({ color: 0x3b6c6a, roughness: 0.92 }));
  nestRing.rotation.x = Math.PI / 2; nestRing.position.y = 0.09;
  const eggLight = new T.PointLight(0x66e8ff, 1.6, 8.5, 1.7);
  eggLight.position.set(0, 1.2, 0);
  eggGroup.add(eggMesh, nestRing, eggLight);
  group.add(eggGroup);

  // Elemental Baby Dew Dragon (reuses baby.glb via SkeletonUtils.clone + azure water hueShift -> ZERO extra VRAM!)
  const carrier = new T.Group(), pose = new T.Group();
  carrier.add(pose);
  group.add(carrier);
  const shCanvas = document.createElement('canvas'); shCanvas.width = shCanvas.height = 64;
  const shCtx = shCanvas.getContext('2d'), shG = shCtx.createRadialGradient(32, 32, 3, 32, 32, 30);
  shG.addColorStop(0, 'rgba(10,32,42,.68)'); shG.addColorStop(.55, 'rgba(12,38,48,.28)'); shG.addColorStop(1, 'rgba(12,38,48,0)');
  shCtx.fillStyle = shG; shCtx.fillRect(0, 0, 64, 64);
  const dewShadow = new T.Mesh(new T.PlaneGeometry(1.45, 1.75), new T.MeshBasicMaterial({ map: new T.CanvasTexture(shCanvas), transparent: true, depthWrite: false }));
  dewShadow.rotation.x = -Math.PI / 2;
  group.add(dewShadow);

  let rig = null, model = null;
  if (babyModelRaw) {
    model = cloneSkinned(babyModelRaw);
    model.traverse(n => {
      if (!n.isMesh) return;
      n.castShadow = true; n.frustumCulled = false;
      if (Array.isArray(n.material)) n.material = n.material.map(m => m.clone());
      else if (n.material) n.material = n.material.clone();
      for (const m of Array.isArray(n.material) ? n.material : [n.material]) {
        if (m?.isMeshStandardMaterial) {
          m.color.multiply(new T.Color(0.84, 1.06, 1.24));
          m.emissive = new T.Color(0x0c3448);
          m.emissiveIntensity = 0.28;
        }
      }
    });
    // Shift warm amber-orange scales into vivid sky-aqua & sapphire dew dragon colors!
    hueShift(model, { value: 1 }, { from: 0.08, to: 0.54, width: 0.22, sat: 1.32 });
    rig = createDragonMotion(model, { weakHindFoot: false });
    rig.setPlayful(1);
    rig.setBody({ neck: 0.45, tuck: 0.65 });
    rig.setStride(0.24);
    rig.setFlap?.(2.1);
    pose.add(model);
    pose.scale.setScalar(1.32);
  }
  const local = new T.Vector2(0.35, 0.25);
  const prevLocal = local.clone();
  const walkFrom = local.clone(), walkTo = local.clone();
  const stops = [[0.4, 0.25], [1.25, -0.35], [-0.45, -0.65], [0.85, 0.85], [-0.55, 0.65]];
  let stopIdx = 0, phase = 'idle', age = 0, limit = 5.5, facing = 0.4, height = 0, angle = 0;

  function syncVisibility() {
    eggGroup.visible = st.owned && !st.hatched;
    carrier.visible = st.owned && st.hatched;
    dewShadow.visible = st.owned && st.hatched;
    if (tree) tree.visible = true;
  }
  syncVisibility();

  function buy() {
    if (st.owned) return true;
    const p = games.progress();
    if (p.sparks < DEW_COST) return false;
    p.sparks -= DEW_COST;
    st.owned = true;
    save();
    syncVisibility();
    games.award(0, 25, false);
    voice.play('win');
    heart?.boost(1.6);
    games.burst(eggPos.clone().add(new T.Vector3(0, 0.8, 0)), 0x66e8ff, 38, 3.4, 1.3);
    games.shockwave(eggPos.clone().add(new T.Vector3(0, 0.5, 0)), 0x8ef5ff, 8.5, false);
    return true;
  }

  function tapEgg() {
    if (!st.owned || st.hatched) return false;
    st.taps++;
    save();
    voice.play('pop', st.taps);
    const p = eggPos.clone().add(new T.Vector3(0, 0.65, 0));
    games.burst(p, 0x72f0ff, 16 + st.taps * 6, 2.2, 1.0);
    if (st.taps >= 3) {
      st.hatched = true;
      save();
      syncVisibility();
      voice.play('win'); voice.play('hatch');
      games.burst(p, 0x72f0ff, 44, 3.4, 1.3);
      games.shockwave(p, 0xffe48a, 7.2, false);
      games.award(10, 20, false);
      startAct('purr', 2.8);
      return 'hatched';
    }
    return st.taps;
  }

  function startAct(nextPhase, sec = 3.0) {
    phase = nextPhase; age = 0; limit = sec;
    if (nextPhase === 'walk') {
      stopIdx = (stopIdx + 1) % stops.length;
      walkFrom.copy(local);
      walkTo.set(...stops[stopIdx]);
      limit = Math.max(1.8, walkFrom.distanceTo(walkTo) / 0.32);
    }
    if (nextPhase === 'takeoff') { angle = Math.atan2(local.y, local.x); voice.play('wing'); }
    if (nextPhase === 'purr') {
      voice.play('purr');
      games.burst(carrier.position.clone().add(new T.Vector3(0, 0.65, 0)), 0x72f0ff, 16, 2.1, 0.9);
    }
  }

  function breath() {
    if (!st.owned || !st.hatched) return;
    startAct('fire', 1.6);
    voice.play('chime', 3);
    const wp = carrier.position.clone().add(new T.Vector3(Math.sin(facing) * 0.75, 0.55, Math.cos(facing) * 0.75));
    games.burst(wp, 0x56e0ff, 28, 3.1, 1.15);
    games.burst(wp, 0xd8faff, 16, 2.4, 0.9);
    games.shockwave(wp, 0x6ef0ff, 5.8, false);
    heart?.boost(1.0);
    games.award(0, 5, true);
    tweakStats?.({ mood: 10, flame: 10 }, 'kochkar');
  }

  function feed() {
    if (!st.owned || !st.hatched) return;
    voice.play('berry');
    startAct('purr', 2.4);
    const wp = carrier.position.clone().add(new T.Vector3(0, 0.55, 0));
    games.burst(wp, 0x72f5d4, 22, 2.4, 1.0);
    heart?.boost(0.8);
    games.award(0, 8, true);
  }

  function update(dt, t, skyState) {
    if (heart) heart(t, dt);
    if (tree) tree.rotation.z = Math.sin(t * 1.7 + 1.2) * 0.011 * (skyState?.wind ?? 0.6);
    if (eggGroup.visible) {
      eggMesh.rotation.z = Math.sin(t * (2.6 + st.taps * 2.2)) * (0.04 + st.taps * 0.04);
      eggMat.emissiveIntensity = 0.45 + 0.25 * Math.sin(t * 3.4) + st.taps * 0.22;
    }
    if (!carrier.visible) return;
    age += dt;
    const u = Math.min(1, age / limit);
    prevLocal.copy(local);
    if (phase === 'walk') {
      const k = u * u * (3 - 2 * u);
      local.lerpVectors(walkFrom, walkTo, k);
      const dx = walkTo.x - local.x, dz = walkTo.y - local.y;
      if (Math.hypot(dx, dz) > 0.03) {
        const want = Math.atan2(dx, dz);
        facing += Math.atan2(Math.sin(want - facing), Math.cos(want - facing)) * (1 - Math.exp(-dt * 6));
      }
      // Keep clear of tree & rocks!
      for (const b of avoid) {
        const ox = local.x - b.x, oz = local.y - b.z, d = Math.hypot(ox, oz);
        if (d < b.r + 0.55 && d > 1e-3) { local.x = b.x + ox / d * (b.r + 0.55); local.y = b.z + oz / d * (b.r + 0.55); }
      }
      height *= Math.exp(-dt * 6);
    } else if (phase === 'takeoff') {
      height = 0.55 * u;
    } else if (phase === 'fly') {
      angle += dt * 1.15;
      const R = 2.05;
      local.lerp(new T.Vector2(0.3 + Math.cos(angle) * R, Math.sin(angle) * R * 0.85), 1 - Math.exp(-dt * 3));
      const want = Math.atan2(-Math.sin(angle) * R, Math.cos(angle) * R * 0.85);
      facing += Math.atan2(Math.sin(want - facing), Math.cos(want - facing)) * (1 - Math.exp(-dt * 4.5));
      height = 1.65 + 0.16 * Math.sin(age * 5.2);
    } else if (phase === 'land') {
      height *= Math.exp(-dt * 4.5);
    } else {
      height *= Math.exp(-dt * 6);
    }
    if (age >= limit) {
      if (phase === 'takeoff') startAct('fly', 5.8);
      else if (phase === 'fly') startAct('land', 1.2);
      else if (phase === 'idle') startAct(Math.random() < 0.65 ? 'walk' : 'takeoff', 2.8);
      else startAct('idle', 4.5);
    }

    const wx = center.x + local.x, wz = center.z + local.y;
    const wy = surface(wx, wz);
    const groundY = wy > center.y - 0.8 ? wy : baseY;
    carrier.position.set(wx, groundY + height, wz);
    carrier.rotation.y = facing;
    dewShadow.position.set(wx, groundY + 0.03, wz);
    dewShadow.scale.setScalar(Math.max(0.45, 1 - height * 0.22));
    if (rig) {
      rig.update(dt, {
        phase: phase === 'fire' ? 'angry' : phase,
        age, limit, u,
        stepDist: local.distanceTo(prevLocal),
        turnRate: 0, height, wingSlip: 0,
        voiceSignal: phase === 'fire' ? Math.sin(Math.PI * u) : 0,
        aimYaw: 0, aimPitch: 0, fireIntensity: phase === 'fire' ? 1 : 0,
        bank: phase === 'fly' ? 0.25 : 0,
        onFootstep() {}
      });
    }
  }

  return {
    center, baseY, isle, tree, treePos, heart, eggGroup, carrier, model,
    isOwned: () => st.owned,
    isHatched: () => st.hatched,
    taps: () => st.taps,
    buy,
    tapEgg,
    breath,
    feed,
    fly: () => st.owned && st.hatched && startAct('takeoff', 0.9),
    walk: () => st.owned && st.hatched && startAct('walk', 2.8),
    phase: () => !st.owned ? 'locked' : (!st.hatched ? 'egg' : phase),
    update
  };
}
