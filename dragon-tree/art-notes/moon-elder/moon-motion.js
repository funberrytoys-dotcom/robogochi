import * as T from 'three';

const DEG = Math.PI / 180;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = x => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const windowBell = (u, a, b, c, d) => smooth((u - a) / Math.max(1e-4, b - a)) * (1 - smooth((u - c) / Math.max(1e-4, d - c)));

/**
 * Custom 102-bone procedural & IK motion engine for the Moon Elder Dragon.
 * Engineered directly from moon-wow.glb inverseBindMatrices & vertex-weight anatomy:
 *   1. Converts ALL anatomical Euler deltas into each bone's exact bind-world basis (setWorldDelta)
 *      so crooked/misnamed bones (`tripo::Spine_4`) rotate cleanly along true model axes.
 *   2. Cancels Tripo's 32° bind-pose wing yaw asymmetry & asymmetric mid-stride stance.
 *   3. Anatomical full-leg 2-bone Walk-IK (front: scap swing + upper->mid->lower; hind: full thigh hip->hock->ankle)
 *      with enforced anatomical elbow/hock hinge normals and mathematically zero-slip stride sync.
 *   4. True soaring dragon flight: long neck stretched horizontally forward with level gaze,
 *      all 4 legs sleekly tucked back along belly & tail base, wide symmetrical aerodynamic wingbeats
 *      with feather-fan lag, and streamlined flowing crescent tail.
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

  // 4 legs (5 bones each, mapped from GLB inverseBindMatrices & vertex skin weights)
  const frontL = { id: 'LF', sg:  1, scap: byName('bone_15'), upper: byName('bone_16'), mid: byName('bone_17'), lower: byName('bone_18'), paw: byName('bone_19') };
  const frontR = { id: 'RF', sg: -1, scap: byName('bone_53'), upper: byName('bone_54'), mid: byName('bone_55'), lower: byName('bone_56'), paw: byName('bone_57') };
  const hindL  = { id: 'LH', sg:  1, hip:  byName('bone_2'),  upper: byName('bone_3'),  mid: byName('bone_4'),  lower: byName('bone_5'),  paw: byName('bone_6')  };
  const hindR  = { id: 'RH', sg: -1, hip:  byName('bone_7'),  upper: byName('bone_8'),  mid: byName('bone_9'),  lower: byName('bone_10'), paw: byName('bone_11') };

  // Feathered wings (note: Tripo misnamed right wing shoulder `tripo::Spine_4`, and bind-pose wingL is 32° further back than wingR)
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

  // 10-bone curled crescent tail
  const tail = [
    byName('bone_82'), byName('bone_83'), byName('tripo::Tail_0'),
    byName('bone_85'), byName('bone_86'), byName('bone_87'),
    byName('bone_88'), byName('bone_89'), byName('bone_90'), byName('bone_91')
  ].filter(Boolean);

  // Secondary feather plumes for wind flutter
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

  capture(root, 12, 0.80);
  capture(spine0, 11.5, 0.76);
  capture(spine1, 11.0, 0.72);
  capture(spine2, 10.5, 0.70);
  capture(spine3, 10.0, 0.68);
  capture(neck0, 8.8, 0.62);
  capture(neck1, 8.4, 0.58);
  capture(head, 10.0, 0.62);

  tail.forEach((b, i) => {
    const f = i / Math.max(1, tail.length - 1);
    capture(b, lerp(7.8, 4.8, f), lerp(0.45, 0.28, f));
  });

  for (const w of [wingL, wingR]) {
    capture(w.shoulder, 9.6, 0.56);
    capture(w.elbow, 8.2, 0.46);
    for (const pair of w.feathers) {
      pair.forEach((b, i) => capture(b, i === 0 ? 7.2 : 5.8, i === 0 ? 0.38 : 0.30));
    }
  }
  for (const leg of [frontL, frontR, hindL, hindR]) {
    for (const b of [leg.scap, leg.hip, leg.upper, leg.mid, leg.lower, leg.paw]) capture(b, 14.5, 0.80);
  }
  for (const b of [...cheekPlumesL, ...cheekPlumesR, ...shoulderPlumesL, ...shoulderPlumesR, ...hipPlumesL, ...hipPlumesR]) {
    capture(b, 6.2, 0.34);
  }

  // ---- Anatomical 2-bone IK chains for zero-slip quadruped walking ----
  // Front legs: upper (16/54) -> mid/elbow (17/55) -> lower/wrist (18/56), keeping paw (19/57) level.
  // Hind legs:  FULL THIGH hip (2/7) -> hock (4/9) -> ankle (5/10), keeping paw (6/11) level!
  // Note: enforcing n0 = (+1, 0, 0) guarantees elbows & hocks ALWAYS bend cleanly backward (never inverting!).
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
        n0: new T.Vector3(1, 0, 0) // +X axis: elbow & hock bend cleanly backward (-Z)
      };
    };
    const add = ch => { if (ch) ikLegs.push(ch); };
    // Neutral Z centers cancel Tripo's sculpted mid-stride offset (wider natural feline wheelbase!)
    add(chain('LF', frontL, true,  frontL.upper, frontL.mid, frontL.lower, frontL.paw, 0.370));
    add(chain('RF', frontR, true,  frontR.upper, frontR.mid, frontR.lower, frontR.paw, 0.370));
    add(chain('LH', hindL,  false, hindL.hip,    hindL.mid,  hindL.lower,  hindL.paw,  0.006));
    add(chain('RH', hindR,  false, hindR.hip,    hindR.mid,  hindR.lower,  hindR.paw,  0.006));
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
    // Keep soft reach limit (98.8% max, 68% min) so knees/elbows NEVER hyper-extend or fold into sharp V's
    const d = clamp(ik.S.distanceTo(ik.Tg), Math.max(Math.abs(L1 - L2) + 0.015, (L1 + L2) * 0.68), (L1 + L2) * 0.988);
    ik.a.subVectors(ik.S, ik.E); ik.b.subVectors(ik.W, ik.E);
    ik.n.crossVectors(ik.a, ik.b);
    if (ik.n.lengthSq() < 1e-8) {
      ik.n.copy(C.n0);
    } else {
      ik.n.normalize();
      if (ik.n.dot(C.n0) < 0) ik.n.negate();
      // Gently pull hinge normal toward pure sagittal plane (+X) so knees/elbows never bow sideways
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

  // Wing helper: sh/el/f0/f1 are [pitchX, sweepBackY, liftUpZ] in symmetrical anatomical units!
  // Raw ry = -symYaw cancels Tripo's 32° bind-pose yaw asymmetry; symRoll cancels wingL(+44°) vs wingR(+34°) 10° height offset!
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

  // Sleek aerodynamic dragon leg tuck in flight:
  // Every segment aligns smoothly backward along the belly & tail base (zero dangling, zero curled fist!).
  // spineCompX cancels forward chest pitch (spine2 + spine3) on frontL/frontR (which are children of Spine_3).
  function applyFlightLegs(tuck, reach = 0, bob = 0, spineCompX = 0) {
    const t = clamp(tuck * (1 - reach * 0.88), 0, 1);
    const r = clamp(reach, 0, 1);
    // Front legs: shoulder & upper arm sweep tightly BACK & INWARD along ribcage; forearm & paw streamline straight back!
    for (const leg of [frontL, frontR]) {
      addDeg(leg.scap,  (34 - spineCompX) * t - 10 * r,   leg.sg * (-5 * t),  leg.sg * (-14 * t));
      addDeg(leg.upper, 48 * t - 22 * r + 2.2 * bob * t,  leg.sg * (-6 * t),  leg.sg * (-10 * t));
      addDeg(leg.mid,   12 * t + 14 * r,                  0,                  0);
      addDeg(leg.lower, 18 * t + 8 * r,                   0,                  0);
      addDeg(leg.paw,   36 * t - 12 * r,                  0,                  0);
    }
    // Hind legs: ENTIRE THIGH (hip bone_2/7) sweeps strongly BACK (+64°) & INWARD along tail base,
    // knee straightens slightly (-16°) so shin & ankle stream straight & flush under the tail plumes!
    for (const leg of [hindL, hindR]) {
      addDeg(leg.hip,   64 * t - 18 * r + 2.2 * bob * t,  leg.sg * (-8 * t),  leg.sg * (-14 * t));
      addDeg(leg.upper, -16 * t + 10 * r,                 0,                  0);
      addDeg(leg.mid,   32 * t + 8 * r,                   0,                  0);
      addDeg(leg.lower, 20 * t + 6 * r,                   0,                  0);
      addDeg(leg.paw,   34 * t - 10 * r,                  0,                  0);
    }
  }

  let clock = 0, gaitPhase = 0, flapPhase = 0, smoothSpeed = 0, smoothWalkW = 0, neckExtend = 0;
  let rootOff = [0, 0, 0], rootVel = [0, 0, 0], tgtRootOff = [0, 0, 0];
  // Classic quadruped lateral-sequence walk: LH -> LF -> RH -> RF (quarter-phase spacing)
  const GAIT = { LH: 0.0, LF: 0.25, RH: 0.50, RF: 0.75 };
  // Zero-slip world stride at default SCALE=3.25: (2 * 0.058 * 3.25) / 0.65 = 0.58 m
  let strideWorld = 0.58;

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
    const speedNorm = isWalking ? clamp(stepDist / Math.max(dt * 0.55, 1e-4), 0.35, 1.35) : 0;
    smoothSpeed += (speedNorm - smoothSpeed) * (1 - Math.exp(-dt * 8));
    smoothWalkW += ((isWalking ? 1 : 0) - smoothWalkW) * (1 - Math.exp(-dt * 9));

    // 1. Living celestial breathing (gentle, suppressed during flight)
    const breath = Math.sin(clock * 2.05);
    const breatheK = isAirborne ? 0.22 : 1.0;
    addDeg(spine1, 1.4 * breath * breatheK, 0, 0);
    addDeg(spine2, -1.8 * breath * breatheK, 0, 0);
    addDeg(spine3, 1.8 * breath * breatheK, 0, 0);
    addDeg(neck0, -2.0 * breath * breatheK, 0, 0);
    addDeg(neck1,  1.5 * breath * breatheK, 0, 0);
    addDeg(head,  -1.0 * breath * breatheK, 0, 0);

    if (phase === 'idle') {
      const sway = Math.sin(clock * 0.92);
      const sway2 = Math.sin(clock * 0.50 + 1.1);
      addDeg(spine2, 0, 2.2 * sway2, 1.2 * sway);
      addDeg(neck0,  1.8 * sway2, 5.5 * sway2, 1.6 * sway);
      addDeg(neck1, -1.2 * sway,  7.0 * sway2, 2.0 * sway);
      addDeg(head,   2.0 * Math.sin(clock * 1.35), 8.5 * sway2, 2.8 * sway);
      // Serene balanced wings (gentle symmetry compensation symYaw=8°)
      const wb = Math.sin(clock * 2.05 - 0.55);
      applyWing(wingL, [1.2 * wb, 2.2 * wb, 4.0 * wb], [0, 1.5 * wb, 3.2 * wb], [0, 1.2 * wb, 4.0 * wb], [0, 0, 4.8 * wb], 8);
      applyWing(wingR, [1.2 * wb, 2.2 * wb, 4.0 * wb], [0, 1.5 * wb, 3.2 * wb], [0, 1.2 * wb, 4.0 * wb], [0, 0, 4.8 * wb], 8);
      // Crescent tail gentle sway
      tail.forEach((b, i) => {
        const w = (i + 1) / tail.length;
        addDeg(b, 3.2 * w * Math.sin(clock * 1.65 - i * 0.45), 5.5 * w * Math.sin(clock * 1.1 - i * 0.50), 0);
      });
    }

    // 2. Graceful feline-dragon walk (natural shoulder/hip rhythm + full-leg 2-bone IK)
    if (isWalking) {
      gaitPhase = (gaitPhase + (stepDist > 1e-5 ? stepDist / strideWorld : dt * 0.95)) % 1;
    }
    const walkW = clamp(smoothWalkW, 0, 1);
    const duty = 0.65;
    if (walkW > 0.01 && !isAirborne) {
      const th = gaitPhase * Math.PI * 2;
      const heave = Math.sin(2 * th - 0.45);
      const sway  = Math.sin(th - 0.20);
      const yaw   = Math.sin(th);
      const roll  = Math.cos(th - 0.15);

      // Keep body slightly lower (-0.012) so legs always have comfortable natural bend (never hyper-extended!)
      tgtRootOff[1] += (-0.012 + 0.007 * heave) * walkW;
      tgtRootOff[0] += 0.008 * sway * walkW;

      // Subtle, feline spine wave & counter-rotation between pelvis and shoulders
      addDeg(spine0,  1.8 * heave * walkW, -3.2 * yaw * walkW,  2.6 * roll * walkW);
      addDeg(spine1, -1.2 * heave * walkW,  1.6 * yaw * walkW, -1.6 * roll * walkW);
      addDeg(spine2,  1.8 * heave * walkW,  3.4 * yaw * walkW, -2.4 * roll * walkW);
      addDeg(spine3, -1.4 * heave * walkW,  2.8 * yaw * walkW, -1.8 * roll * walkW);

      // Proud, gently forward-leaning walking neck with natural head stabilization
      addDeg(neck0, (10.0 + 2.6 * heave) * walkW, -2.2 * sway * walkW, 1.2 * roll * walkW);
      addDeg(neck1, ( 6.0 - 2.2 * heave) * walkW, -1.5 * sway * walkW, 0.8 * roll * walkW);
      addDeg(head,  (-14.0 - 1.2 * heave) * walkW,  1.8 * sway * walkW, 0);

      // Shoulder scapula & hind knee organic pre-swing (IK solves exact foot placement afterward!)
      for (const leg of [frontL, frontR]) {
        const p = (gaitPhase + GAIT[leg.id]) % 1;
        const fwd = p < duty ? lerp(1, -1, p / duty) : lerp(-1, 1, smooth((p - duty) / (1 - duty)));
        addDeg(leg.scap, -9.5 * fwd * walkW, 0, leg.sg * (2.5 * Math.sin(th) * walkW));
      }
      for (const leg of [hindL, hindR]) {
        const p = (gaitPhase + GAIT[leg.id]) % 1;
        const swingBell = p >= duty ? Math.sin(Math.PI * (p - duty) / (1 - duty)) : 0;
        // Gentle knee softening on hind leg lift so the digitigrade shin looks supple!
        addDeg(leg.upper, 10.0 * swingBell * walkW, 0, 0);
      }

      // Wings tucked neatly & evenly while walking with light buoyant bounce
      const wBob = Math.sin(2 * th - 1.0);
      applyWing(wingL, [1.8 * wBob * walkW, 4 * walkW, (-3 + 4.5 * wBob) * walkW], [0, 0, 3.5 * wBob * walkW], [0, 0, 4 * wBob * walkW], [0, 0, 5 * wBob * walkW], 10);
      applyWing(wingR, [1.8 * wBob * walkW, 4 * walkW, (-3 + 4.5 * wBob) * walkW], [0, 0, 3.5 * wBob * walkW], [0, 0, 4 * wBob * walkW], [0, 0, 5 * wBob * walkW], 10);

      // Silky flowing tail S-wave
      tail.forEach((b, i) => {
        const w = (i + 1) / tail.length;
        addDeg(b, 2.5 * w * Math.sin(2 * th - i * 0.45) * walkW, (5.2 + 4.5 * w) * Math.sin(th - 0.35 - i * 0.5) * walkW, 0);
      });
    }

    let tgtNeckExt = 0;

    // 3. Takeoff -> True Soaring Dragon Flight (razor-straight stretched neck, tucked legs, wide sweeping wingbeats) -> Land
    if (phase === 'takeoff') {
      const crouch = windowBell(u, 0, 0.22, 0.32, 0.48);
      const air = smooth((u - 0.32) / 0.50);
      tgtNeckExt = 0.16 * air;
      flapPhase = u < 0.32 ? lerp(0.9, 1.45, u / 0.32) : 1.45 + ((u - 0.32) / 0.68) * Math.PI * 1.65;
      const sL = Math.sin(flapPhase);
      const eL = Math.sin(flapPhase - 0.55);
      const wL = Math.sin(flapPhase - 1.05);

      tgtRootOff[1] += -0.040 * crouch + 0.025 * air;
      applyFlightLegs(air, 0, sL, 54);

      // Crouch anticipation -> full horizontal straight-arrow neck extension into soaring flight posture!
      addDeg(spine0,  8 * crouch - 4 * air, 0, 0);
      addDeg(spine1,  0          + 8 * air, 0, 0);
      addDeg(spine2, 10 * crouch + 18 * air, 0, 0);
      addDeg(spine3,  4 * crouch + 32 * air, 0, 0);
      addDeg(neck0,  12 * crouch + 40 * air, 0, 0);
      addDeg(neck1,   4 * crouch + 12 * air, 0, 0);
      addDeg(head,  -16 * crouch - 102 * air, 0, 0);

      // Wings raise high during crouch, then sweep wide & powerfully down for liftoff!
      const sp = smooth((u - 0.14) / 0.40);
      const sh = [lerp(0, -50 * air - 8 * sL, sp), lerp(10 * crouch, -4 - 9 * sL, sp), 14 * crouch + sp * (-24 + 34 * sL)];
      const el = [lerp(0, -3 * eL, sp),            lerp(0, -8, sp),                     sp * (-18 + 20 * eL)];
      const f0 = [0,                               lerp(0, -5, sp),                     sp * (-10 + 18 * wL)];
      const f1 = [0,                               0,                                   sp * (-8 + 16 * wL)];
      applyWing(wingL, sh, el, f0, f1, lerp(8, 16, sp), 5);
      applyWing(wingR, sh, el, f0, f1, lerp(8, 16, sp), 5);

      // Tail unfurls backward behind the body into a sleek rudder
      tail.forEach((b, i) => {
        const w = (i + 1) / tail.length;
        const uncurl = i <= 1 ? 8 * air : (i >= 3 && i <= 8 ? -24 * air : 0);
        const centerY = i === 0 ? 18 * air : (i === 1 ? 14 * air : 0);
        addDeg(b, -8 * crouch + uncurl, centerY + 4 * w * Math.sin(flapPhase - i * 0.4), 0);
      });
    }

    if (phase === 'fly') {
      const d = clamp(dive, 0, 1);
      const amp = 1 - 0.85 * d;
      tgtNeckExt = 0.16 + 0.05 * d;
      // Powerful, majestic dragon wingbeat cadence (4.4 rad/s -> ~0.70 beats/sec)
      flapPhase += dt * (4.4 - 1.1 * d);
      // Asymmetric avian beat: brisker power downstroke, fluid upstroke recovery
      const sL = (Math.sin(flapPhase) + 0.18 * Math.sin(2 * flapPhase)) * amp;
      const eL = Math.sin(flapPhase - 0.50) * amp;
      const wL = Math.sin(flapPhase - 0.95) * amp;
      const fl = Math.sin(clock * 26) * d;
      // Body rises as wings push DOWN (-sL)!
      const bob = -Math.sin(flapPhase - 0.25) * amp;
      const bankDeg = clamp(bank / DEG, -34, 34);

      tgtRootOff[1] += 0.020 + 0.026 * bob;

      // ALL 4 LEGS CLEANLY TUCKED BACK FLUSH ALONG BELLY & TAIL BASE!
      // spineCompX = 56 cancels spine1(+8) + spine2(+18) + spine3(+32) forward lean on front legs!
      applyFlightLegs(1.0 + 0.08 * d, 0, bob, 56 + 6 * d);

      // TRUE RAZOR-STRAIGHT SOARING DRAGON NECK:
      // Lower chest & neck base pitch strongly forward (spine1+2+3 = +58°, neck0 = +40°, neck1 = +12° -> +110° total!)
      // eliminating the upright S-curve so her entire neck stretches horizontally straight ahead like a real flying dragon,
      // while head counter-levels (-102°) straight along the flight path!
      addDeg(spine0, -4 + 2.8 * bob,                 -bankDeg * 0.14, 0);
      addDeg(spine1,  8 + 1.5 * bob + 2 * d,         -bankDeg * 0.14, 0);
      addDeg(spine2, 18 - 2.6 * bob + 2 * d,         -bankDeg * 0.18, 0);
      addDeg(spine3, 32 - 2.2 * bob + 2 * d,         -bankDeg * 0.18, 0);
      addDeg(neck0,  40 - 3.0 * bob + 4 * d,         -bankDeg * 0.34, 0);
      addDeg(neck1,  12 + 1.8 * bob + 3 * d,         -bankDeg * 0.28, 0);
      addDeg(head, -102 + 2.2 * bob - 8 * d,         -bankDeg * 0.36, bankDeg * 0.28);

      // SYMMETRICAL WIDE, POWERFUL DRAGON WING STROKES!
      // -50° on sh[0] compensates spine1+2+3 forward chest pitch cleanly so wings stay aerodynamically level!
      const sh = [
        lerp(-50 - 8 * sL,  -56 + 2 * fl, d),       // compensated aerodynamic pitch twist
        lerp(-4 - 9 * sL,   28, d),                 // natural rowing sweep (forward on downstroke, tucked back in dive)
        lerp(-24 + 34 * sL, -24 + 3 * fl, d)        // full deep sweeping wingbeat below belly <-> soaring V above back!
      ];
      const el = [
        lerp(-3 * eL, -3, d),
        lerp(-8, 18, d),                            // wide full wingspan in flight, falcon-tucked in dive
        lerp(-18 + 20 * eL, -16 + 3 * fl, d)        // graceful outer-wing follow-through without inverting!
      ];
      const f0 = [0, lerp(-5, 12, d), lerp(-10 + 18 * wL, -12 + 4 * fl, d)];
      const f1 = [0, 0,               lerp(-8 + 16 * wL,  -10 + 4 * fl, d)];
      applyWing(wingL, sh, el, f0, f1, 16, 5);
      applyWing(wingR, sh, el, f0, f1, 16, 5);

      // STREAMLINED CRESCENT TAIL: smoothly unfurls the upright hook into a long comet-like horizontal rudder!
      tail.forEach((b, i) => {
        const w = (i + 1) / tail.length;
        const baseCenterY = i === 0 ? 20 : (i === 1 ? 15 : (i === 2 ? 7 : 0));
        const uncurlX = i <= 1 ? 10 : (i >= 3 && i <= 8 ? -25 : 0);
        const waveX = (-4.8 * w * Math.sin(flapPhase - 0.7 - i * 0.42)) * (1 - 0.7 * d);
        const waveY = 4.2 * w * Math.sin(clock * 2.2 - i * 0.48) + bankDeg * 0.28 * w;
        addDeg(b, uncurlX + waveX, baseCenterY + waveY, 0);
      });
    }

    if (phase === 'land') {
      const flare = windowBell(u, 0.10, 0.36, 0.56, 0.78);
      const reach = smooth(clamp((u - 0.30) / 0.34, 0, 1)) * (1 - smooth((u - 0.74) / 0.20));
      const impact = windowBell(u, 0.68, 0.76, 0.84, 0.99);
      const airW = 1 - smooth((u - 0.62) / 0.30);
      flapPhase += dt * 4.8 * (1 - 0.55 * smooth((u - 0.60) / 0.32));
      const brk = Math.sin(flapPhase) * airW;

      const stretchLeft = 1 - smooth((u - 0.08) / 0.54);
      tgtNeckExt = 0.16 * stretchLeft;
      tgtRootOff[1] += 0.018 * flare - 0.038 * impact;
      applyFlightLegs(1 - smooth((u - 0.28) / 0.36), reach, brk, 56 * stretchLeft);

      // Smoothly lift neck from horizontal flight back into proud upright landing flare!
      addDeg(spine1,  8 * stretchLeft, 0, 0);
      addDeg(spine2, 18 * stretchLeft - 12 * flare + 8 * impact, 0, 0);
      addDeg(spine3, 32 * stretchLeft - 6 * flare, 0, 0);
      addDeg(neck0,  40 * stretchLeft + 6 * impact, 0, 0);
      addDeg(neck1,  12 * stretchLeft, 0, 0);
      addDeg(head, -102 * stretchLeft + 10 * flare - 6 * impact, 0, 0);

      // Strong wide braking wing flaps settling gently to rest
      const sh = [-48 * stretchLeft - 10 * flare - 5 * brk, -12 * flare, (-20 + 28 * brk) * airW];
      const el = [0, -6 * flare, (-14 + 18 * brk) * airW];
      const f0 = [0, -4 * flare, (-8 + 16 * brk) * airW];
      const f1 = [0, 0,          (-6 + 14 * brk) * airW];
      applyWing(wingL, sh, el, f0, f1, lerp(8, 16, airW), 5);
      applyWing(wingR, sh, el, f0, f1, lerp(8, 16, airW), 5);

      tail.forEach((b, i) => {
        const baseCenterY = i === 0 ? 18 * airW : (i === 1 ? 14 * airW : 0);
        const uncurlX = i >= 3 && i <= 8 ? -22 * airW : 0;
        addDeg(b, uncurlX + 5 * flare, baseCenterY, 0);
      });
    }

    // 4. Celestial Moonbeam / Starlight Spellcast
    if (phase === 'cast') {
      const charge = windowBell(u, 0.0, 0.22, 0.28, 0.40);
      const beam = windowBell(u, 0.26, 0.36, 0.76, 0.96);
      const shimmer = Math.sin(clock * 20) * beam;
      tgtRootOff[1] += -0.022 * charge + 0.022 * beam;
      addDeg(spine0, 5 * charge - 6 * beam, 0, 0);
      addDeg(spine2, 7 * charge - 8 * beam, 0, 0);
      addDeg(spine3, 5 * charge - 6 * beam, 0, 0);
      addDeg(neck0,  8 * charge - 10 * beam, 0, 0);
      addDeg(neck1, -4 * charge + 6 * beam, 0, 0);
      addDeg(head, -10 * charge + 6 * beam + 2.2 * shimmer, 0, 0);
      // Wings flare majestically wide & high
      applyWing(wingL, [-6 * beam, -12 * beam + 6 * charge, 14 * beam - 6 * charge + 3.5 * shimmer], [0, -8 * beam, -6 * beam], [0, -6 * beam, -4 * beam], [0, 0, 4 * shimmer], 14);
      applyWing(wingR, [-6 * beam, -12 * beam + 6 * charge, 14 * beam - 6 * charge + 3.5 * shimmer], [0, -8 * beam, -6 * beam], [0, -6 * beam, -4 * beam], [0, 0, 4 * shimmer], 14);
      tail.forEach((b, i) => {
        const w = (i + 1) / tail.length;
        addDeg(b, -10 * w * charge + 12 * w * beam, 10 * w * Math.sin(clock * 6 - i * 0.5) * beam, 0);
      });
    }

    // 5. Secondary feather plumes flutter
    const windSpeed = isAirborne ? 11.0 : (isWalking ? 5.0 : 2.2);
    const windAmp = isAirborne ? 11.0 : (isWalking ? 4.8 : 2.5) + 5.5 * castPower;
    cheekPlumesL.forEach((b, i) => addDeg(b, windAmp * 0.4 * Math.sin(clock * windSpeed - i), windAmp * 0.45 * Math.cos(clock * windSpeed * 0.8 - i), -windAmp * 0.45 * Math.sin(clock * windSpeed)));
    cheekPlumesR.forEach((b, i) => addDeg(b, windAmp * 0.4 * Math.sin(clock * windSpeed - i + 0.4), -windAmp * 0.45 * Math.cos(clock * windSpeed * 0.8 - i), windAmp * 0.45 * Math.sin(clock * windSpeed + 0.3)));
    shoulderPlumesL.forEach((b, i) => addDeg(b, windAmp * 0.55 * Math.sin(clock * windSpeed - i * 0.7), 0, -windAmp * 0.35 * Math.sin(clock * windSpeed)));
    shoulderPlumesR.forEach((b, i) => addDeg(b, windAmp * 0.55 * Math.sin(clock * windSpeed - i * 0.7 + 0.5), 0, windAmp * 0.35 * Math.sin(clock * windSpeed)));
    hipPlumesL.forEach((b, i) => addDeg(b, windAmp * 0.45 * Math.sin(clock * windSpeed - i * 0.6), 0, 0));
    hipPlumesR.forEach((b, i) => addDeg(b, windAmp * 0.45 * Math.sin(clock * windSpeed - i * 0.6 + 0.4), 0, 0));

    // 6. Living Camera / Pointer Look-At across graceful 3-bone neck
    if ((phase === 'idle' || phase === 'walk') && lookWeight > 0.01) {
      const yDeg = clamp(lookYaw / DEG, -42, 42) * lookWeight;
      const pDeg = clamp(lookPitch / DEG, -20, 24) * lookWeight;
      addDeg(neck0, -pDeg * 0.24, yDeg * 0.26, 0);
      addDeg(neck1, -pDeg * 0.32, yDeg * 0.34, 0);
      addDeg(head,  -pDeg * 0.44, yDeg * 0.40, yDeg * 0.12);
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
    // Smooth aerodynamic telescopic neck extension in flight (smoothly retracts on ground)
    neckExtend += (tgtNeckExt - neckExtend) * (1 - Math.exp(-dt * 6.5));
    for (const nb of [neck0, neck1, head]) {
      const nRec = nb && records.get(nb);
      if (nRec) nb.position.copy(nRec.restPos).multiplyScalar(1 + neckExtend);
    }
    for (let i = 0; i < ordered.length; i++) {
      const r = ordered[i];
      setWorldDelta(r, r.cur[0], r.cur[1], r.cur[2]);
    }

    // 8. Anatomical Full-Leg 2-bone Walk-IK + Ground-Contact Clamping!
    if (!isAirborne) {
      dragonScene.updateMatrixWorld(true);
      ik.inv.copy(dragonScene.matrixWorld).invert();
      const spK = clamp(smoothSpeed, 0.55, 1.25);
      const stride = 0.058 * spK;
      const liftFront = 0.032 * spK;
      const liftHind  = 0.036 * spK;

      for (const C of ikLegs) {
        if (walkW > 0.01) {
          const p = (gaitPhase + GAIT[C.id]) % 1;
          let zOff = 0, yOff = 0, pawCurl = 0;
          if (p < duty) {
            // Stance: paw moves backward linearly at exact ground velocity (ZERO slip!)
            const s = p / duty;
            zOff = lerp(stride, -stride, s);
          } else {
            // Swing: smooth feline arc forward with natural wrist/paw tuck
            const sw = (p - duty) / (1 - duty);
            zOff = lerp(-stride, stride, smooth(sw));
            const arc = Math.sin(Math.PI * sw);
            yOff = (C.isFront ? liftFront : liftHind) * arc;
            pawCurl = 0.28 * arc;
          }
          const tg = C.restW.clone();
          // Smoothly blend from sculpted rest Z to symmetric walk Z center so left/right strides match!
          tg.z = lerp(C.restW.z, C.neutralZ, walkW) + zOff * walkW;
          tg.y = C.floorY + yOff * walkW;
          solveChainTarget(C, tg, pawCurl * walkW);
        } else {
          // Keep paws cleanly planted on the floor during breathing / spellcast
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
