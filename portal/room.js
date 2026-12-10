/* The room: Merlyn and Archimedes, entered. The swarm that carried you through the wood arrives as its crystal; the
   crystal crosses to Merlyn's open hand, and on the way most of the swarm leaves it to draw his circuitry
   (portal/network.js: the gold traces and blue-white constellation lines of his robe, his face and his hat, found in
   the picture, as nodes and the lines between them). The circuitry fires, out from the crystal like a nervous system,
   lifting off him toward you, up through his face and into the stars of his eyes; and in its light he appears.
   A click or tap fires it again.

   Merlyn is a cut-out (portal/figures/, placed by portal/figures.js) on his own plane; Archimedes, on his shoulder,
   is gold motes sampled from his own picture, and now and then flies as a murmuration (portal/flock.js) and settles
   back into himself. Everything else is built here: still dark water out to a misty horizon, that Merlyn stands in
   (its surface and a low mist take his edge) and that holds him, the crystal's glow and the sky, where a firing runs
   as a slow ring; an open night sky of breathing nebulae and stars; fireflies of the night wood in the dark and in
   the water; far constellations that join, for a moment, as a firing passes them. The crystal's light rims his
   edges, warm toward it and cool from the sky.

   The figures stay flat and are never stretched; the depth is in real things around them. The eye drifts, and
   follows the pointer, a little.

   One light chain, as the journey's (portal/journey.js): a guard against bad pixels, bloom, then rays of the bloom
   from the crystal (a radial blur), vignette, shoulder and grain. Every frame is a function of time (freezeAt shows
   one moment). The water reflects the frame before (a half-size copy of the scene), so it costs one small pass.

   createRoom(THREE, { canvas | renderer, width, height, dpr, pixels, figures, mask, owlPoints, from, jt, freezeAt, onFail })
   (pixels: the picture's, for the circuitry; figures: { merlyn, archimedes } images; mask(x, y): where Merlyn is;
   owlPoints: Archimedes' motes, from his picture)
   returns { start, step, skip, resize, pointer, pulse, dispose, time, info }. */
import { QUAD_VS, GUARD, PRE_FS, DOWN_FS, UP_FS, FINISH_FS, formTargets, rng } from "./journey.js";
import { buildNetwork, PALM } from "./network.js";
import { FIGURES, REF, GAP } from "./figures.js";
import { createFlock } from "./flock.js";
import { createVariants, DOF_GLSL } from "./variants.js";   /* pass-7 variant: preview only */
export { variantOf, merlynPointsOf } from "./variants.js";   /* pass-7 variant */
export { FIGURES, REF, GAP };

export const T_REST = 4.6;
export { OWL_EYES };                /* the room is whole and still */
export const T_FIRE = 2.3;                /* the circuitry first fires */
const D = 3.2;                            /* the resting eye's distance from Merlyn */
const NZ = 0.02;                          /* the circuitry rests just in front of him */
const ZO = 0.1;                           /* Archimedes, on his shoulder, a little nearer */
const OWL_NECK = [0.33, 0.392];           /* where Archimedes' head turns, on his own plane */
const OWL_EYES = [[0.3016, 0.3416], [0.3504, 0.3469]];   /* Archimedes' eyes, on the picture (his blink) */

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

/* a figure, flat: its colour and its alpha from one packed image (portal/figures.js), lit at its edges */
const FIG_VS = `attribute vec2 aSq; varying vec2 vSq; void main(){ vSq = aSq; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FIG_FS = `
uniform sampler2D tFig;
uniform vec4 uRect;                         /* where the cut-out sits on the picture: x, y, w, h (0…1, y down) */
uniform vec4 uB;                            /* its plane's bounds, the same way (x0, y0, x1, y1) */
uniform vec3 uK;                            /* w/W, h/H, (h + GAP)/H: the colour above, the alpha below */
uniform float uMe, uOwl, uRev, uDev, uBlink, uFlash, uTilt, uGone, uVeil, uWL, uWLW, uGrain;
uniform vec4 uSpare;                        /* pass-7 variant: where his foot ends (width, grain, and his hand spared) */   /* ...; the water's surface, on the picture */   /* this layer holds Merlyn; it holds Archimedes; his head's tilt; gone to light */
uniform vec2 uPalm, uEye0, uEye1;
uniform vec3 uGold, uGoldHi;
varying vec2 vSq;
${NOISE}
${FIRE}
vec2 tOf(vec2 p){ return clamp((p - uRect.xy) / uRect.zw, 0.0, 1.0); }
vec3 colAt(vec2 p, float b){ vec2 t = tOf(p); return texture2D(tFig, vec2(t.x * uK.x, 1.0 - t.y * uK.y), b).rgb; }
float alphaAt(vec2 p, float b){ vec2 t = tOf(p); return texture2D(tFig, vec2(t.x * uK.x, 1.0 - uK.z - t.y * uK.y), b).r; }
float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float glints(vec2 p){
  vec2 g = p * 260.0, i = floor(g), f = fract(g) - 0.5;
  float h = hash(i);
  vec2 o = vec2(hash(i + 7.1), hash(i + 3.3)) - 0.5;
  return smoothstep(0.32, 0.0, length(f - o * 0.5)) * smoothstep(0.86, 1.0, h);
}
vec3 lid(vec3 c, vec2 p, vec2 e){
  /* the owl's lids come down from above: the plumage just over the eye, slid down across it, with a curved, shadowed
     edge */
  vec2 q = (p - e) / vec2(0.0145, 0.013);
  float r = dot(q, q);
  if (r > 1.6 || uBlink <= 0.0) return c;
  float below = -1.0 + 2.2 * uBlink + 0.3 * q.x * q.x - q.y;
  if (below < 0.0) return c;
  vec3 f = mix(colAt(p - vec2(0.0, 0.024 * uBlink + 0.006), 0.8), colAt(e + vec2(q.x * 0.018, -0.03), 2.0), 0.3) * 0.88;
  f *= mix(0.5, 1.0, smoothstep(0.0, 0.4, below));
  return mix(c, f, smoothstep(0.0, 0.1, below) * (1.0 - smoothstep(0.9, 1.5, r)));
}
void main(){
  vec2 p = vSq;
  /* Archimedes' head turns a touch about his neck: his head, softly, not his body */
  if (uTilt != 0.0) {
    vec2 q = p - vec2(${OWL_NECK[0]}, ${OWL_NECK[1]});
    float wgt = 1.0 - smoothstep(0.035, 0.085, length((p - vec2(0.327, 0.338)) * vec2(1.0, 1.15)));
    wgt *= smoothstep(0.012, -0.012, q.y);
    float an = -uTilt * wgt, ca = cos(an), sa = sin(an);
    p = vec2(${OWL_NECK[0]}, ${OWL_NECK[1]}) + vec2(ca * q.x - sa * q.y, sa * q.x + ca * q.y);
  }
  vec2 tr = (p - uRect.xy) / uRect.zw;
  float inR = step(0.0, tr.x) * step(tr.x, 1.0) * step(0.0, tr.y) * step(tr.y, 1.0);
  float n = n2(p * 11.0) * 0.7 + n2(p * 29.0) * 0.3;
  /* where the picture's frame cut his robe, it fades into the dark instead */
  float keep = mix(1.0, smoothstep(0.0, 0.07, p.x - uRect.x + (n - 0.5) * 0.04), uMe * step(uRect.x, 0.004));
  /* and he stands in the water: below its surface, nothing of him (the water and its mist take the edge) */
  float cutY = (p.y - uWL) / uWLW, cutG = cutY + (n2(p * 230.0) * 0.45 + n2(p * 70.0) * 0.3 + n2(p * 21.0) * 0.25 - 0.5) * 1.1 - 0.4;
  float cutK = uGrain > 0.5 ? smoothstep(-0.08, 0.08, cutG) : smoothstep(-1.0, 0.08, cutY + (n - 0.5) * 0.5);
  if (uSpare.z > 0.0) cutK *= smoothstep(0.7, 1.1, length((p - uSpare.xy) / uSpare.zw));
  keep *= 1.0 - cutK;
  float a = alphaAt(p, 0.0) * inR * keep, a1 = alphaAt(p, 2.5) * keep, a2 = alphaAt(p, 3.5) * keep;
  float bnd = min(min(p.x - uB.x, uB.z - p.x), min(p.y - uB.y, uB.w - p.y));
  vec3 c = colAt(p, 0.0);
  if (uOwl > 0.5) { c = lid(c, p, uEye0); c = lid(c, p, uEye1); }
  float owl = uOwl * (1.0 - smoothstep(0.8, 1.0, length((p - vec2(0.27, 0.46)) / vec2(0.13, 0.2))));
  float me = uMe * (1.0 - owl), L = lum(c);
  /* stars twinkle in his robe */
  float pk = smoothstep(0.03, 0.2, L - lum(colAt(p, 3.0)) * 1.3) * me;
  float h = hash(floor(p * 640.0));
  c *= 1.0 + pk * (0.5 + 0.5 * sin(uT * (0.7 + 2.3 * h) + h * 50.0) - 0.3) * 0.9;
  /* the firing lights his own gold as it passes */
  float d = distance(p * vec2(1.0, 1.1), uPalm * vec2(1.0, 1.1)) * 1.25;
  float f = fire(d);
  float gold = smoothstep(0.015, 0.08, c.r - c.b) * smoothstep(0.02, 0.2, L) * me;
  c += c * gold * f * 1.4 + uGold * f * 0.01;
  /* the crystal's light on him, around it, breathing with it */
  vec2 hq = (p - uPalm) / vec2(0.07, 0.08);
  float br = 1.0 + 0.45 * uFlash + 0.1 * sin(uT * 1.3);
  c += c * uGold * (0.25 * exp(-dot(hq, hq) * 0.6) + 0.5 * exp(-dot(hq, hq) * 3.0)) * uMe * br;
  /* its edges: rim light, warm on the side toward the crystal, cool from the sky above */
  vec2 e = vec2(0.004, 0.0);
  vec2 g = vec2(alphaAt(p + e.xy, 2.5) - alphaAt(p - e.xy, 2.5), alphaAt(p + e.yx, 2.5) - alphaAt(p - e.yx, 2.5));
  vec2 outw = -g / max(length(g), 1e-4);
  vec2 toC = uPalm - p; float dc = length(toC); toC /= max(dc, 1e-4);
  float rimK = clamp(a * (1.0 - a1) * 2.4, 0.0, 1.0) * smoothstep(0.0, 0.02, length(g));
  float warm = pow(max(dot(outw, toC), 0.0), 2.0) / (1.0 + dc * dc * 14.0) * (1.0 + 0.8 * uFlash) * (0.5 + 0.5 * uMe);
  float sky = max(-outw.y, 0.0);
  c += (uGold * warm * 1.1 + vec3(0.42, 0.58, 1.0) * sky * 0.16) * rimK;
  /* and a breath of glow outside them */
  vec3 halo = (vec3(0.2, 0.3, 0.62) * 0.03 + uGold * 0.25 / (1.0 + dc * dc * 30.0) * (1.0 + uFlash)) * a2 * (1.0 - a) * smoothstep(0.0, 0.025, bnd);
  /* he appears behind the firing, out from his palm, behind a line of glints */
  float dd = d + (n - 0.5) * 0.14;
  float rv = 1.0 - smoothstep(uRev - 0.18, uRev, dd);
  float rim = exp(-pow((dd - uRev + 0.035) * 42.0, 2.0)) * step(0.0, uRev) * (1.0 - smoothstep(1.3, 1.6, uRev));
  vec3 gl = vec3(1.0, 0.86, 0.6) * rim * (0.04 + 2.4 * glints(p)) * smoothstep(0.05, 0.4, a1);
  float vis = clamp(rv + rim * 0.5, 0.0, 1.0) * uDev;
  /* Archimedes goes to light, and comes back from it, in grains */
  float gn = n2(p * 140.0) * 0.6 + n2(p * 37.0) * 0.4;
  vis *= 1.0 - smoothstep(gn - 0.12, gn, uGone * 1.15 - 0.05);
  gl += uGoldHi * 0.6 * exp(-pow((gn - uGone * 1.15 + 0.08) * 18.0, 2.0)) * step(0.001, uGone) * step(uGone, 0.999) * a;
  /* pass-7 variant (dissolve): where he breaks into motes, the break glows gold and blue */
  if (uGrain > 0.5) gl += mix(uGold, vec3(0.4, 0.58, 1.0), smoothstep(0.4, 0.6, n2(p * 60.0))) * exp(-cutG * cutG * 500.0) * alphaAt(p, 0.0) * inR * 0.3 * uDev
    * (uSpare.z > 0.0 ? smoothstep(0.7, 1.1, length((p - uSpare.xy) / uSpare.zw)) : 1.0);
  c = clamp(c, 0.0, 16.0);
  gl_FragColor = vec4((c * a + halo) * vis + gl, a * vis);
  /* the owl of motes' shadow: only a soft darkness in his shape, for his light to sit in */
  if (uVeil >= 0.0) gl_FragColor = vec4(0.0, 0.0, 0.0, a1 * uVeil * uDev);
}`;

/* the circuitry's lines: each an instanced ribbon a few pixels wide, drawn between its two nodes (the technique of
   three.js's fat lines, written small); the firing runs along it by the distance from the crystal at either end,
   and lifts it off him toward the eye */
/* pass-7 variant: the circuitry ends where Merlyn does, on a ground other than the water */
const NETCUT = `
uniform vec4 uNCut, uNSpare;
float netKeep(vec3 w){
  if (uNCut.z < 0.5) return 1.0;
  vec2 p = vec2((w.x + 1.0) * 0.5, (1.0 - w.y) * 0.5);
  float k = smoothstep(-0.7, 0.5, (p.y - uNCut.x) / uNCut.y);
  if (uNSpare.z > 0.0) k *= smoothstep(0.7, 1.1, length((p - uNSpare.xy) / uNSpare.zw));
  return 1.0 - k;
}`;
const LINE_VS = `
attribute vec2 corner;                    /* along (0…1), across (-1…1) */
attribute vec3 iA, iB, iCA, iCB;
attribute vec4 iK;                        /* distance at A, at B, kind (1 = a faint link), random */
uniform vec2 uRes; uniform float uWidth, uLift, uBuild;
varying vec3 vCol; varying float vSide, vDist, vKind, vRnd, vBuilt, vKeep;
${FIRE}
${NETCUT}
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
  vKeep = netKeep(mix(iA, iB, corner.x));
}`;
const LINE_FS = `
uniform vec3 uGold, uGoldHi, uBlue; uniform float uBase, uMax;
varying vec3 vCol; varying float vSide, vDist, vKind, vRnd, vBuilt, vKeep;
${FIRE}
void main(){
  float built = smoothstep(-0.02, 0.05, vBuilt) * vKeep;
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
${NETCUT}
void main(){
  float f = fire(aN.x);
  vec3 P = position; P.z += uLift * f;
  vec4 mv = modelViewMatrix * vec4(P, 1.0);
  float depth = max(-mv.z, 0.1);
  gl_Position = projectionMatrix * mv;
  float built = smoothstep(-0.02, 0.05, uBuild - aN.x) * netKeep(position);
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

/* the water: a still, dark mirror at their feet, out to the horizon. It reflects the last frame: a reflected ray
   that meets one of them (their cut-outs' alpha, on their planes) takes what is there (Merlyn, Archimedes, the
   crystal, the firing); any other takes the sky in its direction. Small slow waves, and a ring for each firing, spreading from under the crystal. Fresnel: the farther
   water is the brighter mirror. */
const WATER_VS = `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const WATER_FS = `
uniform sampler2D tPrev, tM, tO; uniform mat4 uVP; uniform vec3 uLight, uGold; uniform float uA, uFlash, uFloor;
uniform vec4 uRM, uRO; uniform vec3 uKM, uKO;
varying vec3 vW;
${NOISE}
${FIRE}
float h(vec2 p){
  float w = n2(p * vec2(2.2, 3.4) + vec2(uT * 0.05, uT * 0.03)) * 0.6 + n2(p * vec2(5.3, 7.9) - uT * 0.07) * 0.3;
  float d = distance(p, uLight.xz), f = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 q = uP[i];
    float age = uT - q.x;
    if (age < 0.0 || q.y <= 0.0) continue;
    float x = d - age * 0.55;
    f += q.y * exp(-x * x * 30.0) * sin(x * 26.0) * exp(-age * 0.28) / (1.0 + d * 0.6);
  }
  return w * 0.012 + f * 0.02;
}
/* what the last frame showed at the screen position of Q (nothing, off screen) */
vec3 look(vec3 Q){
  vec4 c = uVP * vec4(Q, 1.0);
  vec2 uv = c.xy / c.w * 0.5 + 0.5;
  float inside = step(0.0, c.w) * smoothstep(0.0, 0.04, uv.x) * smoothstep(1.0, 0.96, uv.x) * smoothstep(1.0, 0.94, uv.y) * smoothstep(0.0, 0.02, uv.y);
  return texture2D(tPrev, clamp(uv, 0.001, 0.999)).rgb * inside;
}
/* a figure's alpha where a ray meets its plane (k: its plane's scale, as the resting eye sees it) */
float figA(sampler2D t, vec4 r, vec3 K, vec2 X, float k){
  vec2 tt = (vec2((X.x / k + 1.0) * 0.5, (1.0 - X.y / k) * 0.5) - r.xy) / r.zw;
  if (tt.x < 0.0 || tt.x > 1.0 || tt.y < 0.0 || tt.y > 1.0) return 0.0;
  return texture2D(t, vec2(tt.x * K.x, 1.0 - K.z - tt.y * K.y)).r;
}
void main(){
  vec2 p = vW.xz;
  float e = 0.01, h0 = h(p);
  vec3 N = normalize(vec3(-(h(p + vec2(e, 0.0)) - h0) / e, 1.0, -(h(p + vec2(0.0, e)) - h0) / e));
  vec3 V = normalize(vW - cameraPosition), Rr = reflect(V, N);
  vec3 refl = look(vW + Rr * 40.0) * 0.55;
  if (abs(Rr.z) > 1e-4) {
    float t0 = -vW.z / Rr.z, t1 = (ZO_ - vW.z) / Rr.z;
    if (t0 > 0.0) { vec3 q = vW + Rr * t0; refl = mix(refl, look(q), figA(tM, uRM, uKM, q.xy, 1.0)); }
    if (t1 > 0.0) { vec3 q = vW + Rr * t1; refl = mix(refl, look(q), figA(tO, uRO, uKO, q.xy, (D_ - ZO_) / D_)); }
  }
  float fr = 0.12 + 0.88 * pow(1.0 - max(dot(-V, N), 0.0), 4.0);
  float dist = length(vW - cameraPosition);
  vec3 body = vec3(0.004, 0.006, 0.016);
  /* the crystal's glow lies on the water, as a long gold streak toward the eye */
  vec2 g = (vW.xz - uLight.xz) * vec2(2.2, 0.55);
  body += uGold * 0.06 * exp(-dot(g, g)) * (1.0 + uFlash);
  vec3 col = body + refl * mix(0.45, 0.95, fr);
  float far = smoothstep(9.0, 30.0, dist);
  col += vec3(0.02, 0.022, 0.05) * smoothstep(3.0, 14.0, dist) * (1.0 - far);
  ${SAFE.replace(/vCol/g, "col")}
  gl_FragColor = vec4(col, uA * (1.0 - far));
}`.replace(/D_/g, D.toFixed(2)).replace(/ZO_/g, ZO.toFixed(2));
/* a low mist on the water, just in front of him, where he stands in it */
const MIST_VS = `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const MIST_FS = `
uniform float uA, uFloor, uFlash; uniform vec3 uLight, uGold;
varying vec3 vW;
${NOISE}
${FIRE}
void main(){
  float h = vW.y - uFloor;
  float n = n2(vec2(vW.x * 2.2 + uT * 0.05, h * 9.0 - uT * 0.03)) * 0.6 + n2(vec2(vW.x * 6.0 - uT * 0.08, h * 20.0)) * 0.4;
  float a = (1.0 - smoothstep(0.0, 0.13 + 0.06 * n, h)) * smoothstep(-0.02, 0.01, h) * (0.45 + 0.55 * n) * 0.85;
  a *= 1.0 - smoothstep(1.6, 3.2, abs(vW.x - uLight.x * 0.3));
  vec3 c = vec3(0.018, 0.022, 0.045) + uGold * 0.05 * exp(-pow(vW.x - uLight.x, 2.0) * 3.0) * (1.0 + uFlash);
  gl_FragColor = vec4(c, a * uA);
}`;

/* a half-size copy of the scene, for the water to reflect next frame */
const COPY_FS = `uniform sampler2D tSrc; varying vec2 vUv; ${GUARD} void main(){ gl_FragColor = vec4(guard(texture2D(tSrc, vUv).rgb), 1.0); }`;

/* fireflies of the night wood: a few warm lights wandering in the dark beside them (and, on a tall screen,
   over the water under it), slowly brightening and fading; each again in the water, upside down. A firing wakes them. */
const FLY_VS = `
attribute vec4 aF;                          /* speed, phase, size, warmth */
uniform float uScale, uA, uMirror, uFloor;
uniform vec3 uGold, uGoldHi, uLight;
varying vec3 vCol;
${FIRE}
${DOF_GLSL}
void main(){
  vec3 p = position;
  float t = uT * (0.05 + 0.08 * aF.x) + aF.y * 40.0;
  p += vec3(sin(t * 1.3) + 0.5 * sin(t * 3.1), 0.6 * sin(t * 1.7 + 1.0) + 0.3 * sin(t * 4.3), cos(t * 1.1)) * 0.18;
  p.y = max(p.y, uFloor + 0.05);
  float f = fire(distance(p, uLight) * 0.35);
  float glowT = pow(0.5 + 0.5 * sin(uT * (0.35 + 0.4 * aF.x) + aF.y * 70.0), 5.0);
  if (uMirror > 0.5) p.y = 2.0 * uFloor - p.y;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float depth = max(-mv.z, 0.1);
  gl_Position = projectionMatrix * mv;
  float px = (0.02 + 0.026 * aF.z) * uScale / depth;
  gl_PointSize = dofSize(clamp(px, 1.5, 40.0), depth);
  vec3 c = mix(uGold, vec3(0.85, 0.95, 0.55), aF.w * 0.35);
  vCol = c * (0.08 + 0.9 * glowT + 1.4 * f) * uA * clamp(px / 3.0, 0.3, 1.0) * (uMirror > 0.5 ? 0.35 : 1.0) * dofDim(clamp(px, 1.5, 40.0), gl_PointSize);
  ${SAFE}
}`;

/* constellations in the far sky beside them (above them, on a tall screen): faint stars always; their lines
   join only while a firing passes them, then let go */
const CON_VS = `
attribute vec3 aC;                          /* region (0 or 1), across, up: where in the sky region */
attribute float aK;                         /* 0 a star, 1 a line's end */
uniform vec4 uReg[2];                       /* x from, x to, y from, y to (on screen, at Merlyn's plane) */
uniform float uScale, uA, uZ;
uniform vec3 uLight, uGold;
varying vec3 vCol;
${FIRE}
void main(){
  vec4 g = uReg[int(aC.x + 0.5)];
  float k = (D_ - uZ) / D_;
  vec3 p = vec3(mix(g.x, g.y, aC.y) * k, mix(g.z, g.w, aC.z) * k, uZ);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(0.03 * uScale / max(-mv.z, 0.1), 1.5, 4.0);
  /* a firing reaches it, joins it, and lets it go over a second or two */
  float d = distance(p, uLight) * 0.09, f = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 q = uP[i];
    float age = uT - q.x - d / q.z;
    if (q.y <= 0.0 || age < 0.0) continue;
    f += q.y * smoothstep(0.0, 0.25, age) * exp(-age * 0.8);
  }
  vCol = (aK > 0.5 ? mix(uGold, vec3(0.7, 0.85, 1.0), 0.6) * 1.8 * min(f, 1.2) : vec3(0.75, 0.85, 1.0) * (0.35 + 0.9 * f)) * uA;
}`.replace(/D_/g, D.toFixed(2));
const LINE1_FS = `varying vec3 vCol; void main(){ gl_FragColor = vec4(vCol, 1.0); }`;

/* the cosmos overhead and behind: stars, and a few nebulae as great soft clouds */
const STAR_VS = `
attribute vec4 aS;                         /* size, twinkle rate, phase, warmth */
uniform float uScale, uA;
uniform float uT;
varying vec3 vCol;
${DOF_GLSL}
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float depth = max(-mv.z, 0.1);
  gl_Position = projectionMatrix * mv;
  float px = aS.x * uScale / depth;
  gl_PointSize = dofSize(clamp(px, 1.0, 5.0), depth);
  float tw = 0.55 + 0.45 * sin(uT * aS.y + aS.z);
  vec3 c = mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.82, 0.55), aS.w);
  vCol = c * tw * uA * clamp(px, 0.15, 1.0) * 0.55 * dofDim(clamp(px, 1.0, 5.0), gl_PointSize);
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
  gl_FragColor = vec4(vCol * pow(1.0 - r, 2.0) * smoothstep(0.3, 0.9, n) * (0.8 + 0.25 * sin(uT * 0.21 + vSeed * 3.0)), 1.0);
}`;
/* motes of dust in the room's air, catching the crystal's light */
const DUST_VS = `
attribute vec4 aD;
uniform float uScale, uA, uFlash;
uniform vec3 uGold, uLight;
uniform float uT;
varying vec3 vCol;
${DOF_GLSL}
void main(){
  vec3 p = position;
  p.y = mod(p.y + uT * (0.01 + 0.018 * aD.x) + 1.3, 2.8) - 1.3;
  p += vec3(sin(uT * 0.31 + aD.y * 40.0), 0.0, cos(uT * 0.27 + aD.z * 30.0)) * 0.06;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float depth = max(-mv.z, 0.1);
  gl_Position = projectionMatrix * mv;
  float px = (0.004 + 0.006 * aD.w) * uScale / depth;
  float sub = clamp(px, 0.0, 1.0);
  gl_PointSize = dofSize(clamp(px, 1.0, 7.0), depth);
  float tw = 0.55 + 0.45 * sin(uT * (0.6 + 1.7 * aD.x) + aD.y * 60.0);
  float dl = distance(p, uLight);
  float lit = 0.25 + 1.2 / (1.0 + dl * dl * 1.5) + uFlash / (1.0 + dl * dl);
  vCol = mix(uGold, vec3(0.75, 0.8, 1.0), step(0.75, aD.z)) * 0.3 * lit * tw * sub * sub * uA * smoothstep(0.8, 1.6, depth) * dofDim(clamp(px, 1.0, 7.0), gl_PointSize);
}`;

/* Archimedes, as gold motes (FIGURES.archimedes.motes): his points, sampled from his picture (where he is, how
   bright, and his eyes), perched on Merlyn's shoulder, breathing, blinking in light, now and then turning his head.
   He arrives with the swarm, out of the crystal as it comes in. Now and then (or on a click) he bursts into a
   murmuration: each point a bird of the flock, moved on the CPU (aF: where it is, and the flash as it lands home);
   then the flock pours back onto the perch, and each point settles into its place in him, the talons first, the
   ear tufts and the eyes last. Drawn again in the water, upside down. */
const OWLF_VS = `
attribute vec3 aP, aC;                       /* where it is on him, perched; his brightness there, eye (1), edge (1) */
attribute vec4 aF;                           /* in flight: where it is; its flash */
attribute vec4 aR;
uniform vec3 uGold, uGoldHi, uC0, uHome, uNeck;
uniform float uFlock, uScale, uA, uMirror, uFloor, uArrive, uBlink, uTilt;
uniform float uT;
uniform sampler2D tM; uniform vec4 uRM; uniform vec3 uKM;     /* Merlyn's cut-out: a bird behind him is hidden by him */
varying vec3 vCol;
${DOF_GLSL}
void main(){
  /* perched: he breathes, and turns his head a touch about his neck */
  vec3 Q = uHome + (aP - uHome) * vec3(1.0 + 0.012 * sin(uT * 1.5), 1.0 + 0.007 * sin(uT * 1.5), 1.0);
  vec2 q = Q.xy - uNeck.xy;
  float an = uTilt * smoothstep(-0.02, 0.04, q.y), ca = cos(an), sa = sin(an);
  Q.xy = uNeck.xy + vec2(ca * q.x - sa * q.y, sa * q.x + ca * q.y);
  /* he comes in with the swarm, out of the crystal */
  float ea = smoothstep(aR.y * 0.5, aR.y * 0.5 + 0.5, uArrive);
  Q = mix(uC0 + (aR.xyz - 0.5) * 0.2, Q, ea) + vec3(-0.1, 0.3, 0.15) * sin(3.14159 * ea) * (aR.w - 0.2);
  Q += vec3(sin(uT * 1.3 + aR.y * 30.0), cos(uT * 1.1 + aR.z * 20.0), sin(uT * 0.9 + aR.w * 25.0)) * 0.003;
  vec3 P = mix(Q, aF.xyz, uFlock);
  float hid = 0.0;
  if (P.z < -0.02) {
    vec2 X = cameraPosition.xy + (P.xy - cameraPosition.xy) * (cameraPosition.z / (cameraPosition.z - P.z));
    vec2 tt = (vec2((X.x + 1.0) * 0.5, (1.0 - X.y) * 0.5) - uRM.xy) / uRM.zw;
    if (tt.x > 0.0 && tt.x < 1.0 && tt.y > 0.0 && tt.y < 1.0) hid = texture2D(tM, vec2(tt.x * uKM.x, 1.0 - uKM.z - tt.y * uKM.y)).r;
  }
  if (uMirror > 0.5) P.y = 2.0 * uFloor - P.y;
  vec4 mv = viewMatrix * vec4(P, 1.0);
  float depth = max(-mv.z, 0.1);
  gl_Position = projectionMatrix * mv;
  /* aF.w: under 1, a bird in flight (its flash as it bursts out); 1 and over, landed home (1 + its flash) */
  float home = step(1.0, aF.w), fl = uFlock * (1.0 - home), pop = uFlock * (aF.w - home);
  float px = (0.005 + 0.005 * aR.y) * (1.0 + 0.3 * fl) * uScale / depth;
  gl_PointSize = dofSize(clamp(px, 1.0, 12.0), depth);
  float sub = clamp(px, 0.0, 1.0), lum = aC.x, eye = aC.y, edge = aC.z;
  /* in the flock every point is a gold bird; home, each is his own brightness again */
  float b = mix((0.05 + 3.2 * pow(lum, 1.15) + 0.7 * edge) * (1.0 + eye * 3.0 * (1.0 - uBlink)) * (1.0 - eye * uBlink * 0.9), 0.9 + 0.4 * aR.z, fl);
  b += pop * 4.0;
  vec3 g = mix(mix(uGold, uGoldHi, clamp(lum * 1.6, 0.0, 1.0)), vec3(1.0, 0.45, 0.08) * 1.5, eye * (1.0 - fl));
  vCol = g * b * uA * sub * sub * (0.55 + 0.5 * aR.w) * (uMirror > 0.5 ? 0.3 : 1.0) * (1.0 - hid) * dofDim(clamp(px, 1.0, 12.0), gl_PointSize);
  ${SAFE}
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
  const tier = soft ? { name: "basic", motes: 6144, nodes: 700, flies: 50, stars: 900, dust: 200, levels: 0, rays: false, dprMax: 1 }
    : !small && halfRT ? { name: "high", motes: 28672, nodes: 1500, flies: 220, stars: 3500, dust: 700, levels: 5, rays: true, dprMax: 1.5 }
    : halfRT ? { name: "mid", motes: 16384, nodes: 1100, flies: 150, stars: 2200, dust: 450, levels: 5, rays: true, dprMax: 1.5 }
    : { name: "low", motes: 10240, nodes: 900, flies: 100, stars: 1500, dust: 300, levels: 4, rays: false, dprMax: 1.25 };
  const DPR_STEPS = [0.6, 0.75, 1, 1.25, 1.5];
  let dpr = Math.min(o.dpr || 1, tier.dprMax);
  dpr = DPR_STEPS.filter((s) => s <= dpr + 1e-3).pop() || 0.6;
  let bloomOn = tier.levels > 0;

  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(30, W / H, 0.05, 60);
  const col = (h) => new THREE.Color(h);
  const R = rng(20260321);
  const put = (obj, order) => { obj.frustumCulled = false; obj.renderOrder = order; scene.add(obj); return obj; };
  /* light, added; with a depth test, or over everything */
  const glow = (vs, fs, uniforms, depth) => new THREE.ShaderMaterial({
    vertexShader: vs, fragmentShader: fs, uniforms, blending: THREE.AdditiveBlending, transparent: true, depthTest: !!depth, depthWrite: false,
  });
  const uT = { value: 0 }, uScale = { value: 800 }, uGold = { value: col(0xe8be68) }, uGoldHi = { value: col(0xf7dfae) };
  const uBlue = { value: col(0x7fa8ff) }, uLight = { value: new V3() }, uFlash = { value: 0 }, uRoom = { value: 0 }, uLib = { value: 0 };
  const uP = { value: [0, 1, 2, 3].map(() => new THREE.Vector4(-99, 0, 1, 300)) };
  /* pass-7 variant: which ground, which effects (preview only; none: pass 6) */
  const VAR = o.variant || { ground: "water", fx: new Set(), motes: false };
  const WATER = VAR.ground === "water", uDof = { value: VAR.fx.has("dof") ? 1 : 0 };

  /* the figures: each one packed image, its colour above its alpha (none, in tests: then nothing shows) */
  const figTex = (img) => {
    const t = img ? new THREE.Texture(img) : new THREE.DataTexture(new Uint8Array(4), 1, 1);
    if (img) { t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; }
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  const figs = o.figures || {};
  const texM = figTex(figs.merlyn), texO = figTex(figs.archimedes);
  const OWLF = FIGURES.archimedes && !FIGURES.archimedes.motes ? FIGURES.archimedes : { x: -9 * REF, y: -9 * REF, w: 1, h: 1, W: 1, H: 3 };   /* none: nowhere */
  const rectOf = (F) => new THREE.Vector4(F.x / REF, F.y / REF, F.w / REF, F.h / REF);
  const kOf = (F) => { const tw = F.tw || F.w, th = F.th || F.h; return new THREE.Vector3(tw / F.W, th / F.H, (th + GAP) / F.H); };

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
    put(new THREE.Points(g, glow(STAR_VS, MOTE_FS, { uT, uScale, uA: uRoom, uDof }, true)), -6);
    /* nebulae, in the picture's own colours */
    const NB = [[-4.5, 4.2, -12, 7, 0.5, 0.22, 0.2], [5, 5.5, -14, 8, 0.45, 0.2, 0.28], [-7.5, 1.0, -11, 6, 0.12, 0.2, 0.5],
      [7.5, 0.6, -12, 6.5, 0.15, 0.22, 0.5], [0.8, 7.5, -15, 9, 0.35, 0.18, 0.35], [-2.5, 6.5, -10, 5, 0.18, 0.26, 0.55],
      [-11, 3.0, -13, 8, 0.4, 0.16, 0.45], [11.5, 2.2, -13, 8.5, 0.16, 0.18, 0.5], [-9, -0.2, -16, 7, 0.1, 0.16, 0.4], [9.5, 0.0, -17, 7, 0.35, 0.16, 0.3],
      /* the painting's own two, over his hat: a rose and amber cloud to the left, amber and blue to the right; and one high between */
      [-3.8, 3.9, -13, 7, 0.6, 0.26, 0.34], [-4.6, 3.2, -13.5, 4, 0.75, 0.45, 0.2], [4.3, 4.0, -13, 6.5, 0.6, 0.34, 0.2], [5.2, 3.0, -13.5, 6, 0.15, 0.25, 0.6],
      [0.0, 4.9, -13, 8, 0.25, 0.18, 0.5], [-8.1, 3.0, -13, 8, 0.32, 0.14, 0.45], [8.6, 2.9, -13, 8, 0.4, 0.2, 0.42]];
    const np = new Float32Array(NB.length * 3), ns = new Float32Array(NB.length * 4), nb = new Float32Array(NB.length);
    NB.forEach((q, i) => { const k = i > 9 ? 0.32 : i > 5 ? 0.09 : 0.07; np.set(q.slice(0, 3), i * 3); ns.set([q[3], R() * 10, q[4] * k, q[5] * k], i * 4); nb[i] = q[6] * k; });
    const ng = new THREE.BufferGeometry();
    ng.setAttribute("position", new THREE.BufferAttribute(np, 3)); ng.setAttribute("aS", new THREE.BufferAttribute(ns, 4)); ng.setAttribute("aB", new THREE.BufferAttribute(nb, 1));
    put(new THREE.Points(ng, glow(NEB_VS, NEB_FS, { uT, uScale, uA: uRoom }, true)), -7);
  }

  /* the water, from their feet to the horizon: he stands in it, its surface a little above the picture's foot */
  const FLOOR = -0.94;
  const rtPrev = new THREE.WebGLRenderTarget(1, 1, { type: halfRT ? THREE.HalfFloatType : THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false });
  const uVP = { value: new THREE.Matrix4() };
  if (WATER) {
    const g = new THREE.PlaneGeometry(90, 34);
    g.rotateX(-Math.PI / 2); g.translate(0, FLOOR, 2.4 - 17);
    put(new THREE.Mesh(g, new THREE.ShaderMaterial({
      vertexShader: WATER_VS, fragmentShader: WATER_FS, transparent: true, depthTest: true, depthWrite: false,
      uniforms: { tPrev: { value: rtPrev.texture }, uVP, uT, uP, uLight, uGold, uFlash, uA: uLib, uFloor: { value: FLOOR },
        tM: { value: texM }, tO: { value: texO }, uRM: { value: rectOf(FIGURES.merlyn) }, uRO: { value: rectOf(OWLF) },
        uKM: { value: kOf(FIGURES.merlyn) }, uKO: { value: kOf(OWLF) } },
    })), -3);
  }
  /* the mist on the water, in front of him */
  if (WATER) {
    const g = new THREE.PlaneGeometry(7, 0.3, 1, 1);
    g.translate(0, FLOOR + 0.13, 0.22);
    put(new THREE.Mesh(g, new THREE.ShaderMaterial({
      vertexShader: MIST_VS, fragmentShader: MIST_FS, transparent: true, depthTest: false, depthWrite: false,
      uniforms: { uT, uP, uA: uLib, uFloor: { value: FLOOR }, uFlash, uLight, uGold },
    })), 3);
  }
  /* fireflies, and their reflections */
  const flyHome = [];
  let flyGeo;
  {
    const n = tier.flies, pos = new Float32Array(n * 3), f = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { for (let k = 0; k < 4; k++) f[i * 4 + k] = R(); flyHome.push([R(), R(), R(), i % 2 ? 1 : -1]); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("aF", new THREE.BufferAttribute(f, 4));
    for (const m of WATER ? [1, 0] : [0]) put(new THREE.Points(g, glow(FLY_VS, GLOW_FS, { uT, uP, uScale, uGold, uGoldHi, uLight, uA: uLib, uMirror: { value: m }, uFloor: { value: FLOOR }, uDof }, true)), m ? -2 : 8);
    flyGeo = g;
  }
  /* constellations: little random walks in two regions of the sky */
  const uReg = { value: [new THREE.Vector4(), new THREE.Vector4()] };
  {
    const pts = [], seg = [];
    for (let c = 0; c < 10; c++) {
      const reg = c % 2;
      let a = 0.1 + R() * 0.8, b = 0.15 + R() * 0.75, ang = R() * 6.28;
      const n = 4 + Math.floor(R() * 3), mine = [];
      for (let i = 0; i < n; i++) {
        mine.push([reg, a, b]);
        ang += (R() - 0.5) * 1.8;
        const st = 0.07 + R() * 0.08;
        a = clamp(a + Math.cos(ang) * st, 0.03, 0.97); b = clamp(b + Math.sin(ang) * st * 1.4, 0.05, 0.97);
      }
      for (let i = 0; i < mine.length; i++) {
        pts.push(...mine[i]);
        if (i) seg.push(...mine[i - 1], ...mine[i]);
        if (i > 1 && R() < 0.25) seg.push(...mine[i - 2], ...mine[i]);
      }
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pts.length), 3));
    pg.setAttribute("aC", new THREE.BufferAttribute(new Float32Array(pts), 3));
    pg.setAttribute("aK", new THREE.BufferAttribute(new Float32Array(pts.length / 3), 1));
    const lg = new THREE.BufferGeometry();
    lg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(seg.length), 3));
    lg.setAttribute("aC", new THREE.BufferAttribute(new Float32Array(seg), 3));
    lg.setAttribute("aK", new THREE.BufferAttribute(new Float32Array(seg.length / 3).fill(1), 1));
    const u = { uT, uP, uScale, uLight, uGold, uReg, uA: uRoom, uZ: { value: -9 } };
    put(new THREE.Points(pg, glow(CON_VS, MOTE_FS, u, true)), -6);
    put(new THREE.LineSegments(lg, glow(CON_VS, LINE1_FS, u, true)), -6);
  }

  /* Merlyn, and Archimedes on his shoulder, a little nearer: each a flat plane a little larger than its cut-out (for
     the glow at its edges; none below Merlyn, whose robe goes down into the water), sized so that from the resting
     eye each sits exactly where it does in the picture */
  const figU = (F, owl) => ({
    tFig: { value: owl ? texO : texM }, uRect: { value: rectOf(F) }, uB: { value: new THREE.Vector4() }, uK: { value: kOf(F) }, uT, uP, uGold, uGoldHi, uFlash,
    uMe: { value: owl ? 0 : 1 }, uOwl: { value: owl || !FIGURES.archimedes ? 1 : 0 }, uTilt: { value: 0 }, uGone: { value: 0 }, uVeil: { value: -1 }, uWL: { value: owl ? 9 : (1 - FLOOR) / 2 }, uWLW: { value: 0.024 }, uGrain: { value: 0 }, uSpare: { value: new THREE.Vector4() }, uRev: { value: -1 }, uDev: { value: 0 }, uBlink: { value: 0 },
    uPalm: { value: new THREE.Vector2(PALM[0], PALM[1]) },
    uEye0: { value: new THREE.Vector2(OWL_EYES[0][0], OWL_EYES[0][1]) }, uEye1: { value: new THREE.Vector2(OWL_EYES[1][0], OWL_EYES[1][1]) },
  });
  const figMesh = (F, z, m, uniforms, order) => {
    const k = (D - z) / D, x0 = F.x / REF - m, x1 = (F.x + F.w) / REF + m, y0 = F.y / REF - m, y1 = Math.min(1, (F.y + F.h) / REF + m);
    const sq = [x0, y0, x1, y0, x0, y1, x1, y1], pos = [];
    uniforms.uB.value.set(x0, y0, x1, y1 < 1 ? y1 : 9);
    for (let i = 0; i < 4; i++) { const w = toWorld(sq[i * 2], sq[i * 2 + 1], z); pos.push(w[0] * k, w[1] * k, z); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute("aSq", new THREE.BufferAttribute(new Float32Array(sq), 2));
    g.setIndex([0, 2, 1, 1, 2, 3]);
    return put(new THREE.Mesh(g, new THREE.ShaderMaterial({
      vertexShader: FIG_VS, fragmentShader: FIG_FS, uniforms, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    })), order);
  };
  /* Archimedes: on his own plane (a cut-out); or gold motes (below); or, with no file of his own, in Merlyn's layer */
  const hasOwl = !!FIGURES.archimedes && !FIGURES.archimedes.motes;
  const merU = figU(FIGURES.merlyn, false), owlU = hasOwl ? figU(FIGURES.archimedes, true) : merU;
  figMesh(FIGURES.merlyn, 0, 0.03, merU, 0);
  if (hasOwl) figMesh(FIGURES.archimedes, ZO, 0.03, owlU, 1);
  /* with Archimedes as motes, a soft shadow in his shape on Merlyn's shoulder, for them to sit in */
  const veilU = FIGURES.archimedes && FIGURES.archimedes.motes ? figU(FIGURES.archimedes, true) : null;
  if (veilU) { veilU.uVeil.value = 0.55; figMesh(FIGURES.archimedes, 0, 0.02, veilU, 1); }

  /* Archimedes as gold motes: his points (o.owlPoints: where on the picture, his brightness there, his eyes and his
     edge), perched, and in flight a murmuration (./flock.js) */
  const OW = FIGURES.archimedes, OWK = OW && OW.motes ? 1 : (D - ZO) / D, OWZ = OW && OW.motes ? 0.04 : ZO;
  const owlHome = OW ? new V3(...toWorld((OW.x + OW.w / 2) / REF, (OW.y + OW.h * 0.45) / REF, 0)).multiplyScalar(OWK).setZ(OWZ) : null;
  const owlNeck = OW ? new V3(...toWorld(OWL_NECK[0], OWL_NECK[1], 0)).multiplyScalar(OWK).setZ(OWZ) : null;
  let owlFly = null;
  const op = OW && OW.motes && o.owlPoints && o.owlPoints.n ? o.owlPoints : null;
  if (op) {
    const n = Math.min(op.n, tier.name === "high" ? 6000 : tier.name === "mid" ? 4000 : 2400);
    const aP = new Float32Array(n * 3), aC = new Float32Array(n * 3), aRo = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const w = toWorld(op.x[i], op.y[i], 0);
      aP.set([w[0] * OWK, w[1] * OWK, OWZ + (R() - 0.5) * 0.02], i * 3);
      aC.set([op.c[i * 3], op.c[i * 3 + 1], op.c[i * 3 + 2]], i * 3);
      for (let k = 0; k < 4; k++) aRo[i * 4 + k] = R();
    }
    /* the order he settles in, on landing: from his talons up to his ear tufts, his eyes last */
    const rank = new Float32Array(n), ord = Array.from({ length: n }, (_, i) => i);
    ord.sort((a, b) => (aP[a * 3 + 1] + aC[a * 3 + 1] * 9 + aRo[a * 4] * 0.04) - (aP[b * 3 + 1] + aC[b * 3 + 1] * 9 + aRo[b * 4] * 0.04));
    ord.forEach((k, r) => { rank[k] = r / n; });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("aP", new THREE.BufferAttribute(aP, 3)); g.setAttribute("aC", new THREE.BufferAttribute(aC, 3));
    g.setAttribute("aR", new THREE.BufferAttribute(aRo, 4));
    const flock = createFlock(n, rank, aRo);
    const fAttr = new THREE.BufferAttribute(flock.pos, 4);
    fAttr.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("aF", fAttr);
    const u = { uT, uScale, uGold, uGoldHi, uFlock: { value: 0 }, uA: { value: 0 }, uFloor: { value: FLOOR },
      uC0: { value: new V3() }, uHome: { value: owlHome }, uNeck: { value: owlNeck }, uArrive: { value: 0 }, uBlink: { value: 0 }, uTilt: { value: 0 },
      tM: { value: texM }, uRM: { value: rectOf(FIGURES.merlyn) }, uKM: { value: kOf(FIGURES.merlyn) }, uDof };
    const meshes = (WATER ? [1, 0] : [0]).map((m) => put(new THREE.Points(g, glow(OWLF_VS, GLOW_FS, Object.assign({}, u, { uMirror: { value: m } }), true)), m ? -2 : 7));
    owlFly = { u, meshes, n, aP, flock, fAttr };
  }

  /* the dust */
  {
    const n = tier.dust, pos = new Float32Array(n * 3), d = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (R() * 2 - 1) * 1.15; pos[i * 3 + 1] = R() * 2.8 - 1.3; pos[i * 3 + 2] = -0.4 + R() * 2.3;
      for (let k = 0; k < 4; k++) d[i * 4 + k] = R();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("aD", new THREE.BufferAttribute(d, 4));
    put(new THREE.Points(g, glow(DUST_VS, MOTE_FS, { uT, uScale, uA: uRoom, uFlash, uLight, uGold, uDof })), 8);
  }

  /* pass-7 variants: the ground he stands in (if not the water), the effects, and Merlyn as motes */
  const vars = createVariants({ THREE, put, glow, V: VAR, NOISE, FIRE, SAFE, MOTE_FS, GLOW_FS, FLOOR, R, tier, merU, palm: PALM,
    pixels: o.pixels, mask: o.mask, merlynPoints: o.merlynPoints,
    U: { uT, uP, uScale, uGold, uGoldHi, uBlue, uLight, uFlash, uRoom, uLib } });

  /* Merlyn's circuitry */
  const net = buildNetwork(o.pixels, { nodes: tier.nodes, seed: 11, mask: o.mask });
  const M = net.kind.length;
  const netU = {
    uT, uP, uScale, uGold, uGoldHi, uBlue, uRes: { value: new THREE.Vector2(1, 1) }, uWidth: { value: 1.6 }, uLift: { value: 0.16 },
    uBuild: { value: -1 }, uBase: { value: 0.0 }, uMax: { value: Math.max(net.maxDist, 1e-3) }, uPtr: { value: new THREE.Vector2(9, 9) },
    uNCut: { value: new THREE.Vector4(merU.uWL.value, merU.uWLW.value, WATER ? 0 : 1, 0) }, uNSpare: { value: merU.uSpare.value },   /* pass-7 variant */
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
  const rtScene = new THREE.WebGLRenderTarget(1, 1, rtOpts);
  const copyMat = pass(COPY_FS, { tSrc: { value: null } });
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
    copyMat.uniforms.tSrc.value = rtScene.texture;
    if (WATER) draw(copyMat, rtPrev);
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

  /* ---------- framing: the whole picture's square on a wide screen, the water and the sky beside it; on a tall one, most of it, the water under it ---------- */
  let halfH = 1, shiftX = 0, shiftY = 0, tanH = 0.3;
  function sizes() {
    const w = Math.max(1, Math.round(W * dpr)), h = Math.max(1, Math.round(H * dpr));
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    rtScene.setSize(w, h);
    rtPrev.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
    for (let i = 0; i < mips.length; i++) mips[i].setSize(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1)));
    finMat.uniforms.uRes.value.set(w, h);
    netU.uRes.value.set(w / 2, h / 2);
    netU.uWidth.value = 1.5 * Math.max(1, dpr);
    uScale.value = h / (2 * tanH);
  }
  function layout() {
    const A = W / H;
    /* on a wide screen, a band of the water below them, to hold their reflection */
    halfH = A >= 1.0 ? 1.17 : Math.max(1.0, 0.72 / A);
    shiftY = A >= 1.0 ? -0.13 : 0;
    shiftX = A < 0.9 ? -0.05 : 0;
    tanH = halfH / D;
    cam.aspect = A;
    cam.fov = 2 * Math.atan(tanH) * 180 / Math.PI;
    cam.setViewOffset(W, H, (shiftX / (halfH * A)) * W / 2, (-shiftY / halfH) * H / 2, W, H);
    cam.updateProjectionMatrix();
    sizes();
    ambience(A);
  }
  /* where the fireflies wander and the constellations hang: in the dark beside them, or over and under them on a tall screen */
  function ambience(A) {
    const hw = halfH * A, wide = A >= 1.0, pos = flyGeo.attributes.position.array;
    flyHome.forEach(([a, b, c, sd], i) => {
      let x, y, z;
      if (wide) { z = -3.5 + c * 4.6; const k = (D - z) / D, x0 = 1.08, x1 = Math.max(1.25, hw * 0.97); x = sd * (x0 + a * (x1 - x0)) * k; y = (-0.95 + b * 2.2) * k * halfH; }
      else { z = -0.8 + c * 1.9; const k = (D - z) / D; x = (a * 2 - 1) * hw * 0.9 * k; y = FLOOR + 0.08 + b * (halfH - 1) * 0.8 * k; }
      pos.set([x, Math.max(y, FLOOR + 0.06), z], i * 3);
    });
    flyGeo.attributes.position.needsUpdate = true;
    if (wide) { const x1 = Math.max(1.3, hw * 0.95); uReg.value[0].set(-x1, -1.06, 0.12, 0.98); uReg.value[1].set(1.06, x1, 0.1, 0.98); }
    else { uReg.value[0].set(-hw * 0.95, -0.1, 1.04, halfH * 0.97); uReg.value[1].set(0.1, hw * 0.95, 1.04, halfH * 0.97); }
  }
  layout();

  /* the crystal: from where the journey left it, across to his hand, a little in front of him */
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
  let tiltAt = -99, tiltTo = 0, nextTilt = 0, tiltV = 0, blinkV = 0;
  /* Archimedes' flights: when, how long, by which path (the lure the flock follows; it has no leader) */
  let flyAt = -99, flyDur = 11, flyPath = null, nextFlight = Infinity, flyS = 1;
  const lure = [0, 0, 0], lure2 = [0, 0, 0], lureV = [0, 0, 0], faceAt = [0.12, 0.25, 0.4], crysAt = [0, 0, 0.22];
  /* the path: up from his perch, close past the eye, low over the water and far out over it, behind Merlyn (who hides
     it), up on the right and over the hat, never across Merlyn's face or the crystal, and back above his perch to
     pour home; on a tall screen, a
     shorter loop through the sky over the hat */
  function startFlight() {
    const wide = W / H >= 1.0;
    const P = wide ? [[-0.95, 0.6, 0.6], [-0.35, 0.15, 1.6], [-0.6, -0.72, 1.1], [-2.4, -0.55, -3.2], [0.2, -0.35, -5.0], [2.4, -0.5, -3.4], [1.5, 0.5, -2.2], [0.9, 1.2, -0.8], [-0.2, 1.2, -0.3], [-0.85, 0.9, 0.35], [-0.8, 0.5, 0.3]]
      : [[-0.62, 0.75, 0.5], [-0.5, 1.3, 0.3], [0.2, 1.3, -0.3], [0.5, 1.15, -0.9], [-0.2, 1.4, -0.6], [-0.7, 0.85, 0.2], [-0.7, 0.5, 0.2]];
    /* on a very wide screen, the sweep out over the water goes wider, and the flock is a little bigger */
    const kx = wide ? clamp(W / H / 1.6, 1, 1.7) : 1;
    if (wide) for (let i = 2; i <= 6; i++) P[i] = [P[i][0] * kx, P[i][1], P[i][2]];
    flyPath = [owlHome.toArray(), ...P];
    flyDur = wide ? 13 : 7.5;
    flyS = wide ? 1 + 0.3 * (kx - 1) : 0.6;
    tiltTo = 0; tiltV = 0; tiltAt = -99;
    flyAt = clock;
    owlFly.flock.burst(owlAt, owlHome.toArray());
    owlFly.u.uFlock.value = 1;
  }
  function pathAt(u, out) {
    const m = flyPath.length - 1, f = clamp(u, 0, 1) * m, i = Math.min(m - 1, Math.floor(f)), t = f - i;
    const p0 = flyPath[Math.max(0, i - 1)], p1 = flyPath[i], p2 = flyPath[i + 1], p3 = flyPath[Math.min(m, i + 2)];
    const t2 = t * t, t3 = t2 * t;
    for (let k = 0; k < 3; k++) out[k] = 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3);
    return out;
  }
  const ease = (t) => { const x = clamp((t - 0.4) / flyDur, 0, 1); return 0.5 * x + 0.5 * x * x * (3 - 2 * x); };
  /* each point's place in him now, perched (as the shader has it, breathing; his head straight) */
  function owlAt(i, out) {
    const a = owlFly.aP, b = Math.sin(uT.value * 1.5);
    out[0] = owlHome.x + (a[i * 3] - owlHome.x) * (1 + 0.012 * b);
    out[1] = owlHome.y + (a[i * 3 + 1] - owlHome.y) * (1 + 0.007 * b);
    out[2] = a[i * 3 + 2];
    return out;
  }
  const flying = () => owlFly && flyPath != null;
  /* is the pointer on Archimedes, perched? (his own hit area: a click there sends him flying, anywhere else fires) */
  function onOwl() {
    if (!OW) return false;
    const a = new V3(...toWorld(OW.x / REF, OW.y / REF, ZO)).multiplyScalar(OWK).setZ(ZO).project(cam);
    const b = new V3(...toWorld((OW.x + OW.w) / REF, (OW.y + OW.h) / REF, ZO)).multiplyScalar(OWK).setZ(ZO).project(cam);
    return ptr.x > Math.min(a.x, b.x) && ptr.x < Math.max(a.x, b.x) && ptr.y > Math.min(a.y, b.y) && ptr.y < Math.max(a.y, b.y);
  }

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

    /* the swarm draws the circuitry out from the crystal; it fires; they and the room appear in its light */
    netU.uBuild.value = (tau - 1.0) / 1.2 * netU.uMax.value;
    netU.uBase.value = 0.5 * sm(0.9, 2.4, tau) * (1 - 0.4 * sm(T_FIRE, T_REST, tau));
    if (o.freezeAt != null) uP.value[0].set((o.jt || 0) + T_FIRE, 1.0, 0.8, 260);
    else if (!firstFire && tau >= T_FIRE) { firstFire = true; fireAt(clock, 1.0, 0.8, 260); lastWave = clock; }
    for (const u of new Set([merU, owlU, veilU].filter(Boolean))) {
      u.uRev.value = (tau - T_FIRE - 0.15) * 0.8 - 0.05;
      u.uDev.value = sm(T_FIRE - 0.3, T_FIRE + 0.3, tau);
    }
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
    moteU.uKeep.value = mix(1, 0.85, kc);

    /* Archimedes blinks, every few seconds */
    if (o.freezeAt == null && clock - lastBlink > nextBlink && tau > T_REST - 1) { lastBlink = clock; nextBlink = 4 + R() * 5; }
    const ba = clock - lastBlink;
    blinkV = lastBlink > 0 && ba < 0.34 ? 0.8 * Math.sin(Math.PI * ba / 0.34) : 0;
    if (hasOwl) owlU.uBlink.value = blinkV;
    /* he flies now and then (or when he is clicked): bursts into a murmuration, sweeps round the room, and pours
       back onto his perch, each point to its place */
    if (owlFly) {
      const U = owlFly.u, still = o.freezeAt != null && o.freezeAt >= T_REST;
      if (nextFlight === Infinity && tau > T_REST && o.freezeAt == null) nextFlight = clock + 12;
      if (!flying() && clock > nextFlight && flyAt < clock - 2) startFlight();
      U.uC0.value.copy(moteU.uC.value);
      U.uArrive.value = still ? 1 : sm(0.4, 2.6, tau);
      let veil = 1;
      if (flying()) {
        const t = clock - flyAt, F = owlFly.flock, tR = 0.4 + flyDur;
        pathAt(ease(t), lure); pathAt(ease(t + 0.05), lure2);
        for (let k = 0; k < 3; k++) lureV[k] = (lure2[k] - lure[k]) / 0.05;
        crysAt[0] = moteU.uC.value.x; crysAt[1] = moteU.uC.value.y;
        const h = Math.min(Math.max(dt, 0.001), 1 / 30), steps = dt > 1 / 25 ? 2 : 1;
        for (let k = 0; k < steps; k++) F.step(h, t - (steps - 1 - k) * h, { lure, lureV, tR: t > tR ? tR : Infinity, home: owlAt, floor: FLOOR, avoid: [faceAt, crysAt], D, size: flyS });
        owlFly.fAttr.needsUpdate = true;
        veil = sm(0.25, 0.0, t) + sm(0.55, 1.0, F.landed() / owlFly.n);
        if (F.done()) { flyPath = null; U.uFlock.value = 0; nextFlight = clock + 40 + R() * 25; veil = 1; }
      }
      if (veilU) veilU.uVeil.value = 0.55 * Math.min(veil, 1) * (still ? 1 : sm(1.5, 3.0, tau));
      U.uA.value = sm(0.2, 1.0, tau);
      U.uBlink.value = blinkV;
      U.uTilt.value = -tiltV;
    }
    /* and now and then cocks his head a touch, holds it, and brings it back */
    if (OW && !flying()) {
      if (o.freezeAt == null && clock > nextTilt && tau > T_REST + 3) { tiltAt = clock; tiltTo = (R() < 0.5 ? -1 : 1) * (0.035 + R() * 0.025); nextTilt = clock + 9 + R() * 8; }
      const ta = clock - tiltAt;
      tiltV = tiltTo * sm(0, 0.9, ta) * (1 - sm(2.6, 3.6, ta));
      if (hasOwl) owlU.uTilt.value = tiltV;
    }

    /* the eye drifts, and leans toward the pointer: the water, the stars and Archimedes move against Merlyn; nothing stretches */
    const f = 1 - Math.exp(-dt * 2.2);
    eye.x += (aim.x - eye.x) * f; eye.y += (aim.y - eye.y) * f;
    const calm = sm(1.0, 4.0, tau);
    cam.position.set(
      (Math.sin(clock * 0.13) * 0.12 + eye.x * 0.3) * calm,
      (Math.cos(clock * 0.1) * 0.06 + eye.y * 0.15) * calm,
      D - 0.08 * sm(0.5, 6, tau));
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    uVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    /* the pointer, on Merlyn: the circuitry under it glows */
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
    vars.update({ clock, cc, W, H });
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
    if (tau > T_REST + 1 && clock - moved > 2 && uFlash.value < 0.05 && !flying() && !vars.busy(clock) && gap < 30) return;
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
    info() { return { tier: tier.name, dpr, bloom: bloomOn, halfFloat: halfRT, motes: N, keepers: NK, nodes: net.n, lines: M, owl: owlFly ? owlFly.n : 0, flying: !!flying(), tau, variant: vars.info() }; },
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
      if (owlFly && !flying() && o.freezeAt == null && tau > T_REST - 0.5 && onOwl()) { startFlight(); moved = clock; return; }
      if (tau > T_FIRE + 0.4 && clock - pulseAt > 0.5) { pulseAt = clock; moved = clock; fireAt(clock, 1.1, 0.95, 320); if (o.freezeAt == null) vars.pulse(clock); }
    },
    resize(w, h) { W = w; H = h; layout(); },
    dispose() {
      if (dead) return;
      dead = true;
      if (raf && typeof cancelAnimationFrame !== "undefined") cancelAnimationFrame(raf);
      if (o.canvas && o.canvas.removeEventListener) o.canvas.removeEventListener("webglcontextlost", lost);
      for (const sc of [scene, post]) sc.traverse((obj) => { if (obj.geometry) obj.geometry.dispose(); if (obj.material) obj.material.dispose(); });
      for (const m of [preMat, downMat, upMat, raysMat, finMat, copyMat]) m.dispose();
      texM.dispose(); texO.dispose(); rtScene.dispose(); rtPrev.dispose(); mips.forEach((m) => m.dispose());
      renderer.dispose();
      if (renderer.forceContextLoss) renderer.forceContextLoss();
    },
  };
}
