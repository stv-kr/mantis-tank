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
    this.mips = [];
  }
  setSize(w, h) {
    w = Math.max(2, Math.floor(w)); h = Math.max(2, Math.floor(h));
    this.w = w; this.h = h;
    if (this.sceneRT) { this.sceneRT.dispose(); this.mips.forEach((m) => m.dispose()); }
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
    r.setRenderTarget(null); r.render(this.qs, this.cam);
  }
}
