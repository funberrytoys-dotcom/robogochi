import * as T from 'three';

const DEG = Math.PI / 180;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = x => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const windowBell = (u, a, b, c, d) => smooth((u - a) / Math.max(1e-4, b - a)) * (1 - smooth((u - c) / Math.max(1e-4, d - c)));

/**
 * Living 102-bone Feline-Celestial Dragon Motion Engine for the Moon Elder Dragon.
 * Built to match Kochkar's organic Blizzard/Pixar animation standard:
 *   1. Five living idle micro-behaviors (cat bow-stretch, wing spread & feather shake,
 *      curious head-tilt sky gaze, graceful front-paw lift, playful crescent-tail watch)
 *      + continuous lateral weight transfer solved live by 2-bone Ground-IK (zero frozen pegs!).
 *   2. Fluid, elastic panther-dragon quadruped walk: pelvic-thoracic counter-torsion,
 *      active scapula & full-thigh IK with expressive feline paw curl, rhythmic head-nod
 *      stabilization, buoyant wing balance, and serpentine turn-rate bending.
 *   3. Cinematic soaring dragon flight: razor-straight horizontal stretched neck (+16% extension),
 *      tightly tucked legs, alternating powerful sweeping wingbeats (upstroke fold -> wide downstroke)
 *      and effortless outstretched thermal glides, with full spine & unfurled crescent-tail undulation.
 *   4. True sculpted berry-eating animation (neck arches down with rhythmic nibbles) + dramatic cast.
 *   5. Organic periodic eye blinking synced to moon-look.js.
 */
export function createMoonMotion(dragonScene) {
  const byName = name => dragonScene.getObjectByName(name) || dragonScene.getObjectByName(name.replace(/::/g, ''));

  const root   = byName('tripo::Root');
  const spine0 = byName('tripo::Spine_0');
  const spine1 = byName('tripo::Spine_1');
  const spine2 = byName('tripo::Spine_2');
  const spine3 = byName('tripo::Spine_3');
  const neck0  = byName('tripo::Head_0');
  const neck1  = byName('tripo::Head_1');
  const head   = byName('tripo::Head_2');

  const frontL = { id: 'LF', sg:  1, scap: byName('bone_15'), upper: byName('bone_16'), mid: byName('bone_17'), lower: byName('bone_18'), paw: byName('bone_19') };
  const frontR = { id: 'RF', sg: -1, scap: byName('bone_53'), upper: byName('bone_54'), mid: byName('bone_55'), lower: byName('bone_56'), paw: byName('bone_57') };
  const hindL  = { id: 'LH', sg:  1, hip:  byName('bone_2'),  upper: byName('bone_3'),  mid: byName('bone_4'),  lower: byName('bone_5'),  paw: byName('bone_6')  };
  const hindR  = { id: 'RH', sg: -1, hip:  byName('bone_7'),  upper: byName('bone_8'),  mid: byName('bone_9'),  lower: byName('bone_10'), paw: byName('bone_11') };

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

  const tail = [
    byName('bone_82'), byName('bone_83'), byName('tripo::Tail_0'),
    byName('bone_85'), byName('bone_86'), byName('bone_87'),
    byName('bone_88'), byName('bone_89'), byName('bone_90'), byName('bone_91')
  ].filter(Boolean);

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
  function capture(node, omega = 12, zeta = 0.72) {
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

  // Lively, slightly underdamped springs (zeta 0.45..0.68) for supple follow-through & organic rebound!
  capture(root,   11.5, 0.68);
  capture(spine0, 10.8, 0.62);
  capture(spine1, 10.2, 0.58);
  capture(spine2,  9.8, 0.56);
  capture(spine3,  9.6, 0.56);
  capture(neck0,   8.8, 0.52);
  capture(neck1,   8.4, 0.48);
  capture(head,   10.2, 0.54);

  tail.forEach((b, i) => {
    const f = i / Math.max(1, tail.length - 1);
    capture(b, lerp(8.4, 4.6, f), lerp(0.42, 0.24, f));
  });

  for (const w of [wingL, wingR]) {
    capture(w.shoulder, 9.8, 0.54);
    capture(w.elbow,    8.0, 0.42);
    for (const pair of w.feathers) {
      pair.forEach((b, i) => capture(b, i === 0 ? 7.0 : 5.5, i === 0 ? 0.34 : 0.26));
    }
  }
  for (const leg of [frontL, frontR, hindL, hindR]) {
    for (const b of [leg.scap, leg.hip, leg.upper, leg.mid, leg.lower, leg.paw]) capture(b, 15.0, 0.78);
  }
  for (const b of [...cheekPlumesL, ...cheekPlumesR, ...shoulderPlumesL, ...shoulderPlumesR, ...hipPlumesL, ...hipPlumesR]) {
    capture(b, 6.0, 0.30);
  }

  // ---- Anatomical Full-Leg 2-bone IK Chains ----
  const ikLegs = [];
  {
    const mp = (node, out) => out.setFromMatrixPosition(tmpMat.multiplyMatrices(invScene, node.matrixWorld));
    const S = new T.Vector3(), E = new T.Vector3(), W = new T.Vector3();
    const chain = (id, leg, isFront, a, b, c, keep, neutralZ) => {
      if (!a || !b || !c || !keep) return null;
      mp(a, S); mp(b, E); mp(c, W);
      const L1 = S.distanceTo(E), L2 = E.distanceTo(W);
      return {
        id, leg, isFront, a, b, c, keep,
        restW: W.clone(),
        neutralZ,
        floorY: W.y,
        legLen: L1 + L2,
        n0: new T.Vector3(1, 0, 0)
      };
    };
    const add = ch => { if (ch) ikLegs.push(ch); };
    add(chain('LF', frontL, true,  frontL.upper, frontL.mid, frontL.lower, frontL.paw, 0.372));
    add(chain('RF', frontR, true,  frontR.upper, frontR.mid, frontR.lower, frontR.paw, 0.372));
    add(chain('LH', hindL,  false, hindL.hip,    hindL.mid,  hindL.lower,  hindL.paw,  0.004));
    add(chain('RH', hindR,  false, hindR.hip,    hindR.mid,  hindR.lower,  hindR.paw,  0.004));
  }

  const ik = {
    inv: new T.Matrix4(), m: new T.Matrix4(), p: new T.Vector3(), s: new T.Vector3(),
    S: new T.Vector3(), E: new T.Vector3(), W: new T.Vector3(), Tg: new T.Vector3(),
    a: new T.Vector3(), b: new T.Vector3(), n: new T.Vector3(),
    qa: new T.Quaternion(), qb: new T.Quaternion(), R: new T.Quaternion(), keepQ: new T.Quaternion(),
    axisX: new T.Vector3(1, 0, 0)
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
    const d = clamp(ik.S.distanceTo(ik.Tg), Math.max(Math.abs(L1 - L2) + 0.014, (L1 + L2) * 0.64), (L1 + L2) * 0.988);
    ik.a.subVectors(ik.S, ik.E); ik.b.subVectors(ik.W, ik.E);
    ik.n.crossVectors(ik.a, ik.b);
    if (ik.n.lengthSq() < 1e-8) {
      ik.n.copy(C.n0);
    } else {
      ik.n.normalize();
      if (ik.n.dot(C.n0) < 0) ik.n.negate();
      ik.n.lerp(C.n0, 0.55).normalize();
    }
    const want = Math.acos(clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1));
    const cur = ik.a.angleTo(ik.b);
    ikRotate(C.b, ik.R.setFromAxisAngle(ik.n, want - cur));
    ikPos(C.c, ik.W);
    ik.a.subVectors(ik.W, ik.S).normalize(); ik.b.subVectors(ik.Tg, ik.S).normalize();
    ikRotate(C.a, ik.R.setFromUnitVectors(ik.a, ik.b));
    if (Math.abs(pawPitchRad) > 1e-4) {
      ik.R.setFromAxisAngle(ik.axisX, pawPitchRad);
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

  function applyWing(w, sh, el, f0, f1, symYaw = 0, symRoll = 5) {
    const sg = w.sg;
    const liftZ = sh[2] - sg * symRoll;
    addDeg(w.shoulder, sh[0], sg * sh[1] - symYaw, sg * liftZ);
    addDeg(w.elbow,    el[0], sg * el[1],          sg * el[2]);
    w.feathers.forEach((pair, idx) => {
      const fan = 1 + idx * 0.12;
      if (pair[0]) addDeg(pair[0], f0[0] * fan, sg * f0[1] * fan, sg * f0[2] * fan);
      if (pair[1]) addDeg(pair[1], f1[0] * fan, sg * f1[1] * fan, sg * f1[2] * fan);
    });
  }

  function applyFlightLegs(tuck, reach = 0, bob = 0, spineCompX = 0) {
    const t = clamp(tuck * (1 - reach * 0.88), 0, 1);
    const r = clamp(reach, 0, 1);
    for (const leg of [frontL, frontR]) {
      addDeg(leg.scap,  (34 - spineCompX) * t - 10 * r,    leg.sg * (-5 * t),  leg.sg * (-14 * t));
      addDeg(leg.upper, 48 * t - 22 * r + 2.8 * bob * t,   leg.sg * (-6 * t),  leg.sg * (-10 * t));
      addDeg(leg.mid,   12 * t + 14 * r,                   0,                  0);
      addDeg(leg.lower, 18 * t + 8 * r,                    0,                  0);
      addDeg(leg.paw,   36 * t - 12 * r,                   0,                  0);
    }
    for (const leg of [hindL, hindR]) {
      addDeg(leg.hip,   64 * t - 18 * r + 3.0 * bob * t,   leg.sg * (-8 * t),  leg.sg * (-14 * t));
      addDeg(leg.upper, -16 * t + 10 * r,                  0,                  0);
      addDeg(leg.mid,   32 * t + 8 * r,                    0,                  0);
      addDeg(leg.lower, 20 * t + 6 * r,                    0,                  0);
      addDeg(leg.paw,   34 * t - 10 * r,                   0,                  0);
    }
  }

  let clock = 0, gaitPhase = 0, flapPhase = 0, smoothSpeed = 0, smoothWalkW = 0, neckExtend = 0;
  let rootOff = [0, 0, 0], rootVel = [0, 0, 0], tgtRootOff = [0, 0, 0];
  let smoothTurn = 0, flyClock = 0;
  // Living idle micro-behavior scheduler (5 feline-celestial acts!)
  const IDLE_ACTS = ['curious', 'wingShake', 'pawTap', 'tailWatch', 'stretch'];
  let idleTimer = 1.4, idleAct = null, idleAge = 0, idleDur = 3.2, idleIdx = 0;
  // Organic blinking timer
  let blinkTimer = 2.6, blinkAge = -1, blinkVal = 0;

  const GAIT = { LH: 0.0, LF: 0.25, RH: 0.50, RF: 0.75 };
  // Zero-slip world stride at SCALE=3.25 with stride=0.074, duty=0.64: (2 * 0.074 * 3.25) / 0.64 = 0.75m
  let strideWorld = 0.75;

  function update(dt, state = {}) {
    const {
      phase = 'idle',
      age = 0,
      limit = 1,
      u = 0,
      stepDist = 0,
      turnRate = 0,
      bank = 0,
      dive = 0,
      lookYaw = 0,
      lookPitch = 0,
      lookWeight = 0.60,
      castPower = 0
    } = state;

    clock += dt;
    for (let i = 0; i < ordered.length; i++) {
      const t = ordered[i].tgt;
      t[0] = 0; t[1] = 0; t[2] = 0;
    }
    tgtRootOff[0] = 0; tgtRootOff[1] = 0; tgtRootOff[2] = 0;

    // Organic periodic blinking (plus quick blink during cast charge)
    blinkTimer -= dt;
    if (blinkTimer <= 0 && blinkAge < 0) {
      blinkAge = 0;
      blinkTimer = 2.6 + ((Math.sin(clock * 13.7) * 0.5 + 0.5) * 2.8);
    }
    if (blinkAge >= 0) {
      blinkAge += dt;
      const bDur = 0.17;
      if (blinkAge >= bDur) { blinkAge = -1; blinkVal = 0; }
      else blinkVal = Math.sin(Math.PI * (blinkAge / bDur));
    } else {
      blinkVal = 0;
    }

    const isWalking = phase === 'walk';
    const isAirborne = phase === 'fly' || phase === 'takeoff' || phase === 'land';
    const speedNorm = isWalking ? clamp(stepDist / Math.max(dt * 0.55, 1e-4), 0.45, 1.35) : 0;
    smoothSpeed += (speedNorm - smoothSpeed) * (1 - Math.exp(-dt * 8));
    smoothWalkW += ((isWalking ? 1 : 0) - smoothWalkW) * (1 - Math.exp(-dt * 9));
    smoothTurn  += (clamp(turnRate, -2.5, 2.5) - smoothTurn) * (1 - Math.exp(-dt * 7));

    // 1. Deep living celestial breathing (visible chest & ribcage expansion!)
    const breath = Math.sin(clock * 2.1);
    const breath2 = Math.sin(clock * 2.1 - 0.55);
    const breatheK = isAirborne ? 0.25 : 1.0;
    tgtRootOff[1] += (-0.006 + 0.005 * breath) * (isAirborne ? 0 : 1);
    addDeg(spine0,  1.8 * breath * breatheK, 0, 0);
    addDeg(spine1,  2.6 * breath * breatheK, 0, 0);
    addDeg(spine2, -3.4 * breath * breatheK, 0, 0);
    addDeg(spine3,  3.2 * breath * breatheK, 0, 0);
    addDeg(neck0,  -3.6 * breath2 * breatheK, 0, 0);
    addDeg(neck1,   2.4 * breath2 * breatheK, 0, 0);
    addDeg(head,   -1.8 * breath2 * breatheK, 0, 0);

    // Extra paw lift & body stance modulation for living idle behaviors
    let idlePawLiftLF = 0, idlePawZLF = 0, idlePawCurlLF = 0;
    let tgtNeckExt = 0;

    if (phase === 'idle') {
      // Organic continuous feline weight transfer (legs flex dynamically via Ground-IK!)
      const wtShift = Math.sin(clock * 0.68);
      const sway2 = Math.sin(clock * 0.46 + 1.2);
      tgtRootOff[0] += 0.013 * wtShift;
      tgtRootOff[1] += -0.005 * Math.abs(wtShift);
      addDeg(spine0,  1.5 * sway2,  3.2 * wtShift,  3.6 * wtShift);
      addDeg(spine1, -1.0 * sway2, -2.0 * wtShift, -2.4 * wtShift);
      addDeg(spine2,  1.8 * sway2,  4.2 * sway2,    2.2 * wtShift);
      addDeg(spine3, -1.2 * sway2,  3.5 * sway2,    1.8 * wtShift);
      addDeg(neck0,   3.0 * sway2,  7.5 * sway2,    2.5 * wtShift);
      addDeg(neck1,  -2.2 * wtShift, 9.0 * sway2,   3.2 * wtShift);
      addDeg(head,    2.8 * Math.sin(clock * 1.3), 10.5 * sway2, 4.5 * wtShift);

      // Gentle alive wing hover-breathe
      const wb = Math.sin(clock * 2.1 - 0.55);
      const wFloat = Math.sin(clock * 1.05);
      let shAdd = [2.2 * wb, 3.0 * wb + 2.5 * wFloat, 6.5 * wb + 3.0 * wFloat];
      let elAdd = [0, 2.5 * wb, 5.5 * wb + 2.0 * wFloat];
      let f0Add = [0, 2.0 * wb, 6.5 * wb];
      let f1Add = [0, 0,        7.5 * wb];
      let tailYawBias = 0, tailPitchBias = 0;

      // Living Idle Micro-Behavior Scheduler
      if (!idleAct) {
        idleTimer -= dt;
        if (idleTimer <= 0) {
          idleAct = IDLE_ACTS[idleIdx % IDLE_ACTS.length];
          idleIdx++;
          idleAge = 0;
          idleDur = idleAct === 'stretch' ? 3.4 : (idleAct === 'wingShake' ? 2.6 : 3.0);
        }
      } else {
        idleAge += dt;
        const iu = clamp(idleAge / idleDur, 0, 1);
        const env = windowBell(iu, 0.0, 0.22, 0.72, 1.0);
        if (idleAct === 'curious') {
          // Adorable feline head-tilt & forward neck reach peering at starlight!
          const dir = (idleIdx % 2) ? 1 : -1;
          addDeg(spine2, 4 * env, 5 * dir * env, 2 * dir * env);
          addDeg(neck0, 12 * env, 11 * dir * env, 5 * dir * env);
          addDeg(neck1,  6 * env, 13 * dir * env, 7 * dir * env);
          addDeg(head, -14 * env, 10 * dir * env, 19 * dir * env);
          shAdd[2] += 8 * env;
        } else if (idleAct === 'wingShake') {
          // Graceful angel-wing spread followed by a crisp cascading feather shake!
          const spread = windowBell(iu, 0.0, 0.25, 0.65, 0.95);
          const shakeEnv = windowBell(iu, 0.30, 0.42, 0.68, 0.85);
          const shv = Math.sin(idleAge * 30.0) * shakeEnv;
          tgtRootOff[1] += 0.012 * spread;
          addDeg(spine2, -5 * spread, 0, 3.5 * shv);
          addDeg(spine3, -6 * spread, 0, 4.5 * shv);
          addDeg(neck0,  -6 * spread, 0, -4.0 * shv);
          addDeg(head,    4 * spread, 0,  6.0 * shv);
          shAdd[0] += -6 * spread + 5 * shv;
          shAdd[1] += -12 * spread + 6 * shv;
          shAdd[2] += 18 * spread + 10 * shv;
          elAdd[2] += -10 * spread + 14 * shv;
          f0Add[2] += -6 * spread + 18 * shv;
          f1Add[2] += 20 * shv;
        } else if (idleAct === 'pawTap') {
          // Shifts weight onto right paws, gracefully lifts left front paw & looks down at it!
          const shift = windowBell(iu, 0.0, 0.20, 0.78, 1.0);
          const lift = windowBell(iu, 0.18, 0.34, 0.60, 0.82);
          const pat = Math.sin(iu * Math.PI * 4) * 0.014 * lift;
          tgtRootOff[0] += -0.024 * shift;
          tgtRootOff[1] += -0.008 * shift;
          addDeg(spine2, 5 * shift, 6 * shift, -5.5 * shift);
          addDeg(spine3, 6 * shift, 5 * shift, -4.5 * shift);
          addDeg(neck0, 14 * lift, 9 * shift, 0);
          addDeg(neck1, 10 * lift, 6 * shift, 0);
          addDeg(head, -8 * lift, 6 * shift, 10 * shift);
          addDeg(frontL.scap, -14 * lift, 0, 0);
          idlePawLiftLF = (0.056 + pat) * lift;
          idlePawZLF = 0.052 * lift;
          idlePawCurlLF = 0.62 * lift;
        } else if (idleAct === 'tailWatch') {
          // Playfully looks back toward her glowing golden crescent tail as it curls forward!
          addDeg(spine0, 0, -10 * env, 0);
          addDeg(spine1, 0,  8 * env, 0);
          addDeg(spine2, 4 * env, 14 * env, 4 * env);
          addDeg(spine3, 4 * env, 14 * env, 4 * env);
          addDeg(neck0,  6 * env, 18 * env, 5 * env);
          addDeg(neck1,  4 * env, 18 * env, 6 * env);
          addDeg(head,  -6 * env, 16 * env, 12 * env);
          tailYawBias = -14 * env;
          tailPitchBias = 8 * env;
        } else if (idleAct === 'stretch') {
          // Iconic cat-like dragon bow-stretch: chest bows low, hips rise, wings open high!
          const bow = windowBell(iu, 0.05, 0.32, 0.62, 0.92);
          tgtRootOff[1] += -0.036 * bow;
          tgtRootOff[2] += -0.018 * bow;
          addDeg(spine0, -14 * bow, 0, 0);
          addDeg(spine1, -10 * bow, 0, 0);
          addDeg(spine2,  16 * bow, 0, 0);
          addDeg(spine3,  18 * bow, 0, 0);
          addDeg(neck0,   12 * bow, 0, 0);
          addDeg(neck1,  -10 * bow, 0, 0);
          addDeg(head,   -18 * bow, 0, 0);
          shAdd[1] += 10 * bow;
          shAdd[2] += 22 * bow;
          elAdd[2] += -8 * bow;
          tailPitchBias = -10 * bow;
        }
        if (idleAge >= idleDur) {
          idleAct = null;
          idleTimer = 1.6 + ((Math.cos(clock * 7.3) * 0.5 + 0.5) * 2.0);
        }
      }

      applyWing(wingL, shAdd, elAdd, f0Add, f1Add, 8, 5);
      applyWing(wingR, shAdd, elAdd, f0Add, f1Add, 8, 5);

      tail.forEach((b, i) => {
        const w = (i + 1) / tail.length;
        addDeg(
          b,
          4.5 * w * Math.sin(clock * 1.85 - i * 0.48) + tailPitchBias * w,
          8.2 * w * Math.sin(clock * 1.25 - i * 0.52) + tailYawBias * w,
          0
        );
      });
    }

    // 2. Fluid, Elastic Panther-Dragon Quadruped Walk (zero stiffness, rich S-wave & turn bending!)
    if (isWalking) {
      gaitPhase = (gaitPhase + (stepDist > 1e-5 ? stepDist / strideWorld : dt * 0.98)) % 1;
    }
    const walkW = clamp(smoothWalkW, 0, 1);
    const duty = 0.64;
    if (walkW > 0.01 && !isAirborne) {
      const th = gaitPhase * Math.PI * 2;
      const heave = Math.sin(2 * th - 0.50);
      const sway  = Math.sin(th - 0.25);
      const yaw   = Math.sin(th);
      const roll  = Math.cos(th - 0.15);
      const turnDeg = clamp(smoothTurn * 18, -26, 26);

      // Noticeable feline weight drop & bounce + lateral shift over supporting paws!
      tgtRootOff[1] += (-0.016 + 0.014 * heave) * walkW;
      tgtRootOff[0] +=  0.016 * sway * walkW;

      // Expressive feline counter-torsion & serpentine S-wave down the spine (+ live turn curve!)
      addDeg(spine0,  3.8 * heave * walkW, (-7.2 * yaw - turnDeg * 0.28) * walkW,  5.8 * roll * walkW);
      addDeg(spine1, -3.2 * heave * walkW, ( 4.8 * yaw + turnDeg * 0.22) * walkW, -3.8 * roll * walkW);
      addDeg(spine2,  4.2 * heave * walkW, ( 6.8 * yaw + turnDeg * 0.30) * walkW, -4.8 * roll * walkW);
      addDeg(spine3, -3.4 * heave * walkW, ( 5.5 * yaw + turnDeg * 0.32) * walkW, -3.6 * roll * walkW);

      // Rhythmic quadruped feline/horse neck-nod & head stabilization (kills robotic sliding!)
      const nod = Math.sin(2 * th - 0.85);
      addDeg(neck0, (14.0 + 7.2 * nod) * walkW, (-4.5 * sway + turnDeg * 0.42) * walkW,  2.8 * roll * walkW);
      addDeg(neck1, ( 7.0 - 5.8 * nod) * walkW, (-3.2 * sway + turnDeg * 0.36) * walkW,  2.0 * roll * walkW);
      addDeg(head, (-18.0 - 2.6 * nod) * walkW, ( 4.2 * sway + turnDeg * 0.40) * walkW, -2.5 * roll * walkW);

      // Muscular scapula swing & hind knee softening before 2-bone IK plants each paw!
      for (const leg of [frontL, frontR]) {
        const p = (gaitPhase + GAIT[leg.id]) % 1;
        const fwd = p < duty ? lerp(1, -1, p / duty) : lerp(-1, 1, smooth((p - duty) / (1 - duty)));
        addDeg(leg.scap, -15.5 * fwd * walkW, 0, leg.sg * (4.0 * Math.sin(th) * walkW));
      }
      for (const leg of [hindL, hindR]) {
        const p = (gaitPhase + GAIT[leg.id]) % 1;
        const swingBell = p >= duty ? Math.sin(Math.PI * (p - duty) / (1 - duty)) : 0;
        addDeg(leg.upper, 14.0 * swingBell * walkW, 0, 0);
      }

      // Buoyant wing bounce with cascading elbow & feather-tip follow-through
      const wBob = Math.sin(2 * th - 0.95);
      const wLag = Math.sin(2 * th - 1.55);
      applyWing(
        wingL,
        [3.2 * wBob * walkW, (4 - 3.5 * wBob) * walkW, (-4 + 9.5 * wBob) * walkW],
        [0, 0, 8.5 * wLag * walkW],
        [0, 0, 9.5 * wLag * walkW],
        [0, 0, 11.0 * wLag * walkW],
        10, 5
      );
      applyWing(
        wingR,
        [3.2 * wBob * walkW, (4 - 3.5 * wBob) * walkW, (-4 + 9.5 * wBob) * walkW],
        [0, 0, 8.5 * wLag * walkW],
        [0, 0, 9.5 * wLag * walkW],
        [0, 0, 11.0 * wLag * walkW],
        10, 5
      );

      // Lush flowing feline tail S-wave bending into turns!
      tail.forEach((b, i) => {
        const w = (i + 1) / tail.length;
        addDeg(
          b,
          4.2 * w * Math.sin(2 * th - i * 0.48) * walkW,
          ((8.5 + 6.5 * w) * Math.sin(th - 0.35 - i * 0.52) - turnDeg * 0.35 * w) * walkW,
          0
        );
      });
    }

    // 3. Sculpted Graceful Berry-Eating Animation (neck arches all the way DOWN to nibble berries!)
    if (phase === 'eat') {
      const dip = windowBell(u, 0.0, 0.22, 0.78, 1.0);
      const nibble = Math.sin(u * Math.PI * 6.0) * windowBell(u, 0.20, 0.30, 0.72, 0.84);
      const joy = windowBell(u, 0.76, 0.86, 0.94, 1.0);
      tgtRootOff[1] += -0.032 * dip + 0.012 * joy;
      tgtRootOff[2] +=  0.018 * dip;
      addDeg(spine0, -6 * dip, 0, 0);
      addDeg(spine2, 16 * dip + 3 * nibble, 0, 0);
      addDeg(spine3, 24 * dip + 4 * nibble, 0, 0);
      addDeg(neck0,  36 * dip + 7 * nibble - 8 * joy, 4 * Math.sin(u * 14) * dip, 0);
      addDeg(neck1,  30 * dip + 6 * nibble - 6 * joy, 0, 0);
      addDeg(head,  -20 * dip + 10 * nibble + 6 * joy, 6 * Math.sin(u * 12) * dip, 6 * Math.sin(u * 10) * dip);
      // Happy wing flutters & rapid cat-tail wag while enjoying lunar berries!
      const wf = Math.sin(clock * 11) * dip;
      applyWing(wingL, [2 * wf, -6 * dip, 12 * dip + 8 * wf + 14 * joy], [0, 0, 8 * wf], [0, 0, 10 * wf], [0, 0, 12 * wf], 10, 5);
      applyWing(wingR, [2 * wf, -6 * dip, 12 * dip + 8 * wf + 14 * joy], [0, 0, 8 * wf], [0, 0, 10 * wf], [0, 0, 12 * wf], 10, 5);
      tail.forEach((b, i) => {
        const w = (i + 1) / tail.length;
        addDeg(b, 6 * w * dip, 14 * w * Math.sin(clock * 6.5 - i * 0.45) * dip, 0);
      });
    }

    // 4. Takeoff -> Cinematic Soaring Dragon Flight (Power Beats <-> Thermal Glides + Spine Wave!) -> Land
    if (phase === 'takeoff') {
      flyClock = 0;
      const crouch = windowBell(u, 0, 0.22, 0.32, 0.48);
      const air = smooth((u - 0.32) / 0.50);
      tgtNeckExt = 0.16 * air;
      flapPhase = u < 0.32 ? lerp(0.9, 1.45, u / 0.32) : 1.45 + ((u - 0.32) / 0.68) * Math.PI * 1.65;
      const sL = Math.sin(flapPhase);
      const eL = Math.sin(flapPhase - 0.55);
      const wL = Math.sin(flapPhase - 1.05);

      tgtRootOff[1] += -0.048 * crouch + 0.030 * air;
      applyFlightLegs(air, 0, sL, 54);

      addDeg(spine0, 10 * crouch - 4 * air, 0, 0);
      addDeg(spine1,  0          + 8 * air, 0, 0);
      addDeg(spine2, 12 * crouch + 18 * air, 0, 0);
      addDeg(spine3,  6 * crouch + 32 * air, 0, 0);
      addDeg(neck0,  14 * crouch + 40 * air, 0, 0);
      addDeg(neck1,   4 * crouch + 12 * air, 0, 0);
      addDeg(head,  -18 * crouch - 102 * air, 0, 0);

      // Pegasus liftoff: arm stays cleanly at shoulders (sh[0] = -18° -> net +40°), while elbow & feather fans
      // angle sleekly horizontal/back (+14°/+22°), folding cleanly on upstroke and snapping wide on downstroke!
      const sp = smooth((u - 0.14) / 0.40);
      const liftUpFold = smooth(Math.cos(flapPhase)) * air;
      const sh = [
        lerp(0, -18 - 4 * liftUpFold, sp),
        lerp(12 * crouch, 4 - 10 * Math.sin(flapPhase) + 14 * liftUpFold, sp),
        16 * crouch + sp * (-18 + 30 * sL)
      ];
      const el = [
        lerp(0, 10, sp),
        lerp(0, -8 + 26 * liftUpFold, sp),
        sp * (-18 - 18 * liftUpFold + 10 * eL)
      ];
      const f0 = [lerp(0, 22, sp), lerp(0, -4 + 14 * liftUpFold, sp), sp * (-6 - 20 * liftUpFold + 12 * wL)];
      const f1 = [lerp(0, 16, sp), 0,                                 sp * (-4 - 22 * liftUpFold + 14 * wL)];
      applyWing(wingL, sh, el, f0, f1, lerp(8, 16, sp), 5);
      applyWing(wingR, sh, el, f0, f1, lerp(8, 16, sp), 5);

      tail.forEach((b, i) => {
        const w = (i + 1) / tail.length;
        const uncurl = i <= 1 ? 8 * air : (i >= 3 && i <= 8 ? -24 * air : 0);
        const centerY = i === 0 ? 18 * air : (i === 1 ? 14 * air : 0);
        addDeg(b, -8 * crouch + uncurl, centerY + 5 * w * Math.sin(flapPhase - i * 0.4), 0);
      });
    }

    if (phase === 'fly') {
      flyClock += dt;
      const d = clamp(dive, 0, 1);
      // Alternating rhythm: ~4.8s powerful wingbeats <-> ~1.9s effortless outstretched thermal glide!
      const glideCycle = (flyClock % 6.7) / 6.7;
      const glide = windowBell(glideCycle, 0.62, 0.72, 0.90, 0.98) * (1 - d);
      const amp = (1 - 0.85 * d) * (1 - 0.86 * glide);

      tgtNeckExt = 0.16 + 0.05 * d + 0.02 * glide;
      flapPhase += dt * lerp(4.6 - 1.1 * d, 1.4, glide);

      // TRUE PEGASUS / EAGLE WING BIOMECHANICS:
      // In bind pose, feathers hang vertically DOWN (-Y); spine1+2+3 (+58°) + sh[0] (+14°) = +72° rotates the
      // entire wing into a TRUE HORIZONTAL PEGASUS AIRFOIL (leading edge forward, golden feathers streaming BACK -Z!).
      //   - Power downstroke (downPush > 0): wings snap WIDE OPEN & sweep deeply DOWN + slightly forward,
      //     outer golden primary feathers flex gracefully UPWARD under air pressure!
      //   - Upstroke recovery (upFold > 0): elbow FOLDS INWARD & BACK (+28° yaw, -28° droop) and primary feathers
      //     trail cleanly back/down like a real Pegasus/swan slicing upward through the air!
      const rawSin = Math.sin(flapPhase);
      const rawCos = Math.cos(flapPhase); // >0 while lifting UP (upstroke fold!), <0 while plunging DOWN (power push!)
      const sL = (rawSin + 0.16 * Math.sin(2 * flapPhase)) * amp;
      const upFold   = smooth(rawCos) * amp;         // peaks cleanly on the upward recovery stroke!
      const downPush = smooth(-rawCos) * amp;        // peaks cleanly on the downward power stroke!
      const fl = Math.sin(clock * 26) * d;
      const windTip = Math.sin(clock * 7.2) * 3.5 * glide;
      // Body surges UP as wings sweep powerfully DOWN!
      const bob = -Math.sin(flapPhase - 0.25) * amp;
      const bankDeg = clamp(bank / DEG, -36, 36);

      tgtRootOff[1] += 0.024 + 0.042 * bob;

      // ALL 4 LEGS TIGHTLY TUCKED FLUSH ALONG BELLY & TAIL BASE
      applyFlightLegs(1.0 + 0.08 * d, 0, bob, 56 + 6 * d);

      // RAZOR-STRAIGHT STRETCHED NECK + LIVING SPINE UNDULATION & SERPENTINE TURN CURVE!
      addDeg(spine0, -4 + 5.8 * bob,                 -bankDeg * 0.24,  bankDeg * 0.12);
      addDeg(spine1,  8 + 3.2 * bob + 2 * d,         -bankDeg * 0.22,  bankDeg * 0.08);
      addDeg(spine2, 18 - 5.2 * bob + 2 * d,         -bankDeg * 0.26,  bankDeg * 0.06);
      addDeg(spine3, 32 - 4.4 * bob + 2 * d,         -bankDeg * 0.24,  0);
      addDeg(neck0,  40 - 4.2 * bob + 4 * d,         -bankDeg * 0.38,  bankDeg * 0.08);
      addDeg(neck1,  12 + 2.6 * bob + 3 * d,         -bankDeg * 0.32,  bankDeg * 0.12);
      addDeg(head, -102 + 2.8 * bob - 8 * d,         -bankDeg * 0.38,  bankDeg * 0.34);

      // PEGASUS HORIZONTAL WING STROKE <-> WIDE THERMAL GLIDE <-> SLEEK FOLDED FALCON DIVE!
      // Key geometry separation:
      //   - sh[0] = -18° (net +40° with spine) keeps the shoulder/elbow wing-arm cleanly OUT & BACK (never poking into head!)
      //   - el[0] = +10° + f0[0] = +22° + f1[0] = +16° sweeps ONLY the feathered blade flat & backward (-Z) like a Pegasus!
      //   - Power downstroke (downPush): wings open WIDE out to the sides & sweep powerfully down below belly!
      //   - Pegasus upstroke fold (upFold): elbows lift cleanly behind shoulders while wrist & golden feathers fold back & down!
      const shFlap = [
        -18 - 6 * upFold + 4 * downPush,             // arm stays cleanly behind head/shoulders across full cycle!
        4 - 14 * downPush + 18 * upFold,             // reaches out/forward on power push, sweeps back on upstroke!
        -18 + 32 * sL                                // smooth deep sweep: +53° graceful V arch <-> -11° deep downstroke!
      ];
      const elFlap = [
        10 + 4 * upFold,                             // tilts outer wing horizontally into airflow
        -12 * downPush + 26 * upFold,                // unfolds wide on power stroke, folds back like a Pegasus on upstroke!
        -22 * downPush - 24 * upFold - 8             // full wide span on downstroke, sleek folded droop on upstroke!
      ];
      const f0Flap = [
        22 + 6 * upFold,                             // feathers stream cleanly BACK (-Z) along the wind!
        -6 * downPush + 16 * upFold,
        14 * downPush - 22 * upFold - 4              // primaries flex UP under lift on downstroke, trail softly DOWN on upstroke!
      ];
      const f1Flap = [
        16 + 4 * upFold,
        0,
        18 * downPush - 26 * upFold - 2              // silky golden tips whip smoothly in aerodynamic follow-through!
      ];

      // Majestic Thermal Glide: flat horizontal wide outstretched Pegasus wings, tips arched gently up!
      const shGlide = [-16, 10, -28 + 3 * Math.sin(clock * 2.2)];
      const elGlide = [12, -10, -22 + windTip * 0.4];
      const f0Glide = [24, -2,  -4 + windTip];
      const f1Glide = [18,  0,   6 + windTip * 1.3];

      // Falcon Power Dive: wings folded sleekly back & flush along flanks!
      const shDive = [-14 + 2 * fl, 36, -24 + 3 * fl];
      const elDive = [10, 30, -28 + 3 * fl];
      const f0Dive = [22, 16, -18 + 4 * fl];
      const f1Dive = [16,  0, -14 + 4 * fl];

      const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
      const sh = mix3(mix3(shFlap, shGlide, glide), shDive, d);
      const el = mix3(mix3(elFlap, elGlide, glide), elDive, d);
      const f0 = mix3(mix3(f0Flap, f0Glide, glide), f0Dive, d);
      const f1 = mix3(mix3(f1Flap, f1Glide, glide), f1Dive, d);
      applyWing(wingL, sh, el, f0, f1, 16, 5);
      applyWing(wingR, sh, el, f0, f1, 16, 5);

      // STREAMLINED CRESCENT TAIL WHIPPING IN COUNTER-PHASE & CURVING INTO TURNS!
      tail.forEach((b, i) => {
        const w = (i + 1) / tail.length;
        const baseCenterY = i === 0 ? 20 : (i === 1 ? 15 : (i === 2 ? 7 : 0));
        const uncurlX = i <= 1 ? 10 : (i >= 3 && i <= 8 ? -25 : 0);
        const waveX = (-7.2 * w * Math.sin(flapPhase - 0.65 - i * 0.44)) * (1 - 0.65 * d) * (1 - 0.55 * glide);
        const waveY = 5.5 * w * Math.sin(clock * 2.3 - i * 0.48) + bankDeg * 0.42 * w;
        addDeg(b, uncurlX + waveX, baseCenterY + waveY, 0);
      });
    }

    if (phase === 'land') {
      const flare = windowBell(u, 0.08, 0.34, 0.56, 0.78);
      const reach = smooth(clamp((u - 0.28) / 0.34, 0, 1)) * (1 - smooth((u - 0.74) / 0.20));
      const impact = windowBell(u, 0.68, 0.76, 0.86, 0.99);
      const airW = 1 - smooth((u - 0.62) / 0.30);
      flapPhase += dt * 4.8 * (1 - 0.55 * smooth((u - 0.60) / 0.32));
      const brk = Math.sin(flapPhase) * airW;

      const stretchLeft = 1 - smooth((u - 0.08) / 0.54);
      tgtNeckExt = 0.16 * stretchLeft;
      tgtRootOff[1] += 0.022 * flare - 0.044 * impact;
      applyFlightLegs(1 - smooth((u - 0.28) / 0.36), reach, brk, 56 * stretchLeft);

      addDeg(spine1,  8 * stretchLeft, 0, 0);
      addDeg(spine2, 18 * stretchLeft - 14 * flare + 10 * impact, 0, 0);
      addDeg(spine3, 32 * stretchLeft - 8 * flare, 0, 0);
      addDeg(neck0,  40 * stretchLeft + 8 * impact, 0, 0);
      addDeg(neck1,  12 * stretchLeft, 0, 0);
      addDeg(head, -102 * stretchLeft + 12 * flare - 8 * impact, 0, 0);

      // Strong Pegasus braking wing flare settling gently to rest
      const sh = [-18 * stretchLeft - 14 * flare - 6 * brk, -14 * flare, (-18 + 30 * brk) * airW];
      const el = [10 * stretchLeft, -8 * flare, (-16 + 18 * brk) * airW];
      const f0 = [20 * stretchLeft, -5 * flare, (-8 + 16 * brk) * airW];
      const f1 = [14 * stretchLeft, 0,          (-4 + 14 * brk) * airW];
      applyWing(wingL, sh, el, f0, f1, lerp(8, 16, airW), 5);
      applyWing(wingR, sh, el, f0, f1, lerp(8, 16, airW), 5);

      tail.forEach((b, i) => {
        const baseCenterY = i === 0 ? 18 * airW : (i === 1 ? 14 * airW : 0);
        const uncurlX = i >= 3 && i <= 8 ? -22 * airW : 0;
        addDeg(b, uncurlX + 6 * flare, baseCenterY, 0);
      });
    }

    // 5. Dramatic Celestial Moonbeam Spellcast (coil -> rear-up wing flare -> starlight burst!)
    if (phase === 'cast') {
      const charge = windowBell(u, 0.0, 0.22, 0.28, 0.40);
      const beam = windowBell(u, 0.25, 0.36, 0.74, 0.96);
      const shimmer = Math.sin(clock * 22) * beam;
      if (charge > 0.4) blinkVal = Math.max(blinkVal, charge * 0.85);
      tgtRootOff[1] += -0.036 * charge + 0.032 * beam;
      tgtRootOff[2] += -0.016 * charge + 0.014 * beam;
      addDeg(spine0, 10 * charge - 12 * beam, 0, 0);
      addDeg(spine1,  8 * charge - 8 * beam, 0, 0);
      addDeg(spine2, 12 * charge - 14 * beam, 0, 0);
      addDeg(spine3,  8 * charge - 10 * beam, 0, 0);
      addDeg(neck0,  16 * charge - 14 * beam, 0, 0);
      addDeg(neck1,  -8 * charge + 10 * beam, 0, 0);
      addDeg(head,  -18 * charge + 8 * beam + 3.0 * shimmer, 0, 2.5 * shimmer);
      // Wings coil tight during charge, then flare majestically WIDE & HIGH as starlight bursts!
      applyWing(wingL, [-8 * beam + 6 * charge, -18 * beam + 10 * charge, 22 * beam - 12 * charge + 5 * shimmer], [0, -12 * beam, -10 * beam + 4 * shimmer], [0, -8 * beam, -6 * beam + 6 * shimmer], [0, 0, 8 * shimmer], 14, 5);
      applyWing(wingR, [-8 * beam + 6 * charge, -18 * beam + 10 * charge, 22 * beam - 12 * charge + 5 * shimmer], [0, -12 * beam, -10 * beam + 4 * shimmer], [0, -8 * beam, -6 * beam + 6 * shimmer], [0, 0, 8 * shimmer], 14, 5);
      tail.forEach((b, i) => {
        const w = (i + 1) / tail.length;
        addDeg(b, -14 * w * charge + 18 * w * beam, 14 * w * Math.sin(clock * 7 - i * 0.5) * beam, 0);
      });
    }

    // 6. Silky Secondary Feather Plumes Flutter
    const windSpeed = isAirborne ? 11.5 : (isWalking ? 5.8 : 2.5);
    const windAmp = isAirborne ? 12.5 : (isWalking ? 6.2 : 3.4) + 7.5 * castPower;
    cheekPlumesL.forEach((b, i) => addDeg(b, windAmp * 0.45 * Math.sin(clock * windSpeed - i), windAmp * 0.5 * Math.cos(clock * windSpeed * 0.8 - i), -windAmp * 0.5 * Math.sin(clock * windSpeed)));
    cheekPlumesR.forEach((b, i) => addDeg(b, windAmp * 0.45 * Math.sin(clock * windSpeed - i + 0.4), -windAmp * 0.5 * Math.cos(clock * windSpeed * 0.8 - i), windAmp * 0.5 * Math.sin(clock * windSpeed + 0.3)));
    shoulderPlumesL.forEach((b, i) => addDeg(b, windAmp * 0.65 * Math.sin(clock * windSpeed - i * 0.7), 0, -windAmp * 0.4 * Math.sin(clock * windSpeed)));
    shoulderPlumesR.forEach((b, i) => addDeg(b, windAmp * 0.65 * Math.sin(clock * windSpeed - i * 0.7 + 0.5), 0, windAmp * 0.4 * Math.sin(clock * windSpeed)));
    hipPlumesL.forEach((b, i) => addDeg(b, windAmp * 0.5 * Math.sin(clock * windSpeed - i * 0.6), 0, 0));
    hipPlumesR.forEach((b, i) => addDeg(b, windAmp * 0.5 * Math.sin(clock * windSpeed - i * 0.6 + 0.4), 0, 0));

    // 7. Living Camera / Pointer Look-At (softened during curious/tailWatch idle acts so acts read clearly!)
    const actSuppress = (phase === 'idle' && (idleAct === 'tailWatch' || idleAct === 'stretch')) ? 0.25 : 1.0;
    if ((phase === 'idle' || phase === 'walk') && lookWeight > 0.01) {
      const yDeg = clamp(lookYaw / DEG, -44, 44) * lookWeight * actSuppress;
      const pDeg = clamp(lookPitch / DEG, -22, 26) * lookWeight * actSuppress;
      addDeg(neck0, -pDeg * 0.24, yDeg * 0.26, 0);
      addDeg(neck1, -pDeg * 0.32, yDeg * 0.34, 0);
      addDeg(head,  -pDeg * 0.44, yDeg * 0.40, yDeg * 0.14);
    }

    // 8. Integrate 2nd-order damped springs
    const sub = Math.max(1, Math.ceil(dt / 0.0167));
    const h = dt / sub;
    for (let s = 0; s < sub; s++) {
      for (let a = 0; a < 3; a++) {
        const f = 144 * (tgtRootOff[a] - rootOff[a]) - 17.5 * rootVel[a];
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
    neckExtend += (tgtNeckExt - neckExtend) * (1 - Math.exp(-dt * 6.5));
    for (const nb of [neck0, neck1, head]) {
      const nRec = nb && records.get(nb);
      if (nRec) nb.position.copy(nRec.restPos).multiplyScalar(1 + neckExtend);
    }
    for (let i = 0; i < ordered.length; i++) {
      const r = ordered[i];
      setWorldDelta(r, r.cur[0], r.cur[1], r.cur[2]);
    }

    // 9. Full-Leg 2-bone Walk-IK + Living Ground-IK (keeps paws planted during weight-shifts, stretches & eating!)
    if (!isAirborne) {
      dragonScene.updateMatrixWorld(true);
      ik.inv.copy(dragonScene.matrixWorld).invert();
      const spK = clamp(smoothSpeed, 0.55, 1.25);
      const stride = 0.074 * spK;
      const liftFront = 0.046 * spK;
      const liftHind  = 0.050 * spK;

      for (const C of ikLegs) {
        if (walkW > 0.01) {
          const p = (gaitPhase + GAIT[C.id]) % 1;
          let zOff = 0, yOff = 0, pawCurl = 0;
          if (p < duty) {
            const s = p / duty;
            zOff = lerp(stride, -stride, s);
            // Subtle toe roll-off right before liftoff!
            pawCurl = 0.14 * smooth((s - 0.78) / 0.22);
          } else {
            const sw = (p - duty) / (1 - duty);
            zOff = lerp(-stride, stride, smooth(sw));
            const arc = Math.sin(Math.PI * sw);
            yOff = (C.isFront ? liftFront : liftHind) * arc;
            pawCurl = 0.52 * arc;
          }
          const tg = C.restW.clone();
          tg.z = lerp(C.restW.z, C.neutralZ, walkW) + zOff * walkW;
          tg.y = C.floorY + yOff * walkW;
          solveChainTarget(C, tg, pawCurl * walkW);
        } else {
          // Ground-IK keeps all 4 paws planted smoothly as body shifts weight, stretches, eats, or lifts LF paw!
          const tg = C.restW.clone();
          let pCurl = 0;
          if (C.id === 'LF' && idlePawLiftLF > 0.001) {
            tg.y = C.floorY + idlePawLiftLF;
            tg.z += idlePawZLF;
            pCurl = idlePawCurlLF;
          } else {
            tg.y = C.floorY;
          }
          solveChainTarget(C, tg, pCurl);
        }
      }
    }

    return { gaitPhase, flapPhase, blink: blinkVal, idleAct };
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
