/* The room's effects around Merlyn: he is made of the swarm, so where the picture ends (at his chest and arms) he
   fades softly into the room and a few motes drift down from there; motes stream off his edges like smoke; shafts of
   light fall from the crystal through a faint haze; slow curtains of gold and blue move in the sky behind him; and a
   click on the crystal turns him to gold and blue motes, the firing running through them, until he re-forms (built
   only on that first click). Kyle's choice of pass 7's variants, baked in at pass 8.

   createEffects(ctx) -> { update, crystal, busy, info }; merlynPointsOf(img, room, n): his points, for the motes. */

import { GUARD } from "./journey.js";

/* Merlyn as points, sampled from his own cut-out (the image fetched for the room): n of them where he is opaque, each
   with its place on the picture's square and his colour there */
export function merlynPointsOf(img, { FIGURES: F, REF, GAP }, n) {
  const f = F.merlyn;
  if (!img || !f) return null;
  /* read at about 600 px across: enough for his colours, and quick on the click that asks for it */
  const sw = f.tw || f.w, sh = f.th || f.h, sc = Math.min(1, 600 / sw), tw = Math.round(sw * sc), th = Math.round(sh * sc), c = document.createElement("canvas");
  c.width = tw; c.height = th;
  const x = c.getContext("2d", { willReadFrequently: true });
  x.drawImage(img, 0, 0, sw, sh, 0, 0, tw, th);
  const col = x.getImageData(0, 0, tw, th).data;
  x.clearRect(0, 0, tw, th);
  x.drawImage(img, 0, sh + GAP, sw, sh, 0, 0, tw, th);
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

/* ---------- motes that drift away: from where he fades, and the smoke off his edges ---------- */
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

/* ---------- the aurora: slow curtains of gold and blue in the sky behind him ---------- */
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

/* ---------- rays: shafts of light from the crystal, through a faint haze (on the screen, cheap) ---------- */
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

/* ---------- Merlyn, as motes (a click on the crystal) ---------- */
const MER_VS = `
attribute vec2 aQ;
attribute vec3 aCol;
attribute vec4 aR;
uniform float uScale, uM, uWL, uWLW;
uniform vec2 uPalm;
uniform vec4 uSpare;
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
  /* he fades where the cut-out does */
  vis *= 1.0 - smoothstep(uWL - uWLW, uWL, aQ.y) * mix(0.35, 1.0, smoothstep(0.6, 1.3, length((aQ - uSpare.xy) / uSpare.zw)));
  vec3 c = aCol * 1.0 + mix(vec3(0.95, 0.72, 0.38), vec3(0.45, 0.62, 1.0), step(aCol.r, aCol.b)) * 0.10;
  c = mix(c, vec3(0.9, 0.7, 0.35) * length(c) * 0.9, 0.25 * out1) * (1.0 + 3.0 * f) + vec3(1.0, 0.75, 0.4) * f * 0.1;
  vCol = c * vis * sub * sub * (0.8 + 0.4 * aR.z);
  __SAFE__
}`;

export function createEffects(ctx) {
  const { THREE, put, glow, U, NOISE, FIRE, SAFE, MOTE_FS, R, tier, merU } = ctx;
  const fill = (s) => s.replace("__NOISE__", NOISE).replace("__FIRE__", FIRE).replace("__SAFE__", SAFE).replace("__GUARD__", GUARD);
  const phone = tier.name === "low" || tier.name === "basic" || ctx.small;
  const level = tier.name === "high" ? 1 : tier.name === "mid" ? 0.6 : 0.3;
  const parts = [];
  const hooks = [];
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  /* where the picture ends, he fades into the room: from y 0.72 to 0.97 on the picture, softly; his hand, holding
     the crystal, fades less */
  merU.uWL.value = 0.97; merU.uWLW.value = 0.25; merU.uSpare.value.set(0.575, 0.905, 0.16, 0.08);

  /* motes that leave him: sampled from his mask (o.mask) and colour (o.pixels), where pick(u, v) says */
  function drift(count, pick, opts, order) {
    const px = ctx.pixels, mask = ctx.mask;
    if (!px || !mask) return 0;
    const n = Math.round(count), aQ = new Float32Array(n * 2), aCol = new Float32Array(n * 3), aR = new Float32Array(n * 4);
    const P = px.width, d = px.data;
    let k = 0, tries = 0;
    while (k < n && tries < n * 60) {
      tries++;
      const u = R(), v = R();
      if (!mask(u, v) || !pick(u, v)) continue;
      const i = (Math.min(P - 1, Math.floor(v * P)) * P + Math.min(P - 1, Math.floor(u * P))) * 4;
      const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255, L = 0.3 * r + 0.6 * g + 0.1 * b;
      /* his gold stays gold; the rest leans to the swarm's blue */
      const base = r > b * 1.15 ? [0.95, 0.72, 0.38] : [0.45, 0.62, 1.0], m = 0.35 + 1.4 * Math.min(1, L * 2.5);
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
    const u = { uT: U.uT, uP: U.uP, uScale: U.uScale, uA: U.uLib, uFlash: U.uFlash, uLight: U.uLight };
    for (const key of Object.keys(opts)) u[key] = { value: opts[key] };
    put(new THREE.Points(g, glow(fill(DRIFT_VS), MOTE_FS, u)), order);
    return k;
  }

  /* from where he fades: a few fine motes, drifting gently down and away */
  {
    const sp = merU.uSpare.value;
    const n = drift(6000 * level, (u, v) => {
      const f = sm(0.72, 0.97, v);
      if (f < 0.08 || R() > f * 0.9) return false;
      return Math.hypot((u - sp.x) / sp.z, (v - sp.y) / sp.w) > 0.9;
    }, { uLife: 8.0, uFall: 0.06, uRise: 0, uSpread: 0.05, uSize: 0.0032, uBright: 0.5 }, 2);
    parts.push("fade:" + n);
  }

  /* smoke: motes stream off his edges (hat, shoulders, robe) in a slow flow */
  if (ctx.mask) {
    const m = ctx.mask, e = 2 / 192;
    const n = drift(9000 * level, (u, v) => v < 0.8 && (!m(u - e, v) || !m(u + e, v) || !m(u, v - e) || !m(u, v + e)),
      { uLife: 6.0, uFall: 0, uRise: 0.07, uSpread: 0.09, uSize: 0.0046, uBright: 0.75 }, 2);
    parts.push("smoke:" + n);
  }

  /* the aurora, high in the sky behind him */
  {
    const g = new THREE.PlaneGeometry(34, 12);
    g.translate(0, 5.6, -14);
    put(new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: SKY_VS, fragmentShader: fill(AURORA_FS), transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.AdditiveBlending, uniforms: { uT: U.uT, uP: U.uP, uA: U.uRoom, uFlash: U.uFlash, uGold: U.uGold, uBlue: U.uBlue } })), -6);
    parts.push("aurora");
  }

  /* rays from the crystal (not on the lightest tier: see ctx.rays) */
  if (ctx.rays !== false) {
    const ru = { uT: U.uT, uP: U.uP, uA: U.uLib, uFlash: U.uFlash, uGold: U.uGold, uC: { value: new THREE.Vector2() }, uAsp: { value: new THREE.Vector2(1, 1) } };
    put(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: RAYS2_VS, fragmentShader: fill(RAYS2_FS), transparent: true,
      depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: ru })), 9);
    hooks.push((s) => { ru.uC.value.set(s.cc.x, s.cc.y); ru.uAsp.value.set(s.W / s.H, 1); });
    parts.push("rays");
  }

  /* Merlyn as motes: built on the first click on the crystal (ctx.merlynPoints() samples his picture then) */
  let mAt = -99, mu = null, pts = null, mn = 0;
  const MT = 4.8, BACK = 2.9;
  function build() {
    const mp = ctx.merlynPoints ? ctx.merlynPoints(phone ? 40000 : tier.name === "high" ? 150000 : 90000) : null;
    if (!mp || !mp.n) return false;
    const n = mp.n, aCol = new Float32Array(n * 3), aR = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { for (let j = 0; j < 3; j++) aCol[i * 3 + j] = mp.rgb[i * 3 + j] / 255; for (let j = 0; j < 4; j++) aR[i * 4 + j] = R(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("aQ", new THREE.BufferAttribute(mp.pos.subarray(0, n * 2), 2));
    g.setAttribute("aCol", new THREE.BufferAttribute(aCol, 3));
    g.setAttribute("aR", new THREE.BufferAttribute(aR, 4));
    mu = { uT: U.uT, uP: U.uP, uScale: U.uScale, uM: { value: -1 }, uWL: merU.uWL, uWLW: merU.uWLW, uSpare: merU.uSpare, uPalm: { value: new THREE.Vector2(ctx.palm[0], ctx.palm[1]) } };
    pts = put(new THREE.Points(g, glow(fill(MER_VS), MOTE_FS, mu)), 1);
    pts.visible = false;
    mn = n;
    return true;
  }
  hooks.push((s) => {
    if (!pts) return;
    const t = s.clock - mAt, on = t >= 0 && t < MT;
    pts.visible = on;
    mu.uM.value = on ? t : -1;
    /* the cut-out goes to grains as the motes appear, and comes back as they settle */
    merU.uGone.value = on ? Math.min(1, t / 0.5) * (1 - sm(3.8, 4.5, t)) : 0;
  });

  return {
    update(s) { for (const h of hooks) h(s); },
    /* a click on the crystal: he goes to motes; a second click while he is motes brings him back at once */
    crystal(clock) {
      if (!pts && !build()) return;
      const t = clock - mAt;
      if (t >= 0 && t < BACK) mAt = clock - BACK;
      else if (t >= MT || t < 0) mAt = clock;
    },
    busy(clock) { return clock - mAt < MT; },
    info() { return parts.concat(pts ? ["motes:" + mn] : []).join(" "); },
  };
}
