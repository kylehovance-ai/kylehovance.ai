/* Pass 7: the room's variants, for Kyle to choose between, live. PREVIEW ONLY: chosen by URL parameters, and with none
   the room is pass 6 exactly. When he has chosen, the choice is baked into room.js and this file goes (with the lines
   in room.js and door.js marked "pass-7 variant").

     ?ground=  water (pass 6, the default) | dissolve | starmap | nebula      what he stands in, in place of the water
     ?fx=      smoke, rays, dof, aurora (comma-separated; any of them, with any ground)
     ?motes=1  on a click, Merlyn himself becomes gold and blue motes, the firing runs through them, and he re-forms

   Each variant is its own block below, so that the ones not chosen can be deleted whole. */

import { GUARD } from "./journey.js";

export const GROUNDS = ["water", "dissolve", "starmap", "nebula"];
export const EFFECTS = ["smoke", "rays", "dof", "aurora"];

/* the variant a URL asks for (anything unknown is ignored: then it is pass 6) */
export function variantOf(search) {
  const qs = new URLSearchParams(search || "");
  const g = (qs.get("ground") || "").toLowerCase();
  const fx = new Set((qs.get("fx") || "").toLowerCase().split(",").map((s) => s.trim()).filter((s) => EFFECTS.includes(s)));
  return { ground: GROUNDS.includes(g) ? g : "water", fx, motes: qs.get("motes") === "1" };
}

/* ?motes=1: Merlyn as points, sampled from his own cut-out (the image fetched for the room): n of them where he is
   opaque, each with its place on the picture's square and his colour there */
export function merlynPointsOf(img, { FIGURES: F, REF, GAP }, n) {
  const f = F.merlyn;
  if (!img || !f) return null;
  const tw = f.tw || f.w, th = f.th || f.h, c = document.createElement("canvas");
  c.width = tw; c.height = th;
  const x = c.getContext("2d", { willReadFrequently: true });
  x.drawImage(img, 0, 0, tw, th, 0, 0, tw, th);
  const col = x.getImageData(0, 0, tw, th).data;
  x.clearRect(0, 0, tw, th);
  x.drawImage(img, 0, th + GAP, tw, th, 0, 0, tw, th);
  const al = x.getImageData(0, 0, tw, th).data;
  const pos = new Float32Array(n * 2), rgb = new Uint8Array(n * 3);
  let s = 12345, k = 0, tries = 0;
  const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  while (k < n && tries < n * 20) {
    tries++;
    const u = R() * tw, v = R() * th, i = (Math.floor(v) * tw + Math.floor(u)) * 4;
    if (al[i] < 150) continue;
    pos[k * 2] = (f.x + u / tw * f.w) / REF; pos[k * 2 + 1] = (f.y + v / th * f.h) / REF;
    rgb[k * 3] = col[i]; rgb[k * 3 + 1] = col[i + 1]; rgb[k * 3 + 2] = col[i + 2];
    k++;
  }
  return { n: k, pos, rgb };
}

/* ---------- dof: lens focus, on every point of light (a GLSL piece room.js puts in its point shaders) ----------
   Focused on Merlyn: a point nearer or farther grows into a soft disc (its circle of confusion), and dims as it
   spreads, so the flock blurs as it passes close and the far stars soften. Merlyn himself is a plane: always sharp. */
export const DOF_GLSL = `
uniform float uDof;
float dofSize(float px, float depth){ return uDof > 0.0 ? sqrt(px * px + pow(uDof * 0.016 * uScale * abs(1.0 / ${(3.15).toFixed(2)} - 1.0 / depth) * ${(3.15).toFixed(2)}, 2.0)) : px; }
float dofDim(float px, float size){ return uDof > 0.0 ? clamp(pow(max(px, 1.0) / max(size, 1.0), 2.0), 0.12, 1.0) : 1.0; }`;

/* ---------- motes that drift away: the dissolve's lower robe, and the smoke off his edges ---------- */
const DRIFT_VS = `
attribute vec2 aQ;                          /* where it leaves him, on the picture */
attribute vec3 aCol;
attribute vec4 aR;
uniform float uScale, uA, uLife, uFall, uRise, uSpread, uSize, uBright, uFlash;
uniform vec3 uLight;
varying vec3 vCol;
__FIRE__
vec3 curl(vec3 p, float t){
  return vec3(sin(p.y * 2.1 + t * 0.37) + 0.6 * cos(p.z * 3.3 - t * 0.21), sin(p.z * 1.7 - t * 0.29) + 0.5 * cos(p.x * 2.9 + t * 0.33),
              sin(p.x * 1.9 + t * 0.41) + 0.6 * cos(p.y * 2.6 + t * 0.17));
}
void main(){
  float life = uLife * (0.7 + 0.6 * aR.x), age = fract(uT / life + aR.y), t = age * life;
  vec3 p0 = vec3(aQ.x * 2.0 - 1.0, 1.0 - aQ.y * 2.0, 0.01 + (aR.z - 0.5) * 0.04);
  vec3 p = p0;
  /* it falls (or rises), turning in a slow curl, and spreads */
  p.y += (uRise - uFall) * t * (0.6 + 0.8 * aR.w);
  p += curl(p0 * 3.0 + aR.xyz * 6.0, uT * 0.5 + aR.w * 9.0) * uSpread * t * (0.5 + age);
  p.x += (aR.w - 0.5) * uSpread * t * 0.8;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float depth = max(-mv.z, 0.1);
  gl_Position = projectionMatrix * mv;
  float px = uSize * (0.6 + 0.8 * aR.z) * uScale / depth;
  gl_PointSize = clamp(px, 1.0, 6.0);
  float sub = clamp(px, 0.0, 1.0);
  float f = fire(distance(p0.xy, uLight.xy) * 0.6);
  float fade = smoothstep(0.0, 0.12, age) * (1.0 - smoothstep(0.5, 1.0, age));
  vCol = aCol * uBright * (1.0 + 2.0 * f + 0.5 * uFlash) * fade * uA * sub * sub;
  __SAFE__
}`;

/* ---------- ?ground=starmap: a celestial chart under him, seen at an angle, lit by the firing ---------- */
const CHART_VS = `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const CHART_FS = `
uniform float uA, uFlash;
uniform vec3 uGold, uBlue, uLight, uC;
varying vec3 vW;
__NOISE__
__FIRE__
__GUARD__
void main(){
  vec2 q = vW.xz - uC.xz;
  float r = length(q), an = atan(q.y, q.x);
  float fw = fwidth(r) * 1.2 + 1e-4;
  /* rings, the degrees around the outer one, and a faint grid of the sky's coordinates */
  float ring = 0.0;
  for (int i = 0; i < 5; i++) { float R = 0.45 + float(i) * 0.42; ring += smoothstep(fw * 1.5, 0.0, abs(r - R)) * (i == 3 ? 1.0 : 0.55); }
  float deg = smoothstep(0.5, 0.0, abs(fract(an / 6.28318 * 72.0) - 0.5) * 2.0 * r * 0.087 / fw) * step(1.68, r) * step(r, 1.79);
  float spoke = smoothstep(fw * 1.2, 0.0, abs(fract(an / 6.28318 * 12.0 + 0.5) - 0.5) * 2.0 * r * 0.52) * step(0.45, r) * step(r, 2.13);
  float grid = (smoothstep(0.012, 0.0, abs(fract(vW.x * 2.0) - 0.5) - 0.488) + smoothstep(0.012, 0.0, abs(fract(vW.z * 2.0) - 0.5) - 0.488)) * 0.35;
  /* it glows from under him, and from the crystal above it; a firing runs out across it as a ring */
  float pool = exp(-r * r * 1.4);
  float f = fire(distance(vW.xz, uLight.xz) * 0.55);
  float fade = (1.0 - smoothstep(1.8, 3.2, r)) * smoothstep(-7.0, -1.5, vW.z - 2.0);
  vec3 c = uGold * (ring * 0.45 + deg * 0.4 + spoke * 0.12) + uBlue * grid * 0.05 * (1.0 - smoothstep(0.5, 3.0, r));
  c *= 1.0 + 2.6 * f + 0.5 * uFlash;
  c += (uGold * 0.06 + uBlue * 0.025) * pool * (1.0 + 0.6 * uFlash) + uGold * f * 0.06 * pool;
  c += uGold * 0.05 * n2(vW.xz * 3.0) * pool;
  gl_FragColor = vec4(guard(c * fade * uA), 1.0);
}`;
const CHART_LINE_VS = `
attribute float aK;                         /* 0 a constellation's line, 1 a star */
uniform float uA, uScale;
uniform vec3 uGold, uLight;
varying vec3 vCol;
__FIRE__
void main(){
  vec4 mv = viewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(0.018 * uScale / max(-mv.z, 0.1), 1.5, 5.0);
  float f = fire(distance(position.xz, uLight.xz) * 0.55);
  vCol = mix(uGold, vec3(0.75, 0.86, 1.0), 0.45) * (0.22 + 1.6 * min(f, 1.5)) * uA;
  __SAFE__
}`;
const LINE_FS = `varying vec3 vCol; void main(){ gl_FragColor = vec4(vCol, 1.0); }`;

/* ---------- ?ground=nebula: a slow bank of glowing cloud he rises out of, lit from within by the crystal ---------- */
const BANK_VS = `
attribute vec4 aS;                          /* size, seed, warmth, depth (front 1) */
uniform float uScale, uA, uFlash;
uniform vec3 uGold, uBlue, uLight;
varying vec3 vCol; varying float vSeed;
__FIRE__
void main(){
  vec3 p = position + vec3(sin(uT * 0.05 + aS.y * 10.0) * 0.12, sin(uT * 0.07 + aS.y * 7.0) * 0.03, 0.0);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aS.x * uScale / max(-mv.z, 0.1), 1.0, 1400.0);
  float dl = distance(p, uLight);
  float lit = 0.35 + 1.4 / (1.0 + dl * dl * 2.5) * (1.0 + 0.9 * uFlash) + 0.8 * fire(dl * 0.5);
  vec3 hue = aS.z < 0.34 ? vec3(0.32, 0.45, 1.0) : aS.z < 0.67 ? vec3(0.75, 0.38, 0.55) : vec3(0.95, 0.62, 0.3);
  vCol = mix(hue, uGold * 1.2, clamp(0.8 / (1.0 + dl * dl * 4.0), 0.0, 1.0)) * lit * (0.11 + 0.05 * aS.w) * uA;
  vSeed = aS.y;
  __SAFE__
}`;
const BANK_FS = `
varying vec3 vCol; varying float vSeed;
uniform float uT;
__NOISE__
void main(){
  vec2 q = gl_PointCoord - 0.5;
  float r = length(q) * 2.0;
  if (r > 1.0) discard;
  vec2 p = q * 2.6 + vSeed * 7.0;
  float n = n2(p + vec2(uT * 0.02, 0.0)) * 0.55 + n2(p * 2.2 - uT * 0.03) * 0.3 + n2(p * 5.0 + uT * 0.02) * 0.15;
  gl_FragColor = vec4(vCol * pow(1.0 - r, 1.6) * smoothstep(0.35, 0.9, n) * 1.4, 1.0);
}`;

/* ---------- ?fx=aurora: slow curtains of gold and blue in the sky behind him ---------- */
const SKY_VS = `varying vec3 vW; varying vec2 vUv; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const AURORA_FS = `
uniform float uA, uFlash;
uniform vec3 uGold, uBlue;
varying vec2 vUv;
__NOISE__
__FIRE__
__GUARD__
void main(){
  vec2 u = vUv;
  float t = uT * 0.03;
  /* curtains: a wandering hem, folds that run along it, and rays hanging up from it */
  float hem = 0.36 + 0.10 * sin(u.x * 5.0 + t * 3.0) + 0.06 * sin(u.x * 11.0 - t * 4.0) + 0.05 * (n2(vec2(u.x * 6.0, t)) - 0.5);
  float h = u.y - hem;
  float folds = 0.55 + 0.45 * sin(u.x * 70.0 + 3.0 * sin(u.x * 9.0 + t * 5.0) + t * 6.0);
  float rays = n2(vec2(u.x * 140.0, t * 2.0)) * 0.6 + n2(vec2(u.x * 40.0, t)) * 0.4;
  float k = smoothstep(-0.03, 0.10, h) * exp(-max(h, 0.0) * 3.2) * (0.35 + 0.65 * folds) * (0.4 + 0.8 * rays);
  float band = smoothstep(0.0, 0.2, u.x) * smoothstep(1.0, 0.8, u.x) * (0.6 + 0.4 * n2(vec2(u.x * 3.0 - t, 1.7)));
  vec3 c = mix(uGold * 0.9, vec3(0.35, 0.55, 1.0), clamp(smoothstep(0.0, 0.3, h) * 0.8 + 0.35 + 0.25 * sin(u.x * 4.0 + t * 2.0), 0.0, 1.0));
  c *= k * band * 0.55 * (1.0 + 0.5 * uFlash + 0.6 * fire(abs(u.x - 0.5) * 6.0));
  gl_FragColor = vec4(guard(c * uA), 1.0);
}`;

/* ---------- ?fx=rays: shafts of light from the crystal, through a faint haze (on the screen, cheap) ---------- */
const RAYS2_VS = `varying vec2 vS; void main(){ vS = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const RAYS2_FS = `
uniform vec2 uC, uAsp;
uniform float uA, uFlash;
uniform vec3 uGold;
varying vec2 vS;
__NOISE__
__FIRE__
__GUARD__
void main(){
  vec2 d = (vS - uC) * uAsp;
  float r = length(d), an = atan(d.y, d.x);
  float t = uT * 0.04;
  /* shafts: bright and dark sectors that turn very slowly, strongest falling downward and to the sides */
  float s = n2(vec2(an * 6.0 + t, t * 0.7)) * 0.6 + n2(vec2(an * 17.0 - t * 1.3, 3.0)) * 0.4;
  s = smoothstep(0.35, 0.95, s);
  float haze = 0.6 + 0.4 * n2(vS * 3.0 + vec2(t * 2.0, -t));
  float fall = exp(-r * 1.15) * smoothstep(0.02, 0.18, r);
  float down = 0.55 + 0.45 * smoothstep(0.3, -0.9, d.y / max(r, 1e-3));
  vec3 c = uGold * s * haze * fall * down * (0.11 + 0.22 * uFlash + 0.15 * fire(r * 0.8));
  gl_FragColor = vec4(guard(c * uA), 1.0);
}`;

/* ---------- ?motes=1: Merlyn, as motes ---------- */
const MER_VS = `
attribute vec2 aQ;
attribute vec3 aCol;
attribute vec4 aR;
uniform float uScale, uM;
uniform vec2 uPalm;
varying vec3 vCol;
__FIRE__
void main(){
  vec3 h = vec3(aQ.x * 2.0 - 1.0, 1.0 - aQ.y * 2.0, 0.004);
  float t = uM;
  /* out: a breath outward (and toward the eye), turning; back: each to its own place */
  float out1 = smoothstep(0.15, 1.2, t) * (1.0 - smoothstep(2.9 + aR.x * 0.5, 4.1 + aR.x * 0.4, t));
  vec3 w = vec3(sin(h.y * 7.0 + aR.y * 6.0 + t * 0.9), sin(h.x * 6.0 + aR.z * 6.0 - t * 0.7), aR.w - 0.35);
  vec3 p = h + (w * vec3(0.05, 0.05, 0.5) + (h - vec3(uPalm * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0)) * 0.06 * aR.x) * out1;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float depth = max(-mv.z, 0.1);
  gl_Position = projectionMatrix * mv;
  float px = (0.0034 + 0.0024 * aR.y) * uScale / depth;
  gl_PointSize = clamp(px, 1.0, 7.0);
  float sub = clamp(px, 0.0, 1.0);
  float f = fire(distance(aQ * vec2(1.0, 1.1), uPalm * vec2(1.0, 1.1)) * 1.25);
  float vis = smoothstep(0.0, 0.35, t) * (1.0 - smoothstep(3.9, 4.6, t));
  vec3 c = aCol * 1.0 + mix(vec3(0.95, 0.72, 0.38), vec3(0.45, 0.62, 1.0), step(aCol.r, aCol.b)) * 0.10;
  c = mix(c, vec3(0.9, 0.7, 0.35) * length(c) * 0.9, 0.25 * out1) * (1.0 + 3.0 * f) + vec3(1.0, 0.75, 0.4) * f * 0.1;
  vCol = c * vis * sub * sub * (0.8 + 0.4 * aR.z);
  __SAFE__
}`;

export function createVariants(ctx) {
  const { THREE, put, glow, V, U, NOISE, FIRE, SAFE, MOTE_FS, GLOW_FS, FLOOR, R, tier, merU } = ctx;
  const fill = (s) => s.replace("__NOISE__", NOISE).replace("__FIRE__", FIRE).replace("__SAFE__", SAFE).replace("__GUARD__", GUARD);
  const level = tier.name === "high" ? 1 : tier.name === "mid" ? 0.6 : 0.3;
  const parts = [];                                   /* what each variant built, for info() */
  const hooks = [];                                   /* per-frame work */

  /* where he ends at his foot, for each ground (on the picture: from y, over a width; grainy, and sparing his hand) */
  const cut = { water: [(1 - FLOOR) / 2, 0.024, 0, 0], dissolve: [0.70, 0.27, 1, 1], starmap: [0.905, 0.06, 0, 1], nebula: [0.875, 0.10, 0, 1] }[V.ground];
  merU.uWL.value = cut[0]; merU.uWLW.value = cut[1]; merU.uGrain.value = cut[2]; merU.uSpare.value.set(0.575, 0.905, 0.15 * cut[3], 0.075 * cut[3]);

  /* motes that leave him: sampled from his mask (o.mask) and colour (o.pixels), where pick(u, v) says */
  function drift(count, pick, opts, order) {
    const px = ctx.pixels, mask = ctx.mask;
    if (!px || !mask) return null;
    const n = Math.round(count), aQ = new Float32Array(n * 2), aCol = new Float32Array(n * 3), aR = new Float32Array(n * 4);
    const P = px.width, d = px.data;
    let k = 0, tries = 0;
    while (k < n && tries < n * 60) {
      tries++;
      const u = R(), v = R();
      if (!mask(u, v) || !pick(u, v)) continue;
      const i = (Math.min(P - 1, Math.floor(v * P)) * P + Math.min(P - 1, Math.floor(u * P))) * 4;
      let r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
      const L = 0.3 * r + 0.6 * g + 0.1 * b;
      /* his gold stays gold; the rest leans to the swarm's blue */
      const warm = r > b * 1.15;
      const base = warm ? [0.95, 0.72, 0.38] : [0.45, 0.62, 1.0];
      const m = 0.35 + 1.4 * Math.min(1, L * 2.5);
      aQ[k * 2] = u; aQ[k * 2 + 1] = v;
      aCol.set([base[0] * m, base[1] * m, base[2] * m], k * 3);
      for (let j = 0; j < 4; j++) aR[k * 4 + j] = R();
      k++;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(k * 3), 3));
    g.setAttribute("aQ", new THREE.BufferAttribute(aQ.subarray(0, k * 2), 2));
    g.setAttribute("aCol", new THREE.BufferAttribute(aCol.subarray(0, k * 3), 3));
    g.setAttribute("aR", new THREE.BufferAttribute(aR.subarray(0, k * 4), 4));
    const u = Object.assign({ uT: U.uT, uP: U.uP, uScale: U.uScale, uA: U.uLib, uFlash: U.uFlash, uLight: U.uLight }, opts);
    for (const key of Object.keys(opts)) u[key] = { value: opts[key] };
    put(new THREE.Points(g, glow(fill(DRIFT_VS), MOTE_FS, u)), order);
    return k;
  }

  /* ---------- ground: dissolve. No ground: below his chest his robe breaks into motes that drift down and away ---------- */
  if (V.ground === "dissolve") {
    const sp = merU.uSpare.value;
    const n = drift(20000 * level, (u, v) => {
      const y = (v - 0.70) / 0.27 + (R() - 0.5) * 0.25;
      if (y < 0.05 || R() > Math.min(1, y * 1.6)) return false;
      const e = Math.hypot((u - sp.x) / sp.z, (v - sp.y) / sp.w);
      return e > 1.0;
    }, { uLife: 7.0, uFall: 0.15, uRise: 0, uSpread: 0.08, uSize: 0.0055, uBright: 1.0 }, 2);
    parts.push("dissolve:" + n);
  }

  /* ---------- ground: starmap ---------- */
  if (V.ground === "starmap") {
    const C = new THREE.Vector3(0.12, FLOOR - 0.04, -0.15);
    const g = new THREE.PlaneGeometry(7, 7);
    g.rotateX(-Math.PI / 2); g.translate(C.x, C.y, C.z);
    put(new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: CHART_VS, fragmentShader: fill(CHART_FS), transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.AdditiveBlending, extensions: { derivatives: true },
      uniforms: { uT: U.uT, uP: U.uP, uA: U.uLib, uFlash: U.uFlash, uGold: U.uGold, uBlue: U.uBlue, uLight: U.uLight, uC: { value: C } } })), -3);
    /* its constellations: little walks of stars across the chart's rings, joined */
    const seg = [], stars = [];
    for (let c = 0; c < 16; c++) {
      let a = R() * Math.PI * 2, r = 0.55 + R() * 1.45;
      const m = 3 + Math.floor(R() * 4);
      let prev = null;
      for (let i = 0; i < m; i++) {
        const p = [C.x + Math.cos(a) * r, C.y + 0.002, C.z + Math.sin(a) * r];
        stars.push(...p);
        if (prev) seg.push(...prev, ...p);
        prev = p;
        a += (R() - 0.5) * 0.35; r = Math.min(2.05, Math.max(0.5, r + (R() - 0.5) * 0.3));
      }
    }
    const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(seg), 3));
    lg.setAttribute("aK", new THREE.BufferAttribute(new Float32Array(seg.length / 3), 1));
    const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(stars), 3));
    sg.setAttribute("aK", new THREE.BufferAttribute(new Float32Array(stars.length / 3).fill(1), 1));
    const u = { uT: U.uT, uP: U.uP, uA: U.uLib, uScale: U.uScale, uGold: U.uGold, uLight: U.uLight };
    put(new THREE.LineSegments(lg, glow(fill(CHART_LINE_VS), LINE_FS, u)), -3);
    put(new THREE.Points(sg, glow(fill(CHART_LINE_VS), GLOW_FS, u)), -3);
    parts.push("starmap:" + stars.length / 3);
  }

  /* ---------- ground: nebula ---------- */
  if (V.ground === "nebula") {
    const n = Math.round(46 * (0.6 + 0.4 * level)), pos = new Float32Array(n * 3), s = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const front = i % 3 === 0, z = front ? 0.15 + R() * 0.5 : -2.5 + R() * 2.4;
      const k = (3.2 - z) / 3.2;
      pos.set([(R() * 2 - 1) * 2.4 * k, FLOOR + (front ? -0.05 + R() * 0.14 : -0.1 + R() * 0.45) * k, z], i * 3);
      s.set([(front ? 0.6 : 1.0) + R() * 0.8, R() * 10, R(), front ? 1 : 0], i * 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("aS", new THREE.BufferAttribute(s, 4));
    const u = { uT: U.uT, uP: U.uP, uScale: U.uScale, uA: U.uLib, uFlash: U.uFlash, uGold: U.uGold, uBlue: U.uBlue, uLight: U.uLight };
    const ord = (front) => front ? 3 : -3;
    /* the bank behind him, and the bank in front that takes his edge */
    for (const front of [0, 1]) {
      const idx = []; for (let i = 0; i < n; i++) if (s[i * 4 + 3] === front) idx.push(i);
      const gp = new THREE.BufferGeometry();
      gp.setAttribute("position", new THREE.BufferAttribute(new Float32Array(idx.flatMap((i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]])), 3));
      gp.setAttribute("aS", new THREE.BufferAttribute(new Float32Array(idx.flatMap((i) => [s[i * 4], s[i * 4 + 1], s[i * 4 + 2], s[i * 4 + 3]])), 4));
      put(new THREE.Points(gp, glow(fill(BANK_VS), fill(BANK_FS), u)), ord(front));
    }
    parts.push("nebula:" + n);
  }

  /* ---------- fx: smoke. Motes stream off his edges (hat, shoulders, robe) in a slow flow ---------- */
  if (V.fx.has("smoke") && ctx.mask) {
    const m = ctx.mask, e = 2 / 192;
    const n = drift(9000 * level, (u, v) => v < 0.86 && (!m(u - e, v) || !m(u + e, v) || !m(u, v - e) || !m(u, v + e)),
      { uLife: 6.0, uFall: 0, uRise: 0.07, uSpread: 0.09, uSize: 0.0046, uBright: 0.75 }, 2);
    parts.push("smoke:" + n);
  }

  /* ---------- fx: aurora, high in the sky behind him ---------- */
  if (V.fx.has("aurora")) {
    const g = new THREE.PlaneGeometry(34, 12);
    g.translate(0, 5.6, -14);
    put(new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: SKY_VS, fragmentShader: fill(AURORA_FS), transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.AdditiveBlending, uniforms: { uT: U.uT, uP: U.uP, uA: U.uRoom, uFlash: U.uFlash, uGold: U.uGold, uBlue: U.uBlue } })), -6);
    parts.push("aurora");
  }

  /* ---------- fx: rays ---------- */
  if (V.fx.has("rays")) {
    const ru = { uT: U.uT, uP: U.uP, uA: U.uLib, uFlash: U.uFlash, uGold: U.uGold, uC: { value: new THREE.Vector2() }, uAsp: { value: new THREE.Vector2(1, 1) } };
    put(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: RAYS2_VS, fragmentShader: fill(RAYS2_FS), transparent: true,
      depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: ru })), 9);
    hooks.push((s) => { ru.uC.value.set(s.cc.x, s.cc.y); ru.uAsp.value.set(s.W / s.H, 1); });
    parts.push("rays");
  }

  /* ---------- motes=1: on a click, Merlyn goes to motes, the firing runs through them, and he re-forms ---------- */
  let mAt = -99;
  const MT = 4.8;
  const mp = V.motes && ctx.merlynPoints;
  if (mp) {
    const n = Math.min(mp.n, Math.round(tier.name === "high" ? 150000 : tier.name === "mid" ? 90000 : 40000));
    const aCol = new Float32Array(n * 3), aR = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { for (let j = 0; j < 3; j++) aCol[i * 3 + j] = mp.rgb[i * 3 + j] / 255; for (let j = 0; j < 4; j++) aR[i * 4 + j] = R(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("aQ", new THREE.BufferAttribute(mp.pos.subarray(0, n * 2), 2));
    g.setAttribute("aCol", new THREE.BufferAttribute(aCol, 3));
    g.setAttribute("aR", new THREE.BufferAttribute(aR, 4));
    const mu = { uT: U.uT, uP: U.uP, uScale: U.uScale, uM: { value: -1 }, uPalm: { value: new THREE.Vector2(ctx.palm[0], ctx.palm[1]) } };
    const pts = put(new THREE.Points(g, glow(fill(MER_VS), MOTE_FS, mu)), 1);
    pts.visible = false;
    hooks.push((s) => {
      const t = s.clock - mAt, on = t >= 0 && t < MT;
      pts.visible = on;
      mu.uM.value = on ? t : -1;
      /* the cut-out goes to grains as the motes appear, and comes back as they settle */
      merU.uGone.value = on ? Math.min(1, t / 0.5) * (1 - sm(3.8, 4.5, t)) : 0;
    });
    parts.push("motes:" + n);
  }
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  return {
    water: V.ground === "water",
    update(s) { for (const h of hooks) h(s); },
    /* a click (not on the owl): with motes=1, he goes to motes (the firing still fires) */
    pulse(clock) { if (mp && clock - mAt > MT) mAt = clock; },
    busy(clock) { return clock - mAt < MT; },
    info() { return parts.join(" "); },
  };
}
