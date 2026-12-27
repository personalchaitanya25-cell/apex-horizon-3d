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

      // Cheap value noise for crisp layered clouds on mobile GPUs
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
        float amp = 0.5;
        for (int i = 0; i < 4; i++) {
          v += amp * noise(p);
          p = p * 2.05 + vec2(1.7, 9.2);
          amp *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        float y = d.y;

        // Smooth multi-stop Rayleigh atmospheric gradient (crisp deep zenith, warm pale horizon)
        vec3 col;
        if (y >= 0.0) {
          float h1 = smoothstep(0.0, 0.24, y);
          float h2 = smoothstep(0.16, 0.68, y);
          col = mix(uLowColor, uHorizonColor, smoothstep(0.0, 0.10, y));
          col = mix(col, uMidColor, h1);
          col = mix(col, uTopColor, h2);
        } else {
          col = mix(uLowColor, uGroundColor, smoothstep(0.0, -0.22, y));
        }

        // Crisp realistic solar disc + restrained Mie scattering (never blows out the sky!)
        float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
        float mie = pow(sunDot, 10.0) * (uIsSunset > 0.5 ? 0.38 : 0.11);
        float aureole = pow(sunDot, 120.0) * (uIsSunset > 0.5 ? 0.42 : 0.16);
        float disc = smoothstep(0.99915, 0.99965, sunDot);
        col += uSunColor * (mie + aureole * 0.72);
        col = mix(col, vec3(1.0, 0.97, 0.90), disc * 0.92);

        // Soft layered cumulus/cirrus clouds with realistic sunlit tops & cool undersides
        if (y > 0.02) {
          vec2 uv = d.xz / (y + 0.16);
          uv += vec2(uTime * 0.007, uTime * 0.0025);
          float c1 = fbm(uv * 1.12);
          float c2 = fbm(uv * 2.35 + vec2(4.2, -1.5));
          float cloudDensity = c1 * 0.74 + c2 * 0.32;
          float cloudMask = smoothstep(0.47, 0.77, cloudDensity);
          float horizonFade = smoothstep(0.02, 0.15, y) * smoothstep(0.98, 0.42, y);

          vec3 cloudShadow = uIsSunset > 0.5 ? vec3(0.24, 0.17, 0.30) : vec3(0.64, 0.75, 0.87);
          vec3 cloudLit = uIsSunset > 0.5 ? vec3(1.0, 0.66, 0.40) : vec3(0.99, 0.98, 0.95);
          float sunEdge = pow(sunDot, 4.0) * 0.65;
          float heightLit = smoothstep(0.44, 0.76, cloudDensity) * 0.68 + (1.0 - c2) * 0.32;
          vec3 cloudCol = mix(cloudShadow, cloudLit, clamp(heightLit + sunEdge * (1.0 - cloudMask * 0.4), 0.0, 1.0));

          col = mix(col, cloudCol, cloudMask * horizonFade * (uIsSunset > 0.5 ? 0.72 : 0.66));
        }

        // Faint crisp stars near zenith at sunset/dusk
        if (uIsSunset > 0.5 && y > 0.28) {
          float star = step(0.9968, hash(floor(d.xz / (y + 0.2) * 140.0)));
          col += vec3(0.85, 0.92, 1.0) * star * smoothstep(0.28, 0.65, y) * 0.40;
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
