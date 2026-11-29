import * as T from 'three';

/**
 * Enhances Kochkar's material separation (stone plates, velvety moss, glossy keratin horns,
 * backlit translucent wing membranes, living amber eyes, and readable open mouth / fangs)
 * while preserving the original Kochkar.glb geometry, textures, and burial deformation.
 */
export function enhanceDragonLook(dragonScene, burialUniform, nodes, extraOpts = {}) {
  const eyeFocus = { value: 0.78 };
  const fireHeat = { value: 0.0 };
  const sunWarmth = { value: 0.85 };
  const keyDir = { value: new T.Vector3(-0.71, 0.52, -0.47).normalize() };
  const cartoonMode = extraOpts.cartoonMode || { value: 0.0 };
  const clipPlanes = extraOpts.clipPlanes || null;

  const oralMaterials = [];
  let tongueMat = null;
  let ivoryMat = null;

  dragonScene.traverse(n => {
    if (!n.isMesh) return;
    n.frustumCulled = false;
    n.castShadow = true;

    const mats = Array.isArray(n.material) ? n.material : [n.material];
    for (let mi = 0; mi < mats.length; mi++) {
      let mat = mats[mi];
      if (!mat) continue;
      if (clipPlanes) mat.clippingPlanes = clipPlanes;

      if (mat.name === 'Oral cavity') {
        // Hide the flat lip-flush Blender cut-cap on the skinned mesh that creates a triangle across the open snout,
        // and replace it with a true concave dark throat cavity behind the fangs below.
        if (n.isSkinnedMesh) {
          n.visible = false;
          continue;
        }
        // Palate_lining: tuck high and flat as dark shadowed roof behind upper fangs
        mat.color.setHex(0x140304);
        mat.roughness = 0.96;
        mat.metalness = 0.0;
        mat.emissive = new T.Color(0x0d0202);
        mat.emissiveIntensity = 0.04;
        n.scale.set(0.76, 0.36, 0.78);
        n.position.set(0, 0.014, -0.022);
        oralMaterials.push(mat);
        continue;
      }
      if (mat.name === 'Tongue') {
        mat.color.setHex(0x5c181d);
        mat.roughness = 0.72;
        mat.metalness = 0.0;
        mat.emissive = new T.Color(0x1a0406);
        mat.emissiveIntensity = 0.08;
        n.scale.set(0.78, 0.42, 0.86);
        n.position.set(0, -0.008, 0.052);
        tongueMat = mat;
        continue;
      }
      if (mat.name === 'Ivory') {
        mat.roughness = 0.28;
        mat.metalness = 0.04;
        mat.color.setRGB(0.95, 0.88, 0.72);
        mat.emissive = new T.Color(0x20160b);
        mat.emissiveIntensity = 0.16;
        ivoryMat = mat;
        continue;
      }

      // Main painted dragon body/wing/horn/moss/eye material on the skinned mesh
      if (n.isSkinnedMesh && !mat.userData._kochkarEnhanced) {
        mat.userData._kochkarEnhanced = true;
        mat.onBeforeCompile = shader => {
          shader.uniforms.buried = burialUniform;
          shader.uniforms.eyeFocus = eyeFocus;
          shader.uniforms.fireHeat = fireHeat;
          shader.uniforms.sunWarmth = sunWarmth;
          shader.uniforms.keyDir = keyDir;
          shader.uniforms.cartoonMode = cartoonMode;

          shader.vertexShader =
            'uniform float buried;\nvarying vec3 vBindPos;\n' +
            shader.vertexShader.replace(
              '#include <skinning_vertex>',
              `vBindPos = position;
              #include <skinning_vertex>
              float sideWing = smoothstep(.064, .135, abs(position.x)) * smoothstep(.27, .45, position.y);
              float tips = smoothstep(.46, .53, position.y);
              float headMask = smoothstep(.08, .28, position.z);
              transformed.y -= buried * (.43 * max(tips, sideWing) + .18 * headMask);`
            );

          shader.fragmentShader =
            'uniform float eyeFocus;\nuniform float fireHeat;\nuniform float sunWarmth;\nuniform float cartoonMode;\nuniform vec3 keyDir;\nvarying vec3 vBindPos;\n' +
            shader.fragmentShader
              .replace(
                '#include <map_fragment>',
                `#include <map_fragment>
                vec3 kCol = diffuseColor.rgb;
                float kMax = max(kCol.r, max(kCol.g, kCol.b));
                float kMin = min(kCol.r, min(kCol.g, kCol.b));
                float kSat = (kMax - kMin) / max(0.001, kMax);

                // 1. Eye iris mask inside recessed brow socket
                float inEyeBox =
                  smoothstep(0.352, 0.366, vBindPos.z) * (1.0 - smoothstep(0.432, 0.448, vBindPos.z)) *
                  smoothstep(0.285, 0.298, vBindPos.y) * (1.0 - smoothstep(0.340, 0.354, vBindPos.y)) *
                  smoothstep(0.028, 0.038, abs(vBindPos.x)) * (1.0 - smoothstep(0.078, 0.092, abs(vBindPos.x)));
                float warmEye = smoothstep(0.40, 0.68, kSat) * smoothstep(0.04, 0.14, kCol.r) *
                  smoothstep(1.18, 1.55, kCol.r / max(0.002, kCol.g)) *
                  smoothstep(1.90, 3.00, kCol.r / max(0.002, kCol.b));
                float kEyeMask = clamp(inEyeBox * warmEye, 0.0, 1.0);

                // 2. Velvety moss on spine/shoulders/back
                float kMossMask = clamp(
                  smoothstep(0.86, 1.08, kCol.g / max(0.002, kCol.r)) *
                  smoothstep(1.35, 2.05, kCol.g / max(0.002, kCol.b)) *
                  smoothstep(0.20, 0.44, kSat) *
                  smoothstep(0.12, 0.22, vBindPos.y) *
                  (1.0 - smoothstep(0.18, 0.28, abs(vBindPos.x))),
                  0.0, 1.0
                );

                // 3. Thin leathery translucent wing membranes
                float inWingZone = smoothstep(0.115, 0.205, abs(vBindPos.x)) * smoothstep(0.14, 0.28, vBindPos.y);
                float warmWeb = smoothstep(0.32, 0.62, kSat) * smoothstep(0.035, 0.13, kCol.r - kCol.b) *
                  smoothstep(1.10, 1.55, kCol.r / max(0.002, kCol.g));
                float kWingMask = clamp(inWingZone * warmWeb, 0.0, 1.0);

                // 4. Keratin horns (head curls) and claws (near ground)
                float inHornZone = smoothstep(0.16, 0.26, vBindPos.z) * smoothstep(0.26, 0.34, vBindPos.y) * (1.0 - inEyeBox);
                float inClawZone = (1.0 - smoothstep(0.045, 0.082, vBindPos.y)) * smoothstep(0.09, 0.18, kCol.r);
                float warmKeratin = smoothstep(0.34, 0.62, kSat) * smoothstep(1.15, 1.65, kCol.r / max(0.002, kCol.g)) *
                  smoothstep(1.75, 2.85, kCol.r / max(0.002, kCol.b));
                float kHornMask = clamp(max(inHornZone * warmKeratin, inClawZone * smoothstep(0.18, 0.42, kSat)), 0.0, 1.0) * (1.0 - kEyeMask) * (1.0 - kWingMask);

                // 5. Armored stone plates (remainder)
                float kStoneMask = clamp(1.0 - max(max(kMossMask, kWingMask), max(kHornMask, kEyeMask)), 0.0, 1.0);

                // World of Warcraft hand-painted vibrancy + optional brighter stylized cartoon mode!
                vec3 kLuma = vec3(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)));
                diffuseColor.rgb = mix(kLuma, diffuseColor.rgb, mix(1.14, 1.30, cartoonMode));
                diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.95, 1.09, 0.88), kMossMask * 0.35);
                diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.05, 0.99, 0.92), kHornMask * 0.25);
                diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.06, 0.97, 0.88), kWingMask * 0.25);
                // Brighter, sunnier lifted midtones in Cartoon mode
                diffuseColor.rgb = mix(diffuseColor.rgb, pow(clamp(diffuseColor.rgb, 0.0, 1.0), vec3(0.84)) * 1.12, cartoonMode);`
              )
              .replace(
                '#include <roughnessmap_fragment>',
                `#include <roughnessmap_fragment>
                // Matte painterly Blizzard/WoW finish — kills glossy 3D-plastic highlights that hide brushwork!
                roughnessFactor = mix(roughnessFactor, 0.96, kMossMask * 0.92);
                roughnessFactor = mix(roughnessFactor, mix(0.72, 0.86, cartoonMode), kHornMask * 0.85);
                roughnessFactor = mix(roughnessFactor, 0.84, kWingMask * 0.85);
                roughnessFactor = mix(roughnessFactor, 0.94, kStoneMask * 0.85);
                roughnessFactor = mix(roughnessFactor, 0.18, kEyeMask * 0.90);`
              )
              .replace(
                '#include <metalnessmap_fragment>',
                `#include <metalnessmap_fragment>
                // Pure hand-painted dielectric (no metallic plastic sheen on keratin horns!)
                metalnessFactor = 0.0;`
              )
              .replace(
                '#include <opaque_fragment>',
                `vec3 kN = normalize(normal);
                vec3 kV = normalize(vViewPosition);
                float kNdotV = max(0.0, dot(kN, kV));
                float edge = pow(1.0 - kNdotV, 3.2);
                vec3 towardKey = normalize(mat3(viewMatrix) * keyDir);
                float side = dot(kN, towardKey);

                // Hand-painted WoW stylized wrap-lighting lift:
                float wrapSun = clamp(side * 0.5 + 0.5, 0.0, 1.0);
                vec3 paintedBase = diffuseColor.rgb * mix(vec3(0.76, 0.72, 0.82), vec3(1.06, 1.02, 0.95), wrapSun);
                // Brighter 3-band stylized toon ramp for "Яркий мульт" mode (Hearthstone / Pixar warmth!)
                float toonBand = 0.68 + 0.20 * smoothstep(0.18, 0.34, wrapSun) + 0.22 * smoothstep(0.58, 0.74, wrapSun);
                vec3 toonTint = mix(vec3(0.95, 0.86, 0.96), vec3(1.08, 1.03, 0.93), smoothstep(0.25, 0.72, wrapSun));
                vec3 toonCol = diffuseColor.rgb * toonBand * toonTint * (0.72 + 0.34 * sunWarmth);
                vec3 wowCol = mix(outgoingLight, paintedBase * (0.48 + 0.44 * sunWarmth), 0.46);
                outgoingLight = mix(wowCol, mix(outgoingLight * 0.35 + toonCol * 0.82, toonCol, 0.55), cartoonMode);

                // Subtle single warm-sun rim + clean dark-warm ink edge only in Cartoon mode
                vec3 rimTint = mix(vec3(0.08, 0.11, 0.16), vec3(0.42, 0.24, 0.10) * (0.45 + 0.55 * sunWarmth), smoothstep(-0.1, 0.85, side));
                outgoingLight += edge * rimTint * mix(0.48, 0.75, cartoonMode) * smoothstep(-0.15, 0.5, side);
                // Gentle comic silhouette contour on outermost rim in Cartoon mode
                float inkEdge = smoothstep(0.68, 0.90, 1.0 - kNdotV) * cartoonMode * (1.0 - smoothstep(0.35, 0.85, side));
                outgoingLight *= 1.0 - inkEdge * 0.42;

                // Subtle warm translucent glow through thin wing membranes without washing out painted veins
                float backScatter = pow(clamp(dot(-kV, towardKey) * 0.5 + 0.5, 0.0, 1.0), 1.8);
                outgoingLight += kWingMask * diffuseColor.rgb * vec3(0.85, 0.36, 0.08) * (0.12 + 0.34 * backScatter) * (0.45 + 0.55 * sunWarmth);

                // Preserve the crisp hand-painted amber iris & DARK PUPIL! Only gentle multiplicative warmth + tiny catchlight
                float eyeSpec = pow(max(0.0, dot(reflect(-kV, kN), towardKey)), 42.0);
                outgoingLight += kEyeMask * (diffuseColor.rgb * vec3(1.15, 0.55, 0.12) * (0.35 + 0.45 * eyeFocus) + vec3(1.0, 0.95, 0.82) * eyeSpec * 0.42);

                // Warm inner-snout fire reflection near lips when breathing fire
                float snoutHeat = smoothstep(0.32, 0.48, vBindPos.z) * (1.0 - smoothstep(0.28, 0.36, vBindPos.y)) * (1.0 - smoothstep(0.05, 0.11, abs(vBindPos.x)));
                outgoingLight += snoutHeat * fireHeat * vec3(1.35, 0.42, 0.04) * 0.52;
                #include <opaque_fragment>`
              );
        };
      }
    }
  });

  // True CONCAVE inner throat shell (BackSide) so looking into the open mouth reveals a deep dark 3D gullet
  // with natural interior shading — never a flat lip triangle and never a convex red ball!
  const throatMat = new T.MeshStandardMaterial({
    color: 0x120304,
    roughness: 0.96,
    metalness: 0.0,
    emissive: new T.Color(0x180302),
    emissiveIntensity: 0.06,
    side: T.BackSide,
    clippingPlanes: clipPlanes || []
  });
  oralMaterials.push(throatMat);
  if (nodes.palate) {
    const gullet = new T.Mesh(new T.SphereGeometry(0.062, 16, 12), throatMat);
    gullet.name = 'InnerThroat';
    gullet.scale.set(0.95, 0.78, 1.18);
    gullet.position.set(0, -0.026, -0.030);
    gullet.castShadow = false;
    nodes.palate.add(gullet);
  }
  if (nodes.jaw) {
    // Dark floor & cheek backing inside the lower jaw so no sky ever leaks through the jaw hinge or sides
    const jawMat = new T.MeshStandardMaterial({
      color: 0x1a0506,
      roughness: 0.94,
      metalness: 0.0,
      emissive: new T.Color(0x140303),
      emissiveIntensity: 0.05,
      clippingPlanes: clipPlanes || []
    });
    oralMaterials.push(jawMat);
    const jawBed = new T.Mesh(new T.SphereGeometry(0.042, 14, 10), jawMat);
    jawBed.name = 'InnerJawBed';
    jawBed.scale.set(0.74, 0.14, 0.86);
    jawBed.position.set(0, -0.004, 0.044);
    jawBed.castShadow = false;
    nodes.jaw.add(jawBed);
  }
  // Internal throat-to-neck seal tucked cleanly INSIDE the neck column behind the jaw hinge:
  // invisible in idle, smoothly fills the inner throat behind the chin when head pitches high!
  const neckSealMat = new T.MeshStandardMaterial({
    color: 0x6b5144,
    roughness: 0.96,
    metalness: 0.0,
    clippingPlanes: clipPlanes || []
  });
  if (nodes.palate) {
    const neckSeal = new T.Mesh(new T.SphereGeometry(0.040, 14, 10), neckSealMat);
    neckSeal.name = 'NeckHeadSeal';
    neckSeal.scale.set(0.84, 0.78, 0.88);
    neckSeal.position.set(0, -0.038, -0.082);
    neckSeal.castShadow = false;
    nodes.palate.add(neckSeal);
  }

  // Local warm oral cavity & dragonfire point light deep inside the throat
  const mouthLight = new T.PointLight(0xff8c3a, 0, 2.4, 2.0);
  const anchor = nodes.palate || nodes.muzzle || nodes.head || dragonScene;
  if (anchor === nodes.palate) {
    mouthLight.position.set(0, -0.024, 0.005);
  } else if (anchor === nodes.muzzle) {
    mouthLight.position.set(0, 0.004, -0.045);
  } else {
    mouthLight.position.set(0, 0.26, 0.40);
  }
  anchor.add(mouthLight);

  function update({ jawDeg = 0, phase = 'idle', fireIntensity = 0, skyState = null }) {
    const jawFrac = T.MathUtils.clamp((jawDeg - 3) / 34, 0, 1);

    // Eye liveliness matches mood: dim in sleep, warm alert in idle/walk, fierce in roar/fire
    const targetEye =
      phase === 'sleep' ? 0.14 :
      phase === 'angry' || phase === 'game_fire' || fireIntensity > 0.1 ? 1.25 :
      phase === 'game_berry' ? 1.05 :
      phase === 'recover' || phase === 'fall' ? 0.92 : 0.76;
    eyeFocus.value += (targetEye - eyeFocus.value) * 0.15;

    fireHeat.value = T.MathUtils.clamp(fireIntensity, 0, 1);

    // Track sky/sun warmth so wing translucency & rim respond naturally to time of day & storm
    if (skyState) {
      const hour = skyState.hour ?? 19;
      const dayish = T.MathUtils.clamp(Math.sin(((hour - 5.2) / 15.2) * Math.PI), 0, 1);
      const stormDim = skyState.weather >= 3 ? 0.52 : 1.0;
      sunWarmth.value = Math.max(0.22, dayish * stormDim + (skyState.flash || 0) * 0.6);
    }

    // Open mouth light: subtle warm illumination on fangs & tongue, warm ember glow only during fire
    const baseMouthLight = jawFrac * 0.28;
    const fireLight = fireHeat.value * 1.45;
    mouthLight.intensity = baseMouthLight + fireLight;
    if (fireHeat.value > 0.08) {
      mouthLight.color.setHex(0xff7820);
      mouthLight.distance = 3.2;
    } else {
      mouthLight.color.setHex(0xffa466);
      mouthLight.distance = 1.6;
    }

    // Deep throat stays naturally dark shadowed crimson in roars, warming softly to ember orange during fire
    for (const m of oralMaterials) {
      m.emissiveIntensity = 0.05 + jawFrac * 0.06 + fireHeat.value * 0.52;
      if (fireHeat.value > 0.08) m.emissive.setHex(0xa83206);
      else m.emissive.setHex(0x1a0303);
    }
    if (tongueMat) {
      tongueMat.emissiveIntensity = 0.06 + jawFrac * 0.08 + fireHeat.value * 0.28;
    }
    if (ivoryMat) {
      ivoryMat.emissiveIntensity = 0.14 + jawFrac * 0.18 + fireHeat.value * 0.32;
    }
  }

  return { update, mouthLight, uniforms: { eyeFocus, fireHeat, sunWarmth, cartoonMode } };
}
