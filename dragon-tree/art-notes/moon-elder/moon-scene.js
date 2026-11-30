import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createMoonMotion } from './moon-motion.js';
import { enhanceMoonLook } from './moon-look.js';

const canvas = document.querySelector('canvas');
const moodEl = document.querySelector('#mood');
const data = JSON.parse(document.querySelector('#assets').textContent);
document.querySelector('#assets').remove();

const smooth = x => { x = T.MathUtils.clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const bytes = b => Uint8Array.from(atob(b), c => c.charCodeAt(0)).buffer;

async function main() {
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: isMobile ? 'default' : 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, isMobile ? 1.25 : 1.75));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;

  const scene = new T.Scene();
  scene.fog = new T.FogExp2(0x16122c, 0.022);

  const camera = new T.PerspectiveCamera(36, innerWidth / innerHeight, 0.05, 180);
  camera.position.set(2.4, 2.25, 5.2);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 1.25, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minDistance = 2.2;
  controls.maxDistance = 13.0;
  controls.maxPolarAngle = Math.PI * 0.52;

  // Twilight Lunar Sanctuary Sky Dome
  const skyGeo = new T.SphereGeometry(90, 32, 20);
  const skyMat = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec3 vD; uniform float uTime;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        float h = clamp(vD.y, -0.3, 1.0);
        vec3 zenith = vec3(0.055, 0.045, 0.145);
        vec3 mid = vec3(0.145, 0.105, 0.275);
        vec3 horiz = vec3(0.26, 0.18, 0.36);
        vec3 col = mix(horiz, mid, smoothstep(-0.08, 0.28, h));
        col = mix(col, zenith, smoothstep(0.24, 0.85, h));
        // Soft glowing full moon halo in the upper back sky
        vec3 moonDir = normalize(vec3(-0.35, 0.42, -0.84));
        float md = dot(normalize(vD), moonDir);
        col += vec3(0.95, 0.88, 0.65) * smoothstep(0.9965, 0.9988, md) * 1.3;
        col += vec3(0.55, 0.42, 0.82) * pow(max(0.0, md), 28.0) * 0.45;
        // Crisp round twinkling star pinpoints (never square blocks!)
        vec2 grid = vD.xz / (abs(vD.y) + 0.45) * 34.0;
        vec2 cid = floor(grid);
        vec2 fuv = fract(grid) - 0.5;
        float rnd = hash(cid);
        float starMask = step(0.955, rnd) * smoothstep(0.05, 0.25, vD.y);
        float dotR = smoothstep(0.14, 0.02, length(fuv - (vec2(hash(cid + 3.1), hash(cid + 9.7)) - 0.5) * 0.55));
        float tw = 0.55 + 0.45 * sin(uTime * 2.5 + rnd * 62.8);
        col += vec3(0.98, 0.94, 1.0) * starMask * dotR * tw * 1.1;
        gl_FragColor = vec4(col, 1.0);
      }`
  });
  scene.add(new T.Mesh(skyGeo, skyMat));

  // Studio-grade Lunar Lighting
  const hemi = new T.HemisphereLight(0xd8c8ff, 0x2c2044, 1.35);
  const key = new T.DirectionalLight(0xfff1dc, 2.15);
  key.position.set(-4.5, 8.0, 5.5);
  key.castShadow = true;
  key.shadow.mapSize.set(isMobile ? 1024 : 2048, isMobile ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 0.5, far: 25 });
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.02;
  const rim = new T.DirectionalLight(0xa892ff, 1.35);
  rim.position.set(4.0, 4.5, -6.0);
  const fill = new T.DirectionalLight(0xffdfaa, 0.55);
  fill.position.set(5.0, 2.2, 3.0);
  scene.add(hemi, key, rim, fill);

  // Floating Moonstone Sanctuary Platform + Glowing Runic Ring + Subtle Metric Grid
  const floorGeo = new T.CylinderGeometry(5.6, 4.4, 0.55, 48);
  const floorMat = new T.MeshStandardMaterial({ color: 0x26213d, roughness: 0.82, metalness: 0.08 });
  const platform = new T.Mesh(floorGeo, floorMat);
  platform.position.y = -0.275;
  platform.receiveShadow = true;
  scene.add(platform);

  const runeU = { uTime: { value: 0 }, uPulse: { value: 0 } };
  const runeRing = new T.Mesh(new T.PlaneGeometry(10.8, 10.8), new T.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: runeU,
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec2 vP; uniform float uTime, uPulse;
      void main(){
        float r = length(vP);
        float a = atan(vP.y, vP.x);
        float ring1 = smoothstep(0.06, 0.0, abs(r - 3.65));
        float ring2 = smoothstep(0.04, 0.0, abs(r - 2.15));
        float ticks = smoothstep(0.75, 0.98, cos(a * 24.0 + uTime * 0.15)) * smoothstep(0.18, 0.0, abs(r - 3.40));
        float glow = (ring1 * 0.55 + ring2 * 0.35 + ticks * 0.45) * (0.65 + 0.85 * uPulse);
        vec3 col = mix(vec3(0.68, 0.54, 1.0), vec3(1.0, 0.88, 0.52), 0.35 + 0.45 * uPulse);
        float fade = 1.0 - smoothstep(4.2, 5.3, r);
        gl_FragColor = vec4(col, glow * fade);
      }`
  }));
  runeRing.rotation.x = -Math.PI / 2;
  runeRing.position.y = 0.006;
  scene.add(runeRing);

  // Soft circular glow sprite texture so starlight motes are luminous orbs, never squares!
  const orbCanvas = document.createElement('canvas');
  orbCanvas.width = orbCanvas.height = 64;
  const octx = orbCanvas.getContext('2d');
  const og = octx.createRadialGradient(32, 32, 0, 32, 32, 32);
  og.addColorStop(0, 'rgba(255,250,230,1)');
  og.addColorStop(0.35, 'rgba(220,190,255,0.75)');
  og.addColorStop(1, 'rgba(180,140,255,0)');
  octx.fillStyle = og; octx.fillRect(0, 0, 64, 64);
  const orbTex = new T.CanvasTexture(orbCanvas);

  // Drifting Lunar Starlight Motes
  const moteN = isMobile ? 60 : 120;
  const motePos = new Float32Array(moteN * 3);
  for (let i = 0; i < moteN; i++) {
    const a = Math.random() * Math.PI * 2, rad = 1.4 + Math.random() * 6.2;
    motePos[i * 3] = Math.cos(a) * rad;
    motePos[i * 3 + 1] = 0.2 + Math.random() * 4.5;
    motePos[i * 3 + 2] = Math.sin(a) * rad;
  }
  const moteGeo = new T.BufferGeometry();
  moteGeo.setAttribute('position', new T.BufferAttribute(motePos, 3));
  const motePts = new T.Points(moteGeo, new T.PointsMaterial({ map: orbTex, color: 0xffe8b4, size: 0.16, transparent: true, opacity: 0.82, blending: T.AdditiveBlending, depthWrite: false }));
  scene.add(motePts);

  // ---- Load Upgraded 2K WoW Moon Dragon GLB + Raw Tripo Texture for instant Before/After toggle ----
  const texLoader = new T.TextureLoader();
  const rawTex = data.rawTex ? texLoader.load('data:image/jpeg;base64,' + data.rawTex) : null;
  if (rawTex) { rawTex.colorSpace = T.SRGBColorSpace; rawTex.flipY = false; }

  const novaTexBase = data.nova ? texLoader.load('data:image/webp;base64,' + data.nova) : null;
  if (novaTexBase) {
    novaTexBase.colorSpace = T.SRGBColorSpace;
    novaTexBase.wrapS = novaTexBase.wrapT = T.ClampToEdgeWrapping;
    novaTexBase.minFilter = novaTexBase.magFilter = T.LinearFilter;
  }

  const gltf = await new GLTFLoader().parseAsync(bytes(data.moon), '');
  const model = gltf.scene;
  const rig = createMoonMotion(model);
  const look = enhanceMoonLook(model, rawTex);

  const carrier = new T.Group(), pose = new T.Group();
  carrier.add(pose);
  pose.add(model);
  const SCALE = 3.25;
  pose.scale.setScalar(SCALE);
  // Center body visually over platform (her spine sits around X=+0.06 in model space)
  model.position.set(-0.06, 0, -0.18);
  scene.add(carrier);

  // ---- 102-bone X-Ray Blender-diamond Skeleton Overlay ----
  const skin = model.getObjectByProperty('isSkinnedMesh', true);
  const bones = skin.skeleton.bones;
  const helper = new T.SkeletonHelper(model);
  helper.setColors(new T.Color(0xcfa8ff), new T.Color(0xffe69c));
  Object.assign(helper.material, { depthTest: false, transparent: true, opacity: 0.7 });
  helper.renderOrder = 20;
  helper.visible = false;
  scene.add(helper);

  const jointMat = new T.MeshBasicMaterial({ color: 0xffe28a, depthTest: false, transparent: true, opacity: 0.92 });
  const joints = new T.InstancedMesh(new T.SphereGeometry(0.022, 8, 6), jointMat, bones.length);
  joints.renderOrder = 21; joints.frustumCulled = false; joints.visible = false;
  scene.add(joints);

  const links = bones.filter(b => b.parent && b.parent.isBone).map(b => [b.parent, b]);
  const dia = new T.BufferGeometry();
  {
    const w = 0.45, y = 0.18;
    const vv = [0,0,0, w,y,0, 0,y,w, -w,y,0, 0,y,-w, 0,1,0];
    const ff = [0,1,2,0,2,3,0,3,4,0,4,1,5,2,1,5,3,2,5,4,3,5,1,4];
    dia.setAttribute('position', new T.Float32BufferAttribute(vv, 3));
    dia.setIndex(ff); dia.computeVertexNormals();
  }
  const boneMat = new T.MeshBasicMaterial({ color: 0xd4b2ff, depthTest: false, transparent: true, opacity: 0.72 });
  const boneMesh = new T.InstancedMesh(dia, boneMat, links.length);
  boneMesh.renderOrder = 20; boneMesh.frustumCulled = false; boneMesh.visible = false;
  scene.add(boneMesh);

  let xrayOn = false;
  function setXray(on) {
    xrayOn = !!on;
    helper.visible = joints.visible = boneMesh.visible = xrayOn;
    model.traverse(n => {
      if (!n.isMesh) return;
      for (const m of [].concat(n.material)) {
        if (!m) continue;
        m.transparent = xrayOn;
        m.opacity = xrayOn ? 0.28 : 1.0;
        m.depthWrite = !xrayOn;
        m.needsUpdate = true;
      }
    });
  }

  // ---- Lunar Starlight Spellcast VFX (Arcadia Effects Nova + Starburst Particles) ----
  const fxGroup = new T.Group();
  scene.add(fxGroup);
  const castLight = new T.PointLight(0xd9b8ff, 0, 10, 1.8);
  fxGroup.add(castLight);
  const fxList = [];
  const starGeo = new T.OctahedronGeometry(0.055, 0);

  function spawnLunarNova(origin, scale = 2.45) {
    if (novaTexBase) {
      const t = novaTexBase.clone();
      t.image = novaTexBase.image;
      t.needsUpdate = true;
      t.repeat.set(1 / 4, 1 / 4);
      t.offset.set(0, 1 - 1 / 4);
      const mat = new T.SpriteMaterial({ map: t, color: 0xcba8ff, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.85 });
      const sp = new T.Sprite(mat);
      sp.position.copy(origin);
      sp.scale.setScalar(scale);
      fxGroup.add(sp);
      fxList.push({ kind: 'nova', sp, t, mat, life: 0, dur: 0.95, baseScale: scale });
    }
    const orbSp = new T.Sprite(new T.SpriteMaterial({ map: orbTex, color: 0xffe6a0, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.95 }));
    orbSp.position.copy(origin);
    orbSp.scale.setScalar(scale * 0.75);
    fxGroup.add(orbSp);
    fxList.push({ kind: 'orb', sp: orbSp, mat: orbSp.material, life: 0, dur: 0.65, baseScale: scale * 0.75 });
    for (let i = 0; i < 28; i++) {
      const col = i % 2 ? 0xffe494 : 0xc69bff;
      const mat = new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 1, blending: T.AdditiveBlending, depthWrite: false });
      const m = new T.Mesh(starGeo, mat);
      m.position.copy(origin);
      const a = Math.random() * Math.PI * 2, el = (Math.random() - 0.15) * Math.PI * 0.7;
      const sp = 1.6 + Math.random() * 2.8;
      fxGroup.add(m);
      fxList.push({ kind: 'star', m, mat, vel: new T.Vector3(Math.cos(a) * Math.cos(el) * sp, Math.sin(el) * sp + 0.9, Math.sin(a) * Math.cos(el) * sp), life: 0, dur: 0.8 + Math.random() * 0.6 });
    }
  }

  // ---- Motion State Machine ----
  const st = { phase: 'idle', age: 0, limit: 99, pos: new T.Vector2(), prev: new T.Vector2(), facing: 0.2, height: 0, bank: 0, tilt: 0, dive: 0, clock: 0, walkAngle: 0, flyAngle: 0, castFired: false, landFrom: new T.Vector2(), landH: 0 };
  const phaseNames = {
    idle: 'Спокойно парит в лунном свете',
    walk: 'Грациозная IK-походка (без скольжения)',
    takeoff: 'Расправляет перьевые крылья',
    fly: 'Стремительный полёт и лунное пике',
    land: 'Мягкая посадка на алтарь',
    cast: 'Лунный звёздный залп!'
  };

  function setPhase(p, lim = 99) {
    st.phase = p; st.age = 0; st.limit = lim;
    if (p === 'walk') st.walkAngle = Math.atan2(st.pos.y, st.pos.x);
    if (p === 'takeoff') { st.flyAngle = Math.atan2(st.pos.y, st.pos.x); st.dive = 0; }
    if (p === 'land') { st.landFrom.copy(st.pos); st.landH = st.height; }
    if (p === 'cast') st.castFired = false;
    if (moodEl) moodEl.textContent = phaseNames[p] || '';
  }

  // Wire UI buttons
  const bindBtn = (id, fn) => { const b = document.querySelector(id); if (b) b.onclick = fn; return b; };
  bindBtn('#btn-idle', () => setPhase('idle', 99));
  bindBtn('#btn-walk', () => setPhase('walk', 99));
  bindBtn('#btn-fly', () => setPhase('takeoff', 1.1));
  bindBtn('#btn-cast', () => setPhase('cast', 2.2));

  let useRaw = false;
  const texBtn = bindBtn('#btn-tex', () => {
    useRaw = !useRaw;
    look.setRawTexture(useRaw);
    texBtn.textContent = useRaw ? '🔄 Tripo исходник' : '🔄 WoW 2K покраска';
    texBtn.classList.toggle('active', useRaw);
  });

  let useToon = false;
  const styleBtn = bindBtn('#btn-style', () => {
    useToon = !useToon;
    look.uniforms.cartoonMode.value = useToon ? 1 : 0;
    styleBtn.textContent = useToon ? '🎨 Яркий мульт' : '🎨 Стиль WoW';
    styleBtn.classList.toggle('active', useToon);
  });

  const bonesBtn = bindBtn('#btn-bones', () => {
    setXray(!xrayOn);
    bonesBtn.classList.toggle('active', xrayOn);
  });

  // Resize handler
  function resize() {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight, false);
  }
  addEventListener('resize', resize);
  resize();

  const dummy = new T.Object3D(), pa = new T.Vector3(), pb = new T.Vector3(), upV = new T.Vector3(0, 1, 0);
  const _mPos = new T.Vector3(), _mDir = new T.Vector3();

  function tick(dt) {
    dt = Math.min(dt, 0.05);
    st.clock += dt; st.age += dt;
    const u = Math.min(1, st.age / st.limit);
    st.prev.copy(st.pos);
    skyMat.uniforms.uTime.value = st.clock;
    runeU.uTime.value = st.clock;

    // Drift starlight motes
    const mp = moteGeo.attributes.position;
    for (let i = 0; i < moteN; i++) {
      let y = mp.getY(i) + dt * (0.14 + (i % 5) * 0.03);
      if (y > 4.8) y = 0.2;
      mp.setY(i, y);
    }
    mp.needsUpdate = true;

    st.dive = 0;
    let castGlow = 0;
    if (st.phase === 'walk') {
      const R = 1.65;
      st.walkAngle += dt * 0.36;
      const nx = Math.cos(st.walkAngle) * R, nz = Math.sin(st.walkAngle) * R;
      st.pos.lerp(new T.Vector2(nx, nz), 1 - Math.exp(-dt * 3.5));
      const want = Math.atan2(-Math.sin(st.walkAngle), Math.cos(st.walkAngle));
      st.facing += Math.atan2(Math.sin(want - st.facing), Math.cos(want - st.facing)) * (1 - Math.exp(-dt * 5));
      st.height *= Math.exp(-dt * 6);
      st.bank *= Math.exp(-dt * 6);
      st.tilt *= Math.exp(-dt * 6);
    } else if (st.phase === 'takeoff') {
      st.height = 0.55 * smooth((u - 0.3) / 0.7);
      if (st.age >= st.limit) setPhase('fly', 8.5);
    } else if (st.phase === 'fly') {
      const diveEnv = smooth((u - 0.32) / 0.10) * (1 - smooth((u - 0.50) / 0.10));
      const pullEnv = smooth((u - 0.54) / 0.08) * (1 - smooth((u - 0.72) / 0.10));
      st.dive = diveEnv;
      castGlow = pullEnv * 0.85;
      st.flyAngle += dt * (0.95 + 0.85 * diveEnv);
      const R = 2.85;
      const nx = Math.cos(st.flyAngle) * R, nz = Math.sin(st.flyAngle) * R * 0.85;
      st.pos.lerp(new T.Vector2(nx, nz), 1 - Math.exp(-dt * 3.2));
      const tx = -Math.sin(st.flyAngle) * R, tz = Math.cos(st.flyAngle) * R * 0.85;
      const want = Math.atan2(tx, tz);
      const turn = Math.atan2(Math.sin(want - st.facing), Math.cos(want - st.facing));
      st.facing += turn * (1 - Math.exp(-dt * 4.5));
      st.bank += (T.MathUtils.clamp(turn * 1.1, -0.55, 0.55) - st.bank) * (1 - Math.exp(-dt * 4));
      st.height = Math.max(0.95, 2.35 - 1.35 * diveEnv + 0.55 * pullEnv + 0.12 * Math.sin(st.age * 5.2));
      st.tilt = 0.40 * diveEnv - 0.22 * pullEnv;
      if (st.age >= st.limit) setPhase('land', 1.7);
    } else if (st.phase === 'land') {
      const k = smooth(u / 0.74);
      st.pos.lerpVectors(st.landFrom, new T.Vector2(0, 0), k);
      st.height = st.landH * (1 - k) * (1 - k * 0.15);
      st.bank *= Math.exp(-dt * 5);
      st.tilt = -0.14 * Math.sin(Math.PI * smooth(u / 0.75));
      if (st.age >= st.limit) setPhase('idle', 99);
    } else if (st.phase === 'cast') {
      castGlow = smooth(u / 0.30) * (1 - smooth((u - 0.72) / 0.28));
      st.pos.lerp(new T.Vector2(0, 0), 1 - Math.exp(-dt * 4));
      st.height *= Math.exp(-dt * 6);
      if (!st.castFired && u >= 0.30) {
        st.castFired = true;
        rig.getMouthWorld(_mPos, _mDir);
        const fwd = new T.Vector3(Math.sin(st.facing), 0.18, Math.cos(st.facing));
        spawnLunarNova(_mPos.clone().addScaledVector(fwd, 1.35), 2.35);
        spawnLunarNova(rig.getCrescentWorld(new T.Vector3()), 1.45);
      }
      if (st.age >= st.limit) setPhase('idle', 99);
    } else {
      st.pos.lerp(new T.Vector2(0, 0), 1 - Math.exp(-dt * 3));
      st.height *= Math.exp(-dt * 6);
      st.bank *= Math.exp(-dt * 6);
      st.tilt *= Math.exp(-dt * 6);
    }

    carrier.position.set(st.pos.x, st.height, st.pos.y);
    carrier.rotation.y = st.facing;
    pose.rotation.set(st.tilt, 0, -st.bank);

    // Smoothly track dragon so she stays hero-framed during walk, soaring flight & dive!
    const wantTgt = new T.Vector3(st.pos.x * 0.78, 1.25 + st.height * 0.78, st.pos.y * 0.78);
    const camD = wantTgt.sub(controls.target).multiplyScalar(1 - Math.exp(-dt * 3.5));
    controls.target.add(camD);
    camera.position.add(camD);

    // Live Camera Look-At
    const lx = camera.position.x - st.pos.x, lz = camera.position.z - st.pos.y;
    const ly = camera.position.y - (st.height + 1.6);
    const relYaw = Math.atan2(Math.sin(Math.atan2(lx, lz) - st.facing), Math.cos(Math.atan2(lx, lz) - st.facing));
    const inFront = Math.abs(relYaw) < 1.35;
    const lookYaw = inFront ? relYaw : 0;
    const lookPitch = inFront ? T.MathUtils.clamp(Math.atan2(ly, Math.max(1.2, Math.hypot(lx, lz))), -0.32, 0.38) : 0;

    const mAnim = rig.update(dt, {
      phase: st.phase, age: st.age, limit: st.limit, u,
      stepDist: st.pos.distanceTo(st.prev),
      bank: st.bank, dive: st.dive,
      lookYaw, lookPitch, lookWeight: inFront ? 0.68 : 0,
      castPower: castGlow
    });
    look.update({ blink: mAnim.blink });

    look.uniforms.castGlow.value += (castGlow - look.uniforms.castGlow.value) * (1 - Math.exp(-dt * 7));
    runeU.uPulse.value = look.uniforms.castGlow.value;
    castLight.intensity = castGlow * 4.5;
    rig.getMouthWorld(castLight.position, _mDir);

    // Update Lunar VFX
    for (let i = fxList.length - 1; i >= 0; i--) {
      const f = fxList[i]; f.life += dt;
      if (f.life >= f.dur) {
        if (f.kind === 'nova') { fxGroup.remove(f.sp); f.t.dispose(); f.mat.dispose(); }
        else if (f.kind === 'orb') { fxGroup.remove(f.sp); f.mat.dispose(); }
        else { fxGroup.remove(f.m); f.mat.dispose(); }
        fxList.splice(i, 1); continue;
      }
      const p = f.life / f.dur;
      if (f.kind === 'nova') {
        const fr = Math.min(15, Math.floor(p * 16));
        f.t.offset.set((fr % 4) / 4, 1 - (Math.floor(fr / 4) + 1) / 4);
        f.sp.scale.setScalar((f.baseScale || 2.4) * (0.75 + p * 0.65));
        f.mat.opacity = 0.85 * (1 - p * p);
      } else if (f.kind === 'orb') {
        f.sp.scale.setScalar(f.baseScale * (0.6 + p * 0.9));
        f.mat.opacity = 0.9 * (1 - p);
      } else {
        f.vel.y -= 1.4 * dt;
        f.m.position.addScaledVector(f.vel, dt);
        f.m.rotation.x += dt * 4; f.m.rotation.y += dt * 5;
        f.m.scale.setScalar(1 - p);
        f.mat.opacity = 1 - p;
      }
    }

    // Update 102-bone X-Ray diamonds
    if (xrayOn) {
      carrier.updateMatrixWorld(true);
      dummy.quaternion.identity(); dummy.scale.setScalar(1);
      for (let i = 0; i < bones.length; i++) {
        bones[i].getWorldPosition(dummy.position); dummy.updateMatrix(); joints.setMatrixAt(i, dummy.matrix);
      }
      joints.instanceMatrix.needsUpdate = true;
      links.forEach(([a, b], i) => {
        a.getWorldPosition(pa); b.getWorldPosition(pb);
        const d = pb.sub(pa), len = Math.max(1e-4, d.length());
        dummy.position.copy(pa); dummy.quaternion.setFromUnitVectors(upV, d.divideScalar(len));
        const w = Math.min(0.065, Math.max(0.018, len * 0.16));
        dummy.scale.set(w, len, w); dummy.updateMatrix(); boneMesh.setMatrixAt(i, dummy.matrix);
      });
      boneMesh.instanceMatrix.needsUpdate = true;
    }

    controls.update();
    renderer.render(scene, camera);
  }

  // Expose QA hook
  window.moonQa = {
    step(s) { manual = true; for (let l = s; l > 1e-6; l -= 1 / 30) tick(Math.min(l, 1 / 30)); },
    phase: setPhase,
    xray: setXray,
    raw: r => look.setRawTexture(r),
    toon: t => { look.uniforms.cartoonMode.value = t ? 1 : 0; },
    cam(p, tg) { camera.position.set(...p); controls.target.set(...tg); controls.update(); renderer.render(scene, camera); },
    side(dist = 5.2, elev = 0.45, around = Math.PI / 2, ty = 1.05) {
      const a = st.facing + around;
      const tx = st.pos.x, tyw = st.height + ty, tz = st.pos.y;
      controls.target.set(tx, tyw, tz);
      camera.position.set(tx + Math.sin(a) * dist, tyw + elev, tz + Math.cos(a) * dist);
      controls.update();
      renderer.render(scene, camera);
    },
    ui(show) {
      for (const sel of ['.hud', '.bar', '#mood']) {
        const el = document.querySelector(sel);
        if (el) el.style.display = show ? '' : 'none';
      }
    }
  };

  let manual = false, prev = performance.now();
  function loop(now) {
    requestAnimationFrame(loop);
    if (!manual) tick((now - prev) / 1000);
    prev = now;
  }
  requestAnimationFrame(loop);
}

main().catch(e => { console.error(e); if (moodEl) moodEl.textContent = 'Ошибка: ' + e.message; });
