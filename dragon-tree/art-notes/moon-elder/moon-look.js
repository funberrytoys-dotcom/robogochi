import * as T from 'three';

/**
 * Blizzard / World of Warcraft AAA stylized material shader for the Moon Elder Dragon.
 * Upgraded for crisp 3D volume, zero washed-out chalkiness, and living sapphire eyes:
 *   1. True material separation: velvety matte feathers & dorsal plumage, sculpted satin
 *      celestial moon-gold (horns, tail crescent, golden feather tips), glossy jewel-like
 *      sapphire eyes with specular catchlight, and soft backlit wing translucency.
 *   2. Real directional sunlight + sky shadow carving (replaces the old flat pastel wash!).
 *   3. Living periodic eye blinking (`blink` uniform driven by moon-motion.js) + sky warmth sync!
 *   4. Live WoW / Bright Cartoon toggle (`cartoonMode`) + Before/After texture toggle (`setRawTexture`).
 */
export function enhanceMoonLook(dragonScene, rawColorTex = null) {
  const cartoonMode = { value: 0.0 };
  const castGlow = { value: 0.0 };
  const blink = { value: 0.0 };
  const sunWarmth = { value: 0.82 };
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
      if (mat.map) mat.map.anisotropy = 8;
      if (mat.normalMap) { mat.normalMap.dispose(); mat.normalMap = null; }
      wowColorTex = mat.map;
      mainMat = mat;

      mat.onBeforeCompile = sh => {
        sh.uniforms.cartoonMode = cartoonMode;
        sh.uniforms.castGlow = castGlow;
        sh.uniforms.blink = blink;
        sh.uniforms.sunWarmth = sunWarmth;
        sh.uniforms.keyDir = keyDir;
        sh.vertexShader = 'varying vec3 vMoonBind;\n' + sh.vertexShader.replace(
          '#include <skinning_vertex>',
          'vMoonBind = position;\n#include <skinning_vertex>'
        );
        sh.fragmentShader =
          'uniform float cartoonMode;\nuniform float castGlow;\nuniform float blink;\nuniform float sunWarmth;\nuniform vec3 keyDir;\nvarying vec3 vMoonBind;\n' +
          sh.fragmentShader
            .replace(
              '#include <map_fragment>',
              `#include <map_fragment>
              vec3 mc = diffuseColor.rgb;
              float cMax = max(mc.r, max(mc.g, mc.b));
              float cMin = min(mc.r, min(mc.g, mc.b));
              float cSat = (cMax - cMin) / max(0.001, cMax);

              // 1. Living sapphire eyes inside exact bind-space head sockets (center X ~ 0.064)
              float inEyeSocket =
                smoothstep(0.56, 0.59, vMoonBind.y) * (1.0 - smoothstep(0.67, 0.71, vMoonBind.y)) *
                smoothstep(0.37, 0.395, vMoonBind.z) * (1.0 - smoothstep(0.455, 0.48, vMoonBind.z)) *
                smoothstep(0.012, 0.025, abs(vMoonBind.x - 0.064)) * (1.0 - smoothstep(0.068, 0.085, abs(vMoonBind.x - 0.064)));
              float isSapphire = smoothstep(0.05, 0.14, mc.b - mc.r) * smoothstep(0.18, 0.42, mc.b);
              float isDarkPupil = (1.0 - smoothstep(0.08, 0.24, cMax)) * inEyeSocket;
              float kEyeMask = clamp(inEyeSocket * max(isSapphire, isDarkPupil), 0.0, 1.0);

              // 2. Sculpted celestial moon-gold (horns, tail crescent, golden feather tips)
              float kGoldMask = clamp(
                smoothstep(0.18, 0.44, cSat) *
                smoothstep(0.48, 0.76, mc.r) *
                smoothstep(0.40, 0.68, mc.g) *
                smoothstep(1.22, 1.75, mc.r / max(0.01, mc.b)),
                0.0, 1.0
              ) * (1.0 - kEyeMask);

              // 3. Feathered wing zones for delicate twilight translucency
              float kWingMask = smoothstep(0.14, 0.24, abs(vMoonBind.x - 0.064)) * smoothstep(0.22, 0.36, vMoonBind.y);

              // Rich Blizzard/WoW painterly color vibrance (no chalky pastel washout!)
              vec3 luma = vec3(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)));
              diffuseColor.rgb = mix(luma, diffuseColor.rgb, mix(1.16, 1.28, cartoonMode));
              // Slight warm-gold boost on celestial gold accents
              diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.06, 1.01, 0.90), kGoldMask * 0.32);
              // Brighter lifted midtones only in Cartoon mode
              diffuseColor.rgb = mix(diffuseColor.rgb, pow(clamp(diffuseColor.rgb, 0.0, 1.0), vec3(0.86)) * 1.08, cartoonMode);

              // Living periodic eye blink: smooth lavender eyelid sweeps down across eye socket!
              float lidLine = mix(0.69, 0.57, blink);
              float lidCover = smoothstep(lidLine - 0.010, lidLine + 0.012, vMoonBind.y) * kEyeMask * smoothstep(0.02, 0.15, blink);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.56, 0.38, 0.74), lidCover);`
            )
            .replace(
              '#include <roughnessmap_fragment>',
              `#include <roughnessmap_fragment>
              // True material contrast: matte velvety feathers (0.90), satin moon-gold (0.38), glossy sapphire cornea (0.12)!
              roughnessFactor = mix(roughnessFactor, 0.90, 0.65);
              roughnessFactor = mix(roughnessFactor, mix(0.38, 0.56, cartoonMode), kGoldMask * 0.90);
              roughnessFactor = mix(roughnessFactor, 0.12, kEyeMask * (1.0 - blink) * 0.95);`
            )
            .replace(
              '#include <metalnessmap_fragment>',
              `#include <metalnessmap_fragment>
              // Subtle warm satin metallic sheen on celestial gold horns & crescent
              metalnessFactor = kGoldMask * mix(0.18, 0.08, cartoonMode);`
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

              // Sculptural WoW hand-painted lighting (preserves deep twilight shadows & bright sunlit highlights!)
              vec3 wowWrap = diffuseColor.rgb * mix(vec3(0.46, 0.40, 0.66), vec3(1.08, 1.03, 0.98), smoothstep(0.06, 0.92, wrap));
              vec3 wowCol = mix(outgoingLight, wowWrap * (0.56 + 0.36 * sunWarmth), 0.24);

              // Bright 3-band Hearthstone/Pixar toon ramp for "Яркий мульт" mode
              float band = 0.66 + 0.20 * smoothstep(0.18, 0.34, wrap) + 0.22 * smoothstep(0.56, 0.74, wrap);
              vec3 toonCol = diffuseColor.rgb * band * mix(vec3(0.84, 0.78, 0.98), vec3(1.08, 1.04, 0.96), wrap);
              outgoingLight = mix(wowCol, mix(outgoingLight * 0.36 + toonCol * 0.82, toonCol, 0.52), cartoonMode);

              // Crisp moonlit rim separating silhouette from sky & foliage
              vec3 rimC = mix(vec3(0.24, 0.20, 0.54), vec3(0.68, 0.58, 0.34) * (0.5 + 0.5 * sunWarmth), smoothstep(-0.1, 0.8, side));
              outgoingLight += edge * rimC * mix(0.42, 0.68, cartoonMode) * smoothstep(-0.2, 0.5, side);

              // Subtle comic ink contour only in Cartoon mode
              float ink = smoothstep(0.70, 0.92, 1.0 - mNdotV) * cartoonMode * (1.0 - smoothstep(0.35, 0.85, side));
              outgoingLight *= 1.0 - ink * 0.38;

              // Delicate translucent violet-rose glow through backlit wing feathers
              float back = pow(clamp(dot(-mV, toKey) * 0.5 + 0.5, 0.0, 1.0), 1.8);
              outgoingLight += kWingMask * diffuseColor.rgb * vec3(0.62, 0.36, 0.86) * (0.08 + 0.24 * back);

              // Living glossy sapphire eyes: radiant iris inner depth + sharp white cornea catchlight!
              float eyeSpec = pow(max(0.0, dot(reflect(-mV, mN), toKey)), 48.0);
              float eyeOpen = 1.0 - smoothstep(0.25, 0.75, blink);
              outgoingLight += kEyeMask * eyeOpen * (diffuseColor.rgb * vec3(0.22, 0.45, 1.15) * 0.36 + vec3(1.0, 0.98, 0.95) * eyeSpec * 0.62);

              // Subtle celestial gold glow on crescent horns & tail moon (blazing bright during Starlight Cast!)
              outgoingLight += kGoldMask * vec3(0.95, 0.76, 0.28) * (0.08 + 0.5 * castGlow);   // stronger washed the feathers out to white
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

  function update({ blink: b = 0, skyState = null } = {}) {
    blink.value = T.MathUtils.clamp(b, 0, 1);
    if (skyState) {
      const hour = skyState.hour ?? 19;
      const dayish = T.MathUtils.clamp(Math.sin(((hour - 5.2) / 15.2) * Math.PI), 0, 1);
      const stormDim = skyState.weather >= 3 ? 0.55 : 1.0;
      sunWarmth.value = Math.max(0.30, dayish * stormDim + (skyState.flash || 0) * 0.55);
    }
  }

  return {
    uniforms: { cartoonMode, castGlow, blink, sunWarmth, keyDir },
    update,
    setRawTexture
  };
}
