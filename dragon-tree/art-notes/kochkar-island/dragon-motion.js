import * as T from 'three';

const DEG = Math.PI / 180;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = x => {
  x = clamp(x, 0, 1);
  return x * x * (3 - 2 * x);
};
const windowBell = (t, a, b, c, d) =>
  smooth((t - a) / Math.max(1e-5, b - a)) * (1 - smooth((t - c) / Math.max(1e-5, d - c)));
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * Anatomically mapped 64-bone 2nd-order Spring-Physics Animator for Kochkar.glb.
 * Model basis: +X = dragon's left, +Y = up, +Z = forward.
 *
 * Upgraded beyond 1st-order procedural servo-lerp:
 *  1. True 2nd-order damped harmonic springs (stiffness ω, damping ζ) per anatomical group:
 *     - Underdamped cascading inertia on 5-segment tail (whips & rebounds like heavy armor!)
 *     - Aerodynamic spring-lag on wing elbows, wrists & phalanges
 *     - Heavy overshoot & settle on pelvis/torso/chest during landing, roar & stops
 *     - Organic spring-overshoot on neck/head look-at & curious tilts
 *  2. Unmistakable heavy quadruped weight transfer (lateral hip/shoulder sway, double-beat
 *     chest stomp, pelvic-thoracic counter-torsion, head gaze stabilization, paw roll-off).
 *  3. Anticipation + recoil + follow-through on roar, takeoff, landing & fire breath.
 *  4. Real-time Player / Camera Look-At (head & neck smoothly track camera or player finger).
 *  5. Five living idle micro-behaviors: full-body dust shake, curious air-sniff, sky scan,
 *     injured-wing check, and deep mossy dragon sigh.
 */
export function createDragonMotion(dragonScene, opts = {}) {
  const weakHindFoot = Boolean(opts.weakHindFoot);
  dragonScene.updateMatrixWorld(true);
  const invScene = dragonScene.matrixWorld.clone().invert();
  const tmpMat = new T.Matrix4();
  const tmpPos = new T.Vector3();
  const tmpScale = new T.Vector3();
  const tmpEuler = new T.Euler(0, 0, 0, 'ZYX');
  const tmpQ = new T.Quaternion();
  const tmpQ2 = new T.Quaternion();
  const tmpVec = new T.Vector3();

  const records = new Map();
  function capture(node, omega = 13.0, zeta = 0.78) {
    if (!node) return null;
    if (records.has(node)) {
      const r = records.get(node);
      r.omega = omega; r.zeta = zeta;
      return r;
    }
    tmpMat.multiplyMatrices(invScene, node.matrixWorld);
    const worldQuat = new T.Quaternion();
    tmpMat.decompose(tmpPos, worldQuat, tmpScale);
    const parentWorldQuatInv = new T.Quaternion();
    if (node.parent) {
      tmpMat.multiplyMatrices(invScene, node.parent.matrixWorld);
      tmpMat.decompose(tmpPos, parentWorldQuatInv, tmpScale);
      parentWorldQuatInv.invert();
    }
    const rec = {
      node,
      restQuat: node.quaternion.clone(),
      restPos: node.position.clone(),
      worldQuat,
      worldQuatInv: worldQuat.clone().invert(),
      parentWorldQuatInv,
      cur: [0, 0, 0],
      vel: [0, 0, 0],
      tgt: [0, 0, 0],
      omega,
      zeta
    };
    records.set(node, rec);
    return rec;
  }

  // Three.js GLTFLoader sanitizes colons out of node names ("tripo::Root" -> "tripoRoot")!
  const byName = name => dragonScene.getObjectByName(name) || dragonScene.getObjectByName(name.replace(/::/g, '')) || null;

  // The Tripo auto-rig hung both shoulder blades (bone_12, bone_16) on the neck (tripo::Head_1).
  // Move them to the chest (bone_8), keeping their world pose, so the front legs stay planted
  // while the head and neck move. This must happen before any bone is captured below.
  {
    const chestBone = byName('bone_8');
    for (const name of ['bone_12', 'bone_16']) {
      const b = byName(name);
      if (b && chestBone && b.parent !== chestBone) chestBone.attach(b);
    }
    dragonScene.updateMatrixWorld(true);
  }
  const jaw = byName('Jaw_Kochkar');
  const muzzle = byName('Muzzle_FireSocket');
  const palate = byName('Palate');
  const fireballFx = byName('Fireball_FX');
  if (fireballFx) {
    fireballFx.visible = false;
    fireballFx.scale.set(0, 0, 0);
  }

  // Exact verified Kochkar.glb hierarchy
  const root = byName('tripo::Root');
  const spineLow = byName('tripo::Spine_0');
  const torso = byName('tripo::Spine_1');
  const chest = byName('bone_8');
  const neckLow = byName('tripo::Head_0');
  const neckHigh = byName('tripo::Head_1');
  const head = byName('tripo::Head_2');

  const tail = ['bone_2', 'tripo::Tail_0', 'tripo::Tail_1', 'tripo::Tail_2', 'tripo::Tail_3']
    .map(byName).filter(Boolean);

  const wingL = {
    sg: 1,
    shoulder: byName('bone_29'),
    elbow: byName('bone_30'),
    wrist: byName('bone_31'),
    fingers: [
      { bone: byName('bone_32'), depth: 1 },
      { bone: byName('bone_33'), depth: 2 },
      { bone: byName('bone_34'), depth: 1 },
      { bone: byName('bone_35'), depth: 1 },
      { bone: byName('bone_36'), depth: 2 }
    ].filter(f => f.bone)
  };
  const wingR = {
    sg: -1,
    shoulder: byName('bone_20'),
    elbow: byName('bone_21'),
    wrist: byName('bone_22'),
    fingers: [
      { bone: byName('bone_23'), depth: 1 },
      { bone: byName('bone_24'), depth: 2 },
      { bone: byName('bone_25'), depth: 1 },
      { bone: byName('bone_26'), depth: 2 },
      { bone: byName('bone_27'), depth: 1 },
      { bone: byName('bone_28'), depth: 2 }
    ].filter(f => f.bone)
  };

  const frontL = {
    sg: 1, id: 'LF',
    scapula: byName('bone_16'),
    upper: byName('tripo::0_Left_Limb_0'),
    mid: byName('tripo::0_Left_Limb_1'),
    foot: byName('tripo::0_Left_Limb_2')
  };
  const frontR = {
    sg: -1, id: 'RF',
    scapula: byName('bone_12'),
    upper: byName('tripo::0_Right_Limb_0'),
    mid: byName('tripo::0_Right_Limb_1'),
    foot: byName('tripo::0_Right_Limb_2')
  };

  const hindL = {
    sg: 1, id: 'LH',
    upper: byName('tripo::1_Left_Limb_0'),
    mid: byName('tripo::1_Left_Limb_1'),
    extra: byName('tripo::1_Left_Limb_2'),
    lower: byName('tripo::1_Left_Limb_3'),
    auxUpper: byName('bone_50'),
    auxMid: byName('bone_51'),
    auxExtra: byName('bone_52'),
    auxLower: byName('bone_53')
  };
  const hindR = {
    sg: -1, id: 'RH',
    upper: byName('tripo::1_Right_Limb_0'),
    mid: byName('tripo::1_Right_Limb_1'),
    extra: byName('tripo::1_Right_Limb_2'),
    lower: byName('tripo::1_Right_Limb_3'),
    toe: byName('tripo::1_Right_Limb_4'),
    auxUpper: byName('tripo::Spine_3'),
    auxMid: byName('bone_47'),
    auxExtra: byName('bone_48'),
    auxLower: null
  };

  // Tune spring natural frequency (ω) and damping ratio (ζ < 1 = lively overshoot!) per anatomical group
  capture(root, 12.0, 0.66);
  capture(spineLow, 11.0, 0.60);
  capture(torso, 10.5, 0.58);
  capture(chest, 11.2, 0.60);
  capture(neckLow, 10.2, 0.56);
  capture(neckHigh, 10.8, 0.54);
  capture(head, 12.2, 0.58);
  capture(jaw, 22.0, 0.72);

  // Cascading underdamped springs down the tail: root snappy, tip whips & rebounds!
  tail.forEach((b, i) => {
    const t = i / Math.max(1, tail.length - 1);
    capture(b, lerp(11.0, 6.2, t), lerp(0.50, 0.34, t));
  });

  // Cascading aerodynamic wing springs: shoulder drives, wrists & tips whip with lag!
  for (const w of [wingL, wingR]) {
    capture(w.shoulder, 13.5, 0.68);
    capture(w.elbow, 10.5, 0.52);
    capture(w.wrist, 8.6, 0.42);
    for (const f of w.fingers) {
      capture(f.bone, f.depth === 1 ? 7.8 : 6.8, f.depth === 1 ? 0.38 : 0.33);
    }
  }

  // Crisp grounded leg springs (minimal mushiness, organic start/stop momentum)
  for (const leg of [frontL, frontR]) {
    capture(leg.scapula, 15.0, 0.80);
    capture(leg.upper, 17.5, 0.84);
    capture(leg.mid, 18.0, 0.82);
    capture(leg.foot, 19.0, 0.84);
  }
  for (const leg of [hindL, hindR]) {
    for (const b of [leg.upper, leg.mid, leg.extra, leg.lower, leg.toe, leg.auxUpper, leg.auxMid, leg.auxExtra, leg.auxLower]) {
      capture(b, 17.5, 0.84);
    }
  }

  // ---- Ground IK: a paw never goes under the floor. When the body drops, rolls or pitches, the elbow/knee
  //      bends and the shoulder/hip swings so the paw comes back up to floor level, keeping its own angle.
  //      Model space (the dragon scene's local frame) is used throughout. The floor for a paw is where its sole
  //      (the lowest skin vertices under it) sits in the rest pose. Hind legs have two parallel bone chains
  //      (the skin of a hind paw hangs mostly on the second one), so both are solved with the same lift.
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
        maxReach: (L1 + L2) * 0.96,
        legLen: L1 + L2,
        n0: n0.lengthSq() > 1e-10 ? n0.normalize() : new T.Vector3(1, 0, 0)
      };
    };
    const add = (id, ...chains) => { chains = chains.filter(Boolean); if (chains.length) ikLegs.push({ id, chains }); };
    add('LF', chain(frontL.upper, frontL.mid, frontL.foot, frontL.foot));
    add('RF', chain(frontR.upper, frontR.mid, frontR.foot, frontR.foot));
    for (const leg of [hindL, hindR]) {
      const auxEnd = leg.auxLower || leg.auxExtra;
      add(leg.id, chain(leg.upper, leg.mid, leg.lower, leg.lower), chain(leg.auxUpper, leg.auxMid, auxEnd, auxEnd));
    }
    // soles: the lowest skin vertices under each paw (same picking as the island's paw contact)
    let skin = null;
    dragonScene.traverse(n => { if (!skin && n.isSkinnedMesh) skin = n; });
    if (skin) {
      const pts = skin.geometry.getAttribute('position'), cells = new Map();
      for (let i = 0; i < pts.count; i++) {
        const y = pts.getY(i);
        if (y > 0.048) continue;
        const c = Math.round(pts.getX(i) * 12) + ',' + Math.round(pts.getZ(i) * 12);
        if (!cells.has(c) || y < pts.getY(cells.get(c))) cells.set(c, i);
      }
      const pawOf = i => (pts.getZ(i) > 0.08 ? (pts.getX(i) > 0 ? 'LF' : 'RF') : (pts.getX(i) > 0 ? 'LH' : 'RH'));
      const v = new T.Vector3();
      for (const L of ikLegs) {
        L.sole = [...cells.values()].filter(i => pawOf(i) === L.id);
        let lo = Infinity;
        for (const i of L.sole) lo = Math.min(lo, skin.getVertexPosition(i, v).applyMatrix4(skin.matrixWorld).applyMatrix4(invScene).y);
        if (L.sole.length && isFinite(lo)) { L.skin = skin; L.floorSole = lo; }
      }
    }
  }
  const ik = {
    inv: new T.Matrix4(), m: new T.Matrix4(), p: new T.Vector3(), s: new T.Vector3(), v: new T.Vector3(),
    S: new T.Vector3(), E: new T.Vector3(), W: new T.Vector3(), Tg: new T.Vector3(),
    a: new T.Vector3(), b: new T.Vector3(), n: new T.Vector3(),
    qa: new T.Quaternion(), qb: new T.Quaternion(), R: new T.Quaternion(), keepQ: new T.Quaternion()
  };
  const ikPos = (node, out) => out.setFromMatrixPosition(ik.m.multiplyMatrices(ik.inv, node.matrixWorld));
  const ikQuat = (node, out) => { ik.m.multiplyMatrices(ik.inv, node.matrixWorld).decompose(ik.p, out, ik.s); return out; };
  // Rotate a bone by R (model space) about its own pivot.
  function ikRotate(node, R) {
    ikQuat(node.parent, ik.qa); ikQuat(node, ik.qb);
    node.quaternion.copy(ik.qa.invert().multiply(R).multiply(ik.qb));
    node.updateWorldMatrix(false, true);
  }
  // Solve a two-bone leg chain so its end bone `c` reaches exact model-space target `targetPos`,
  // preserving the anatomical knee/elbow bend plane (`C.n0`) and keeping the paw flat or pitched smoothly.
  function solveChainTarget(C, targetPos, pawPitchRad = 0) {
    ikQuat(C.keep, ik.keepQ);
    ikPos(C.a, ik.S); ikPos(C.b, ik.E); ikPos(C.c, ik.W);
    ik.Tg.copy(targetPos);
    const L1 = ik.S.distanceTo(ik.E), L2 = ik.E.distanceTo(ik.W);
    const d = clamp(ik.S.distanceTo(ik.Tg), Math.abs(L1 - L2) + 1e-4, L1 + L2 - 1e-4);
    // 1) knee/elbow bend angle via Law of Cosines (always bends along natural anatomical hinge plane!)
    ik.a.subVectors(ik.S, ik.E); ik.b.subVectors(ik.W, ik.E);
    ik.n.crossVectors(ik.a, ik.b);
    if (ik.n.lengthSq() < 1e-12) ik.n.copy(C.n0);
    else {
      ik.n.normalize();
      if (ik.n.dot(C.n0) < 0) ik.n.negate();
    }
    const want = Math.acos(clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1));
    ikRotate(C.b, ik.R.setFromAxisAngle(ik.n, want - ik.a.angleTo(ik.b)));
    // 2) hip/shoulder swings leg so end bone lands accurately on targetPos
    ikPos(C.c, ik.W);
    ik.a.subVectors(ik.W, ik.S).normalize(); ik.b.subVectors(ik.Tg, ik.S).normalize();
    ikRotate(C.a, ik.R.setFromUnitVectors(ik.a, ik.b));
    // 3) paw stays level on ground during stance, curls slightly when lifted in swing
    if (Math.abs(pawPitchRad) > 1e-4) {
      ik.R.setFromAxisAngle(new T.Vector3(1, 0, 0), pawPitchRad);
      ik.keepQ.premultiply(ik.R);
    }
    ikQuat(C.keep.parent, ik.qa);
    C.keep.quaternion.copy(ik.qa.invert().multiply(ik.keepQ));
    C.keep.updateWorldMatrix(false, true);
  }

  // Lift the end of a two-bone chain by `lift` (model units, straight up); its end bone keeps its angle.
  function solveChain(C, lift) {
    ikPos(C.c, ik.W);
    const tg = ik.W.clone();
    tg.y += lift;
    solveChainTarget(C, tg, 0);
  }

  // True zero-slip 4-beat quadruped walk IK:
  //  - Stance [0..duty]: linear backward sweep matching exact ground speed (zero skating!)
  //  - Swing  (duty..1]: quintic ease forward + clean arched paw lift & soft paw curl!
  const smoother = x => { x = clamp(x, 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); };
  function walkLegIK(walkAmp, phaseVal, scaleNow) {
    if (walkAmp <= 0.005 || !ikLegs.length) return;
    dragonScene.updateMatrixWorld(true);
    ik.inv.copy(dragonScene.matrixWorld).invert();
    const duty = 0.68;
    const modelStride = (strideWorld / Math.max(0.25, scaleNow)) * duty;
    for (const L of ikLegs) {
      const off = PAW_OFFSETS[L.id] ?? 0;
      const s = (((phaseVal - off) % 1) + 1) % 1;
      const isFront = L.id === 'LF' || L.id === 'RF';
      const sg = (L.id === 'LF' || L.id === 'LH') ? 1 : -1;
      for (const C of L.chains) {
        const halfSpan = Math.min(modelStride * 0.5, C.legLen * 0.34) * walkAmp;
        const liftMax = Math.min(C.legLen * 0.24, isFront ? 0.056 : 0.048) * walkAmp;
        let dz = 0, dy = 0, dx = 0, pawTilt = 0;
        if (s < duty) {
          // Grounded stance: exact constant linear backward travel -> paw sticks to moss!
          const p = s / duty;
          dz = lerp(halfSpan, -halfSpan, p);
          dy = 0;
          dx = 0;
          // Slight heel-off lift right at end of push-off (p > 0.85)
          pawTilt = smooth((p - 0.82) / 0.18) * 10 * DEG * walkAmp;
        } else {
          // Arched swing: clean elbow/knee bend lifting paw above flowers & planting decisively!
          const u = (s - duty) / (1 - duty);
          dz = lerp(-halfSpan, halfSpan, smoother(u));
          dy = liftMax * Math.pow(Math.sin(Math.PI * u), 1.3);
          dx = sg * 0.012 * Math.sin(Math.PI * u) * walkAmp; // slight natural outward clearance
          pawTilt = 16 * DEG * Math.sin(Math.PI * u) * walkAmp;
        }
        const tg = C.restW.clone();
        tg.x += dx;
        tg.y = C.floorY + dy;
        tg.z += dz;
        solveChainTarget(C, tg, pawTilt);
      }
    }
  }
  function soleSink(L, drop) {
    if (!L.skin) { const C = L.chains[0]; return C.floorY - drop - ikPos(C.c, ik.W).y; }
    let lo = Infinity;
    for (const i of L.sole) lo = Math.min(lo, L.skin.getVertexPosition(i, ik.v).applyMatrix4(L.skin.matrixWorld).applyMatrix4(ik.inv).y);
    return L.floorSole - drop - lo;
  }
  // `height` (world units, as the game passes it) is how far the dragon is above the floor: the floor sits that much
  // lower in model space, so paws in the air are left alone.
  function groundIK(weight, height) {
    if (weight <= 0.001 || !ikLegs.length) return;
    dragonScene.updateMatrixWorld(true);
    ik.inv.copy(dragonScene.matrixWorld).invert();
    const drop = Math.max(0, height) / Math.max(1e-6, dragonScene.matrixWorld.getMaxScaleOnAxis());
    for (const L of ikLegs) {
      // two passes: skin weights spread over several bones, so one lift does not move the sole by exactly as much
      for (let pass = 0; pass < 2; pass++) {
        const sink = soleSink(L, drop);
        if (sink <= 2e-4) break;
        for (const C of L.chains) solveChain(C, sink * weight);
        if (sink < 0.004) break;   // a small lift lands close enough in one pass (saves skinning the sole again)
      }
    }
  }

  const rootRec = root ? records.get(root) : null;
  const curRootOff = [0, 0, 0];
  const velRootOff = [0, 0, 0];
  const tgtRootOff = [0, 0, 0];

  function clearTargets() {
    for (const r of records.values()) {
      r.tgt[0] = 0; r.tgt[1] = 0; r.tgt[2] = 0;
    }
    tgtRootOff[0] = 0; tgtRootOff[1] = 0; tgtRootOff[2] = 0;
  }

  function addDeg(bone, x = 0, y = 0, z = 0) {
    if (!bone) return;
    const r = records.get(bone);
    if (!r) return;
    r.tgt[0] += x;
    r.tgt[1] += y;
    r.tgt[2] += z;
  }

  function kickVel(bone, vx = 0, vy = 0, vz = 0) {
    if (!bone) return;
    const r = records.get(bone);
    if (!r) return;
    r.vel[0] += vx;
    r.vel[1] += vy;
    r.vel[2] += vz;
  }

  // Persistent animation & micro-behavior state
  let clock = 0;
  let gaitPhase = 0;
  let prevGaitPhase = 0;
  let flapPhase = -1.4;
  let smoothSpeed = 0;
  let smoothTurn = 0;
  let prevTurnRate = 0;
  let lastHeight = 0;
  let verticalVel = 0;
  let prevVerticalVel = 0;
  let prevPhase = 'idle';

  // Living idle micro-behaviors: wingStretch | sniff | yawn | skyScan | shake | checkWing | deepSigh
  let microType = null;
  let microAge = 0;
  let microDur = 0;
  let nextMicroAt = 3.0;
  let microDustDone = false;
  let microCycleIdx = 0;
  const MICRO_ORDER = ['wingStretch', 'sniff', 'yawn', 'skyScan', 'shake', 'checkWing', 'deepSigh'];
  const MICRO_DUR = { shake: 1.55, sniff: 2.1, skyScan: 2.6, checkWing: 2.2, deepSigh: 2.5, yawn: 2.6, wingStretch: 3.0 };

  // Idle weight shifts: the body rolls slowly from one side to the other and settles there for a while.
  let shiftTarget = 0, shiftCur = 0, nextShiftAt = 1.6;
  // Baby character timers (head tilts and wing flutters).
  let tiltT = 0, tilt = 0, nextTilt = 3, flutterT = 9, nextFlutter = 4;

  let qaHook = null;   // tuning aid: extra bone targets added on top of everything (null in the game)
  let idleGazeTimer = 2.4;
  let gazeTargetYaw = 0;
  let gazeTargetPitch = 0;
  let gazeYaw = 0;
  let gazePitch = 0;
  let lastJawDeg = 0;
  let lastWingSlip = 0;

  // Heavy quadruped 4-beat lateral sequence: RH -> RF -> LH -> LF
  const PAW_OFFSETS = { RH: 0.00, RF: 0.24, LH: 0.50, LF: 0.74 };
  let strideWorld = 0.88;
  let flapScale = 1.0;
  let playful = 0; // 0 = heavy elder, 0.55 = teen, 1 = bouncy baby
  let bodyCfg = { neck: 1, tuck: 1 };
  const legFlex = { LF: 0, RF: 0, LH: 0, RH: 0 }; // Per-paw terrain compliance flex (0..1)

  function crossedPhase(prevP, curP, threshold) {
    const a = ((prevP - threshold) % 1 + 1) % 1;
    const b = ((curP - threshold) % 1 + 1) % 1;
    return b < a;
  }

  // Smooth C2-continuous front leg gait with clear weight-bearing cushion & high paw clearance
  function applyFrontLeg(leg, cyclePos, amp, turnLean) {
    const phi = (((cyclePos % 1) + 1) % 1) * Math.PI * 2;
    const swing = Math.pow(0.5 - 0.5 * Math.cos(phi - 2.35), 2.1);
    const cushion = Math.pow(Math.max(0, Math.sin(phi - 0.15)), 1.6) * (1 - swing);
    const upperX = -21.0 * Math.cos(phi - 0.16) - 3.6 * Math.sin(2 * phi);
    const midX = 34.0 * swing - 9.0 * cushion;
    const scapX = upperX * 0.22;
    // The paw stays flat on the ground while it carries weight (no claws digging in) and curls only in the air:
    // during stance the foot cancels the pitch of everything above it.
    const footX = -(upperX + scapX + midX) * (1 - swing) - 6.0 * swing;
    const upperZ = leg.sg * (3.2 * Math.sin(phi) - 4.4 * swing + turnLean * 3.8);
    addDeg(leg.scapula, scapX * amp, 0, leg.sg * 2.5 * Math.sin(phi) * amp);
    addDeg(leg.upper, upperX * amp, 0, upperZ * amp);
    addDeg(leg.mid, midX * amp, 0, 0);
    addDeg(leg.foot, footX * amp, 0, 0);
  }

  // Smooth C2-continuous hind leg driving BOTH primary & parallel armor chains in lockstep
  function applyHindLeg(leg, cyclePos, amp, turnLean) {
    const phi = (((cyclePos % 1) + 1) % 1) * Math.PI * 2;
    const swing = Math.pow(0.5 - 0.5 * Math.cos(phi - 2.35), 2.1);
    const push = Math.pow(0.5 + 0.5 * Math.sin(phi - 0.52), 2.0) * (1 - swing);
    const upperX = -18.5 * Math.cos(phi - 0.22) + 5.8 * push;
    const midX = 31.0 * swing - 11.0 * push + 6.5 * Math.max(0, Math.sin(phi)) * (1 - swing);
    const extraX = -18.0 * swing + 14.0 * push - upperX * 0.24;
    // Same for the hind paw: flat while planted, a small curl in the air.
    const lowerX = 12.0 * swing - (upperX + midX + extraX) * (1 - swing) * 0.85;
    const upperZ = leg.sg * (3.0 * Math.sin(phi) - 3.8 * swing - turnLean * 3.2);
    const uX = upperX * amp, mX = midX * amp, eX = extraX * amp, lX = lowerX * amp, uZ = upperZ * amp;
    addDeg(leg.upper, uX, 0, uZ);
    addDeg(leg.mid, mX, 0, 0);
    addDeg(leg.extra, eX, 0, 0);
    addDeg(leg.lower, lX, 0, 0);
    if (leg.toe) addDeg(leg.toe, lX * 0.45, 0, 0);
    addDeg(leg.auxUpper, uX * 0.92, 0, uZ * 0.85);
    addDeg(leg.auxMid, mX * 0.92, 0, 0);
    addDeg(leg.auxExtra, eX * 0.85, 0, 0);
    addDeg(leg.auxLower, lX * 0.8, 0, 0);
  }

  function applyWing(wing, sh, el, wr, fingerScale = 0.78) {
    const sg = wing.sg;
    addDeg(wing.shoulder, sh[0], sg * sh[1], sg * sh[2]);
    addDeg(wing.elbow, el[0], sg * el[1], sg * el[2]);
    addDeg(wing.wrist, wr[0], sg * wr[1], sg * wr[2]);
    for (const f of wing.fingers) {
      const k = f.depth === 1 ? fingerScale : fingerScale * 0.75;
      addDeg(f.bone, wr[0] * k * 0.45, sg * wr[1] * k * 0.55, sg * wr[2] * k);
    }
  }

  function applyLegSquash(amount, frontReach = 0, hindPush = 0) {
    if (amount <= 1e-4 && Math.abs(frontReach) <= 1e-4 && Math.abs(hindPush) <= 1e-4) return;
    for (const leg of [frontL, frontR]) {
      addDeg(leg.upper, -20 * amount + frontReach, 0, leg.sg * 10 * amount);
      addDeg(leg.mid, 42 * amount - frontReach * 0.3, 0, 0);
      addDeg(leg.foot, -22 * amount, 0, 0);
    }
    for (const leg of [hindL, hindR]) {
      const uX = -26 * amount + hindPush;
      const mX = 48 * amount - hindPush * 0.45;
      const eX = -24 * amount + hindPush * 0.5;
      const lX = 9 * amount + hindPush * 0.35;
      const uZ = leg.sg * 8 * amount;
      addDeg(leg.upper, uX, 0, uZ);
      addDeg(leg.mid, mX, 0, 0);
      addDeg(leg.extra, eX, 0, 0);
      addDeg(leg.lower, lX, 0, 0);
      addDeg(leg.auxUpper, uX * 0.9, 0, uZ * 0.85);
      addDeg(leg.auxMid, mX * 0.9, 0, 0);
      addDeg(leg.auxExtra, eX * 0.85, 0, 0);
      addDeg(leg.auxLower, lX * 0.8, 0, 0);
    }
  }

  /**
   * Aerodynamic flight leg tuck:
   *  - tuck = 1: front & hind legs fold tightly BACK & UP against belly/tail (zero dangling paws!)
   *  - reach = 1: legs unfold & reach downward/forward with splayed claws to meet the ground on landing
   */
  function applyFlightLegs(tuck, reach = 0, airBob = 0) {
    const t = clamp(tuck * (bodyCfg.tuck ?? 1) * (1 - reach * 0.92), 0, 1);
    const r = clamp(reach, 0, 1);
    // Front legs: scapula + upper arm sweep sharply back & inward; forearm folds flat up along ribs!
    for (const leg of [frontL, frontR]) {
      addDeg(leg.scapula, 16 * t - 4 * r, 0, leg.sg * (-8 * t));
      addDeg(leg.upper, 66 * t - 16 * r + 3.5 * airBob * t, leg.sg * (-10 * t), leg.sg * (-15 * t + 4 * r));
      addDeg(leg.mid, 46 * t + 10 * r - 4.0 * airBob * t, 0, 0);
      addDeg(leg.foot, 38 * t + 12 * r, 0, 0);
    }
    // Hind legs: thigh sweeps horizontal back along hips, shin & claws streamline sleekly under tail!
    for (const leg of [hindL, hindR]) {
      const uX = 72 * t - 16 * r + 4.0 * airBob * t;
      const mX = 28 * t + 8 * r - 3.5 * airBob * t;
      const eX = -16 * t + 8 * r;
      const lX = (44 * t + 10 * r) * (weakHindFoot ? 0.72 : 1.0);
      const uZ = leg.sg * (-12 * t + 3 * r);
      addDeg(leg.upper, uX, 0, uZ);
      addDeg(leg.mid, mX, 0, 0);
      addDeg(leg.extra, eX, 0, 0);
      addDeg(leg.lower, lX, 0, 0);
      if (leg.toe) addDeg(leg.toe, lX * 0.55, 0, 0);
      // Lockstep parallel hind armor/muscle chain (95% so zero mesh lag!)
      addDeg(leg.auxUpper, uX * 0.95, 0, uZ * 0.90);
      addDeg(leg.auxMid, mX * 0.95, 0, 0);
      addDeg(leg.auxExtra, eX * 0.90, 0, 0);
      addDeg(leg.auxLower, lX * 0.85, 0, 0);
    }
  }

  function update(dt, state) {
    const {
      phase = 'idle',
      age = 0,
      limit = 1,
      u = 0,
      stepDist = 0,
      turnRate = 0,
      height = 0,
      wingSlip = 0,
      voiceSignal = null,
      aimYaw = 0,
      aimPitch = 0,
      lookYaw = 0,      // Live camera/finger look-at yaw in rad (+ = dragon's left)
      lookPitch = 0,    // Live camera/finger look-at pitch in rad (+ = look up)
      lookWeight = 0,   // 0..1 strength of player awareness tracking
      bank = 0,         // Aerial curved gliding bank angle (rad)
      dive = 0,         // 0..1 falcon power-dive tuck (wings fold back into aerodynamic dart!)
      diveRoar = 0,     // 0..1 explosive pull-out wing snap & sky roar!
      fireIntensity = 0,
      onFootstep = null,
      onShakeDust = null
    } = state;

    clock += dt;
    lastWingSlip = wingSlip;

    // Phase-transition inertial impulses (heavy thump on landing, whip on sudden roar/fire!)
    if (phase !== prevPhase) {
      if (phase === 'recover') {
        velRootOff[1] -= 0.72; // Heavy impact drop velocity -> spring bounces naturally!
        kickVel(torso, 110, 0, 0);
        kickVel(chest, 95, 0, 0);
        kickVel(head, 140, 0, 0);
        tail.forEach((b, i) => kickVel(b, -95 * (1 + i * 0.3), 0, 0));
        kickVel(wingL.wrist, 0, 0, -160);
        kickVel(wingR.wrist, 0, 0, 120);
      } else if (phase === 'angry' || phase === 'fire') {
        // Quick coiled anticipation kick backward before exploding forward!
        kickVel(chest, 65, 0, 0);
        kickVel(neckLow, 75, 0, 0);
      } else if (phase === 'idle' && (prevPhase === 'walk' || prevPhase === 'seek')) {
        // Momentum carry-through when halting a heavy walk!
        velRootOff[2] += 0.14;
        kickVel(chest, 32, 0, 0);
        tail.forEach((b, i) => kickVel(b, 0, (i % 2 ? 1 : -1) * 35, 0));
      }
      if (phase !== 'idle') microType = null;
      prevPhase = phase;
    }

    // Track linear & angular acceleration to inject genuine physical inertia into tail & wings!
    const rawVy = dt > 1e-4 ? (height - lastHeight) / dt : 0;
    lastHeight = height;
    prevVerticalVel = verticalVel;
    verticalVel += (clamp(rawVy, -4.5, 4.5) - verticalVel) * (1 - Math.exp(-dt * 8));
    const vertAccel = dt > 1e-4 ? clamp((verticalVel - prevVerticalVel) / dt, -18, 18) : 0;
    const turnAccel = dt > 1e-4 ? clamp((turnRate - prevTurnRate) / dt, -10, 10) : 0;
    prevTurnRate = turnRate;

    if (Math.abs(turnAccel) > 0.35 && phase !== 'sleep') {
      tail.forEach((b, i) => {
        const w = (i + 1) / tail.length;
        kickVel(b, 0, -turnAccel * 14 * w * dt * 20, 0);
      });
    }
    if (Math.abs(vertAccel) > 0.8 && phase !== 'sleep') {
      tail.forEach((b, i) => {
        const w = (i + 1) / tail.length;
        kickVel(b, -vertAccel * 7.5 * w * dt * 20, 0, 0);
      });
    }

    const normTurn = clamp(turnRate / 1.35, -1, 1);
    smoothTurn += (normTurn - smoothTurn) * (1 - Math.exp(-dt * 6.5));

    const isWalking = phase === 'walk' || phase === 'seek';
    const rawSpeed = isWalking ? clamp(stepDist / Math.max(1e-4, dt * 0.48), 0, 1.45) : 0;
    const targetMoveAmp = isWalking ? clamp(rawSpeed + Math.abs(normTurn) * 0.35, 0.2, 1.15) : clamp(Math.abs(turnRate) * 0.35, 0, 0.45);
    smoothSpeed += (targetMoveAmp - smoothSpeed) * (1 - Math.exp(-dt * 7.5));

    prevGaitPhase = gaitPhase;
    if (isWalking) {
      gaitPhase = (gaitPhase + stepDist / Math.max(0.08, strideWorld) + Math.abs(turnRate) * 0.14 * dt) % 1;
    } else if (Math.abs(turnRate) > 0.15) {
      gaitPhase = (gaitPhase + Math.abs(turnRate) * 0.18 * dt) % 1;
    }

    if (isWalking && onFootstep && stepDist > 1e-5) {
      for (const [pawId, off] of Object.entries(PAW_OFFSETS)) {
        if (crossedPhase(prevGaitPhase, gaitPhase, off)) {
          const isFront = pawId === 'LF' || pawId === 'RF';
          const pawBone = pawId === 'LF' ? frontL.foot : pawId === 'RF' ? frontR.foot : pawId === 'LH' ? hindL.lower : hindR.lower;
          const wp = new T.Vector3();
          if (pawBone) pawBone.getWorldPosition(wp);
          // Subtle weighty paw-plant thud into chest spring (restrained so body doesn't jerk!)
          velRootOff[1] -= isFront ? 0.045 : 0.03;
          kickVel(torso, isFront ? 6 : -4, 0, (pawId.startsWith('L') ? -1 : 1) * 5);
          onFootstep(pawId, isFront, wp);
        }
      }
    }

    // Autonomous living idle micro-behaviors (shake, sniff, skyScan, checkWing, deepSigh)
    if (phase === 'idle') {
      if (microType) {
        microAge += dt;
        if (microAge >= microDur) {
          microType = null;
          nextMicroAt = clock + 3.4 + Math.random() * 3.0;
        }
      } else if (clock >= nextMicroAt) {
        microType = MICRO_ORDER[microCycleIdx % MICRO_ORDER.length];
        microCycleIdx++;
        microAge = 0;
        microDustDone = false;
        microDur = MICRO_DUR[microType] / (1 + 0.35 * playful);
      }
    }

    // Subtle organic idle glances (blended with real-time camera/finger look-at!)
    idleGazeTimer -= dt;
    if (idleGazeTimer <= 0) {
      idleGazeTimer = 1.6 + Math.random() * 2.6;
      if (Math.random() < 0.75) {
        // look somewhere else: mostly to the other side, so the head really travels
        const side = gazeTargetYaw > 4 ? -1 : gazeTargetYaw < -4 ? 1 : (Math.random() < 0.5 ? -1 : 1);
        gazeTargetYaw = side * (12 + Math.random() * 20);
        gazeTargetPitch = (Math.random() * 2 - 1) * 9 - 2;
      } else {
        gazeTargetYaw = 0;
        gazeTargetPitch = 0;
      }
    }
    const useGaze = phase === 'idle' ? 1 : 0;
    const gazeRate = useGaze ? 6.5 + 4 * playful : 6.0;
    gazeYaw += (gazeTargetYaw * useGaze - gazeYaw) * (1 - Math.exp(-dt * gazeRate));
    gazePitch += (gazeTargetPitch * useGaze - gazePitch) * (1 - Math.exp(-dt * gazeRate));

    // Weight shifts while standing: every few seconds he leans onto the other side and stays there.
    if (phase === 'idle') {
      if (clock >= nextShiftAt) {
        nextShiftAt = clock + 2.4 + Math.random() * 3.0;
        shiftTarget = (shiftTarget > 0 ? -1 : 1) * (0.6 + Math.random() * 0.4);
      }
    } else shiftTarget = 0;
    shiftCur += (shiftTarget - shiftCur) * (1 - Math.exp(-dt * (1.7 + 1.5 * playful)));

    clearTargets();

    const breathFreq = (phase === 'sleep' ? 1.15 : (phase === 'recover' ? 3.2 : 1.72)) * (1 + 0.6 * playful);
    const breath = Math.sin(clock * breathFreq);
    const breathAmp = phase === 'sleep' ? 1.55 : (phase === 'recover' ? 1.75 : 1.0);
    const isAirborne = phase === 'takeoff' || phase === 'fly' || phase === 'fall' || phase === 'land';

    // Base breathing & grounded wing stance
    if (!isAirborne && phase !== 'dig' && phase !== 'sleep') {
      tgtRootOff[1] += 0.0065 * breath * breathAmp;
      addDeg(torso, -2.0 * breath * breathAmp, 0, 0);
      addDeg(chest, 2.4 * breath * breathAmp, 0, 0);
      addDeg(neckLow, -1.5 * breath * breathAmp, 0, 0);
      addDeg(head, 1.6 * breath * breathAmp, 0, 0);
      applyWing(wingL,
        [2, -6, -9 + 3.8 * breath * breathAmp],
        [0, -4, 11 + 2.4 * breath],
        [0, -3, 13 + 1.8 * breath]
      );
      applyWing(wingR,
        [5, -15, -20 + 2.0 * breath * breathAmp],
        [3, -11, 17 + 1.4 * breath],
        [0, -7, 19 + 1.2 * breath]
      );
    }

    // Weight shift: hips and shoulders roll onto one side, the neck and head stay level (the ground IK bends
    // the loaded legs), the tail swings out the other way to balance.
    if (Math.abs(shiftCur) > 0.002 && !isAirborne && phase !== 'sleep' && phase !== 'dig') {
      const sh = shiftCur;
      addDeg(spineLow, 0, 2.5 * sh, 3.4 * sh);
      addDeg(torso, 0, -1.2 * sh, 2.6 * sh);
      addDeg(chest, 0, -1.6 * sh, 2.2 * sh);
      addDeg(neckLow, 0, 2.0 * sh, -3.0 * sh);
      addDeg(neckHigh, 0, 1.5 * sh, -2.6 * sh);
      addDeg(head, 0, 2.5 * sh, -2.4 * sh);
      for (let i = 0; i < tail.length; i++) addDeg(tail[i], 0, -5.5 * sh * (i + 1) / tail.length, 0);
    }

    // Idle tail sway + 7 rich living micro-behaviors!
    let microJaw = 0;
    if (phase === 'idle' || phase === 'grumble' || phase === 'purr') {
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        const wave = Math.sin(clock * 1.25 - i * 0.65);
        const flick = Math.pow(Math.max(0, Math.sin(clock * 0.42)), 7) * Math.sin(clock * 6.0 - i * 0.85);
        addDeg(tail[i], -2.4 * w * Math.cos(clock * 1.25 - i * 0.55), (6.5 + 7.5 * w) * wave + 11.0 * w * flick, 0);
      }

      if (phase === 'idle' && microType) {
        const mu = clamp(microAge / Math.max(0.01, microDur), 0, 1);
        const env = windowBell(mu, 0.0, 0.16, 0.78, 1.0);

        if (microType === 'shake') {
          // Progressive full-body wet-dog shake from head -> chest -> hips -> tail!
          const sHead = Math.sin(microAge * 26) * windowBell(mu, 0.04, 0.16, 0.62, 0.82);
          const sChest = Math.sin(microAge * 26 - 0.7) * windowBell(mu, 0.10, 0.24, 0.70, 0.90);
          const sHip = Math.sin(microAge * 26 - 1.4) * windowBell(mu, 0.18, 0.34, 0.76, 0.95);
          tgtRootOff[1] += -0.014 * env;
          applyLegSquash(0.14 * env);
          addDeg(head, 5 * env, 22 * sHead, 20 * sHead);
          addDeg(neckHigh, 4 * env, 16 * sHead, 14 * sHead);
          addDeg(chest, 3 * env, 12 * sChest, 14 * sChest);
          addDeg(torso, 0, 10 * sChest, 11 * sChest);
          addDeg(spineLow, 0, 8 * sHip, 9 * sHip);
          applyWing(wingL, [0, 8 * env, -18 * Math.abs(sChest)], [0, 0, -14 * sChest], [0, 0, -18 * sChest], 0.85);
          applyWing(wingR, [0, -6 * env, -10 * Math.abs(sChest)], [0, 0, 12 * sChest], [0, 0, 14 * sChest], 0.65);
          for (let i = 0; i < tail.length; i++) {
            addDeg(tail[i], 0, 18 * ((i + 1) / tail.length) * Math.sin(microAge * 22 - i * 0.8) * env, 0);
          }
          if (!microDustDone && mu > 0.25) {
            microDustDone = true;
            onShakeDust?.();
          }
        } else if (microType === 'sniff') {
          // Nose up into the wind, four quick sniffs, then a curious tilt toward the smell
          const sn = Math.pow(Math.max(0, Math.sin(mu * Math.PI * 8)), 2.2) * windowBell(mu, 0.12, 0.2, 0.62, 0.72);
          const turn = smooth((mu - 0.55) / 0.15) * env;
          addDeg(chest, -4 * env, 4 * turn, 0);
          addDeg(neckLow, -13 * env - 3 * sn, 7 * env + 8 * turn, 0);
          addDeg(neckHigh, -10 * env - 4 * sn, 5 * env + 8 * turn, 0);
          addDeg(head, -18 * env - 7 * sn, 6 * env + 10 * turn, 14 * turn);
          microJaw = 4.5 * sn;
        } else if (microType === 'skyScan') {
          // Looks up and follows something far away across the sky, head tilted
          const sweep = Math.sin(mu * Math.PI * 1.4 - 0.3) * env;
          addDeg(chest, -5 * env, 5 * sweep, 0);
          addDeg(neckLow, -12 * env, 15 * sweep, 0);
          addDeg(neckHigh, -12 * env, 17 * sweep, 5 * sweep);
          addDeg(head, -20 * env, 22 * sweep, 16 * sweep);
        } else if (microType === 'yawn') {
          // A big slow yawn: head up, mouth wide open with a tremble, chest swells, then a smack and a little head shake
          const open = windowBell(mu, 0.10, 0.42, 0.62, 0.80);
          const smack = windowBell(mu, 0.78, 0.84, 0.9, 1.0) * Math.sin(microAge * 19);
          addDeg(chest, -6 * open, 0, 0);
          addDeg(torso, -3 * open, 0, 0);
          addDeg(neckLow, -12 * open + 4 * smack, 0, 0);
          addDeg(neckHigh, -10 * open, 0, 0);
          addDeg(head, -16 * open, 6 * smack, 8 * open + 5 * smack);
          applyWing(wingL, [0, 4 * open, -10 * open], [0, 0, -6 * open], [0, 0, -8 * open], 0.7);
          applyWing(wingR, [0, 3 * open, -6 * open], [0, 0, -4 * open], [0, 0, -5 * open], 0.6);
          microJaw = 36 * open + 2.5 * open * Math.sin(microAge * 30);
        } else if (microType === 'wingStretch') {
          // Unfolds the wings wide, stretches them up with a tremble, folds them back with a snap.
          // The elder's right wing is the hurt one: it opens only halfway and flinches; the baby stretches both.
          const inj = 1 - playful;
          const spread = windowBell(mu, 0.04, 0.32, 0.70, 0.90);
          const shiver = Math.sin(microAge * 23) * windowBell(mu, 0.3, 0.38, 0.62, 0.7);
          const flinch = windowBell(mu, 0.38, 0.44, 0.48, 0.6) * inj;
          const look = windowBell(mu, 0.08, 0.3, 0.5, 0.66);
          addDeg(spineLow, 3 * spread, 0, 0);
          addDeg(chest, -7 * spread, 0, 0);
          addDeg(neckLow, -6 * spread, 10 * look, 0);
          addDeg(neckHigh, -4 * spread, 10 * look, 0);
          addDeg(head, -6 * spread, 14 * look - 16 * flinch, 6 * look);
          const out = windowBell(mu, 0.30, 0.46, 0.62, 0.78);    // after reaching up, the wings swing out wide
          applyWing(wingL, [0, 4 * spread, 6 * spread - 28 * out], [0, 0, 34 * spread + 3 * shiver], [0, 0, 42 * spread + 5 * shiver], 0.9);
          const r = spread * (1 - 0.5 * inj) * (1 - 0.7 * flinch), ro = out * (1 - 0.5 * inj);
          applyWing(wingR, [0, 4 * r, 6 * r - 28 * ro], [0, 0, 34 * r + 2 * shiver], [0, 0, 42 * r + 4 * shiver], 0.85);
          for (let i = 0; i < tail.length; i++) addDeg(tail[i], -8 * spread * (i + 1) / tail.length, 0, 0);
          microJaw = 6 * flinch;
        } else if (microType === 'checkWing') {
          // Looks back over right shoulder at his hurt right wing, twinges gently & settles
          const tw = Math.sin(microAge * 18) * windowBell(mu, 0.25, 0.35, 0.55, 0.72);
          addDeg(torso, 0, -6 * env, 3 * env);
          addDeg(neckLow, 4 * env, -14 * env, 0);
          addDeg(neckHigh, 4 * env, -18 * env, -5 * env);
          addDeg(head, 6 * env, -22 * env, -8 * env);
          applyWing(wingR, [6 * env, -8 * env, 10 * env + 7 * tw], [4 * env, -6 * env, 12 * env + 9 * tw], [0, 0, 10 * tw], 0.7);
        } else if (microType === 'deepSigh') {
          // Big warm deep breath inhale -> slow relaxed chest drop exhale
          const inhale = windowBell(mu, 0.0, 0.35, 0.38, 0.58);
          const exhale = windowBell(mu, 0.45, 0.65, 0.85, 1.0);
          tgtRootOff[1] += 0.018 * inhale - 0.014 * exhale;
          addDeg(chest, -6 * inhale + 5 * exhale, 0, 0);
          addDeg(torso, -5 * inhale + 4 * exhale, 0, 0);
          addDeg(neckLow, -5 * inhale + 7 * exhale, 0, 0);
          addDeg(head, -4 * inhale + 8 * exhale, 0, 0);
          applyWing(wingL, [0, 4 * inhale, 10 * inhale - 6 * exhale], [0, 0, 8 * inhale], [0, 0, 8 * inhale], 0.65);
          microJaw = 6.5 * exhale;
        }
      }
    }

    // =========================================================================
    // 1. DIGNIFIED, HEAVY QUADRUPED WALK (TRUE COUNTER-ROTATION + ZERO-SLIP IK!)
    // =========================================================================
    let activeWalkAmp = 0;
    if (isWalking || smoothSpeed > 0.02) {
      const walkW = isWalking ? smooth(clamp(smoothSpeed, 0.14, 1.0)) : smoothSpeed * 0.6;
      activeWalkAmp = walkW;
      const theta = gaitPhase * Math.PI * 2;
      // Subtle scapula shift only — full 3D foot trajectories are solved cleanly by walkLegIK() below!
      addDeg(frontL.scapula, -4.5 * Math.cos((gaitPhase - PAW_OFFSETS.LF) * Math.PI * 2) * walkW, 0, 0);
      addDeg(frontR.scapula, -4.5 * Math.cos((gaitPhase - PAW_OFFSETS.RF) * Math.PI * 2) * walkW, 0, 0);

      // Grounded, realistic quadruped weight transfer (NOT drunken duck waddling!):
      // Pelvis and shoulders COUNTER-ROTATE in opposite phases so the heavy ribcage stays authoritative!
      const heave = -Math.cos(2 * theta - 0.55);
      const sway = Math.sin(theta - 0.78);
      const hipRoll = Math.sin(theta + 0.25);
      const shRoll = Math.sin(theta - 1.35);

      tgtRootOff[0] += 0.011 * sway * walkW;                     // Subtle realistic weight transfer over planted paws
      tgtRootOff[1] += (0.009 * heave - 0.007) * walkW;          // Calm, weighty stride heave (no pogo bounce!)
      tgtRootOff[2] += 0.005 * Math.sin(2 * theta - 0.9) * walkW;

      // Pelvis swings modestly; torso COUNTER-ROTATES so chest stays composed & powerful!
      addDeg(spineLow, 2.0 * heave * walkW, 5.2 * Math.sin(theta) * walkW, 3.4 * hipRoll * walkW);
      addDeg(torso,   -1.8 * heave * walkW, -6.4 * Math.sin(theta - 0.25) * walkW, -3.8 * shRoll * walkW);
      addDeg(chest,    1.4 * heave * walkW, 2.2 * Math.sin(theta - 0.65) * walkW, -1.6 * shRoll * walkW);

      // Head stays rock-steady & focused forward like a stalking predator!
      addDeg(neckLow,  2.2 * heave * walkW, -1.6 * sway * walkW, 0.8 * shRoll * walkW);
      addDeg(neckHigh, -1.8 * heave * walkW, -1.2 * sway * walkW, 0.8 * shRoll * walkW);
      addDeg(head,     -1.2 * heave * walkW + 1.8 * walkW, 1.8 * sway * walkW, 0.8 * sway * walkW);

      // Heavy settled wing carriage with gentle double-beat bounce
      const wBob = Math.sin(2 * theta - 1.2);
      applyWing(wingL, [0, -2.5 * walkW, -5.2 * wBob * walkW], [0, 0, -4.5 * wBob * walkW], [0, 0, -6.0 * wBob * walkW], 0.72);
      applyWing(wingR, [1.8 * walkW, -3.5 * walkW, -3.2 * wBob * walkW], [0, 0, -2.8 * wBob * walkW], [0, 0, -3.5 * wBob * walkW], 0.55);

      // Smooth heavy S-wave counterbalance tail
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], 2.0 * w * Math.sin(2 * theta - i * 0.55) * walkW, (6.5 + 6.5 * w) * Math.sin(theta - 0.45 - i * 0.62) * walkW, 0);
      }
    }

    // Mass-aware body banking & head lead during turns
    if (Math.abs(smoothTurn) > 0.02 && !isAirborne && phase !== 'sleep') {
      const t = smoothTurn;
      addDeg(torso, 0, 9.5 * t, -6.0 * t);
      addDeg(chest, 0, 10.5 * t, -4.5 * t);
      addDeg(neckLow, 0, 11.5 * t, 0);
      addDeg(neckHigh, 0, 12.5 * t, 0);
      addDeg(head, 0, 16.0 * t, 6.5 * t);
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], 0, -15.5 * t * w, 0);
      }
    }

    // =========================================================================
    // 2. MAJESTIC FLUID FLIGHT WITH ANTICIPATION, SPRING WING-LAG & IMPACT
    // =========================================================================
    if (phase === 'takeoff') {
      const crouch = windowBell(u, 0.0, 0.24, 0.34, 0.52);
      const launch = smooth((u - 0.32) / 0.30);
      const airborne = smooth((u - 0.36) / 0.42); // Legs tuck cleanly up as soon as paws leave the moss!
      const pushBurst = windowBell(u, 0.28, 0.42, 0.50, 0.66);

      if (u < 0.36) {
        flapPhase = lerp(-1.25, -1.60, u / 0.36);
      } else {
        flapPhase = -1.60 + ((u - 0.36) / 0.64) * Math.PI * 1.65;
      }

      tgtRootOff[1] += -0.048 * crouch + 0.032 * pushBurst + 0.035 * airborne;
      tgtRootOff[2] += -0.024 * crouch + 0.034 * launch;

      applyLegSquash(0.75 * crouch, 0, 36 * pushBurst);
      applyFlightLegs(airborne, 0, Math.sin(flapPhase));

      addDeg(spineLow, 14 * crouch - 10 * airborne, 0, 0);
      addDeg(torso, 16 * crouch - 13 * airborne, 0, 0);
      addDeg(chest, 10 * crouch - 10 * airborne, 0, 0);
      addDeg(neckLow, 14 * crouch - 16 * airborne, 0, 0);
      addDeg(neckHigh, -12 * crouch - 9 * airborne, 0, 0);
      addDeg(head, -20 * crouch + 6 * airborne, 0, 0);

      const spread = smooth((u - 0.18) / 0.42);
      const down = Math.sin(flapPhase) + 0.24 * Math.sin(2 * flapPhase);
      const eLag = Math.sin(flapPhase - 0.52);
      const wLag = Math.sin(flapPhase - 1.02);

      applyWing(wingL,
        [12 * down * airborne, 16 * spread - 9 * down * airborne, 18 * crouch - spread * (50 + 38 * down)],
        [5 * spread, 12 * spread, 26 * crouch + spread * (-8 + 26 * eLag)],
        [0, 7 * spread, 24 * crouch + spread * (-12 + 34 * wLag)],
        0.88
      );
      const rSp = smooth((u - 0.24) / 0.44);
      applyWing(wingR,
        [9 * down * airborne, 12 * rSp - 7 * down * airborne, 14 * crouch - rSp * (44 + 32 * down)],
        [4 * rSp, 9 * rSp, 20 * crouch + rSp * (-6 + 22 * eLag)],
        [0, 5 * rSp, 18 * crouch + rSp * (-10 + 26 * wLag)],
        0.72
      );

      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], -16 * crouch - (11 + 19 * w) * airborne * clamp(verticalVel * 0.4, -0.5, 1.3), 7.0 * w * Math.sin(flapPhase - i * 0.5), 0);
      }
    }

    if (phase === 'fly') {
      const d = clamp(dive, 0, 1);
      const pr = clamp(diveRoar, 0, 1);
      const flapAmp = 1 - 0.88 * d;
      const flapRate = (5.15 + 1.85 * wingSlip + 1.4 * pr) * flapScale;
      flapPhase += dt * flapRate;

      const sL = (Math.sin(flapPhase) + 0.24 * Math.sin(2 * flapPhase)) * flapAmp;
      const eL = Math.sin(flapPhase - 0.55) * flapAmp;
      const wL = Math.sin(flapPhase - 1.08) * flapAmp;
      const flutter = Math.sin(clock * 31.0) * d;
      const bankDeg = clamp(bank / DEG, -36, 36);

      const bodyBob = Math.sin(flapPhase - 0.35) * flapAmp;
      tgtRootOff[1] += 0.038 + 0.032 * bodyBob - 0.025 * d + 0.026 * pr;
      tgtRootOff[2] += 0.036 * d;

      applyFlightLegs(1.0 + 0.12 * d, 0, bodyBob);

      const strain = wingSlip;
      addDeg(spineLow, (-6 + 5.0 * bodyBob) * (1 - d) + 5 * d - 8 * pr, -bankDeg * 0.22, -7 * strain);
      addDeg(torso, (-9 - 6.0 * bodyBob) * (1 - d) + 6 * d - 12 * pr, 8 * strain - bankDeg * 0.28, -9 * strain);
      addDeg(chest, (-6 - 4.5 * bodyBob) * (1 - d) + 4 * d - 10 * pr, 9 * strain - bankDeg * 0.22, -7 * strain);
      addDeg(neckLow, (9 - 5.5 * bodyBob - 5 * strain) * (1 - d) + 12 * d - 14 * pr, 11 * strain - bankDeg * 0.35, 0);
      addDeg(neckHigh, (-8 + 4.0 * bodyBob) * (1 - d) - 10 * d + 6 * pr, 9 * strain - bankDeg * 0.35, -6 * strain);
      addDeg(head, (-7 + 3.5 * bodyBob - 4 * strain) * (1 - d) - 12 * d + 18 * pr, 14 * strain - bankDeg * 0.45, -7 * strain + bankDeg * 0.25);

      const panic = 1 + 0.24 * strain;
      const flareOut = 16 * pr;
      // Blend smoothly between soaring wide wingbeats and sleek falcon-stoop folded arrowhead wings (zero membrane clip!)
      applyWing(wingL,
        [lerp(13 * sL, -5 + 1.8 * flutter, d) - 8 * pr, lerp(14 - 11 * sL + flareOut, -18, d), lerp(-(54 + 38 * sL * panic) - flareOut, 4 + 2.2 * flutter, d)],
        [lerp(6, -2, d), lerp(12 + 8 * pr, -12, d), lerp(-8 + 30 * eL * panic - 12 * pr, 14 + 2.4 * flutter, d)],
        [0, lerp(7 + 5 * pr, -10, d), lerp(-14 + 36 * wL * panic - 14 * pr, 16 + 3.0 * flutter, d)],
        lerp(0.90, 0.88, d)
      );

      const spasm = strain * Math.sin(clock * 25.0) * 20;
      const rAmp = 1 - 0.70 * strain;
      applyWing(wingR,
        [lerp(11 * sL * rAmp + 11 * strain, -4 + 1.6 * flutter, d) - 6 * pr, lerp(11 * rAmp - 24 * strain + flareOut * 0.8, -16, d), lerp(-(52 - 24 * strain + 35 * sL * rAmp) + spasm - flareOut * 0.8, 4 + 2.0 * flutter, d)],
        [lerp(5 * rAmp, -2, d), lerp(9 * rAmp - 18 * strain + 6 * pr, -11, d), lerp((-8 + 26 * eL * rAmp) + 30 * strain + spasm * 0.85 - 10 * pr, 14 + 2.2 * flutter, d)],
        [0, lerp(6 * rAmp - 15 * strain + 4 * pr, -9, d), lerp((-12 + 32 * wL * rAmp) + 36 * strain + spasm - 12 * pr, 16 + 2.8 * flutter, d)],
        lerp(0.75, 0.84, d)
      );

      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        const pWave = (-7 * w * Math.sin(flapPhase - 0.8 - i * 0.55) - clamp(verticalVel * 4.8, -15, 15) * w) * (1 - 0.75 * d) + 12 * w * pr;
        const yWave = (8.5 + 8.5 * w) * Math.sin(clock * 2.6 - i * 0.65) * (1 - 0.8 * d)
          + 4.5 * w * Math.sin(clock * 24.0 - i * 0.85) * d
          - 12 * strain * w + bankDeg * 0.35 * w;
        addDeg(tail[i], pWave, yWave, 0);
      }
    }

    if (phase === 'land') {
      // High glide keeps legs tucked (0..38%) -> unfold & reach downward (38..70%) -> cushioned touchdown!
      const flare = windowBell(u, 0.14, 0.42, 0.58, 0.78);
      const reach = smooth(clamp((u - 0.36) / 0.34, 0, 1)) * (1 - smooth((u - 0.72) / 0.18));
      const impact = windowBell(u, 0.68, 0.76, 0.82, 0.99);
      flapPhase += dt * (4.6 * flapScale) * (1 - 0.65 * smooth((u - 0.62) / 0.3));
      const brk = Math.sin(flapPhase) * (1 - smooth((u - 0.68) / 0.25));

      tgtRootOff[1] += 0.02 * flare - 0.056 * impact;
      applyFlightLegs(1 - smooth((u - 0.36) / 0.34), reach, brk);
      applyLegSquash(0.72 * impact);

      addDeg(spineLow, -10 * flare + 10 * impact, 0, 0);
      addDeg(torso, -14 * flare + 14 * impact, 0, 0);
      addDeg(chest, -10 * flare + 12 * impact, 0, 0);
      addDeg(neckLow, 8 * flare + 14 * impact, 0, 0);
      addDeg(head, 12 * flare - 12 * impact, 0, 0);

      // Braking wing flare spreading wide forward to catch air before landing!
      const airW = 1 - smooth((u - 0.68) / 0.30);
      applyWing(wingL, [-14 * flare + 8 * brk, 22 * flare, -(52 + 28 * brk) * airW - 10], [4 * airW, 10 * flare, -10 * airW + 14 * (1 - airW)], [0, 6 * flare, -14 * airW + 14 * (1 - airW)], 0.85);
      applyWing(wingR, [-10 * flare + 6 * brk, 16 * flare, -(46 + 22 * brk) * airW - 18], [4 * airW, 8 * flare, -6 * airW + 18 * (1 - airW)], [0, 4 * flare, -10 * airW + 18 * (1 - airW)], 0.72);

      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], 14 * w * flare - 14 * w * impact, 6 * w * Math.sin(clock * 4 - i * 0.5), 0);
      }
    }

    if (phase === 'fall') {
      flapPhase += dt * 7.8;
      const frantic = Math.sin(flapPhase);
      const reach = smooth((u - 0.22) / 0.72);

      tgtRootOff[1] += 0.02 * (1 - u);
      applyFlightLegs(1.0, reach, frantic);

      addDeg(spineLow, 11 * u, -9, -11);
      addDeg(torso, 13 * u, -11, -13);
      addDeg(chest, 7 * u, -9, -9);
      addDeg(neckLow, -11, -11, 7);
      addDeg(neckHigh, -9, -11, 7);
      addDeg(head, -6 + 11 * reach, -13, 9);

      applyWing(wingL,
        [15 * frantic, 15, -(58 + 36 * frantic)],
        [7, 13, -6 + 32 * Math.sin(flapPhase - 0.5)],
        [0, 9, -12 + 36 * Math.sin(flapPhase - 1.0)],
        0.90
      );
      applyWing(wingR,
        [15, -26, -18 + 15 * Math.sin(clock * 28)],
        [11, -24, 36 + 14 * Math.sin(clock * 28)],
        [7, -20, 40],
        0.68
      );

      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], 24 * w, 15 * w * Math.sin(clock * 11 - i * 0.7), 0);
      }
    }

    if (phase === 'recover') {
      const impact = windowBell(u, 0.0, 0.14, 0.22, 0.62);
      const settle = 1 - smooth((u - 0.55) / 0.45);
      tgtRootOff[1] += -0.058 * impact;
      applyLegSquash(0.76 * impact + 0.18 * settle);

      addDeg(spineLow, 12 * impact, 0, -6 * settle);
      addDeg(torso, 16 * impact, 0, -7 * settle);
      addDeg(chest, 14 * impact, 0, -5 * settle);
      addDeg(neckLow, 18 * impact - 6 * settle, 9 * settle, 0);
      addDeg(neckHigh, 12 * impact - 5 * settle, 11 * settle, 0);
      addDeg(head, -16 * impact + 4 * settle, 14 * settle, 5 * settle);

      applyWing(wingL, [5 * impact, -8, -50 * impact - 10], [0, 0, 16 * (1 - impact)], [0, 0, 16 * (1 - impact)], 0.78);
      applyWing(wingR, [11, -24, -16 - 6 * Math.sin(clock * 18) * settle], [9, -20, 30], [7, -15, 32], 0.65);

      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], -18 * w * impact, 9 * w * Math.sin(clock * 3.8 - i * 0.55) * settle, 0);
      }
    }

    // =========================================================================
    // 3. DIGGING, COZY SLEEP, WAKE SHAKE, ROAR ANTICIPATION, EAT & FIRE
    // =========================================================================
    if (phase === 'dig') {
      const digWave = Math.sin(clock * 11.5);
      const digWaveOpp = Math.sin(clock * 11.5 + Math.PI);
      const sink = smooth(u);

      tgtRootOff[1] += -0.058 * (0.4 + 0.6 * sink) + 0.015 * Math.abs(digWave);
      addDeg(spineLow, 15 + 6 * sink, 7 * digWave, 5 * digWave);
      addDeg(torso, 19 + 6 * sink, -8 * digWave, -6 * digWave);
      addDeg(chest, 15, -6 * digWave, 0);
      addDeg(neckLow, 21 * (1 - 0.35 * sink), 7 * digWave, 0);
      addDeg(neckHigh, 15 * (1 - 0.35 * sink), 6 * digWave, 0);
      addDeg(head, 13 + 7 * Math.sin(clock * 11.5), 9 * digWave, 0);

      for (const [leg, w] of [[frontL, digWave], [frontR, digWaveOpp]]) {
        const reach = clamp(-w, 0, 1);
        const scoop = clamp(w, 0, 1);
        addDeg(leg.upper, -40 * reach + 36 * scoop, 0, leg.sg * (12 + 8 * reach));
        addDeg(leg.mid, 26 * reach + 58 * scoop, 0, 0);
        addDeg(leg.foot, 30 * scoop - 14 * reach, 0, 0);
      }
      applyLegSquash(0.55);

      applyWing(wingL, [4 * (1 - sink), -8 * (1 - sink), -10 * (1 - sink)], [2 * (1 - sink), 0, 12 * (1 - sink)], [0, 0, 10 * (1 - sink)], 0.5);
      applyWing(wingR, [4 * (1 - sink), -8 * (1 - sink), -10 * (1 - sink)], [2 * (1 - sink), 0, 12 * (1 - sink)], [0, 0, 10 * (1 - sink)], 0.5);

      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], -12 * w, 14 * w * Math.sin(clock * 6.5 - i * 0.5), 0);
      }
    }

    if (phase === 'sleep') {
      tgtRootOff[1] += -0.04 + 0.015 * breath;
      addDeg(spineLow, 4 + 2.5 * breath, 0, 0);
      addDeg(torso, 5 - 3.5 * breath, 0, 0);
      addDeg(chest, 5 + 3.5 * breath, 0, 0);
      addDeg(neckLow, 8, 4, 0);
      addDeg(neckHigh, 6, 4, 0);
      addDeg(head, 6 + 2.5 * breath, 5, 3);
      applyWing(wingL, [0, 0, 4 * breath], [0, 0, 0], [0, 0, 0], 0.3);
      applyWing(wingR, [0, 0, 4 * breath], [0, 0, 0], [0, 0, 0], 0.3);
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], -6 * w, 6 * w, 0);
      }
    }

    if (phase === 'wake') {
      const rise = smooth(u);
      const shake = windowBell(u, 0.36, 0.50, 0.78, 0.96) * Math.sin(clock * 25.0);
      tgtRootOff[1] += -0.055 * (1 - rise) + 0.025 * Math.sin(Math.PI * u);
      applyLegSquash(0.68 * (1 - rise));
      addDeg(torso, -12 * Math.sin(Math.PI * u), 10 * shake, 12 * shake);
      addDeg(chest, -10 * Math.sin(Math.PI * u), 12 * shake, 14 * shake);
      addDeg(neckLow, -14 * rise, 14 * shake, 9 * shake);
      addDeg(neckHigh, -9 * rise, 16 * shake, 12 * shake);
      addDeg(head, -12 * Math.sin(Math.PI * u), 22 * shake, 18 * shake);
      applyWing(wingL, [4, -10 + 16 * rise, -34 * (1 - rise) - 18 * Math.abs(shake)], [0, 0, 18 * (1 - rise)], [0, 0, 18 * (1 - rise)], 0.78);
      applyWing(wingR, [8, -16 + 8 * rise, -34 * (1 - rise) - 18], [4, -10, 22], [4, -10, 22], 0.65);
    }

    if (phase === 'angry') {
      // Coil (head down and back, wings pulled in) -> rear up and ROAR: wings thrown wide, head thrashing,
      // tail lashing -> drop back down with a shake of the head.
      const inj = 1 - playful;                                // the elder's right wing is the hurt one
      const inhale = windowBell(u, 0.0, 0.16, 0.19, 0.28);
      const roarEnv = windowBell(u, 0.18, 0.27, 0.74, 0.94);
      const recoil = windowBell(u, 0.74, 0.84, 0.90, 1.0);
      const shudder = Math.sin(clock * 26) * roarEnv;
      const thrash = Math.sin(clock * 11) * roarEnv;
      const brr = Math.sin(clock * 17) * recoil;
      tgtRootOff[1] += -0.036 * inhale + 0.024 * roarEnv - 0.016 * recoil;
      tgtRootOff[2] += -0.010 * inhale + 0.008 * roarEnv;
      applyLegSquash(0.34 * inhale + 0.14 * recoil);
      addDeg(spineLow, 6 * inhale - 6 * roarEnv + 4 * recoil, 0, 0);
      addDeg(torso, 10 * inhale - 9 * roarEnv + 5 * recoil, 0, 3.0 * shudder);
      addDeg(chest, 9 * inhale - 8 * roarEnv + 5 * recoil, 0, 0);
      addDeg(neckLow, 14 * inhale - 12 * roarEnv + 6 * recoil, 3 * thrash, 0);
      addDeg(neckHigh, -8 * inhale + 8 * roarEnv + 4 * recoil, 5 * thrash + 4 * brr, 0);
      addDeg(head, -16 * inhale + 26 * roarEnv + 3.5 * shudder, 9 * thrash + 10 * brr, 5 * thrash + 6 * brr);
      applyWing(wingL,
        [0, 6 * roarEnv, -6 * inhale - 6 * roarEnv],
        [0, 0, -12 * inhale + 30 * roarEnv],
        [0, 0, -14 * inhale + 36 * roarEnv], 0.9);
      const r = roarEnv * (1 - 0.45 * inj);
      const tremble = 6 * inj * Math.sin(clock * 24) * roarEnv;
      applyWing(wingR,
        [0, 6 * r, -6 * inhale - 6 * r + tremble * 0.5],
        [0, 0, -12 * inhale + 30 * r + tremble],
        [0, 0, -14 * inhale + 36 * r + tremble], 0.8);
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], -10 * w * inhale + 12 * w * roarEnv, 24 * w * Math.sin(clock * 7.5 - i * 0.7) * roarEnv + 10 * w * brr, 0);
      }
    }

    if (phase === 'grumble') {
      const env = windowBell(u, 0.05, 0.18, 0.80, 0.96);
      const huff = Math.sin(age * 9.5) * env;
      addDeg(chest, 5 * env, 0, 0);
      addDeg(neckLow, 7 * env, 11 * Math.sin(age * 3.8) * env, 0);
      addDeg(head, 6 * env + 4.5 * huff, 16 * Math.sin(age * 4.2) * env, 5 * huff);
    }

    if (phase === 'eat') {
      const dip = windowBell(u, 0.04, 0.18, 0.78, 0.96);
      const chomp = Math.sin(age * 12.5) * dip;
      tgtRootOff[1] += -0.028 * dip;
      applyLegSquash(0.24 * dip);
      addDeg(torso, 11 * dip, 0, 0);
      addDeg(chest, 13 * dip, 0, 0);
      addDeg(neckLow, 21 * dip, 0, 0);
      addDeg(neckHigh, 17 * dip + 4.5 * chomp, 0, 0);
      addDeg(head, 15 * dip + 7 * chomp, 6 * Math.sin(age * 6) * dip, 0);
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], -4 * w * dip, 12 * w * Math.sin(clock * 5.2 - i * 0.55) * dip, 0);
      }
    }

    if (phase === 'purr') {
      const env = windowBell(u, 0.05, 0.20, 0.80, 0.98);
      const happy = Math.sin(clock * 4.6) * env;
      addDeg(torso, -5 * env, 5 * happy, 0);
      addDeg(neckLow, -7 * env, 7 * happy, 0);
      addDeg(head, -7 * env + 3.5 * Math.sin(clock * 7.5) * env, 10 * happy, 6 * happy);
      applyWing(wingL, [0, 8 * env, -(16 + 15 * Math.sin(clock * 8.5)) * env], [0, 5 * env, -10 * env], [0, 0, -10 * env], 0.75);
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], -4 * w * env, 16 * w * Math.sin(clock * 5.0 - i * 0.55) * env, 0);
      }
    }

    if (phase === 'fire') {
      const inhale = windowBell(u, 0.0, 0.20, 0.24, 0.36);
      const blast = windowBell(u, 0.22, 0.32, 0.72, 0.96);
      const recoil = windowBell(u, 0.26, 0.36, 0.44, 0.70);
      tgtRootOff[2] -= 0.036 * recoil + 0.022 * inhale;
      tgtRootOff[1] += 0.024 * inhale - 0.020 * recoil;
      applyLegSquash(0.26 * blast + 0.22 * inhale);
      addDeg(torso, -10 * inhale + 8 * recoil, 0, 0);
      addDeg(chest, -8 * inhale + 8 * recoil, 0, 0);
      addDeg(neckLow, -12 * inhale + 12 * recoil - 7 * blast, 0, 0);
      addDeg(neckHigh, -10 * inhale + 9 * recoil - 7 * blast, 0, 0);
      addDeg(head, -9 * inhale - 11 * blast + 7 * recoil, 0, 0);
      applyWing(wingL, [-7 * blast, 18 * blast, 12 * inhale - 42 * blast], [0, 12 * blast, -16 * blast], [0, 7 * blast, -16 * blast], 0.85);
      applyWing(wingR, [7 * blast, -12 * blast, -14 * blast], [5 * blast, -9 * blast, 20 * blast], [0, -7 * blast, 20 * blast], 0.6);
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], 9 * w * blast, 12 * w * Math.sin(clock * 8.5 - i * 0.55) * blast, 0);
      }
    }

    // =========================================================================
    // 4. LIVING PLAYER / CAMERA LOOK-AT + MINIGAME AIM TRACKING
    // =========================================================================
    const canLookAtPlayer = ['idle', 'walk', 'purr', 'grumble'].includes(phase) && !['shake', 'checkWing', 'skyScan', 'yawn', 'wingStretch'].includes(microType);
    let finalYawDeg = 0, finalPitchDeg = 0;
    if (Math.abs(aimYaw) > 0.005 || Math.abs(aimPitch) > 0.005) {
      finalYawDeg = clamp(aimYaw / DEG, -45, 45);
      finalPitchDeg = clamp(aimPitch / DEG, -25, 25);
    } else if (canLookAtPlayer) {
      const lw = clamp(lookWeight, 0, 1);
      const pYaw = clamp(lookYaw / DEG, -42, 42);
      const pPitch = clamp(lookPitch / DEG, -18, 22);
      finalYawDeg = lerp(gazeYaw, pYaw, lw);
      finalPitchDeg = lerp(gazePitch, pPitch, lw);
    }
    if (Math.abs(finalYawDeg) > 0.1 || Math.abs(finalPitchDeg) > 0.1) {
      // The neck share is scaled for short-necked stages in section 5; the head turns more to make up for it.
      const hk = 1 + (1 - (bodyCfg.neck ?? 1)) * 0.6;
      addDeg(chest, -finalPitchDeg * 0.10, finalYawDeg * 0.14, 0);
      addDeg(neckLow, -finalPitchDeg * 0.24, finalYawDeg * 0.24, 0);
      addDeg(neckHigh, -finalPitchDeg * 0.28, finalYawDeg * 0.28, 0);
      addDeg(head, -finalPitchDeg * 0.38 * hk, finalYawDeg * 0.34 * hk, finalYawDeg * 0.12);
    }

    // =========================================================================
    // 4b. BABY CHARACTER: bouncy steps, nodding head, wagging tail, curious tilts,
    //     little wing flutters. Scaled by `playful` (0 for the heavy elder).
    // =========================================================================
    if (playful > 0 && !isAirborne && phase !== 'dig' && phase !== 'sleep') {
      const walkAmt = isWalking ? clamp(smoothSpeed, 0, 1) : 0;
      const step = gaitPhase * Math.PI * 4;                       // two little hops per stride
      const hop = Math.abs(Math.sin(step));
      tgtRootOff[1] += playful * walkAmt * 0.018 * hop;
      addDeg(spineLow, -playful * walkAmt * 3 * Math.cos(step), 0, 0);
      addDeg(neckLow, playful * walkAmt * 5 * Math.sin(step + 0.6), 0, 0);
      addDeg(head, -playful * walkAmt * 6 * Math.sin(step + 0.9), 0, 0);
      // happy tail, always a little on the go
      const wagHz = 1.4 + 2.2 * walkAmt + (phase === 'purr' ? 2.5 : 0);
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], 0, playful * (7 + 9 * walkAmt) * w * Math.sin(clock * wagHz * Math.PI * 2 - i * 0.7), 0);
      }
      // curious head tilt now and then while standing
      nextTilt -= dt;
      if (nextTilt <= 0) { nextTilt = 3 + Math.random() * 4; tiltT = 0; tilt = (Math.random() < 0.5 ? -1 : 1) * (12 + Math.random() * 8); }
      tiltT += dt;
      const tiltEnv = Math.sin(Math.PI * clamp(tiltT / 1.6, 0, 1));
      addDeg(head, 0, 0, playful * (1 - walkAmt) * tilt * tiltEnv);
      addDeg(neckHigh, -playful * (1 - walkAmt) * 4 * tiltEnv, 0, 0);
      // a quick flutter of the little wings every few seconds
      nextFlutter -= dt;
      if (nextFlutter <= 0) { nextFlutter = 4 + Math.random() * 5; flutterT = 0; }
      flutterT += dt;
      if (flutterT < 0.7) {
        const env = Math.sin(Math.PI * flutterT / 0.7), beat = Math.sin(flutterT * 38);
        applyWing(wingL, [0, -6 * env, -(18 + 16 * beat) * env], [0, 0, -8 * beat * env], [0, 0, -10 * beat * env], 0.7);
        applyWing(wingR, [0, -6 * env, -(18 + 16 * beat) * env], [0, 0, -8 * beat * env], [0, 0, -10 * beat * env], 0.7);
      }
      // purring: a whole-body wiggle
      if (phase === 'purr') { addDeg(torso, 0, 0, playful * 5 * Math.sin(clock * 9)); addDeg(head, 0, playful * 6 * Math.sin(clock * 4.5), 0); }
    }

    // Per-paw terrain compliance flex (so paws adapt naturally to uneven moss/rocks!)
    if (!isAirborne && phase !== 'sleep' && phase !== 'dig') {
      for (const leg of [frontL, frontR]) {
        const f = clamp(legFlex[leg.id] || 0, 0, 1);
        if (f > 0.01) {
          addDeg(leg.upper, -14 * f, 0, leg.sg * 4 * f);
          addDeg(leg.mid, 28 * f, 0, 0);
          addDeg(leg.foot, -14 * f, 0, 0);
        }
      }
      for (const leg of [hindL, hindR]) {
        const f = clamp(legFlex[leg.id] || 0, 0, 1);
        if (f > 0.01) {
          addDeg(leg.upper, -15 * f, 0, leg.sg * 4 * f);
          addDeg(leg.mid, 28 * f, 0, 0);
          addDeg(leg.extra, -14 * f, 0, 0);
          addDeg(leg.auxUpper, -13 * f, 0, leg.sg * 3 * f);
          addDeg(leg.auxMid, 25 * f, 0, 0);
        }
      }
    }

    // =========================================================================
    // 5. SHORT NECKS: the baby (and the teen) have almost no neck, so every neck bend is scaled
    //    down; full-size bends stretch the head and belly of their meshes.
    //    (The shoulder blades hang on the chest now, so the neck no longer drags the front legs.)
    // =========================================================================
    const nk = bodyCfg.neck ?? 1;
    if (nk !== 1) {
      for (const b of [neckLow, neckHigh]) {
        const r = b && records.get(b);
        if (r) { r.tgt[0] *= nk; r.tgt[1] *= nk; r.tgt[2] *= nk; }
      }
    }

    // =========================================================================
    // 6. JAW ARTICULATION (SYNCED TO ELEVENLABS VOICES + MICRO-BEHAVIORS)
    // =========================================================================
    let jawDeg = microJaw;
    const vActive = voiceSignal && voiceSignal.active;
    const vKey = vActive ? voiceSignal.key : null;
    const vLevel = vActive ? voiceSignal.level : 0;

    if (vKey === 'roar' || phase === 'angry') {
      const env = phase === 'angry' ? windowBell(u, 0.10, 0.24, 0.74, 0.96) : 1;
      const drive = vKey === 'roar' ? (0.30 + 0.70 * vLevel) : (0.55 + 0.35 * Math.sin(age * 10)) * env;
      jawDeg = Math.max(jawDeg, (14 + 26 * drive + 2.5 * Math.sin(clock * 24) * drive) * env);
    }
    if (vKey === 'grumble' || phase === 'grumble') {
      const env = phase === 'grumble' ? windowBell(u, 0.05, 0.18, 0.80, 0.96) : 1;
      const drive = vKey === 'grumble' ? vLevel : (0.5 + 0.5 * Math.sin(age * 11));
      jawDeg = Math.max(jawDeg, (3.5 + 10.5 * drive) * env);
    }
    if (vKey === 'purr' || phase === 'purr') {
      const env = phase === 'purr' ? windowBell(u, 0.05, 0.20, 0.82, 0.98) : 1;
      const drive = vKey === 'purr' ? vLevel : (0.5 + 0.5 * Math.sin(age * 15));
      jawDeg = Math.max(jawDeg, (1.5 + 3.8 * drive) * env);
    }
    if (phase === 'eat') {
      const env = windowBell(u, 0.04, 0.16, 0.82, 0.98);
      const chewWave = Math.pow(0.5 + 0.5 * Math.sin(age * 12.5), 1.3);
      jawDeg = Math.max(jawDeg, (5 + 20 * chewWave) * env);
    }
    if (phase === 'fire' || fireIntensity > 0.05) {
      const fEnv = phase === 'fire' ? windowBell(u, 0.18, 0.30, 0.74, 0.95) : fireIntensity;
      jawDeg = Math.max(jawDeg, 40 * fEnv + 3 * fEnv * Math.sin(clock * 26));
    }
    if (diveRoar > 0.05) {
      jawDeg = Math.max(jawDeg, 36 * diveRoar + 3.2 * diveRoar * Math.sin(clock * 24));
    }
    if (phase === 'sleep') {
      jawDeg = Math.max(jawDeg, 2.5 + 3.2 * Math.max(0, breath));
    }
    if (phase === 'fall') {
      jawDeg = Math.max(jawDeg, 18 * Math.sin(Math.PI * u));
    }
    if (phase === 'recover') {
      const pant = windowBell(u, 0.10, 0.26, 0.66, 0.92);
      jawDeg = Math.max(jawDeg, pant * (8 + 5 * (0.5 + 0.5 * Math.sin(clock * 6.5))));
    }

    if (qaHook) qaHook({ addDeg, applyWing, wingL, wingR, tail, nodes: { spineLow, torso, chest, neckLow, neckHigh, head } });
    jawDeg = clamp(jawDeg, 0, 44);
    lastJawDeg = jawDeg;
    addDeg(jaw, jawDeg, 0, 0);

    // =========================================================================
    // 7. SUB-STEPPED 2ND-ORDER SPRING-DAMPER INTEGRATION (UNCONDITIONALLY STABLE!)
    // =========================================================================
    if (dt > 0) {
      const subSteps = Math.max(1, Math.min(4, Math.ceil(dt / 0.0167)));
      const h = dt / subSteps;
      for (let step = 0; step < subSteps; step++) {
        for (const r of records.values()) {
          const w = r.omega, w2 = w * w, damp = 2 * r.zeta * w;
          for (let k = 0; k < 3; k++) {
            const acc = w2 * (r.tgt[k] - r.cur[k]) - damp * r.vel[k];
            r.vel[k] += acc * h;
            r.cur[k] += r.vel[k] * h;
          }
        }
        // Root translation spring (w = 12, zeta = 0.64 -> palpable landing & step bounce!)
        const rw2 = 144, rdamp = 2 * 0.64 * 12;
        for (let k = 0; k < 3; k++) {
          const acc = rw2 * (tgtRootOff[k] - curRootOff[k]) - rdamp * velRootOff[k];
          velRootOff[k] += acc * h;
          curRootOff[k] += velRootOff[k] * h;
        }
      }
    }

    for (const r of records.values()) {
      tmpEuler.set(r.cur[0] * DEG, r.cur[1] * DEG, r.cur[2] * DEG, 'ZYX');
      tmpQ.setFromEuler(tmpEuler);
      tmpQ2.copy(r.restQuat).multiply(r.worldQuatInv).multiply(tmpQ).multiply(r.worldQuat);
      r.node.quaternion.copy(tmpQ2);
    }

    if (rootRec) {
      tmpVec.set(curRootOff[0], curRootOff[1], curRootOff[2]).applyQuaternion(rootRec.parentWorldQuatInv);
      rootRec.node.position.copy(rootRec.restPos).add(tmpVec);
    }

    // 1) Zero-slip 4-beat quadruped walk IK (linear grounded stance + smooth arched paw swing!)
    if (activeWalkAmp > 0.005 && !isAirborne && phase !== 'dig' && phase !== 'sleep' && phase !== 'wake') {
      const modelScale = dragonScene.matrixWorld.getMaxScaleOnAxis() || 3.55;
      walkLegIK(activeWalkAmp, gaitPhase, modelScale);
    }

    // 2) Paws never go through the floor (off while buried, while falling and while climbing out of the crash hole).
    const onFloor = (phase === 'dig' || phase === 'sleep' || phase === 'wake' || phase === 'fall') ? 0
      : 1 - smooth((-height - 0.03) / 0.1);
    groundIK(onFloor, height);

    return { jawDeg: lastJawDeg, wingSlip: lastWingSlip, gaitPhase, flapPhase, micro: microType };
  }

  const _mwA = new T.Vector3(), _mwB = new T.Vector3();
  function getMouthWorld(posOut = new T.Vector3(), dirOut = new T.Vector3()) {
    if (palate && jaw) {
      palate.updateWorldMatrix(true, false);
      jaw.updateWorldMatrix(true, false);
      palate.getWorldPosition(_mwA);
      jaw.getWorldPosition(_mwB);
      // Exact center between upper palate and lower jaw (dead-center inside the roaring fangs!)
      posOut.lerpVectors(_mwA, _mwB, 0.45);
      palate.getWorldDirection(dirOut);
      dirOut.normalize();
      return { pos: posOut, dir: dirOut };
    }
    const anchor = palate || muzzle || head;
    if (anchor) {
      anchor.updateWorldMatrix(true, false);
      anchor.getWorldPosition(posOut);
      anchor.getWorldDirection(dirOut);
      dirOut.normalize();
    }
    return { pos: posOut, dir: dirOut };
  }

  return {
    update,
    getMouthWorld,
    getJawDeg: () => lastJawDeg,
    legFlex,
    setStride: v => { if (v > 0) strideWorld = v; },
    setFlap: v => { if (v > 0) flapScale = v; },
    setPlayful: v => { playful = clamp(v, 0, 1); },
    setBody: cfg => { bodyCfg = { neck: cfg?.neck ?? 1, tuck: cfg?.tuck ?? 1 }; },
    setQaHook: fn => { qaHook = fn; },
    nodes: { root, spineLow, torso, chest, neckLow, neckHigh, head, jaw, muzzle, palate, wingL, wingR, frontL, frontR, hindL, hindR, tail }
  };
}
