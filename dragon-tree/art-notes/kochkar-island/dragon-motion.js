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

  // Living idle micro-behaviors: shake | sniff | skyScan | checkWing | deepSigh
  let microType = null;
  let microAge = 0;
  let microDur = 0;
  let nextMicroAt = 4.2;
  let microDustDone = false;
  let microCycleIdx = 0;
  const MICRO_ORDER = ['sniff', 'skyScan', 'shake', 'checkWing', 'deepSigh'];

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
    const footX = -(upperX * 0.50) + 18.0 * swing;
    const scapX = upperX * 0.22;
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
    const footMul = weakHindFoot ? 0.52 : 1.0;
    const lowerX = (14.0 * swing + 9.0 * push - upperX * 0.28) * footMul;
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
          // Heavy paw-plant impulse into chest/pelvis spring!
          velRootOff[1] -= isFront ? 0.11 : 0.07;
          kickVel(torso, isFront ? 14 : -10, 0, (pawId.startsWith('L') ? -1 : 1) * 14);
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
          nextMicroAt = clock + 4.4 + Math.random() * 3.6;
        }
      } else if (clock >= nextMicroAt) {
        microType = MICRO_ORDER[microCycleIdx % MICRO_ORDER.length];
        microCycleIdx++;
        microAge = 0;
        microDustDone = false;
        microDur = ({ shake: 1.55, sniff: 2.1, skyScan: 2.6, checkWing: 2.2, deepSigh: 2.5 })[microType];
      }
    }

    // Subtle organic idle glances (blended with real-time camera/finger look-at!)
    idleGazeTimer -= dt;
    if (idleGazeTimer <= 0) {
      idleGazeTimer = 3.0 + Math.random() * 3.2;
      if (Math.random() < 0.72) {
        gazeTargetYaw = (Math.random() * 2 - 1) * 20;
        gazeTargetPitch = (Math.random() * 2 - 1) * 7 - 1.5;
      } else {
        gazeTargetYaw = 0;
        gazeTargetPitch = 0;
      }
    }
    const useGaze = phase === 'idle' ? 1 : 0;
    gazeYaw += (gazeTargetYaw * useGaze - gazeYaw) * (1 - Math.exp(-dt * (useGaze ? 2.4 : 6.0)));
    gazePitch += (gazeTargetPitch * useGaze - gazePitch) * (1 - Math.exp(-dt * (useGaze ? 2.4 : 6.0)));

    clearTargets();

    const breathFreq = phase === 'sleep' ? 1.15 : (phase === 'recover' ? 3.2 : 1.72);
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

    // Idle tail sway + 5 rich living micro-behaviors!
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
          // Curious upward nose-sniffing (3 quick rhythmic sniffs!)
          const sn = Math.pow(Math.max(0, Math.sin(mu * Math.PI * 3)), 1.6) * env;
          addDeg(neckLow, -8 * env - 3 * sn, 6 * env, 0);
          addDeg(neckHigh, -6 * env - 4 * sn, 4 * env, 0);
          addDeg(head, -10 * env - 6 * sn, 6 * env, 6 * Math.sin(mu * Math.PI * 2) * env);
          microJaw = 3.5 * sn;
        } else if (microType === 'skyScan') {
          // Looks up curiously tracking a distant dragon in the sky with charming head-tilt!
          const sweep = Math.sin(mu * Math.PI * 1.4 - 0.3) * env;
          addDeg(neckLow, -8 * env, 12 * sweep, 0);
          addDeg(neckHigh, -9 * env, 14 * sweep, 4 * sweep);
          addDeg(head, -12 * env, 16 * sweep, 13 * sweep);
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
    // 1. HEAVY WEIGHT-TRANSFER QUADRUPED WALK (NOT A CART ON RAILS!)
    // =========================================================================
    if (isWalking || smoothSpeed > 0.02) {
      const walkW = isWalking ? smooth(clamp(smoothSpeed, 0.14, 1.0)) : smoothSpeed * 0.6;
      const theta = gaitPhase * Math.PI * 2;
      applyFrontLeg(frontL, gaitPhase - PAW_OFFSETS.LF, walkW, smoothTurn);
      applyFrontLeg(frontR, gaitPhase - PAW_OFFSETS.RF, walkW, smoothTurn);
      applyHindLeg(hindL, gaitPhase - PAW_OFFSETS.LH, walkW, smoothTurn);
      applyHindLeg(hindR, gaitPhase - PAW_OFFSETS.RH, walkW, smoothTurn);

      // Bold, weighty lateral transfer over planted paws + heavy double-beat stomp!
      const heave = -Math.cos(2 * theta - 0.48);
      const sway = Math.sin(theta - 0.82);
      const hipRoll = Math.sin(theta + 0.32);
      const shRoll = Math.sin(theta - 1.18);
      const forwardSurge = Math.sin(2 * theta - 0.95);

      tgtRootOff[0] += 0.032 * sway * walkW;                     // Visible hip/chest side-to-side weight shift!
      tgtRootOff[1] += (0.017 * heave - 0.012) * walkW;          // Heavy two-ton step drop & lift!
      tgtRootOff[2] += 0.011 * forwardSurge * walkW;             // Real hind-leg propulsion surge!

      // Expressive reptilian/draconic counter-torsion across pelvis, torso & shoulders
      addDeg(spineLow, 4.2 * heave * walkW, 10.5 * Math.sin(theta - 0.05) * walkW, 7.5 * hipRoll * walkW);
      addDeg(torso, -3.5 * heave * walkW, 11.5 * Math.sin(theta - 0.58) * walkW, -8.5 * shRoll * walkW);
      addDeg(chest, 3.0 * heave * walkW, 7.5 * Math.sin(theta - 1.10) * walkW, -5.2 * shRoll * walkW);

      // Head counter-stabilizes gaze smoothly while carrying forward purposeful weight!
      addDeg(neckLow, 4.5 * heave * walkW, -6.5 * sway * walkW, 2.5 * shRoll * walkW);
      addDeg(neckHigh, -3.6 * heave * walkW, -5.5 * sway * walkW, 2.2 * shRoll * walkW);
      addDeg(head, -3.0 * heave * walkW + 2.5 * walkW, 5.2 * sway * walkW, 3.4 * sway * walkW);

      // Heavy wing bounce (secondary wrist & finger lag handled automatically by our 2nd-order wing springs!)
      const wBob = Math.sin(2 * theta - 1.15);
      applyWing(wingL, [0, -3.5 * walkW, -8.5 * wBob * walkW], [0, 0, -7.0 * wBob * walkW], [0, 0, -9.5 * wBob * walkW], 0.78);
      applyWing(wingR, [2.2 * walkW, -4.5 * walkW, -5.0 * wBob * walkW], [0, 0, -4.2 * wBob * walkW], [0, 0, -5.5 * wBob * walkW], 0.6);

      // Heavy flowing 5-segment tail whip
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], 3.2 * w * Math.sin(2 * theta - i * 0.55) * walkW, (11.5 + 9.5 * w) * Math.sin(theta - 0.4 - i * 0.62) * walkW, 0);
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
      const flapRate = (5.15 + 1.85 * wingSlip) * flapScale;
      flapPhase += dt * flapRate;

      const sL = Math.sin(flapPhase) + 0.24 * Math.sin(2 * flapPhase);
      const eL = Math.sin(flapPhase - 0.55);
      const wL = Math.sin(flapPhase - 1.08);
      const bankDeg = clamp(bank / DEG, -28, 28);

      const bodyBob = Math.sin(flapPhase - 0.35);
      tgtRootOff[1] += 0.038 + 0.032 * bodyBob;

      applyFlightLegs(1.0, 0, bodyBob);

      const strain = wingSlip;
      addDeg(spineLow, -6 + 5.0 * bodyBob, -bankDeg * 0.22, -7 * strain);
      addDeg(torso, -9 - 6.0 * bodyBob, 8 * strain - bankDeg * 0.28, -9 * strain);
      addDeg(chest, -6 - 4.5 * bodyBob, 9 * strain - bankDeg * 0.22, -7 * strain);
      addDeg(neckLow, 9 - 5.5 * bodyBob - 5 * strain, 11 * strain - bankDeg * 0.35, 0);
      addDeg(neckHigh, -8 + 4.0 * bodyBob, 9 * strain - bankDeg * 0.35, -6 * strain);
      addDeg(head, -7 + 3.5 * bodyBob - 4 * strain, 14 * strain - bankDeg * 0.45, -7 * strain + bankDeg * 0.25);

      const panic = 1 + 0.24 * strain;
      applyWing(wingL,
        [13 * sL, 14 - 11 * sL, -(54 + 38 * sL * panic)],
        [6, 12, -8 + 30 * eL * panic],
        [0, 7, -14 + 36 * wL * panic],
        0.90
      );

      const spasm = strain * Math.sin(clock * 25.0) * 20;
      const rAmp = 1 - 0.70 * strain;
      applyWing(wingR,
        [11 * sL * rAmp + 11 * strain, 11 * rAmp - 24 * strain, -(52 - 24 * strain + 35 * sL * rAmp) + spasm],
        [5 * rAmp, 9 * rAmp - 18 * strain, (-8 + 26 * eL * rAmp) + 30 * strain + spasm * 0.85],
        [0, 6 * rAmp - 15 * strain, (-12 + 32 * wL * rAmp) + 36 * strain + spasm],
        0.75
      );

      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        const pWave = -7 * w * Math.sin(flapPhase - 0.8 - i * 0.55) - clamp(verticalVel * 4.8, -15, 15) * w;
        const yWave = (8.5 + 8.5 * w) * Math.sin(clock * 2.6 - i * 0.65) - 12 * strain * w + bankDeg * 0.35 * w;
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
      // Clear anticipation coil (0..22%) -> thunderous roar rear-up -> heavy settle recoil
      const inhale = windowBell(u, 0.0, 0.16, 0.19, 0.28);
      const roarEnv = windowBell(u, 0.18, 0.27, 0.74, 0.94);
      const recoil = windowBell(u, 0.74, 0.86, 0.92, 1.0);
      const shudder = Math.sin(clock * 26) * roarEnv;
      tgtRootOff[1] += -0.036 * inhale + 0.030 * roarEnv - 0.016 * recoil;
      tgtRootOff[2] += -0.024 * inhale + 0.020 * roarEnv;
      applyLegSquash(0.34 * inhale + 0.14 * recoil);
      addDeg(spineLow, 6 * inhale - 8 * roarEnv + 4 * recoil, 0, 0);
      addDeg(torso, 10 * inhale - 15 * roarEnv + 5 * recoil, 0, 3.0 * shudder);
      addDeg(chest, 9 * inhale - 14 * roarEnv + 5 * recoil, 0, 0);
      addDeg(neckLow, 12 * inhale - 19 * roarEnv + 6 * recoil, 0, 0);
      addDeg(neckHigh, -8 * inhale - 14 * roarEnv + 4 * recoil, 0, 0);
      addDeg(head, -14 * inhale - 12 * roarEnv + 3.5 * shudder, 5.0 * Math.sin(clock * 10) * roarEnv, 0);
      applyWing(wingL, [-5 * roarEnv, 18 * roarEnv - 10 * inhale, 14 * inhale - 44 * roarEnv], [0, 12 * roarEnv, -16 * roarEnv], [0, 9 * roarEnv, -18 * roarEnv], 0.85);
      applyWing(wingR, [7 * roarEnv, -10 * roarEnv, -18 * roarEnv], [5 * roarEnv, -9 * roarEnv, 16 * roarEnv], [0, -7 * roarEnv, 16 * roarEnv], 0.6);
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], 10 * w * roarEnv, 15 * w * Math.sin(clock * 8.0 - i * 0.6) * roarEnv, 0);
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
      addDeg(torso, -12 * inhale + 8 * recoil, 0, 0);
      addDeg(chest, -10 * inhale + 8 * recoil, 0, 0);
      addDeg(neckLow, -18 * inhale + 14 * recoil - 8 * blast, 0, 0);
      addDeg(neckHigh, -14 * inhale + 10 * recoil - 8 * blast, 0, 0);
      addDeg(head, -12 * inhale - 13 * blast + 7 * recoil, 0, 0);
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
    const canLookAtPlayer = ['idle', 'walk', 'purr', 'grumble'].includes(phase) && !(microType === 'shake' || microType === 'checkWing' || microType === 'skyScan');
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
      const nk = bodyCfg.neck ?? 1;
      addDeg(chest, -finalPitchDeg * 0.10 * nk, finalYawDeg * 0.14 * nk, 0);
      addDeg(neckLow, -finalPitchDeg * 0.24 * nk, finalYawDeg * 0.24 * nk, 0);
      addDeg(neckHigh, -finalPitchDeg * 0.28 * nk, finalYawDeg * 0.28 * nk, 0);
      addDeg(head, -finalPitchDeg * 0.38 * nk, finalYawDeg * 0.34 * nk, finalYawDeg * 0.12 * nk);
    }

    // Playful baby/teen extra bounce & lively tail wag!
    if (playful > 0.05 && ['idle', 'walk', 'purr'].includes(phase)) {
      const hop = Math.max(0, Math.sin(clock * 4.2)) * playful;
      tgtRootOff[1] += 0.008 * hop;
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], 0, 10 * playful * w * Math.sin(clock * 6.5 - i * 0.5), 0);
      }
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
    // 5. CRITICAL SCAPULA COUNTER-STABILIZATION
    // =========================================================================
    const nLo = neckLow ? records.get(neckLow).tgt : [0, 0, 0];
    const nHi = neckHigh ? records.get(neckHigh).tgt : [0, 0, 0];
    const compX = -(nLo[0] + nHi[0]);
    const compY = -(nLo[1] + nHi[1]);
    const compZ = -(nLo[2] + nHi[2]);
    addDeg(frontL.scapula, compX, compY, compZ);
    addDeg(frontR.scapula, compX, compY, compZ);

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

    return { jawDeg: lastJawDeg, wingSlip: lastWingSlip, gaitPhase, flapPhase, micro: microType };
  }

  function getMouthWorld(posOut = new T.Vector3(), dirOut = new T.Vector3()) {
    const anchor = muzzle || palate || head;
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
    nodes: { root, spineLow, torso, chest, neckLow, neckHigh, head, jaw, muzzle, palate, wingL, wingR, frontL, frontR, hindL, hindR, tail }
  };
}
