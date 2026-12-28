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

        // Crisp edge-only FXAA (smooths jagged diagonal edges while keeping textures sharp!)
        vec3 sampleFXAA(vec2 uv, vec2 invRes) {
          vec3 rgbM  = texture2D(tColor, uv).rgb;
          vec3 rgbNW = texture2D(tColor, uv + vec2(-1.0, -1.0) * invRes).rgb;
          vec3 rgbNE = texture2D(tColor, uv + vec2( 1.0, -1.0) * invRes).rgb;
          vec3 rgbSW = texture2D(tColor, uv + vec2(-1.0,  1.0) * invRes).rgb;
          vec3 rgbSE = texture2D(tColor, uv + vec2( 1.0,  1.0) * invRes).rgb;

          float lumaM  = luma(rgbM);
          float lumaNW = luma(rgbNW);
          float lumaNE = luma(rgbNE);
          float lumaSW = luma(rgbSW);
          float lumaSE = luma(rgbSE);

          float lumaMin = min(lumaM, min(min(lumaNW, lumaNE), min(lumaSW, lumaSE)));
          float lumaMax = max(lumaM, max(max(lumaNW, lumaNE), max(lumaSW, lumaSE)));
          float contrast = lumaMax - lumaMin;

          // Early exit on flat & subtle texture pixels -> zero blur, zero softness!
          if (contrast < max(0.0312, lumaMax * 0.125)) {
            return rgbM;
          }

          vec2 dir;
          dir.x = -((lumaNW + lumaNE) - (lumaSW + lumaSE));
          dir.y =  ((lumaNW + lumaSW) - (lumaNE + lumaSE));

          float dirReduce = max((lumaNW + lumaNE + lumaSW + lumaSE) * 0.03125, 0.0078125);
          float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
          dir = clamp(dir * rcpDirMin, vec2(-4.0), vec2(4.0)) * invRes;

          vec3 rgbA = 0.5 * (
            texture2D(tColor, uv + dir * (1.0 / 3.0 - 0.5)).rgb +
            texture2D(tColor, uv + dir * (2.0 / 3.0 - 0.5)).rgb
          );
          vec3 rgbB = rgbA * 0.5 + 0.25 * (
            texture2D(tColor, uv + dir * -0.5).rgb +
            texture2D(tColor, uv + dir *  0.5).rgb
          );
          float lumaB = luma(rgbB);
          return (lumaB < lumaMin || lumaB > lumaMax) ? rgbA : rgbB;
        }

        void main() {
          vec2 invRes = 1.0 / uResolution;
          // Sharp edge-only FXAA anti-aliasing (no grain, no blur!)
          vec3 color = sampleFXAA(vUv, invRes);
          float rawD = texture2D(tDepth, vUv).x;

          float ao = 1.0;
          if (rawD < 0.9994 && uAoStrength > 0.01) {
            float centerZ = -perspectiveDepthToViewZ(rawD, uCameraNear, uCameraFar);
            float distFade = 1.0 - smoothstep(82.0, 185.0, centerZ);

            if (distFade > 0.01) {
              // World-scaled smooth radius (no random per-pixel rotation -> 100% grain-free!)
              float screenRad = clamp((uAoRadius * uResolution.y * 0.58) / max(centerZ, 1.8), 2.5, 18.0);
              float occ = 0.0;
              float weightSum = 0.0;

              // Symmetrical dual-ring directions (4 inner + 4 outer = smooth, zero stipple!)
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

                float maxRange = max(1.15, centerZ * 0.072);
                float r1 = 1.0 - smoothstep(maxRange * 0.50, maxRange * 1.40, abs(dz1));
                float r2 = 1.0 - smoothstep(maxRange * 0.50, maxRange * 1.40, abs(dz2));

                float bias = 0.068 + centerZ * 0.0042;
                float c1 = smoothstep(bias, bias + 0.78, dz1) * r1;
                float c2 = smoothstep(bias, bias + 0.78, dz2) * r2;
                float crevice = smoothstep(bias * 0.65, bias + 0.58, delta) * min(r1, r2);

                float ringW = i < 4 ? 1.15 : 0.82;
                occ += ((c1 + c2) * 0.32 + crevice * 0.50) * ringW;
                weightSum += ringW;
              }

              float rawAo = occ / max(weightSum, 1.0);
              ao = 1.0 - clamp(rawAo * uAoStrength * 1.42, 0.0, 0.58) * distFade;
            }
          }

          // Subtle cool-tinted ambient crevice shading (clean, natural, never crushed black)
          vec3 aoTint = uIsSunset > 0.5
            ? mix(vec3(0.70, 0.66, 0.80), vec3(1.0), ao)
            : mix(vec3(0.76, 0.80, 0.88), vec3(1.0), ao);
          vec3 shaded = color * aoTint;

          vec3 mapped = acesFilm(shaded * uExposure);
          gl_FragColor = vec4(linearToSrgb(mapped), 1.0);
        }
      `
    });

    this.quadScene.add(new THREE.Mesh(triGeo, this.mat));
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

    const isWebGL2 = this.renderer.capabilities.isWebGL2;
    this.rt = new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: isWebGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture: depthTex
    });
    this.uniforms.tColor.value = this.rt.texture;
    this.uniforms.tDepth.value = depthTex;
    this.uniforms.uResolution.value.set(w, h);
  }

  setQuality(quality = 'medium') {
    if (quality === 'high') {
      this.enabled = true;
      this.taps = 8;
      this.strength = 0.58;
      this.radius = 1.80;
    } else if (quality === 'medium') {
      this.enabled = true;
      this.taps = 4;
      this.strength = 0.44;
      this.radius = 1.45;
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
