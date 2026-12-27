// Post-processing: depth of field, bloom, tone mapping and a light colour grade.
import * as THREE from '../lib/three.module.min.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export class Post {
  constructor(renderer, { msaa = 4 } = {}) {
    this.r = renderer; this.msaa = msaa;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.qs = new THREE.Scene(); this.qs.add(this.quad);
    this.down = new THREE.ShaderMaterial({
      uniforms: { tSrc: { value: null }, uHalf: { value: new THREE.Vector2() }, uThresh: { value: 0 } },
      vertexShader: VS,
      fragmentShader: /* glsl */`
        precision highp float; uniform sampler2D tSrc; uniform vec2 uHalf; uniform float uThresh; varying vec2 vUv;
        vec3 pre(vec3 c){ if (uThresh <= 0.0) return c; float l = max(c.r, max(c.g, c.b)); return c * smoothstep(uThresh, uThresh * 2.2, l); }
        void main(){
          vec3 s = pre(texture2D(tSrc, vUv).rgb) * 4.0;
          s += pre(texture2D(tSrc, vUv - uHalf).rgb); s += pre(texture2D(tSrc, vUv + uHalf).rgb);
          s += pre(texture2D(tSrc, vUv + vec2(uHalf.x, -uHalf.y)).rgb); s += pre(texture2D(tSrc, vUv - vec2(uHalf.x, -uHalf.y)).rgb);
          gl_FragColor = vec4(min(s / 8.0, vec3(30.0)), 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.final = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: null }, tDepth: { value: null }, tB0: { value: null }, tB1: { value: null }, tB2: { value: null }, tB3: { value: null },
        uRes: { value: new THREE.Vector2(1, 1) }, uNear: { value: 1 }, uFar: { value: 100 },
        tFocus: { value: null }, uAperture: { value: 0 }, uMaxBlur: { value: 0 }, uRad: { value: 1.6 },
        uTime: { value: 0 }, uBloom: { value: 0.55 }, uExposure: { value: 1.0 }, uVignette: { value: 0.35 }, uGrain: { value: 0.018 },
      },
      vertexShader: VS,
      fragmentShader: /* glsl */`
        precision highp float;
        uniform sampler2D tScene, tDepth, tB0, tB1, tB2, tB3;
        uniform sampler2D tFocus; float uFocus;
        uniform vec2 uRes; uniform float uNear, uFar, uAperture, uMaxBlur, uRad, uTime, uBloom, uExposure, uVignette, uGrain;
        varying vec2 vUv;
        float dist(vec2 uv){ float d = texture2D(tDepth, uv).x; return (uNear * uFar) / (uFar - (uFar - uNear) * d); }
        float blurSize(float d){ return min(abs(d - uFocus) / max(d, 1.0) * uAperture, uMaxBlur); }
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        vec3 dof(vec2 uv){
          vec3 color = texture2D(tScene, uv).rgb;
          if (uMaxBlur < 0.6) return color;
          float cd = dist(uv); float cs = blurSize(cd); float tot = 1.0;
          float radius = min(uRad, 1.5);                     // start tight so slight blur stays smooth, then widen at the chosen pace
          vec2 px = 1.0 / uRes;
          for (float ang = hash(uv * uRes) * 6.2832; radius < uMaxBlur; ang += 2.39996323) {
            vec2 tc = uv + vec2(cos(ang), sin(ang)) * px * radius;
            vec3 sc = texture2D(tScene, tc).rgb; float sd = dist(tc); float ss = blurSize(sd);
            if (sd > cd) ss = clamp(ss, 0.0, cs * 2.0);
            float m = smoothstep(radius - 0.5, radius + 0.5, ss);
            color += mix(color / tot, sc, m); tot += 1.0; radius += uRad / radius;
          }
          return color / tot;
        }
        vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
        void main(){
          uFocus = texture2D(tFocus, vec2(0.5)).x;
          vec3 c = dof(vUv);
          vec3 b = texture2D(tB0, vUv).rgb * 0.35 + texture2D(tB1, vUv).rgb * 0.3 + texture2D(tB2, vUv).rgb * 0.22 + texture2D(tB3, vUv).rgb * 0.13;
          c += b * uBloom;
          c *= uExposure;
          c = aces(c);
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = mix(vec3(l), c, 1.08);
          c += vec3(-0.004, 0.004, 0.010) * (1.0 - l);
          vec2 q = vUv - 0.5; float v = 1.0 - uVignette * smoothstep(0.25, 0.95, dot(q, q) * 2.2);
          c *= v;
          c = pow(c, vec3(1.0 / 2.2));
          c += (hash(vUv * uRes + fract(uTime) * 61.0) - 0.5) * uGrain;
          gl_FragColor = vec4(c, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    // Enlarging: when the scene is drawn with fewer pixels than the canvas has (a tablet's memory, a slow GPU), the
    // finished picture is enlarged along its edges instead of being stretched by the browser, and its fine contrast is
    // restored. This follows AMD's FidelityFX Super Resolution 1 (MIT licence): EASU, a 12-tap filter whose kernel is
    // turned and stretched along the local edge, and RCAS, a sharpener that backs off where it would clip. FSR runs
    // them as two passes, sharpening last. Here they share one pass and its 12 taps, so that no canvas-sized buffer
    // is needed in between: the four texels around the output pixel are sharpened from their own neighbours, all of
    // which are among the 12, and then the edge filter runs.
    this.upMat = new THREE.ShaderMaterial({
      uniforms: { tSrc: { value: null }, uIn: { value: new THREE.Vector2(1, 1) }, uOut: { value: new THREE.Vector2(1, 1) }, uSharp: { value: 0.55 }, uGrain: { value: 0 }, uTime: { value: 0 } },
      vertexShader: VS,
      fragmentShader: /* glsl */`
        precision highp float;
        uniform sampler2D tSrc; uniform vec2 uIn, uOut; uniform float uSharp, uGrain, uTime; varying vec2 vUv;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float luma(vec3 c){ return c.b * 0.5 + (c.r * 0.5 + c.g); }
        vec3 tap(vec2 fp, float x, float y){ return texture2D(tSrc, (fp + vec2(x, y) + 0.5) / uIn).rgb; }
        // RCAS on one texel c with its neighbours above, left, right and below
        vec3 crisp(vec3 c, vec3 n, vec3 w, vec3 e, vec3 s){
          vec3 mn = min(min(n, w), min(e, s)), mx = max(max(n, w), max(e, s));
          vec3 hitMin = min(mn, c) / (4.0 * mx + 1e-4);
          vec3 hitMax = (1.0 - max(mx, c)) / min(4.0 * mn - 4.0, -1e-4);
          vec3 lobeC = max(-hitMin, hitMax);
          float lobe = max(-0.1875, min(max(lobeC.r, max(lobeC.g, lobeC.b)), 0.0)) * uSharp;
          // leave single-texel noise alone
          float cl = luma(c), nl = luma(n), wl = luma(w), el = luma(e), sl = luma(s);
          float nz = abs(0.25 * (nl + wl + el + sl) - cl) / (max(max(nl, wl), max(cl, max(el, sl))) - min(min(nl, wl), min(cl, min(el, sl))) + 1e-4);
          lobe *= 1.0 - 0.5 * clamp(nz, 0.0, 1.0);
          return (lobe * (n + w + e + s) + c) / (4.0 * lobe + 1.0);
        }
        // EASU: the edge direction and strength at one of the four central texels (c), weighted by its bilinear share
        void edge(inout vec2 dir, inout float len, float wt, float n, float w, float c, float e, float s){
          float lenX = max(abs(e - c), abs(c - w)), dirX = e - w;
          dir.x += dirX * wt; lenX = clamp(abs(dirX) / max(lenX, 1e-5), 0.0, 1.0); len += lenX * lenX * wt;
          float lenY = max(abs(s - c), abs(c - n)), dirY = s - n;
          dir.y += dirY * wt; lenY = clamp(abs(dirY) / max(lenY, 1e-5), 0.0, 1.0); len += lenY * lenY * wt;
        }
        void acc(inout vec3 aC, inout float aW, vec2 off, vec2 dir, vec2 len, float lob, float clp, vec3 c){
          vec2 v = vec2(off.x * dir.x + off.y * dir.y, off.y * dir.x - off.x * dir.y) * len;
          float d2 = min(dot(v, v), clp);
          float wB = 0.4 * d2 - 1.0, wA = lob * d2 - 1.0;
          wB *= wB; wA *= wA; wB = 1.5625 * wB - 0.5625;
          float w = wB * wA; aC += c * w; aW += w;
        }
        void main(){
          vec2 pp = vUv * uIn - 0.5, fp = floor(pp); pp -= fp;
          //    b c
          //  e f g h        the output pixel lies between f, g, j and k
          //  i j k l
          //    n o
          vec3 b = tap(fp, 0.0, -1.0), c = tap(fp, 1.0, -1.0);
          vec3 e = tap(fp, -1.0, 0.0), f = tap(fp, 0.0, 0.0), g = tap(fp, 1.0, 0.0), h = tap(fp, 2.0, 0.0);
          vec3 i = tap(fp, -1.0, 1.0), j = tap(fp, 0.0, 1.0), k = tap(fp, 1.0, 1.0), l = tap(fp, 2.0, 1.0);
          vec3 n = tap(fp, 0.0, 2.0), o = tap(fp, 1.0, 2.0);
          float bL = luma(b), cL = luma(c), eL = luma(e), fL = luma(f), gL = luma(g), hL = luma(h);
          float iL = luma(i), jL = luma(j), kL = luma(k), lL = luma(l), nL = luma(n), oL = luma(o);
          vec2 dir = vec2(0.0); float len = 0.0;
          edge(dir, len, (1.0 - pp.x) * (1.0 - pp.y), bL, eL, fL, gL, jL);
          edge(dir, len, pp.x * (1.0 - pp.y), cL, fL, gL, hL, kL);
          edge(dir, len, (1.0 - pp.x) * pp.y, fL, iL, jL, kL, nL);
          edge(dir, len, pp.x * pp.y, gL, jL, kL, lL, oL);
          float dirR = dot(dir, dir); bool flat_ = dirR < 1.0 / 32768.0;
          dirR = flat_ ? 1.0 : inversesqrt(dirR); dir.x = flat_ ? 1.0 : dir.x; dir *= dirR;
          len = len * 0.5; len *= len;
          float stretch = dot(dir, dir) / max(abs(dir.x), abs(dir.y));
          vec2 len2 = vec2(1.0 + (stretch - 1.0) * len, 1.0 - 0.5 * len);
          float lob = 0.5 + (0.21 - 0.5) * len, clp = 1.0 / lob;
          vec3 f2 = crisp(f, b, e, g, j), g2 = crisp(g, c, f, h, k), j2 = crisp(j, f, i, k, n), k2 = crisp(k, g, j, l, o);
          vec3 lo = min(min(f2, g2), min(j2, k2)), hi = max(max(f2, g2), max(j2, k2));
          vec3 aC = vec3(0.0); float aW = 0.0;
          acc(aC, aW, vec2(0.0, -1.0) - pp, dir, len2, lob, clp, b); acc(aC, aW, vec2(1.0, -1.0) - pp, dir, len2, lob, clp, c);
          acc(aC, aW, vec2(-1.0, 1.0) - pp, dir, len2, lob, clp, i); acc(aC, aW, vec2(0.0, 1.0) - pp, dir, len2, lob, clp, j2);
          acc(aC, aW, vec2(0.0, 0.0) - pp, dir, len2, lob, clp, f2); acc(aC, aW, vec2(-1.0, 0.0) - pp, dir, len2, lob, clp, e);
          acc(aC, aW, vec2(1.0, 1.0) - pp, dir, len2, lob, clp, k2); acc(aC, aW, vec2(2.0, 1.0) - pp, dir, len2, lob, clp, l);
          acc(aC, aW, vec2(2.0, 0.0) - pp, dir, len2, lob, clp, h); acc(aC, aW, vec2(1.0, 0.0) - pp, dir, len2, lob, clp, g2);
          acc(aC, aW, vec2(1.0, 2.0) - pp, dir, len2, lob, clp, o); acc(aC, aW, vec2(0.0, 2.0) - pp, dir, len2, lob, clp, n);
          vec3 col = clamp(min(hi, max(lo, aC / aW)), 0.0, 1.0);
          col += (hash(vUv * uOut + fract(uTime) * 61.0) - 0.5) * uGrain;
          gl_FragColor = vec4(col, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.focusMat = new THREE.ShaderMaterial({
      uniforms: { tDepth: { value: null }, tPrev: { value: null }, uUv: { value: new THREE.Vector2(0.5, 0.5) }, uNear: { value: 1 }, uFar: { value: 100 }, uK: { value: 1 }, uHint: { value: -1 } },
      vertexShader: VS,
      fragmentShader: /* glsl */`
        precision highp float; uniform sampler2D tDepth, tPrev; uniform vec2 uUv; uniform float uNear, uFar, uK, uHint;
        float dist(vec2 uv){ float d = texture2D(tDepth, uv).x; return (uNear * uFar) / (uFar - (uFar - uNear) * d); }
        void main(){
          float inv = 0.0;
          for (int i = 0; i < 25; i++) { vec2 o = vec2(float(i - (i / 5) * 5) - 2.0, float(i / 5) - 2.0) * vec2(0.085, 0.10); inv += 1.0 / dist(uUv + o); }
          float d = 25.0 / inv;
          if (uHint > 0.0) d = uHint;
          float prev = texture2D(tPrev, vec2(0.5)).x;
          gl_FragColor = vec4(mix(prev, d, uK), 0.0, 0.0, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.focusRT = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
    this.focusIdx = 0; this.focusInit = false;
    this.mips = []; this.ldrRT = null; this.grain = this.final.uniforms.uGrain.value;
  }
  /** w, h: the size the scene is drawn at. ow, oh: the size of the canvas, when it is larger. */
  setSize(w, h, ow = w, oh = h) {
    w = Math.max(2, Math.floor(w)); h = Math.max(2, Math.floor(h));
    this.w = w; this.h = h; this.ow = Math.max(w, Math.floor(ow)); this.oh = Math.max(h, Math.floor(oh));
    if (this.sceneRT) { this.sceneRT.dispose(); this.mips.forEach((m) => m.dispose()); }
    if (this.ldrRT) { this.ldrRT.dispose(); this.ldrRT = null; }
    if (this.ow > w * 1.04) {            // the finished picture at scene size, for the enlarging pass to read
      this.ldrRT = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
      this.upMat.uniforms.uIn.value.set(w, h); this.upMat.uniforms.uOut.value.set(this.ow, this.oh);
    }
    this.sceneRT = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.msaa, depthBuffer: true });
    this.sceneRT.depthTexture = new THREE.DepthTexture(w, h);
    this.mips = [];
    let mw = w, mh = h;
    for (let i = 0; i < 4; i++) {
      mw = Math.max(2, mw >> 1); mh = Math.max(2, mh >> 1);
      this.mips.push(new THREE.WebGLRenderTarget(mw, mh, { type: THREE.HalfFloatType, depthBuffer: false }));
    }
    this.final.uniforms.uRes.value.set(w, h);
  }
  render(scene, camera, p) {
    const r = this.r, u = this.final.uniforms;
    r.setRenderTarget(this.sceneRT); r.render(scene, camera);
    let src = this.sceneRT.texture, sw = this.w, sh = this.h;
    this.quad.material = this.down;
    for (let i = 0; i < this.mips.length; i++) {
      this.down.uniforms.tSrc.value = src;
      this.down.uniforms.uHalf.value.set(1 / sw, 1 / sh);
      this.down.uniforms.uThresh.value = i === 0 ? p.bloomThreshold : 0;
      r.setRenderTarget(this.mips[i]); r.render(this.qs, this.cam);
      src = this.mips[i].texture; sw = this.mips[i].width; sh = this.mips[i].height;
    }
    // autofocus: ease toward the depth under the focus point (or an explicit distance)
    const fu = this.focusMat.uniforms, src0 = this.focusRT[this.focusIdx], dst0 = this.focusRT[1 - this.focusIdx];
    fu.tDepth.value = this.sceneRT.depthTexture; fu.tPrev.value = src0.texture; fu.uNear.value = camera.near; fu.uFar.value = camera.far;
    fu.uUv.value.set(p.focusU, p.focusV); fu.uHint.value = p.focusHint; fu.uK.value = this.focusInit ? p.focusK : 1; this.focusInit = true;
    this.quad.material = this.focusMat; r.setRenderTarget(dst0); r.render(this.qs, this.cam); this.focusIdx = 1 - this.focusIdx;
    u.tFocus.value = dst0.texture;
    u.tScene.value = this.sceneRT.texture; u.tDepth.value = this.sceneRT.depthTexture;
    u.tB0.value = this.mips[0].texture; u.tB1.value = this.mips[1].texture; u.tB2.value = this.mips[2].texture; u.tB3.value = this.mips[3].texture;
    u.uNear.value = camera.near; u.uFar.value = camera.far;
    u.uAperture.value = p.aperture; u.uMaxBlur.value = p.maxBlur; u.uRad.value = p.rad;
    u.uTime.value = p.time; u.uExposure.value = p.exposure; u.uBloom.value = p.bloom;
    this.quad.material = this.final;
    if (!this.ldrRT) { u.uGrain.value = this.grain; r.setRenderTarget(null); r.render(this.qs, this.cam); return; }
    u.uGrain.value = 0; r.setRenderTarget(this.ldrRT); r.render(this.qs, this.cam);          // grain goes on after enlarging, at the canvas's own pixel size
    const up = this.upMat.uniforms; up.tSrc.value = this.ldrRT.texture; up.uGrain.value = this.grain; up.uTime.value = p.time; if (p.sharp !== undefined) up.uSharp.value = p.sharp;
    this.quad.material = this.upMat; r.setRenderTarget(null); r.render(this.qs, this.cam);
  }
}
