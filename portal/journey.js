/* The journey: the spark that leaves the button wakes a swarm of gold. The swarm runs ahead down a path through a
   night wood drawn in faint blue points, and the eye follows it, faster and faster, the gold lighting the trees as
   it passes. In a clearing the swarm turns in a slow whirl and gathers into the crystal, the spark comes to rest as
   its heart, a ring of light runs out through the trees, and the door is open: the contact form.

   Drawn with small shaders of our own on three.js (passed in, so this file imports nothing), then one short light
   chain of our own: a guard against bad pixels, bloom, and a finish of vignette, shoulder and grain.
   Every frame is a function of time (freezeAt shows one moment alone). No textures, no network, nothing stored.

   createJourney(THREE, { canvas, width, height, dpr, origin, freezeAt, allowSoftware, onArrive, onFail })
   returns { start, step, skip, resize, dispose, crystalRect, fadeCrystal, time, arrived, info }. */

export const T_FORM = 5.9;               /* the form begins to show */
const SE = 66;                            /* how far the eye travels down the path */
const T_GATHER = 3.55;                    /* the swarm begins to gather into the crystal */
const T_PULSE = 5.35;                     /* the crystal is whole: its heart lights and a ring runs through the trees */
const TAU = Math.PI * 2, STEP = TAU / 8, HALF = TAU / 16;

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, k) => a + (b - a) * k;
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* the path: it bends gently through the wood and runs straight into the clearing (the same in GLSL below) */
const envAt = (s) => sm(4, 22, s) * (1 - sm(SE - 30, SE - 8, s));
const pathX = (s) => 1.7 * Math.sin(s * 0.075 + 0.4) * envAt(s);
const pathY = (s) => 1.55 + 0.25 * Math.sin(s * 0.11) * envAt(s);

/* the eye's speed: still while the swarm wakes, then quicker and quicker, then a soft stop at the clearing's edge */
const speedShape = (t) => sm(0.35, 2.2, t) * (1 - sm(3.1, 5.25, t));
const DIST = (() => {
  const dt = 1 / 240, n = Math.ceil(6.5 / dt), d = new Float32Array(n + 1);
  for (let i = 1; i <= n; i++) d[i] = d[i - 1] + speedShape((i - 0.5) * dt) * dt;
  const k = SE / d[n];
  for (let i = 0; i <= n; i++) d[i] *= k;
  return { d, dt, n, vmax: k };
})();
export function distAt(t) {
  const x = clamp(t, 0, DIST.n * DIST.dt) / DIST.dt, i = Math.min(DIST.n - 1, Math.floor(x));
  return mix(DIST.d[i], DIST.d[i + 1], x - i);
}
export const speedAt = (t) => DIST.vmax * speedShape(t);
export const S_END = SE;

/* ---------- GLSL ---------- */
const PATH = `
uniform float uSE;
float envAt(float s){ return smoothstep(4.0, 22.0, s) * (1.0 - smoothstep(uSE - 30.0, uSE - 8.0, s)); }
vec3 pathAt(float s){ float e = envAt(s); return vec3(1.7 * sin(s * 0.075 + 0.4) * e, 1.55 + 0.25 * sin(s * 0.11) * e, -s); }
vec3 flow(vec3 p, float t){
  return 0.5 * vec3(sin(p.y * 1.7 + t * 1.1) + sin(p.z * 1.3 - t * 0.7),
                    sin(p.z * 1.5 + t * 0.9) + sin(p.x * 1.1 + t * 0.6),
                    sin(p.x * 1.6 - t * 0.8) + sin(p.y * 1.2 + t * 1.3));
}`;

/* the wood, in points: trunks, leaves, the floor and ferns, lit by the moon, the swarm and the crystal */
const WOOD_VS = `
attribute vec3 aData;
uniform float uTime, uScale, uSize, uGain, uPxCap, uReveal, uGlow, uPulseR, uPulseA, uSwarmK;
uniform vec3 uSwarm, uHeart, uTrunk, uLeaf, uGround, uFern, uMoon, uGold;
uniform vec3 uShaftB[2]; uniform vec3 uShaftU; uniform vec3 uShaftR[2];
varying vec3 vCol;
void main(){
  float kind = aData.x, rnd = aData.y, hn = aData.z;
  vec3 p = position;
  float isLeaf = step(0.5, kind) * step(kind, 1.5);
  float isFern = step(2.5, kind);
  float sway = isLeaf * hn + (1.0 - isLeaf) * step(kind, 0.5) * hn * hn * 0.4 + isFern * 0.15;
  p.x += sin(uTime * 0.42 + p.y * 0.17 + p.z * 0.11) * 0.16 * sway;
  p.z += cos(uTime * 0.37 + p.x * 0.13) * 0.11 * sway;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float depth = max(-mv.z, 0.1);
  gl_Position = projectionMatrix * mv;

  vec3 c = mix(uTrunk, uLeaf, isLeaf);
  c = mix(c, uGround, step(1.5, kind) * step(kind, 2.5));
  c = mix(c, uFern, isFern);
  c *= 0.55 + 0.9 * rnd * rnd;
  c += uMoon * 0.10 * smoothstep(0.55, 1.1, hn) * isLeaf;
  float shaft = 0.0;
  for (int i = 0; i < 2; i++) {
    vec3 rel = position - uShaftB[i];
    float t = dot(rel, uShaftU);
    vec3 perp = rel - uShaftU * t;
    float k = clamp(t / 20.0, 0.0, 1.0);
    float r = mix(uShaftR[i].x, uShaftR[i].y, k);
    shaft += (1.0 - smoothstep(r * 0.15, r, length(perp))) * step(-0.4, t) * (1.0 - k * 0.7) * uShaftR[i].z;
  }
  c += uMoon * shaft * 0.2;
  /* warm light thrown by the passing swarm, by the crystal, and the ring that runs out from it */
  float ground = mix(1.0, 0.35, step(1.5, kind) * step(kind, 2.5));
  float ds = distance(position, uSwarm);
  c += uGold * uSwarmK * 0.5 / (1.0 + ds * ds * 0.35);
  float dh = distance(position, uHeart);
  c += uGold * uGlow * 0.22 * ground / (1.0 + dh * dh * 0.08);
  float dr = distance(position.xz, uHeart.xz) - uPulseR;
  c += uGold * uPulseA * exp(-dr * dr * 0.3) * 1.1 * ground;

  float near = 0.15 + 0.85 * smoothstep(1.2, 7.0, depth);
  float fog = exp(-max(depth - 9.0, 0.0) * 0.045);
  float tw = 0.82 + 0.18 * sin(uTime * (0.4 + rnd * 1.3) + rnd * 60.0);
  float px = uSize * (0.6 + 0.9 * fract(rnd * 7.7)) * uScale / depth;
  float sub = clamp(px, 0.0, 1.0);
  gl_PointSize = clamp(px, 1.0, uPxCap);
  vCol = c * uGain * uReveal * near * fog * tw * sub * sub * (uPxCap * 0.35 + 0.65 * min(px, uPxCap)) / max(px, 1.0);
  if (!(dot(vCol, vCol) < 100.0)) vCol = vec3(0.0);
}`;
const WOOD_FS = `
varying vec3 vCol;
void main(){
  vec2 q = gl_PointCoord - 0.5;
  float r2 = dot(q, q) * 4.0;
  if (r2 > 1.0) discard;
  gl_FragColor = vec4(vCol * (1.0 - r2), 1.0);
}`;

/* the swarm: every mote's place is a function of time. Born from the spark, it runs ahead as a twisting rope
   down the path, whirls round the clearing's centre, and settles on the crystal's edges */
const SWARM_VS = `
attribute vec4 aR;        /* four randoms of its own */
attribute vec4 aForm;     /* its place on the crystal; w: 0 shell, 1 lattice, 2 ring, 3 node or heart */
uniform float uT, uScale, uSize, uIntensity, uLead, uLen, uTG, uCScale, uDim, uFade, uPulseA, uWeave, uRun;
uniform vec3 uSpark, uC;
uniform mat3 uRot, uRotH;
uniform vec3 uAmber, uGold, uGoldHi;
${PATH}
varying vec3 vCol;
void main(){
  float r0 = aR.x, r1 = aR.y, r2 = aR.z, r3 = aR.w;
  float age = uT - (0.03 + r0 * 0.62);
  if (age < 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vCol = vec3(0.0); return; }
  float z = r1 * 2.0 - 1.0, a0 = r2 * 6.2832, rz = sqrt(1.0 - z * z);
  vec3 dir = vec3(rz * cos(a0), z, rz * sin(a0));
  /* the burst out of the spark */
  vec3 P = uSpark + dir * (0.04 + 0.3 * r3 * r3) * (1.0 - exp(-age * 3.5)) + flow(dir * 3.0, uT * 2.0) * 0.05 * age;
  /* the rope of gold that runs ahead down the path */
  float along = r1 - 0.5;
  float s = uLead + along * uLen;
  vec3 c = pathAt(s);
  vec3 tg = normalize(pathAt(s + 0.5) - pathAt(s - 0.5));
  vec3 rt = normalize(cross(tg, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(rt, tg);
  /* the rope weaves from side to side as it runs, so the eye sees it flow rather than end-on */
  float wave = s * 0.42 - uT * 2.4;
  c += rt * sin(wave) * (0.6 + 1.3 * uWeave) + up * (0.45 * sin(wave * 1.3 + 1.1) - 0.4);
  float th = r2 * 6.2832 + along * 7.0 - uT * 2.6;
  float rad = (0.08 + 0.6 * pow(r3, 1.7)) * (0.75 + 0.25 * sin(uT * 1.7 + r0 * 20.0)) * (0.6 + 1.4 * (0.5 - along));
  vec3 Ps = c + rt * cos(th) * rad + up * sin(th) * rad * 0.75 + flow(c * 0.7 + dir, uT) * 0.18;
  float wS = smoothstep(0.1, 1.1 + r3 * 0.4, age);
  P = mix(P, Ps, wS);
  /* the gathering: a whirl round the crystal's axis, then its form */
  float g0 = uTG + r0 * 0.75;
  float wV = smoothstep(g0, g0 + 0.75, uT);
  if (wV > 0.0) {
    float k = smoothstep(g0, g0 + 1.3, uT);
    float an = r2 * 6.2832 + (uT - g0) * (2.2 + 1.6 * r3) + r1 * 3.0;
    float rv = mix(1.0 + 1.2 * r3, 0.5, k) * uCScale;
    vec3 Pv = uC + vec3(cos(an) * rv, (r1 - 0.5) * mix(2.4, 1.4, k) * uCScale, sin(an) * rv);
    P = mix(P, Pv, wV);
    float wF = smoothstep(g0 + 0.4, g0 + 1.2, uT);
    vec3 Pf = uC + (aForm.w > 1.5 && aForm.w < 2.5 ? uRotH : uRot) * aForm.xyz * uCScale;
    Pf += flow(aForm.xyz * 4.0 + r0, uT * 1.5) * 0.012 * uCScale;
    P = mix(P, Pf, wF);
  }
  /* when the crystal on the page takes its place, the motes drift apart and fade */
  P += dir * uFade * (0.3 + 0.9 * r3) * uCScale * 0.35;

  vec4 mv = modelViewMatrix * vec4(P, 1.0);
  float depth = max(-mv.z, 0.1);
  gl_Position = projectionMatrix * mv;
  vec3 col = mix(uAmber, uGold, smoothstep(0.0, 0.7, r0));
  col = mix(col, uGoldHi, smoothstep(0.82, 1.0, r3) * 0.8 + step(0.5, aForm.w) * step(aForm.w, 1.5) * 0.35);
  float inten = uIntensity * (0.55 + 0.9 * fract(r0 * 7.31));
  float formed = smoothstep(g0 + 0.9, g0 + 1.3, uT);
  float node = step(2.5, aForm.w);
  inten *= mix(uRun, (1.0 + node * 1.5) * uDim * (1.0 + 0.9 * uPulseA), formed);
  inten *= mix(0.35, 1.0, smoothstep(0.0, 0.9, age));          /* born faint in the spark's glare, so the burst never clips */
  inten *= 1.0 - uFade;
  float px = uSize * (0.55 + 0.9 * fract(r0 * 3.7)) * mix(1.0, 0.75, formed) * uScale / depth;
  float sub = clamp(px, 0.0, 1.0);
  gl_PointSize = clamp(px, 1.0, 36.0);
  vCol = col * inten * sub * sub * smoothstep(0.7, 2.4, depth);
  if (!(dot(vCol, vCol) < 100.0)) vCol = vec3(0.0);
}`;
const SWARM_FS = `
varying vec3 vCol;
void main(){
  vec2 q = gl_PointCoord - 0.5;
  float r2 = dot(q, q) * 4.0;
  if (r2 > 1.0) discard;
  gl_FragColor = vec4(vCol * exp(-r2 * 3.2), 1.0);
}`;

/* the spark: a hot core and a soft halo, drawn as one point */
const SPARK_VS = `
uniform float uScale, uSize, uA;
varying float vA;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float depth = max(-mv.z, 0.1);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(uSize * uScale / depth, 2.0, 180.0);
  vA = uA;
}`;
const SPARK_FS = `
uniform vec3 uGold; uniform float uTime;
varying float vA;
void main(){
  vec2 q = gl_PointCoord - 0.5;
  float r = length(q) * 2.0;
  if (r > 1.0) discard;
  float ang = atan(q.y, q.x);
  float rays = 0.6 + 0.4 * sin(ang * 4.0 + uTime * 2.0) * sin(ang * 6.0 - uTime * 1.3);
  vec3 c = vec3(1.0, 0.95, 0.85) * exp(-r * r * 60.0) * 2.2 + uGold * exp(-r * r * 9.0) * 0.9 * rays + uGold * (1.0 - r) * (1.0 - r) * 0.12;
  gl_FragColor = vec4(c * vA, 1.0);
}`;

/* dust in the air between the trees, for depth */
const DUST_VS = `
attribute vec4 aD;
uniform float uTime, uScale, uReveal;
uniform vec3 uGold;
varying vec3 vCol;
void main(){
  vec3 p = position + vec3(sin(uTime * 0.4 + aD.x * 40.0), 0.5 * cos(uTime * 0.3 + aD.y * 30.0), sin(uTime * 0.35 + aD.z * 50.0)) * 0.12;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float depth = max(-mv.z, 0.1);
  gl_Position = projectionMatrix * mv;
  float px = (0.012 + 0.02 * aD.z) * uScale / depth;
  float sub = clamp(px, 0.0, 1.0);
  gl_PointSize = clamp(px, 1.0, 6.0);
  vec3 c = mix(vec3(0.3, 0.45, 0.85), uGold, step(0.88, aD.w));
  float tw = 0.6 + 0.4 * sin(uTime * (1.0 + aD.w * 3.0) + aD.x * 50.0);
  vCol = c * (0.05 + 0.1 * aD.y) * tw * sub * sub * uReveal * smoothstep(0.4, 2.0, depth) * exp(-max(depth - 10.0, 0.0) * 0.06);
}`;

/* the night: deep blue, a band of mist low down and the moon's glow high on the left (screen space, as the wood's) */
const SKY_VS = `varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.99999, 1.0); }`;
const SKY_FS = `
varying vec2 vUv;
uniform vec3 uLow, uHigh, uMist, uMoon;
uniform float uAspect, uReveal;
void main(){
  vec3 c = mix(uLow, uHigh, smoothstep(0.05, 0.95, vUv.y));
  c += uMist * exp(-pow((vUv.y - 0.46) / 0.2, 2.0)) * 0.4;
  vec2 m = (vUv - vec2(0.2, 0.98)) * vec2(uAspect, 1.0);
  float d = length(m);
  c += uMoon * (0.05 * exp(-d * 4.0) + 0.018 * exp(-d * 1.2));
  gl_FragColor = vec4(c * (0.35 + 0.65 * uReveal), 1.0);
}`;

const MIST_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const MIST_FS = `
varying vec2 vUv;
uniform float uTime, uAmp, uSeed;
uniform vec3 uColor;
float h2(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * n2(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
void main(){
  vec2 p = vUv * vec2(7.0, 1.6) + vec2(uSeed + uTime * 0.025, uSeed * 0.3);
  float n = fbm(p + fbm(p * 0.6 + vec2(uTime * 0.012, 0.0)) * 1.4);
  float vert = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.6) * smoothstep(0.0, 0.4, vUv.y);
  float edge = smoothstep(0.0, 0.22, vUv.x) * (1.0 - smoothstep(0.78, 1.0, vUv.x));
  gl_FragColor = vec4(uColor * smoothstep(0.32, 0.82, n) * vert * edge * uAmp, 1.0);
}`;

const SHAFT_VS = `
varying vec3 vN; varying vec3 vV; varying float vY;
void main(){
  vN = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vV = normalize(-mv.xyz);
  vY = uv.y;
  gl_Position = projectionMatrix * mv;
}`;
const SHAFT_FS = `
varying vec3 vN; varying vec3 vV; varying float vY;
uniform vec3 uColor; uniform float uAmp, uTime, uSeed;
void main(){
  float a = pow(clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 2.2);
  float along = smoothstep(0.0, 0.1, vY) * (1.0 - smoothstep(0.45, 0.95, vY));
  float dust = 0.78 + 0.22 * sin(vY * 38.0 - uTime * 0.5 + uSeed) * sin(vY * 13.0 + uTime * 0.23 + uSeed * 2.0);
  gl_FragColor = vec4(uColor * a * along * dust * uAmp, 1.0);
}`;

/* ---------- the light chain ---------- */
export const QUAD_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
/* The guard (the bowl's lesson): a NaN/Inf pixel, or a tiny hot sparkle in a half-float target, is spread by the
   bloom's chain into a flashing white square. Bad pixels become black; bright ones roll off softly above K. */
export const GUARD = `
vec3 guard(vec3 c){
  #if __VERSION__ >= 300
  if (any(isnan(c)) || any(isinf(c))) return vec3(0.0);
  #endif
  if (!(c.r < 1e4 && c.g < 1e4 && c.b < 1e4 && c.r > -1e4 && c.g > -1e4 && c.b > -1e4)) return vec3(0.0);
  c = max(c, 0.0);
  const float K = 2.5;
  float m = max(c.r, max(c.g, c.b));
  if (m > K) { float e = m - K; c *= (K + e / (1.0 + e / K)) / m; }
  return c;
}`;
export const PRE_FS = `
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThr;
varying vec2 vUv;
${GUARD}
vec3 bright(vec2 uv){
  vec3 c = guard(texture2D(tSrc, uv).rgb);
  float l = max(c.r, max(c.g, c.b));
  float k = clamp(l - uThr * 0.5, 0.0, uThr);
  k = k * k / (2.0 * uThr + 1e-4);
  return c * max(k, l - uThr) / max(l, 1e-4);
}
void main(){
  vec2 o = uTexel * 0.5;
  vec3 c = bright(vUv + vec2(-o.x, -o.y)) + bright(vUv + vec2(o.x, -o.y)) + bright(vUv + vec2(-o.x, o.y)) + bright(vUv + vec2(o.x, o.y));
  gl_FragColor = vec4(c * 0.25, 1.0);
}`;
export const DOWN_FS = `
uniform sampler2D tSrc; uniform vec2 uTexel;
varying vec2 vUv;
void main(){
  vec2 o = uTexel;
  vec3 c = texture2D(tSrc, vUv).rgb * 4.0;
  c += texture2D(tSrc, vUv + vec2(-o.x, -o.y)).rgb + texture2D(tSrc, vUv + vec2(o.x, -o.y)).rgb;
  c += texture2D(tSrc, vUv + vec2(-o.x, o.y)).rgb + texture2D(tSrc, vUv + vec2(o.x, o.y)).rgb;
  gl_FragColor = vec4(c / 8.0, 1.0);
}`;
export const UP_FS = `
uniform sampler2D tSrc; uniform vec2 uTexel;
varying vec2 vUv;
void main(){
  vec2 o = uTexel;
  vec3 c = texture2D(tSrc, vUv + vec2(-o.x * 2.0, 0.0)).rgb + texture2D(tSrc, vUv + vec2(o.x * 2.0, 0.0)).rgb;
  c += texture2D(tSrc, vUv + vec2(0.0, -o.y * 2.0)).rgb + texture2D(tSrc, vUv + vec2(0.0, o.y * 2.0)).rgb;
  c += (texture2D(tSrc, vUv + vec2(-o.x, o.y)).rgb + texture2D(tSrc, vUv + vec2(o.x, o.y)).rgb
      + texture2D(tSrc, vUv + vec2(-o.x, -o.y)).rgb + texture2D(tSrc, vUv + vec2(o.x, -o.y)).rgb) * 2.0;
  gl_FragColor = vec4(c / 12.0, 1.0);
}`;
export const FINISH_FS = `
uniform sampler2D tScene, tBloom; uniform float uBloom, uTime; uniform vec2 uRes;
varying vec2 vUv;
${GUARD}
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 toSRGB(vec3 c){ c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main(){
  vec3 c = guard(texture2D(tScene, vUv).rgb);
  if (uBloom > 0.0) c += guard(texture2D(tBloom, vUv).rgb) * uBloom;
  vec2 q = vUv - 0.5; q.x *= uRes.x / uRes.y;
  c *= mix(0.5, 1.0, 1.0 - smoothstep(0.2, 1.05, length(q)));
  vec3 x = max(c - 0.62, 0.0);
  c = min(c, vec3(0.62)) + 0.38 * (1.0 - exp(-x / 0.38));
  vec3 o = toSRGB(c);
  o += (hash(vUv * uRes + fract(uTime * 7.13) * 91.0) - 0.5) * 0.0035;
  gl_FragColor = vec4(max(o, 0.0), 1.0);
}`;

/* ---------- the crystal: the same form as the one on the home page ---------- */
function crystalForm(V3) {
  const V = [], shell = [], lat = [], halo = [];
  const vert = (x, y, z) => V.push(new V3(x, y, z)) - 1;
  const ring = (y, r, ph) => { const s = V.length; for (let k = 0; k < 8; k++) vert(r * Math.cos(ph + k * STEP), y, r * Math.sin(ph + k * STEP)); return s; };
  const loop = (set, s, w) => { for (let k = 0; k < 8; k++) set.push([s + k, s + (k + 1) % 8, w]); };
  const fan = (a, s) => { for (let k = 0; k < 8; k++) shell.push([a, s + k, 1]); };
  const band = (a, b) => { for (let k = 0; k < 8; k++) { shell.push([a + k, b + k, 1]); shell.push([a + (k + 1) % 8, b + k, 1]); } };
  const top = vert(0, 1.2, 0), r1 = ring(0.74, 0.5, 0), r2 = ring(0.22, 0.95, HALF), r3 = ring(-0.22, 0.95, 0), r4 = ring(-0.74, 0.5, HALF), bot = vert(0, -1.2, 0);
  [r1, r2, r3, r4].forEach((r) => loop(shell, r, 1));
  fan(top, r1); fan(bot, r4); band(r1, r2); band(r3, r2); band(r3, r4);
  const la = ring(0.37, 0.44, HALF), lb = ring(-0.37, 0.44, 0), ln = vert(0, 0.74, 0), lh = vert(0, 0, 0), ls = vert(0, -0.74, 0);
  for (let k = 0; k < 8; k++) {
    lat.push([la + k, lb + k, 0.8], [la + k, lb + (k + 1) % 8, 0.8], [ln, la + k, 0.7], [ls, lb + k, 0.7]);
    lat.push([lh, la + k, 0.42], [lh, lb + k, 0.42], [la + k, r2 + k, 0.4], [lb + k, r3 + k, 0.4]);
  }
  lat.push([top, ln, 0.7], [bot, ls, 0.7]);
  const nLat = V.length;
  const hs = ring(0, 1.5, HALF);
  loop(halo, hs, 0.8);
  return { V, shell, lat, halo, nLat };
}

/* every mote's place on the crystal: most along its edges (by length and weight), a few on its nodes and heart */
export function formTargets(N, V3, R) {
  const f = crystalForm(V3), out = new Float32Array(N * 4);
  const edges = [];
  let total = 0;
  for (const [set, g] of [[f.shell, 0], [f.lat, 1], [f.halo, 2]]) for (const [a, b, w] of set) {
    total += f.V[a].distanceTo(f.V[b]) * w * (g === 1 ? 0.75 : 1);
    edges.push({ a: f.V[a], b: f.V[b], g, acc: total });
  }
  const nodes = f.V.slice(0, f.nLat);
  for (let i = 0; i < N; i++) {
    const u = R();
    let x, y, z, g;
    if (u < 0.08) {                                     /* the nodes */
      const v = nodes[Math.floor(R() * nodes.length)], j = 0.035;
      x = v.x + (R() - 0.5) * j; y = v.y + (R() - 0.5) * j; z = v.z + (R() - 0.5) * j; g = 3;
    } else if (u < 0.115) {                             /* the heart */
      const r = 0.11 * Math.cbrt(R()), th = R() * TAU, ph = Math.acos(2 * R() - 1);
      x = r * Math.sin(ph) * Math.cos(th); y = r * Math.cos(ph); z = r * Math.sin(ph) * Math.sin(th); g = 3;
    } else {                                            /* the edges */
      const k = R() * total;
      let lo = 0, hi = edges.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (edges[m].acc < k) lo = m + 1; else hi = m; }
      const e = edges[lo], s = R(), j = e.g === 1 ? 0.008 : 0.014;
      x = mix(e.a.x, e.b.x, s) + (R() - 0.5) * j; y = mix(e.a.y, e.b.y, s) + (R() - 0.5) * j; z = mix(e.a.z, e.b.z, s) + (R() - 0.5) * j;
      g = e.g;
    }
    out[i * 4] = x; out[i * 4 + 1] = y; out[i * 4 + 2] = z; out[i * 4 + 3] = g;
  }
  return out;
}

/* ---------- the wood ---------- */
const CLEAR_Z = -(SE + 10), CLEAR_R = 8.6;
function buildWood(budget, R) {
  const pos = [], dat = [];
  const push = (x, y, z, kind, hn) => { pos.push(x, y, z); dat.push(kind, R(), hn); };
  const trees = [];
  const free = (x, z) => {
    if (z > 7 || z < CLEAR_Z - 46) return false;
    if (Math.hypot(x, z - CLEAR_Z) < CLEAR_R + (z < CLEAR_Z ? 1.5 : 0)) return false;
    const s = -z;
    if (s > -6 && s < SE + 2 && Math.abs(x - pathX(Math.max(0, s))) < 2.3) return false;
    return true;
  };
  for (let tries = 0; trees.length < 170 && tries < 12000; tries++) {
    const z = mix(8, CLEAR_Z - 44, R()), side = R() < 0.5 ? -1 : 1, s = clamp(-z, 0, SE);
    const x = pathX(s) + side * (2.3 + Math.pow(R(), 1.35) * 30);
    if (!free(x, z)) continue;
    let ok = true;
    for (const t of trees) { const dx = t.x - x, dz = t.z - z; if (dx * dx + dz * dz < 5.5) { ok = false; break; } }
    if (!ok) continue;
    const big = R(), edge = Math.abs(Math.hypot(x, z - CLEAR_Z) - CLEAR_R) < 3;
    trees.push({ x, z, h: 8 + R() * 8, r0: 0.2 + big * big * 0.45 + (edge ? 0.2 : 0), lx: (R() - 0.5) * 0.5, lz: (R() - 0.5) * 0.5, ph: R() * TAU });
  }
  /* trees near the path and around the clearing get more of the points: they are seen closest */
  let wsum = 0;
  for (const t of trees) {
    const d = Math.min(Math.abs(t.x - pathX(clamp(-t.z, 0, SE))), Math.abs(Math.hypot(t.x, t.z - CLEAR_Z) - CLEAR_R) + 1);
    t.w = t.h * (0.6 + t.r0) / (0.6 + d / 6); wsum += t.w;
  }
  const treeBudget = budget * 0.8;
  for (const t of trees) {
    const n = Math.round(treeBudget * t.w / wsum), H = t.h, TH = H * 0.45, r0 = t.r0;
    const lean = (y) => { const k = (y / H) * (y / H) * H * 0.18; return [t.lx * k, t.lz * k]; };
    const nT = Math.round(n * 0.5);
    for (let i = 0; i < nT; i++) {
      const y = TH * Math.pow(R(), 0.8), ridges = 9 + Math.floor(t.ph * 1.5);
      const th = R() < 0.6 ? ((Math.floor(R() * ridges) + (R() - 0.5) * 0.22) / ridges) * TAU + Math.sin(y * 0.7 + t.ph) * 0.12 : R() * TAU;
      const flare = 1 + 1.7 * Math.exp(-y * 2.4) * (0.55 + 0.45 * Math.abs(Math.sin(th * 2.5 + t.ph)));
      const rr = r0 * flare * (1 - 0.42 * (y / TH)) * (1 + 0.05 * Math.sin(th * 11 + y * 0.6));
      const [lx, lz] = lean(y);
      push(t.x + Math.cos(th) * rr + lx, y, t.z + Math.sin(th) * rr + lz, 0, y / H);
    }
    const [tlx, tlz] = lean(TH);
    const clumps = [[t.x + tlx, TH + H * 0.22, t.z + tlz, H * 0.22]];
    for (let b = 0; b < 3; b++) {
      const phi = t.ph + b * 2.1, L = H * 0.25, y0 = TH * (0.7 + R() * 0.3);
      clumps.push([t.x + tlx + Math.cos(phi) * L * 0.7, y0 + L * 0.6, t.z + tlz + Math.sin(phi) * L * 0.7, H * (0.13 + R() * 0.07)]);
    }
    const nC = n - nT;
    for (let placed = 0, tries = 0; placed < nC && tries < nC * 6; tries++) {
      const c = clumps[Math.floor(R() * clumps.length)];
      const x = R() * 2 - 1, y = R() * 2 - 1, z = R() * 2 - 1;
      const l = Math.hypot(x, y, z); if (l < 1e-3 || l > 1) continue;
      const rad = c[3] * (0.62 + 0.38 * Math.cbrt(R())) / l;
      const px = c[0] + x * rad, py = c[1] + y * rad * 0.72, pz = c[2] + z * rad;
      if (Math.sin(px * 2.1 + t.ph) * Math.sin(py * 1.7) * Math.sin(pz * 1.9 + 1.3) > 0.25) continue;   /* lace: the sky shows through */
      push(px, py, pz, 1, py / H);
      placed++;
    }
  }
  /* the floor: leaf litter, and ferns along the path and round the clearing */
  const nG = Math.round(budget * 0.14);
  for (let i = 0; i < nG; i++) {
    const z = mix(8, CLEAR_Z - 30, Math.pow(R(), 0.9)), s = clamp(-z, 0, SE);
    const x = pathX(s) + (R() - 0.5) * 2 * (0.5 + Math.pow(R(), 0.7) * 26);
    push(x, 0.02 + 0.12 * R() * R(), z, 2, 0);
  }
  const nF = Math.round(budget * 0.06), per = 42;
  for (let c = 0; c < nF / per; c++) {
    const z = mix(6, CLEAR_Z - 8, R()), s = clamp(-z, 0, SE), side = R() < 0.5 ? -1 : 1;
    let cx = pathX(s) + side * (2.0 + R() * 5), cz = z;
    if (z < CLEAR_Z + CLEAR_R + 2) { const a = R() * TAU, r = CLEAR_R - 0.5 + R() * 2.5; cx = Math.cos(a) * r; cz = CLEAR_Z + Math.sin(a) * r; }
    const size = 0.45 + R() * 0.55;
    for (let f = 0; f < 6; f++) {
      const phi = R() * TAU, L = size * (0.7 + R() * 0.5);
      for (let i = 0; i < per / 6; i++) {
        const s2 = R(), w = (R() < 0.5 ? -1 : 1) * (1 - s2) * 0.12 * L * R();
        const hx = Math.cos(phi) * L * s2 - Math.sin(phi) * w, hz = Math.sin(phi) * L * s2 + Math.cos(phi) * w;
        push(cx + hx, L * 1.25 * s2 * (1 - s2) + 0.02, cz + hz, 3, L * 1.25 * s2 * (1 - s2));
      }
    }
  }
  return { pos, dat };
}

/* ---------- the component ---------- */
export function createJourney(THREE, o) {
  const V3 = THREE.Vector3;
  let W = o.width, H = o.height;
  /* Ask for a real GPU first; if the browser says no (some report a caveat on real hardware), take what it offers. */
  const make = (strict) => new THREE.WebGLRenderer({
    canvas: o.canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "high-performance",
    failIfMajorPerformanceCaveat: strict,
  });
  let renderer = o.renderer, soft = false;
  if (!renderer) { try { renderer = make(!o.allowSoftware); } catch (e) { renderer = make(false); soft = true; } }
  renderer.setClearColor(0x000000, 1);
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.autoClear = false;
  let broken = false;
  if (renderer.debug) renderer.debug.onShaderError = () => { broken = true; };

  /* quality: render targets that hold light above white, and the size of the screen; never core counts or memory
     (privacy browsers fake them). The frame-rate check below steps sharpness, then bloom, down if frames run long. */
  const ext = renderer.extensions, gl2 = renderer.capabilities.isWebGL2;
  const halfRT = gl2 && (ext.has("EXT_color_buffer_float") || ext.has("EXT_color_buffer_half_float"));
  const small = Math.min(W, H) < 620;
  const tier = soft ? { name: "basic", motes: 6144, wood: 22000, dust: 600, levels: 0, dprMax: 1 }
    : !small && halfRT ? { name: "high", motes: 36864, wood: 96000, dust: 2600, levels: 5, dprMax: 1.5 }
    : halfRT ? { name: "mid", motes: 20480, wood: 56000, dust: 1600, levels: 5, dprMax: 1.5 }
    : { name: "low", motes: 12288, wood: 36000, dust: 1000, levels: 4, dprMax: 1.25 };
  const DPR_STEPS = [0.6, 0.75, 1, 1.25, 1.5];
  let dpr = Math.min(o.dpr || 1, tier.dprMax);
  dpr = DPR_STEPS.filter((s) => s <= dpr + 1e-3).pop() || 0.6;
  let bloomOn = tier.levels > 0;

  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(55, W / H, 0.05, 200);
  const col = (h) => new THREE.Color(h);
  const R = rng(20261209);
  const put = (obj) => { obj.frustumCulled = false; scene.add(obj); return obj; };
  const glow = (vs, fs, uniforms, extra) => new THREE.ShaderMaterial(Object.assign({
    vertexShader: vs, fragmentShader: fs, uniforms, blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false,
  }, extra || {}));
  const uTime = { value: 0 }, uScale = { value: 800 }, uGold = { value: col(0xe8be68) }, uSE = { value: SE };
  const uReveal = { value: 0 }, uC = { value: new V3() }, uPulseA = { value: 0 };

  /* the night */
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VS, fragmentShader: SKY_FS, depthTest: false, depthWrite: false,
    uniforms: { uLow: { value: col(0x05070f) }, uHigh: { value: col(0x0b1230) }, uMist: { value: col(0x16244e) }, uMoon: { value: col(0x9fb4e8) }, uAspect: { value: 1 }, uReveal },
  });
  put(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), skyMat)).renderOrder = -10;

  /* shafts of moonlight: one over the clearing, one over the path */
  const SHAFT_U = new V3(-0.34, 1, -0.22).normalize();
  const shaftDefs = [
    { b: new V3(-1.5, 0, CLEAR_Z + 0.5), rb: 2.0, rt: 0.8, a: 1.0 },
    { b: new V3(pathX(30) + 3.5, 0, -30), rb: 1.2, rt: 0.5, a: 0.55 },
  ];
  shaftDefs.forEach((s, i) => {
    const m = put(new THREE.Mesh(new THREE.CylinderGeometry(s.rt, s.rb, 20, 32, 1, true),
      glow(SHAFT_VS, SHAFT_FS, { uColor: { value: col(0x8ea6e0) }, uAmp: { value: 0.05 * s.a }, uTime, uSeed: { value: i * 2.7 } }, { side: THREE.DoubleSide })));
    m.position.copy(s.b).addScaledVector(SHAFT_U, 10);
    m.quaternion.setFromUnitVectors(new V3(0, 1, 0), SHAFT_U);
    m.renderOrder = 3;
  });

  /* the wood */
  const wood = buildWood(tier.wood, R);
  const wg = new THREE.BufferGeometry();
  wg.setAttribute("position", new THREE.Float32BufferAttribute(wood.pos, 3));
  wg.setAttribute("aData", new THREE.Float32BufferAttribute(wood.dat, 3));
  const woodU = {
    uTime, uScale, uPxCap: { value: 3 }, uSize: { value: 0.023 }, uGain: { value: 3.0 }, uReveal, uGlow: { value: 0 },
    uPulseR: { value: 0 }, uPulseA, uSwarm: { value: new V3() }, uSwarmK: { value: 0 }, uHeart: uC,
    uTrunk: { value: col(0x2c3f86) }, uLeaf: { value: col(0x34338a) }, uGround: { value: col(0x1f2c62) },
    uFern: { value: col(0x2a4382) }, uMoon: { value: col(0x9fb4e8) }, uGold,
    uShaftB: { value: shaftDefs.map((s) => s.b) }, uShaftU: { value: SHAFT_U },
    uShaftR: { value: shaftDefs.map((s) => new V3(s.rb, s.rt, s.a)) },
  };
  put(new THREE.Points(wg, glow(WOOD_VS, WOOD_FS, woodU))).renderOrder = 1;

  /* mist, in layers across the path; each fades as the eye comes near, so none is ever flown through */
  const mists = [[-6, 30, 4.2, 0.07], [-24, 40, 5, 0.08], [-44, 44, 5.5, 0.08], [CLEAR_Z - 9, 60, 7, 0.12], [CLEAR_Z - 26, 90, 9, 0.15]].map(([z, w, h, a], i) => {
    const m = put(new THREE.Mesh(new THREE.PlaneGeometry(w, h), glow(MIST_VS, MIST_FS, { uTime, uAmp: { value: a }, uSeed: { value: i * 13.7 }, uColor: { value: col(0x3a4f8e) } })));
    m.position.set(pathX(clamp(-z, 0, SE)), h / 2 - 1.0, z);
    m.renderOrder = 2;
    m.userData.amp = a;
    return m;
  });

  /* dust in the air */
  {
    const pos = [], d = [];
    for (let i = 0; i < tier.dust; i++) {
      const z = mix(6, CLEAR_Z - 12, R()), s = clamp(-z, 0, SE);
      pos.push(pathX(s) + (R() - 0.5) * 18, 0.2 + R() * R() * 6, z);
      d.push(R(), R(), R(), R());
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("aD", new THREE.Float32BufferAttribute(d, 4));
    put(new THREE.Points(g, glow(DUST_VS, WOOD_FS, { uTime, uScale, uReveal, uGold }))).renderOrder = 4;
  }

  /* the swarm */
  const N = tier.motes;
  const sg = new THREE.BufferGeometry();
  const aR = new Float32Array(N * 4);
  for (let i = 0; i < N * 4; i++) aR[i] = R();
  sg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  sg.setAttribute("aR", new THREE.BufferAttribute(aR, 4));
  sg.setAttribute("aForm", new THREE.BufferAttribute(formTargets(N, V3, R), 4));
  const swarmU = {
    uT: { value: 0 }, uScale, uSize: { value: 0.022 }, uIntensity: { value: 0.16 * Math.sqrt(65536 / N) }, uSE,
    uLead: { value: 0 }, uLen: { value: 1 }, uWeave: { value: 0 }, uRun: { value: 0.5 }, uTG: { value: T_GATHER }, uCScale: { value: 2 }, uDim: { value: 1 }, uFade: { value: 0 },
    uPulseA, uSpark: { value: new V3() }, uC, uRot: { value: new THREE.Matrix3() }, uRotH: { value: new THREE.Matrix3() },
    uAmber: { value: col(0xc98a3a) }, uGold, uGoldHi: { value: col(0xf7dfae) },
  };
  put(new THREE.Points(sg, glow(SWARM_VS, SWARM_FS, swarmU))).renderOrder = 6;

  /* the spark */
  const sparkU = { uScale, uSize: { value: 0.5 }, uA: { value: 1 }, uGold, uTime };
  const sparkG = new THREE.BufferGeometry();
  sparkG.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3), 3));
  const spark = put(new THREE.Points(sparkG, glow(SPARK_VS, SPARK_FS, sparkU)));
  spark.renderOrder = 7;

  /* ---------- the light chain: scene → guard and bright pass → bloom down and up → finish ---------- */
  const post = new THREE.Scene(), postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false; post.add(quad);
  const pass = (fs, uniforms, extra) => new THREE.ShaderMaterial(Object.assign({ vertexShader: QUAD_VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false }, extra || {}));
  const preMat = pass(PRE_FS, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThr: { value: 0.2 } });
  const downMat = pass(DOWN_FS, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
  const upMat = pass(UP_FS, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });
  const finMat = pass(FINISH_FS, { tScene: { value: null }, tBloom: { value: null }, uBloom: { value: 0.8 }, uTime, uRes: { value: new THREE.Vector2(1, 1) } });
  /* no MSAA: multisampled half-float targets feed the bloom garbage on some GPUs; resolution does the smoothing */
  const rtOpts = { type: halfRT ? THREE.HalfFloatType : THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false };
  const rtScene = new THREE.WebGLRenderTarget(1, 1, rtOpts);
  const mips = [];
  for (let i = 0; i < Math.max(tier.levels, 1); i++) mips.push(new THREE.WebGLRenderTarget(1, 1, rtOpts));
  function draw(mat, target, clear) {
    quad.material = mat;
    renderer.setRenderTarget(target);
    if (clear) renderer.clear();
    renderer.render(post, postCam);
  }
  function renderAll() {
    renderer.setRenderTarget(rtScene);
    renderer.clear();
    renderer.render(scene, cam);
    const n = tier.levels;
    if (bloomOn && n) {
      preMat.uniforms.tSrc.value = rtScene.texture;
      preMat.uniforms.uTexel.value.set(1 / rtScene.width, 1 / rtScene.height);
      draw(preMat, mips[0]);
      for (let i = 1; i < n; i++) {
        downMat.uniforms.tSrc.value = mips[i - 1].texture;
        downMat.uniforms.uTexel.value.set(1 / mips[i - 1].width, 1 / mips[i - 1].height);
        draw(downMat, mips[i]);
      }
      for (let i = n - 2; i >= 0; i--) {
        upMat.uniforms.tSrc.value = mips[i + 1].texture;
        upMat.uniforms.uTexel.value.set(1 / mips[i + 1].width, 1 / mips[i + 1].height);
        draw(upMat, mips[i]);
      }
    }
    finMat.uniforms.tScene.value = rtScene.texture;
    finMat.uniforms.tBloom.value = mips[0].texture;
    const b = finMat.uniforms.uBloom.value;
    if (!bloomOn) finMat.uniforms.uBloom.value = 0;
    draw(finMat, null, true);
    finMat.uniforms.uBloom.value = b;
  }

  /* ---------- where things are, and how the eye moves ---------- */
  let endFov = 55, dim = 1;
  const camEnd = new V3(pathX(SE), pathY(SE), -SE);
  function sizes() {
    const w = Math.max(1, Math.round(W * dpr)), h = Math.max(1, Math.round(H * dpr));
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    rtScene.setSize(w, h);
    for (let i = 0; i < mips.length; i++) mips[i].setSize(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1)));
    finMat.uniforms.uRes.value.set(w, h);
    woodU.uPxCap.value = 2.6 * dpr;
  }
  function layout() {
    cam.aspect = W / H;
    const wide = W / H > 1.15;
    endFov = wide ? 55 : 58;
    const th = Math.tan(endFov * Math.PI / 360);
    dim = wide ? 1 : 0.32; /* on a narrow screen the words sit over the crystal, so it glows more quietly */
    swarmU.uCScale.value = wide ? 2.0 : 1.45;
    uC.value.set(camEnd.x + (wide ? -th * (W / H) * 10 * 0.46 : 0), camEnd.y + (wide ? 1.5 : th * 10 * 0.5), camEnd.z - 10);
    skyMat.uniforms.uAspect.value = W / H;
    sizes();
  }
  layout();

  const origin = o.origin || [0, -0.2];
  const look = new V3(), sparkP = new V3(), head = new V3(), rotM = new THREE.Matrix4(), rotE = new THREE.Euler();
  const tiltH = new THREE.Matrix4().makeRotationX(Math.atan2(0.225, 0.974));
  let t = 0, clock = 0, arrived = false, fadeAt = -1, fadeLen = 0.9, dead = false;

  function update() {
    const s = distAt(t), v = speedAt(t), after = t - T_FORM;
    /* the eye: down the path, looking ahead and leaning into the bends; at rest it breathes */
    cam.position.set(pathX(s), pathY(s), -s);
    const la = 7 + 3 * sm(0.5, 2.5, v / DIST.vmax);
    look.set(pathX(s + la), pathY(s + la) - 0.3 * (1 - sm(3.8, 5.3, t)), -s - la);
    const calm = sm(4.6, 6.5, t);
    cam.position.x += Math.sin(clock * 0.21) * 0.12 * calm;
    cam.position.y += Math.cos(clock * 0.17) * 0.08 * calm;
    cam.up.set(0, 1, 0);
    cam.lookAt(look);
    cam.rotateZ((pathX(s + 9) - pathX(s + 1)) * -0.05);
    cam.fov = endFov + 9 * sm(0.4, 0.95, v / DIST.vmax);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    const th = Math.tan(cam.fov * Math.PI / 360);
    uScale.value = H * dpr / (2 * th);
    uTime.value = clock;
    uReveal.value = sm(0, 1.1, t);

    /* the swarm runs ahead of the eye, longer and looser the faster it goes, then on into the clearing */
    const lead = 2.6 + 4.2 * sm(0.3, 1.8, t);
    swarmU.uLead.value = Math.min(s + lead, SE + 9);
    swarmU.uLen.value = Math.min(2.2 + 0.4 * v, 2 * (lead - 2.4));
    swarmU.uWeave.value = sm(0.6, 2.0, t) * (1 - sm(T_GATHER - 0.4, T_GATHER + 0.6, t));
    swarmU.uT.value = t;
    swarmU.uRun.value = 0.5 + 0.35 * sm(T_GATHER, T_GATHER + 1, t);
    const sh = swarmU.uLead.value + 0.5 * swarmU.uLen.value, wv = sh * 0.42 - t * 2.4, wk = 0.5 + 0.9 * swarmU.uWeave.value;
    head.set(pathX(sh) + Math.sin(wv) * wk, pathY(sh) - 0.45 + 0.35 * Math.sin(wv * 1.3 + 1.1), -sh);

    /* the crystal turns slowly in the hero's own pose (pitch 0.36, roll 0.1) */
    const spin = 0.62 + 0.16 * (clock - T_FORM - 0.5);
    rotE.set(0.36, spin, 0.1, "ZXY");
    swarmU.uRot.value.setFromMatrix4(rotM.makeRotationFromEuler(rotE));
    /* the ring: first its own small tilt (so it precesses), then its slower, opposite turn, then the same pose */
    rotE.set(0.36, -spin * 0.45, 0.1, "ZXY");
    swarmU.uRotH.value.setFromMatrix4(rotM.makeRotationFromEuler(rotE).multiply(tiltH));
    const pulseAge = t - T_PULSE;
    uPulseA.value = pulseAge > 0 ? sm(0, 0.12, pulseAge) * Math.exp(-pulseAge * 0.9) : 0;
    woodU.uPulseR.value = Math.max(0, pulseAge) * 13;
    swarmU.uDim.value = dim;
    const fk = fadeAt < 0 ? 0 : sm(0, 1, (clock - fadeAt) / fadeLen);
    swarmU.uFade.value = fk;

    /* the spark: from the button, out ahead of the eye at the head of the swarm, and at the end into the crystal's heart */
    const k = sm(0.05, 1.3, t), d = mix(2.2, 4.5, k);
    const nx = mix(origin[0], 0, k), ny = mix(origin[1], -0.18, k) - Math.sin(k * Math.PI) * 0.1;
    sparkP.set(nx * th * cam.aspect * d, ny * th * d, -d).applyMatrix4(cam.matrixWorld);
    sparkP.lerp(head, sm(0.9, 2.0, t));
    sparkP.lerp(uC.value, sm(T_GATHER + 0.3, T_PULSE - 0.15, t));
    swarmU.uSpark.value.copy(sparkP);
    spark.position.copy(sparkP);
    sparkU.uSize.value = mix(0.15, 0.3, sm(0.5, 2, t)) * mix(1, swarmU.uCScale.value * 0.55, sm(T_GATHER, T_PULSE, t)) * (1 + 0.6 * uPulseA.value) * (1 + 0.05 * Math.sin(clock * 9));
    sparkU.uA.value = mix(1.2, 0.75 * dim, sm(T_PULSE, T_FORM + 0.6, t)) * (1 - fk);

    /* the gold lights the trees it passes; the crystal lights the clearing */
    woodU.uSwarm.value.copy(head).lerp(uC.value, sm(T_GATHER, T_PULSE, t));
    woodU.uSwarmK.value = sm(0.3, 1.5, t);
    woodU.uGlow.value = sm(T_GATHER, T_PULSE, t) * (0.6 + 0.4 * dim) + uPulseA.value * 0.6;
    woodU.uGain.value = 3.0 * (1 - 0.35 * sm(0, 1.5, after));    /* once the form shows, the wood steps back */
    for (const m of mists) m.material.uniforms.uAmp.value = m.userData.amp * sm(1.5, 9, Math.abs(m.position.z - cam.position.z));
    finMat.uniforms.uBloom.value = 0.85 + 0.6 * uPulseA.value - 0.2 * sm(0, 1.5, after);
  }

  function step(dt) {
    if (dead) return;
    if (o.freezeAt != null) { t = o.freezeAt; clock = t; } else { t += dt; clock += dt; }
    update();
    renderAll();
    if (!arrived && t >= T_FORM) { arrived = true; if (o.onArrive) o.onArrive(); }
  }

  /* the loop: full rate for the ride, a calmer rate once the form shows; sharpness, then bloom, step down if frames run long */
  let raf = 0, last = 0, frames = 0, acc = 0, slow = 0;
  function adapt(gap) {
    if (arrived || t < 0.3 || gap > 400) return;
    frames++; acc += gap;
    if (acc < 450) return;
    const fps = 1000 * frames / acc; frames = 0; acc = 0;
    if (fps >= 45) { slow = 0; return; }
    if (++slow < 2 && fps > 28) return;
    slow = 0;
    const i = DPR_STEPS.indexOf(dpr);
    if (i > 1) { dpr = DPR_STEPS[i - 1]; sizes(); }
    else if (bloomOn) bloomOn = false;
    else if (i > 0) { dpr = DPR_STEPS[0]; sizes(); }
  }
  function tick(now) {
    if (dead) return;
    raf = requestAnimationFrame(tick);
    const gap = now - last;
    if (arrived && gap < (t > T_FORM + 3 ? 45 : 30)) return;
    last = now;
    step(Math.min(0.05, gap / 1000));
    adapt(gap);
  }
  function lost(ev) { ev.preventDefault(); if (o.onFail) o.onFail("context lost"); }
  if (o.canvas && o.canvas.addEventListener) o.canvas.addEventListener("webglcontextlost", lost);

  return {
    step,
    get time() { return t; },
    get arrived() { return arrived; },
    info() { return { tier: tier.name, dpr, bloom: bloomOn, halfFloat: halfRT, motes: N, wood: wood.pos.length / 3, t }; },
    /* where the crystal sits on screen, in CSS pixels: its centre, and how many pixels one unit of its form spans */
    crystalRect() {
      const p = uC.value.clone().project(cam);
      const d = cam.position.distanceTo(uC.value);
      const ppu = H / (2 * d * Math.tan(cam.fov * Math.PI / 360));
      return { x: (p.x + 1) / 2 * W, y: (1 - p.y) / 2 * H, unit: ppu * swarmU.uCScale.value };
    },
    fadeCrystal(sec) { if (fadeAt < 0) { fadeAt = clock; fadeLen = sec || 0.9; } },
    start() {
      last = performance.now();
      step(0);
      if (broken) { setTimeout(() => { if (o.onFail) o.onFail("shader error"); }, 0); return; }
      raf = requestAnimationFrame(tick);
    },
    /* straight to the end: the crystal whole and calm, the form showing */
    skip() {
      if (o.freezeAt == null && t < T_FORM + 0.6) { const d = T_FORM + 0.6 - t; t += d; clock += d; }
      if (!arrived) { arrived = true; if (o.onArrive) o.onArrive(); }
    },
    resize(w, h) { W = w; H = h; layout(); },
    dispose() {
      if (dead) return;
      dead = true;
      if (raf && typeof cancelAnimationFrame !== "undefined") cancelAnimationFrame(raf);
      if (o.canvas && o.canvas.removeEventListener) o.canvas.removeEventListener("webglcontextlost", lost);
      for (const sc of [scene, post]) sc.traverse((obj) => { if (obj.geometry) obj.geometry.dispose(); if (obj.material) obj.material.dispose(); });
      for (const m of [preMat, downMat, upMat, finMat]) m.dispose();
      rtScene.dispose(); mips.forEach((m) => m.dispose());
      renderer.dispose();
      if (renderer.forceContextLoss) renderer.forceContextLoss();
    },
  };
}
