import * as T from 'three';

const DEG = Math.PI / 180;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = x => {
  x = clamp(x, 0, 1);
  return x * x * (3 - 2 * x);
};
const windowBell = (t, a, b, c, d) => smooth((t - a) / Math.max(1e-5, b - a)) * (1 - smooth((t - c) / Math.max(1e-5, d - c)));
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * Procedural 64-bone rig animator for Kochkar.
 * Uses bind-pose world basis frames identical to animate.py so all Euler degrees
 * operate cleanly in model space (+X = dragon's left, +Y = up, +Z = forward).
 */
export function createDragonMotion(dragonScene) {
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

  const byName = name => dragonScene.getObjectByName(name) || null;
  const jaw = byName('Jaw_Kochkar');
  const muzzle = byName('Muzzle_FireSocket');
  const palate = byName('Palate');
  const fireballFx = byName('Fireball_FX');
  if (fireballFx) fireballFx.scale.set(0, 0, 0);

  // Verify spine chain both by Tripo bone name and by walking upward from Jaw_Kochkar.
  const head = byName('bone_5') || jaw?.parent || null;
  const neckHigh = byName('bone_14') || head?.parent || null;
  const neckLow = byName('bone_15') || neckHigh?.parent || null;
  const chest = byName('bone_39') || neckLow?.parent || null;
  const torso = byName('bone_51') || chest?.parent || null;
  const spineLow = byName('bone_61') || torso?.parent || null;
  const root = byName('bone_62') || spineLow?.parent || null;

  const tail = [4, 3, 2, 1, 0].map(i => byName('bone_' + i)).filter(Boolean);

  function collectDescendantBones(node, maxDepth = 2) {
    const out = [];
    if (!node) return out;
    function walk(n, d) {
      if (d > maxDepth) return;
      for (const c of n.children) {
        if (c.isBone) {
          out.push({ bone: c, depth: d });
          walk(c, d + 1);
        }
      }
    }
    walk(node, 1);
    return out;
  }

  // Left wing (+X, healthy) and Right wing (-X, injured/lame)
  const wingL = {
    sg: 1,
    shoulder: byName('bone_32'),
    elbow: byName('bone_31'),
    wrist: byName('bone_28'),
    fingers: collectDescendantBones(byName('bone_28'), 2)
  };
  const wingR = {
    sg: -1,
    shoulder: byName('bone_24'),
    elbow: byName('bone_23'),
    wrist: byName('bone_20'),
    fingers: collectDescendantBones(byName('bone_20'), 2)
  };

  // Front legs (upper, mid/elbow, foot/wrist)
  const frontL = { upper: byName('bone_12'), mid: byName('bone_11'), foot: byName('bone_10'), sg: 1, id: 'LF' };
  const frontR = { upper: byName('bone_8'), mid: byName('bone_7'), foot: byName('bone_6'), sg: -1, id: 'RF' };

  // Hind legs (upper/thigh, mid/knee, extra/hock, lower/paw)
  const hindL = { upper: byName('bone_60'), mid: byName('bone_59'), extra: byName('bone_50'), lower: byName('bone_49'), sg: 1, id: 'LH' };
  const hindR = { upper: byName('bone_56'), mid: byName('bone_55'), extra: byName('bone_45'), lower: byName('bone_44'), sg: -1, id: 'RH' };

  const allControlled = [
    root, spineLow, torso, chest, neckLow, neckHigh, head, jaw,
    ...tail,
    wingL.shoulder, wingL.elbow, wingL.wrist, ...wingL.fingers.map(f => f.bone),
    wingR.shoulder, wingR.elbow, wingR.wrist, ...wingR.fingers.map(f => f.bone),
    frontL.upper, frontL.mid, frontL.foot,
    frontR.upper, frontR.mid, frontR.foot,
    hindL.upper, hindL.mid, hindL.extra, hindL.lower,
    hindR.upper, hindR.mid, hindR.extra, hindR.lower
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

  // Persistent animation state for continuity across phases
  let clock = 0;
  let gaitPhase = 0;         // Continuous stride cycles [0, 1) driven by world distance
  let prevGaitPhase = 0;
  let flapPhase = 0;         // Continuous wingbeat angle (rad) across takeoff -> fly -> fall
  let smoothSpeed = 0;       // Smoothed walking speed factor [0..1]
  let smoothTurn = 0;        // Smoothed normalized yaw velocity [-1..1]
  let lastHeight = 0;
  let verticalVel = 0;       // Smoothed vertical velocity for tail drag & neck bob
  let idleGazeTimer = 2.6;
  let gazeTargetYaw = 0;
  let gazeTargetPitch = 0;
  let gazeYaw = 0;
  let gazePitch = 0;
  let wingTwitchTimer = 4.2;
  let wingTwitchAge = 99;
  let lastJawDeg = 0;
  let lastWingSlip = 0;

  // Four distinct paw touchdown phases in the lateral-sequence walk cycle:
  // RH (0.00) -> RF (0.24) -> LH (0.50) -> LF (0.74)
  const PAW_OFFSETS = { RH: 0.00, RF: 0.24, LH: 0.50, LF: 0.74 };
  const STRIDE_WORLD = 0.94; // Tuned to Kochkar's 3.55x scaled leg arc so planted paws do not slide

  function crossedPhase(prevP, curP, threshold) {
    const a = ((prevP - threshold) % 1 + 1) % 1;
    const b = ((curP - threshold) % 1 + 1) % 1;
    return b < a;
  }

  // Evaluate one front leg in the 4-beat cycle: duty = 0.66 stance, 0.34 swing
  function applyFrontLeg(leg, cyclePos, amp, turnLean) {
    const duty = 0.66;
    const s = ((cyclePos % 1) + 1) % 1;
    let upperX = 0, midX = 0, footX = 0, upperZ = 0;
    if (s < duty) {
      // Stance: linear sweep from confident forward plant (-20 deg) to rear push (+18 deg)
      const p = s / duty;
      upperX = lerp(-20.5, 18.5, p);
      // Slight heavy cushioning flex right after plant (p in 0..0.28)
      const cushion = Math.sin(clamp(p / 0.32, 0, 1) * Math.PI);
      midX = -6.5 * cushion + 2.0 * smooth((p - 0.65) / 0.35);
      // Keep paw pad flat against ground throughout stance
      footX = -(upperX + midX) * 0.52;
      upperZ = leg.sg * (2.2 * Math.sin(p * Math.PI) + turnLean * 3.5);
    } else {
      // Swing: lift elbow cleanly, reach forward, pause slightly, then plant firmly
      const u = (s - duty) / (1 - duty);
      const reach = smooth(clamp(u / 0.86, 0, 1));
      const plantDrop = smooth((u - 0.82) / 0.18);
      upperX = lerp(18.5, -23.5, reach) + 3.0 * plantDrop;
      const lift = Math.sin(Math.PI * Math.pow(u, 0.85));
      midX = -35.0 * lift * (1 - 0.78 * plantDrop);
      footX = 20.0 * Math.sin(Math.PI * u) * (1 - plantDrop);
      upperZ = leg.sg * (-2.8 * lift + turnLean * 4.0);
    }
    addDeg(leg.upper, upperX * amp, 0, upperZ * amp);
    addDeg(leg.mid, midX * amp, 0, 0);
    addDeg(leg.foot, footX * amp, 0, 0);
  }

  // Evaluate one hind leg: strong rear push-off in late stance, crisp flexion in swing
  function applyHindLeg(leg, cyclePos, amp, turnLean) {
    const duty = 0.66;
    const s = ((cyclePos % 1) + 1) % 1;
    let upperX = 0, midX = 0, extraX = 0, lowerX = 0, upperZ = 0;
    if (s < duty) {
      const p = s / duty;
      // Asymmetric drive: plants at -15 deg, drives strongly back to +26 deg!
      upperX = lerp(-15.5, 26.5, Math.pow(p, 0.94));
      const absorb = Math.sin(clamp(p / 0.34, 0, 1) * Math.PI);
      const push = smooth((p - 0.56) / 0.44);
      // Knee absorbs weight early, then extends hard during rear push-off
      midX = -9.0 * absorb + 11.5 * push;
      // Hock/ankle pushes powerfully off the ground at toe-off
      extraX = upperX * 0.45 + 15.0 * Math.sin(Math.PI * push);
      lowerX = -(upperX * 0.35) + 12.0 * push;
      upperZ = leg.sg * (2.5 * Math.sin(p * Math.PI) - turnLean * 3.0);
    } else {
      const u = (s - duty) / (1 - duty);
      const swing = smooth(u);
      const lift = Math.sin(Math.PI * Math.pow(u, 0.88));
      upperX = lerp(26.5, -15.5, swing);
      midX = -34.0 * lift;
      extraX = -14.0 * lift;
      lowerX = 18.0 * lift;
      upperZ = leg.sg * (-3.0 * lift - turnLean * 3.5);
    }
    addDeg(leg.upper, upperX * amp, 0, upperZ * amp);
    addDeg(leg.mid, midX * amp, 0, 0);
    addDeg(leg.extra, extraX * amp, 0, 0);
    addDeg(leg.lower, lowerX * amp, 0, 0);
  }

  // Multi-joint wing helper: shoulder -> elbow -> wrist -> phalanges with phase lag
  function applyWing(wing, shoulderDeg, elbowDeg, wristDeg, fingerScale = 0.55) {
    const sg = wing.sg;
    addDeg(wing.shoulder, shoulderDeg[0], sg * shoulderDeg[1], -sg * shoulderDeg[2]);
    addDeg(wing.elbow, elbowDeg[0], sg * elbowDeg[1], -sg * elbowDeg[2]);
    addDeg(wing.wrist, wristDeg[0], sg * wristDeg[1], -sg * wristDeg[2]);
    for (const f of wing.fingers) {
      const k = f.depth === 1 ? fingerScale : fingerScale * 0.65;
      addDeg(f.bone, wristDeg[0] * k * 0.4, sg * wristDeg[1] * k * 0.5, -sg * wristDeg[2] * k);
    }
  }

  // Apply crouch / squash to all 4 legs smoothly (amount in 0..1) keeping paws planted under joints
  function applyLegSquash(amount, frontReach = 0, hindPush = 0) {
    if (amount <= 1e-4 && Math.abs(frontReach) <= 1e-4 && Math.abs(hindPush) <= 1e-4) return;
    for (const leg of [frontL, frontR]) {
      // Front elbow folds backward (+upper) while forearm angles forward (-mid) so paw stays planted
      addDeg(leg.upper, 21 * amount + frontReach, 0, leg.sg * 7 * amount);
      addDeg(leg.mid, -38 * amount - frontReach * 0.35, 0, 0);
      addDeg(leg.foot, 17 * amount, 0, 0);
    }
    for (const leg of [hindL, hindR]) {
      // Hind knee bends forward (-upper), shin folds back (+mid), hock/paw stays flat
      addDeg(leg.upper, -22 * amount + hindPush, 0, leg.sg * 6 * amount);
      addDeg(leg.mid, 38 * amount - hindPush * 0.35, 0, 0);
      addDeg(leg.extra, -18 * amount + hindPush * 0.55, 0, 0);
      addDeg(leg.lower, 6 * amount + hindPush * 0.35, 0, 0);
    }
  }

  // Apply flight tucked legs (tuck in 0..1, reach in 0..1 for landing anticipation)
  function applyFlightLegs(tuck, reach = 0, airBob = 0) {
    const t = clamp(tuck * (1 - reach * 0.85), 0, 1);
    for (const leg of [frontL, frontR]) {
      addDeg(leg.upper, 40 * t - 26 * reach + 3.5 * airBob, 0, leg.sg * (-6 * t + 4 * reach));
      addDeg(leg.mid, -64 * t - 10 * reach - 4.0 * airBob, 0, 0);
      addDeg(leg.foot, 28 * t + 14 * reach, 0, 0);
    }
    for (const leg of [hindL, hindR]) {
      addDeg(leg.upper, 46 * t - 18 * reach + 4.5 * airBob, 0, leg.sg * (-5 * t + 3 * reach));
      addDeg(leg.mid, -48 * t - 12 * reach - 3.5 * airBob, 0, 0);
      addDeg(leg.extra, 24 * t - 6 * reach, 0, 0);
      addDeg(leg.lower, 22 * t + 8 * reach, 0, 0);
    }
  }

  function update(dt, state) {
    const {
      phase = 'idle',
      age = 0,
      limit = 1,
      u = 0,
      stepDist = 0,       // Actual planar distance moved this frame (world units)
      turnRate = 0,       // Angular velocity rad/s (positive = turning left/+Y)
      height = 0,         // Current carrier height above ground (world units)
      wingSlip = 0,       // 0..1 bad wing faltering factor
      voiceSignal = null, // { active, key, level, progress }
      aimYaw = 0,         // Optional head/neck aim offset in rad (for minigames)
      aimPitch = 0,       // Optional head/neck pitch offset in rad (+ = look up)
      gamePose = null,    // Optional minigame override: { mode, openAmt, chewAmt, fireU, react, proud }
      onFootstep = null   // Callback(pawId, isFront, worldPos)
    } = state;

    clock += dt;
    lastWingSlip = wingSlip;

    // Track vertical velocity for realistic tail drag and wing-beat follow-through
    const rawVy = dt > 1e-4 ? (height - lastHeight) / dt : 0;
    lastHeight = height;
    verticalVel += (clamp(rawVy, -4.5, 4.5) - verticalVel) * (1 - Math.exp(-dt * 8));

    // Smooth turn rate for mass-aware body anticipation and lag
    const normTurn = clamp(turnRate / 1.4, -1, 1);
    smoothTurn += (normTurn - smoothTurn) * (1 - Math.exp(-dt * 6.5));

    // Distance-coupled stride phase (+ gentle stepping when pivoting heavily in place)
    const isWalking = phase === 'walk' || phase === 'seek';
    const pivotStep = (!isWalking && ['idle', 'game_fire', 'game_berry'].includes(phase))
      ? Math.abs(turnRate) * 0.22 * dt
      : 0;
    const rawSpeed = isWalking ? clamp(stepDist / Math.max(1e-4, dt * 0.48), 0, 1.45) : 0;
    const targetMoveAmp = isWalking ? clamp(rawSpeed + Math.abs(normTurn) * 0.35, 0.25, 1.15) : clamp(Math.abs(turnRate) * 0.42, 0, 0.55);
    smoothSpeed += (targetMoveAmp - smoothSpeed) * (1 - Math.exp(-dt * 9.0));

    prevGaitPhase = gaitPhase;
    if (isWalking) {
      const turnStride = Math.abs(turnRate) * 0.16 * dt;
      gaitPhase = (gaitPhase + (stepDist / STRIDE_WORLD) + turnStride) % 1;
    } else if (pivotStep > 0) {
      gaitPhase = (gaitPhase + pivotStep) % 1;
    }

    // Fire exact paw-contact callbacks when walking
    if (isWalking && onFootstep && stepDist > 1e-5) {
      for (const [pawId, off] of Object.entries(PAW_OFFSETS)) {
        if (crossedPhase(prevGaitPhase, gaitPhase, off)) {
          const isFront = pawId === 'LF' || pawId === 'RF';
          const pawBone = pawId === 'LF' ? frontL.foot : pawId === 'RF' ? frontR.foot : pawId === 'LH' ? hindL.lower : hindR.lower;
          const worldPos = new T.Vector3();
          if (pawBone) pawBone.getWorldPosition(worldPos);
          onFootstep(pawId, isFront, worldPos);
        }
      }
    }

    // Update rare idle glance & injured wing twitch timers
    idleGazeTimer -= dt;
    if (idleGazeTimer <= 0) {
      idleGazeTimer = 3.6 + Math.random() * 3.4;
      if (Math.random() < 0.72) {
        gazeTargetYaw = (Math.random() * 2 - 1) * 19;
        gazeTargetPitch = (Math.random() * 2 - 1) * 7 - 1.5;
      } else {
        gazeTargetYaw = 0;
        gazeTargetPitch = 0;
      }
    }
    const glanceRate = phase === 'idle' ? 2.2 : 5.5;
    const useGaze = phase === 'idle' ? 1 : 0;
    gazeYaw += (gazeTargetYaw * useGaze - gazeYaw) * (1 - Math.exp(-dt * glanceRate));
    gazePitch += (gazeTargetPitch * useGaze - gazePitch) * (1 - Math.exp(-dt * glanceRate));

    wingTwitchTimer -= dt;
    wingTwitchAge += dt;
    if (wingTwitchTimer <= 0) {
      wingTwitchTimer = 5.5 + Math.random() * 5.0;
      wingTwitchAge = 0;
    }
    const idleBadWingTwitch = wingTwitchAge < 0.85 ? Math.sin((wingTwitchAge / 0.85) * Math.PI) * Math.sin(wingTwitchAge * 16) : 0;

    clearTargets();

    // Base breathing (present in all ground/idle states, slower in sleep)
    const breathFreq = phase === 'sleep' ? 1.15 : (phase === 'recover' ? 3.2 : 1.65);
    const breath = Math.sin(clock * breathFreq);
    const breathAmp = phase === 'sleep' ? 1.45 : (phase === 'recover' ? 1.6 : 1.0);
    const isAirborne = phase === 'takeoff' || phase === 'fly' || phase === 'fall';

    if (!isAirborne) {
      tgtRootOff[1] += 0.0045 * breath * breathAmp;
      addDeg(torso, -1.2 * breath * breathAmp, 0, 0);
      addDeg(chest, 1.5 * breath * breathAmp, 0, 0);
      addDeg(neckLow, -0.9 * breath * breathAmp, 0, 0);
      addDeg(head, 0.8 * breath * breathAmp, 0, 0);
      // Healthy left wing breathes gently; injured right wing sits subtly lower/guarded
      applyWing(wingL, [0, 0, 2.6 * breath * breathAmp], [0, 0, 1.4 * breath], [0, 0, 0.9 * breath]);
      applyWing(wingR,
        [1.5, -2.5, -4.5 + 1.4 * breath * breathAmp + 2.8 * idleBadWingTwitch],
        [1.5, 4.0, -5.5 + 3.5 * idleBadWingTwitch],
        [0, 3.0, -4.0 + 4.5 * idleBadWingTwitch]
      );
    }

    // Idle subtle glances & lazy tail wave
    if (phase === 'idle' || phase === 'grumble' || phase === 'purr') {
      addDeg(neckLow, gazePitch * 0.25, gazeYaw * 0.28, 0);
      addDeg(neckHigh, gazePitch * 0.35, gazeYaw * 0.36, 0);
      addDeg(head, gazePitch * 0.40, gazeYaw * 0.36, gazeYaw * 0.08);
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        const tWave = Math.sin(clock * 1.15 - i * 0.55);
        const flick = Math.pow(Math.max(0, Math.sin(clock * 0.38)), 6) * Math.sin(clock * 5.2 - i * 0.8);
        addDeg(tail[i], -1.6 * w * Math.cos(clock * 1.15 - i * 0.5), (3.4 + 3.8 * w) * tWave + 6.5 * w * flick, 0);
      }
    }

    // =========================================================================
    // 1. WALK & MASS-AWARE TURNING
    // =========================================================================
    if (isWalking || smoothSpeed > 0.03) {
      const walkWeight = isWalking ? clamp(smoothSpeed, 0.15, 1.0) : smoothSpeed * 0.65;
      const theta = gaitPhase * Math.PI * 2;
      applyFrontLeg(frontL, gaitPhase - PAW_OFFSETS.LF, walkWeight, smoothTurn);
      applyFrontLeg(frontR, gaitPhase - PAW_OFFSETS.RF, walkWeight, smoothTurn);
      applyHindLeg(hindL, gaitPhase - PAW_OFFSETS.LH, walkWeight, smoothTurn);
      applyHindLeg(hindR, gaitPhase - PAW_OFFSETS.RH, walkWeight, smoothTurn);

      // Weight transfer: double-frequency vertical heave (dip on front plant, rise on hind push)
      const heave = -Math.cos(2 * theta - 0.55);
      // Lateral sway toward whichever side currently bears front stance weight
      const sway = Math.sin(theta - 0.85);
      const hipRoll = Math.sin(theta + 0.4);
      const shoulderRoll = Math.sin(theta - 1.15);

      tgtRootOff[0] += 0.014 * sway * walkWeight;
      tgtRootOff[1] += (0.0085 * heave - 0.006) * walkWeight;

      // Pelvis & torso counter-torsion (heavy lizard/dragon walk)
      addDeg(spineLow, 2.4 * heave * walkWeight, -5.0 * sway * walkWeight, 3.8 * hipRoll * walkWeight);
      addDeg(torso, -2.0 * heave * walkWeight, 5.5 * sway * walkWeight, -4.6 * shoulderRoll * walkWeight);
      addDeg(chest, 1.6 * heave * walkWeight, 3.2 * sway * walkWeight, -2.8 * shoulderRoll * walkWeight);

      // Head stabilization with heavy forward purposeful bob
      addDeg(neckLow, 3.2 * heave * walkWeight, -3.5 * sway * walkWeight, 0);
      addDeg(neckHigh, -2.6 * heave * walkWeight, -2.5 * sway * walkWeight, 0);
      addDeg(head, -1.8 * heave * walkWeight, 2.0 * sway * walkWeight, 1.8 * sway * walkWeight);

      // Wings bounce heavily with lag; injured right wing droops & bounces more stiffly
      const wingBob = Math.sin(2 * theta - 1.25);
      applyWing(wingL, [0, 0, (4.2 * wingBob + 2.5) * walkWeight], [0, 0, 3.0 * wingBob * walkWeight], [0, 0, 2.2 * wingBob * walkWeight]);
      applyWing(wingR, [2.0 * walkWeight, -3.5 * walkWeight, (2.2 * wingBob - 3.0) * walkWeight], [1.0, 3.0, -3.5 * walkWeight], [0, 2.0, -2.5 * walkWeight]);

      // Heavy counterbalancing tail wave
      for (let i = 0; i < tail.length; i++) {
        const w = 0.65 + 0.55 * (i / Math.max(1, tail.length - 1));
        const phaseLag = theta - i * 0.48 - 0.7;
        addDeg(tail[i], -2.8 * Math.sin(2 * theta - i * 0.4) * walkWeight, 7.2 * w * Math.sin(phaseLag) * walkWeight, 0);
      }
    }

    // Mass-aware turning overlay (head leads, chest twists & banks, tail lags behind!)
    if (Math.abs(smoothTurn) > 0.01 && !isAirborne) {
      const t = smoothTurn;
      addDeg(head, 0, 18.0 * t, -4.5 * t);
      addDeg(neckHigh, 0, 14.0 * t, -3.0 * t);
      addDeg(neckLow, 0, 10.0 * t, -2.0 * t);
      addDeg(chest, 0, 5.5 * t, -3.8 * t);
      addDeg(torso, 0, 4.0 * t, -4.5 * t);
      for (let i = 0; i < tail.length; i++) {
        const lag = 0.65 + 0.5 * (i / Math.max(1, tail.length - 1));
        addDeg(tail[i], 0, -11.5 * t * lag, 0);
      }
    }

    // =========================================================================
    // 2. CONTINUOUS FLIGHT ARC: takeoff -> fly -> fall -> recover
    // =========================================================================
    if (phase === 'takeoff') {
      // Continuous 3-stage takeoff:
      // 0.00..0.38: Deep heavy crouch anticipation & wing coil
      // 0.38..0.68: Explosive hind-leg push-off & multi-joint wing spread
      // 0.68..1.00: First heavy power downstroke lifting seamlessly into flight
      const crouch = windowBell(u, 0.0, 0.24, 0.34, 0.56);
      const launch = smooth((u - 0.34) / 0.34);
      const airborne = smooth((u - 0.44) / 0.42);
      const pushBurst = windowBell(u, 0.30, 0.44, 0.52, 0.72);

      // Advance continuous flap phase smoothly starting at launch
      if (u < 0.36) {
        flapPhase = lerp(-1.35, -1.55, u / 0.36); // Raised coil ready to strike down
      } else {
        flapPhase = -1.55 + ((u - 0.36) / 0.64) * Math.PI * 1.55;
      }

      // Root drops deeply during crouch, then springs up cleanly
      tgtRootOff[1] += -0.068 * crouch + 0.025 * pushBurst + 0.03 * airborne;
      tgtRootOff[2] += -0.022 * crouch + 0.028 * launch;

      // Legs: deep crouch -> explosive hind extension -> clean flight tuck
      applyLegSquash(crouch, 0, 34 * pushBurst);
      applyFlightLegs(airborne, 0, Math.sin(flapPhase));

      // Torso & neck: coils down/back in crouch, then arches & stretches forward into sky
      addDeg(spineLow, 10 * crouch - 8 * airborne, 0, 0);
      addDeg(torso, 12 * crouch - 11 * airborne, 0, 0);
      addDeg(chest, 6 * crouch - 8 * airborne, 0, 0);
      addDeg(neckLow, 14 * crouch - 16 * airborne, 0, 0);
      addDeg(neckHigh, -12 * crouch - 8 * airborne, 0, 0);
      addDeg(head, -16 * crouch + 4 * airborne, 0, 0);

      // Multi-joint wing coil -> explosive multi-joint spread & downstroke
      const spread = smooth((u - 0.22) / 0.42);
      const down = Math.sin(flapPhase) + 0.20 * Math.sin(2 * flapPhase);
      const elbowLag = Math.sin(flapPhase - 0.58);
      const wristLag = Math.sin(flapPhase - 1.10);

      // Left (good) wing: crisp full extension
      applyWing(wingL,
        [-6 * spread + 10 * down * airborne, -10 * spread, -16 * crouch + spread * (36 + 34 * down)],
        [3 * spread, 12 * spread, -14 * crouch + spread * (14 + 26 * elbowLag)],
        [0, 8 * spread, -18 * crouch + spread * (10 + 28 * wristLag)],
        0.65
      );
      // Right (injured) wing: slightly delayed coil & slightly less effortless snap
      const rSpread = smooth((u - 0.26) / 0.44);
      applyWing(wingR,
        [-4 * rSpread + 8 * down * airborne, -8 * rSpread, -12 * crouch + rSpread * (31 + 29 * down)],
        [2 * rSpread, 10 * rSpread, -12 * crouch + rSpread * (10 + 22 * elbowLag)],
        [0, 6 * rSpread, -14 * crouch + rSpread * (6 + 22 * wristLag)],
        0.55
      );

      // Tail braces low on crouch, then whips downward trailing the upward launch
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        const lagPitch = 14 * crouch + (10 + 16 * w) * airborne * clamp(verticalVel * 0.45, -0.5, 1.3);
        addDeg(tail[i], lagPitch, 4.5 * w * Math.sin(flapPhase - i * 0.45), 0);
      }
    }

    if (phase === 'fly') {
      // Continuous wingbeat cadence; accelerates slightly in panic as bad wing falters
      const flapRate = 4.95 + 1.65 * wingSlip;
      flapPhase += dt * flapRate;

      const sL = Math.sin(flapPhase) + 0.22 * Math.sin(2 * flapPhase);
      const eL = Math.sin(flapPhase - 0.58);
      const wL = Math.sin(flapPhase - 1.12);

      // Body bobs counter-phase to power downstroke (rises on downstroke)
      const bodyBob = Math.sin(flapPhase - 0.35);
      tgtRootOff[1] += 0.032 + 0.020 * bodyBob;

      // Legs cleanly tucked back under heavy body
      applyFlightLegs(1.0, 0, bodyBob);

      // Neck stretched proudly forward, undulating gently with wingbeats; strains left as right wing fails
      const strain = wingSlip;
      addDeg(spineLow, -5 + 3.5 * bodyBob, 0, -4 * strain);
      addDeg(torso, -7 - 4.5 * bodyBob, 5 * strain, -6 * strain);
      addDeg(chest, -4 - 3.0 * bodyBob, 6 * strain, -4 * strain);
      addDeg(neckLow, 9 - 4.5 * bodyBob - 5 * strain, 8 * strain, 0);
      addDeg(neckHigh, -7 + 3.5 * bodyBob, 7 * strain, -4 * strain);
      addDeg(head, -5 + 2.5 * bodyBob - 4 * strain, 6 * strain, -5 * strain);

      // Left (healthy) wing: deep, sweeping multi-joint bat/dragon wingbeat; beats harder during slip
      const panicBoost = 1 + 0.24 * strain;
      applyWing(wingL,
        [-7 + 12 * sL, -11 + 6 * sL, (38 + 36 * sL * panicBoost)],
        [4, 14, 10 + 28 * eL * panicBoost],
        [0, 10, 6 + 32 * wL * panicBoost],
        0.72
      );

      // Right (injured) wing: starts straining, then cramps/folds & shudders as wingSlip -> 1!
      const spasm = strain * Math.sin(clock * 23.0) * 11.0;
      const rStrength = 1 - 0.78 * strain;
      const sR = Math.sin(flapPhase - 0.28 * strain);
      const eR = Math.sin(flapPhase - 0.78);
      const wR = Math.sin(flapPhase - 1.35);
      applyWing(wingR,
        [-4 + 9 * sR * rStrength + 14 * strain, -9 + 22 * strain, (32 + 30 * sR) * rStrength - 18 * strain + spasm * 0.5],
        [3 + 10 * strain, 12 + 24 * strain, (8 + 23 * eR) * rStrength - 28 * strain + spasm * 0.8],
        [0, 14 + 34 * strain, (5 + 24 * wR) * rStrength - 32 * strain + spasm],
        0.65
      );

      // Tail trails smoothly behind, lagging vertical velocity & swaying against body roll
      const dragPitch = clamp(verticalVel * 7.5, -18, 22);
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(
          tail[i],
          (2.5 + 5.0 * w) * Math.sin(flapPhase - 0.9 - i * 0.45) + dragPitch * 0.35 * w,
          (4.5 * w * Math.sin(flapPhase * 0.5 - i * 0.5)) - 10 * strain * w,
          0
        );
      }
    }

    if (phase === 'fall') {
      // Bad right wing collapses tightly against flank; healthy left wing flares desperately;
      // legs reach DOWNWARD in second half (u > 0.45) to brace for heavy landing!
      flapPhase += dt * 7.2;
      const reach = smooth((u - 0.42) / 0.52);
      const spasm = Math.sin(clock * 26.0) * 9.0;

      tgtRootOff[1] += 0.025 * (1 - u);
      applyFlightLegs(1.0, reach, Math.sin(flapPhase) * 0.5);

      // Healthy left wing flares high/wide trying to catch air & brake
      applyWing(wingL,
        [-12 + 8 * Math.sin(flapPhase), -14, 18 + 24 * Math.sin(flapPhase)],
        [6, 16, 22 + 16 * Math.sin(flapPhase - 0.4)],
        [0, 12, 24 + 14 * Math.sin(flapPhase - 0.8)],
        0.7
      );
      // Bad right wing locked & folded awkwardly inward
      applyWing(wingR,
        [18, 26, -24 + spasm * 0.4],
        [16, 30, -34 + spasm * 0.7],
        [6, 40, -36 + spasm],
        0.6
      );

      // Neck braces back before impact; tail whips upward behind falling body!
      addDeg(torso, -8 + 14 * reach, 8, -10);
      addDeg(neckLow, -12 + 16 * reach, 10, 0);
      addDeg(neckHigh, -14 + 10 * reach, 8, 0);
      addDeg(head, -10 + 12 * reach, 6, -6);
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], -14 * w - 6 * Math.sin(u * Math.PI), -12 * w, 0);
      }
    }

    if (phase === 'recover') {
      // 0.00..0.28: Heavy impact compression squash
      // 0.28..0.72: Pushes heavy stone body back up, sighs
      // 0.52..0.88: Irritated head shake while guarding injured right wing
      const squash = Math.exp(-Math.pow((u - 0.09) / 0.17, 2)) * (1 - smooth((u - 0.48) / 0.35));
      const guard = 1 - smooth((u - 0.55) / 0.45);
      const shake = windowBell(u, 0.52, 0.62, 0.78, 0.90) * Math.sin(age * 21.0);
      const shudder = guard * Math.sin(clock * 18.0) * 4.5;

      tgtRootOff[1] += -0.072 * squash;
      applyLegSquash(squash * 1.12);

      // Heavy impact head whip downward then slow weary lift + shake
      const headWhip = Math.exp(-Math.pow((u - 0.14) / 0.16, 2));
      addDeg(spineLow, 11 * squash, 0, -4 * guard);
      addDeg(torso, 15 * squash, 0, -5 * guard);
      addDeg(chest, 8 * squash, 0, -3 * guard);
      addDeg(neckLow, 22 * headWhip - 4 * guard, 10 * shake, 0);
      addDeg(neckHigh, 16 * headWhip, 14 * shake, 4 * shake);
      addDeg(head, 12 * headWhip - 6 * (1 - headWhip) * guard, 18 * shake, 7 * shake);

      // Left wing flares out to brake on impact then folds back cleanly
      const flare = Math.exp(-Math.pow((u - 0.12) / 0.22, 2));
      applyWing(wingL, [-4 * flare, -8 * flare, 34 * flare], [2 * flare, 10 * flare, 20 * flare], [0, 8 * flare, 16 * flare], 0.6);
      // Right (injured) wing stays drooped, tucked protectively, trembling slightly
      applyWing(wingR,
        [10 * guard, 16 * guard, -16 * guard + shudder * 0.4],
        [10 * guard, 22 * guard, -22 * guard + shudder * 0.7],
        [4 * guard, 28 * guard, -20 * guard + shudder],
        0.55
      );

      // Tail slaps down on impact and settles
      const tailBounce = Math.exp(-u * 4.2) * Math.sin(u * 14.0);
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], 14 * w * tailBounce, -6 * w * guard, 0);
      }
    }

    // =========================================================================
    // 3. DIG, SLEEP, WAKE, EAT, PURR, GRUMBLE, ANGRY
    // =========================================================================
    if (phase === 'dig') {
      const digCycle = age * 7.5;
      const digEnv = Math.sin(Math.PI * u);
      tgtRootOff[1] -= 0.036 * digEnv;
      addDeg(torso, 12 * digEnv, 4 * Math.sin(digCycle) * digEnv, 0);
      addDeg(neckLow, 16 * digEnv, 0, 0);
      addDeg(neckHigh, 10 * digEnv, 0, 0);
      addDeg(head, 8 * digEnv, 6 * Math.sin(digCycle) * digEnv, 0);
      // Alternating front-paw scraping strokes
      for (const leg of [frontL, frontR]) {
        const ph = digCycle + (leg.sg > 0 ? 0 : Math.PI);
        const s = Math.sin(ph);
        addDeg(leg.upper, (24 * s - 6) * digEnv, 0, leg.sg * 8 * digEnv);
        addDeg(leg.mid, (-26 * Math.max(0, s) - 10) * digEnv, 0, 0);
        addDeg(leg.foot, 18 * s * digEnv, 0, 0);
      }
      applyWing(wingL, [0, 0, -14 * digEnv], [0, 0, -12 * digEnv], [0, 0, -10 * digEnv]);
      applyWing(wingR, [4 * digEnv, 8 * digEnv, -16 * digEnv], [4 * digEnv, 10 * digEnv, -14 * digEnv], [0, 8 * digEnv, -10 * digEnv]);
    }

    if (phase === 'sleep') {
      addDeg(neckLow, 15, 4, 0);
      addDeg(neckHigh, 12, 6, 0);
      addDeg(head, 10 + 1.5 * breath, 5, 4);
      applyLegSquash(0.42);
    }

    if (phase === 'wake') {
      const climb = 1 - smooth(u);
      const shake = windowBell(u, 0.45, 0.56, 0.80, 0.94) * Math.sin(age * 24.0);
      tgtRootOff[1] -= 0.025 * climb;
      applyLegSquash(0.35 * climb);
      addDeg(neckLow, 12 * climb - 6 * (1 - climb), 9 * shake, 0);
      addDeg(neckHigh, 8 * climb, 15 * shake, 6 * shake);
      addDeg(head, 6 * climb, 22 * shake, 9 * shake);
      // Healthy wing gives a little wake-up stretch; bad wing stays cautious
      const stretch = windowBell(u, 0.35, 0.55, 0.72, 0.96);
      applyWing(wingL, [-4 * stretch, -6 * stretch, 16 * stretch], [0, 6 * stretch, 12 * stretch], [0, 4 * stretch, 10 * stretch]);
      applyWing(wingR, [2 * stretch, 4 * stretch, 4 * stretch], [2 * stretch, 8 * stretch, -6 * stretch], [0, 6 * stretch, -6 * stretch]);
    }

    if (phase === 'eat') {
      const dip = windowBell(u, 0.0, 0.22, 0.78, 1.0);
      const chew = Math.sin(age * 11.5);
      addDeg(torso, 6 * dip, 0, 0);
      addDeg(neckLow, 22 * dip + 2.5 * chew * dip, 0, 0);
      addDeg(neckHigh, 14 * dip + 3.0 * chew * dip, 2.5 * Math.cos(age * 5.7) * dip, 0);
      addDeg(head, 8 * dip + 3.5 * chew * dip, 3.0 * Math.cos(age * 5.7) * dip, 0);
      // Tail wags happily while munching berries
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], -2 * w, 10 * w * Math.sin(age * 4.8 - i * 0.45), 0);
      }
    }

    if (phase === 'purr') {
      const env = windowBell(u, 0.0, 0.18, 0.80, 1.0);
      const hum = Math.sin(age * 14.0);
      addDeg(neckLow, -3 * env + 1.5 * Math.sin(age * 2.4) * env, 4 * Math.sin(age * 1.4) * env, 0);
      addDeg(neckHigh, 5 * env, 5 * Math.sin(age * 1.4) * env, 0);
      addDeg(head, 4 * env + 0.8 * hum * env, 4 * Math.sin(age * 1.4) * env, 4 * Math.sin(age * 1.4) * env);
      // Warm contented tail wag
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], -3 * w * env, 11 * w * Math.sin(age * 3.8 - i * 0.45) * env, 0);
      }
    }

    if (phase === 'grumble') {
      const env = windowBell(u, 0.05, 0.22, 0.78, 0.96);
      const lvl = voiceSignal?.key === 'grumble' ? voiceSignal.level : 0.45 * env;
      addDeg(neckLow, 5 * env - 3 * lvl, 4 * Math.sin(age * 3.2) * env, 0);
      addDeg(neckHigh, 4 * env, 6 * Math.sin(age * 3.2) * env, 0);
      addDeg(head, -2 * lvl, 7 * Math.sin(age * 4.5) * env, 3 * Math.sin(age * 4.5) * env);
    }

    if (phase === 'angry') {
      const env = windowBell(u, 0.05, 0.24, 0.72, 0.95);
      const lvl = voiceSignal?.key === 'roar' ? voiceSignal.level : env * 0.8;
      const roarLift = clamp(env * 0.55 + lvl * 0.55, 0, 1);
      tgtRootOff[1] += 0.015 * roarLift;
      addDeg(torso, -7 * roarLift, 0, 0);
      addDeg(chest, -6 * roarLift, 0, 0);
      addDeg(neckLow, -14 * roarLift, 0, 0);
      addDeg(neckHigh, -12 * roarLift, 2.5 * Math.sin(age * 16) * lvl, 0);
      addDeg(head, -10 * roarLift, 3.0 * Math.sin(age * 18) * lvl, 0);
      // Healthy left wing flares dramatically in warning; injured right wing tries to flare then winces!
      applyWing(wingL, [-4 * roarLift, -10 * roarLift, 24 * roarLift], [2 * roarLift, 8 * roarLift, 16 * roarLift], [0, 6 * roarLift, 12 * roarLift], 0.6);
      applyWing(wingR, [2 * roarLift, 4 * roarLift, 7 * roarLift - 6 * Math.sin(age * 11) * lvl], [4 * roarLift, 12 * roarLift, -10 * roarLift], [0, 14 * roarLift, -10 * roarLift], 0.5);
      for (let i = 0; i < tail.length; i++) {
        const w = (i + 1) / tail.length;
        addDeg(tail[i], -6 * w * roarLift, 9 * w * Math.sin(age * 5.2 - i * 0.5) * env, 0);
      }
    }

    // =========================================================================
    // 4. MINIGAME POSE OVERLAYS (Berry Catch & Fire Target Practice)
    // =========================================================================
    if (gamePose) {
      // Head & neck smoothly track aimYaw / aimPitch
      const aYawDeg = clamp(aimYaw / DEG, -48, 48);
      const aPitchDeg = clamp(aimPitch / DEG, -26, 28);
      addDeg(torso, -aPitchDeg * 0.12, aYawDeg * 0.14, -aYawDeg * 0.06);
      addDeg(chest, -aPitchDeg * 0.16, aYawDeg * 0.18, 0);
      addDeg(neckLow, -aPitchDeg * 0.28, aYawDeg * 0.28, 0);
      addDeg(neckHigh, -aPitchDeg * 0.30, aYawDeg * 0.32, 0);
      addDeg(head, -aPitchDeg * 0.30, aYawDeg * 0.26, aYawDeg * 0.06);

      if (gamePose.mode === 'berry') {
        const open = clamp(gamePose.openAmt || 0, 0, 1);
        const chew = clamp(gamePose.chewAmt || 0, 0, 1);
        const proud = clamp(gamePose.proud || 0, 0, 1);
        const miss = clamp(gamePose.miss || 0, 0, 1);
        // Lean head up invitingly when opening mouth for the tossed berry
        addDeg(neckLow, -12 * open + 8 * miss, 0, 0);
        addDeg(neckHigh, -10 * open + 5 * chew * Math.sin(clock * 14), 10 * miss * Math.sin(clock * 18), 0);
        addDeg(head, -8 * open + 6 * chew * Math.sin(clock * 14), 12 * miss * Math.sin(clock * 18), 0);
        tgtRootOff[1] += 0.014 * open - 0.015 * miss;
        // Proud catch: healthy left wing gives an excited happy flap, lame right wing half-lifts and tucks!
        if (proud > 0.01) {
          const fl = Math.sin(clock * 11.0);
          applyWing(wingL, [-4 * proud, -8 * proud, (26 + 18 * fl) * proud], [2 * proud, 8 * proud, (18 + 14 * fl) * proud], [0, 6 * proud, 16 * proud], 0.65);
          applyWing(wingR, [3 * proud, 8 * proud, 5 * proud - 4 * Math.abs(fl) * proud], [4 * proud, 12 * proud, -12 * proud], [0, 16 * proud, -12 * proud], 0.5);
        }
        // Happy anticipating tail sway
        for (let i = 0; i < tail.length; i++) {
          const w = (i + 1) / tail.length;
          addDeg(tail[i], -3 * w, (8 + 8 * proud) * w * Math.sin(clock * (3.2 + 2.6 * proud) - i * 0.5), 0);
        }
      }

      if (gamePose.mode === 'fire') {
        const fu = gamePose.fireU ?? -1; // 0..1 during fire shot animation
        const hitProud = clamp(gamePose.proud || 0, 0, 1);
        // Grounded braced stance: planted firmly because bad wing prevents flying after targets!
        applyLegSquash(0.18);
        if (fu >= 0 && fu <= 1) {
          const inhale = windowBell(fu, 0.0, 0.24, 0.28, 0.42);
          const blast = windowBell(fu, 0.26, 0.36, 0.68, 0.94);
          const recoil = windowBell(fu, 0.30, 0.39, 0.42, 0.68);
          tgtRootOff[2] -= 0.026 * recoil + 0.015 * inhale;
          tgtRootOff[1] += 0.014 * inhale - 0.016 * recoil;
          addDeg(torso, -8 * inhale + 5 * recoil, 0, 0);
          addDeg(neckLow, -14 * inhale + 12 * recoil, 0, 0);
          addDeg(neckHigh, -10 * inhale + 8 * recoil, 0, 0);
          addDeg(head, -8 * inhale - 7 * blast + 6 * recoil, 0, 0);
          // Good left wing braces wide during fire blast; bad right wing stays guarded & twinges slightly
          applyWing(wingL, [-6 * blast, -12 * blast, 28 * blast + 10 * inhale], [3 * blast, 10 * blast, 20 * blast], [0, 8 * blast, 16 * blast], 0.65);
          applyWing(wingR, [6 * blast, 10 * blast, -8 * blast + 4 * Math.sin(clock * 20) * recoil], [6 * blast, 16 * blast, -18 * blast], [0, 18 * blast, -16 * blast], 0.5);
        } else {
          // Alert grounded hunter pose: healthy wing half-poised, bad wing tucked protectively
          applyWing(wingL, [-2, -4, 9 + 14 * hitProud], [0, 4, 6 + 10 * hitProud], [0, 3, 5 + 8 * hitProud], 0.55);
          applyWing(wingR, [4, 10, -10], [4, 14, -14], [0, 16, -12], 0.5);
        }
        for (let i = 0; i < tail.length; i++) {
          const w = (i + 1) / tail.length;
          addDeg(tail[i], -4 * w, (6 + 7 * hitProud) * w * Math.sin(clock * 2.8 - i * 0.5) - aYawDeg * 0.22 * w, 0);
        }
      }
    }

    // =========================================================================
    // 5. JAW ARTICULATION AROUND Jaw_Kochkar (SYNCED TO 3 ELEVENLABS VOICES + EAT + FIRE)
    // =========================================================================
    let jawDeg = 0;
    const vActive = voiceSignal && voiceSignal.active;
    const vKey = vActive ? voiceSignal.key : null;
    const vLevel = vActive ? voiceSignal.level : 0;

    if (gamePose?.mode === 'berry') {
      const open = clamp(gamePose.openAmt || 0, 0, 1);
      const chew = clamp(gamePose.chewAmt || 0, 0, 1);
      jawDeg = Math.max(jawDeg, 41 * open + chew * (7 + 16 * (.5 + .5 * Math.sin(clock * 14.5))));
    }
    if (gamePose?.mode === 'fire' && gamePose.fireU >= 0 && gamePose.fireU <= 1) {
      const fu = gamePose.fireU;
      const inhale = windowBell(fu, 0.0, 0.22, 0.28, 0.42);
      const blast = windowBell(fu, 0.25, 0.35, 0.72, 0.96);
      jawDeg = Math.max(jawDeg, 14 * inhale + 40 * blast + 3 * blast * Math.sin(clock * 26));
    }

    // Distinct amplitude & modulation synced to the three ElevenLabs voices:
    if (vKey === 'roar' || phase === 'angry') {
      const env = phase === 'angry' ? windowBell(u, 0.04, 0.20, 0.74, 0.96) : 1;
      const drive = vKey === 'roar' ? (0.28 + 0.72 * vLevel) : (0.55 + 0.35 * Math.sin(age * 9.5)) * env;
      jawDeg = Math.max(jawDeg, (12 + 27 * drive + 2.5 * Math.sin(clock * 24) * drive) * env);
    }
    if (vKey === 'grumble' || phase === 'grumble') {
      const env = phase === 'grumble' ? windowBell(u, 0.05, 0.18, 0.80, 0.96) : 1;
      const drive = vKey === 'grumble' ? vLevel : (.5 + .5 * Math.sin(age * 11));
      // Noticeably smaller, tighter low-amplitude jaw motion than roar!
      jawDeg = Math.max(jawDeg, (3.2 + 10.5 * drive) * env);
    }
    if (vKey === 'purr' || phase === 'purr') {
      const env = phase === 'purr' ? windowBell(u, 0.05, 0.20, 0.82, 0.98) : 1;
      const drive = vKey === 'purr' ? vLevel : (.5 + .5 * Math.sin(age * 16));
      // Soft contented micro-parting synced to purr rumble
      jawDeg = Math.max(jawDeg, (1.2 + 3.6 * drive) * env);
    }
    if (phase === 'eat') {
      const env = windowBell(u, 0.04, 0.16, 0.82, 0.98);
      // Distinct chewing rhythm: medium-wide bites followed by gentle swallows
      const chewWave = Math.pow(0.5 + 0.5 * Math.sin(age * 11.5), 1.35);
      jawDeg = Math.max(jawDeg, (4.5 + 19.5 * chewWave) * env);
    }
    if (phase === 'sleep') {
      // Slight relaxed exhale parting during deep snore
      jawDeg = Math.max(jawDeg, 2.2 + 2.4 * Math.max(0, breath));
    }
    if (phase === 'fall') {
      // Startled gasp as bad wing fails
      jawDeg = Math.max(jawDeg, 16 * Math.sin(Math.PI * u));
    }
    if (phase === 'recover') {
      // Heavy panting/sigh after landing impact
      const pant = windowBell(u, 0.12, 0.28, 0.65, 0.90);
      jawDeg = Math.max(jawDeg, pant * (7 + 5 * (.5 + .5 * Math.sin(clock * 6.0))));
    }

    jawDeg = clamp(jawDeg, 0, 44);
    lastJawDeg = jawDeg;
    addDeg(jaw, jawDeg, 0, 0);

    // =========================================================================
    // 6. SMOOTH BLEND & APPLY TO ALL BONES IN BIND-WORLD BASIS
    // =========================================================================
    const blendRate = (phase === 'recover' || phase === 'fall' || (gamePose && gamePose.snappy)) ? 18.0 : 11.5;
    const alpha = dt > 0 ? 1 - Math.exp(-dt * blendRate) : 1;
    const jawAlpha = dt > 0 ? 1 - Math.exp(-dt * 22.0) : 1;

    for (const r of records.values()) {
      const k = r.node === jaw ? jawAlpha : alpha;
      r.cur[0] += (r.tgt[0] - r.cur[0]) * k;
      r.cur[1] += (r.tgt[1] - r.cur[1]) * k;
      r.cur[2] += (r.tgt[2] - r.cur[2]) * k;

      tmpEuler.set(r.cur[0] * DEG, r.cur[1] * DEG, r.cur[2] * DEG, 'ZYX');
      tmpQ.setFromEuler(tmpEuler);
      // restQuat * worldQuatInv * rotWorld * worldQuat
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

    return {
      jawDeg: lastJawDeg,
      wingSlip: lastWingSlip,
      gaitPhase,
      flapPhase
    };
  }

  function getMouthWorld(posOut = new T.Vector3(), dirOut = new T.Vector3()) {
    const anchor = muzzle || palate || head;
    if (anchor) {
      anchor.updateWorldMatrix(true, false);
      anchor.getWorldPosition(posOut);
      anchor.getWorldDirection(dirOut);
      // In Kochkar's model, forward is +Z of head/socket
      dirOut.normalize();
    }
    return { pos: posOut, dir: dirOut };
  }

  return {
    update,
    getMouthWorld,
    getJawDeg: () => lastJawDeg,
    nodes: { root, torso, chest, neckLow, neckHigh, head, jaw, muzzle, palate, wingL, wingR, frontL, frontR, hindL, hindR, tail }
  };
}
