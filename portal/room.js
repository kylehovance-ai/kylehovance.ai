/* The room: the portrait of Merlyn and Archimedes, entered. The swarm that carried you through the wood arrives as
   its crystal; the crystal crosses to Merlyn's open hand, and on the way most of the swarm leaves it, each mote
   flying to its own place in the picture. Where the motes land the room develops, out from his palm: the library,
   the cosmos, the wizard and the owl. What is left of the swarm stays as the crystal turning over his hand.

   The picture is drawn on a relief: a depth for every part of it (the sky far off, the shelves, the wizard, the owl,
   his hand and the crystal nearest), pushed along the eye's own rays so that from the resting eye it is exactly the
   picture, and from anywhere else it has depth. The eye drifts, and follows the pointer, a little. In the picture
   the gold traces carry pulses out from the crystal, the stars and the eyes that hold them twinkle, the nebulae
   breathe, and now and then the owl blinks. A click or tap sends a ring of light out from his hand.

   Same light chain as the journey (portal/journey.js): a guard against bad pixels, bloom, vignette, shoulder, grain.
   Every frame is a function of time (freezeAt shows one moment alone). No network: the picture is the one the page
   already shows, passed in.

   createRoom(THREE, { canvas | renderer, width, height, dpr, image, pixels, from, jt, freezeAt, onFail })
   returns { start, step, skip, resize, pointer, pulse, dispose, time, info }. */
import { QUAD_VS, PRE_FS, DOWN_FS, UP_FS, FINISH_FS, formTargets, rng } from "./journey.js";

export const T_REST = 4.6;                /* the room is whole and still */
const TAU = Math.PI * 2;
const D = 3.2;                            /* the resting eye's distance from the wizard */
const ZK = 1.7, Z0 = 0.72;                /* depth (0 far … 1 near) to distance: the wizard's robe sits at z = 0 */
const PALM = [0.589, 0.775];              /* the crystal over his hand, in the picture (x right, y down, 0…1) */
const EYES = [[0.3045, 0.3395], [0.3505, 0.3465]];   /* Archimedes' eyes */

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, k) => a + (b - a) * k;

/* ---------- the relief: the picture's parts, traced by hand, in percent (x right, y down) ---------- */
const pc = (pts) => pts.map(([x, y]) => [x / 100, y / 100]);
const SKY = 0, SHELF = 1, ROBE = 2, OWL = 3, HAND = 4, GEM = 5;
export const PARTS = [
  /* the shelves: the wall of books on the left, the tower on the right, the low shelves and the stacks behind him */
  [SHELF, 0.34, pc([[0, 9.5], [8, 10.5], [16, 13], [21.5, 17], [22, 60], [16, 100], [0, 100]])],
  [SHELF, 0.34, pc([[83, 16.3], [90, 14.5], [100, 13.5], [100, 100], [79.5, 100], [79.5, 50], [80, 35.5], [81.5, 25]])],
  [SHELF, 0.38, pc([[64, 49.5], [80, 48.5], [100, 48], [100, 100], [64, 100]])],
  [SHELF, 0.46, pc([[69, 58.5], [74, 57.5], [80, 58], [81, 70], [81.5, 92.6], [69, 92.6]])],
  [SHELF, 0.6, pc([[90, 72.4], [100, 71.5], [100, 100], [78.4, 100], [78.4, 95.5], [80.5, 90], [82.7, 81], [88.4, 76]])],
  /* the wizard: hat, face and robe as one */
  [ROBE, Z0, pc([[35, 6.5], [40, 3.5], [45, 2], [49, 2.5], [51.5, 6], [53.5, 12], [55.5, 18], [58, 20.5], [63, 22], [70, 23.8],
    [76, 25.8], [79, 27.6], [78.6, 30], [76, 33], [71, 36], [66, 38.5], [61, 40], [58.5, 41], [58, 44], [57, 46.5], [56, 48],
    [58, 50], [61, 52], [64.5, 54.5], [67, 59], [69, 64], [71, 71], [73, 76], [75, 80], [77, 86], [78, 90], [79.5, 100],
    [0, 100], [0, 99], [3, 92], [5.5, 85], [7, 82], [9, 75], [10.6, 71], [12.5, 67], [14, 64.5], [16, 61], [18, 52], [21, 42],
    [24, 32], [24.5, 30.5], [27, 28], [32, 25.5], [37, 23.5], [39.5, 20], [39, 14], [37, 11]])],
  [ROBE, 0.68, pc([[36, 11], [33, 9.8], [30.6, 11.5], [29.4, 14.5], [29.6, 16.8], [30.5, 16.6], [31, 14], [32.6, 12], [35, 12.2]])],
  /* Archimedes */
  [OWL, 0.84, pc([[26.6, 28.3], [31.2, 30.2], [36.6, 29.1], [37.1, 33.4], [36.9, 39.8], [37, 45.5], [36.5, 49], [34.5, 52], [34, 55],
    [33.4, 58], [28, 59.5], [23.4, 59.2], [16.3, 61], [14.2, 65], [14.5, 58], [16, 52], [17, 49], [18, 42.6], [20.6, 39.8],
    [23.8, 35.5], [24.9, 32]])],
  /* his hand, and the crystal over it */
  [HAND, 0.94, pc([[44, 88.5], [47, 87], [52, 87.3], [57, 88.2], [60, 90], [63, 88.5], [65.5, 86.5], [67.5, 86.5], [68.5, 88],
    [70.5, 89.5], [69.5, 91.5], [66, 94], [62, 96.5], [57, 99.2], [52, 100], [44, 100], [43, 94]])],
];
const BULGES = [  /* rounding: [part, x, y, radius², lift] */
  [ROBE, 0.46, 0.74, 0.07, 0.1], [ROBE, 0.535, 0.4, 0.004, 0.06], [ROBE, 0.47, 0.2, 0.01, 0.04],
  [OWL, 0.3, 0.42, 0.008, 0.06], [HAND, 0.57, 0.93, 0.004, 0.03],
];
function inside(x, y, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function blur(a, n, r) {
  const t = new Float32Array(a.length);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += a[y * n + clamp(x + k, 0, n - 1)];
      t[y * n + x] = s / (2 * r + 1);
    }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += t[clamp(y + k, 0, n - 1) * n + x];
      a[y * n + x] = s / (2 * r + 1);
    }
  }
  return a;
}
/* the relief as three maps of n×n (row 0 at the picture's top): depth, the robe, the sky */
export function buildRelief(n) {
  const depth = new Float32Array(n * n), robe = new Float32Array(n * n), sky = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = (i + 0.5) / n, y = (j + 0.5) / n;
    let part = SKY, d = 0;
    for (const [p, dp, poly] of PARTS) if (inside(x, y, poly)) { part = p; d = dp; }
    const gx = (x - PALM[0]) / 0.06, gy = (y - PALM[1] + 0.003) / 0.07;
    if (gx * gx + gy * gy < 1) { part = GEM; d = 0.97; }
    for (const [p, bx, by, r2, lift] of BULGES) if (p === part) d += lift * Math.exp(-((x - bx) ** 2 + (y - by) ** 2) / r2);
    const k = j * n + i;
    depth[k] = d; robe[k] = part === ROBE ? 1 : 0; sky[k] = part === SKY ? 1 : 0;
  }
  const r = Math.max(1, Math.round(n / 128));
  return { n, depth: blur(depth, n, r), robe: blur(robe, n, r * 2), sky: blur(sky, n, r * 2) };
}
function sample(map, n, x, y) {
  const fx = clamp(x * n - 0.5, 0, n - 1), fy = clamp(y * n - 0.5, 0, n - 1);
  const i = Math.min(n - 2, Math.floor(fx)), j = Math.min(n - 2, Math.floor(fy)), u = fx - i, v = fy - j;
  return mix(mix(map[j * n + i], map[j * n + i + 1], u), mix(map[(j + 1) * n + i], map[(j + 1) * n + i + 1], u), v);
}
/* a place in the picture (x right, y down) to its place in the room, on the resting eye's ray */
export function placeOf(rel, x, y, out) {
  const z = (sample(rel.depth, rel.n, x, y) - Z0) * ZK, s = (D - z) / D;
  out[0] = (x * 2 - 1) * s; out[1] = (1 - y * 2) * s; out[2] = z;
  return out;
}

/* ---------- GLSL ---------- */
const NOISE = `
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;

/* beyond the picture's edges: the night, carrying the picture's own colours out softly, and a few stars */
const BACK_VS = `varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.99999, 1.0); }`;
const BACK_FS = `
uniform sampler2D tPic; uniform vec4 uFrame; uniform float uBack, uT;
varying vec2 vUv;
${NOISE}
void main(){
  vec2 uv = (uFrame.xy + (vUv * 2.0 - 1.0) * uFrame.zw) * 0.5 + 0.5;
  vec2 m = 1.0 - abs(mod(uv, 2.0) - 1.0);
  vec3 b = texture2D(tPic, m, 7.0).rgb;
  float o = length(max(abs(uv - 0.5) - 0.5, 0.0));
  vec3 c = vec3(0.006, 0.008, 0.022) + b * 0.42 * exp(-o * 3.5) * uBack;
  float h = hash(floor(gl_FragCoord.xy / 2.5));
  float s = step(0.9965, h) * (0.55 + 0.45 * sin(uT * (0.7 + 2.0 * fract(h * 91.0)) + h * 80.0));
  c += mix(vec3(0.55, 0.65, 1.0), vec3(1.0, 0.85, 0.6), step(0.5, fract(h * 37.0))) * s * 0.22;
  gl_FragColor = vec4(c, 1.0);
}`;

const PIC_VS = `
attribute vec3 aM;            /* depth, robe, sky */
varying vec2 vUv; varying vec3 vM;
void main(){ vUv = uv; vM = aM; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const PIC_FS = `
uniform sampler2D tPic;
uniform float uT, uRev, uDev, uBlink, uPulseAge, uDimC;
uniform vec2 uPalm, uEye0, uEye1;
uniform vec3 uGold;
varying vec2 vUv; varying vec3 vM;
${NOISE}
float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
/* glints: a few round points of light, one at most in each small cell */
float glints(vec2 p){
  vec2 g = p * 260.0, i = floor(g), f = fract(g) - 0.5;
  float h = hash(i);
  vec2 o = vec2(hash(i + 7.1), hash(i + 3.3)) - 0.5;
  return smoothstep(0.32, 0.0, length(f - o * 0.5)) * smoothstep(0.86, 1.0, h);
}
vec3 lid(vec3 c, vec2 uv, vec2 e){
  /* the owl's lids come down from above (uv and e run downward here): the feathers over the eye, softly, with a dark edge */
  vec2 q = (uv - e) / vec2(0.015, 0.0132);
  float r = dot(q, q);
  if (r > 1.0 || uBlink <= 0.0) return c;
  float line = -1.0 + 2.0 * uBlink, below = line - q.y;
  if (below < 0.0) return c;
  vec2 E = vec2(e.x, 1.0 - e.y);
  vec3 sl = texture2D(tPic, E + vec2(-0.024, 0.004), 3.5).rgb, sr = texture2D(tPic, E + vec2(0.024, 0.004), 3.5).rgb;
  vec3 st = texture2D(tPic, E + vec2(0.0, 0.026), 3.5).rgb;
  vec3 f = mix(mix(sl, sr, smoothstep(-1.0, 1.0, q.x)), st, 0.45 - 0.3 * q.y) * 0.92;
  f *= mix(0.5, 1.0, smoothstep(0.0, 0.4, below));
  return mix(c, f, smoothstep(0.0, 0.1, below) * (1.0 - smoothstep(0.55, 1.0, r)));
}
void main(){
  vec2 uv = vUv, p = vec2(uv.x, 1.0 - uv.y);
  float depth = vM.x, robe = vM.y, sky = vM.z;
  /* the nebulae drift, very slowly */
  uv += sky * 0.0016 * vec2(sin(uv.y * 21.0 + uT * 0.29), cos(uv.x * 17.0 - uT * 0.23));
  vec3 c = texture2D(tPic, uv).rgb;
  c = lid(c, vec2(uv.x, 1.0 - uv.y), uEye0);
  c = lid(c, vec2(uv.x, 1.0 - uv.y), uEye1);
  float L = lum(c);
  vec3 avg = texture2D(tPic, uv, 3.0).rgb;
  /* stars (in the sky, on the robe, in his eyes) twinkle */
  float pk = smoothstep(0.02, 0.2, L - lum(avg) * 1.3);
  float h = hash(floor(uv * 640.0));
  float tw = 0.5 + 0.5 * sin(uT * (0.7 + 2.3 * h) + h * 50.0);
  c *= 1.0 + pk * (tw * 1.5 - 0.45) * max(sky, robe);
  c *= 1.0 + sky * 0.1 * sin(uT * 0.33 + uv.x * 4.0 + uv.y * 3.0) * smoothstep(0.02, 0.15, L);
  /* the gold traces carry light out from the crystal */
  float d = distance(p * vec2(1.0, 1.1), uPalm * vec2(1.0, 1.1));
  float gold = smoothstep(0.015, 0.08, c.r - c.b) * smoothstep(0.02, 0.2, L) * robe;
  float wob = 0.06 * sin(p.x * 9.0 + p.y * 6.0);
  float flow = pow(0.5 + 0.5 * sin((d + wob) * 38.0 - uT * 1.5), 8.0) * (1.0 - smoothstep(0.2, 0.75, d));
  c += c * gold * flow * 1.1;
  /* the painted crystal steps back: the swarm's crystal turns in its place */
  float cm = 1.0 - smoothstep(0.035, 0.07, length((p - uPalm) * vec2(1.0, 0.85)));
  c *= mix(1.0, uDimC, cm);
  /* a ring of light, sent out from his hand */
  if (uPulseAge >= 0.0) {
    float ring = exp(-pow((d - uPulseAge * 0.6) * 48.0, 2.0)) * exp(-uPulseAge * 0.9);
    c += uGold * ring * (gold * 4.0 + 0.012) + vec3(1.0, 0.86, 0.6) * ring * 2.2 * glints(p);
  }
  /* the room develops out from his palm, behind the motes */
  float n = n2(p * 11.0) * 0.7 + n2(p * 29.0) * 0.3;
  float dd = d + (n - 0.5) * 0.14;
  float rv = 1.0 - smoothstep(uRev - 0.18, uRev, dd);
  /* its edge is a line of sparks */
  float rim = exp(-pow((dd - uRev + 0.035) * 42.0, 2.0)) * step(0.0, uRev) * (1.0 - smoothstep(1.1, 1.35, uRev));
  c += vec3(1.0, 0.86, 0.6) * rim * (0.05 + 2.6 * glints(p));
  /* and the picture's own edges dissolve into the night */
  vec2 e = min(vUv, 1.0 - vUv) + (n - 0.5) * 0.035;
  float a = smoothstep(0.0, 0.075, e.x) * smoothstep(0.0, 0.075, e.y);
  gl_FragColor = vec4(c, a * clamp(rv + rim * 0.5, 0.0, 1.0) * uDev);
}`;

/* the swarm: all of it the crystal at first; most of it leaves, each mote for its own place in the picture */
const MOTE_VS = `
attribute vec4 aR; attribute vec4 aForm; attribute vec3 aT; attribute vec3 aC; attribute vec2 aK;
uniform float uTau, uT, uScale, uSize, uI, uCS, uKeep, uPulse;
uniform vec3 uC; uniform mat3 uRot, uRotH; uniform vec3 uAmber, uGold, uGoldHi;
varying vec3 vCol;
vec3 flow(vec3 p, float t){
  return 0.5 * vec3(sin(p.y * 1.7 + t * 1.1) + sin(p.z * 1.3 - t * 0.7),
                    sin(p.z * 1.5 + t * 0.9) + sin(p.x * 1.1 + t * 0.6),
                    sin(p.x * 1.6 - t * 0.8) + sin(p.y * 1.2 + t * 1.3));
}
void main(){
  vec3 Pc = uC + (aForm.w > 1.5 && aForm.w < 2.5 ? uRotH : uRot) * aForm.xyz * uCS;
  Pc += flow(aForm.xyz * 4.0 + aR.x, uT * 1.5) * 0.012 * uCS;
  vec3 col = mix(uAmber, uGold, smoothstep(0.0, 0.7, aR.x));
  col = mix(col, uGoldHi, smoothstep(0.82, 1.0, aR.w) * 0.8 + step(0.5, aForm.w) * step(aForm.w, 1.5) * 0.35);
  float inten = uI * (0.55 + 0.9 * fract(aR.x * 7.31)) * (1.0 + step(2.5, aForm.w) * 1.5);
  float size = uSize * (0.55 + 0.9 * fract(aR.x * 3.7));
  vec3 P = Pc;
  if (aK.x < 0.5) {
    float L = aK.y, dur = 0.85 + 0.6 * aR.z;
    float e = smoothstep(L, L + dur, uTau);
    vec3 Dv = aT - Pc;
    vec3 side = normalize(cross(Dv, vec3(0.0, 0.0, 1.0)) + vec3(0.0, 1e-4, 0.0));
    float arc = sin(e * 3.14159);
    P = mix(Pc, aT, e) + side * arc * length(Dv) * 0.35 * (aR.y - 0.5) + vec3(0.0, 0.0, arc * 0.35 * aR.w)
      + flow(aT * 3.0 + aR.z * 9.0, uT) * 0.03 * arc;
    float landed = smoothstep(0.55, 1.0, e);
    col = mix(col, aC * 2.4 + col * 0.12, landed);
    inten *= mix(2.6, 0.7, landed) * (1.0 - smoothstep(L + dur, L + dur + 0.9, uTau));
    size = mix(size, uSize * 0.7, landed);
    if (inten <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vCol = vec3(0.0); return; }
  } else {
    inten *= uKeep * (1.0 + 1.4 * uPulse);
  }
  vec4 mv = modelViewMatrix * vec4(P, 1.0);
  float depth = max(-mv.z, 0.1);
  gl_Position = projectionMatrix * mv;
  float px = size * uScale / depth;
  float sub = clamp(px, 0.0, 1.0);
  gl_PointSize = clamp(px, 1.0, 24.0);
  vCol = col * inten * sub * sub;
  if (!(dot(vCol, vCol) < 100.0)) vCol = vec3(0.0);
}`;
const MOTE_FS = `
varying vec3 vCol;
void main(){
  vec2 q = gl_PointCoord - 0.5;
  float r2 = dot(q, q) * 4.0;
  if (r2 > 1.0) discard;
  gl_FragColor = vec4(vCol * exp(-r2 * 3.2), 1.0);
}`;

/* gold dust in the room's air, between the shelves and the wizard and in front of him: it shows the depth */
const DUST_VS = `
attribute vec4 aD;
uniform float uT, uScale, uA;
uniform vec3 uGold;
varying vec3 vCol;
void main(){
  vec3 p = position;
  p.y = mod(p.y + uT * (0.012 + 0.02 * aD.x) + 1.2, 2.4) - 1.2;
  p += vec3(sin(uT * 0.31 + aD.y * 40.0), 0.0, cos(uT * 0.27 + aD.z * 30.0)) * 0.05;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float depth = max(-mv.z, 0.1);
  gl_Position = projectionMatrix * mv;
  float px = (0.004 + 0.007 * aD.w) * uScale / depth;
  float sub = clamp(px, 0.0, 1.0);
  gl_PointSize = clamp(px, 1.0, 8.0);
  float tw = 0.55 + 0.45 * sin(uT * (0.6 + 1.7 * aD.x) + aD.y * 60.0);
  float edge = 1.0 - smoothstep(0.85, 1.2, abs(p.y));
  vCol = mix(uGold, vec3(0.75, 0.8, 1.0), step(0.8, aD.z)) * (0.12 + 0.2 * aD.y) * tw * sub * sub * uA * edge;
}`;

/* ---------- the component ---------- */
export function createRoom(THREE, o) {
  const V3 = THREE.Vector3;
  let W = o.width, H = o.height;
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

  const ext = renderer.extensions, gl2 = renderer.capabilities.isWebGL2;
  const halfRT = gl2 && (ext.has("EXT_color_buffer_float") || ext.has("EXT_color_buffer_half_float"));
  const small = Math.min(W, H) < 620;
  const tier = soft ? { name: "basic", motes: 8192, seg: 96, rel: 128, dust: 300, levels: 0, dprMax: 1 }
    : !small && halfRT ? { name: "high", motes: 40960, seg: 256, rel: 256, dust: 900, levels: 5, dprMax: 1.5 }
    : halfRT ? { name: "mid", motes: 24576, seg: 192, rel: 192, dust: 600, levels: 5, dprMax: 1.5 }
    : { name: "low", motes: 14336, seg: 144, rel: 160, dust: 450, levels: 4, dprMax: 1.25 };
  const DPR_STEPS = [0.6, 0.75, 1, 1.25, 1.5];
  let dpr = Math.min(o.dpr || 1, tier.dprMax);
  dpr = DPR_STEPS.filter((s) => s <= dpr + 1e-3).pop() || 0.6;
  let bloomOn = tier.levels > 0;

  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(30, W / H, 0.05, 50);
  const col = (h) => new THREE.Color(h);
  const R = rng(20260321);
  const put = (obj) => { obj.frustumCulled = false; scene.add(obj); return obj; };
  const uT = { value: 0 }, uScale = { value: 800 }, uGold = { value: col(0xe8be68) };

  /* the picture: the page's own, or (in tests) its pixels */
  let tex;
  if (o.image) {
    tex = new THREE.Texture(o.image);
    tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
  } else {
    tex = new THREE.DataTexture(o.pixels.data, o.pixels.width, o.pixels.height);
    tex.flipY = true;
  }
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  /* the night beyond the picture */
  const backU = { tPic: { value: tex }, uFrame: { value: new THREE.Vector4(0, 0, 1, 1) }, uBack: { value: 0 }, uT };
  put(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    vertexShader: BACK_VS, fragmentShader: BACK_FS, uniforms: backU, depthTest: false, depthWrite: false,
  }))).renderOrder = -10;

  /* the picture, on its relief */
  const rel = buildRelief(tier.rel);
  const seg = tier.seg;
  const pg = new THREE.PlaneGeometry(2, 2, seg, seg);
  {
    const pos = pg.attributes.position, uv = pg.attributes.uv, m = new Float32Array(pos.count * 3), at = [0, 0, 0];
    for (let i = 0; i < pos.count; i++) {
      const x = uv.getX(i), y = 1 - uv.getY(i);
      placeOf(rel, x, y, at);
      pos.setXYZ(i, at[0], at[1], at[2]);
      m[i * 3] = sample(rel.depth, rel.n, x, y); m[i * 3 + 1] = sample(rel.robe, rel.n, x, y); m[i * 3 + 2] = sample(rel.sky, rel.n, x, y);
    }
    pg.setAttribute("aM", new THREE.BufferAttribute(m, 3));
  }
  const picU = {
    tPic: { value: tex }, uT, uGold, uRev: { value: -1 }, uDev: { value: 0 }, uBlink: { value: 0 }, uPulseAge: { value: -1 },
    uDimC: { value: 0.5 }, uPalm: { value: new THREE.Vector2(PALM[0], PALM[1]) },
    uEye0: { value: new THREE.Vector2(EYES[0][0], EYES[0][1]) }, uEye1: { value: new THREE.Vector2(EYES[1][0], EYES[1][1]) },
  };
  put(new THREE.Mesh(pg, new THREE.ShaderMaterial({
    vertexShader: PIC_VS, fragmentShader: PIC_FS, uniforms: picU, transparent: true, depthTest: true, depthWrite: true,
  }))).renderOrder = 0;

  /* the swarm: the keepers (the crystal that stays) first, then the motes that become the picture */
  const N = tier.motes, NK = Math.round(N * 0.16);
  const px = o.pixels, pw = px.width, ph = px.height, pd = px.data;
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  /* where the motes land: anywhere, but more where the picture is bright or gold */
  const cdf = new Float32Array(pw * ph);
  {
    let acc = 0;
    for (let i = 0; i < pw * ph; i++) {
      const r = pd[i * 4] / 255, g = pd[i * 4 + 1] / 255, b = pd[i * 4 + 2] / 255;
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      acc += 0.06 + Math.pow(l, 1.3) * 1.6 + Math.max(0, r - b) * 0.8;
      cdf[i] = acc;
    }
  }
  const aR = new Float32Array(N * 4), aT = new Float32Array(N * 3), aC = new Float32Array(N * 3), aK = new Float32Array(N * 2);
  const at = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < 4; k++) aR[i * 4 + k] = R();
    if (i < NK) { aK[i * 2] = 1; continue; }
    const u = R() * cdf[cdf.length - 1];
    let lo = 0, hi = cdf.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cdf[mid] < u) lo = mid + 1; else hi = mid; }
    const x = ((lo % pw) + R()) / pw, y = (Math.floor(lo / pw) + R()) / ph;
    placeOf(rel, x, y, at);
    aT.set(at, i * 3);
    aC[i * 3] = lin(pd[lo * 4]); aC[i * 3 + 1] = lin(pd[lo * 4 + 1]); aC[i * 3 + 2] = lin(pd[lo * 4 + 2]);
    const dist = Math.hypot(x - PALM[0], (y - PALM[1]) * 1.1);
    aK[i * 2] = 0; aK[i * 2 + 1] = 0.3 + 1.55 * dist + R() * 0.3;
  }
  const mg = new THREE.BufferGeometry();
  mg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  mg.setAttribute("aR", new THREE.BufferAttribute(aR, 4));
  mg.setAttribute("aForm", new THREE.BufferAttribute(formTargets(N, V3, R), 4));
  mg.setAttribute("aT", new THREE.BufferAttribute(aT, 3));
  mg.setAttribute("aC", new THREE.BufferAttribute(aC, 3));
  mg.setAttribute("aK", new THREE.BufferAttribute(aK, 2));
  const moteU = {
    uTau: { value: 0 }, uT, uScale, uSize: { value: 0.0042 }, uI: { value: 0.16 * Math.sqrt(65536 / N) }, uCS: { value: 0.3 },
    uKeep: { value: 1 }, uPulse: { value: 0 }, uC: { value: new V3() }, uRot: { value: new THREE.Matrix3() }, uRotH: { value: new THREE.Matrix3() },
    uAmber: { value: col(0xc98a3a) }, uGold, uGoldHi: { value: col(0xf7dfae) },
  };
  const glow = (vs, fs, uniforms, depthTest) => new THREE.ShaderMaterial({
    vertexShader: vs, fragmentShader: fs, uniforms, blending: THREE.AdditiveBlending, transparent: true, depthTest: !!depthTest, depthWrite: false,
  });
  const motes = put(new THREE.Points(mg, glow(MOTE_VS, MOTE_FS, moteU)));
  motes.renderOrder = 6;

  /* the dust */
  const dustU = { uT, uScale, uA: { value: 0 }, uGold };
  {
    const pos = new Float32Array(tier.dust * 3), d = new Float32Array(tier.dust * 4);
    for (let i = 0; i < tier.dust; i++) {
      const z = mix(-1.2, 0.9, Math.pow(R(), 0.8)), s = (D - z) / D;
      pos[i * 3] = (R() * 2.2 - 1.1) * s; pos[i * 3 + 1] = (R() * 2.4 - 1.2); pos[i * 3 + 2] = z;
      for (let k = 0; k < 4; k++) d[i * 4 + k] = R();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aD", new THREE.BufferAttribute(d, 4));
    put(new THREE.Points(g, glow(DUST_VS, MOTE_FS, dustU, true))).renderOrder = 4;
  }

  /* ---------- the light chain, as the journey's ---------- */
  const post = new THREE.Scene(), postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false; post.add(quad);
  const pass = (fs, uniforms, extra) => new THREE.ShaderMaterial(Object.assign({ vertexShader: QUAD_VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false }, extra || {}));
  const preMat = pass(PRE_FS, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThr: { value: 0.8 } });
  const downMat = pass(DOWN_FS, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
  const upMat = pass(UP_FS, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });
  const finMat = pass(FINISH_FS, { tScene: { value: null }, tBloom: { value: null }, uBloom: { value: 0.6 }, uTime: uT, uRes: { value: new THREE.Vector2(1, 1) } });
  const rtOpts = { type: halfRT ? THREE.HalfFloatType : THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false };
  const rtScene = new THREE.WebGLRenderTarget(1, 1, Object.assign({}, rtOpts, { depthBuffer: true }));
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

  /* ---------- framing: the whole picture on a wide screen; on a tall one, the wizard and the owl ---------- */
  let halfH = 1, shiftX = 0, tanH = 0.3;
  function sizes() {
    const w = Math.max(1, Math.round(W * dpr)), h = Math.max(1, Math.round(H * dpr));
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    rtScene.setSize(w, h);
    for (let i = 0; i < mips.length; i++) mips[i].setSize(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1)));
    finMat.uniforms.uRes.value.set(w, h);
    uScale.value = h / (2 * tanH);
  }
  function layout() {
    const A = W / H;
    halfH = Math.max(0.95, 0.67 / A);
    shiftX = A < 0.9 ? -0.06 : 0;
    tanH = halfH / D;
    cam.aspect = A;
    cam.fov = 2 * Math.atan(tanH) * 180 / Math.PI;
    /* the frame's centre moves by a lens shift, not by moving the eye, so the relief stays exact from rest */
    cam.setViewOffset(W, H, (shiftX / (halfH * A)) * W / 2, 0, W, H);
    cam.updateProjectionMatrix();
    backU.uFrame.value.set(shiftX, 0, halfH * A, halfH);
    sizes();
  }
  layout();

  /* the crystal: from where the journey left it, across to his hand */
  const C1 = new V3().fromArray(placeOf(rel, PALM[0], PALM[1] - 0.003, [0, 0, 0]));
  const S1 = 0.255 * (D - C1.z) / D / 2.4;
  const C0 = new V3(C1.x, C1.y, C1.z), S0 = { v: S1 * 3 };
  function from(f) {
    if (!f) return;
    const zc = 0.1;
    const ndc = new V3((f.x / W) * 2 - 1, 1 - (f.y / H) * 2, 0.5);
    cam.position.set(0, 0, D); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
    ndc.unproject(cam);
    const dir = ndc.sub(cam.position).normalize();
    const k = (zc - cam.position.z) / dir.z;
    C0.copy(cam.position).addScaledVector(dir, k);
    S0.v = f.unit * (2 * tanH * (D - zc) / H);
  }
  from(o.from);
  const spin0 = 0.62 + 0.16 * ((o.jt || 6.4) - 5.9 - 0.5);

  const rotM = new THREE.Matrix4(), rotE = new THREE.Euler();
  const tiltH = new THREE.Matrix4().makeRotationX(Math.atan2(0.225, 0.974));
  const aim = { x: 0, y: 0 }, eye = { x: 0, y: 0 };
  let tau = 0, clock = 0, dead = false, pulseAt = -9, lastBlink = 0, nextBlink = 2.5;

  function update(dt) {
    uT.value = clock;
    moteU.uTau.value = tau;
    /* the crystal crosses to his hand and settles, still turning */
    const k = sm(0.2, 2.5, tau);
    const kc = k * k * (3 - 2 * k);
    moteU.uC.value.lerpVectors(C0, C1, kc);
    moteU.uC.value.y += Math.sin(Math.PI * kc) * 0.12;
    moteU.uC.value.y += Math.sin(clock * 0.9) * 0.006 * kc;
    moteU.uCS.value = mix(S0.v, S1, kc);
    const spin = spin0 + 0.16 * tau + 0.12 * Math.max(0, tau - 2.5);
    rotE.set(0.36, spin, 0.1, "ZXY");
    moteU.uRot.value.setFromMatrix4(rotM.makeRotationFromEuler(rotE));
    rotE.set(0.36, -spin * 0.45, 0.1, "ZXY");
    moteU.uRotH.value.setFromMatrix4(rotM.makeRotationFromEuler(rotE).multiply(tiltH));
    const pa = clock - pulseAt;
    moteU.uPulse.value = pa < 3 ? sm(0, 0.1, pa) * Math.exp(-pa * 1.6) : 0;
    moteU.uKeep.value = mix(1, 0.55, kc);
    picU.uPulseAge.value = pa < 4 ? pa : -1;

    /* the room develops behind the motes */
    picU.uRev.value = (tau - 1.35) / 1.5;
    picU.uDev.value = sm(0.6, 1.4, tau);
    picU.uDimC.value = mix(1, 0.5, sm(1.8, 2.8, tau));
    backU.uBack.value = sm(1.2, 3.8, tau);
    dustU.uA.value = sm(2.2, 4.2, tau);
    /* the picture motes are done by T_REST: only the keepers are drawn after */
    mg.setDrawRange(0, tau > T_REST + 0.6 ? NK : N);

    /* Archimedes blinks, every few seconds */
    if (o.freezeAt == null && clock - lastBlink > nextBlink && tau > T_REST - 1) { lastBlink = clock; nextBlink = 4 + R() * 5; }
    const ba = clock - lastBlink;
    picU.uBlink.value = lastBlink > 0 && ba < 0.34 ? 0.8 * Math.sin(Math.PI * ba / 0.34) : 0;

    /* the eye drifts, and leans toward the pointer */
    const f = 1 - Math.exp(-dt * 2.2);
    eye.x += (aim.x - eye.x) * f; eye.y += (aim.y - eye.y) * f;
    const calm = sm(1.5, 4.5, tau);
    cam.position.set(
      (Math.sin(clock * 0.13) * 0.09 + eye.x * 0.2) * calm,
      (Math.cos(clock * 0.1) * 0.05 + eye.y * 0.12) * calm,
      D - 0.06 * sm(0.5, 6, tau));
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    finMat.uniforms.uBloom.value = 0.55 + 0.4 * moteU.uPulse.value + 0.25 * (1 - sm(2, 4, tau));
  }

  function step(dt) {
    if (dead) return;
    if (o.freezeAt != null) { tau = o.freezeAt; clock = (o.jt || 0) + tau; } else { tau += dt; clock += dt; }
    update(dt || 0);
    renderAll();
  }

  let raf = 0, last = 0, frames = 0, acc = 0, slow = 0;
  function adapt(gap) {
    if (gap > 400 || tau > T_REST + 1) return;      /* judged while the swarm moves, its heaviest part */
    frames++; acc += gap;
    if (acc < 600) return;
    const fps = 1000 * frames / acc; frames = 0; acc = 0;
    if (fps >= 45) { slow = 0; return; }
    if (++slow < 2 && fps > 28) return;
    slow = 0;
    const i = DPR_STEPS.indexOf(dpr);
    if (i > 1) { dpr = DPR_STEPS[i - 1]; sizes(); }
    else if (bloomOn) bloomOn = false;
    else if (i > 0) { dpr = DPR_STEPS[0]; sizes(); }
  }
  /* at rest, with the pointer still, a calmer rate: the room only breathes */
  let moved = -9;
  function tick(now) {
    if (dead) return;
    raf = requestAnimationFrame(tick);
    const gap = now - last;
    if (tau > T_REST + 1 && clock - moved > 2 && gap < 30) return;
    last = now;
    step(Math.min(0.05, gap / 1000));
    adapt(gap);
  }
  function lost(ev) { ev.preventDefault(); if (o.onFail) o.onFail("context lost"); }
  if (o.canvas && o.canvas.addEventListener) o.canvas.addEventListener("webglcontextlost", lost);
  clock = o.jt || 0;

  return {
    step,
    get time() { return tau; },
    info() { return { tier: tier.name, dpr, bloom: bloomOn, halfFloat: halfRT, motes: N, keepers: NK, tau }; },
    start() {
      last = performance.now();
      step(0);
      if (broken) { setTimeout(() => { if (o.onFail) o.onFail("shader error"); }, 0); return; }
      raf = requestAnimationFrame(tick);
    },
    /* straight to the room at rest */
    skip() { if (o.freezeAt == null && tau < T_REST) { const d = T_REST - tau; tau += d; clock += d; } },
    /* the pointer, from -1 to 1 across the screen */
    pointer(x, y) { aim.x = clamp(x, -1, 1); aim.y = clamp(y, -1, 1); moved = clock; },
    pulse() { if (tau > 2.5 && clock - pulseAt > 0.6) { pulseAt = clock; moved = clock; } },
    resize(w, h) { W = w; H = h; layout(); },
    dispose() {
      if (dead) return;
      dead = true;
      if (raf && typeof cancelAnimationFrame !== "undefined") cancelAnimationFrame(raf);
      if (o.canvas && o.canvas.removeEventListener) o.canvas.removeEventListener("webglcontextlost", lost);
      for (const sc of [scene, post]) sc.traverse((obj) => { if (obj.geometry) obj.geometry.dispose(); if (obj.material) obj.material.dispose(); });
      for (const m of [preMat, downMat, upMat, finMat]) m.dispose();
      tex.dispose(); rtScene.dispose(); mips.forEach((m) => m.dispose());
      renderer.dispose();
      if (renderer.forceContextLoss) renderer.forceContextLoss();
    },
  };
}
