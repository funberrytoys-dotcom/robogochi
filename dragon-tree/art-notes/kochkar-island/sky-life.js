import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function gliderShape() {
  const parts = [];
  const up = new T.Vector3(0, 1, 0);

  function addPart(geo, memVal) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const n = g.attributes.position.count;
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(n * 2), 2));
    const mem = new Float32Array(n);
    mem.fill(memVal);
    g.setAttribute('aMembrane', new T.BufferAttribute(mem, 1));
    parts.push(g);
  }

  function limb(a, b, ra, rb, segs = 7, memVal = 0) {
    const A = new T.Vector3(...a), B = new T.Vector3(...b);
    const axis = B.clone().sub(A);
    const len = axis.length();
    if (len < 1e-4) return;
    const geo = new T.CylinderGeometry(rb, ra, len, segs);
    geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(up, axis.normalize()));
    geo.translate((A.x + B.x) * 0.5, (A.y + B.y) * 0.5, (A.z + B.z) * 0.5);
    addPart(geo, memVal);
  }

  // Sculpted sleek dragon torso, graceful S-neck, horned head, tucked legs & long feathered tail
  limb([0, 0.04, -0.36], [0, 0.14, 0.24], 0.085, 0.135, 8, 0);     // chest
  limb([0, 0.14, 0.24], [0, 0.23, 0.48], 0.105, 0.062, 7, 0);      // lower neck
  limb([0, 0.23, 0.48], [0, 0.28, 0.68], 0.062, 0.044, 7, 0);      // upper neck
  limb([0, 0.28, 0.68], [0, 0.26, 0.88], 0.058, 0.024, 7, 0);      // snout & head
  // Graceful 3-segment sweeping tail + diamond leaf-tip fin!
  limb([0, 0.04, -0.36], [0, 0.05, -0.76], 0.082, 0.048, 7, 0);
  limb([0, 0.05, -0.76], [0, 0.08, -1.16], 0.048, 0.022, 6, 0);
  limb([0, 0.08, -1.16], [0, 0.12, -1.52], 0.022, 0.006, 5, 0);

  // Tail-tip diamond pennant fin (glows subtly on backlight!)
  {
    const tailTris = [
      [0, 0.10, -1.28], [0.11, 0.12, -1.44], [0, 0.12, -1.62],
      [0, 0.10, -1.28], [0, 0.12, -1.62], [-0.11, 0.12, -1.44]
    ];
    const tg = new T.BufferGeometry();
    tg.setAttribute('position', new T.Float32BufferAttribute(tailTris.flat(), 3));
    addPart(tg, 0.85);
  }

  for (const s of [-1, 1]) {
    // Swept noble horns
    limb([s * 0.04, 0.30, 0.68], [s * 0.11, 0.40, 0.46], 0.024, 0.004, 5, 0.2);
    // Streamlined tucked hind legs
    limb([s * 0.08, 0.05, -0.22], [s * 0.12, -0.04, -0.38], 0.036, 0.024, 5, 0);
    limb([s * 0.12, -0.04, -0.38], [s * 0.11, -0.01, -0.56], 0.024, 0.008, 5, 0);

    // Wing leading-edge arm bones (shoulder -> elbow -> wrist -> primary tip)
    const root  = [s * 0.08, 0.15, 0.16];
    const elbow = [s * 0.44, 0.28, 0.28];
    const wrist = [s * 0.82, 0.36, 0.42];
    const tip1  = [s * 1.48, 0.18, 0.08];
    const tip2  = [s * 1.18, 0.14, -0.22];
    const tip3  = [s * 0.82, 0.11, -0.34];
    const inner = [s * 0.44, 0.10, -0.26];
    const flank = [s * 0.12, 0.08, -0.36];
    const mid   = [s * 0.46, 0.16, 0.02];

    limb(root, elbow, 0.034, 0.026, 5, 0);
    limb(elbow, wrist, 0.026, 0.020, 5, 0);
    limb(wrist, tip1, 0.018, 0.005, 5, 0);

    // Scalloped translucent dragon wing membrane!
    const wingTris = [
      root, elbow, mid,
      elbow, wrist, mid,
      wrist, tip1, tip2,
      wrist, tip2, tip3,
      wrist, tip3, mid,
      mid, tip3, inner,
      mid, inner, flank,
      root, mid, flank
    ];
    const wg = new T.BufferGeometry();
    wg.setAttribute('position', new T.Float32BufferAttribute(wingTris.flat(), 3));
    addPart(wg, 1.0);
  }
  return mergeGeometries(parts);
}

const FLOCK_PALETTE = [
  0xd87c42, // Amber Ember
  0x5ec99a, // Forest Leaf
  0x9a78e8, // Lunar Amethyst
  0x58b8e8, // Sky Dew
  0xe88894, // Coral Dawn
  0xe6be5a, // Solar Gold
  0x7c9ae0, // Twilight Azure
  0x66c4b8, // Jade Mist
  0xc884d4  // Starlight Violet
];

function residents(scene) {
  const uTime = { value: 0 };
  const uSunDir = { value: new T.Vector3(0.4, 0.5, -0.7).normalize() };
  const uSunCol = { value: new T.Color(0xffdfa8) };
  const geometry = gliderShape();
  const count = 9;
  geometry.setAttribute('phaseOffset', new T.InstancedBufferAttribute(Float32Array.from({ length: count }, (_, i) => i * 2.63), 1));

  const mat = new T.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.68,
    metalness: 0.08,
    side: T.DoubleSide
  });
  mat.onBeforeCompile = s => {
    s.uniforms.airTime = uTime;
    s.uniforms.uSunDir = uSunDir;
    s.uniforms.uSunCol = uSunCol;
    s.vertexShader = `attribute float phaseOffset;
attribute float aMembrane;
uniform float airTime;
varying float vMembrane;
varying vec3 vWorldN;
varying vec3 vWorldP;\n` + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vMembrane = aMembrane;
      float span = abs(position.x), time = airTime + phaseOffset;
      // Graceful alternating deep wingbeats & thermal soaring!
      float flapGate = smoothstep(-0.25, 0.55, sin(time * 0.62));
      float beat = sin(time * 4.4 - span * 1.15);
      float angle = 0.08 + flapGate * (0.22 + 0.56 * beat);
      float reach = max(0., span - 0.11);
      // Slight feathered wingtip flex on upstroke
      float tipFold = max(0., span - 0.75) * max(0., beat) * 0.24 * flapGate;
      transformed.y += reach * sin(angle) - tipFold * 0.35;
      transformed.x -= sign(position.x) * (reach * (1. - cos(angle)) + tipFold);
      // Fluid serpentine tail & neck wave in flight
      transformed.x += smoothstep(0.32, 1.45, -position.z) * 0.14 * sin(time * 2.2 + position.z * 3.6);
      transformed.y += smoothstep(0.32, 1.45, -position.z) * 0.06 * cos(time * 2.2 + position.z * 3.0);
    `).replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
      vWorldP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
      vWorldN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
    `);

    s.fragmentShader = `uniform vec3 uSunDir;
uniform vec3 uSunCol;
varying float vMembrane;
varying vec3 vWorldN;
varying vec3 vWorldP;\n` + s.fragmentShader.replace('#include <dithering_fragment>', `
      // Sunlit wing membrane translucency (SSS) + noble golden/lunar rim light!
      vec3 V = normalize(cameraPosition - vWorldP);
      vec3 N = normalize(vWorldN);
      float rim = pow(1.0 - abs(dot(N, V)), 2.2);
      float sunBack = pow(clamp(dot(-V, normalize(uSunDir)), 0.0, 1.0), 2.4);
      vec3 wingGlow = uSunCol * vMembrane * (0.28 + 0.72 * sunBack);
      vec3 rimGlow = uSunCol * rim * 0.42;
      gl_FragColor.rgb += wingGlow * 0.52 + rimGlow;
      #include <dithering_fragment>
    `);
  };

  const flock = new T.InstancedMesh(geometry, mat, count);
  flock.frustumCulled = false;
  const cTmp = new T.Color();
  for (let i = 0; i < count; i++) {
    cTmp.setHex(FLOCK_PALETTE[i % FLOCK_PALETTE.length]);
    flock.setColorAt(i, cTmp);
  }
  if (flock.instanceColor) flock.instanceColor.needsUpdate = true;
  scene.add(flock);

  // Zero-allocation scratch objects for smooth mobile FPS!
  const dummy = new T.Object3D(), point = new T.Vector3(), ahead = new T.Vector3(), delta = new T.Vector3(), ahead2 = new T.Vector3(), delta2 = new T.Vector3();
  const yAxis = new T.Vector3(0, 1, 0);

  function track(i, time, out) {
    const a = time * (0.068 + (i % 3) * 0.019) + i * 2.399;
    const base = i < 5 ? 10.5 + (i % 3) * 2.4 : 21.5;
    const size = 3.6 + (i % 4) * 1.1;
    const lateral = Math.sin(a) * size + ((i % 3) - 1) * 4.8;
    const depth = base + 2.1 * Math.cos(a);
    out.set(
      0.77 * lateral - 0.63 * depth,
      5.4 + (i % 4) * 1.15 + 0.9 * Math.sin(a * 1.25 + i) + 0.22 * Math.sin(time * 0.75 + i),
      -0.63 * lateral - 0.77 * depth
    );
    if (i >= 6) out.applyAxisAngle(yAxis, i * 1.75);
  }

  return (time, skyState) => {
    uTime.value = time;
    if (skyState?.sunDir) uSunDir.value.copy(skyState.sunDir);
    if (skyState?.sunCol) uSunCol.value.copy(skyState.sunCol);
    for (let i = 0; i < count; i++) {
      track(i, time, point);
      track(i, time + 0.16, ahead);
      track(i, time + 0.34, ahead2);
      delta.copy(ahead).sub(point);
      delta2.copy(ahead2).sub(ahead);
      const yaw = Math.atan2(delta.x, delta.z);
      const yaw2 = Math.atan2(delta2.x, delta2.z);
      const turn = Math.atan2(Math.sin(yaw2 - yaw), Math.cos(yaw2 - yaw));
      const pitch = -Math.atan2(delta.y, Math.hypot(delta.x, delta.z));
      const bank = T.MathUtils.clamp(-turn * 3.4, -0.55, 0.55);
      dummy.position.copy(point);
      dummy.rotation.order = 'YXZ';
      dummy.rotation.set(pitch, yaw, bank, 'YXZ');
      dummy.scale.setScalar(i === 0 ? 1.05 : 0.52 + (i % 3) * 0.16);
      dummy.updateMatrix();
      flock.setMatrixAt(i, dummy.matrix);
    }
    flock.instanceMatrix.needsUpdate = true;
  };
}

export function skyLife(scene, islets) {
  const birds = residents(scene), time = { value: 0 }, ray = new T.Raycaster(), down = new T.Vector3(0, -1, 0);
  const waterMat = new T.ShaderMaterial({
    uniforms: { waterTime: time },
    transparent: true, side: T.DoubleSide, depthWrite: false,
    vertexShader: 'uniform float waterTime;varying vec2 st;void main(){st=uv;vec3 p=position;p.x+=.08*(1.-uv.y)*sin(waterTime*1.8+uv.y*8.);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}',
    fragmentShader: `varying vec2 st;uniform float waterTime;void main(){
      float u=st.x,v=st.y;float ripple=.32*sin(u*38.+v*6.+waterTime*1.8)+.18*sin(u*71.-v*8.);
      float strand=pow(.5+.5*sin(u*49.+ripple*3.),2.);
      float rush=.5+.5*sin(v*51.+waterTime*6.4+ripple*5.);
      float edge=smoothstep(0.,.17,u)*smoothstep(0.,.19,1.-u);
      float alpha=edge*(.39+.43*strand+.18*rush)*smoothstep(.00,.29,v);
      vec3 water=mix(vec3(.17,.48,.60),vec3(.87,.95,1.),.20+.54*strand+.24*rush);
      gl_FragColor=vec4(water,alpha);
      #include <colorspace_fragment>
    }`
  });

  const conifers = [], mistCoords = [];
  for (const [i, island] of islets.entries()) {
    island.updateMatrixWorld(true);
    const { x, y, z } = island.position;
    const top = (px, pz) => { ray.set(new T.Vector3(px, y + 4, pz), down); return ray.intersectObject(island, true)[0]?.point.y ?? y - 14; };
    const forestSize = 0.25 + (i % 3) * 0.11;
    for (let j = 0; j < 13; j++) {
      const a = j * 2.4 + i, rad = 0.19 + 0.105 * j, px = x + Math.cos(a) * rad, pz = z + Math.sin(a) * rad, h = top(px, pz);
      if (h > y - 0.65) conifers.push([px, h, pz, forestSize * (0.63 + 0.42 * Math.sin(j * 1.6) ** 2)]);
    }
    if (i % 3 === 2 || i > 8) continue;
    const dir = new T.Vector2(0.36 + 0.54 * Math.sin(i * 1.8), 0.78).normalize(), across = new T.Vector2(dir.y, -dir.x);
    let lip = null;
    for (let v = 0.05; v < 4.9; v += 0.045) {
      const px = x + dir.x * v, pz = z + dir.y * v, h = top(px, pz);
      if (h > y - 0.45) lip = { x: px, z: pz, y: h };
    }
    if (!lip) continue;
    const fall = 2.8 + (i % 4) * 1.05, width = 0.15 + (i % 3) * 0.055, rows = 24, pts = [], uv = [], indices = [];
    for (let j = 0; j <= rows; j++) {
      const u = j / rows, advance = 0.08 + 0.37 * (1 - Math.exp(-u * 9)) + 0.34 * u * u;
      const py = lip.y + 0.035 - fall * u * u;
      for (let k = 0; k < 2; k++) {
        const spread = (k - 0.5) * width * (0.80 + 0.60 * u);
        pts.push(lip.x + dir.x * advance + across.x * spread, py, lip.z + dir.y * advance + across.y * spread);
        uv.push(k, 1 - u);
      }
      if (j < rows) { const a = j * 2; indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geo.setIndex(indices);
    scene.add(new T.Mesh(geo, waterMat));
    for (let k = 0; k < 13; k++) {
      mistCoords.push(lip.x + dir.x * 0.72 + Math.sin(k * 6 + i) * 0.18, lip.y - fall * (0.65 + 0.34 * (k / 13)), lip.z + dir.y * 0.72 + Math.cos(k * 3) * 0.17);
    }
  }
  const pine = new T.InstancedMesh(new T.ConeGeometry(0.29, 1, 6), new T.MeshStandardMaterial({ color: 0x486256, roughness: 1 }), conifers.length * 2);
  const dummy = new T.Object3D();
  conifers.forEach(([x, y, z, h], i) => {
    for (let j = 0; j < 2; j++) {
      dummy.position.set(x, y + (j ? 0.68 : 0.41) * h, z);
      dummy.scale.set((j ? 0.64 : 0.94) * h, (j ? 0.68 : 0.80) * h, (j ? 0.64 : 0.94) * h);
      dummy.rotation.y = i; dummy.updateMatrix();
      pine.setMatrixAt(i * 2 + j, dummy.matrix);
    }
  });
  scene.add(pine);
  const specks = new T.BufferGeometry();
  specks.setAttribute('position', new T.Float32BufferAttribute(mistCoords, 3));
  const spray = new T.Points(specks, new T.PointsMaterial({ color: 0xaccdd8, size: 0.065, transparent: true, opacity: 0.5, depthWrite: false }));
  scene.add(spray);
  return (t, skyState) => {
    time.value = t;
    birds(t, skyState);
    spray.position.y = 0.09 * Math.sin(t * 1.45);
  };
}
