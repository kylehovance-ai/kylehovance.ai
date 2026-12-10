/* The room: the portrait of Merlyn and Archimedes, entered. The swarm that carried you through the wood arrives as
   its crystal; the crystal crosses to Merlyn's open hand, and on the way most of the swarm leaves it to draw his
   circuitry (portal/network.js: the gold traces and blue-white constellation lines of his robe, his face and his hat,
   found in the picture, as nodes and the lines between them). The circuitry fires, out from the crystal like a
   nervous system, lifting off the painting toward you, up through his face and into the stars of his eyes; and in
   its light the painting appears. A click or tap fires it again. Around the painting the forest's knowledge circles:
   leaves blown in from the night wood fold into books as they come into the crystal's light, rise in slow
   whirls beside the painting, open at the top and scatter back into leaves; the cosmos overhead, dust in the air.

   The painting stays a painting: flat, never stretched. The depth is in real things: the circuitry and the crystal in
   front of it, the leaves and books, the dust and the stars around and behind it. The eye drifts, and follows the pointer.

   One light chain, as the journey's (portal/journey.js): a guard against bad pixels, bloom, then rays of the bloom
   from the crystal (a radial blur), vignette, shoulder and grain. Every frame is a function of time (freezeAt shows
   one moment). No network: the picture is the one the page already shows, passed in with its pixels.

   createRoom(THREE, { canvas | renderer, width, height, dpr, image, pixels, from, jt, freezeAt, onFail })
   returns { start, step, skip, resize, pointer, pulse, dispose, time, info }. */
import { QUAD_VS, GUARD, PRE_FS, DOWN_FS, UP_FS, FINISH_FS, formTargets, rng } from "./journey.js";
import { buildNetwork, PALM } from "./network.js";

export const T_REST = 4.6;                /* the room is whole and still */
export const T_FIRE = 2.3;                /* the circuitry first fires */
const D = 3.2;                            /* the resting eye's distance from the painting */
const NZ = 0.02;                          /* the circuitry rests just in front of the painting */
const OWL_EYES = [[0.3045, 0.3395], [0.3505, 0.3465]];

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, k) => a + (b - a) * k;
const toWorld = (x, y, z) => [x * 2 - 1, 1 - y * 2, z];

/* ---------- GLSL ---------- */
const NOISE = `
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;
/* the firing: up to four pulses, each a bright front running out along the network with a fading wake */
const FIRE = `
uniform vec4 uP[4];       /* start, strength, speed, sharpness */
uniform float uT;
float fire(float d){
  float f = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 q = uP[i];
    float age = uT - q.x;
    if (age < 0.0 || q.y <= 0.0) continue;
    float x = age * q.z - d;
    f += q.y * (exp(-x * x * q.w) + step(0.0, x) * exp(-x * 5.0) * 0.28) * exp(-age * 0.3);
  }
  return f;
}`;
const SAFE = `if (!(dot(vCol, vCol) >= 0.0)) vCol = vec3(0.0); vCol = min(vCol, vec3(16.0));`;

/* the night behind everything */
const BACK_VS = `varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.99999, 1.0); }`;
const BACK_FS = `
varying vec2 vUv; uniform float uA;
void main(){
  vec3 c = mix(vec3(0.004, 0.005, 0.012), vec3(0.012, 0.016, 0.045), smoothstep(0.0, 1.0, vUv.y));
  c += vec3(0.05, 0.035, 0.02) * exp(-pow(length((vUv - vec2(0.55, 0.3)) * vec2(1.6, 1.0)) * 2.2, 2.0)) * uA;
  gl_FragColor = vec4(c, 1.0);
}`;

/* the painting, flat */
const PIC_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const PIC_FS = `
uniform sampler2D tPic;
uniform float uRev, uDev, uBlink, uDimC;
uniform vec2 uPalm, uEye0, uEye1;
uniform vec3 uGold;
varying vec2 vUv;
${NOISE}
${FIRE}
float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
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
  vec3 c = texture2D(tPic, uv).rgb;
  c = lid(c, p, uEye0);
  c = lid(c, p, uEye1);
  float L = lum(c);
  /* stars twinkle (not in the owl's feathers) */
  vec3 avg = texture2D(tPic, uv, 3.0).rgb;
  float owl = 1.0 - smoothstep(0.8, 1.0, length((p - vec2(0.27, 0.44)) / vec2(0.13, 0.18)));
  float pk = smoothstep(0.03, 0.2, L - lum(avg) * 1.3) * (1.0 - owl);
  float h = hash(floor(uv * 640.0));
  c *= 1.0 + pk * (0.5 + 0.5 * sin(uT * (0.7 + 2.3 * h) + h * 50.0) - 0.3) * 0.9;
  /* the firing lights the painting's own gold as it passes */
  float d = distance(p * vec2(1.0, 1.1), uPalm * vec2(1.0, 1.1)) * 1.25;
  float gold = smoothstep(0.015, 0.08, c.r - c.b) * smoothstep(0.02, 0.2, L) * (1.0 - owl);
  float f = fire(d);
  c += c * gold * f * 1.4 + uGold * f * 0.01;
  /* the painted crystal steps back: the swarm's crystal turns in its place */
  float cm = 1.0 - smoothstep(0.035, 0.07, length((p - uPalm) * vec2(1.0, 0.85)));
  c *= mix(1.0, uDimC, cm);
  /* the painting appears behind the firing, out from his palm, behind a line of glints */
  float n = n2(p * 11.0) * 0.7 + n2(p * 29.0) * 0.3;
  float dd = d + (n - 0.5) * 0.14;
  float rv = 1.0 - smoothstep(uRev - 0.18, uRev, dd);
  float rim = exp(-pow((dd - uRev + 0.035) * 42.0, 2.0)) * step(0.0, uRev) * (1.0 - smoothstep(1.3, 1.6, uRev));
  c += vec3(1.0, 0.86, 0.6) * rim * (0.04 + 2.4 * glints(p));
  /* its edges dissolve into the room */
  vec2 e = min(vUv, 1.0 - vUv) + (n - 0.5) * 0.035;
  float a = smoothstep(0.0, 0.07, e.x) * smoothstep(0.0, 0.07, e.y);
  gl_FragColor = vec4(c, a * clamp(rv + rim * 0.5, 0.0, 1.0) * uDev);
}`;

/* the circuitry's lines: each an instanced ribbon a few pixels wide, drawn between its two nodes (the technique of
   three.js's fat lines, written small); the firing runs along it by the distance from the crystal at either end,
   and lifts it off the painting toward the eye */
const LINE_VS = `
attribute vec2 corner;                    /* along (0…1), across (-1…1) */
attribute vec3 iA, iB, iCA, iCB;
attribute vec4 iK;                        /* distance at A, at B, kind (1 = a faint link), random */
uniform vec2 uRes; uniform float uWidth, uLift, uBuild;
varying vec3 vCol; varying float vSide, vDist, vKind, vRnd, vBuilt;
${FIRE}
void main(){
  vec3 A = iA, B = iB;
  A.z += uLift * fire(iK.x); B.z += uLift * fire(iK.y);
  vec4 ca = projectionMatrix * modelViewMatrix * vec4(A, 1.0), cb = projectionMatrix * modelViewMatrix * vec4(B, 1.0);
  vec2 sa = ca.xy / ca.w * uRes, sb = cb.xy / cb.w * uRes;
  vec2 dir = sb - sa; dir = length(dir) > 1e-4 ? normalize(dir) : vec2(1.0, 0.0);
  vec2 nrm = vec2(-dir.y, dir.x);
  vec4 c = mix(ca, cb, corner.x);
  float w = uWidth * (iK.z > 0.5 ? 0.6 : 1.0) * (1.0 + 0.8 * fire(mix(iK.x, iK.y, corner.x)));
  c.xy += nrm * corner.y * w / uRes * c.w;
  gl_Position = c;
  vCol = mix(iCA, iCB, corner.x); vSide = corner.y; vDist = mix(iK.x, iK.y, corner.x); vKind = iK.z; vRnd = iK.w;
  vBuilt = uBuild - max(iK.x, iK.y);
}`;
const LINE_FS = `
uniform vec3 uGold, uGoldHi, uBlue; uniform float uBase, uMax;
varying vec3 vCol; varying float vSide, vDist, vKind, vRnd, vBuilt;
${FIRE}
void main(){
  float built = smoothstep(-0.02, 0.05, vBuilt);
  if (built <= 0.0) discard;
  float across = exp(-vSide * vSide * 2.6);
  float f = fire(vDist);
  /* gold near the crystal, cooling to blue-white toward his face and hat */
  vec3 hue = mix(uGold, uBlue, smoothstep(0.15, 0.9, vDist / uMax));
  hue = mix(hue, normalize(vCol + 1e-3) * 0.9, 0.25);
  /* packets of light drifting outward, always */
  float pk = pow(max(0.0, sin(vDist * 40.0 - uT * 3.0 + vRnd * 30.0)), 24.0) * step(0.55, fract(vRnd * 7.3));
  float base = uBase * (vKind > 0.5 ? 0.3 : 1.0);
  vec3 hot = mix(uGoldHi, vec3(0.85, 0.92, 1.0), smoothstep(0.3, 1.0, vDist / uMax));
  vec3 c = hue * (base + pk * 0.4 * step(0.01, uBase)) + hot * f * (vKind > 0.5 ? 0.6 : 1.4);
  gl_FragColor = vec4(c * across * built, 1.0);
}`;
/* the circuitry's nodes */
const NODE_VS = `
attribute vec4 aN;                        /* distance, eye, random, size */
uniform float uScale, uLift, uBuild, uBase, uMax;
uniform vec3 uGold, uGoldHi, uBlue;
uniform vec2 uPtr;
varying vec3 vCol;
${FIRE}
void main(){
  float f = fire(aN.x);
  vec3 P = position; P.z += uLift * f;
  vec4 mv = modelViewMatrix * vec4(P, 1.0);
  float depth = max(-mv.z, 0.1);
  gl_Position = projectionMatrix * mv;
  float built = smoothstep(-0.02, 0.05, uBuild - aN.x);
  float near = exp(-dot(position.xy - uPtr, position.xy - uPtr) * 90.0);
  float tw = 0.75 + 0.25 * sin(uT * (1.0 + 2.0 * aN.z) + aN.z * 40.0);
  float px = (0.008 + 0.006 * aN.w) * (1.0 + 1.1 * f + aN.y * 1.5 * f + near * 0.8) * uScale / depth;
  gl_PointSize = clamp(px, 1.5, 64.0);
  vec3 hue = mix(uGold, uBlue, smoothstep(0.15, 0.9, aN.x / uMax));
  vec3 hot = mix(uGoldHi, vec3(0.85, 0.92, 1.0), smoothstep(0.3, 1.0, aN.x / uMax));
  vCol = (hue * uBase * 1.6 * tw + hot * f * (1.5 + aN.y * 2.0) + hot * near * 0.5) * built;
  ${SAFE}
}`;
const GLOW_FS = `
varying vec3 vCol;
void main(){
  vec2 q = gl_PointCoord - 0.5;
  float r2 = dot(q, q) * 4.0;
  if (r2 > 1.0) discard;
  gl_FragColor = vec4(vCol * (exp(-r2 * 6.0) + 0.6 * exp(-r2 * 40.0)), 1.0);
}`;

/* the swarm: all of it the crystal at first; most of it leaves, each mote to its own place on the circuitry */
const MOTE_VS = `
attribute vec4 aR; attribute vec4 aForm; attribute vec3 aT; attribute vec3 aC; attribute vec2 aK;
uniform float uTau, uScale, uSize, uI, uCS, uKeep, uPulse;
uniform vec3 uC; uniform mat3 uRot, uRotH; uniform vec3 uAmber, uGold, uGoldHi;
uniform float uT;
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
    float L = aK.y, dur = 0.7 + 0.5 * aR.z;
    float e = smoothstep(L, L + dur, uTau);
    vec3 Dv = aT - Pc;
    vec3 side = normalize(cross(Dv, vec3(0.0, 0.0, 1.0)) + vec3(0.0, 1e-4, 0.0));
    float arc = sin(e * 3.14159);
    P = mix(Pc, aT, e) + side * arc * length(Dv) * 0.3 * (aR.y - 0.5) + vec3(0.0, 0.0, arc * 0.4 * aR.w)
      + flow(aT * 3.0 + aR.z * 9.0, uT) * 0.03 * arc;
    float landed = smoothstep(0.6, 1.0, e);
    col = mix(col, mix(col, aC * 2.0 + 0.1, 0.5), landed);
    inten *= mix(2.4, 1.2, landed) * (1.0 - smoothstep(L + dur, L + dur + 0.6, uTau));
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
  ${SAFE}
}`;
const MOTE_FS = `
varying vec3 vCol;
void main(){
  vec2 q = gl_PointCoord - 0.5;
  float r2 = dot(q, q) * 4.0;
  if (r2 > 1.0) discard;
  gl_FragColor = vec4(vCol * exp(-r2 * 3.2), 1.0);
}`;

/* the forest's knowledge: leaves out of the night wood that fold into books. Each is one small mesh (a grid, u across
   from -1 to 1, v along from 0 to 1) whose vertices are a leaf or a book, or anything between (the fold is in the
   shader). They circle in whirls beside the painting (or under it, on a tall screen): a book rises, turning, up the
   whirl; at the top it opens, its pages glow, and it turns back into a leaf, which drifts out and down through the
   dark and back in to the foot of the whirl, where it closes into a book again. A firing ripples out through them:
   it lights them and blows the books open. Drawn in two halves, behind the painting's plane and in front of it. */
const LEAF_VS = `
attribute vec2 aUV;
attribute vec4 iA;                        /* whirl, phase, pace, size */
attribute vec4 iB;                        /* random: colour, angle, radius, kind */
uniform vec4 uCA[4], uCB[4];              /* whirl: x, foot, z, height; inner radius, outer radius, turns, direction */
uniform vec3 uLight; uniform float uA, uSizeK;
varying vec3 vW, vAxis; varying vec2 vUV; varying float vM, vOpen, vF, vDepth, vSeed, vKind;
${FIRE}
mat3 rot(vec3 a){
  vec3 c = cos(a), s = sin(a);
  mat3 rx = mat3(1.0, 0.0, 0.0, 0.0, c.x, s.x, 0.0, -s.x, c.x);
  mat3 ry = mat3(c.y, 0.0, -s.y, 0.0, 1.0, 0.0, s.y, 0.0, c.y);
  mat3 rz = mat3(c.z, s.z, 0.0, -s.z, c.z, 0.0, 0.0, 0.0, 1.0);
  return rz * ry * rx;
}
void main(){
  const float TAU = 6.2831853, HALF = 1.5707963, BK = 0.58;
  int ci = int(iA.x + 0.5);
  vec4 A = uCA[ci], B = uCB[ci];
  float p = fract(iA.y + uT / (46.0 * iA.z));
  float rc = B.x * (0.92 + 0.16 * iB.z), y, r, th, m, phi;
  float th0 = (step(0.5, iB.y) * 0.5 + (iB.y - 0.5) * 0.08) * TAU;   /* two strands, half a turn apart */
  if (p < BK) {                            /* a book, rising round the whirl */
    float q = p / BK;
    y = A.y + A.w * q; r = rc; th = th0 + q * B.z * TAU;
    phi = mix(HALF, 0.2 + 0.3 * (0.5 + 0.5 * sin(uT * 0.4 + iB.x * 20.0)), smoothstep(0.0, 0.1, q));
    phi = mix(phi, HALF, smoothstep(0.84, 0.95, q));
    m = 1.0 - 0.5 * smoothstep(0.95, 1.0, q);
  } else {                                 /* a leaf, drifting out and down and back in */
    float s = (p - BK) / (1.0 - BK), e = s * s * (3.0 - 2.0 * s);
    y = A.y + A.w * (1.0 - e);
    r = rc + (B.y - rc) * pow(sin(3.14159 * s), 0.6);
    th = th0 + B.z * TAU + s * TAU;
    m = max(0.5 * (1.0 - smoothstep(0.0, 0.08, s)), smoothstep(0.8, 1.0, s));
    phi = HALF;
  }
  th *= B.w;
  float lf = 1.0 - m;
  vec3 C = vec3(A.x + r * cos(th), y, A.z + r * sin(th));
  /* they come in out of the dark, from the edges (never across the painting), as the room appears */
  float away = (1.0 - uA) * (1.0 + iB.z);
  if (abs(A.x) > 0.3 * A.w + 0.4) C.x += sign(A.x) * away * 1.6; else C.y -= away * 1.2;
  C += vec3(sin(uT * 0.9 + iB.x * 30.0), 0.6 * sin(uT * 0.7 + iB.y * 20.0), cos(uT * 0.8 + iB.z * 25.0)) * 0.05 * lf;
  float dl = distance(C, uLight), f = fire(dl * 0.32);
  C += normalize(C - uLight + vec3(1e-4)) * 0.12 * f;
  phi = min(HALF, phi + f * 1.2 * m);
  /* the shape: a leaf, folded along its rib; a book, two halves on a spine, pages curling as it opens */
  float u = aUV.x, v = aUV.y, au = abs(u);
  float w = 0.42 * pow(sin(3.14159 * v), 0.75) * (1.15 - 0.3 * v);
  vec3 Pl = vec3(u * w, v - 0.5, au * w * 0.35 + 0.12 * (v - 0.5) * (v - 0.5) + 0.06 * sin(uT * 2.1 + iB.x * 40.0) * v * v);
  float a = au * 0.36, sg = sign(u);
  vec3 Pb = vec3(sg * (a * sin(phi) + 0.028 * cos(phi)), (v - 0.5) * 0.62, a * cos(phi) + sin(3.14159 * au) * 0.05 * sin(phi));
  float k = smoothstep(0.0, 1.0, m);
  vec3 P = mix(Pl, Pb, k);
  float tw = k * (1.0 - k) * 4.0 * (v - 0.5) * 1.4;
  P.xz = mat2(cos(tw), sin(tw), -sin(tw), cos(tw)) * P.xz;
  vec3 angL = vec3(uT * 0.5 + iB.x * 20.0, uT * 0.37 + iB.y * 30.0, uT * 0.61 + iB.z * 10.0);
  vec3 angB = vec3(0.35 * sin(uT * 0.3 + iB.x * 9.0), -th + HALF + 0.5 * sin(iB.z * 13.0) + 0.5 * sin(uT * 0.21 + iB.z * 11.0), 0.25 * sin(uT * 0.25 + iB.z * 7.0));
  vec3 Wp = C + rot(mix(mod(angL, TAU), angB, k)) * P * iA.w * uSizeK;
  vAxis = vec3(A.x, clamp(Wp.y, A.y, A.y + A.w), A.z);
  vec4 mv = viewMatrix * vec4(Wp, 1.0);
  gl_Position = projectionMatrix * mv;
  vW = Wp; vUV = aUV; vM = m; vOpen = phi; vF = f; vDepth = -mv.z; vSeed = iB.x; vKind = iB.w;
}`;
const LEAF_FS = `
uniform vec3 uLight, uGold, uGoldHi; uniform float uA, uFlash, uSide, uFocus, uT;
varying vec3 vW, vAxis; varying vec2 vUV; varying float vM, vOpen, vF, vDepth, vSeed, vKind;
vec3 pick(float h){
  return h < 0.3 ? vec3(0.06, 0.016, 0.012) : h < 0.6 ? vec3(0.012, 0.016, 0.05) : h < 0.85 ? vec3(0.05, 0.03, 0.014) : vec3(0.012, 0.028, 0.02);
}
void main(){
  if ((vW.z > 0.0) != (uSide > 0.5)) discard;
  float u = vUV.x, v = vUV.y, au = abs(u), m = smoothstep(0.3, 0.7, vM);
  /* the outline, for a soft edge (softer out of focus) and a rim of gold */
  float ed = mix(1.0 - au, min(1.0 - au, 1.7 * min(v, 1.0 - v)), m);
  float fw = fwidth(ed);
  float coc = clamp(abs(vDepth - uFocus) * 0.09, 0.0, 0.45);
  float alpha = smoothstep(0.0, fw * 1.5 + coc, ed) * uA * smoothstep(0.9, 1.7, vDepth);
  if (alpha < 0.01) discard;
  vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
  /* a leaf: amber to gold, a few the night's blue, with its veins */
  vec3 leaf = mix(vec3(0.05, 0.028, 0.006), vec3(0.24, 0.13, 0.03), fract(vSeed * 7.1));
  if (vKind > 0.8) leaf = vec3(0.025, 0.04, 0.1);
  float vein = smoothstep(0.07, 0.0, au) + 0.45 * smoothstep(0.07, 0.0, abs(fract((v - au * 0.45) * 6.0) - 0.5)) * (1.0 - au);
  leaf *= 1.0 + vein * 1.6;
  /* a book: leather and gold tooling outside, pages inside that glow when it opens */
  vec3 cover = pick(fract(vSeed * 3.7)) * (0.8 + 0.4 * fract(vSeed * 13.0));
  float tool = (1.0 - smoothstep(0.05, 0.08, au)) + smoothstep(0.82, 0.85, au) * (1.0 - smoothstep(0.87, 0.9, au))
    + (smoothstep(0.08, 0.1, v) - smoothstep(0.11, 0.13, v) + smoothstep(0.87, 0.89, v) - smoothstep(0.9, 0.92, v)) * step(au, 0.85);
  float open = smoothstep(0.5, 1.4, vOpen);
  float text = step(0.55, fract(v * 24.0)) * step(0.14, au) * step(au, 0.86) * step(0.12, v) * step(v, 0.88) * step(0.3, fract(au * 3.1 + vSeed * 5.0 + floor(v * 24.0) * 0.37));
  vec3 page = vec3(0.26, 0.19, 0.1) * (0.55 + 0.45 * au);
  vec3 book = gl_FrontFacing ? page : cover * (0.55 + 0.5 * v) + uGold * 0.55 * clamp(tool, 0.0, 1.0);
  vec3 base = mix(leaf, book, m);
  /* lit from within the whirl (its column of light), and by the crystal */
  vec3 K = vAxis - vW; float dk = length(K); K /= max(dk, 1e-4);
  vec3 L = uLight - vW; float dl = length(L); L /= dl;
  /* n faces the eye: a face turned to the column is lit from it; one turned away is a silhouette, edged in gold */
  float nk = dot(n, K), nl = abs(dot(n, L)), near = 1.0 / (1.0 + dk * dk * 9.0);
  float key = max(nk, 0.0) * 2.4 * near, back = max(-nk, 0.0) * near, fill = (0.2 + 0.8 * nl) * 1.0 / (1.0 + dl * dl * 0.6);
  float lit = (0.1 + key + fill) * (1.0 + uFlash * 1.1 + vF * 1.6);
  vec3 c = base * lit * vec3(1.15, 1.0, 0.82) + vec3(0.006, 0.009, 0.024);
  if (gl_FrontFacing) c += (uGoldHi * text * (0.1 + 0.6 * open) + uGold * 0.06 * (1.0 - au) * open) * m * (0.8 + 0.2 * sin(uT * 2.0 + vSeed * 30.0));
  float rim = 1.0 - smoothstep(0.0, fw * 2.0 + 0.07, ed);
  c += mix(uGold, uGoldHi, clamp(vF, 0.0, 1.0)) * rim * (0.12 + 0.6 * key + 2.2 * back + 0.4 * uFlash + 1.4 * vF);
  c = mix(c, vec3(0.006, 0.008, 0.02), 1.0 - exp(-max(vDepth - 3.4, 0.0) * 0.35));
  ${SAFE.replace(/vCol/g, "c")}
  gl_FragColor = vec4(c, alpha);
}`;

/* a column of soft light up the middle of each whirl, as if the knowledge rising there were lit from within */
const PILLAR_VS = `
uniform vec4 uCA[4], uCB[4]; uniform float uI;
varying vec2 vQ;
void main(){
  int ci = int(uI + 0.5);
  vec4 A = uCA[ci], B = uCB[ci];
  vec4 mv = viewMatrix * vec4(A.x, A.y + A.w * 0.5, A.z, 1.0);
  mv.xy += position.xy * vec2(B.y * 1.7, A.w * 1.25);
  gl_Position = projectionMatrix * mv;
  vQ = position.xy * 2.0;
}`;
const PILLAR_FS = `
uniform vec3 uGold; uniform float uA, uFlash, uT, uI;
varying vec2 vQ;
void main(){
  float a = exp(-vQ.x * vQ.x * 7.0) * 0.7 + exp(-vQ.x * vQ.x * 60.0) * 0.5;
  a *= smoothstep(1.0, 0.55, abs(vQ.y)) * (0.85 + 0.15 * sin(vQ.y * 5.0 - uT * 0.8 + uI * 2.0));
  gl_FragColor = vec4(uGold * a * uA * (0.055 + 0.06 * uFlash), 1.0);
}`;

/* the cosmos overhead and behind: stars, and a few nebulae as great soft clouds */
const STAR_VS = `
attribute vec4 aS;                         /* size, twinkle rate, phase, warmth */
uniform float uScale, uA;
uniform float uT;
varying vec3 vCol;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float depth = max(-mv.z, 0.1);
  gl_Position = projectionMatrix * mv;
  float px = aS.x * uScale / depth;
  gl_PointSize = clamp(px, 1.0, 5.0);
  float tw = 0.55 + 0.45 * sin(uT * aS.y + aS.z);
  vec3 c = mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.82, 0.55), aS.w);
  vCol = c * tw * uA * clamp(px, 0.15, 1.0) * 0.55;
}`;
const NEB_VS = `
attribute vec4 aS;                          /* size, seed, r, g */
attribute float aB;                         /* b */
uniform float uScale, uA;
varying vec3 vCol; varying float vSeed;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aS.x * uScale / max(-mv.z, 0.1), 1.0, 1024.0);
  vCol = vec3(aS.z, aS.w, aB) * uA; vSeed = aS.y;
}`;
const NEB_FS = `
varying vec3 vCol; varying float vSeed;
uniform float uT;
${NOISE}
void main(){
  vec2 q = gl_PointCoord - 0.5;
  float r = length(q) * 2.0;
  if (r > 1.0) discard;
  vec2 p = q * 3.0 + vSeed * 7.0;
  float n = n2(p + vec2(uT * 0.01, 0.0)) * 0.6 + n2(p * 2.3 - uT * 0.015) * 0.3 + n2(p * 5.1) * 0.1;
  gl_FragColor = vec4(vCol * pow(1.0 - r, 2.0) * smoothstep(0.3, 0.9, n), 1.0);
}`;
/* motes of dust in the room's air, catching the crystal's light */
const DUST_VS = `
attribute vec4 aD;
uniform float uScale, uA, uFlash;
uniform vec3 uGold, uLight;
uniform float uT;
varying vec3 vCol;
void main(){
  vec3 p = position;
  p.y = mod(p.y + uT * (0.01 + 0.018 * aD.x) + 1.3, 2.8) - 1.3;
  p += vec3(sin(uT * 0.31 + aD.y * 40.0), 0.0, cos(uT * 0.27 + aD.z * 30.0)) * 0.06;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float depth = max(-mv.z, 0.1);
  gl_Position = projectionMatrix * mv;
  float px = (0.004 + 0.006 * aD.w) * uScale / depth;
  float sub = clamp(px, 0.0, 1.0);
  gl_PointSize = clamp(px, 1.0, 7.0);
  float tw = 0.55 + 0.45 * sin(uT * (0.6 + 1.7 * aD.x) + aD.y * 60.0);
  float dl = distance(p, uLight);
  float lit = 0.25 + 1.2 / (1.0 + dl * dl * 1.5) + uFlash / (1.0 + dl * dl);
  vCol = mix(uGold, vec3(0.75, 0.8, 1.0), step(0.75, aD.z)) * 0.3 * lit * tw * sub * sub * uA * smoothstep(0.8, 1.6, depth);
}`;

/* rays of the bloom, from the crystal outward (a radial blur toward it), added into the bloom */
const RAYS_FS = `
uniform sampler2D tSrc; uniform vec2 uC; uniform float uAmt;
varying vec2 vUv;
${GUARD}
void main(){
  vec2 st = (vUv - uC) * (0.9 / 24.0), uv = vUv;
  vec3 acc = vec3(0.0); float w = 1.0;
  for (int i = 0; i < 24; i++) { uv -= st; acc += guard(texture2D(tSrc, uv).rgb) * w; w *= 0.92; }
  gl_FragColor = vec4(acc * (uAmt / 9.0), 1.0);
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
  const tier = soft ? { name: "basic", motes: 6144, nodes: 700, leaves: 200, stars: 900, dust: 200, levels: 0, rays: false, dprMax: 1 }
    : !small && halfRT ? { name: "high", motes: 28672, nodes: 1500, leaves: 720, stars: 3500, dust: 700, levels: 5, rays: true, dprMax: 1.5 }
    : halfRT ? { name: "mid", motes: 16384, nodes: 1100, leaves: 480, stars: 2200, dust: 450, levels: 5, rays: true, dprMax: 1.5 }
    : { name: "low", motes: 10240, nodes: 900, leaves: 320, stars: 1500, dust: 300, levels: 4, rays: false, dprMax: 1.25 };
  const DPR_STEPS = [0.6, 0.75, 1, 1.25, 1.5];
  let dpr = Math.min(o.dpr || 1, tier.dprMax);
  dpr = DPR_STEPS.filter((s) => s <= dpr + 1e-3).pop() || 0.6;
  let bloomOn = tier.levels > 0;

  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(30, W / H, 0.05, 60);
  const col = (h) => new THREE.Color(h);
  const R = rng(20260321);
  const put = (obj, order) => { obj.frustumCulled = false; obj.renderOrder = order; scene.add(obj); return obj; };
  const glow = (vs, fs, uniforms) => new THREE.ShaderMaterial({
    vertexShader: vs, fragmentShader: fs, uniforms, blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false,
  });
  const uT = { value: 0 }, uScale = { value: 800 }, uGold = { value: col(0xe8be68) }, uGoldHi = { value: col(0xf7dfae) };
  const uBlue = { value: col(0x7fa8ff) }, uLight = { value: new V3() }, uFlash = { value: 0 }, uRoom = { value: 0 }, uLib = { value: 0 };
  const uP = { value: [0, 1, 2, 3].map(() => new THREE.Vector4(-99, 0, 1, 300)) };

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

  /* the night */
  put(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    vertexShader: BACK_VS, fragmentShader: BACK_FS, uniforms: { uA: uRoom }, depthTest: false, depthWrite: false,
  })), -10);

  /* the cosmos */
  {
    const n = tier.stars, pos = new Float32Array(n * 3), s = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const z = -3 - Math.pow(R(), 0.7) * 22, spread = 1.4 + (-z) * 0.55;
      pos[i * 3] = (R() * 2 - 1) * spread * 1.3; pos[i * 3 + 1] = -0.6 + Math.pow(R(), 0.8) * spread * 1.4; pos[i * 3 + 2] = z;
      s[i * 4] = 0.012 + Math.pow(R(), 6) * 0.05; s[i * 4 + 1] = 0.5 + R() * 2.5; s[i * 4 + 2] = R() * 60; s[i * 4 + 3] = R() < 0.25 ? 1 : 0;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("aS", new THREE.BufferAttribute(s, 4));
    put(new THREE.Points(g, glow(STAR_VS, MOTE_FS, { uT, uScale, uA: uRoom })), -6);
    /* nebulae, in the painting's own colours */
    const NB = [[-4.5, 4.2, -12, 7, 0.5, 0.22, 0.2], [5, 5.5, -14, 8, 0.45, 0.2, 0.28], [-7.5, 1.0, -11, 6, 0.12, 0.2, 0.5],
      [7.5, 0.6, -12, 6.5, 0.15, 0.22, 0.5], [0.8, 7.5, -15, 9, 0.35, 0.18, 0.35], [-2.5, 6.5, -10, 5, 0.18, 0.26, 0.55]];
    const np = new Float32Array(NB.length * 3), ns = new Float32Array(NB.length * 4), nb = new Float32Array(NB.length);
    NB.forEach((q, i) => { np.set(q.slice(0, 3), i * 3); ns.set([q[3], R() * 10, q[4] * 0.06, q[5] * 0.06], i * 4); nb[i] = q[6] * 0.06; });
    const ng = new THREE.BufferGeometry();
    ng.setAttribute("position", new THREE.BufferAttribute(np, 3)); ng.setAttribute("aS", new THREE.BufferAttribute(ns, 4)); ng.setAttribute("aB", new THREE.BufferAttribute(nb, 1));
    put(new THREE.Points(ng, glow(NEB_VS, NEB_FS, { uT, uScale, uA: uRoom })), -7);
  }

  /* the leaves and books: one grid, drawn for every one of them, twice (behind the painting's plane, and in front) */
  const leafGeo = new THREE.InstancedBufferGeometry(), uSizeK = { value: 1 }, uCA = { value: [0, 1, 2, 3].map(() => new THREE.Vector4(9, 0, 0, 1)) }, uCB = { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0.1, 0.3, 2, 1)) };
  {
    const CU = 9, CV = 7, uv = [], idx = [];
    for (let j = 0; j < CV; j++) for (let i = 0; i < CU; i++) uv.push(i / (CU - 1) * 2 - 1, j / (CV - 1));
    for (let j = 0; j < CV - 1; j++) for (let i = 0; i < CU - 1; i++) { const a = j * CU + i; idx.push(a, a + 1, a + CU, a + 1, a + CU + 1, a + CU); }
    const n = tier.leaves, g = leafGeo, iA = new Float32Array(n * 4), iB = new Float32Array(n * 4);
    g.setAttribute("aUV", new THREE.BufferAttribute(new Float32Array(uv), 2));
    g.setIndex(idx);
    for (let i = 0; i < n; i++) {
      iA.set([i % 4, R(), 1.0, (0.1 + R() * 0.05) * (i % 4 < 2 ? 1.15 : 1.0)], i * 4);
      iB.set([R(), R(), R(), R()], i * 4);
    }
    g.setAttribute("iA", new THREE.InstancedBufferAttribute(iA, 4));
    g.setAttribute("iB", new THREE.InstancedBufferAttribute(iB, 4));
    g.instanceCount = n;
    for (const side of [0, 1]) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: LEAF_VS, fragmentShader: LEAF_FS, transparent: true, depthTest: true, depthWrite: true, side: THREE.DoubleSide,
        extensions: { derivatives: true },
        uniforms: { uT, uP, uCA, uCB, uLight, uFlash, uGold, uGoldHi, uA: uLib, uSizeK, uSide: { value: side }, uFocus: { value: D } },
      });
      put(new THREE.Mesh(g, mat), side ? 7 : -3);
    }
    const pg = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 4; i++) put(new THREE.Mesh(pg, glow(PILLAR_VS, PILLAR_FS, { uT, uCA, uCB, uGold, uFlash, uA: uLib, uI: { value: i } })), -5);
  }

  /* the painting */
  const picU = {
    tPic: { value: tex }, uT, uP, uGold, uRev: { value: -1 }, uDev: { value: 0 }, uBlink: { value: 0 }, uDimC: { value: 1 },
    uPalm: { value: new THREE.Vector2(PALM[0], PALM[1]) },
    uEye0: { value: new THREE.Vector2(OWL_EYES[0][0], OWL_EYES[0][1]) }, uEye1: { value: new THREE.Vector2(OWL_EYES[1][0], OWL_EYES[1][1]) },
  };
  put(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    vertexShader: PIC_VS, fragmentShader: PIC_FS, uniforms: picU, transparent: true, depthTest: false, depthWrite: false,
  })), 0);

  /* the dust */
  {
    const n = tier.dust, pos = new Float32Array(n * 3), d = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (R() * 2 - 1) * 1.15; pos[i * 3 + 1] = R() * 2.8 - 1.3; pos[i * 3 + 2] = -0.4 + R() * 2.3;
      for (let k = 0; k < 4; k++) d[i * 4 + k] = R();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("aD", new THREE.BufferAttribute(d, 4));
    put(new THREE.Points(g, glow(DUST_VS, MOTE_FS, { uT, uScale, uA: uRoom, uFlash, uLight, uGold })), 8);
  }

  /* Merlyn's circuitry */
  const net = buildNetwork(o.pixels, { nodes: tier.nodes, seed: 11 });
  const M = net.kind.length;
  const netU = {
    uT, uP, uScale, uGold, uGoldHi, uBlue, uRes: { value: new THREE.Vector2(1, 1) }, uWidth: { value: 1.6 }, uLift: { value: 0.16 },
    uBuild: { value: -1 }, uBase: { value: 0.0 }, uMax: { value: Math.max(net.maxDist, 1e-3) }, uPtr: { value: new THREE.Vector2(9, 9) },
  };
  if (M) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("corner", new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, 1, -1, 1, 1]), 2));
    g.setIndex([0, 2, 1, 1, 2, 3]);
    const iA = new Float32Array(M * 3), iB = new Float32Array(M * 3), iCA = new Float32Array(M * 3), iCB = new Float32Array(M * 3), iK = new Float32Array(M * 4);
    for (let e = 0; e < M; e++) {
      const a = net.edges[e * 2], b = net.edges[e * 2 + 1];
      iA.set(toWorld(net.x[a], net.y[a], NZ), e * 3); iB.set(toWorld(net.x[b], net.y[b], NZ), e * 3);
      iCA.set(net.col.subarray(a * 3, a * 3 + 3), e * 3); iCB.set(net.col.subarray(b * 3, b * 3 + 3), e * 3);
      iK.set([net.dist[a], net.dist[b], net.kind[e], R()], e * 4);
    }
    for (const [name, arr, sz] of [["iA", iA, 3], ["iB", iB, 3], ["iCA", iCA, 3], ["iCB", iCB, 3], ["iK", iK, 4]]) g.setAttribute(name, new THREE.InstancedBufferAttribute(arr, sz));
    g.instanceCount = M;
    put(new THREE.Mesh(g, glow(LINE_VS, LINE_FS, netU)), 4);
  }
  {
    const pos = new Float32Array(net.n * 3), aN = new Float32Array(net.n * 4);
    for (let k = 0; k < net.n; k++) { pos.set(toWorld(net.x[k], net.y[k], NZ), k * 3); aN.set([net.dist[k], net.eye[k], R(), R()], k * 4); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("aN", new THREE.BufferAttribute(aN, 4));
    put(new THREE.Points(g, glow(NODE_VS, GLOW_FS, netU)), 5);
  }

  /* the swarm: the keepers (the crystal that stays) first, then the motes that draw the circuitry, along its lines */
  const N = tier.motes, NK = Math.round(N * 0.2);
  const aR = new Float32Array(N * 4), aT = new Float32Array(N * 3), aC = new Float32Array(N * 3), aK = new Float32Array(N * 2);
  {
    const acc = new Float32Array(M);
    let tot = 0;
    for (let e = 0; e < M; e++) { const a = net.edges[e * 2], b = net.edges[e * 2 + 1]; tot += Math.hypot(net.x[a] - net.x[b], net.y[a] - net.y[b]) * (net.kind[e] ? 0.4 : 1); acc[e] = tot; }
    for (let i = 0; i < N; i++) {
      for (let k = 0; k < 4; k++) aR[i * 4 + k] = R();
      if (i < NK) { aK[i * 2] = 1; continue; }
      let x, y, dd, c;
      if (!M || R() < 0.3) {
        const k = Math.floor(R() * net.n); x = net.x[k]; y = net.y[k]; dd = net.dist[k]; c = k;
      } else {
        const u = R() * tot;
        let lo = 0, hi = M - 1;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (acc[mid] < u) lo = mid + 1; else hi = mid; }
        const a = net.edges[lo * 2], b = net.edges[lo * 2 + 1], s = R();
        x = mix(net.x[a], net.x[b], s); y = mix(net.y[a], net.y[b], s); dd = mix(net.dist[a], net.dist[b], s); c = s < 0.5 ? a : b;
      }
      aT.set(toWorld(x, y, NZ), i * 3);
      aC.set(net.col.subarray(c * 3, c * 3 + 3), i * 3);
      aK[i * 2] = 0; aK[i * 2 + 1] = 0.25 + 1.0 * dd / netU.uMax.value + R() * 0.25;
    }
  }
  const mg = new THREE.BufferGeometry();
  mg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  mg.setAttribute("aR", new THREE.BufferAttribute(aR, 4));
  mg.setAttribute("aForm", new THREE.BufferAttribute(formTargets(N, V3, R), 4));
  mg.setAttribute("aT", new THREE.BufferAttribute(aT, 3));
  mg.setAttribute("aC", new THREE.BufferAttribute(aC, 3));
  mg.setAttribute("aK", new THREE.BufferAttribute(aK, 2));
  const moteU = {
    uTau: { value: 0 }, uT, uScale, uSize: { value: 0.0045 }, uI: { value: 0.16 * Math.sqrt(65536 / N) }, uCS: { value: 0.3 },
    uKeep: { value: 1 }, uPulse: { value: 0 }, uC: { value: new V3() }, uRot: { value: new THREE.Matrix3() }, uRotH: { value: new THREE.Matrix3() },
    uAmber: { value: col(0xc98a3a) }, uGold, uGoldHi,
  };
  put(new THREE.Points(mg, glow(MOTE_VS, MOTE_FS, moteU)), 6);

  /* ---------- the light chain: as the journey's, with rays of the bloom from the crystal ---------- */
  const post = new THREE.Scene(), postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false; post.add(quad);
  const pass = (fs, uniforms, extra) => new THREE.ShaderMaterial(Object.assign({ vertexShader: QUAD_VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false }, extra || {}));
  const preMat = pass(PRE_FS, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThr: { value: 0.75 } });
  const downMat = pass(DOWN_FS, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
  const upMat = pass(UP_FS, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });
  const raysMat = pass(RAYS_FS, { tSrc: { value: null }, uC: { value: new THREE.Vector2(0.5, 0.5) }, uAmt: { value: 0.2 } }, { blending: THREE.AdditiveBlending, transparent: true });
  const finMat = pass(FINISH_FS, { tScene: { value: null }, tBloom: { value: null }, uBloom: { value: 0.7 }, uTime: uT, uRes: { value: new THREE.Vector2(1, 1) } });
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
      if (tier.rays && n > 1) { raysMat.uniforms.tSrc.value = mips[1].texture; draw(raysMat, mips[0]); }
    }
    finMat.uniforms.tScene.value = rtScene.texture;
    finMat.uniforms.tBloom.value = mips[0].texture;
    const b = finMat.uniforms.uBloom.value;
    if (!bloomOn) finMat.uniforms.uBloom.value = 0;
    draw(finMat, null, true);
    finMat.uniforms.uBloom.value = b;
  }

  /* ---------- framing: the whole painting on a wide screen, the whirls down both sides; on a tall one, most of it, the whirls under it ---------- */
  let halfH = 1, shiftX = 0, tanH = 0.3;
  function sizes() {
    const w = Math.max(1, Math.round(W * dpr)), h = Math.max(1, Math.round(H * dpr));
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    rtScene.setSize(w, h);
    for (let i = 0; i < mips.length; i++) mips[i].setSize(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1)));
    finMat.uniforms.uRes.value.set(w, h);
    netU.uRes.value.set(w / 2, h / 2);
    netU.uWidth.value = 1.5 * Math.max(1, dpr);
    uScale.value = h / (2 * tanH);
  }
  function layout() {
    const A = W / H;
    halfH = Math.max(1.0, 0.72 / A);
    shiftX = A < 0.9 ? -0.05 : 0;
    tanH = halfH / D;
    cam.aspect = A;
    cam.fov = 2 * Math.atan(tanH) * 180 / Math.PI;
    cam.setViewOffset(W, H, (shiftX / (halfH * A)) * W / 2, 0, W, H);
    cam.updateProjectionMatrix();
    sizes();
    whirls(A);
  }
  /* where the whirls of leaves and books stand: in the screen's room beside the painting (or under it), near and far */
  function whirls(A) {
    uSizeK.value = A >= 1.0 ? 1 : 0.6;
    leafGeo.instanceCount = Math.round(tier.leaves * (A >= 1.0 ? 1 : 0.6));
    const hw = halfH * A, put4 = (i, xs, ys, z, hs, rin, rout, turns, dir) => {
      const k = (D - z) / D;
      uCA.value[i].set(xs * k, ys * k, z, hs * k);
      uCB.value[i].set(rin * k, rout * k, turns, dir);
    };
    if (A >= 1.0) {
      const band = Math.max(0.3, hw - 1);
      for (const sd of [-1, 1]) {
        const i = sd < 0 ? 0 : 1;
        put4(i, sd * (1 + band * 0.55), -halfH * 1.05, 0.4, halfH * 2.1, band * 0.17, band * 0.45, 2, sd);
        put4(i + 2, sd * (1 + band * 0.12), -halfH * 1.0, -2.6, halfH * 2.0, band * 0.12 + 0.06, band * 0.3 + 0.12, 3, -sd);
      }
    } else {
      /* a tall screen: low whirls on the floor under the painting, near and far */
      const room = Math.max(0.2, halfH - 1), foot = -halfH * 0.97;
      put4(0, -hw * 0.3, foot, 0.25, room * 0.5, hw * 0.12, hw * 0.4, 1, 1);
      put4(1, hw * 0.35, foot, -0.3, room * 0.45, hw * 0.12, hw * 0.42, 1, -1);
      put4(2, hw * 0.05, foot + room * 0.05, -1.1, room * 0.5, hw * 0.18, hw * 0.55, 1, -1);
      put4(3, -hw * 0.55, foot + room * 0.1, -2.0, room * 0.7, hw * 0.2, hw * 0.6, 1, 1);
    }
  }
  layout();

  /* the crystal: from where the journey left it, across to his hand, a little in front of the painting */
  const C1 = new V3(...toWorld(PALM[0], PALM[1] - 0.003, 0.12));
  const S1 = 0.255 * (D - C1.z) / D / 2.4;
  const C0 = C1.clone(), S0 = { v: S1 * 3 };
  if (o.from) {
    const f = o.from, zc = 0.3;
    const ndc = new V3((f.x / W) * 2 - 1, 1 - (f.y / H) * 2, 0.5);
    cam.position.set(0, 0, D); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
    ndc.unproject(cam);
    const dir = ndc.sub(cam.position).normalize();
    C0.copy(cam.position).addScaledVector(dir, (zc - cam.position.z) / dir.z);
    S0.v = f.unit * (2 * tanH * (D - zc) / H);
  }
  const spin0 = 0.62 + 0.16 * ((o.jt || 6.4) - 5.9 - 0.5);

  const rotM = new THREE.Matrix4(), rotE = new THREE.Euler();
  const tiltH = new THREE.Matrix4().makeRotationX(Math.atan2(0.225, 0.974));
  const aim = { x: 0, y: 0 }, eye = { x: 0, y: 0 }, ptr = { x: 9, y: 9 }, ray = new V3(), cp = new V3(), cc = new V3();
  let tau = 0, clock = 0, dead = false, slot = 0, firstFire = false, lastBlink = 0, nextBlink = 2.5, lastWave = 0, pulseAt = -9;

  /* a firing, from the crystal: strength, speed (picture widths a second), sharpness of its front */
  function fireAt(t0, s, v, w) { uP.value[slot].set(t0, s, v, w); slot = (slot + 1) % 4; }

  function update(dt) {
    uT.value = clock;
    moteU.uTau.value = tau;
    /* the crystal crosses to his hand and settles, still turning */
    const kc = sm(0.15, 2.1, tau);
    moteU.uC.value.lerpVectors(C0, C1, kc);
    moteU.uC.value.y += Math.sin(Math.PI * kc) * 0.12 + Math.sin(clock * 0.9) * 0.006 * kc;
    moteU.uCS.value = mix(S0.v, S1, kc);
    const spin = spin0 + 0.16 * tau + 0.12 * Math.max(0, tau - 2.5);
    rotE.set(0.36, spin, 0.1, "ZXY");
    moteU.uRot.value.setFromMatrix4(rotM.makeRotationFromEuler(rotE));
    rotE.set(0.36, -spin * 0.45, 0.1, "ZXY");
    moteU.uRotH.value.setFromMatrix4(rotM.makeRotationFromEuler(rotE).multiply(tiltH));
    uLight.value.copy(moteU.uC.value);

    /* the swarm draws the circuitry out from the crystal; it fires; the painting and the room appear in its light */
    netU.uBuild.value = (tau - 1.0) / 1.2 * netU.uMax.value;
    netU.uBase.value = 0.5 * sm(0.9, 2.4, tau) * (1 - 0.4 * sm(T_FIRE, T_REST, tau));
    if (o.freezeAt != null) uP.value[0].set((o.jt || 0) + T_FIRE, 1.0, 0.8, 260);
    else if (!firstFire && tau >= T_FIRE) { firstFire = true; fireAt(clock, 1.0, 0.8, 260); lastWave = clock; }
    picU.uRev.value = (tau - T_FIRE - 0.15) * 0.8 - 0.05;
    picU.uDev.value = sm(T_FIRE - 0.3, T_FIRE + 0.3, tau);
    picU.uDimC.value = mix(1, 0.5, sm(T_FIRE, T_FIRE + 1, tau));
    uRoom.value = sm(0.5, T_REST - 0.5, tau);
    uLib.value = sm(T_FIRE - 0.4, T_REST, tau);
    mg.setDrawRange(0, tau > 3.6 ? NK : N);
    /* at rest, now and then, a soft wave */
    if (o.freezeAt == null && tau > T_REST + 2 && clock - lastWave > 9 && clock - pulseAt > 6) { lastWave = clock; fireAt(clock, 0.45, 0.6, 160); }
    let flash = 0;
    for (const q of uP.value) { const age = clock - q.x; if (age >= 0 && age < 4) flash += q.y * sm(0, 0.15, age) * Math.exp(-age * 1.3); }
    uFlash.value = flash;
    const pa = clock - pulseAt;
    moteU.uPulse.value = pa < 3 ? sm(0, 0.1, pa) * Math.exp(-pa * 1.6) : 0;
    moteU.uKeep.value = mix(1, 0.6, kc);

    /* Archimedes blinks, every few seconds */
    if (o.freezeAt == null && clock - lastBlink > nextBlink && tau > T_REST - 1) { lastBlink = clock; nextBlink = 4 + R() * 5; }
    const ba = clock - lastBlink;
    picU.uBlink.value = lastBlink > 0 && ba < 0.34 ? 0.8 * Math.sin(Math.PI * ba / 0.34) : 0;

    /* the eye drifts, and leans toward the pointer: the shelves, the stars and the circuitry move; the painting does not stretch */
    const f = 1 - Math.exp(-dt * 2.2);
    eye.x += (aim.x - eye.x) * f; eye.y += (aim.y - eye.y) * f;
    const calm = sm(1.0, 4.0, tau);
    cam.position.set(
      (Math.sin(clock * 0.13) * 0.12 + eye.x * 0.3) * calm,
      (Math.cos(clock * 0.1) * 0.06 + eye.y * 0.15) * calm,
      D - 0.08 * sm(0.5, 6, tau));
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    /* the pointer, on the painting: the circuitry under it glows */
    if (ptr.x < 5) {
      ray.set(ptr.x, ptr.y, 0.5).unproject(cam).sub(cam.position).normalize();
      cp.copy(cam.position).addScaledVector(ray, (NZ - cam.position.z) / ray.z);
      netU.uPtr.value.set(cp.x, cp.y);
    }
    /* rays from the crystal, and the bloom, swell when it fires */
    cc.copy(moteU.uC.value).project(cam);
    raysMat.uniforms.uC.value.set(cc.x * 0.5 + 0.5, cc.y * 0.5 + 0.5);
    raysMat.uniforms.uAmt.value = 0.22 + 0.3 * Math.min(1.2, flash);
    finMat.uniforms.uBloom.value = 0.6 + 0.12 * Math.min(1.2, flash) + 0.25 * moteU.uPulse.value;
  }

  function step(dt) {
    if (dead) return;
    if (o.freezeAt != null) { tau = o.freezeAt; clock = (o.jt || 0) + tau; } else { tau += dt; clock += dt; }
    update(dt || 0);
    renderAll();
  }

  let raf = 0, last = 0, frames = 0, acc = 0, slow = 0, moved = -9;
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
  /* at rest, with the pointer still and nothing firing, a calmer rate: the room only breathes */
  function tick(now) {
    if (dead) return;
    raf = requestAnimationFrame(tick);
    const gap = now - last;
    if (tau > T_REST + 1 && clock - moved > 2 && uFlash.value < 0.05 && gap < 30) return;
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
    info() { return { tier: tier.name, dpr, bloom: bloomOn, halfFloat: halfRT, motes: N, keepers: NK, nodes: net.n, lines: M, tau }; },
    start() {
      last = performance.now();
      step(0);
      if (broken) { setTimeout(() => { if (o.onFail) o.onFail("shader error"); }, 0); return; }
      raf = requestAnimationFrame(tick);
    },
    /* straight to the room at rest (the circuitry has just fired) */
    skip() {
      if (o.freezeAt == null && tau < T_REST) {
        const d = T_REST - tau; tau += d; clock += d;
        if (!firstFire) { firstFire = true; fireAt(clock - 0.2, 1.0, 0.9, 260); lastWave = clock; }
      }
    },
    /* the pointer, from -1 to 1 across the screen (y up) */
    pointer(x, y) { aim.x = clamp(x, -1, 1); aim.y = clamp(y, -1, 1); ptr.x = aim.x; ptr.y = aim.y; moved = clock; },
    /* a click: the circuitry fires from the crystal */
    pulse() {
      if (tau > T_FIRE + 0.4 && clock - pulseAt > 0.5) { pulseAt = clock; moved = clock; fireAt(clock, 1.1, 0.95, 320); }
    },
    resize(w, h) { W = w; H = h; layout(); },
    dispose() {
      if (dead) return;
      dead = true;
      if (raf && typeof cancelAnimationFrame !== "undefined") cancelAnimationFrame(raf);
      if (o.canvas && o.canvas.removeEventListener) o.canvas.removeEventListener("webglcontextlost", lost);
      for (const sc of [scene, post]) sc.traverse((obj) => { if (obj.geometry) obj.geometry.dispose(); if (obj.material) obj.material.dispose(); });
      for (const m of [preMat, downMat, upMat, raysMat, finMat]) m.dispose();
      tex.dispose(); rtScene.dispose(); mips.forEach((m) => m.dispose());
      renderer.dispose();
      if (renderer.forceContextLoss) renderer.forceContextLoss();
    },
  };
}
