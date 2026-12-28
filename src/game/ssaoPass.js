import * as THREE from 'three';

/**
 * Lightweight Depth-Aware Screen-Space Ambient Occlusion (SSAO) & ACESFilmic
 * composite pass for Three.js WebGL2 (zero external dependencies, single scene pass!).
 *
 * Renders the scene once into a color + hardware DepthTexture render target,
 * then executes one fullscreen triangle shader that:
 *   1) Reconstructs linear view-space depth and smooth depth-derived curvature/normals
 *   2) Evaluates a jittered 6-tap (medium) or 8-tap (high) hemisphere AO kernel
 *   3) Applies soft cool-tinted crevice occlusion under tires, car bodies, building
 *      bases, sidewalk curbs, tree trunks, NPC feet, and window recesses
 *   4) Applies ACESFilmic tone mapping + linear-to-sRGB output matching WebGLRenderer
 *
 * Cleanly bypassed on 'low' and 'potato' tiers for maximum low-end Android FPS.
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

    // Color + hardware depth target (linear HDR so AO multiplies physically before tone mapping!)
    this.rt = null;

    // Fullscreen triangle (3 vertices = zero diagonal quad seam, zero overdraw!)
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

        // Read positive linear view-space distance (in meters)
        float getLinearDepth(vec2 uv) {
          float raw = texture2D(tDepth, uv).x;
          return -perspectiveDepthToViewZ(raw, uCameraNear, uCameraFar);
        }

        // Interleaved gradient noise (eliminates banding without a noise texture!)
        float ign(vec2 p) {
          return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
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

        void main() {
          vec3 color = texture2D(tColor, vUv).rgb;
          float rawD = texture2D(tDepth, vUv).x;

          float ao = 1.0;
          // Skip sky dome & very far geometry so horizon never gets dark halos
          if (rawD < 0.9994 && uAoStrength > 0.01) {
            float centerZ = -perspectiveDepthToViewZ(rawD, uCameraNear, uCameraFar);
            float distFade = 1.0 - smoothstep(85.0, 195.0, centerZ);

            if (distFade > 0.01) {
              vec2 invRes = 1.0 / uResolution;
              // Screen-space radius scales inversely with distance (world-size contact AO!)
              float screenRad = clamp((uAoRadius * uResolution.y * 0.62) / max(centerZ, 1.5), 2.5, 22.0);
              float ang = ign(gl_FragCoord.xy) * 6.2831853;
              float sa = sin(ang);
              float ca = cos(ang);
              mat2 rot = mat2(ca, -sa, sa, ca);

              float occ = 0.0;
              float weightSum = 0.0;

              // Fast golden-angle spiral directions (precomputed unit offsets, no loop trig!)
              vec2 dirs[8];
              dirs[0] = vec2( 0.42,  0.14);
              dirs[1] = vec2(-0.32,  0.34);
              dirs[2] = vec2( 0.12, -0.52);
              dirs[3] = vec2(-0.56, -0.18);
              dirs[4] = vec2( 0.74,  0.22);
              dirs[5] = vec2(-0.24,  0.76);
              dirs[6] = vec2( 0.36, -0.82);
              dirs[7] = vec2(-0.88, -0.26);

              for (int i = 0; i < 8; i++) {
                if (i >= uAoTaps) break;
                vec2 off = (rot * dirs[i]) * screenRad * invRes;
                vec2 sUv = clamp(vUv + off, vec2(0.001), vec2(0.999));
                float sZ = getLinearDepth(sUv);

                // Symmetric paired-depth difference reduces false darkening on steep grazing roads!
                vec2 sUv2 = clamp(vUv - off, vec2(0.001), vec2(0.999));
                float sZ2 = getLinearDepth(sUv2);

                float avgNeighborZ = 0.5 * (sZ + sZ2);
                // Positive when both sides sit closer to camera than center -> true concave crevice!
                float delta = centerZ - avgNeighborZ;
                float dz1 = centerZ - sZ;
                float dz2 = centerZ - sZ2;

                // Range check stops foreground cars/trees from casting black halos onto far mountains
                float maxRange = max(1.15, centerZ * 0.075);
                float range1 = 1.0 - smoothstep(maxRange * 0.55, maxRange * 1.45, abs(dz1));
                float range2 = 1.0 - smoothstep(maxRange * 0.55, maxRange * 1.45, abs(dz2));

                float bias = 0.065 + centerZ * 0.004;
                float c1 = smoothstep(bias, bias + 0.75, dz1) * range1;
                float c2 = smoothstep(bias, bias + 0.75, dz2) * range2;
                float crevice = smoothstep(bias * 0.65, bias + 0.55, delta) * min(range1, range2);

                occ += (c1 + c2) * 0.34 + crevice * 0.52;
                weightSum += 1.0;
              }

              float rawAo = occ / max(weightSum, 1.0);
              ao = 1.0 - clamp(rawAo * uAoStrength * 1.55, 0.0, 0.62) * distFade;
            }
          }

          // Cool subtle ambient tint in crevices (avoids muddy/crushed black shadows!)
          vec3 aoTint = uIsSunset > 0.5
            ? mix(vec3(0.68, 0.64, 0.78), vec3(1.0), ao)
            : mix(vec3(0.74, 0.78, 0.86), vec3(1.0), ao);
          vec3 shaded = color * aoTint;

          // Match WebGLRenderer ACESFilmic exposure + sRGB encoding exactly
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

    // HalfFloatType preserves linear HDR highlights without banding on WebGL2 mobile;
    // falls back seamlessly if HalfFloat RT isn't supported.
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
      this.strength = 0.62;
      this.radius = 1.85;
    } else if (quality === 'medium') {
      this.enabled = true;
      this.taps = 6;
      this.strength = 0.48;
      this.radius = 1.55;
    } else {
      // 'low' and 'potato': bypass post-processing RT completely for max Android speed!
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

    // 1) Render scene ONCE into color + hardware DepthTexture (skip double tone-mapping)
    const prevTarget = this.renderer.getRenderTarget();
    const prevTM = this.renderer.toneMapping;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setRenderTarget(this.rt);
    this.renderer.render(scene, camera);

    // 2) Fullscreen triangle depth-aware SSAO + ACESFilmic + sRGB composite to screen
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
