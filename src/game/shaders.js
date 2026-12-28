import * as THREE from 'three';

/**
 * Lightweight procedural GLSL atmospheric sky dome with Rayleigh/Mie scattering,
 * crisp solar disc (never blown out), layered sunlit cirrus/cumulus clouds,
 * subtle dusk zenith stars, and seamless horizon fog matching.
 */
export function createSkyShaderMaterial(envCfg) {
  const isSunset = envCfg.id === 'sunset';
  const sunDir = new THREE.Vector3(...(envCfg.sunPos || [18, 15, -240])).normalize();

  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(envCfg.skyTop) },
      uMidColor: { value: new THREE.Color(envCfg.skyMid) },
      uHorizonColor: { value: new THREE.Color(envCfg.skyHorizon) },
      uLowColor: { value: new THREE.Color(envCfg.skyLow) },
      uGroundColor: { value: new THREE.Color(isSunset ? '#1e2234' : '#4a6475') },
      uSunDir: { value: sunDir },
      uSunColor: { value: new THREE.Color(isSunset ? '#ffd6a0' : '#fff8e6') },
      uTime: { value: 0 },
      uIsSunset: { value: isSunset ? 1.0 : 0.0 }
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uLowColor;
      uniform vec3 uGroundColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uTime;
      uniform float uIsSunset;
      varying vec3 vWorldDir;

      // Clean smooth value noise (zero harsh grain/stipple)
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float amp = 0.52;
        mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
        for (int i = 0; i < 5; i++) {
          v += amp * noise(p);
          p = rot * p * 2.04 + vec2(1.7, 9.2);
          amp *= 0.48;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        float y = d.y;

        // Crisp photographic Rayleigh sky gradient with smooth aerial horizon transition
        vec3 col;
        if (y >= 0.0) {
          float h1 = smoothstep(0.0, 0.28, y);
          float h2 = smoothstep(0.18, 0.72, y);
          col = mix(uLowColor, uHorizonColor, smoothstep(0.0, 0.09, y));
          col = mix(col, uMidColor, h1);
          col = mix(col, uTopColor, h2);
        } else {
          col = mix(uLowColor, uGroundColor, smoothstep(0.0, -0.22, y));
        }

        // Crisp physical solar disc + natural Mie scattering halo (never muddy or blown out)
        vec3 sunDirN = normalize(uSunDir);
        float sunDot = max(dot(d, sunDirN), 0.0);
        float mie = pow(sunDot, 12.0) * (uIsSunset > 0.5 ? 0.36 : 0.12);
        float aureole = pow(sunDot, 160.0) * (uIsSunset > 0.5 ? 0.46 : 0.22);
        float disc = smoothstep(0.99925, 0.99968, sunDot);
        col += uSunColor * (mie + aureole * 0.75);
        col = mix(col, vec3(1.0, 0.98, 0.92), disc * 0.96);

        // Realistic multi-layered volumetric-style sunlit cumulus + wispy high cirrus clouds
        if (y > 0.022) {
          vec2 baseUv = d.xz / (y + 0.14);
          vec2 drift = vec2(uTime * 0.0055, uTime * 0.0020);

          // High delicate wispy cirrus layer
          float cirrus = fbm(baseUv * vec2(0.75, 1.35) + drift * 0.6 + vec2(8.1, -3.4));
          float cirrusMask = smoothstep(0.58, 0.88, cirrus) * smoothstep(0.06, 0.25, y) * smoothstep(0.98, 0.35, y);
          vec3 cirrusCol = uIsSunset > 0.5 ? vec3(1.0, 0.76, 0.56) : vec3(0.97, 0.99, 1.0);
          col = mix(col, cirrusCol, cirrusMask * (uIsSunset > 0.5 ? 0.34 : 0.26));

          // Sculpted cumulus banks with soft domain warp + directional sunward lit tops & cool undersides
          vec2 cUv = baseUv * 0.92 + drift;
          float warp = fbm(cUv * 0.72 + vec2(2.4, 5.1));
          vec2 wUv = cUv + vec2(warp - 0.5, (warp - 0.5) * 0.6) * 0.42;
          float density = fbm(wUv);
          float detail = fbm(wUv * 2.25 + vec2(3.7, -2.1));
          float cloudShape = density * 0.76 + detail * 0.24;
          float cloudMask = smoothstep(0.46, 0.72, cloudShape);
          float horizonFade = smoothstep(0.025, 0.14, y) * smoothstep(0.99, 0.46, y);

          // Directional lighting across cloud tops by sampling slightly toward sun direction
          vec2 sunStep = sunDirN.xz * 0.085;
          float densitySun = fbm(wUv + sunStep);
          float litSlope = clamp((density - densitySun) * 3.4 + 0.54, 0.0, 1.0);

          vec3 cloudShadow = uIsSunset > 0.5 ? vec3(0.28, 0.20, 0.34) : vec3(0.68, 0.78, 0.89);
          vec3 cloudMid = uIsSunset > 0.5 ? vec3(0.86, 0.48, 0.42) : vec3(0.91, 0.94, 0.98);
          vec3 cloudLit = uIsSunset > 0.5 ? vec3(1.0, 0.78, 0.52) : vec3(1.0, 0.99, 0.97);
          float silverRim = pow(sunDot, 6.0) * (1.0 - cloudMask * 0.55) * 0.52;

          vec3 cloudCol = mix(cloudShadow, cloudMid, smoothstep(0.15, 0.58, litSlope));
          cloudCol = mix(cloudCol, cloudLit, smoothstep(0.48, 0.92, litSlope) + silverRim);

          col = mix(col, cloudCol, cloudMask * horizonFade * (uIsSunset > 0.5 ? 0.82 : 0.78));
        }

        // Subtle clean dusk stars only near dark zenith at sunset (never during daylight)
        if (uIsSunset > 0.5 && y > 0.36) {
          float star = step(0.9978, hash(floor(d.xz / (y + 0.22) * 145.0)));
          col += vec3(0.88, 0.94, 1.0) * star * smoothstep(0.36, 0.72, y) * 0.30;
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
}

/**
 * Lightweight animated GLSL coastal bay water shader with dual scrolling wave normals,
 * Fresnel sky reflection, crisp solar specular glint trail, and subtle shoreline foam.
 */
export function createWaterShaderMaterial(envCfg) {
  const isSunset = envCfg.id === 'sunset';
  const sunDir = new THREE.Vector3(...(envCfg.sunPos || [18, 15, -240])).normalize();

  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: sunDir },
      uDeepColor: { value: new THREE.Color(isSunset ? '#08243d' : '#085678') },
      uShallowColor: { value: new THREE.Color(isSunset ? '#125474' : '#1490b5') },
      uSkyColor: { value: new THREE.Color(isSunset ? '#b87e88' : '#a8d8f4') },
      uSunColor: { value: new THREE.Color(isSunset ? '#ffd8a0' : '#fff7dc') },
      uFogColor: { value: new THREE.Color(envCfg.fogColor) },
      uFogDensity: { value: envCfg.fogDensity ?? 0.0028 }
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uSkyColor;
      uniform vec3 uSunColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec3 vWorldPos;
      varying vec2 vUv;

      float wave(vec2 p, float t) {
        float w = 0.0;
        w += sin(p.x * 0.42 + t * 1.45) * 0.35;
        w += sin(p.y * 0.36 - t * 1.15) * 0.30;
        w += sin((p.x + p.y) * 0.72 + t * 2.05) * 0.20;
        w += sin((p.x * 1.3 - p.y * 0.9) * 0.95 - t * 2.4) * 0.15;
        return w;
      }

      void main() {
        vec2 p = vWorldPos.xz;
        float eps = 0.35;
        float h0 = wave(p, uTime);
        float hx = wave(p + vec2(eps, 0.0), uTime);
        float hz = wave(p + vec2(0.0, eps), uTime);
        vec3 n = normalize(vec3((h0 - hx) * 0.28, 1.0, (h0 - hz) * 0.28));

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(dot(viewDir, n), 0.0), 3.4);

        // Edge shallow water & animated shoreline foam near seawalls (uv.x close to 0 or 1)
        float edgeDist = min(vUv.x, 1.0 - vUv.x);
        float shallow = 1.0 - smoothstep(0.0, 0.22, edgeDist);
        float foam = (1.0 - smoothstep(0.0, 0.045, edgeDist)) * (0.55 + 0.45 * sin(p.y * 0.65 + uTime * 3.0));

        vec3 baseCol = mix(uDeepColor, uShallowColor, shallow * 0.75);
        vec3 col = mix(baseCol, uSkyColor, clamp(fresnel * 0.68 + 0.10, 0.0, 0.72));

        // Crisp shimmering specular sun path across water ripples
        vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
        float specTight = pow(max(dot(n, halfVec), 0.0), 96.0);
        float specWide = pow(max(dot(n, halfVec), 0.0), 18.0);
        col += uSunColor * (specTight * 1.35 + specWide * 0.26);

        // Shoreline foam crest
        col = mix(col, vec3(0.92, 0.96, 1.0), foam * 0.65);

        // Exponential distance fog matching scene.fog
        float dist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
}

export function syncSkyUniforms(skyMat, envCfg) {
  if (!skyMat || !skyMat.uniforms) return;
  const isSunset = envCfg.id === 'sunset';
  skyMat.uniforms.uTopColor.value.set(envCfg.skyTop);
  skyMat.uniforms.uMidColor.value.set(envCfg.skyMid);
  skyMat.uniforms.uHorizonColor.value.set(envCfg.skyHorizon);
  skyMat.uniforms.uLowColor.value.set(envCfg.skyLow);
  skyMat.uniforms.uGroundColor.value.set(isSunset ? '#1e2234' : '#4a6475');
  skyMat.uniforms.uSunDir.value.set(...(envCfg.sunPos || [18, 15, -240])).normalize();
  skyMat.uniforms.uSunColor.value.set(isSunset ? '#ffd6a0' : '#fff8e6');
  skyMat.uniforms.uIsSunset.value = isSunset ? 1.0 : 0.0;
}

export function syncWaterUniforms(waterMat, envCfg) {
  if (!waterMat || !waterMat.uniforms) return;
  const isSunset = envCfg.id === 'sunset';
  waterMat.uniforms.uSunDir.value.set(...(envCfg.sunPos || [18, 15, -240])).normalize();
  waterMat.uniforms.uDeepColor.value.set(isSunset ? '#08243d' : '#085678');
  waterMat.uniforms.uShallowColor.value.set(isSunset ? '#125474' : '#1490b5');
  waterMat.uniforms.uSkyColor.value.set(isSunset ? '#b87e88' : '#a8d8f4');
  waterMat.uniforms.uSunColor.value.set(isSunset ? '#ffd8a0' : '#fff7dc');
  waterMat.uniforms.uFogColor.value.set(envCfg.fogColor);
  waterMat.uniforms.uFogDensity.value = envCfg.fogDensity ?? 0.0028;
}

/**
 * Lightweight zero-extra-pass wet asphalt PBR shader injection via onBeforeCompile.
 * Adds selective puddles, porosity darkening, damped water normals, subtle animated
 * rain ripples, Fresnel sky & building-silhouette reflections, anisotropic streetlamp
 * streaks, and real-time player car taillight/headlight reflection ribbons on wet roads.
 *
 * Uses a single shared shader program key so Android GPUs compile it once across all
 * road segments and intersections, and gracefully disables on 'potato' quality tier.
 */
export function enhanceWetRoadMaterial(mat, opts = {}) {
  const {
    wetMap = null,
    wetStrength = 1.0,
    isSunset = false,
    lampSpacing = 32.0,
    hasSideBuildings = true,
    isPlainPatch = false
  } = opts;

  const uniforms = {
    uWetMap: { value: wetMap },
    uHasWetMap: { value: wetMap ? 1.0 : 0.0 },
    uWetStrength: { value: wetStrength },
    uWetTime: { value: 0.0 },
    uWetScrollZ: { value: 0.0 },
    uWetIsSunset: { value: isSunset ? 1.0 : 0.0 },
    uWetSkyCol: { value: new THREE.Color(isSunset ? '#c8806a' : '#8ec0e6') },
    uWetHorizonCol: { value: new THREE.Color(isSunset ? '#ffb978' : '#e4f2fb') },
    uWetLampCol: { value: new THREE.Color(isSunset ? '#ffbf64' : '#ffe8c2') },
    uWetAccentCol: { value: new THREE.Color(isSunset ? '#38cfff' : '#8dd6f0') },
    uWetLampSpacing: { value: lampSpacing },
    uWetHasBuildings: { value: hasSideBuildings ? 1.0 : 0.0 },
    uWetPlainPatch: { value: isPlainPatch ? 1.0 : 0.0 },
    uWetCarPos: { value: new THREE.Vector3(0, 0, 9999) },
    uWetCarFwd: { value: new THREE.Vector2(0, -1) },
    uWetCarBrake: { value: 0.0 },
    uWetUvRepeatY: { value: wetMap ? wetMap.repeat.y : 1.0 }
  };

  mat.userData.wetUniforms = uniforms;
  mat.customProgramCacheKey = () => 'wet-road-pbr-v1';

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    // 1) Vertex shader: emit world position + road UVs safely (no reliance on internal varying names)
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWetWorldPos;
        varying vec2 vWetUv;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vWetWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWetUv = uv;`
      );

    // 2) Fragment shader: declare uniforms + fast mobile-friendly procedural helpers
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWetWorldPos;
        varying vec2 vWetUv;
        uniform sampler2D uWetMap;
        uniform float uHasWetMap;
        uniform float uWetStrength;
        uniform float uWetTime;
        uniform float uWetScrollZ;
        uniform float uWetIsSunset;
        uniform vec3 uWetSkyCol;
        uniform vec3 uWetHorizonCol;
        uniform vec3 uWetLampCol;
        uniform vec3 uWetAccentCol;
        uniform float uWetLampSpacing;
        uniform float uWetHasBuildings;
        uniform float uWetPlainPatch;
        uniform vec3 uWetCarPos;
        uniform vec2 uWetCarFwd;
        uniform float uWetCarBrake;
        uniform float uWetUvRepeatY;`
      )
      // 3) Porosity darkening & puddle mask computation before lighting
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Fast single-sample puddle/damp mask + zero-texture cheap wave breakup (mobile GPU friendly!)
        float wetPuddle = 0.0;
        float wetDamp = 0.0;
        float wetBreak = 0.5;
        if (uWetStrength > 0.01) {
          vec2 wCoord = vec2(vWetWorldPos.x, vWetWorldPos.z - uWetScrollZ);
          wetBreak = 0.5 + 0.28 * sin(wCoord.x * 0.17 + sin(wCoord.y * 0.07) * 1.4) + 0.22 * cos(wCoord.y * 0.055 - wCoord.x * 0.09);

          if (uHasWetMap > 0.5) {
            vec2 mUv = vec2(vWetUv.x, vWetUv.y * uWetUvRepeatY);
            vec3 wm = texture2D(uWetMap, mUv).rgb;
            // Ultra-feathered puddle falloff so borders melt seamlessly into damp tarmac (zero sticker edges!)
            float pRaw = wm.r * 0.72 + wm.b * 0.20 + wetBreak * 0.22;
            float pLin = smoothstep(0.42, 0.90, pRaw);
            wetPuddle = pLin * pLin * uWetStrength;
            wetDamp = smoothstep(0.18, 0.80, wm.g * 0.74 + wetBreak * 0.34) * uWetStrength;
          } else {
            // Seamless wet intersections matching avenues
            float pLin = smoothstep(0.48, 0.90, wetBreak);
            wetPuddle = pLin * pLin * uWetStrength;
            wetDamp = smoothstep(0.24, 0.78, wetBreak * 0.9 + 0.12) * uWetStrength;
          }

          // Preserve bright painted double-yellow & white lane lines while darkening wet asphalt pores
          float paintMask = smoothstep(0.32, 0.62, max(diffuseColor.r, diffuseColor.g));
          float wetDark = mix(mix(1.0, 0.56, wetDamp * 0.88) * mix(1.0, 0.74, wetPuddle), 0.92, paintMask);
          diffuseColor.rgb *= wetDark;
        }`
      )
      // 4) Dynamic puddle roughness flattening (velvety wet puddles ~0.16, damp streaks ~0.36 — zero cream blowouts!)
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        if (uWetStrength > 0.01) {
          roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.36), wetDamp * 0.68);
          roughnessFactor = mix(roughnessFactor, 0.16, wetPuddle * 0.86);
        }`
      )
      // 5) Gently damp asphalt bumps inside calm puddles + subtle animated rain micro-ripples
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        if (uWetStrength > 0.01 && wetPuddle > 0.02) {
          vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          vec2 rp = vec2(vWetWorldPos.x, vWetWorldPos.z - uWetScrollZ) * 0.65;
          float r1 = sin(rp.x * 5.2 + rp.y * 4.1 - uWetTime * 4.6) * cos(rp.x * 3.7 - rp.y * 5.8 + uWetTime * 3.8);
          float ripAmp = r1 * 0.016 * wetPuddle * uWetStrength;
          vec3 flatWaterN = normalize(upV + vec3(ripAmp, 0.0, ripAmp * 0.8));
          normal = normalize(mix(normal, flatWaterN, clamp(wetPuddle * 0.72, 0.0, 0.62)));
        }`
      )
      // 6) Physically grounded Fresnel-additive reflections (NO opaque peach/tan stickers!)
      .replace(
        '#include <opaque_fragment>',
        `if (uWetStrength > 0.01) {
          vec3 viewVecW = cameraPosition - vWetWorldPos;
          float viewDist = length(viewVecW);
          vec3 viewDirW = viewVecW / max(viewDist, 0.001);
          float nDotV = clamp(viewDirW.y, 0.0, 1.0);
          float fresnelW = pow(1.0 - nDotV, 3.6);
          float puddleVis = clamp(wetPuddle * 1.10 + wetDamp * 0.24, 0.0, 1.0);
          float reflectMask = fresnelW * puddleVis * uWetStrength;
          float distFade = 1.0 - smoothstep(105.0, 260.0, viewDist);

          // A) Subtle dark sky/cloud sheen (additive-leaning so wet puddles stay deep glossy charcoal, NEVER opaque tan!)
          vec2 refCoord = vec2(vWetWorldPos.x, vWetWorldPos.z - uWetScrollZ);
          float cloudBand = 0.5 + 0.5 * sin(refCoord.x * 0.09 + refCoord.y * 0.035 + uWetTime * 0.08);
          vec3 skyRef = mix(uWetHorizonCol, uWetSkyCol, clamp(nDotV * 2.2, 0.0, 1.0));
          skyRef = mix(skyRef * 0.55, skyRef * 0.82, cloudBand * (uWetIsSunset > 0.5 ? 0.55 : 0.72));

          // B) Soft dark building silhouette reflections flanking urban avenues
          float laneEdge = smoothstep(0.14, 0.48, abs(vWetUv.x - 0.5));
          if (uWetHasBuildings > 0.5) {
            float bldgWave = smoothstep(0.15, 0.75, 0.5 + 0.5 * sin(refCoord.y * 0.085));
            float winSpark = smoothstep(0.76, 0.96, 0.5 + 0.5 * sin(refCoord.y * 0.75 + sin(refCoord.x * 1.9) * 1.5));
            float bldgSil = laneEdge * bldgWave * (0.52 + uWetPlainPatch * 0.16);
            vec3 bldgCol = mix(vec3(0.03, 0.04, 0.07), uWetLampCol * 0.42, winSpark * (uWetIsSunset > 0.5 ? 0.78 : 0.20));
            skyRef = mix(skyRef, bldgCol, bldgSil * 0.70);
          }

          // Restrained physical Fresnel sheen preserves dark glossy asphalt & cracks underneath!
          outgoingLight += skyRef * reflectMask * distFade * (uWetIsSunset > 0.5 ? 0.19 : 0.28);

          // C) Stretched anisotropic streetlight reflection ribbons along wet lanes
          float lampPhase = fract((vWetWorldPos.z - uWetScrollZ) / max(8.0, uWetLampSpacing)) - 0.5;
          float lampStreak = exp(-lampPhase * lampPhase * 15.0) * (uWetHasBuildings > 0.5 ? (0.30 + laneEdge * 0.90) : 0.75);
          float lampPower = (uWetIsSunset > 0.5 ? 0.62 : 0.12) * lampStreak * (fresnelW * (0.35 + puddleVis * 0.85)) * distFade * uWetStrength;
          outgoingLight += uWetLampCol * lampPower;

          // Subtle cool cyan/neon gutter accent glint at sunset/dusk
          if (uWetIsSunset > 0.5 && uWetHasBuildings > 0.5) {
            float neonStreak = smoothstep(0.55, 0.95, 0.5 + 0.5 * sin(refCoord.y * 0.09 + 2.4));
            outgoingLight += uWetAccentCol * neonStreak * laneEdge * reflectMask * 0.24 * distFade;
          }

          // D) Real-time player car taillight/brake reflection ribbon & subtle headlight wash!
          vec2 toFrag = vWetWorldPos.xz - uWetCarPos.xz;
          vec2 carRight = vec2(-uWetCarFwd.y, uWetCarFwd.x);
          float along = dot(toFrag, uWetCarFwd);
          float across = abs(dot(toFrag, carRight));
          float tailDist = max(0.0, -along - 2.0);
          float td1 = (across - 0.58) / 0.42;
          float td2 = across / 1.05;
          float tailMask = smoothstep(-1.4, -2.3, along) * exp(-tailDist * 0.20) * (exp(-td1 * td1) + 0.35 * exp(-td2 * td2));
          float brakeBoost = 1.0 + uWetCarBrake * 0.95;
          float tailVis = (uWetIsSunset > 0.5 ? 0.58 : 0.30) * brakeBoost * (0.28 + wetPuddle * 0.90 + wetDamp * 0.36) * uWetStrength;
          outgoingLight += vec3(1.0, 0.10, 0.14) * tailMask * tailVis;

          // Soft warm-white twin headlight reflection wash stretching ahead of the car
          float headDist = max(0.0, along - 2.0);
          float hd1 = across / 2.6;
          float headMask = smoothstep(1.4, 2.3, along) * exp(-headDist * 0.085) * exp(-hd1 * hd1);
          float headVis = (uWetIsSunset > 0.5 ? 0.24 : 0.08) * (0.25 + wetPuddle * 0.85 + wetDamp * 0.35) * uWetStrength;
          outgoingLight += vec3(0.95, 0.94, 0.86) * headMask * headVis;
        }
        #include <opaque_fragment>`
      );
  };
  mat.needsUpdate = true;
  return mat;
}

export function syncWetRoadUniforms(mat, envCfg, quality = 'medium') {
  const u = mat?.userData?.wetUniforms;
  if (!u) return;
  const isSunset = envCfg.id === 'sunset';
  const isDesert = envCfg.id === 'desert';
  const isSnow = envCfg.id === 'snow';
  // Keep desert subtly damp-dry / dusty; city day & sunset shine cinematically after rain!
  const baseQ = quality === 'potato' ? 0.0 : (quality === 'low' ? 0.62 : (quality === 'high' ? 1.0 : 0.86));
  const envScale = isDesert ? 0.18 : (isSnow ? 0.72 : 1.0);
  u.uWetStrength.value = baseQ * envScale;
  u.uWetIsSunset.value = isSunset ? 1.0 : 0.0;
  u.uWetSkyCol.value.set(isSunset ? '#c8806a' : (isSnow ? '#bcd6ea' : '#8ec0e6'));
  u.uWetHorizonCol.value.set(isSunset ? '#ffb978' : (isSnow ? '#eef6ff' : '#e4f2fb'));
  u.uWetLampCol.value.set(isSunset ? '#ffbf64' : '#ffe8c2');
  u.uWetAccentCol.value.set(isSunset ? '#38cfff' : '#8dd6f0');
}
