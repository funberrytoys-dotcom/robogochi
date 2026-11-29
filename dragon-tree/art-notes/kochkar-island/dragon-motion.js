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
 * Anatomically mapped 64-bone procedural rig animator for Kochkar.glb.
 * Model basis: +X = dragon's left, +Y = up, +Z = forward.
 * Right-hand rule verified against actual glTF joint positions & vertex weights:
 *  - +X pitch: legs swing BACK (-Z), head/jaw pitches DOWN (jaw opens), tail tips UP
 *  - +Y yaw:   head turns LEFT (+X)
 *  - +Z roll:  left wing (+X) lifts UP/INWARD; negative Z spreads left wing OUT/DOWN
 *
 * Key Tripo rig fixes handled automatically:
 *  1. Exact verified joint names (tripo::Root, tripo::Spine_0/1, bone_8, tripo::Head_0/1/2,
 *     bone_2 + tripo::Tail_0..3, bone_29..36 Left Wing, bone_20..28 Right Wing,
 *     tripo::0_Left/Right_Limb_0..2, tripo::1_Left/Right_Limb_0..4).
 *  2. Front scapulas (bone_16, bone_12) are children of tripo::Head_1 -> counter-rotated
 *     automatically against neck pitch/yaw so head motion NEVER drags the front legs!
 *  3. Parallel hind-leg armor/muscle chains (bone_50..53 for Left, tripo::Spine_3/bone_47/48
 *     for Right) move in lockstep with tripo::1_Left/Right_Limb_* so hind legs deform smoothly.
 */
export function createDragonMotion(dragonScene, { weakHindFoot = true } = {}) {
  // three.js strips ':' from glTF node names ("tripo::Root" -> "tripoRoot"); look up both spellings.
  const findBone = name => dragonScene.getObjectByName(name) || dragonScene.getObjectByName(name.replace(/\s/g, '_').replace(/[\[\].:\/]/g, ''));
  // The Tripo auto-rig hung both shoulder blades on the neck. Move them to the chest (world pose kept)
  // so the front legs stay planted while the head moves.
  dragonScene.updateMatrixWorld(true);
  const chestBone = findBone('bone_8');
  for (const name of ['bone_12', 'bone_16']) {
    const b = findBone(name);
    if (b && chestBone && b.parent !== chestBone) chestBone.attach(b);
  }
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
  function capture(node) {
    if (!node || records.has(node)) return records.get(node);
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
      tgt: [0, 0, 0]
    };
    records.set(node, rec);
    return rec;
  }

  const byName = name => findBone(name) || null;
  const jaw = byName('Jaw_Kochkar');
  const muzzle = byName('Muzzle_FireSocket');
  const palate = byName('Palate');
  const fireballFx = byName('Fireball_FX');
  if (fireballFx) {
    fireballFx.visible = false;
    fireballFx.scale.set(0, 0, 0);
  }

  // Spine, neck & head (exact verified Kochkar.glb hierarchy)
  const root = byName('tripo::Root');
  const spineLow = byName('tripo::Spine_0');
  const torso = byName('tripo::Spine_1');
  const chest = byName('bone_8');
  const neckLow = byName('tripo::Head_0');
  const neckHigh = byName('tripo::Head_1');
  const head = byName('tripo::Head_2');

  // 5-segment tail (bone_2 -> tripo::Tail_0..3)
  const tail = ['bone_2', 'tripo::Tail_0', 'tripo::Tail_1', 'tripo::Tail_2', 'tripo::Tail_3']
    .map(byName).filter(Boolean);

  // Left Wing (+X, healthy) & Right Wing (-X, injured)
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

  // Front legs (children of tripo::Head_1 -> require scapula counter-rotation!)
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

  // Hind legs (primary chain + co-located parallel armor chain driven in lockstep)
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

  const allControlled = [
    root, spineLow, torso, chest, neckLow, neckHigh, head, jaw,
    ...tail,
    wingL.shoulder, wingL.elbow, wingL.wrist, ...wingL.fingers.map(f => f.bone),
    wingR.shoulder, wingR.elbow, wingR.wrist, ...wingR.fingers.map(f => f.bone),
    frontL.scapula, frontL.upper, frontL.mid, frontL.foot,
    frontR.scapula, frontR.upper, frontR.mid, frontR.foot,
    hindL.upper, hindL.mid, hindL.extra, hindL.lower, hindL.auxUpper, hindL.auxMid, hindL.auxExtra, hindL.auxLower,
    hindR.upper, hindR.mid, hindR.extra, hindR.lower, hindR.toe, hindR.auxUpper, hindR.auxMid, hindR.auxExtra
  ].filter(Boolean);
  for (const b of allControlled) capture(b);

  const rootRec = root ? records.get(root) : null;
  const curRootOff = [0, 0, 0];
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

  // Persistent animation state for silky continuity across states
  let clock = 0;
  let gaitPhase = 0;
  let prevGaitPhase = 0;
  let flapPhase = -1.4;
  let smoothSpeed = 0;
  let smoothTurn = 0;
  let lastHeight = 0;
  let verticalVel = 0;
  let idleGazeTimer = 2.4;
  let gazeTargetYaw = 0;
  let gazeTargetPitch = 0;
  let gazeYaw = 0;
  let gazePitch = 0;
  let wingTwitchTimer = 4.6;
  let wingTwitchAge = 99;
  let lastJawDeg = 0;
  let lastWingSlip = 0;

  // True heavy quadruped 4-beat lateral sequence: RH (0.00) -> RF (0.24) -> LH (0.50) -> LF (0.74)
  const PAW_OFFSETS = { RH: 0.00, RF: 0.24, LH: 0.50, LF: 0.74 };
  let STRIDE_WORLD = 0.88; // world distance per gait cycle; smaller dragons take shorter steps
  let FLAP = 1;              // wingbeat speed: little wings beat faster
  let PLAY = 0;              // 0 = heavy old elder, 1 = bouncy baby
  let NECK = 1, TUCKK = 1;   // the baby has almost no neck and short legs: smaller bends
  let tiltT = 0, tilt = 0, nextTilt = 3, flutterT = 9, nextFlutter = 4;

  function crossedPhase(prevP, curP, threshold) {
    const a = ((prevP - threshold) % 1 + 1) % 1;
    const b = ((curP - threshold) % 1 + 1) % 1;
    return b < a;
  }

  // C2-continuous smooth harmonic front-leg gait (zero slope kinks at plant/lift!)
  function applyFrontLeg(leg, cyclePos, amp, turnLean) {
    const phi = (((cyclePos % 1) + 1) % 1) * Math.PI * 2;
    // Asymmetric smooth stride: slower grounded stance sweep, fluid arched swing return
    const swing = Math.pow(0.5 - 0.5 * Math.cos(phi - 2.35), 2.1); // peaks smoothly during swing [0.65..0.95]
    const upperX = -19.5 * Math.cos(phi - 0.18) - 3.2 * Math.sin(2 * phi);
    const midX = 30.0 * swing - 5.5 * Math.max(0, Math.sin(phi)) * (1 - swing);
    // Paw stays flat on the ground while it carries weight (no claws digging in), curls only in the air.
    const footX = -(upperX * 1.18 + midX) * (1 - swing) - 6.0 * swing; // toes tip up a touch as the paw lifts
    const scapX = upperX * 0.18;
    const upperZ = leg.sg * (2.4 * Math.sin(phi) - 3.6 * swing + turnLean * 3.2);
    addDeg(leg.scapula, scapX * amp, 0, 0);
    addDeg(leg.upper, upperX * amp, 0, upperZ * amp);
    addDeg(leg.mid, midX * amp, 0, 0);
    addDeg(leg.foot, footX * amp, 0, 0);
  }

  // C2-continuous smooth harmonic hind-leg gait driving BOTH primary & parallel chains in lockstep
  function applyHindLeg(leg, cyclePos, amp, turnLean) {
    const phi = (((cyclePos % 1) + 1) % 1) * Math.PI * 2;
    const swing = Math.pow(0.5 - 0.5 * Math.cos(phi - 2.35), 2.1);
    const push = Math.pow(0.5 + 0.5 * Math.sin(phi - 0.55), 2.0) * (1 - swing);
    const upperX = -17.0 * Math.cos(phi - 0.25) + 4.5 * push;
    const midX = 28.0 * swing - 9.0 * push + 5.0 * Math.max(0, Math.sin(phi)) * (1 - swing);
    const extraX = -16.0 * swing + 12.0 * push - upperX * 0.24;
    const lowerX = 12.0 * swing - (upperX + midX + extraX) * (1 - swing) * 0.85;
    const upperZ = leg.sg * (2.2 * Math.sin(phi) - 3.2 * swing - turnLean * 2.8);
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

  /**
   * Multi-joint wing controller with verified right-hand signs:
   *  pitch (+X): tilts wing leading edge forward/down
   *  sweep (+Y * sg): positive = sweep wing FORWARD, negative = sweep wing BACK toward tail
   *  lift  (+Z * sg): positive = fold UP/INWARD toward spine, negative = SPREAD WIDE OUT & DOWN!
   */
  function applyWing(wing, sh, el, wr, fingerScale = 0.72) {
    const sg = wing.sg;
    addDeg(wing.shoulder, sh[0], sg * sh[1], sg * sh[2]);
    addDeg(wing.elbow, el[0], sg * el[1], sg * el[2]);
    addDeg(wing.wrist, wr[0], sg * wr[1], sg * wr[2]);
    for (const f of wing.fingers) {
      const k = f.depth === 1 ? fingerScale : fingerScale * 0.7;
      addDeg(f.bone, wr[0] * k * 0.45, sg * wr[1] * k * 0.55, sg * wr[2] * k);
    }
  }

  // Heavy crouch / squash on all 4 legs keeping paws firmly planted
  function applyLegSquash(amount, frontReach = 0, hindPush = 0) {
    if (amount <= 1e-4 && Math.abs(frontReach) <= 1e-4 && Math.abs(hindPush) <= 1e-4) return;
    for (const leg of [frontL, frontR]) {
      addDeg(leg.upper, -18 * amount + frontReach, 0, leg.sg * 9 * amount);
      addDeg(leg.mid, 38 * amount - frontReach * 0.3, 0, 0);
      addDeg(leg.foot, -20 * amount, 0, 0);
    }
    for (const leg of [hindL, hindR]) {
      const uX = -24 * amount + hindPush;
      const mX = 44 * amount - hindPush * 0.45;
      const eX = -22 * amount + hindPush * 0.5;
      const lX = 8 * amount + hindPush * 0.35;
      const uZ = leg.sg * 7 * amount;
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

  // Flight leg tuck (tuck = 1 folds the paws up under the chest and belly; reach = 1 extends them for landing).
  // Front legs: upper arm swings back, forearm folds forward-up, paw curls. Hind legs trail back.
  // Front paws drawn forward and up under the chin, hind legs stretched back along the tail.
  const TUCK = { fu: -62, fm: 55, ff: 30, fz: -7, hu: 80, hm: -10, he: 10, hl: 30, hz: -6, ru: -32, rm: -8, rf: 14 };
  function applyFlightLegs(tuck, reach = 0, airBob = 0) {
    const t = clamp(tuck * (1 - reach * 0.85), 0, 1) * TUCKK;
    reach *= TUCKK;
    for (const leg of [frontL, frontR]) {
      addDeg(leg.upper, TUCK.fu * t + TUCK.ru * reach + 4 * airBob, 0, leg.sg * (TUCK.fz * t + 5 * reach));
      addDeg(leg.mid, TUCK.fm * t + TUCK.rm * reach - 4 * airBob, 0, 0);
      addDeg(leg.foot, TUCK.ff * t + TUCK.rf * reach, 0, 0);
    }
    for (const leg of [hindL, hindR]) {
      const uX = TUCK.hu * t - 22 * reach + 5 * airBob;
      const mX = TUCK.hm * t - 12 * reach - 4 * airBob;
      const eX = TUCK.he * t + 8 * reach;
      const lX = TUCK.hl * t + 10 * reach;
      const uZ = leg.sg * (TUCK.hz * t + 4 * reach);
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

  // Per-leg give: the island measures each paw against the ground and asks that leg to bend a
  // little when it would sink in (0 = straight, 1 = deep bend). Behaves like a soft spring.
  const legFlex = { LF: 0, RF: 0, LH: 0, RH: 0 };
  function applyLegFlex() {
    for (const [leg, a] of [[frontL, legFlex.LF], [frontR, legFlex.RF]]) {
      if (a < 1e-3) continue;
      addDeg(leg.upper, -16 * a, 0, 0);
      addDeg(leg.mid, 36 * a, 0, 0);
      addDeg(leg.foot, -20 * a, 0, 0);
    }
    for (const [leg, a] of [[hindL, legFlex.LH], [hindR, legFlex.RH]]) {
      if (a < 1e-3) continue;
      const uX = -22 * a, mX = 40 * a, eX = -20 * a, lX = 2 * a;
      addDeg(leg.upper, uX, 0, 0); addDeg(leg.mid, mX, 0, 0); addDeg(leg.extra, eX, 0, 0); addDeg(leg.lower, lX, 0, 0);
      addDeg(leg.auxUpper, uX * 0.9, 0, 0); addDeg(leg.auxMid, mX * 0.9, 0, 0); addDeg(leg.auxExtra, eX * 0.85, 0, 0); addDeg(leg.auxLower, lX * 0.8, 0, 0);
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
      fireIntensity = 0,
      bank = 0,
      onFootstep = null
    } = state;

    clock += dt;
    lastWingSlip = wingSlip;

    const rawVy = dt > 1e-4 ? (height - lastHeight) / dt : 0;
    lastHeight = height;
    verticalVel += (clamp(rawVy, -4.5, 4.5) - verticalVel) * (1 - Math.exp(-dt * 8));

    const normTurn = clamp(turnRate / 1.4, -1, 1);
    smoothTurn += (normTurn - smoothTurn) * (1 - Math.exp(-dt * 6.5));

    const isWalking = phase === 'walk' || phase === 'seek';
    const rawSpeed = isWalking ? clamp(stepDist / Math.max(1e-4, dt * 0.48 * STRIDE_WORLD / 0.88), 0, 1.45) : 0;
    const targetMoveAmp = isWalking ? clamp(rawSpeed + Math.abs(normTurn) * 0.35, 0.25, 1.15) : clamp(Math.abs(turnRate) * 0.35, 0, 0.45);
    smoothSpeed += (targetMoveAmp - smoothSpeed) * (1 - Math.exp(-dt * 9.0));

    prevGaitPhase = gaitPhase;
    if (isWalking) {
      gaitPhase = (gaitPhase + stepDist / STRIDE_WORLD + Math.abs(turnRate) * 0.14 * dt) % 1;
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
          onFootstep(pawId, isFront, wp);
        }
      }
    }

    // Natural curious head glances & occasional injured right wing twinge
    idleGazeTimer -= dt;
    if (idleGazeTimer <= 0) {
      idleGazeTimer = 3.2 + Math.random() * 3.4;
      if (Math.random() < 0.76) {
        gazeTargetYaw = (Math.random() * 2 - 1) * 24;
        gazeTargetPitch = (Math.random() * 2 - 1) * 8 - 2;
      } else {
        gazeTargetYaw = 0;
        gazeTargetPitch = 0;
      }
    }
    const useGaze = phase === 'idle' ? 1 : 0;
    gazeYaw += (gazeTargetYaw * useGaze - gazeYaw) * (1 - Math.exp(-dt * (useGaze ? 2.4 : 6.0)));
    gazePitch += (gazeTargetPitch * useGaze - gazePitch) * (1 - Math.exp(-dt * (useGaze ? 2.4 : 6.0)));

    wingTwitchTimer -= dt;
    wingTwitchAge += dt;
    if (wingTwitchTimer <= 0) {
      wingTwitchTimer = 5.2 + Math.random() * 4.8;
      wingTwitchAge = 0;
    }
    const badTwitch = wingTwitchAge < 0.8 ? Math.sin((wingTwitchAge / 0.8) * Math.PI) * Math.sin(wingTwitchAge * 17) : 0;

    clearTargets();

    const breathFreq = (phase === 'sleep' ? 1.15 : (phase === 'recover' ? 3.2 : 1.75)) * (1 + 0.6 * PLAY);
    const breath = Math.sin(clock * breathFreq);
    const breathAmp = phase === 'sleep' ? 1.55 : (phase === 'recover' ? 1.7 : 1.0);
    const isAirborne = phase === 'takeoff' || phase === 'fly' || phase === 'fall' || phase === 'land';

    // Base living breath & rested wing posture on ground
    if (!isAirborne && phase !== 'dig' && phase !== 'sleep') {
      tgtRootOff[1] += 0.0055 * breath * breathAmp;
      addDeg(torso, -1.6 * breath * breathAmp, 0, 0);
      addDeg(chest, 2.0 * breath * breathAmp, 0, 0);
      addDeg(neckLow, -1.2 * breath * breathAmp, 0, 0);
      addDeg(head, 1.4 * breath * breathAmp, 0, 0);
      // Healthy left wing breathes gently; injured right wing hangs noticeably lower & guarded
      applyWing(wingL,
        [2, -6, -8 + 3.2 * breath * breathAmp],
        [0, -4, 10 + 2.0 * breath],
        [0, -3, 12 + 1.5 * breath]
      );
      applyWing(wingR,
        [5, -14, -19 + 1.8 * breath * breathAmp - 5.5 * badTwitch],
        [3, -10, 16 - 7.0 * badTwitch],
        [0, -6, 18 - 8.5 * badTwitch]
      );
    }

    // Idle curious head turns & flowing 5-segment tail wave
    if (phase === 'idle' || phase === 'grumble' || phase === 'purr') {
      addDeg(neckLow, gazePitch * 0.22, gazeYaw * 0.24, 0);
      addDeg(neckHigh, gazePitch * 0.28, gazeYaw * 0.30, 0);
      addDeg(head, gazePitch * 0.50, gazeYaw * 0.46, gazeYaw * 0.08);
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        const wave = Math.sin(clock * 1.25 - i * 0.65);
        const flick = Math.pow(Math.max(0, Math.sin(clock * 0.42)), 7) * Math.sin(clock * 6.0 - i * 0.85);
        addDeg(tail[i], -2.2 * w * Math.cos(clock * 1.25 - i * 0.55), (5.5 + 6.5 * w) * wave + 9.0 * w * flick, 0);
      }
    }

    // =========================================================================
    // 1. FLUID WEIGHTY QUADRUPED WALK & S-WAVE SPINE
    // =========================================================================
    if (isWalking || smoothSpeed > 0.02) {
      const walkW = isWalking ? smooth(clamp(smoothSpeed, 0.12, 1.0)) : smoothSpeed * 0.6;
      const theta = gaitPhase * Math.PI * 2;
      applyFrontLeg(frontL, gaitPhase - PAW_OFFSETS.LF, walkW, smoothTurn);
      applyFrontLeg(frontR, gaitPhase - PAW_OFFSETS.RF, walkW, smoothTurn);
      applyHindLeg(hindL, gaitPhase - PAW_OFFSETS.LH, walkW, smoothTurn);
      applyHindLeg(hindR, gaitPhase - PAW_OFFSETS.RH, walkW, smoothTurn);

      const heave = -Math.cos(2 * theta - 0.50);
      const sway = Math.sin(theta - 0.85);
      const hipRoll = Math.sin(theta + 0.35);
      const shRoll = Math.sin(theta - 1.15);

      tgtRootOff[0] += 0.015 * sway * walkW;
      tgtRootOff[1] += (0.0085 * heave - 0.006) * walkW;

      // Smooth progressive S-wave undulation traveling from hips through chest & neck
      addDeg(spineLow, 1.2 * heave * walkW, 4.0 * Math.sin(theta - 0.1) * walkW, 1.3 * hipRoll * walkW);
      addDeg(torso, -1.0 * heave * walkW, 4.5 * Math.sin(theta - 0.6) * walkW, -1.4 * shRoll * walkW);
      addDeg(chest, 0.9 * heave * walkW, 3.4 * Math.sin(theta - 1.1) * walkW, -0.8 * shRoll * walkW);

      // Head floats smoothly with gentle counter-stabilization
      addDeg(neckLow, 2.8 * heave * walkW, -3.5 * sway * walkW, 0);
      addDeg(neckHigh, -2.0 * heave * walkW, -2.8 * sway * walkW, 0);
      addDeg(head, -1.8 * heave * walkW + 2.2 * walkW, 2.4 * sway * walkW, 1.8 * sway * walkW);

      // Heavy wing bounce with secondary wrist/finger lag
      const wBob = Math.sin(2 * theta - 1.25);
      const wLag = Math.sin(2 * theta - 1.85);
      applyWing(wingL, [0, -2.5 * walkW, -4.8 * wBob * walkW], [0, 0, -4.2 * wLag * walkW], [0, 0, -5.8 * wLag * walkW], 0.62);
      applyWing(wingR, [1.8 * walkW, -3.5 * walkW, -3.2 * wBob * walkW], [0, 0, -2.6 * wLag * walkW], [0, 0, -3.5 * wLag * walkW], 0.48);

      // Flowing counterbalance tail wave
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], 2.2 * w * Math.sin(2 * theta - i * 0.55) * walkW, (8.5 + 7.5 * w) * Math.sin(theta - 0.45 - i * 0.62) * walkW, 0);
      }
    }

    // Mass-aware body banking & head lead during turns
    if (Math.abs(smoothTurn) > 0.02 && !isAirborne && phase !== 'sleep') {
      const t = smoothTurn;
      addDeg(torso, 0, 7.5 * t, -1.5 * t);
      addDeg(chest, 0, 8.5 * t, -1.0 * t);
      addDeg(neckLow, 0, 10.0 * t, 0);
      addDeg(neckHigh, 0, 11.0 * t, 0);
      addDeg(head, 0, 14.0 * t, 5.0 * t);
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], 0, -13.0 * t * w, 0);
      }
    }

    // =========================================================================
    // 2. MAJESTIC FLUID FLIGHT: takeoff -> fly -> fall -> recover
    // =========================================================================
    if (phase === 'takeoff') {
      const crouch = windowBell(u, 0.0, 0.25, 0.35, 0.56);
      const launch = smooth((u - 0.34) / 0.32);
      const airborne = smooth((u - 0.42) / 0.40);
      const pushBurst = windowBell(u, 0.30, 0.44, 0.52, 0.72);

      if (u < 0.36) {
        flapPhase = lerp(-1.25, -1.55, u / 0.36); // Raised high ready to strike downward!
      } else {
        flapPhase = -1.55 + ((u - 0.36) / 0.64) * Math.PI * 1.65;
      }

      tgtRootOff[1] += -0.075 * crouch + 0.028 * pushBurst + 0.032 * airborne;
      tgtRootOff[2] += -0.024 * crouch + 0.030 * launch;

      applyLegSquash(crouch, 0, 36 * pushBurst);
      applyFlightLegs(airborne, 0, Math.sin(flapPhase));

      // Deep coil crouch -> proud soaring stretch
      addDeg(spineLow, 12 * crouch - 9 * airborne, 0, 0);
      addDeg(torso, 14 * crouch - 12 * airborne, 0, 0);
      addDeg(chest, 8 * crouch - 9 * airborne, 0, 0);
      addDeg(neckLow, 12 * crouch - 14 * airborne, 0, 0);
      addDeg(neckHigh, -10 * crouch - 8 * airborne, 0, 0);
      addDeg(head, -18 * crouch + 6 * airborne, 0, 0);

      // Massive multi-joint wing unfurl & first thunderous downstroke!
      // Remember: negative Z spreads wing OUT & DOWN; sin(flapPhase) goes from -1 (high up) to +1 (power down)!
      const spread = smooth((u - 0.18) / 0.42);
      const down = Math.sin(flapPhase) + 0.22 * Math.sin(2 * flapPhase); // -1 = upstroke, +1 = downstroke
      const eLag = Math.sin(flapPhase - 0.55);
      const wLag = Math.sin(flapPhase - 1.08);

      applyWing(wingL,
        [10 * down * airborne, 14 * spread - 8 * down * airborne, 14 * crouch - spread * (48 + 36 * down)],
        [4 * spread, 10 * spread, 22 * crouch + spread * (-8 + 24 * eLag)],
        [0, 6 * spread, 20 * crouch + spread * (-10 + 30 * wLag)],
        0.82
      );
      const rSp = smooth((u - 0.24) / 0.44);
      applyWing(wingR,
        [8 * down * airborne, 10 * rSp - 6 * down * airborne, 10 * crouch - rSp * (42 + 31 * down)],
        [3 * rSp, 8 * rSp, 18 * crouch + rSp * (-6 + 20 * eLag)],
        [0, 4 * rSp, 16 * crouch + rSp * (-8 + 24 * wLag)],
        0.68
      );

      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], -14 * crouch - (10 + 18 * w) * airborne * clamp(verticalVel * 0.4, -0.5, 1.3), 6.0 * w * Math.sin(flapPhase - i * 0.5), 0);
      }
    }

    if (phase === 'fly') {
      const flapRate = (5.15 + 1.85 * wingSlip) * FLAP;
      flapPhase += dt * flapRate;

      const sL = Math.sin(flapPhase) + 0.24 * Math.sin(2 * flapPhase); // -1 upstroke, +1 power downstroke
      const eL = Math.sin(flapPhase - 0.58);
      const wL = Math.sin(flapPhase - 1.15);

      const bodyBob = Math.sin(flapPhase - 0.35);
      tgtRootOff[1] += 0.036 + 0.028 * bodyBob;

      applyFlightLegs(1.0, 0, bodyBob);

      const strain = wingSlip;
      addDeg(spineLow, -6 + 4.5 * bodyBob, 0, -6 * strain);
      addDeg(torso, -8 - 5.5 * bodyBob, 7 * strain, -8 * strain);
      addDeg(chest, -5 - 4.0 * bodyBob, 8 * strain, -6 * strain);
      addDeg(neckLow, 8 - 5.0 * bodyBob - 5 * strain, 10 * strain, 0);
      addDeg(neckHigh, -7 + 3.5 * bodyBob, 8 * strain, -5 * strain);
      addDeg(head, -6 + 3.0 * bodyBob - 4 * strain, 12 * strain, -6 * strain);

      // Healthy Left Wing: HUGE sweeping bat-dragon beats (-16 deg high fold -> -88 deg deep downstroke!)
      const panic = 1 + 0.22 * strain;
      applyWing(wingL,
        [12 * sL, 12 - 10 * sL, -(52 + 36 * sL * panic)],
        [5, 10, -8 + 28 * eL * panic],
        [0, 6, -12 + 34 * wL * panic],
        0.85
      );

      // Injured Right Wing: flies cleanly at start, then cramps/spasms & collapses as wingSlip rises!
      const spasm = strain * Math.sin(clock * 24.0) * 18;
      const rAmp = 1 - 0.68 * strain;
      applyWing(wingR,
        [10 * sL * rAmp + 10 * strain, 10 * rAmp - 22 * strain, -(50 - 22 * strain + 33 * sL * rAmp) + spasm],
        [4 * rAmp, 8 * rAmp - 16 * strain, (-8 + 25 * eL * rAmp) + 28 * strain + spasm * 0.8],
        [0, 5 * rAmp - 14 * strain, (-10 + 30 * wL * rAmp) + 34 * strain + spasm],
        0.72
      );

      // Banked turn: head looks into the curve, tail swings out of it.
      const bankDeg = clamp(bank, -0.6, 0.6) / DEG;
      addDeg(neckLow, 0, 0.30 * bankDeg, 0);
      addDeg(neckHigh, 0, 0.35 * bankDeg, 0);
      addDeg(head, 0, 0.30 * bankDeg, -0.4 * bankDeg);
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], 0, -0.45 * bankDeg * w, 0);
      }

      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        const pWave = -6 * w * Math.sin(flapPhase - 0.8 - i * 0.55) - clamp(verticalVel * 4.5, -14, 14) * w;
        const yWave = (7.5 + 7.5 * w) * Math.sin(clock * 2.6 - i * 0.65) - 10 * strain * w;
        addDeg(tail[i], pWave, yWave, 0);
      }
    }

    if (phase === 'fall') {
      flapPhase += dt * 7.8;
      const frantic = Math.sin(flapPhase);
      const reach = smooth((u - 0.22) / 0.72);

      tgtRootOff[1] += 0.02 * (1 - u);
      applyFlightLegs(1.0, reach, frantic);

      addDeg(spineLow, 10 * u, -8, -10);
      addDeg(torso, 12 * u, -10, -12);
      addDeg(chest, 6 * u, -8, -8);
      addDeg(neckLow, -10, -10, 6);
      addDeg(neckHigh, -8, -10, 6);
      addDeg(head, -6 + 10 * reach, -12, 8);

      // Healthy left wing flails desperately trying to arrest the fall; injured right wing folds tight in pain
      applyWing(wingL,
        [14 * frantic, 14, -(56 + 34 * frantic)],
        [6, 12, -6 + 30 * Math.sin(flapPhase - 0.5)],
        [0, 8, -10 + 34 * Math.sin(flapPhase - 1.0)],
        0.85
      );
      applyWing(wingR,
        [14, -24, -18 + 14 * Math.sin(clock * 28)],
        [10, -22, 34 + 12 * Math.sin(clock * 28)],
        [6, -18, 38],
        0.65
      );

      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], 22 * w, 14 * w * Math.sin(clock * 11 - i * 0.7), 0);
      }
    }

    if (phase === 'recover') {
      const impact = windowBell(u, 0.0, 0.14, 0.22, 0.64);
      const settle = 1 - smooth((u - 0.55) / 0.45);
      tgtRootOff[1] += -0.095 * impact;
      applyLegSquash(0.95 * impact + 0.18 * settle);

      addDeg(spineLow, 10 * impact, 0, -5 * settle);
      addDeg(torso, 14 * impact, 0, -6 * settle);
      addDeg(chest, 12 * impact, 0, -4 * settle);
      addDeg(neckLow, 16 * impact - 6 * settle, 8 * settle, 0);
      addDeg(neckHigh, 10 * impact - 5 * settle, 10 * settle, 0);
      addDeg(head, -14 * impact + 4 * settle, 12 * settle, 4 * settle);

      // Left wing settles from wide brace; right wing stays tucked gingerly & shudders
      applyWing(wingL, [4 * impact, -8, -46 * impact - 10], [0, 0, 14 * (1 - impact)], [0, 0, 14 * (1 - impact)], 0.7);
      applyWing(wingR, [10, -22, -16 - 5 * Math.sin(clock * 18) * settle], [8, -18, 28], [6, -14, 30], 0.6);

      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], -16 * w * impact, 8 * w * Math.sin(clock * 3.8 - i * 0.55) * settle, 0);
      }
    }

    // =========================================================================
    // 3. EXPRESSIVE DIGGING, SLEEPING UNDERGROUND, WAKING, ROARING, EATING & FIRE
    // =========================================================================
    // Landing: big braking beats with the wings spread wide, legs reach forward for the ground,
    // touchdown at u≈0.72 is absorbed in all four legs, then the wings fold back to rest.
    if (phase === 'land') {
      const air = 1 - smooth((u - 0.62) / 0.16);
      const reach = smooth(u / 0.45) * air;
      const absorb = windowBell(u, 0.64, 0.74, 0.80, 1.0);
      const flare = windowBell(u, 0.25, 0.5, 0.62, 0.78);
      flapPhase += dt * (5.4 * air + 0.4) * FLAP;
      const sL = (Math.sin(flapPhase) + 0.24 * Math.sin(2 * flapPhase)) * (0.35 + 0.45 * air);
      const eL = Math.sin(flapPhase - 0.58), wL = Math.sin(flapPhase - 1.15);
      tgtRootOff[1] += 0.03 * air - 0.08 * absorb;
      applyFlightLegs(air, reach, 0);
      applyLegSquash(0.85 * absorb + 0.15 * (1 - air) * (1 - absorb));

      addDeg(spineLow, -12 * flare + 8 * absorb, 0, 0);
      addDeg(torso, -8 * flare + 10 * absorb, 0, 0);
      addDeg(chest, -4 * flare + 6 * absorb, 0, 0);
      addDeg(neckLow, -8 * air + 14 * absorb, 0, 0);
      addDeg(neckHigh, -4 * air + 6 * absorb, 0, 0);
      addDeg(head, 8 * air - 10 * absorb, 0, 0);

      // Flight beats blend into the resting (guarded) wing posture after touchdown.
      const g = 1 - air;
      applyWing(wingL,
        [12 * sL * air + 2 * g, (14 - 10 * sL) * air - 6 * g, -(58 + 34 * sL) * air - 8 * g],
        [5 * air, 10 * air - 4 * g, (-10 + 26 * eL) * air + 10 * g],
        [0, 6 * air - 3 * g, (-14 + 30 * wL) * air + 12 * g],
        0.85
      );
      applyWing(wingR,
        [10 * sL * air + 5 * g, (12 - 8 * sL) * air - 14 * g, -(54 + 30 * sL) * air - 19 * g],
        [4 * air + 3 * g, 8 * air - 10 * g, (-8 + 24 * eL) * air + 16 * g],
        [0, 5 * air - 6 * g, (-12 + 28 * wL) * air + 18 * g],
        0.72
      );
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], (10 * flare - 14 * absorb) * w, 6 * w * Math.sin(clock * 2.2 - i * 0.6) * air, 0);
      }
    }

    if (phase === 'dig') {
      // Energetic alternating front-paw scrabbling into the mossy earth!
      const digWave = Math.sin(clock * 11.5);
      const digWaveOpp = Math.sin(clock * 11.5 + Math.PI);
      const sink = smooth(u);

      tgtRootOff[1] += -0.055 * (0.4 + 0.6 * sink) + 0.012 * Math.abs(digWave);
      addDeg(spineLow, 14 + 6 * sink, 6 * digWave, 4 * digWave);
      addDeg(torso, 18 + 6 * sink, -7 * digWave, -5 * digWave);
      addDeg(chest, 14, -5 * digWave, 0);
      addDeg(neckLow, 20 * (1 - 0.35 * sink), 6 * digWave, 0);
      addDeg(neckHigh, 14 * (1 - 0.35 * sink), 5 * digWave, 0);
      addDeg(head, 12 + 6 * Math.sin(clock * 11.5), 8 * digWave, 0);

      // Alternating powerful front-leg digging scoops!
      for (const [leg, w] of [[frontL, digWave], [frontR, digWaveOpp]]) {
        const reach = clamp(-w, 0, 1);
        const scoop = clamp(w, 0, 1);
        addDeg(leg.upper, -38 * reach + 34 * scoop, 0, leg.sg * (12 + 8 * reach));
        addDeg(leg.mid, 24 * reach + 56 * scoop, 0, 0);
        addDeg(leg.foot, 28 * scoop - 12 * reach, 0, 0);
      }
      // Hind legs brace wide and push earth backward
      applyLegSquash(0.55);

      // Keep wings tucked neatly in bind-space profile so the burial shader pulls them 100% beneath the mossy soil!
      applyWing(wingL, [4 * (1 - sink), -8 * (1 - sink), -10 * (1 - sink)], [2 * (1 - sink), 0, 12 * (1 - sink)], [0, 0, 10 * (1 - sink)], 0.5);
      applyWing(wingR, [4 * (1 - sink), -8 * (1 - sink), -10 * (1 - sink)], [2 * (1 - sink), 0, 12 * (1 - sink)], [0, 0, 10 * (1 - sink)], 0.5);

      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], -12 * w, 12 * w * Math.sin(clock * 6.5 - i * 0.5), 0);
      }
    }

    if (phase === 'sleep') {
      // Cozy curled deep sleep underground: only mossy stone dorsal crest peeks out & heaves gently!
      tgtRootOff[1] += -0.04 + 0.014 * breath;
      addDeg(spineLow, 4 + 2.5 * breath, 0, 0);
      addDeg(torso, 5 - 3.5 * breath, 0, 0);
      addDeg(chest, 5 + 3.5 * breath, 0, 0);
      addDeg(neckLow, 8, 4, 0);
      addDeg(neckHigh, 6, 4, 0);
      addDeg(head, 6 + 2.5 * breath, 5, 3);
      // Wings stay neutral so burial vertex shader hides them completely underground
      applyWing(wingL, [0, 0, 4 * breath], [0, 0, 0], [0, 0, 0], 0.3);
      applyWing(wingR, [0, 0, 4 * breath], [0, 0, 0], [0, 0, 0], 0.3);
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], -6 * w, 6 * w, 0);
      }
    }

    if (phase === 'wake') {
      // Powerful eruption out of the soil + vigorous dry-dog shake to shed dust!
      const rise = smooth(u);
      const shake = windowBell(u, 0.38, 0.52, 0.78, 0.96) * Math.sin(clock * 24.0);
      tgtRootOff[1] += -0.05 * (1 - rise) + 0.02 * Math.sin(Math.PI * u);
      applyLegSquash(0.65 * (1 - rise));
      addDeg(torso, -10 * Math.sin(Math.PI * u), 8 * shake, 10 * shake);
      addDeg(chest, -8 * Math.sin(Math.PI * u), 10 * shake, 12 * shake);
      addDeg(neckLow, -12 * rise, 12 * shake, 8 * shake);
      addDeg(neckHigh, -8 * rise, 14 * shake, 10 * shake);
      addDeg(head, -10 * Math.sin(Math.PI * u), 18 * shake, 14 * shake);
      applyWing(wingL, [4, -10 + 14 * rise, -34 * (1 - rise) - 14 * Math.abs(shake)], [0, 0, 18 * (1 - rise)], [0, 0, 18 * (1 - rise)], 0.7);
      applyWing(wingR, [8, -16 + 8 * rise, -34 * (1 - rise) - 18], [4, -10, 22], [4, -10, 22], 0.6);
    }

    if (phase === 'angry') {
      // Dramatic dragon roar: inhale recoil -> rear chest up, spread healthy wing, roar wide!
      const inhale = windowBell(u, 0.0, 0.16, 0.20, 0.30);
      const roarEnv = windowBell(u, 0.18, 0.28, 0.76, 0.96);
      const shudder = Math.sin(clock * 26) * roarEnv;
      tgtRootOff[1] += -0.022 * inhale + 0.022 * roarEnv;
      applyLegSquash(0.24 * inhale);
      addDeg(spineLow, 4 * inhale - 6 * roarEnv, 0, 0);
      addDeg(torso, 7 * inhale - 12 * roarEnv, 0, 2.5 * shudder);
      addDeg(chest, 6 * inhale - 11 * roarEnv, 0, 0);
      addDeg(neckLow, 8 * inhale - 16 * roarEnv, 0, 0);
      addDeg(neckHigh, -6 * inhale - 12 * roarEnv, 0, 0);
      addDeg(head, -12 * inhale - 10 * roarEnv + 3.0 * shudder, 4.0 * Math.sin(clock * 10) * roarEnv, 0);
      applyWing(wingL, [-4 * roarEnv, 14 * roarEnv, -38 * roarEnv], [0, 10 * roarEnv, -12 * roarEnv], [0, 8 * roarEnv, -14 * roarEnv], 0.75);
      applyWing(wingR, [6 * roarEnv, -8 * roarEnv, -16 * roarEnv], [4 * roarEnv, -8 * roarEnv, 14 * roarEnv], [0, -6 * roarEnv, 14 * roarEnv], 0.55);
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], 8 * w * roarEnv, 12 * w * Math.sin(clock * 7.5 - i * 0.6) * roarEnv, 0);
      }
    }

    if (phase === 'grumble') {
      const env = windowBell(u, 0.05, 0.18, 0.80, 0.96);
      const huff = Math.sin(age * 9.5) * env;
      addDeg(chest, 4 * env, 0, 0);
      addDeg(neckLow, 6 * env, 9 * Math.sin(age * 3.8) * env, 0);
      addDeg(head, 5 * env + 3.5 * huff, 14 * Math.sin(age * 4.2) * env, 4 * huff);
    }

    if (phase === 'eat') {
      const dip = windowBell(u, 0.04, 0.18, 0.78, 0.96);
      const chomp = Math.sin(age * 12.5) * dip;
      tgtRootOff[1] += -0.025 * dip;
      applyLegSquash(0.22 * dip);
      addDeg(torso, 10 * dip, 0, 0);
      addDeg(chest, 12 * dip, 0, 0);
      addDeg(neckLow, 20 * dip, 0, 0);
      addDeg(neckHigh, 16 * dip + 4 * chomp, 0, 0);
      addDeg(head, 14 * dip + 6 * chomp, 5 * Math.sin(age * 6) * dip, 0);
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], -4 * w * dip, 10 * w * Math.sin(clock * 5.2 - i * 0.55) * dip, 0);
      }
    }

    if (phase === 'purr') {
      const env = windowBell(u, 0.05, 0.20, 0.80, 0.98);
      const happy = Math.sin(clock * 4.6) * env;
      addDeg(torso, -4 * env, 4 * happy, 0);
      addDeg(neckLow, -6 * env, 6 * happy, 0);
      addDeg(head, -6 * env + 3 * Math.sin(clock * 7.5) * env, 8 * happy, 5 * happy);
      // Proud little happy bounce of healthy left wing!
      applyWing(wingL, [0, 6 * env, -(14 + 12 * Math.sin(clock * 8.5)) * env], [0, 4 * env, -8 * env], [0, 0, -8 * env], 0.65);
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], -4 * w * env, 14 * w * Math.sin(clock * 5.0 - i * 0.55) * env, 0);
      }
    }

    if (phase === 'fire') {
      const inhale = windowBell(u, 0.0, 0.20, 0.24, 0.36);
      const blast = windowBell(u, 0.22, 0.32, 0.72, 0.96);
      const recoil = windowBell(u, 0.26, 0.36, 0.42, 0.68);
      tgtRootOff[2] -= 0.028 * recoil + 0.015 * inhale;
      tgtRootOff[1] += 0.018 * inhale - 0.016 * recoil;
      applyLegSquash(0.22 * blast + 0.16 * inhale);
      addDeg(torso, -10 * inhale + 6 * recoil, 0, 0);
      addDeg(chest, -8 * inhale + 6 * recoil, 0, 0);
      addDeg(neckLow, -16 * inhale + 12 * recoil - 8 * blast, 0, 0);
      addDeg(neckHigh, -12 * inhale + 8 * recoil - 8 * blast, 0, 0);
      addDeg(head, -10 * inhale - 12 * blast + 6 * recoil, 0, 0);
      applyWing(wingL, [-6 * blast, 16 * blast, -(36 * blast + 14 * inhale)], [0, 10 * blast, -14 * blast], [0, 6 * blast, -14 * blast], 0.75);
      applyWing(wingR, [6 * blast, -10 * blast, -12 * blast], [4 * blast, -8 * blast, 18 * blast], [0, -6 * blast, 18 * blast], 0.55);
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], 8 * w * blast, 10 * w * Math.sin(clock * 8.5 - i * 0.55) * blast, 0);
      }
    }

    // Optional head/neck aim offset (for mini-games / looking at targets)
    if (Math.abs(aimYaw) > 0.005 || Math.abs(aimPitch) > 0.005) {
      const aY = clamp(aimYaw / DEG, -45, 45);
      const aP = clamp(aimPitch / DEG, -25, 25);
      addDeg(chest, -aP * 0.15, aY * 0.16, 0);
      addDeg(neckLow, -aP * 0.22, aY * 0.24, 0);
      addDeg(neckHigh, -aP * 0.25, aY * 0.26, 0);
      addDeg(head, -aP * 0.38, aY * 0.34, aY * 0.06);
    }

    // =========================================================================
    // 4. CRITICAL SCAPULA COUNTER-STABILIZATION
    // Because bone_16 (frontL) & bone_12 (frontR) are children of tripo::Head_1,
    // subtract neckLow + neckHigh rotations from both scapulas so turning or
    // lifting the head NEVER swings or lifts Kochkar's front legs!
    // =========================================================================
    // (No longer needed: the shoulder blades now hang on the chest, see createDragonMotion.)

    // =========================================================================
    // 4b. BABY CHARACTER: bouncy steps, nodding head, wagging tail, curious tilts,
    //     little wing flutters. Scaled by PLAY (0 for the heavy elder).
    // =========================================================================
    if (PLAY > 0 && !isAirborne && phase !== 'dig' && phase !== 'sleep') {
      const walkAmt = isWalking ? clamp(smoothSpeed, 0, 1) : 0;
      const step = gaitPhase * Math.PI * 4;                       // two little hops per stride
      const hop = Math.abs(Math.sin(step));
      tgtRootOff[1] += PLAY * walkAmt * 0.018 * hop;
      addDeg(spineLow, -PLAY * walkAmt * 3 * Math.cos(step), 0, 0);
      addDeg(neckLow, PLAY * walkAmt * 5 * Math.sin(step + 0.6), 0, 0);
      addDeg(head, -PLAY * walkAmt * 6 * Math.sin(step + 0.9), 0, 0);
      // happy tail, always a little on the go
      const wagHz = 1.4 + 2.2 * walkAmt + (phase === 'purr' ? 2.5 : 0);
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], 0, PLAY * (7 + 9 * walkAmt) * w * Math.sin(clock * wagHz * Math.PI * 2 - i * 0.7), 0);
      }
      // curious head tilt now and then while standing
      nextTilt -= dt;
      if (nextTilt <= 0) { nextTilt = 3 + Math.random() * 4; tiltT = 0; tilt = (Math.random() < 0.5 ? -1 : 1) * (12 + Math.random() * 8); }
      tiltT += dt;
      const tiltEnv = Math.sin(Math.PI * clamp(tiltT / 1.6, 0, 1));
      addDeg(head, 0, 0, PLAY * (1 - walkAmt) * tilt * tiltEnv);
      addDeg(neckHigh, -PLAY * (1 - walkAmt) * 4 * tiltEnv, 0, 0);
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
      if (phase === 'purr') { addDeg(torso, 0, 0, PLAY * 5 * Math.sin(clock * 9)); addDeg(head, 0, PLAY * 6 * Math.sin(clock * 4.5), 0); }
    }

    // =========================================================================
    // 5. JAW ARTICULATION (SYNCED TO ELEVENLABS VOICES + EAT + FIRE + SNORE)
    // =========================================================================
    let jawDeg = 0;
    const vActive = voiceSignal && voiceSignal.active;
    const vKey = vActive ? voiceSignal.key : null;
    const vLevel = vActive ? voiceSignal.level : 0;

    if (vKey === 'roar' || phase === 'angry') {
      const env = phase === 'angry' ? windowBell(u, 0.06, 0.22, 0.74, 0.96) : 1;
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
    // 6. SMOOTH BLEND & APPLY TO ALL 64 BONES IN BIND-WORLD BASIS
    // =========================================================================
    const blendRate = (phase === 'recover' || phase === 'fall' || phase === 'dig' || phase === 'fire' || phase === 'land') ? 15.0 : (isWalking ? 8.2 : 9.5);
    const alpha = dt > 0 ? 1 - Math.exp(-dt * blendRate) : 1;
    const jawAlpha = dt > 0 ? 1 - Math.exp(-dt * 22.0) : 1;

    if (!isAirborne && phase !== 'dig' && phase !== 'sleep') applyLegFlex();

    // tripo::1_Left_Limb_3 is also skinned to belly vertices; full rotation drags the belly into the moss.
    const weak = weakHindFoot && hindL.lower ? records.get(hindL.lower) : null;
    if (weak) { weak.tgt[0] *= 0.3; weak.tgt[1] *= 0.3; weak.tgt[2] *= 0.3; }

    if (NECK !== 1) for (const b of [neckLow, neckHigh]) { const r = b && records.get(b); if (r) { r.tgt[0] *= NECK; r.tgt[1] *= NECK; r.tgt[2] *= NECK; } }

    for (const r of records.values()) {
      const k = r.node === jaw ? jawAlpha : alpha;
      r.cur[0] += (r.tgt[0] - r.cur[0]) * k;
      r.cur[1] += (r.tgt[1] - r.cur[1]) * k;
      r.cur[2] += (r.tgt[2] - r.cur[2]) * k;

      tmpEuler.set(r.cur[0] * DEG, r.cur[1] * DEG, r.cur[2] * DEG, 'ZYX');
      tmpQ.setFromEuler(tmpEuler);
      tmpQ2.copy(r.restQuat).multiply(r.worldQuatInv).multiply(tmpQ).multiply(r.worldQuat);
      r.node.quaternion.copy(tmpQ2);
    }

    if (rootRec) {
      curRootOff[0] += (tgtRootOff[0] - curRootOff[0]) * alpha;
      curRootOff[1] += (tgtRootOff[1] - curRootOff[1]) * alpha;
      curRootOff[2] += (tgtRootOff[2] - curRootOff[2]) * alpha;
      tmpVec.set(curRootOff[0], curRootOff[1], curRootOff[2]).applyQuaternion(rootRec.parentWorldQuatInv);
      rootRec.node.position.copy(rootRec.restPos).add(tmpVec);
    }

    return { jawDeg: lastJawDeg, wingSlip: lastWingSlip, gaitPhase, flapPhase };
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
    tuck: TUCK,
    setStride: v => { STRIDE_WORLD = v; },
    setFlap: v => { FLAP = v; },
    setPlayful: v => { PLAY = v; },
    setBody: ({ neck = 1, tuck = 1 } = {}) => { NECK = neck; TUCKK = tuck; },
    legFlex,
    nodes: { root, spineLow, torso, chest, neckLow, neckHigh, head, jaw, muzzle, palate, wingL, wingR, frontL, frontR, hindL, hindR, tail }
  };
}
