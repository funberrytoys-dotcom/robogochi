import * as T from 'three';

/**
 * World of Warcraft / Hearthstone hand-painted stylized shader for the Moon Elder Dragon.
 * Supports live switching between:
 *   - WoW Hand-Painted vs Bright Cartoon shading (`cartoonMode`)
 *   - Upgraded 2K WoW hand-painted texture vs raw Tripo original texture (`setRawTexture`)
 *   - Lunar spellcast glow on the golden crescent horns, wing tips & tail moon (`castGlow`)
 */
export function enhanceMoonLook(dragonScene, rawColorTex = null) {
  const cartoonMode = { value: 0.0 };
  const castGlow = { value: 0.0 };
  const keyDir = { value: new T.Vector3(-0.55, 0.65, 0.52).normalize() };
  let wowColorTex = null;
  let mainMat = null;

  dragonScene.traverse(n => {
    if (!n.isMesh) return;
    n.frustumCulled = false;
    n.castShadow = true;
    for (const mat of Array.isArray(n.material) ? n.material : [n.material]) {
      if (!mat || !mat.isMeshStandardMaterial || mat.userData._moonLook) continue;
      mat.userData._moonLook = true;
      mat.side = T.DoubleSide;
      wowColorTex = mat.map;
      mainMat = mat;

      mat.onBeforeCompile = sh => {
        sh.uniforms.cartoonMode = cartoonMode;
        sh.uniforms.castGlow = castGlow;
        sh.uniforms.keyDir = keyDir;
        sh.vertexShader = 'varying vec3 vMoonBind;\n' + sh.vertexShader.replace(
          '#include <skinning_vertex>',
          'vMoonBind = position;\n#include <skinning_vertex>'
        );
        sh.fragmentShader =
          'uniform float cartoonMode;\nuniform float castGlow;\nuniform vec3 keyDir;\nvarying vec3 vMoonBind;\n' +
          sh.fragmentShader
            .replace(
              '#include <map_fragment>',
              `#include <map_fragment>
              vec3 mc = diffuseColor.rgb;
              float cMax = max(mc.r, max(mc.g, mc.b));
              float cMin = min(mc.r, min(mc.g, mc.b));
              float cSat = (cMax - cMin) / max(0.001, cMax);
              // Detect luminous moon-gold horns, tail crescent & feather tips (warm golden yellow-cream)
              float kGoldMask = clamp(
                smoothstep(0.18, 0.45, cSat) *
                smoothstep(0.50, 0.78, mc.r) *
                smoothstep(0.42, 0.70, mc.g) *
                smoothstep(1.22, 1.75, mc.r / max(0.01, mc.b)),
                0.0, 1.0
              );
              // Detect feathered wing zones (extended X)
              float kWingMask = smoothstep(0.14, 0.24, abs(vMoonBind.x)) * smoothstep(0.22, 0.36, vMoonBind.y);
              // Crisp hand-painted vibrancy
              vec3 luma = vec3(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)));
              diffuseColor.rgb = mix(luma, diffuseColor.rgb, mix(1.12, 1.26, cartoonMode));
              diffuseColor.rgb = mix(diffuseColor.rgb, pow(clamp(diffuseColor.rgb, 0.0, 1.0), vec3(0.86)) * 1.10, cartoonMode);`
            )
            .replace(
              '#include <roughnessmap_fragment>',
              `#include <roughnessmap_fragment>
              roughnessFactor = mix(0.88, 0.52, kGoldMask * 0.85);`
            )
            .replace(
              '#include <metalnessmap_fragment>',
              `#include <metalnessmap_fragment>
              metalnessFactor = 0.0;`
            )
            .replace(
              '#include <opaque_fragment>',
              `vec3 mN = normalize(normal);
              vec3 mV = normalize(vViewPosition);
              float mNdotV = max(0.0, dot(mN, mV));
              float edge = pow(1.0 - mNdotV, 3.0);
              vec3 toKey = normalize(mat3(viewMatrix) * keyDir);
              float side = dot(mN, toKey);
              float wrap = clamp(side * 0.5 + 0.5, 0.0, 1.0);

              // Hand-painted WoW twilight wrap-lighting (never crushes lavender feathers into dark mud!)
              vec3 wowBase = diffuseColor.rgb * mix(vec3(0.76, 0.72, 0.90), vec3(1.08, 1.04, 1.00), wrap);
              vec3 wowCol = mix(outgoingLight, wowBase * 0.96, 0.54);

              // Bright stylized 3-band toon ramp for "Яркий мульт"
              float band = 0.72 + 0.18 * smoothstep(0.18, 0.34, wrap) + 0.20 * smoothstep(0.56, 0.74, wrap);
              vec3 toonCol = diffuseColor.rgb * band * mix(vec3(0.94, 0.88, 1.02), vec3(1.08, 1.05, 0.98), wrap);
              outgoingLight = mix(wowCol, mix(outgoingLight * 0.32 + toonCol * 0.82, toonCol, 0.58), cartoonMode);

              // Delicate moonlight silver-gold rim
              vec3 rimC = mix(vec3(0.28, 0.24, 0.58), vec3(0.62, 0.54, 0.30), smoothstep(-0.1, 0.8, side));
              outgoingLight += edge * rimC * mix(0.45, 0.65, cartoonMode);

              // Subtle comic silhouette contour in Cartoon mode
              float ink = smoothstep(0.70, 0.92, 1.0 - mNdotV) * cartoonMode * (1.0 - smoothstep(0.35, 0.85, side));
              outgoingLight *= 1.0 - ink * 0.38;

              // Translucent lavender-gold sheen through feathered wings
              float back = pow(clamp(dot(-mV, toKey) * 0.5 + 0.5, 0.0, 1.0), 1.6);
              outgoingLight += kWingMask * diffuseColor.rgb * vec3(0.55, 0.38, 0.75) * (0.10 + 0.25 * back);

              // Luminous lunar gold shimmer on crescent horns, tail moon & golden feather tips!
              outgoingLight += kGoldMask * vec3(0.95, 0.78, 0.32) * (0.16 + 1.05 * castGlow);
              #include <opaque_fragment>`
            );
      };
      mat.needsUpdate = true;
    }
  });

  function setRawTexture(useRaw) {
    if (!mainMat || !wowColorTex || !rawColorTex) return;
    mainMat.map = useRaw ? rawColorTex : wowColorTex;
    mainMat.needsUpdate = true;
  }

  return {
    uniforms: { cartoonMode, castGlow, keyDir },
    setRawTexture
  };
}
