import * as T from 'three';

const DEG = Math.PI / 180;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = x => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const windowBell = (u, a, b, c, d) => smooth((u - a) / Math.max(1e-4, b - a)) * (1 - smooth((u - c) / Math.max(1e-4, d - c)));

/**
 * Custom 102-bone procedural & IK motion engine for the Moon Elder Dragon.
 * Conquers Tripo's asymmetric/crooked 102-bone rig by:
 *   1. Converting ALL anatomical Euler deltas into each bone's exact bind-world basis (setWorldDelta)
 *      so crooked/misnamed bones (like right wing shoulder `tripo::Spine_4`) rotate along true model axes!
 *   2. 2nd-order damped-spring physics on spine, 3-bone graceful neck, 10-bone crescent tail,
 *      feathered wing fans, and ALL secondary cheek/shoulder/hip feather plumes!
 *   3. Zero-slip 2-bone Walk-IK + Ground-IK across all 4 feline-dragon legs (no sinking, no duck-waddle).
 *   4. Graceful soaring angel-wing flight, folded-wing lunar dive, celestial spellcast, and live Look-At!
 */
export function createMoonMotion(dragonScene) {
  const byName = name => dragonScene.getObjectByName(name) || dragonScene.getObjectByName(name.replace(/::/g, ''));

  const root     = byName('tripo::Root');
  const spine0   = byName('tripo::Spine_0');
  const spine1   = byName('tripo::Spine_1');
  const spine2   = byName('tripo::Spine_2');
  const spine3   = byName('tripo::Spine_3');
  const neck0    = byName('tripo::Head_0');
  const neck1    = byName('tripo::Head_1');
  const head     = byName('tripo::Head_2');

  // 4 legs (5 bones each, cleanly mapped from GLB inverseBindMatrices!)
  const frontL = { id: 'LF', sg:  1, scap: byName('bone_15'), upper: byName('bone_16'), mid: byName('bone_17'), lower: byName('bone_18'), paw: byName('bone_19') };
  const frontR = { id: 'RF', sg: -1, scap: byName('bone_53'), upper: byName('bone_54'), mid: byName('bone_55'), lower: byName('bone_56'), paw: byName('bone_57') };
  const hindL  = { id: 'LH', sg:  1, hip:  byName('bone_2'),  upper: byName('bone_3'),  mid: byName('bone_4'),  lower: byName('bone_5'),  paw: byName('bone_6')  };
  const hindR  = { id: 'RH', sg: -1, hip:  byName('bone_7'),  upper: byName('bone_8'),  mid: byName('bone_9'),  lower: byName('bone_10'), paw: byName('bone_11') };

  // Feathered wings (note Tripo misnamed right wing shoulder `tripo::Spine_4`!)
  const wingL = {
    sg: 1,
    shoulder: byName('bone_58'),
    elbow: byName('bone_59'),
    feathers: [
      [byName('bone_60'), byName('bone_61')],
      [byName('bone_62'), byName('bone_63')],
      [byName('bone_64'), byName('bone_65')]
    ].map(([a, b]) => [a, b].filter(Boolean))
  };
  const wingR = {
    sg: -1,
    shoulder: byName('tripo::Spine_4'),
    elbow: byName('bone_67'),
    feathers: [
      [byName('bone_68'), byName('bone_69')],
      [byName('bone_70'), byName('bone_71')],
      [byName('bone_72'), byName('bone_73')]
    ].map(([a, b]) => [a, b].filter(Boolean))
  };

  // 10-bone curled crescent tail!
  const tail = [
    byName('bone_82'), byName('bone_83'), byName('tripo::Tail_0'),
    byName('bone_85'), byName('bone_86'), byName('bone_87'),
    byName('bone_88'), byName('bone_89'), byName('bone_90'), byName('bone_91')
  ].filter(Boolean);

  // Secondary feather plumes (cheek tufts, shoulder plumes, hip plumes) for silky spring flutter!
  const cheekPlumesL = [byName('bone_43'), byName('bone_44'), byName('bone_47'), byName('bone_48')].filter(Boolean);
  const cheekPlumesR = [byName('bone_45'), byName('bone_46'), byName('bone_49'), byName('bone_50')].filter(Boolean);
  const shoulderPlumesL = [byName('bone_74'), byName('bone_75'), byName('bone_76')].filter(Boolean);
  const shoulderPlumesR = [byName('bone_77'), byName('bone_78'), byName('bone_79')].filter(Boolean);
  const hipPlumesL = [byName('bone_94'), byName('bone_95'), byName('bone_98'), byName('bone_99')].filter(Boolean);
  const hipPlumesR = [byName('bone_96'), byName('bone_97'), byName('bone_100'), byName('bone_101')].filter(Boolean);

  dragonScene.updateMatrixWorld(true);
  const invScene = dragonScene.matrixWorld.clone().invert();
  const tmpMat = new T.Matrix4(), tmpPos = new T.Vector3(), tmpScale = new T.Vector3();

  const records = new Map();
  const ordered = [];
  function capture(node, omega = 12, zeta = 0.78) {
    if (!node || records.has(node)) return;
    tmpMat.multiplyMatrices(invScene, node.matrixWorld);
    const bQ = new T.Quaternion();
    tmpMat.decompose(tmpPos, bQ, tmpScale);
    const rec = {
      node, restPos: node.position.clone(), restQuat: node.quaternion.clone(),
      bindWorldQuat: bQ, bindWorldQuatInv: bQ.clone().invert(),
      omega, zeta,
      cur: [0, 0, 0], vel: [0, 0, 0], tgt: [0, 0, 0]
    };
    records.set(node, rec);
    ordered.push(rec);
  }

  capture(root, 12, 0.78);
  capture(spine0, 11.5, 0.74);
  capture(spine1, 11.0, 0.70);
  capture(spine2, 10.5, 0.68);
  capture(spine3, 10.0, 0.66);
  capture(neck0, 9.2, 0.56);
  capture(neck1, 8.8, 0.52);
  capture(head, 10.5, 0.58);

  tail.forEach((b, i) => {
    const f = i / Math.max(1, tail.length - 1);
    capture(b, lerp(7.8, 4.8, f), lerp(0.42, 0.24, f));
  });

  for (const w of [wingL, wingR]) {
    capture(w.shoulder, 9.2, 0.52);
    capture(w.elbow, 8.0, 0.42);
    for (const pair of w.feathers) {
      pair.forEach((b, i) => capture(b, i === 0 ? 7.2 : 5.8, i === 0 ? 0.36 : 0.28));
    }
  }
  for (const leg of [frontL, frontR, hindL, hindR]) {
    for (const b of [leg.scap, leg.hip, leg.upper, leg.mid, leg.lower, leg.paw]) capture(b, 16.5, 0.82);
  }
  for (const b of [...cheekPlumesL, ...cheekPlumesR, ...shoulderPlumesL, ...shoulderPlumesR, ...hipPlumesL, ...hipPlumesR]) {
    capture(b, 6.2, 0.32);
  }

  // ---- 2-bone IK chains for zero-slip feline-dragon walking + floor contact ----
  const ikLegs = [];
  {
    const mp = (node, out) => out.setFromMatrixPosition(tmpMat.multiplyMatrices(invScene, node.matrixWorld));
    const S = new T.Vector3(), E = new T.Vector3(), W = new T.Vector3();
    const chain = (a, b, c, keep) => {
      if (!a || !b || !c || !keep) return null;
      mp(a, S); mp(b, E); mp(c, W);
      const n0 = new T.Vector3().subVectors(S, E).cross(new T.Vector3().subVectors(W, E));
      const L1 = S.distanceTo(E), L2 = E.distanceTo(W);
      return {
        a, b, c, keep,
        restW: W.clone(),
        floorY: W.y,
        legLen: L1 + L2,
        n0: n0.lengthSq() > 1e-10 ? n0.normalize() : new T.Vector3(1, 0, 0)
      };
    };
    const add = (id, ch) => { if (ch) ikLegs.push({ id, chains: [ch] }); };
    add('LF', chain(frontL.upper, frontL.mid, frontL.lower, frontL.paw));
    add('RF', chain(frontR.upper, frontR.mid, frontR.lower, frontR.paw));
    add('LH', chain(hindL.upper, hindL.mid, hindL.lower, hindL.paw));
    add('RH', chain(hindR.upper, hindR.mid, hindR.lower, hindR.paw));
  }

  const ik = {
    inv: new T.Matrix4(), m: new T.Matrix4(), p: new T.Vector3(), s: new T.Vector3(),
    S: new T.Vector3(), E: new T.Vector3(), W: new T.Vector3(), Tg: new T.Vector3(),
    a: new T.Vector3(), b: new T.Vector3(), n: new T.Vector3(),
    qa: new T.Quaternion(), qb: new T.Quaternion(), R: new T.Quaternion(), keepQ: new T.Quaternion()
  };
  const ikPos = (node, out) => out.setFromMatrixPosition(ik.m.multiplyMatrices(ik.inv, node.matrixWorld));
  const ikQuat = (node, out) => { ik.m.multiplyMatrices(ik.inv, node.matrixWorld).decompose(ik.p, out, ik.s); return out; };
  function ikRotate(node, R) {
    ikQuat(node.parent, ik.qa); ikQuat(node, ik.qb);
    node.quaternion.copy(ik.qa.invert().multiply(R).multiply(ik.qb));
    node.updateWorldMatrix(false, true);
  }
  function solveChainTarget(C, targetPos, pawPitchRad = 0) {
    ikQuat(C.keep, ik.keepQ);
    ikPos(C.a, ik.S); ikPos(C.b, ik.E); ikPos(C.c, ik.W);
    ik.Tg.copy(targetPos);
    const L1 = ik.S.distanceTo(ik.E), L2 = ik.E.distanceTo(ik.W);
    const d = clamp(ik.S.distanceTo(ik.Tg), Math.abs(L1 - L2) + 1e-4, L1 + L2 - 1e-4);
    ik.a.subVectors(ik.S, ik.E); ik.b.subVectors(ik.W, ik.E);
    ik.n.crossVectors(ik.a, ik.b);
    if (ik.n.lengthSq() < 1e-12) ik.n.copy(C.n0);
    else { ik.n.normalize(); if (ik.n.dot(C.n0) < 0) ik.n.negate(); }
    const want = Math.acos(clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1));
    ikRotate(C.b, ik.R.setFromAxisAngle(ik.n, want - ik.a.angleTo(ik.b)));
    ikPos(C.c, ik.W);
    ik.a.subVectors(ik.W, ik.S).normalize(); ik.b.subVectors(ik.Tg, ik.S).normalize();
    ikRotate(C.a, ik.R.setFromUnitVectors(ik.a, ik.b));
    if (Math.abs(pawPitchRad) > 1e-4) {
      ik.R.setFromAxisAngle(new T.Vector3(1, 0, 0), pawPitchRad);
      ik.keepQ.premultiply(ik.R);
    }
    ikQuat(C.keep.parent, ik.qa);
    C.keep.quaternion.copy(ik.qa.invert().multiply(ik.keepQ));
    C.keep.updateWorldMatrix(false, true);
  }

  const tmpEuler = new T.Euler(0, 0, 0, 'YXZ');
  const qWorld = new T.Quaternion(), qLocal = new T.Quaternion();
  function setWorldDelta(rec, rx, ry, rz) {
    tmpEuler.set(rx * DEG, ry * DEG, rz * DEG, 'YXZ');
    qWorld.setFromEuler(tmpEuler);
    qLocal.copy(rec.bindWorldQuatInv).multiply(qWorld).multiply(rec.bindWorldQuat);
    rec.node.quaternion.copy(rec.restQuat).multiply(qLocal);
  }
  function addDeg(node, rx = 0, ry = 0, rz = 0) {
    const rec = node && records.get(node);
    if (!rec) return;
    rec.tgt[0] += rx; rec.tgt[1] += ry; rec.tgt[2] += rz;
  }
  function applyWing(w, sh, el, f0, f1) {
    const sg = w.sg;
    addDeg(w.shoulder, sh[0], sg * sh[1], sg * sh[2]);
    addDeg(w.elbow, el[0], sg * el[1], sg * el[2]);
    w.feathers.forEach((pair, idx) => {
      const fan = 1 + idx * 0.12;
      if (pair[0]) addDeg(pair[0], f0[0] * fan, sg * f0[1] * fan, sg * f0[2] * fan);
      if (pair[1]) addDeg(pair[1], f1[0] * fan, sg * f1[1] * fan, sg * f1[2] * fan);
    });
  }
  function applyFlightLegs(tuck, reach = 0, bob = 0) {
    const t = clamp(tuck * (1 - reach * 0.9), 0, 1), r = clamp(reach, 0, 1);
    for (const leg of [frontL, frontR]) {
      addDeg(leg.scap, 12 * t, 0, leg.sg * (-6 * t));
      addDeg(leg.upper, 58 * t - 14 * r + 3 * bob * t, leg.sg * (-6 * t), leg.sg * (-10 * t));
      addDeg(leg.mid, 42 * t + 10 * r, 0, 0);
      addDeg(leg.lower, 32 * t + 8 * r, 0, 0);
      addDeg(leg.paw, 28 * t, 0, 0);
    }
    for (const leg of [hindL, hindR]) {
      addDeg(leg.hip, 12 * t, 0, leg.sg * (-6 * t));
      addDeg(leg.upper, 64 * t - 14 * r + 3.5 * bob * t, 0, leg.sg * (-10 * t));
      addDeg(leg.mid, 26 * t + 8 * r, 0, 0);
      addDeg(leg.lower, 36 * t + 10 * r, 0, 0);
      addDeg(leg.paw, 28 * t, 0, 0);
    }
  }

  let clock = 0, gaitPhase = 0, flapPhase = 0, smoothSpeed = 0, smoothWalkW = 0;
  let rootOff = [0, 0, 0], rootVel = [0, 0, 0], tgtRootOff = [0, 0, 0];
  const GAIT = { LH: 0.0, LF: 0.25, RH: 0.50, RF: 0.75 };
  let strideWorld = 0.85;

  function update(dt, state = {}) {
    const {
      phase = 'idle',
      age = 0,
      limit = 1,
      u = 0,
      stepDist = 0,
      bank = 0,
      dive = 0,
      lookYaw = 0,
      lookPitch = 0,
      lookWeight = 0.55,
      castPower = 0
    } = state;

    clock += dt;
    for (let i = 0; i < ordered.length; i++) {
      const t = ordered[i].tgt;
      t[0] = 0; t[1] = 0; t[2] = 0;
    }
    tgtRootOff[0] = 0; tgtRootOff[1] = 0; tgtRootOff[2] = 0;

    const isWalking = phase === 'walk';
    const isAirborne = phase === 'fly' || phase === 'takeoff' || phase === 'land';
    const speedNorm = isWalking ? clamp(stepDist / Math.max(dt * 0.45, 1e-4), 0.2, 1.35) : 0;
    smoothSpeed += (speedNorm - smoothSpeed) * (1 - Math.exp(-dt * 9));
    smoothWalkW += ((isWalking ? 1 : 0) - smoothWalkW) * (1 - Math.exp(-dt * 9));

    // 1. Living celestial breathing + serene idle micro-motion
    const breath = Math.sin(clock * 2.15);
    const breatheK = isAirborne ? 0.35 : 1.0;
    addDeg(spine1, 1.6 * breath * breatheK, 0, 0);
    addDeg(spine2, -2.0 * breath * breatheK, 0, 0);
    addDeg(spine3, 2.2 * breath * breatheK, 0, 0);
    addDeg(neck0, -2.4 * breath * breatheK, 0, 0);
    addDeg(neck1, 1.8 * breath * breatheK, 0, 0);
    addDeg(head, -1.2 * breath * breatheK, 0, 0);

    if (phase === 'idle') {
      const sway = Math.sin(clock * 0.95);
      const sway2 = Math.sin(clock * 0.52 + 1.1);
      addDeg(spine2, 0, 2.5 * sway2, 1.5 * sway);
      addDeg(neck0, 2.0 * sway2, 6.5 * sway2, 2.0 * sway);
      addDeg(neck1, -1.5 * sway, 8.0 * sway2, 2.5 * sway);
      addDeg(head, 2.5 * Math.sin(clock * 1.4), 9.5 * sway2, 3.5 * sway);
      // Serene hovering angel-wing breathe (+sh[2] lifts wings UP/OUT on Moon Dragon!)
      const wb = Math.sin(clock * 2.15 - 0.55);
      applyWing(wingL, [1.5 * wb, 3.0 * wb, 5.5 * wb], [0, 2 * wb, 4.5 * wb], [0, 1.5 * wb, 5.5 * wb], [0, 0, 6.5 * wb]);
      applyWing(wingR, [1.5 * wb, 3.0 * wb, 5.5 * wb], [0, 2 * wb, 4.5 * wb], [0, 1.5 * wb, 5.5 * wb], [0, 0, 6.5 * wb]);
      // Crescent tail gently sways like a celestial pendulum
      tail.forEach((b, i) => {
        const w = (i + 1) / tail.length;
        addDeg(b, 3.8 * w * Math.sin(clock * 1.75 - i * 0.45), 6.2 * w * Math.sin(clock * 1.15 - i * 0.52), 0);
      });
    }

    // 2. Graceful feline-dragon walk (counter-rotating spine/shoulders + zero-slip 2-bone Walk-IK)
    if (isWalking) {
      gaitPhase = (gaitPhase + (stepDist > 1e-5 ? stepDist / strideWorld : dt * 1.05)) % 1;
    }
    const walkW = clamp(smoothWalkW, 0, 1);
    if (walkW > 0.01 && !isAirborne) {
      const th = gaitPhase * Math.PI * 2;
      const heave = Math.sin(2 * th - 0.55);
      const sway = Math.sin(th - 0.25);
      const yaw = Math.sin(th);
      const roll = Math.cos(th - 0.15);
      tgtRootOff[1] += 0.012 * heave * walkW;
      tgtRootOff[0] += 0.010 * sway * walkW;
      addDeg(spine0, 2.5 * heave * walkW, -3.5 * yaw * walkW, 3.2 * roll * walkW);
      addDeg(spine1, -1.8 * heave * walkW, 2.0 * yaw * walkW, -2.0 * roll * walkW);
      addDeg(spine2, 2.0 * heave * walkW, 4.0 * yaw * walkW, -3.0 * roll * walkW);
      addDeg(spine3, -1.6 * heave * walkW, 3.5 * yaw * walkW, -2.5 * roll * walkW);
      addDeg(neck0, 2.8 * heave * walkW, -2.5 * sway * walkW, 1.5 * roll * walkW);
      addDeg(neck1, -2.4 * heave * walkW, -1.8 * sway * walkW, 1.0 * roll * walkW);
      addDeg(head, -1.5 * heave * walkW + 2.0 * walkW, 2.2 * sway * walkW, 0);
      const wBob = Math.sin(2 * th - 1.1);
      applyWing(wingL, [2 * wBob * walkW, -4 * walkW, -7.5 * wBob * walkW], [0, 0, -6 * wBob * walkW], [0, 0, -7 * wBob * walkW], [0, 0, -8 * wBob * walkW]);
      applyWing(wingR, [2 * wBob * walkW, -4 * walkW, -7.5 * wBob * walkW], [0, 0, -6 * wBob * walkW], [0, 0, -7 * wBob * walkW], [0, 0, -8 * wBob * walkW]);
      tail.forEach((b, i) => {
        const w = (i + 1) / tail.length;
        addDeg(b, 3.0 * w * Math.sin(2 * th - i * 0.45) * walkW, (5.5 + 5.0 * w) * Math.sin(th - 0.4 - i * 0.5) * walkW, 0);
      });
    }

    // 3. Takeoff, graceful soaring angel-wing flight, folded-wing lunar dive & cushioned landing
    if (phase === 'takeoff') {
      const crouch = windowBell(u, 0, 0.24, 0.34, 0.52);
      const air = smooth((u - 0.35) / 0.45);
      flapPhase = u < 0.35 ? lerp(-1.2, -1.55, u / 0.35) : -1.55 + ((u - 0.35) / 0.65) * Math.PI * 1.7;
      const dn = Math.sin(flapPhase);
      tgtRootOff[1] += -0.042 * crouch + 0.036 * air;
      applyFlightLegs(air, 0, dn);
      addDeg(spine0, 10 * crouch - 8 * air, 0, 0);
      addDeg(spine2, 12 * crouch - 10 * air, 0, 0);
      addDeg(neck0, 10 * crouch - 14 * air, 0, 0);
      addDeg(head, -14 * crouch + 8 * air, 0, 0);
      const sp = smooth((u - 0.16) / 0.42);
      applyWing(wingL, [8 * dn * air, -10 * sp, -10 * crouch + sp * (28 + 30 * dn)], [4 * sp, -6 * sp, 6 + 20 * Math.sin(flapPhase - 0.5) * sp], [0, -4 * sp, 8 + 24 * Math.sin(flapPhase - 0.9) * sp], [0, 0, 22 * Math.sin(flapPhase - 1.2) * sp]);
      applyWing(wingR, [8 * dn * air, -10 * sp, -10 * crouch + sp * (28 + 30 * dn)], [4 * sp, -6 * sp, 6 + 20 * Math.sin(flapPhase - 0.5) * sp], [0, -4 * sp, 8 + 24 * Math.sin(flapPhase - 0.9) * sp], [0, 0, 22 * Math.sin(flapPhase - 1.2) * sp]);
      tail.forEach((b, i) => {
        const w = (i + 1) / tail.length;
        addDeg(b, -10 * crouch - 12 * w * air, 5 * w * Math.sin(flapPhase - i * 0.4), 0);
      });
    }

    if (phase === 'fly') {
      const d = clamp(dive, 0, 1);
      const amp = 1 - 0.86 * d;
      flapPhase += dt * (5.2 - 1.2 * d);
      const sL = (Math.sin(flapPhase) + 0.22 * Math.sin(2 * flapPhase)) * amp;
      const eL = Math.sin(flapPhase - 0.55) * amp;
      const wL = Math.sin(flapPhase - 1.05) * amp;
      const fl = Math.sin(clock * 28) * d;
      const bob = Math.sin(flapPhase - 0.35) * amp;
      const bankDeg = clamp(bank / DEG, -34, 34);
      tgtRootOff[1] += 0.032 + 0.026 * bob;
      applyFlightLegs(1.0 + 0.12 * d, 0, bob);
      addDeg(spine0, -6 + 4 * bob, -bankDeg * 0.2, 0);
      addDeg(spine2, -8 - 5 * bob + 6 * d, -bankDeg * 0.25, 0);
      addDeg(neck0, 8 - 5 * bob + 10 * d, -bankDeg * 0.35, 0);
      addDeg(neck1, -6 + 3 * bob - 8 * d, -bankDeg * 0.3, 0);
      addDeg(head, -5 + 2.5 * bob - 8 * d, -bankDeg * 0.4, bankDeg * 0.25);
      // Graceful soaring angel wings (+sh[2] lifts UP/WIDE!) <-> sleek swept-back lunar dive wings!
      const sh = [lerp(10 * sL, -6 + 2 * fl, d), lerp(-8 + 8 * sL, -22, d), lerp(28 + 34 * sL, -6 + 3 * fl, d)];
      const el = [lerp(4, -2, d), lerp(-6, -14, d), lerp(8 + 24 * eL, -10 + 3 * fl, d)];
      const f0 = [0, lerp(-4, -10, d), lerp(10 + 28 * wL, -12 + 4 * fl, d)];
      const f1 = [0, 0, lerp(8 + 26 * wL, -10 + 4 * fl, d)];
      applyWing(wingL, sh, el, f0, f1);
      applyWing(wingR, sh, el, f0, f1);
      tail.forEach((b, i) => {
        const w = (i + 1) / tail.length;
        addDeg(b, (-6 * w * Math.sin(flapPhase - 0.7 - i * 0.4)) * (1 - 0.7 * d), 5.5 * w * Math.sin(clock * 2.4 - i * 0.5) + bankDeg * 0.3 * w, 0);
      });
    }

    if (phase === 'land') {
      const flare = windowBell(u, 0.14, 0.42, 0.58, 0.80);
      const reach = smooth(clamp((u - 0.34) / 0.34, 0, 1)) * (1 - smooth((u - 0.72) / 0.20));
      const impact = windowBell(u, 0.68, 0.76, 0.82, 0.99);
      flapPhase += dt * 4.6 * (1 - 0.6 * smooth((u - 0.62) / 0.3));
      const brk = Math.sin(flapPhase) * (1 - smooth((u - 0.68) / 0.25));
      tgtRootOff[1] += 0.02 * flare - 0.042 * impact;
      applyFlightLegs(1 - smooth((u - 0.34) / 0.34), reach, brk);
      addDeg(spine2, -12 * flare + 10 * impact, 0, 0);
      addDeg(neck0, 8 * flare + 10 * impact, 0, 0);
      addDeg(head, 10 * flare - 8 * impact, 0, 0);
      const airW = 1 - smooth((u - 0.68) / 0.30);
      applyWing(wingL, [-10 * flare + 6 * brk, -14 * flare, (28 + 22 * brk) * airW], [0, -6 * flare, 8 * airW], [0, -4 * flare, 10 * airW], [0, 0, 8 * airW]);
      applyWing(wingR, [-10 * flare + 6 * brk, -14 * flare, (28 + 22 * brk) * airW], [0, -6 * flare, 8 * airW], [0, -4 * flare, 10 * airW], [0, 0, 8 * airW]);
    }

    // 4. Celestial Moonbeam / Starlight Spellcast!
    if (phase === 'cast') {
      const charge = windowBell(u, 0.0, 0.22, 0.28, 0.40);
      const beam = windowBell(u, 0.26, 0.36, 0.76, 0.96);
      const shimmer = Math.sin(clock * 20) * beam;
      tgtRootOff[1] += -0.024 * charge + 0.024 * beam;
      addDeg(spine0, 6 * charge - 8 * beam, 0, 0);
      addDeg(spine2, 8 * charge - 10 * beam, 0, 0);
      addDeg(spine3, 6 * charge - 8 * beam, 0, 0);
      addDeg(neck0, 10 * charge - 12 * beam, 0, 0);
      addDeg(neck1, -6 * charge + 6 * beam, 0, 0);
      addDeg(head, -12 * charge + 8 * beam + 2.5 * shimmer, 0, 0);
      // Wings flare majestically HIGH & WIDE like an angel as starlight radiates!
      applyWing(wingL, [-6 * beam, -14 * beam + 6 * charge, 34 * beam - 8 * charge + 4 * shimmer], [0, -8 * beam, 14 * beam], [0, -6 * beam, 16 * beam], [0, 0, 14 * beam]);
      applyWing(wingR, [-6 * beam, -14 * beam + 6 * charge, 34 * beam - 8 * charge + 4 * shimmer], [0, -8 * beam, 14 * beam], [0, -6 * beam, 16 * beam], [0, 0, 14 * beam]);
      tail.forEach((b, i) => {
        const w = (i + 1) / tail.length;
        addDeg(b, -12 * w * charge + 14 * w * beam, 12 * w * Math.sin(clock * 6 - i * 0.5) * beam, 0);
      });
    }

    // 5. Secondary living feather plumes flutter (cheek tufts, shoulder & hip plumes!)
    const windSpeed = isAirborne ? 10.5 : (isWalking ? 5.2 : 2.4);
    const windAmp = isAirborne ? 12.0 : (isWalking ? 5.5 : 2.8) + 6.0 * castPower;
    cheekPlumesL.forEach((b, i) => addDeg(b, windAmp * 0.4 * Math.sin(clock * windSpeed - i), windAmp * 0.5 * Math.cos(clock * windSpeed * 0.8 - i), -windAmp * 0.5 * Math.sin(clock * windSpeed)));
    cheekPlumesR.forEach((b, i) => addDeg(b, windAmp * 0.4 * Math.sin(clock * windSpeed - i + 0.4), -windAmp * 0.5 * Math.cos(clock * windSpeed * 0.8 - i), windAmp * 0.5 * Math.sin(clock * windSpeed + 0.3)));
    shoulderPlumesL.forEach((b, i) => addDeg(b, windAmp * 0.6 * Math.sin(clock * windSpeed - i * 0.7), 0, -windAmp * 0.4 * Math.sin(clock * windSpeed)));
    shoulderPlumesR.forEach((b, i) => addDeg(b, windAmp * 0.6 * Math.sin(clock * windSpeed - i * 0.7 + 0.5), 0, windAmp * 0.4 * Math.sin(clock * windSpeed)));
    hipPlumesL.forEach((b, i) => addDeg(b, windAmp * 0.5 * Math.sin(clock * windSpeed - i * 0.6), 0, 0));
    hipPlumesR.forEach((b, i) => addDeg(b, windAmp * 0.5 * Math.sin(clock * windSpeed - i * 0.6 + 0.4), 0, 0));

    // 6. Living Camera / Pointer Look-At across graceful 3-bone neck!
    if ((phase === 'idle' || phase === 'walk') && lookWeight > 0.01) {
      const yDeg = clamp(lookYaw / DEG, -46, 46) * lookWeight;
      const pDeg = clamp(lookPitch / DEG, -22, 26) * lookWeight;
      addDeg(neck0, -pDeg * 0.24, yDeg * 0.26, 0);
      addDeg(neck1, -pDeg * 0.32, yDeg * 0.34, 0);
      addDeg(head,  -pDeg * 0.44, yDeg * 0.40, yDeg * 0.14);
    }

    // 7. Integrate 2nd-order damped springs
    const sub = Math.max(1, Math.ceil(dt / 0.0167));
    const h = dt / sub;
    for (let s = 0; s < sub; s++) {
      for (let a = 0; a < 3; a++) {
        const f = 144 * (tgtRootOff[a] - rootOff[a]) - 18.5 * rootVel[a];
        rootVel[a] += f * h; rootOff[a] += rootVel[a] * h;
      }
      for (let i = 0; i < ordered.length; i++) {
        const r = ordered[i];
        const w2 = r.omega * r.omega, d2 = 2 * r.zeta * r.omega;
        for (let a = 0; a < 3; a++) {
          const acc = w2 * (r.tgt[a] - r.cur[a]) - d2 * r.vel[a];
          r.vel[a] += acc * h; r.cur[a] += r.vel[a] * h;
        }
      }
    }

    if (root) {
      const rRec = records.get(root);
      root.position.set(rRec.restPos.x + rootOff[0], rRec.restPos.y + rootOff[1], rRec.restPos.z + rootOff[2]);
    }
    for (let i = 0; i < ordered.length; i++) {
      const r = ordered[i];
      setWorldDelta(r, r.cur[0], r.cur[1], r.cur[2]);
    }

    // 8. Zero-slip 2-bone Walk-IK + Ground-IK!
    if (!isAirborne) {
      dragonScene.updateMatrixWorld(true);
      ik.inv.copy(dragonScene.matrixWorld).invert();
      const stride = 0.085 * clamp(smoothSpeed, 0.35, 1.25);
      const liftH = 0.056 * clamp(smoothSpeed, 0.35, 1.2);
      const duty = 0.66;
      for (const L of ikLegs) {
        const C = L.chains[0];
        if (walkW > 0.01) {
          const p = (gaitPhase + GAIT[L.id]) % 1;
          let zOff = 0, yOff = 0, pawCurl = 0;
          if (p < duty) {
            const s = p / duty;
            zOff = lerp(stride, -stride, s);
          } else {
            const sw = (p - duty) / (1 - duty);
            zOff = lerp(-stride, stride, smooth(sw));
            yOff = liftH * Math.sin(Math.PI * sw);
            pawCurl = 0.36 * Math.sin(Math.PI * sw);
          }
          const tg = C.restW.clone();
          tg.z += zOff * walkW;
          tg.y = C.floorY + yOff * walkW;
          solveChainTarget(C, tg, pawCurl * walkW);
        } else {
          // Keep paws cleanly planted on the floor during breathing/spellcast!
          ikPos(C.c, ik.W);
          if (ik.W.y < C.floorY - 0.001) {
            const tg = ik.W.clone();
            tg.y = C.floorY;
            solveChainTarget(C, tg, 0);
          }
        }
      }
    }

    return { gaitPhase, flapPhase };
  }

  function getMouthWorld(posOut = new T.Vector3(), dirOut = new T.Vector3()) {
    const anchor = head || neck1 || root;
    if (anchor) {
      anchor.updateWorldMatrix(true, false);
      anchor.getWorldPosition(posOut);
      posOut.y += 0.02;
    }
    dirOut.set(0, 0, 1);
    return { pos: posOut, dir: dirOut };
  }

  function getCrescentWorld(posOut = new T.Vector3()) {
    const tip = tail[tail.length - 1] || root;
    if (tip) {
      tip.updateWorldMatrix(true, false);
      tip.getWorldPosition(posOut);
    }
    return posOut;
  }

  return {
    update,
    getMouthWorld,
    getCrescentWorld,
    setStride: v => { if (v > 0) strideWorld = v; },
    nodes: { root, spine0, spine1, spine2, spine3, neck0, neck1, head, wingL, wingR, tail }
  };
}
