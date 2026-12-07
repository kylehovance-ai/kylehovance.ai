/* The journey: a gold spark leaves the button, rides a track through a tunnel of the crystal's eight-sided rings,
   dives through a gate of light and comes to rest as the heart of the crystal, in a calm sky.
   Everything is drawn with small shaders of our own on three.js (passed in, so this file imports nothing).
   No textures but one painting, no post-processing, no network, nothing stored. */

const TAU = Math.PI * 2, STEP = TAU / 8, HALF = TAU / 16;
export const L = 250, T_PORTAL = 6.2, T_FORM = 6.9;
const DECEL = 1.5, A = 0.22, B = 0.78;
const V_END = L * (A + 3 * B) / T_PORTAL;
export const S_END = L + V_END * DECEL / 2;

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, k) => a + (b - a) * k;

/* how far along the path the camera is at time t: slow, then faster and faster, then a soft landing */
export function distAt(t) {
  if (t < T_PORTAL) { const u = Math.max(0, t) / T_PORTAL; return L * (A * u + B * u * u * u); }
  const d = Math.min(t - T_PORTAL, DECEL);
  return L + V_END * (d - d * d / (2 * DECEL));
}
export function speedAt(t) {
  if (t < T_PORTAL) { const u = Math.max(0, t) / T_PORTAL; return L * (A + 3 * B * u * u) / T_PORTAL; }
  return V_END * Math.max(0, 1 - (t - T_PORTAL) / DECEL);
}

const LINE_VS = `
attribute vec3 aOther; attribute vec2 aSF; attribute vec2 aP;
uniform float uW, uPx, uTime, uNear, uFar, uPulse;
varying float vSide; varying float vI;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vec4 mo = modelViewMatrix * vec4(aOther, 1.0);
  vec3 n = cross((mv.xyz - mo.xyz) * aSF.y, mv.xyz);
  n /= max(length(n), 1e-5);
  float dz = max(abs(mv.z), 0.05);
  mv.xyz += n * aSF.x * max(uW * aP.y, uPx * dz);
  vSide = aSF.x;
  vI = (1.0 - smoothstep(uFar * 0.35, uFar, dz)) * smoothstep(0.3, uNear, dz) * (1.0 + uPulse * sin(aP.x * 0.3 - uTime * 5.0)) * (0.45 + 0.55 * aP.y);
  gl_Position = projectionMatrix * mv;
}`;
const LINE_FS = `
uniform vec3 uColor; uniform float uA;
varying float vSide; varying float vI;
void main() {
  float a = 1.0 - abs(vSide);
  gl_FragColor = vec4(uColor * (pow(a, 1.6) * 0.55 + smoothstep(0.62, 1.0, a) * 0.95) * vI * uA, 1.0);
}`;

const POINT_VS = `
attribute vec4 aD;
uniform float uTime, uScale, uFar, uR, uLife, uA;
uniform vec3 uCam;
varying vec3 vC; varying float vA;
void main() {
  vec3 p = position;
  float a = uA;
  #ifdef WRAP
    p = mod(p - uCam + uR, 2.0 * uR) - uR + uCam;
    a *= 1.0 - smoothstep(uR * 0.7, uR, length(p - uCam));
  #endif
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float dz = max(-mv.z, 0.01);
  float size = aD.x * uScale / dz;
  #ifdef LIFE
    float k = clamp((uTime - aD.w) / uLife, 0.0, 1.0);
    size *= 1.0 - 0.7 * k; a *= (1.0 - k) * (1.0 - k);
  #else
    a *= 0.72 + 0.28 * sin(uTime * (1.0 + aD.z * 3.0) + aD.z * 40.0);
    a *= 1.0 - smoothstep(uFar * 0.35, uFar, dz);
  #endif
  vA = a * clamp(size / 1.6, 0.0, 1.0);
  gl_PointSize = clamp(size, 1.6, 120.0);
  vC = mix(vec3(0.95, 0.79, 0.48), vec3(0.47, 0.72, 1.0), aD.y); /* the hero crystal's gold and its lattice blue */
  gl_Position = projectionMatrix * mv;
}`;
const POINT_FS = `
varying vec3 vC; varying float vA;
void main() {
  float a = max(0.0, 1.0 - length(gl_PointCoord - 0.5) * 2.0);
  gl_FragColor = vec4((vC * a * a * a * 0.8 + vec3(1.0, 0.97, 0.9) * smoothstep(0.72, 1.0, a)) * vA, 1.0);
}`;

const STREAK_VS = `
attribute float aEnd;
uniform float uLen, uR; uniform vec3 uCam;
varying float vA;
void main() {
  vec3 p = mod(position - uCam + uR, 2.0 * uR) - uR + uCam;
  vA = (1.0 - smoothstep(uR * 0.6, uR, length(p - uCam))) * (1.0 - aEnd);
  p.z += aEnd * uLen;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const STREAK_FS = `
uniform float uA; varying float vA;
void main() { gl_FragColor = vec4(vec3(1.0, 0.93, 0.78) * vA * uA, 1.0); }`;

const UV_VS = `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const SKY_VS = `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SKY_FS = `
varying vec3 vDir; uniform float uTime;
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return s; }
void main() {
  vec3 d = normalize(vDir);
  vec3 q = d * 2.1 + vec3(0.0, uTime * 0.02, uTime * 0.013);
  float w = fbm(q + fbm(q * 1.7 + 3.0) * 1.3);
  float clouds = smoothstep(0.36, 0.82, w);
  float wisps = smoothstep(0.45, 0.9, noise(q * 4.6 + w * 2.0));
  vec3 col = vec3(0.020, 0.031, 0.059);
  col = mix(col, vec3(0.10, 0.13, 0.33), clouds);
  col += vec3(0.30, 0.15, 0.44) * clouds * clouds * clouds * 0.42;
  col += vec3(0.88, 0.62, 0.30) * wisps * clouds * 0.3;
  col += vec3(0.22, 0.42, 0.9) * wisps * wisps * (1.0 - clouds) * 0.07;
  col += (hash(vec3(gl_FragCoord.xy, fract(uTime) * 60.0)) - 0.5) * 0.03;
  gl_FragColor = vec4(col, 1.0);
}`;

const SPARK_FS = `
varying vec2 vUv; uniform float uTime, uA;
void main() {
  vec2 c = vUv - 0.5;
  float a = max(0.0, 1.0 - length(c) * 2.0), ang = atan(c.y, c.x);
  float rays = 0.5 + 0.5 * sin(ang * 6.0 + uTime * 3.0) * sin(ang * 4.0 - uTime * 2.2);
  vec3 col = vec3(1.0, 0.96, 0.84) * smoothstep(0.84, 1.0, a) * 1.6
           + vec3(0.953, 0.788, 0.478) * a * a * a * (0.7 + 0.5 * rays)
           + vec3(0.88, 0.55, 0.2) * pow(a, 1.5) * 0.18;
  gl_FragColor = vec4(col * uA, 1.0);
}`;

const GATE_FS = `
varying vec2 vUv; uniform float uTime, uA;
void main() {
  vec2 c = (vUv - 0.5) * 2.0;
  float r = length(c), ang = atan(c.y, c.x);
  float s1 = sin(ang * 3.0 + 6.0 / (r + 0.25) - uTime * 4.0) * 0.5 + 0.5;
  float s2 = sin(ang * 5.0 - 9.0 * r + uTime * 2.5) * 0.5 + 0.5;
  float body = 1.0 - smoothstep(0.7, 1.0, r);
  vec3 col = mix(vec3(0.08, 0.10, 0.30), vec3(0.88, 0.70, 0.35), s1 * s2) * body * 0.9
           + vec3(1.0, 0.93, 0.75) * exp(-r * r * 5.0) * 1.5
           + vec3(0.95, 0.79, 0.48) * (1.0 - r) * (1.0 - r) * 0.5 * body;
  gl_FragColor = vec4(col * uA, 1.0);
}`;

const ART_FS = `
varying vec2 vUv; uniform sampler2D uTex; uniform vec4 uUV; uniform float uA;
void main() {
  float m = 1.0 - smoothstep(0.1, 0.5, length(vUv - 0.5));
  vec3 t = texture2D(uTex, uUV.xy + vUv * uUV.zw).rgb;
  gl_FragColor = vec4(t * (0.35 + t) * 1.25 * m * uA, 1.0);
}`;

export function createJourney(THREE, o) {
  const V3 = THREE.Vector3;
  let W = o.width, H = o.height, pr = o.dpr || 1;
  /* Ask for a real GPU first; if the browser says no (some report a caveat on real hardware), take what it offers. */
  const make = (strict) => new THREE.WebGLRenderer({
    canvas: o.canvas, antialias: false, alpha: false, powerPreference: "high-performance",
    failIfMajorPerformanceCaveat: strict,
  });
  let renderer = o.renderer;
  if (!renderer) { try { renderer = make(!o.allowSoftware); } catch (e) { renderer = make(false); pr = 1; } }
  renderer.setPixelRatio(pr);
  renderer.setSize(W, H, false);
  renderer.setClearColor(0x05080f, 1);
  let broken = false;
  if (renderer.debug) renderer.debug.onShaderError = () => { broken = true; };
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(55, W / H, 0.1, 1500);

  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  const uTime = { value: 0 }, uPx = { value: 0.001 }, uScale = { value: 800 }, uCam = { value: cam.position };
  const glow = (vs, fs, uniforms, defines) => new THREE.ShaderMaterial({
    vertexShader: vs, fragmentShader: fs, uniforms, defines: defines || {},
    blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
  });
  const put = (obj, parent) => { obj.frustumCulled = false; (parent || scene).add(obj); return obj; };
  const lineMat = (color, w, far, pulse) => glow(LINE_VS, LINE_FS, {
    uColor: { value: new V3((color >> 16 & 255) / 255, (color >> 8 & 255) / 255, (color & 255) / 255) }, uW: { value: w }, uPx, uTime, uNear: { value: far > 1e3 ? 0.31 : 2 },
    uFar: { value: far }, uPulse: { value: pulse }, uA: { value: 1 },
  });
  const pointMat = (far, defines, extra) => glow(POINT_VS, POINT_FS, Object.assign({
    uTime, uScale, uCam, uFar: { value: far }, uR: { value: 160 }, uLife: { value: 0.9 }, uA: { value: 1 },
  }, extra), defines);

  /* a set of soft, glowing lines: each segment is a thin quad that always faces the eye */
  function lineSet() {
    const p = [], q = [], sf = [], ph = [], ix = [];
    return {
      seg(a, b, s, w) {
        const n = p.length / 3;
        p.push(a.x, a.y, a.z, a.x, a.y, a.z, b.x, b.y, b.z, b.x, b.y, b.z);
        q.push(b.x, b.y, b.z, b.x, b.y, b.z, a.x, a.y, a.z, a.x, a.y, a.z);
        sf.push(1, 1, -1, 1, 1, -1, -1, -1);
        for (let i = 0; i < 4; i++) ph.push(s, w);
        ix.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
      },
      mesh(mat, parent) {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
        g.setAttribute("aOther", new THREE.Float32BufferAttribute(q, 3));
        g.setAttribute("aSF", new THREE.Float32BufferAttribute(sf, 2));
        g.setAttribute("aP", new THREE.Float32BufferAttribute(ph, 2));
        g.setIndex(ix);
        return put(new THREE.Mesh(g, mat), parent);
      },
    };
  }
  function points(pos, d, mat, parent) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("aD", new THREE.Float32BufferAttribute(d, 4));
    return put(new THREE.Points(g, mat), parent);
  }

  /* the path: it sways through the middle of the ride and runs straight into the gate */
  const UP = new V3(0, 1, 0);
  function P(s, out) {
    const e = sm(8, 45, s) * (1 - sm(L - 95, L - 35, s));
    return (out || new V3()).set(Math.sin(s * 0.043) * 7 * e, Math.sin(s * 0.061 + 1.3) * 3.6 * e, -s);
  }
  function frameAt(s) {
    const c = P(s), t = P(s + 0.5).sub(P(s - 0.5)).normalize();
    const r = new V3().crossVectors(t, UP).normalize(), u = new V3().crossVectors(r, t);
    return { c, t, r, u };
  }
  const at = (f, x, y) => f.c.clone().addScaledVector(f.r, x).addScaledVector(f.u, y);

  /* the sky */
  const sky = put(new THREE.Mesh(new THREE.SphereGeometry(600, 24, 16), new THREE.ShaderMaterial({
    vertexShader: SKY_VS, fragmentShader: SKY_FS, uniforms: { uTime }, side: THREE.BackSide, depthTest: false, depthWrite: false,
  })));
  sky.renderOrder = -10;

  /* stars that never run out, and the streaks they become at speed */
  {
    const pos = [], d = [], sp = [], se = [];
    for (let i = 0; i < 2200; i++) {
      pos.push((rnd() - 0.5) * 320, (rnd() - 0.5) * 320, (rnd() - 0.5) * 320);
      d.push(0.22 + rnd() * rnd() * 0.9, rnd() < 0.3 ? 1 : 0, rnd(), 0);
    }
    points(pos, d, pointMat(1e5, { WRAP: 1 }));
    for (let i = 0; i < 420; i++) {
      const x = (rnd() - 0.5) * 90, y = (rnd() - 0.5) * 90, z = (rnd() - 0.5) * 90;
      sp.push(x, y, z, x, y, z); se.push(0, 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3));
    g.setAttribute("aEnd", new THREE.Float32BufferAttribute(se, 1));
    var streakMat = glow(STREAK_VS, STREAK_FS, { uLen: { value: 0 }, uR: { value: 45 }, uCam, uA: { value: 0 } });
    put(new THREE.LineSegments(g, streakMat));
  }

  /* the tunnel: the crystal's octagonal rings, narrow, wide, wide, narrow, each a sixteenth of a turn on from the last */
  const ride = put(new THREE.Group());
  {
    const tun = lineSet(), np = [], nd = [];
    let prev = null;
    for (let s = 14, i = 0; s < L - 10; s += 3 + 4.5 * s / L, i++) {
      const f = frameAt(s), r = i % 3 === 0 ? 2.7 : 4.9, ring = [];
      for (let k = 0; k < 8; k++) { const a = i * HALF + k * STEP; ring.push(at(f, Math.cos(a) * r, Math.sin(a) * r)); }
      for (let k = 0; k < 8; k++) {
        tun.seg(ring[k], ring[(k + 1) % 8], s, 1);
        if (prev) { tun.seg(prev[k], ring[k], s, 0.5); tun.seg(prev[(k + 1) % 8], ring[k], s, 0.5); }
        np.push(ring[k].x, ring[k].y, ring[k].z);
        nd.push(0.3, i % 3 && k % 2 ? 1 : 0, rnd(), 0);
      }
      prev = ring;
    }
    tun.mesh(lineMat(0xe8be68, 0.035, 150, 0.35), ride);
    points(np, nd, pointMat(150), ride);

    /* the track under the spark: two rails and their ties, with light running forward along them.
       Lines are fine and in the hero crystal's colours (shell #e8be68, struts #f7dfae), so the ride and the landing match (Kyle, S144). */
    const track = lineSet();
    let a0 = null, b0 = null;
    for (let s = 2, i = 0; s <= L; s += 2, i++) {
      const f = frameAt(s), a1 = at(f, -0.7, -2.0), b1 = at(f, 0.7, -2.0);
      if (a0) { track.seg(a0, a1, s, 1); track.seg(b0, b1, s, 1); }
      if (i % 2 === 0) track.seg(a1, b1, s, 0.6);
      a0 = a1; b0 = b1;
    }
    track.mesh(lineMat(0xe8be68, 0.028, 130, 0.7), ride);
  }

  /* glimpses of the story, hanging in the dark outside the rings: the owl first, then the wizard */
  const arts = [];
  function art(s0, side, w, h, uv) {
    const mat = glow(UV_VS, ART_FS, { uTex: { value: null }, uUV: { value: new THREE.Vector4(uv[0], uv[1], uv[2], uv[3]) }, uA: { value: 0 } });
    const m = put(new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat), ride);
    m.position.copy(at(frameAt(s0), side * (6.5 + w / 2), 1.5));
    m.lookAt(P(s0 - 34));
    arts.push({ s0, mat });
  }
  art(84, -1, 13, 15.6, [0, 0.36, 0.44, 0.36]);
  art(142, 1, 17, 25.2, [0, 0, 1, 1]);
  let artTex = null, dead = false;
  if (o.artUrl && typeof document !== "undefined") {
    new THREE.TextureLoader().load(o.artUrl, (tex) => {
      if (dead) { tex.dispose(); return; }
      artTex = tex;
      arts.forEach((a) => { a.mat.uniforms.uTex.value = tex; });
    }, undefined, () => {});
  }

  /* the gate at the end of the track */
  const gate = put(new THREE.Group());
  gate.position.set(0, 0, -L);
  const gateMat = glow(UV_VS, GATE_FS, { uTime, uA: { value: 0.3 } });
  const disc = put(new THREE.Mesh(new THREE.CircleGeometry(5.3, 8), gateMat), gate);
  disc.rotation.z = HALF;
  const gateRings = [5.3, 6.7, 8.6].map((r, j) => {
    const set = lineSet();
    for (let k = 0; k < 8; k++) {
      const a = k * STEP + HALF, b = a + STEP;
      set.seg(new V3(Math.cos(a) * r, Math.sin(a) * r, 0), new V3(Math.cos(b) * r, Math.sin(b) * r, 0), 0, 1);
      if (j) set.seg(new V3(Math.cos(a) * r, Math.sin(a) * r, 0), new V3(Math.cos(a) * (r - 0.8), Math.sin(a) * (r - 0.8), 0), 0, 0.6);
    }
    return set.mesh(lineMat(j ? 0xe8be68 : 0xfff0c8, 0.07, 1e5, 0), gate);
  });

  /* the crystal, waiting on the far side: the same form as the one on the home page */
  const crystal = put(new THREE.Group());
  const spinA = put(new THREE.Group(), crystal), spinB = put(new THREE.Group(), crystal);
  const uCA = { value: 0 };
  {
    const V = [];
    const vert = (x, y, z) => V.push(new V3(x, y, z)) - 1;
    const ring = (y, r, ph) => { const s = V.length; for (let k = 0; k < 8; k++) vert(r * Math.cos(ph + k * STEP), y, r * Math.sin(ph + k * STEP)); return s; };
    const shell = lineSet(), lat = lineSet(), halo = lineSet();
    const loop = (set, s, w) => { for (let k = 0; k < 8; k++) set.seg(V[s + k], V[s + (k + 1) % 8], 0, w); };
    const fan = (a, s) => { for (let k = 0; k < 8; k++) shell.seg(V[a], V[s + k], 0, 1); };
    const band = (a, b) => { for (let k = 0; k < 8; k++) { shell.seg(V[a + k], V[b + k], 0, 1); shell.seg(V[a + (k + 1) % 8], V[b + k], 0, 1); } };
    const top = vert(0, 1.2, 0), r1 = ring(0.74, 0.5, 0), r2 = ring(0.22, 0.95, HALF), r3 = ring(-0.22, 0.95, 0), r4 = ring(-0.74, 0.5, HALF), bot = vert(0, -1.2, 0);
    [r1, r2, r3, r4].forEach((r) => loop(shell, r, 1));
    fan(top, r1); fan(bot, r4); band(r1, r2); band(r3, r2); band(r3, r4);
    const nShell = V.length;
    const la = ring(0.37, 0.44, HALF), lb = ring(-0.37, 0.44, 0), ln = vert(0, 0.74, 0), lh = vert(0, 0, 0), ls = vert(0, -0.74, 0);
    for (let k = 0; k < 8; k++) {
      lat.seg(V[la + k], V[lb + k], 0, 0.8); lat.seg(V[la + k], V[lb + (k + 1) % 8], 0, 0.8);
      lat.seg(V[ln], V[la + k], 0, 0.7); lat.seg(V[ls], V[lb + k], 0, 0.7);
      lat.seg(V[lh], V[la + k], 0, 0.42); lat.seg(V[lh], V[lb + k], 0, 0.42);
      lat.seg(V[la + k], V[r2 + k], 0, 0.4); lat.seg(V[lb + k], V[r3 + k], 0, 0.4);
    }
    lat.seg(V[top], V[ln], 0, 0.7); lat.seg(V[bot], V[ls], 0, 0.7);
    const nLat = V.length;
    const hs = ring(0, 1.5, HALF);
    for (let k = 0; k < 8; k++) { const v = V[hs + k]; v.set(v.x, -v.z * 0.225, v.z * 0.974); }
    loop(halo, hs, 0.8);
    const cm = (color, w) => { const m = lineMat(color, w, 1e5, 0); m.uniforms.uA = uCA; return m; };
    lat.mesh(cm(0xf7dfae, 0.006), spinA);
    shell.mesh(cm(0xe8be68, 0.012), spinA);
    halo.mesh(cm(0xe8be68, 0.01), spinB);
    const np = [], nd = [];
    for (let i = 0; i < V.length; i++) {
      if (i >= nLat) continue;
      np.push(V[i].x, V[i].y, V[i].z);
      nd.push(i < nShell ? 0.2 : 0.16, i < nShell ? 0 : 1, rnd(), 0);
    }
    points(np, nd, pointMat(1e5, null, { uA: uCA }), spinA);
  }
  crystal.rotation.set(0.36, 0, 0.1);
  crystal.visible = false;

  /* the spark, and the embers it sheds */
  const sparkMat = glow(UV_VS, SPARK_FS, { uTime, uA: { value: 1 } });
  const spark = put(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), sparkMat));
  spark.renderOrder = 5;
  const NT = 140;
  const trail = points(new Array(NT * 3).fill(0), new Array(NT * 4).fill(-99), pointMat(1e5, { LIFE: 1 }));
  const tPos = trail.geometry.attributes.position, tD = trail.geometry.attributes.aD;
  let tHead = 0;

  const look = new V3(), tmp = new V3(), heart = new V3();
  const origin = o.origin || [0, -0.2];
  let t = 0, clock = 0, arrived = false, endFov = 55, dim = 1, fadeAt = -1, fadeLen = 0.9;

  function layout() {
    cam.aspect = W / H;
    const wide = W / H > 1.15, th = Math.tan(endFov * Math.PI / 360), f = frameAt(S_END + 10);
    const sc = wide ? 2.0 : 1.45;
    dim = wide ? 1 : 0.3; /* on a narrow screen the words sit over the crystal, so it glows more quietly */
    crystal.position.copy(at(f, wide ? -th * (W / H) * 10 * 0.46 : 0, wide ? 1.5 : th * 10 * 0.5));
    crystal.scale.setScalar(sc);
    heart.copy(crystal.position);
  }
  layout();

  function update(dt) {
    const s = distAt(t), v = speedAt(t), after = t - T_PORTAL;
    P(s, cam.position); P(s + 12, look);
    if (after > 0) {
      const calm = sm(0.5, 2.5, after);
      cam.position.x += Math.sin(clock * 0.21) * 0.3 * calm;
      cam.position.y += Math.cos(clock * 0.17) * 0.2 * calm;
    }
    cam.up.copy(UP);
    cam.lookAt(look);
    cam.rotateZ((P(s + 9, tmp).x - P(s + 1, look).x) * -0.045);
    cam.fov = endFov + 23 * sm(3.4, T_PORTAL, t) * (1 - sm(T_PORTAL, T_PORTAL + 1.2, t));
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    const th = Math.tan(cam.fov * Math.PI / 360);
    uPx.value = 5.2 * th / H;
    uScale.value = H * pr / (2 * th);
    uTime.value = clock;
    sky.position.copy(cam.position);

    ride.visible = s < L + 4;
    gate.visible = s < L + 1;
    if (ride.visible) {
      for (const a of arts) { const ds = a.s0 - s; a.mat.uniforms.uA.value = artTex ? sm(80, 42, ds) * sm(2, 12, ds) * 0.95 : 0; }
      gateMat.uniforms.uA.value = 0.3 + 0.7 * sm(130, 20, L - s);
      gateRings.forEach((m, j) => { m.rotation.z = clock * (j % 2 ? -0.5 : 0.35) * (1 + j * 0.3); });
    }
    streakMat.uniforms.uLen.value = v * 0.07;
    streakMat.uniforms.uA.value = sm(22, 80, v) * 0.55;

    crystal.visible = after > -0.1;
    /* once the live crystal takes over (portal/crystal.js, the hero's own), this one fades away */
    const fk = fadeAt < 0 ? 1 : Math.max(0, 1 - (clock - fadeAt) / fadeLen);
    uCA.value = sm(0, 1.1, after) * dim * fk;
    spinA.rotation.y = clock * 0.16;
    spinB.rotation.y = -clock * 0.072;

    /* the spark: from the button, down to its place ahead of the eye, and at the end into the crystal's heart */
    const k = sm(0.1, 1.3, t), d = mix(2.5, 6, k);
    const nx = mix(origin[0], Math.sin(clock * 2.1) * 0.05, k);
    const ny = mix(origin[1], -0.26 + Math.sin(clock * 3.3) * 0.035, k) - Math.sin(k * Math.PI) * 0.12;
    spark.position.set(nx * th * cam.aspect * d, ny * th * d, -d).applyMatrix4(cam.matrixWorld);
    const home = sm(0.1, 1.6, after);
    spark.position.lerp(heart, home);
    spark.scale.setScalar(mix(mix(0.6, 3.2, k), crystal.scale.x * 1.7, home) * (1 + 0.08 * Math.sin(clock * 9)));
    spark.quaternion.copy(cam.quaternion);
    sparkMat.uniforms.uA.value = mix(1, 0.75 * dim, home) * fk;

    if (dt > 0 && after < 1.2) {
      for (let n = 0; n < 2; n++) {
        tPos.setXYZ(tHead, spark.position.x + (rnd() - 0.5) * 0.3, spark.position.y + (rnd() - 0.5) * 0.3, spark.position.z + (rnd() - 0.5) * 0.3);
        tD.setXYZW(tHead, 0.1 + rnd() * 0.2, 0, rnd(), clock);
        tHead = (tHead + 1) % NT;
      }
      tPos.needsUpdate = true; tD.needsUpdate = true;
    }

    if (o.onFlash) o.onFlash(after < 0 ? Math.pow(sm(-0.45, 0, after), 2) : Math.exp(-after * 2.6));
  }

  function step(dt) {
    if (dead) return;
    if (o.freezeAt != null) t = o.freezeAt; else t += dt;
    clock += dt;
    update(dt);
    renderer.render(scene, cam);
    if (!arrived && t >= T_FORM) { arrived = true; if (o.onArrive) o.onArrive(); }
  }

  /* the loop: full rate for the ride, half rate once everything is calm; one or two steps down in sharpness if frames run long */
  let raf = 0, last = 0, slowN = 0, slowSum = 0, drops = 0;
  function tick(now) {
    if (dead) return;
    raf = requestAnimationFrame(tick);
    const gap = now - last;
    if (arrived && gap < 30) return;
    last = now;
    step(Math.min(0.05, gap / 1000));
    if (!arrived && t > 0.4 && drops < 2 && gap < 400) {
      slowSum += gap; slowN++;
      if (slowN === 40) {
        if (slowSum / slowN > 30) { drops++; pr = Math.max(0.6, pr * 0.66); renderer.setPixelRatio(pr); renderer.setSize(W, H, false); }
        slowN = slowSum = 0;
      }
    }
  }
  function lost(ev) { ev.preventDefault(); if (o.onFail) o.onFail(); }
  if (o.canvas && o.canvas.addEventListener) o.canvas.addEventListener("webglcontextlost", lost);

  return {
    step,
    get time() { return t; },
    get arrived() { return arrived; },
    /* where the crystal sits on screen, in CSS pixels: its centre, and how many pixels one unit of its form spans */
    crystalRect() {
      const p = crystal.position.clone().project(cam);
      const d = cam.position.distanceTo(crystal.position);
      const ppu = H / (2 * d * Math.tan(cam.fov * Math.PI / 360));
      return { x: (p.x + 1) / 2 * W, y: (1 - p.y) / 2 * H, unit: ppu * crystal.scale.x };
    },
    fadeCrystal(sec) { if (fadeAt < 0) { fadeAt = clock; fadeLen = sec || 0.9; } },
    start() {
      last = performance.now();
      step(0);
      if (broken) { setTimeout(() => { if (o.onFail) o.onFail(); }, 0); return; }
      raf = requestAnimationFrame(tick);
    },
    skip() { if (t < T_PORTAL + 0.35) t = T_PORTAL + 0.35; if (!arrived) { arrived = true; if (o.onArrive) o.onArrive(); } },
    resize(w, h) { W = w; H = h; renderer.setSize(W, H, false); layout(); },
    dispose() {
      if (dead) return;
      dead = true;
      if (raf && typeof cancelAnimationFrame !== "undefined") cancelAnimationFrame(raf);
      if (o.canvas && o.canvas.removeEventListener) o.canvas.removeEventListener("webglcontextlost", lost);
      scene.traverse((obj) => { if (obj.geometry) obj.geometry.dispose(); if (obj.material) obj.material.dispose(); });
      if (artTex) artTex.dispose();
      renderer.dispose();
      if (renderer.forceContextLoss) renderer.forceContextLoss();
    },
  };
}
