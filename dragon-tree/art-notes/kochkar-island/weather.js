import * as T from 'three';

function makeSunCoronaTex() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  // Soft atmospheric halo
  const g = x.createRadialGradient(128, 128, 6, 128, 128, 126);
  g.addColorStop(0.0, 'rgba(255,254,236,1.0)');
  g.addColorStop(0.14, 'rgba(255,242,190,0.92)');
  g.addColorStop(0.32, 'rgba(255,198,112,0.42)');
  g.addColorStop(0.62, 'rgba(255,152,82,0.12)');
  g.addColorStop(1.0, 'rgba(255,130,60,0.0)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  // Subtle painterly sunbeams
  x.save(); x.translate(128, 128);
  for (let i = 0; i < 12; i++) {
    x.rotate(Math.PI / 6);
    const rg = x.createLinearGradient(0, 0, 118, 0);
    rg.addColorStop(0, 'rgba(255,244,200,0.22)');
    rg.addColorStop(0.55, 'rgba(255,212,136,0.07)');
    rg.addColorStop(1, 'rgba(255,200,120,0)');
    x.fillStyle = rg;
    x.beginPath(); x.moveTo(0, -4); x.lineTo(118, -12); x.lineTo(118, 12); x.lineTo(0, 4); x.closePath(); x.fill();
  }
  x.restore();
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

function makeMoonCrescentTex() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  // Outer silver-lavender lunar halo
  const h = x.createRadialGradient(128, 128, 22, 128, 128, 124);
  h.addColorStop(0.0, 'rgba(224,234,255,0.52)');
  h.addColorStop(0.38, 'rgba(176,194,255,0.22)');
  h.addColorStop(0.75, 'rgba(130,148,225,0.05)');
  h.addColorStop(1.0, 'rgba(110,130,210,0)');
  x.fillStyle = h; x.fillRect(0, 0, 256, 256);
  // Sculpted glowing lunar disc with subtle maria craters
  x.save();
  x.beginPath(); x.arc(128, 128, 42, 0, Math.PI * 2); x.clip();
  const mg = x.createRadialGradient(116, 114, 4, 128, 128, 44);
  mg.addColorStop(0, '#ffffff');
  mg.addColorStop(0.68, '#e6ecff');
  mg.addColorStop(1, '#b8c8ef');
  x.fillStyle = mg; x.fillRect(84, 84, 88, 88);
  // Soft painterly craters
  x.fillStyle = 'rgba(126,144,192,0.24)';
  for (const [cx, cy, r] of [[116, 118, 10], [140, 128, 12], [122, 144, 8], [136, 108, 7], [110, 134, 6]]) {
    x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
  }
  // Gibbous/waxing shadow veil for authentic moon phase depth
  x.fillStyle = 'rgba(32,42,78,0.68)';
  x.beginPath(); x.arc(154, 120, 34, 0, Math.PI * 2); x.fill();
  x.restore();
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

function makePaintedCloudTex(seed = 1, isCirrus = false) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const x = c.getContext('2d');
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);

  if (isCirrus) {
    // Wispy high-altitude painterly cirrus streaks catching sunset gold
    for (let i = 0; i < 16; i++) {
      const cx = 90 + rnd() * 332, cy = 85 + rnd() * 86;
      const rx = 65 + rnd() * 95, ry = 10 + rnd() * 18;
      x.save(); x.translate(cx, cy); x.scale(1, ry / rx);
      const g = x.createRadialGradient(0, 0, 2, 0, 0, rx);
      g.addColorStop(0, 'rgba(255,252,248,0.28)');
      g.addColorStop(0.55, 'rgba(245,244,252,0.12)');
      g.addColorStop(1, 'rgba(240,240,255,0)');
      x.fillStyle = g; x.beginPath(); x.arc(0, 0, rx, 0, Math.PI * 2); x.fill();
      x.restore();
    }
  } else {
    // Sculpted volumetric cumulus puffs: soft shaded underside + bright sunlit crown!
    const puffs = [];
    for (let i = 0; i < 22; i++) {
      const t = i / 21;
      const px = 95 + t * 322 + (rnd() - 0.5) * 44;
      const arch = Math.sin(t * Math.PI);
      const py = 152 - arch * (36 + rnd() * 48) + (rnd() - 0.5) * 22;
      const r = 34 + arch * 44 + rnd() * 24;
      puffs.push({ px, py, r });
    }
    // 1) Cool soft cloud base shadow
    for (const p of puffs) {
      const g = x.createRadialGradient(p.px, p.py + p.r * 0.22, p.r * 0.1, p.px, p.py + p.r * 0.22, p.r * 1.05);
      g.addColorStop(0, 'rgba(176,184,212,0.44)');
      g.addColorStop(0.58, 'rgba(164,174,206,0.22)');
      g.addColorStop(1, 'rgba(160,170,204,0)');
      x.fillStyle = g; x.beginPath(); x.arc(p.px, p.py + p.r * 0.22, p.r * 1.05, 0, Math.PI * 2); x.fill();
    }
    // 2) Fluffy sunlit upper billow
    for (const p of puffs) {
      const g = x.createRadialGradient(p.px - p.r * 0.12, p.py - p.r * 0.18, p.r * 0.06, p.px, p.py, p.r);
      g.addColorStop(0, 'rgba(255,254,252,0.72)');
      g.addColorStop(0.52, 'rgba(248,248,254,0.34)');
      g.addColorStop(1, 'rgba(242,244,252,0)');
      x.fillStyle = g; x.beginPath(); x.arc(p.px, p.py, p.r, 0, Math.PI * 2); x.fill();
    }
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

export async function makeWeather(scene, data, isMobile = false) {
  const loader = new T.TextureLoader(), tile = await loader.loadAsync('data:image/png;base64,' + data.noise);
  tile.wrapS = tile.wrapT = T.RepeatWrapping; tile.premultiplyAlpha = false;
  const U = {};
  for (const [type, key] of [...data.shader.matchAll(/uniform (\w+) (\w+)/g)].map(m => [m[1], m[2]])) {
    U[key] = { value: type === 'vec3' ? new T.Color() : type === 'vec2' ? new T.Vector2() : type === 'vec4' ? new T.Vector4() : 0 };
  }
  U.cloud_noise.value = tile;
  U.sun_dir.value = new T.Vector3();
  U.moon_dir.value = new T.Vector3();
  U.lightning_dir.value = new T.Vector3(-0.8, 0.3, -0.5);
  U.moon_phase.value = 0.79;
  U.moon_scale.value = 1.65;
  U.nebula_col_a.value.set('#8468ba');
  U.nebula_col_b.value.set('#2c8896');

  const dome = new T.Mesh(
    new T.SphereGeometry(100, isMobile ? 28 : 44, isMobile ? 18 : 28),
    new T.ShaderMaterial({
      uniforms: U,
      vertexShader: 'varying vec3 vDir; void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: data.shader,
      depthWrite: false,
      side: T.BackSide
    })
  );
  dome.renderOrder = -100; scene.add(dome);

  // ---- Real Moving Celestial Bodies (Sun Corona + Sculpted Moon Crescent + Shooting Stars!) ----
  const celestialGroup = new T.Group();
  celestialGroup.renderOrder = -95;
  scene.add(celestialGroup);

  const sunSprite = new T.Sprite(new T.SpriteMaterial({
    map: makeSunCoronaTex(), color: 0xffe8b4, transparent: true,
    blending: T.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.95
  }));
  sunSprite.scale.set(22, 22, 1);
  sunSprite.renderOrder = -94;

  const moonSprite = new T.Sprite(new T.SpriteMaterial({
    map: makeMoonCrescentTex(), color: 0xe6eeff, transparent: true,
    depthWrite: false, fog: false, opacity: 0.95
  }));
  moonSprite.scale.set(13.5, 13.5, 1);
  moonSprite.renderOrder = -94;
  celestialGroup.add(sunSprite, moonSprite);

  // Periodic Shooting Star / Meteor streak across the twilight & night sky!
  const meteorGeo = new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3(0, 0, 1)]);
  const meteorMat = new T.LineBasicMaterial({ color: 0xfff5d6, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false });
  const meteorLine = new T.Line(meteorGeo, meteorMat);
  meteorLine.frustumCulled = false;
  celestialGroup.add(meteorLine);
  const meteor = { active: false, t: 0, dur: 0.85, nextAt: 4.5, p0: new T.Vector3(), dir: new T.Vector3(), head: new T.Vector3(), tail: new T.Vector3() };

  // ---- Real Physically-Coupled Multi-Light Rig ----
  const hemi = new T.HemisphereLight(0xffffff, 0x8f8278, 1.45);
  const sun = new T.DirectionalLight(0xffe0ac, 1.75);
  const rim = new T.DirectionalLight(0x96d2f5, 1.25);
  const bounce = new T.DirectionalLight(0xffe4c1, 0.85); // Reflected light from clouds below!
  sun.castShadow = true;
  const smSize = isMobile ? 1024 : 2048;
  sun.shadow.mapSize.set(smSize, smSize);
  sun.shadow.radius = isMobile ? 1.8 : 2.6;
  Object.assign(sun.shadow.camera, { left: -7.5, right: 7.5, top: 7.5, bottom: -7.5, near: 0.2, far: 30 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.022; sun.shadow.bias = -0.00028;
  scene.add(hemi, sun, rim, bounce);
  scene.fog = new T.FogExp2(0xefc09d, 0.015);

  // ---- Horizon Backdrop ----
  const backdrop = await loader.loadAsync('data:image/webp;base64,' + data.horizon);
  backdrop.wrapS = T.MirroredRepeatWrapping; backdrop.colorSpace = T.SRGBColorSpace;
  const distant = new T.ShaderMaterial({
    uniforms: { art: { value: backdrop }, lightTint: { value: new T.Color() }, air: { value: new T.Color() } },
    vertexShader: 'varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform sampler2D art; uniform vec3 lightTint,air; varying vec2 st;
      void main(){vec4 c=texture2D(art,vec2(2.62-st.x*3.,st.y));vec3 lit=c.rgb*lightTint;
      gl_FragColor=vec4(mix(lit,air,.14),c.a*smoothstep(0.,.23,st.y));
      #include <colorspace_fragment>
      }`,
    side: T.BackSide, transparent: true, depthWrite: false
  });
  const ridge = new T.Mesh(new T.CylinderGeometry(48, 48, 25, isMobile ? 48 : 96, 1, true), distant);
  ridge.position.y = -2.6; ridge.renderOrder = -80; scene.add(ridge);

  // ---- Two-Tier Painted Cloud System (Volumetric Cumulus Sea + High Sunlit Cirrus!) ----
  const assetClouds = await Promise.all(['03', '09', '12'].map(k => loader.loadAsync('data:image/webp;base64,' + data['cloud' + k])));
  assetClouds.forEach(t => { t.colorSpace = T.SRGBColorSpace; });
  const paintedClouds = [makePaintedCloudTex(1, false), makePaintedCloudTex(2, false), makePaintedCloudTex(3, false)];
  const cirrusTex = makePaintedCloudTex(7, true);
  const allCumulus = [...paintedClouds, ...assetClouds];

  const banks = [];
  const lowerCount = isMobile ? 10 : 18;
  for (let i = 0; i < lowerCount; i++) {
    const a = i * 2.39996, distance = 18 + (i % 5) * 4.5, tex = allCumulus[i % allCumulus.length];
    const c = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.62 }));
    const w = 14 + (i % 4) * 3.8;
    c.scale.set(w, w * (tex.image.height / tex.image.width) * 0.62, 1);
    c.position.set(Math.cos(a) * distance, -5.8 + (i % 6) * 1.25, Math.sin(a) * distance);
    c.renderOrder = -50;
    scene.add(c);
    banks.push({ c, a, distance, speed: 0.0014 + (i % 3) * 0.0005, tier: 'lower' });
  }
  // Upper wispy cirrus clouds drifting slowly high above the archipelago!
  const upperCount = isMobile ? 5 : 9;
  for (let i = 0; i < upperCount; i++) {
    const a = i * (Math.PI * 2 / upperCount) + 0.4, distance = 26 + (i % 3) * 6;
    const c = new T.Sprite(new T.SpriteMaterial({ map: cirrusTex, transparent: true, depthWrite: false, opacity: 0.36 }));
    const w = 22 + (i % 3) * 6;
    c.scale.set(w, w * 0.34, 1);
    c.position.set(Math.cos(a) * distance, 9.5 + (i % 4) * 2.2, Math.sin(a) * distance);
    c.renderOrder = -60;
    scene.add(c);
    banks.push({ c, a, distance, speed: 0.0024 + (i % 2) * 0.0007, tier: 'upper' });
  }

  // ---- Rain Streaks ----
  const drops = isMobile ? 90 : 170;
  const coords = new Float32Array(drops * 6);
  const seeds = Array.from({ length: drops }, () => [Math.random() * 16 - 8, Math.random() * 11, Math.random() * 16 - 8]);
  const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(coords, 3));
  const rain = new T.LineSegments(geo, new T.LineBasicMaterial({ color: 0xcadfed, transparent: true, opacity: 0.52, depthWrite: false }));
  scene.add(rain); rain.frustumCulled = false;

  let hour = 18.85, auto = 1, changeAt = 52, wind = 0.55, clock = 0, flash = 0, stormAt = 0, drift = 0, wet = 0, cover = 0.46, dim = 0.10;
  let fastCycle = false;
  const presets = [[0.22, 0.28, 0, 0], [0.46, 0.55, 0, 0.10], [0.64, 1.55, 0, 0.20], [0.85, 1.0, 0.84, 0.42], [0.94, 1.8, 1.0, 0.56]];
  const colors = { sky_zenith: 'zenith', sky_upper: 'upper', sky_mid: 'mid', sky_lower: 'lower', sky_horizon: 'horizon', sun_disc_col: 'sun_disc', sun_glow_col: 'sun_glow', cloud_lit_col: 'cloud_lit', cloud_shadow_col: 'cloud_shd', cloud_rim_col: 'cloud_rim' };
  const weatherEl = document.querySelector('#weather'), timeEl = document.querySelector('#hour');
  const tmp = new T.Color(), tmp2 = new T.Color(), sunVec = new T.Vector3(), moonVec = new T.Vector3(), activeDir = new T.Vector3();
  const palette = data.pal.map(row => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typeof v === 'string' ? new T.Color(v) : v])));

  // Wire optional timelapse toggle button if present in #sky panel
  const tlBtn = document.querySelector('#sky-timelapse');
  if (tlBtn) {
    tlBtn.onclick = () => {
      fastCycle = !fastCycle;
      if (fastCycle && timeEl) timeEl.value = 'auto';
      tlBtn.textContent = fastCycle ? '⏸ Стоп таймлапс' : '⏩ Быстрые сутки';
      tlBtn.classList.toggle('active', fastCycle);
    };
  }

  return function update(dt, camera, voice) {
    clock += dt;
    if (timeEl.value === 'auto') {
      hour = (hour + dt * (fastCycle ? 1.45 : 0.055)) % 24;
    } else {
      hour = Number(timeEl.value);
      if (fastCycle) {
        fastCycle = false;
        if (tlBtn) { tlBtn.textContent = '⏩ Быстрые сутки'; tlBtn.classList.remove('active'); }
      }
    }
    if (clock > changeAt) { auto = (auto + 1) % 5; changeAt = clock + 40 + Math.random() * 35; }
    const w = weatherEl.value === '-1' ? auto : Number(weatherEl.value), p = presets[w], k = 1 - Math.exp(-dt * 0.85);
    cover += (p[0] - cover) * k; wind += (p[1] - wind) * k; wet += (p[2] - wet) * k; dim += (p[3] - dim) * k;

    let j = palette.findIndex(row => row.h > hour); if (j < 1) j = palette.length - 1;
    const a = palette[j - 1], b = palette[j], t = (hour - a.h) / (b.h - a.h);
    const number = key => T.MathUtils.lerp(a[key], b[key], t);
    const color = (key, out) => out.copy(a[key]).lerp(b[key], t);

    for (const [key, src] of Object.entries(colors)) color(src, U[key].value).multiplyScalar(1 - 0.55 * dim);
    const dusk = Math.exp(-Math.pow((hour - 19.0) / 1.45, 2));
    const dawn = Math.exp(-Math.pow((hour - 6.3) / 1.35, 2));
    U.sky_upper.value.lerp(tmp.set('#43458b'), dusk * 0.72);
    U.sky_mid.value.lerp(tmp.set('#a88bb8'), dusk * 0.68);
    U.sky_mid.value.lerp(tmp.set('#f6b494'), dawn * 0.48);
    U.cloud_shadow_col.value.lerp(tmp.set('#6e6da2'), dusk * 0.70);

    const sunElev = number('sun_e');
    distant.uniforms.lightTint.value.setRGB(0.28 + 0.90 * sunElev, 0.34 + 0.80 * sunElev, 0.54 + 0.68 * sunElev).multiplyScalar(1 - 0.42 * dim);
    distant.uniforms.air.value.copy(U.sky_horizon.value);

    for (const [key, src] of Object.entries({ sun_alpha: 'sun_a', moon_alpha: 'moon', stars_strength: 'stars', nebula_strength: 'nebula', sun_rays_strength: 'rays' })) {
      U[key].value = number(src);
    }

    // ---- True Celestial Orbits: Sun East->West & Counter-Orbiting Moon! ----
    const sunAngle = ((hour - 6.0) / 12.0) * Math.PI; // 0 at 06:00 sunrise, PI/2 at noon, PI at 18:00 sunset
    const sunAz = Math.cos(sunAngle) * 0.82;
    const sunAlt = Math.sin(sunAngle) * 0.74;
    sunVec.set(sunAz, sunAlt, -0.78 - 0.18 * Math.sin(sunAngle)).normalize();
    U.sun_dir.value.copy(sunVec);

    const moonAngle = sunAngle + Math.PI * 0.94; // Moon rises as Sun sets & sweeps smoothly across night sky!
    const moonAz = Math.cos(moonAngle) * 0.80;
    const moonAlt = Math.sin(moonAngle) * 0.68 + 0.08;
    moonVec.set(moonAz, moonAlt, -0.76 + 0.14 * Math.cos(moonAngle)).normalize();
    U.moon_dir.value.copy(moonVec);

    // Position visible 3D Sun Corona & Moon Crescent on the sky dome around camera!
    celestialGroup.position.copy(camera.position);
    sunSprite.position.copy(sunVec).multiplyScalar(84);
    const sunVis = T.MathUtils.clamp((sunVec.y + 0.14) / 0.28, 0, 1) * (1 - 0.82 * dim);
    sunSprite.visible = sunVis > 0.01;
    sunSprite.material.opacity = sunVis * 0.95;
    sunSprite.material.color.copy(U.sun_glow_col.value).lerp(tmp.set('#fff6d8'), 0.45);
    const sunScale = 19 + (dusk + dawn) * 9;
    sunSprite.scale.set(sunScale, sunScale, 1);

    moonSprite.position.copy(moonVec).multiplyScalar(84);
    const moonVis = T.MathUtils.clamp((moonVec.y + 0.10) / 0.25, 0, 1) * T.MathUtils.clamp(number('moon') * 1.35 + 0.12, 0, 1) * (1 - 0.65 * dim);
    moonSprite.visible = moonVis > 0.02;
    moonSprite.material.opacity = moonVis * 0.96;

    // Periodic Shooting Stars at Twilight & Night!
    const nightStrength = number('stars');
    if (nightStrength > 0.22 && !meteor.active && clock > meteor.nextAt) {
      meteor.active = true; meteor.t = 0; meteor.dur = 0.75 + Math.random() * 0.45;
      meteor.nextAt = clock + 5.5 + Math.random() * 9.0;
      const ma = Math.random() * Math.PI * 2;
      meteor.p0.set(Math.cos(ma) * 72, 34 + Math.random() * 24, Math.sin(ma) * 72);
      meteor.dir.set(-Math.sin(ma) * 32 + (Math.random() - 0.5) * 14, -18 - Math.random() * 10, Math.cos(ma) * 32);
    }
    if (meteor.active) {
      meteor.t += dt;
      const mu = meteor.t / meteor.dur;
      if (mu >= 1) {
        meteor.active = false; meteorMat.opacity = 0;
      } else {
        meteor.head.copy(meteor.p0).addScaledVector(meteor.dir, mu);
        meteor.tail.copy(meteor.p0).addScaledVector(meteor.dir, Math.max(0, mu - 0.16));
        const pa = meteorGeo.attributes.position.array;
        pa[0] = meteor.tail.x; pa[1] = meteor.tail.y; pa[2] = meteor.tail.z;
        pa[3] = meteor.head.x; pa[4] = meteor.head.y; pa[5] = meteor.head.z;
        meteorGeo.attributes.position.needsUpdate = true;
        meteorMat.opacity = Math.sin(mu * Math.PI) * Math.min(1, nightStrength * 1.4);
      }
    }

    U.TIME.value = clock; U.cloud_cover.value = cover; drift += dt * wind;
    U.cloud_drift.value.set(drift * 0.0028, drift * 0.0011); U.cloud_morph.value = clock * 0.11;
    flash *= Math.exp(-dt * 5.2);
    if (w === 4 && clock > stormAt) {
      flash = 0.92; stormAt = clock + 5.5 + Math.random() * 7.5;
      U.lightning_dir.value.set((Math.random() - 0.5) * 1.4, 0.35 + Math.random() * 0.35, -0.65).normalize();
      voice.play('thunder');
    }
    U.lightning_flash.value = flash;
    dome.position.copy(camera.position);

    // ---- Real Physically-Coupled Lighting & Shadows from Sun / Moon! ----
    color('fog_col', scene.fog.color);
    scene.fog.density = 0.0125 + dim * 0.014;

    const nightMix = T.MathUtils.clamp(number('moon'), 0, 1);
    // Blend active celestial light direction smoothly between Sun (day) and Moon (night), clamped above horizon for clean shadows
    activeDir.copy(sunVec).lerp(moonVec, nightMix).normalize();
    const shadowElev = Math.max(0.32, activeDir.y);
    sun.position.set(activeDir.x * 11.5, shadowElev * 11.5, Math.max(-9.5, activeDir.z * 9.5 + 3.2));

    // Main directional light color: golden sunset / crisp daylight / cool silvery moonlight / storm lightning flash!
    color('sun_col', sun.color);
    sun.color.lerp(tmp.set('#ffd9a0'), (dusk + dawn) * 0.72);
    sun.color.lerp(tmp.set('#a8c8ff'), nightMix * 0.72);
    if (flash > 0.05) sun.color.lerp(tmp.set('#e8f4ff'), Math.min(1, flash));
    const dayInt = (0.98 + sunElev * 1.55) * (1 - 0.65 * dim);
    const nightInt = 0.95 + 0.55 * Math.max(0, moonVec.y);
    sun.intensity = T.MathUtils.lerp(dayInt, nightInt, nightMix) * 1.42 + flash * 2.4;

    // Hemisphere sky-to-cloud bounce light
    color('amb_col', hemi.color).lerp(tmp.set(0xc6e0ff), 0.52);
    hemi.groundColor.copy(U.cloud_shadow_col.value).lerp(tmp.set('#5a5068'), 0.35);
    hemi.intensity = T.MathUtils.lerp(1.18 + sunElev * 0.52, 0.88, nightMix);

    // Rim backlight opposite the active celestial body + warm cloud under-bounce
    rim.position.set(-activeDir.x * 7.5, 4.5, -activeDir.z * 7.5);
    rim.color.copy(U.cloud_rim_col.value).lerp(tmp.set(nightMix > 0.5 ? '#b4a2ff' : '#a8dcff'), 0.45);
    rim.intensity = 1.65 + (dusk + dawn) * 0.85 + nightMix * 0.80;

    bounce.position.set(activeDir.x * -4.0, -3.5, 5.5);
    bounce.color.copy(U.cloud_lit_col.value).lerp(tmp.set('#ffe4c4'), 0.35);
    bounce.intensity = 0.55 + sunElev * 0.48 + dusk * 0.35;

    // Update two-tier painted clouds
    for (let i = 0; i < banks.length; i++) {
      const bItem = banks[i];
      const ang = bItem.a + drift * bItem.speed;
      bItem.c.position.x = Math.cos(ang) * bItem.distance;
      bItem.c.position.z = Math.sin(ang) * bItem.distance;
      if (bItem.tier === 'upper') {
        bItem.c.material.color.copy(U.cloud_rim_col.value).lerp(U.cloud_lit_col.value, 0.45);
        bItem.c.material.opacity = (0.28 + cover * 0.24) * (1 - 0.45 * dim);
      } else {
        color('cloud_lit', tmp2).lerp(U.cloud_shadow_col.value, 0.16 + dim * 0.28);
        bItem.c.material.color.copy(tmp2);
        bItem.c.material.opacity = 0.44 + cover * 0.26;
      }
    }

    // Rain streaks
    rain.visible = wet > 0.08;
    if (rain.visible) {
      geo.setDrawRange(0, 2 * Math.floor(drops * wet));
      for (let i = 0; i < drops; i++) {
        const [x, y, z] = seeds[i];
        const h = ((y - clock * 7.4) % 11 + 11) % 11 - 2;
        const o = i * 6;
        coords[o] = x + h * 0.14; coords[o + 1] = h; coords[o + 2] = z;
        coords[o + 3] = x + (h + 0.29) * 0.14; coords[o + 4] = h + 0.29; coords[o + 5] = z;
      }
      geo.attributes.position.needsUpdate = true;
    }

    return {
      wind, weather: w, hour, flash, wet,
      sunDir: activeDir,
      sunCol: sun.color,
      nightMix
    };
  };
}
