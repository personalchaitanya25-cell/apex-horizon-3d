import * as THREE from 'three';

/**
 * Clean, Grain-Free Depth-Aware Screen-Space Ambient Occlusion (SSAO) + FXAA
 * Anti-Aliasing + ACESFilmic composite pass for Three.js WebGL2.
 *
 * Key visual upgrades for crystal-sharp, zero-grain graphics on Android:
 *   1) Eliminates per-pixel IGN noise rotation (zero stippling or grain!) using
 *      smooth, symmetrical fixed dual-ring depth-aware sampling.
 *   2) Restores crisp anti-aliased silhouettes on buildings, spoilers, poles,
 *      and road lines via lightweight edge-only FXAA (leaves textures razor sharp!).
 *   3) Single scene render pass into linear HDR color + hardware DepthTexture,
 *      with matching ACESFilmic tone mapping + linear-to-sRGB encoding.
 *   4) Cleanly bypassed on 'low' and 'potato' tiers for low-end mobile FPS.
 */
export class LightweightSSAOPass {
  constructor(renderer) {
    this.renderer = renderer;
    this.enabled = false;
    this.taps = 8;
    this.strength = 0.56;
    this.radius = 1.65;
    this._width = 0;
    this._height = 0;
    this._tmpSize = new THREE.Vector2();
    this.rt = null;

    this.quadScene = new THREE.Scene();
    this.quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const triGeo = new THREE.BufferGeometry();
    triGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)
    );
    triGeo.setAttribute(
      'uv',
      new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2)
    );

    this.uniforms = {
      tColor: { value: null },
      tDepth: { value: null },
      uResolution: { value: new THREE.Vector2(1, 1) },
      uCameraNear: { value: 0.2 },
      uCameraFar: { value: 420.0 },
      uAoStrength: { value: 0.56 },
      uAoRadius: { value: 1.65 },
      uAoTaps: { value: 8 },
      uExposure: { value: 1.0 },
      uIsSunset: { value: 1.0 }
    };

    this.mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        #include <packing>
        uniform sampler2D tColor;
        uniform sampler2D tDepth;
        uniform vec2 uResolution;
        uniform float uCameraNear;
        uniform float uCameraFar;
        uniform float uAoStrength;
        uniform float uAoRadius;
        uniform int uAoTaps;
        uniform float uExposure;
        uniform float uIsSunset;
        varying vec2 vUv;

        float getLinearDepth(vec2 uv) {
          float raw = texture2D(tDepth, uv).x;
          return -perspectiveDepthToViewZ(raw, uCameraNear, uCameraFar);
        }

        float luma(vec3 c) {
          return dot(c, vec3(0.299, 0.587, 0.114));
        }

        // ACESFilmic tone mapping matching Three.js WebGLRenderer
        vec3 acesFilm(vec3 x) {
          const float a = 2.51;
          const float b = 0.03;
          const float c = 2.43;
          const float d = 0.59;
          const float e = 0.14;
          return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
        }

        vec3 linearToSrgb(vec3 c) {
          vec3 lo = c * 12.92;
          vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
          return mix(lo, hi, step(vec3(0.0031308), c));
        }

        // Convert linear HDR -> ACESFilmic -> perceptual sRGB BEFORE FXAA so edges stay silky smooth!
        vec3 tonemapPerceptual(vec3 linearRgb, vec3 aoTint) {
          vec3 mapped = acesFilm(max(linearRgb, vec3(0.0)) * aoTint * uExposure);
          return linearToSrgb(mapped);
        }

        // Crisp perceptual edge-only FXAA (eliminates HDR white-halo jaggies & shimmering silhouettes!)
        vec3 sampleFXAA(vec2 uv, vec2 invRes, vec3 aoTint) {
          vec3 rgbM  = tonemapPerceptual(texture2D(tColor, uv).rgb, aoTint);
          vec3 rgbNW = tonemapPerceptual(texture2D(tColor, uv + vec2(-1.0, -1.0) * invRes).rgb, aoTint);
          vec3 rgbNE = tonemapPerceptual(texture2D(tColor, uv + vec2( 1.0, -1.0) * invRes).rgb, aoTint);
          vec3 rgbSW = tonemapPerceptual(texture2D(tColor, uv + vec2(-1.0,  1.0) * invRes).rgb, aoTint);
          vec3 rgbSE = tonemapPerceptual(texture2D(tColor, uv + vec2( 1.0,  1.0) * invRes).rgb, aoTint);

          float lumaM  = luma(rgbM);
          float lumaNW = luma(rgbNW);
          float lumaNE = luma(rgbNE);
          float lumaSW = luma(rgbSW);
          float lumaSE = luma(rgbSE);

          float lumaMin = min(lumaM, min(min(lumaNW, lumaNE), min(lumaSW, lumaSE)));
          float lumaMax = max(lumaM, max(max(lumaNW, lumaNE), max(lumaSW, lumaSE)));
          float contrast = lumaMax - lumaMin;

          // Tight edge-only threshold preserves fine asphalt grain, building windows, and car lines
          if (contrast < max(0.0625, lumaMax * 0.145)) {
            return rgbM;
          }

          vec2 dir;
          dir.x = -((lumaNW + lumaNE) - (lumaSW + lumaSE));
          dir.y =  ((lumaNW + lumaSW) - (lumaNE + lumaSE));

          float dirReduce = max((lumaNW + lumaNE + lumaSW + lumaSE) * 0.03125, 0.0078125);
          float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
          dir = clamp(dir * rcpDirMin, vec2(-3.0), vec2(3.0)) * invRes;

          vec3 rgbA = 0.5 * (
            tonemapPerceptual(texture2D(tColor, uv + dir * (1.0 / 3.0 - 0.5)).rgb, aoTint) +
            tonemapPerceptual(texture2D(tColor, uv + dir * (2.0 / 3.0 - 0.5)).rgb, aoTint)
          );
          vec3 rgbB = rgbA * 0.5 + 0.25 * (
            tonemapPerceptual(texture2D(tColor, uv + dir * -0.5).rgb, aoTint) +
            tonemapPerceptual(texture2D(tColor, uv + dir *  0.5).rgb, aoTint)
          );
          float lumaB = luma(rgbB);
          return (lumaB < lumaMin || lumaB > lumaMax) ? rgbA : rgbB;
        }

        // Ultra-light 5-tap Contrast Adaptive Sharpening (restores crisp native-like micro detail)
        vec3 applyCAS(vec3 centerRgb, vec2 uv, vec2 invRes, vec3 aoTint, float amount) {
          vec3 n = tonemapPerceptual(texture2D(tColor, uv + vec2( 0.0, -invRes.y)).rgb, aoTint);
          vec3 s = tonemapPerceptual(texture2D(tColor, uv + vec2( 0.0,  invRes.y)).rgb, aoTint);
          vec3 e = tonemapPerceptual(texture2D(tColor, uv + vec2( invRes.x, 0.0)).rgb, aoTint);
          vec3 w = tonemapPerceptual(texture2D(tColor, uv + vec2(-invRes.x, 0.0)).rgb, aoTint);
          vec3 mn = min(centerRgb, min(min(n, s), min(e, w)));
          vec3 mx = max(centerRgb, max(max(n, s), max(e, w)));
          vec3 avg = 0.25 * (n + s + e + w);
          vec3 detail = centerRgb - avg;
          // Suppress sharpening on already high-contrast ringing edges
          float edgeGuard = 1.0 - smoothstep(0.18, 0.52, luma(mx - mn));
          return clamp(centerRgb + detail * (amount * (0.45 + 0.55 * edgeGuard)), 0.0, 1.0);
        }

        void main() {
          vec2 invRes = 1.0 / uResolution;
          float rawD = texture2D(tDepth, vUv).x;

          float ao = 1.0;
          if (rawD < 0.9994 && uAoStrength > 0.01) {
            float centerZ = -perspectiveDepthToViewZ(rawD, uCameraNear, uCameraFar);
            float distFade = 1.0 - smoothstep(68.0, 150.0, centerZ);

            if (distFade > 0.01) {
              float screenRad = clamp((uAoRadius * uResolution.y * 0.44) / max(centerZ, 1.8), 2.0, 11.0);
              float occ = 0.0;
              float weightSum = 0.0;

              vec2 dirs[8];
              dirs[0] = vec2( 0.42,  0.00);
              dirs[1] = vec2( 0.00,  0.42);
              dirs[2] = vec2( 0.31,  0.31);
              dirs[3] = vec2(-0.31,  0.31);
              dirs[4] = vec2( 0.86,  0.00);
              dirs[5] = vec2( 0.00,  0.86);
              dirs[6] = vec2( 0.62,  0.62);
              dirs[7] = vec2(-0.62,  0.62);

              for (int i = 0; i < 8; i++) {
                if (i >= uAoTaps) break;
                vec2 off = dirs[i] * screenRad * invRes;
                float sZ1 = getLinearDepth(clamp(vUv + off, vec2(0.001), vec2(0.999)));
                float sZ2 = getLinearDepth(clamp(vUv - off, vec2(0.001), vec2(0.999)));

                float avgZ = 0.5 * (sZ1 + sZ2);
                float delta = centerZ - avgZ;
                float dz1 = centerZ - sZ1;
                float dz2 = centerZ - sZ2;

                float maxRange = max(1.10, centerZ * 0.064);
                float r1 = 1.0 - smoothstep(maxRange * 0.48, maxRange * 1.30, abs(dz1));
                float r2 = 1.0 - smoothstep(maxRange * 0.48, maxRange * 1.30, abs(dz2));

                float bias = 0.092 + centerZ * 0.0052;
                float c1 = smoothstep(bias, bias + 0.82, dz1) * r1;
                float c2 = smoothstep(bias, bias + 0.82, dz2) * r2;
                float crevice = smoothstep(bias * 0.72, bias + 0.62, delta) * min(r1, r2);

                float ringW = i < 4 ? 1.15 : 0.82;
                occ += ((c1 + c2) * 0.30 + crevice * 0.44) * ringW;
                weightSum += ringW;
              }

              float rawAo = occ / max(weightSum, 1.0);
              ao = 1.0 - clamp(rawAo * uAoStrength * 1.22, 0.0, 0.42) * distFade;
            }
          }

          vec3 aoTint = uIsSunset > 0.5
            ? mix(vec3(0.76, 0.72, 0.86), vec3(1.0), ao)
            : mix(vec3(0.80, 0.84, 0.92), vec3(1.0), ao);

          vec3 aaCol = sampleFXAA(vUv, invRes, aoTint);
          vec3 sharpCol = applyCAS(aaCol, vUv, invRes, aoTint, 0.28);
          gl_FragColor = vec4(sharpCol, 1.0);
        }
      `
    });

    this.quadScene.add(new THREE.Mesh(triGeo, this.mat));
  }

  _canUseHalfFloatRT() {
    if (!this.renderer.capabilities.isWebGL2) return false;
    const gl = this.renderer.getContext();
    if (!gl) return false;
    const extFloat = gl.getExtension('EXT_color_buffer_float');
    const extHalf = gl.getExtension('EXT_color_buffer_half_float');
    return !!(extFloat || extHalf);
  }

  _ensureTarget(w, h) {
    if (this.rt && this._width === w && this._height === h) return;
    if (this.rt) {
      this.rt.depthTexture?.dispose();
      this.rt.dispose();
    }
    this._width = w;
    this._height = h;

    const depthTex = new THREE.DepthTexture(w, h);
    depthTex.type = THREE.UnsignedIntType;
    depthTex.format = THREE.DepthFormat;

    const useHalfFloat = this._canUseHalfFloatRT();
    this.rt = new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: useHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture: depthTex
    });
    this.uniforms.tColor.value = this.rt.texture;
    this.uniforms.tDepth.value = depthTex;
    this.uniforms.uResolution.value.set(w, h);
  }

  setQuality(quality = 'medium') {
    // Only run offscreen SSAO + FXAA + CAS on HIGH; MEDIUM/LOW/POTATO render directly
    // to the hardware-MSAA canvas for razor-sharp native pixels & strong Android FPS!
    if (quality === 'high') {
      this.enabled = true;
      this.taps = 8;
      this.strength = 0.40;
      this.radius = 1.55;
    } else {
      this.enabled = false;
    }
    this.uniforms.uAoTaps.value = this.taps;
    this.uniforms.uAoStrength.value = this.strength;
    this.uniforms.uAoRadius.value = this.radius;
  }

  setEnvironment(envId = 'sunset') {
    this.uniforms.uIsSunset.value = envId === 'sunset' ? 1.0 : 0.0;
  }

  render(scene, camera) {
    if (!this.enabled) {
      this.renderer.render(scene, camera);
      return;
    }

    const size = this._tmpSize;
    this.renderer.getDrawingBufferSize(size);
    const w = Math.max(1, Math.floor(size.x));
    const h = Math.max(1, Math.floor(size.y));
    this._ensureTarget(w, h);

    this.uniforms.uCameraNear.value = camera.near;
    this.uniforms.uCameraFar.value = camera.far;
    this.uniforms.uExposure.value = this.renderer.toneMappingExposure || 1.0;

    const prevTarget = this.renderer.getRenderTarget();
    const prevTM = this.renderer.toneMapping;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setRenderTarget(this.rt);
    this.renderer.render(scene, camera);

    this.renderer.toneMapping = prevTM;
    this.renderer.setRenderTarget(prevTarget);
    this.renderer.render(this.quadScene, this.quadCamera);
  }

  dispose() {
    if (this.rt) {
      this.rt.depthTexture?.dispose();
      this.rt.dispose();
      this.rt = null;
    }
    this.mat.dispose();
  }
}
