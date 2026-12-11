/* The cave: the Map, walked. The drawing on the home page raised into three dimensions: its wall becomes a domed
   cave drawn in faint blue points, sloping down into the dark, with the six chambers where the drawing's markers are
   and the side passages where its feelers reach. The gold swarm goes first. Where it passes, the walls light up, and
   they stay lit in cool blue: the memory it leaves behind, like the slime mold's. Ahead is dark.

   The visitor is carried, never steered. At the way in the swarm waits as an arch across the passage (the gate),
   until Begin opens it and the eye passes through. Then it stops in each chamber for a few seconds (a timer the page
   shows), becomes that chamber's object, does its one thing, and lets go before it moves on: I light falling in;
   II a network traced on the walls, lit by two sonar pings; III five lights, ranked, the brightest opening into the
   Genome crystal (portal/crystal.js's form); IV a line of posts across a side passage, red lights on the beat; V a
   torch; VI the swarm lays itself along the whole route it walked, then lifts off it as a murmuration over the Map. The pointer is a lantern: it lights the rock near
   it, the swarm leans toward it, and the view turns a little to follow. At the way out the eye rises through the rock
   until the whole cave lies below, and the path it walked is the Map.

   Small shaders of our own on three.js (passed in), and the Talk to Kyle ride's light chain (portal/journey.js): a
   guard against bad pixels, bloom, and a finish of vignette, shoulder and grain. No textures, no network, nothing
   stored. Quality is picked from what the GPU can do and the size of the screen, then only ever steps down.

   createCave(THREE, { canvas, width, height, dpr, allowSoftware, onStage, onFail })
   returns { start, step, next, prev, go, pointer, pause, resize, dispose, state, info }. */
import { WALL } from "./cave-plan.js";
import { rng, QUAD_VS, PRE_FS, DOWN_FS, UP_FS, FINISH_FS } from "./journey.js";

const K = 0.06;          /* metres per unit of the drawing (600 x 760): the passage is 4 to 6 m wide */
const DROP = 0.07;       /* the floor falls this much per metre forward: deeper as you go */
const EYE = 1.45, HEAD_H = 1.35;
const LAG = 62;          /* how far (drawing units) the eye follows behind the swarm */
export const DWELL = 7.5; /* seconds in each chamber */
export const IGNITE = 1.8; /* seconds into chamber V when the swarm's torch catches (the sound keeps time with it) */
const STOPS = 6;
const GATE_S = 168;      /* the gate stands here, in the narrow way in, under the edge of the skylight */
const GATE_LAG = 52;     /* how far back the eye waits from it */

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, k) => a + (b - a) * k;
const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);

/* the drawing's trail (#seg0..5) and side passages (#feel1..5), as cubic curves */
const SEGS = [
  [300, -30, 300, 20, 300, 60, 300, 90],
  [300, 90, 300, 150, 200, 150, 165, 215],
  [165, 215, 130, 280, 380, 260, 425, 335],
  [425, 335, 470, 410, 220, 390, 175, 462],
  [175, 462, 130, 535, 380, 515, 415, 585],
  [415, 585, 450, 650, 300, 630, 300, 690],
];
const FEELERS = [
  [300, 90, 250, 96, 208, 66, 170, 80],
  [165, 215, 120, 225, 90, 180, 58, 198],
  [425, 335, 480, 320, 515, 282, 548, 294],
  [175, 462, 120, 470, 95, 520, 60, 526],
  [415, 585, 470, 570, 515, 612, 546, 640],
];
const bez = (c, t) => {
  const u = 1 - t, a = u * u * u, b = 3 * u * u * t, d = 3 * u * t * t, e = t * t * t;
  return [a * c[0] + b * c[2] + d * c[4] + e * c[6], a * c[1] + b * c[3] + d * c[5] + e * c[7]];
};

/* ---------- the path, resampled evenly: from outside the mouth, through the six chambers, out ---------- */
const DS = 2;
const PATH = (() => {
  const raw = [];
  const line = (x0, y0, x1, y1) => { for (let i = 0; i < 40; i++) raw.push([mix(x0, x1, i / 40), mix(y0, y1, i / 40)]); };
  line(300, -150, 300, -30);
  const ends = [];
  SEGS.forEach((c) => { for (let i = 0; i < 80; i++) raw.push(bez(c, i / 80)); ends.push(raw.length); });
  line(300, 690, 300, 840); raw.push([300, 840]);
  const cum = [0];
  for (let i = 1; i < raw.length; i++) cum.push(cum[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  const stopS = ends.map((e) => cum[e]);  /* each segment's last point is its chamber */
  const L = cum[cum.length - 1], n = Math.floor(L / DS) + 1;
  const X = new Float32Array(n), Y = new Float32Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const s = i * DS;
    while (j < cum.length - 2 && cum[j + 1] < s) j++;
    const k = clamp((s - cum[j]) / Math.max(1e-6, cum[j + 1] - cum[j]), 0, 1);
    X[i] = mix(raw[j][0], raw[j + 1][0], k); Y[i] = mix(raw[j][1], raw[j + 1][1], k);
  }
  return { X, Y, n, L, stopS };
})();
function at(s) {
  const f = clamp(s / DS, 0, PATH.n - 1.001), i = Math.floor(f), k = f - i;
  return [mix(PATH.X[i], PATH.X[i + 1], k), mix(PATH.Y[i], PATH.Y[i + 1], k)];
}
const base = (y) => -y * K * DROP;
const W = (V3, x, y, h) => new V3((x - 300) * K, base(y) + h, y * K);
export const STOP_S = PATH.stopS;

/* ---------- the plan: a coarse field over the drawing, computed once (about 30 ms) ----------
   For each cell: how far inside the wall it is (negative outside), the nearest point of the trail, and whether it
   belongs to a side passage (and how far along it). */
function buildField() {
  const NP = WALL.length / 2, PX = new Float32Array(NP), PY = new Float32Array(NP);
  for (let i = 0; i < NP; i++) { PX[i] = WALL[2 * i]; PY[i] = WALL[2 * i + 1]; }
  const X0 = 30, Y0 = -70, CS = 4, NX = Math.ceil((590 - X0) / CS) + 1, NY = Math.ceil((850 - Y0) / CS) + 1;
  const D = new Float32Array(NX * NY), S = new Float32Array(NX * NY), FK = new Uint8Array(NX * NY), FP = new Float32Array(NX * NY);
  const fs = FEELERS.map((c) => { const p = []; for (let i = 0; i <= 32; i++) p.push(bez(c, i / 32)); return p; });
  const stops = SEGS.map((c) => [c[6], c[7]]);
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const x = X0 + i * CS, y = Y0 + j * CS;
    let inside = false, md = 1e9;
    for (let a = 0, b = NP - 1; a < NP; b = a++) {
      const ax = PX[a], ay = PY[a], bx = PX[b], by = PY[b];
      if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
      const ex = bx - ax, ey = by - ay, t = clamp(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1), 0, 1);
      const dx = ax + ex * t - x, dy = ay + ey * t - y, d = dx * dx + dy * dy;
      if (d < md) md = d;
    }
    const c = j * NX + i;
    D[c] = inside ? Math.sqrt(md) : -Math.sqrt(md);
    if (D[c] < -10) { S[c] = 0; continue; }
    let bd = 1e9;
    for (let p = 0; p < PATH.n; p += 2) { const dx = PATH.X[p] - x, dy = PATH.Y[p] - y, d = dx * dx + dy * dy; if (d < bd) bd = d; }
    let fk = 0, fp = 0, fd = bd * 0.6, fn = 1e9;
    for (let k = 0; k < 5; k++) {
      const st = stops[k];
      if (Math.hypot(x - st[0], y - st[1]) < 34) continue;
      for (let q = 0; q <= 32; q++) { const dx = fs[k][q][0] - x, dy = fs[k][q][1] - y, d = dx * dx + dy * dy; if (d < fn) fn = d; if (d < fd) { fd = d; fk = k + 1; fp = q / 32; } }
    }
    /* when the swarm's light first reaches here: the earliest trail point within reach, plus the distance beyond it
       (slow into a side passage, which waits for the probe). Continuous across the plan, so the memory spreads as
       a front; the nearest trail point jumped between loops and drew hard-edged slabs on the walls */
    const slow = 1 + 6 * sm(-8, 8, Math.sqrt(bd) - Math.sqrt(fn));
    let arr = 1e9;
    for (let p = 0; p < PATH.n; p += 2) {
      const sp = p * DS;
      if (sp >= arr) break;
      const dx = PATH.X[p] - x, dy = PATH.Y[p] - y, a = sp + Math.max(Math.sqrt(dx * dx + dy * dy) - 45, 0) * slow;
      if (a < arr) arr = a;
    }
    S[c] = arr;
    FK[c] = fk; FP[c] = fp;
  }
  { /* one soft pass over the field inside the cave, so the drawn contours bend instead of kinking */
    const T = new Float32Array(D);
    for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) {
      const c = j * NX + i;
      if (T[c] < -8) continue;
      D[c] = (T[c] * 4 + T[c - 1] + T[c + 1] + T[c - NX] + T[c + NX]) / 8;
    }
  }
  const look = (x, y) => clamp(Math.round((x - X0) / CS), 0, NX - 1) + clamp(Math.round((y - Y0) / CS), 0, NY - 1) * NX;
  const dist = (x, y) => {
    const fx = clamp((x - X0) / CS, 0, NX - 1.001), fy = clamp((y - Y0) / CS, 0, NY - 1.001), i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    const c = j * NX + i;
    return mix(mix(D[c], D[c + 1], u), mix(D[c + NX], D[c + NX + 1], u), v);
  };
  /* walk the wall for its points, with the inward normal at each */
  const edges = [], cumL = [0];
  for (let a = 0; a < NP; a++) {
    const b = (a + 1) % NP, l = Math.hypot(PX[b] - PX[a], PY[b] - PY[a]);
    edges.push(a); cumL.push(cumL[cumL.length - 1] + l);
  }
  let area = 0;
  for (let a = 0, b = NP - 1; a < NP; b = a++) area += (PX[b] - PX[a]) * (PY[b] + PY[a]);
  const sgn = area > 0 ? 1 : -1;
  const wallAt = (u) => {
    const L = u * cumL[NP];
    let lo = 0, hi = NP;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cumL[m] <= L) lo = m; else hi = m; }
    const a = lo, b = (a + 1) % NP, k = (L - cumL[a]) / Math.max(1e-6, cumL[a + 1] - cumL[a]);
    const ex = PX[b] - PX[a], ey = PY[b] - PY[a], el = Math.hypot(ex, ey) || 1;
    let nx = (-ey / el) * sgn, ny = (ex / el) * sgn;
    const x = mix(PX[a], PX[b], k), y = mix(PY[a], PY[b], k);
    if (dist(x + nx * 4, y + ny * 4) < dist(x - nx * 4, y - ny * 4)) { nx = -nx; ny = -ny; }
    return [x, y, nx, ny];
  };
  return { look, dist, D, NX, NY, X0, Y0, CS, S, FK, FP, wallAt, bounds: [Math.min(...PX), Math.max(...PX), Math.min(...PY), Math.max(...PY)] };
}

/* the ceiling: higher in the chambers, with a gentle dome */
const chamberAt = (x, y) => { let c = 0; for (const s of SEGS) c = Math.max(c, sm(80, 26, Math.hypot(x - s[6], y - s[7]))); return c; };
const D0 = 30; /* how far in from the wall the rock curves up into the roof (drawing units) */
const rockN = (wx, wz) => Math.sin(wx * 1.7 + Math.sin(wz * 1.3)) * Math.sin(wz * 1.9 + wx * 0.7) * 0.5 + Math.sin(wx * 4.1 - wz * 3.7) * 0.2;
/* the roof over a point of the plan, d units in from the wall: up the wall, over into the dome */
function roofH(x, y, d) {
  if (d <= 0) return 0;
  const hc = 2.5 + 1.7 * chamberAt(x, y);
  return hc * Math.sqrt(Math.min(d / D0, 1)) + 0.5 * sm(D0, D0 + 50, d) + 0.26 * rockN((x - 300) * K, y * K) * sm(0, 14, d);
}
/* the skylight over the first chamber, where light falls in (the drawing's shaft) */
const HOLE = [300, 34, 24];

/* the shell: the floor and the roof as two surfaces over the plan's grid */
function buildShell(THREE, F) {
  const { D, NX, NY, X0, Y0, CS } = F;
  const make = (roof) => {
    const pos = new Float32Array(NX * NY * 3), info = new Float32Array(NX * NY * 4);
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const c = j * NX + i, x = X0 + i * CS, y = Y0 + j * CS, d = D[c];
      const wx = (x - 300) * K, wz = y * K;
      const h = roof ? roofH(x, y, d) : 0.05 * rockN(wx * 1.7, wz * 1.7) + 0.1 * sm(10, 0, d);
      pos[c * 3] = wx; pos[c * 3 + 1] = base(y) + h; pos[c * 3 + 2] = wz;
      info[c * 4] = F.S[c]; info[c * 4 + 1] = F.FK[c]; info[c * 4 + 2] = F.FP[c]; info[c * 4 + 3] = d;
    }
    const idx = [];
    for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) {
      const a = j * NX + i, b = a + 1, c = a + NX, e = c + 1;
      if (Math.max(D[a], D[b], D[c], D[e]) <= 0) continue;
      idx.push(a, c, b, b, c, e);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aInfo", new THREE.BufferAttribute(info, 4));
    g.setIndex(idx);
    g.computeVertexNormals();
    /* the roof faces down into the cave, the floor up */
    const nrm = g.getAttribute("normal").array;
    let sy = 0; for (let k = 1; k < nrm.length; k += 3) sy += nrm[k];
    if ((roof && sy > 0) || (!roof && sy < 0)) for (let k = 0; k < nrm.length; k++) nrm[k] = -nrm[k];
    return g;
  };
  return { floor: make(false), roof: make(true) };
}

function buildRock(F, count, R) {
  const P = new Float32Array(count * 3), INFO = new Float32Array(count * 4), KC = new Float32Array(count * 2), N = new Float32Array(count * 3);
  const [x0, x1, y0, y1] = F.bounds;
  let i = 0, guard = 0;
  const glints = [];
  while (i < count && guard++ < count * 40) {
    const r = R();
    let x, y, h, kind, cc, nx = 0, ny = 1, nz = 0;
    if (r < 0.56) {
      /* wall: up from the floor and over into the roof; a third of them on contour heights, so lines show */
      const w = F.wallAt(R());
      const v = R();
      const t = D0 * v * v;
      x = w[0] + w[2] * t; y = w[1] + w[3] * t;
      h = roofH(x, y, Math.max(t, 0.01));
      if (R() < 0.2) { h = Math.round(h / 0.42) * 0.42; if (h <= 0.01) h = 0.42; }
      kind = 1; cc = h / 0.42;
      const up = v * v, l = Math.hypot(w[2] * (1 - up), up, w[3] * (1 - up)) || 1;
      nx = (w[2] * (1 - up)) / l; ny = -up / l; nz = (w[3] * (1 - up)) / l;
    } else {
      x = mix(x0, x1, R()); y = mix(y0, y1, R());
      const d = F.dist(x, y);
      if (d <= 2) continue;
      if (r < 0.84) {
        if (d < D0) continue;
        h = roofH(x, y, d);
        kind = 2; cc = d / 9; ny = -1;
      } else {
        h = 0.03 * R();
        kind = 0; cc = d / 7;
        if (R() < 0.3) { /* floor contours: lines a constant distance from the wall */
          const k = Math.round(d / 7) * 7;
          if (k > 2 && Math.abs(k - d) < 2.5) cc = k / 7;
        }
      }
    }
    const wx = (x - 300) * K, wz = y * K;
    if (Math.hypot(x - HOLE[0], y - HOLE[1]) < HOLE[2] && kind === 2) continue;
    const wy = base(y) + (kind === 0 ? 0.05 * rockN(wx * 1.7, wz * 1.7) + 0.1 * sm(10, 0, F.dist(x, y)) : h);
    const push = -0.07;
    const c = F.look(x, y);
    P[i * 3] = wx - nx * push; P[i * 3 + 1] = wy - ny * push; P[i * 3 + 2] = wz - nz * push;
    /* a little roughness in the facing, so lit rock breaks up like stone */
    const jx = nx + 0.35 * Math.sin(wx * 5.1 + wz * 2.3), jy = ny + 0.35 * Math.sin(wz * 4.3 + h * 3.1), jz = nz + 0.35 * Math.sin(h * 5.7 + wx * 1.9), jl = Math.hypot(jx, jy, jz) || 1;
    N[i * 3] = jx / jl; N[i * 3 + 1] = jy / jl; N[i * 3 + 2] = jz / jl;
    INFO[i * 4] = F.S[c]; INFO[i * 4 + 1] = F.FK[c]; INFO[i * 4 + 2] = F.FP[c]; INFO[i * 4 + 3] = R();
    KC[i * 2] = cc; KC[i * 2 + 1] = kind;
    if (kind === 1 && h > 0.7 && h < 2.3 && Math.hypot(x - 425, y - 335) < 78 && glints.length < 14 && R() < 0.04) glints.push([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
    i++;
  }
  return { P, INFO, KC, N, n: i, glints };
}

/* ---------- shaders ---------- */
/* the rock: dark stone, lit by the swarm's gold, the lantern, the torch and the daylight; and the lines of the
   drawing in it (strata up the walls, rings across the floor a constant distance from the wall), which glow in
   cool blue wherever the swarm has been */
const SHELL_VS = `
attribute vec4 aInfo;   /* nearest trail point, side passage, how far along it, distance in from the wall */
varying vec3 vW; varying vec3 vN; varying vec4 vInfo; varying float vDist;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vN = normal; vInfo = aInfo;
  vec4 mv = viewMatrix * w;
  vDist = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const SHELL_FS = `
uniform float uKind, uHeadS, uTime, uFog, uSeeAll, uRoofCut, uLamp, uMem, uDrop, uRim;
uniform vec4 uFeelA; uniform float uFeelB;
uniform vec3 uHead, uSonarC, uTorchP, uExitP, uLampDir, uMemCol, uHole;
uniform vec4 uFx, uSky, uGlintC, uDangerA, uDangerB, uArr;
varying vec3 vW; varying vec3 vN; varying vec4 vInfo; varying float vDist;
float lineAt(float x, float w){
  float fw = max(fwidth(x), 1e-4);
  float g = abs(fract(x - 0.5) - 0.5);
  return (1.0 - smoothstep(w * fw, (w + 1.2) * fw, g)) * (1.0 - smoothstep(0.12, 0.35, fw));
}
void main(){
  float hl = vW.y + vW.z * uDrop;
  if (vInfo.w < 0.0 && (uKind < 0.5 || uRoofCut < 20.0)) discard;
  if (uKind > 0.5) {
    if (hl > uRoofCut) discard;
    if (length(vW.xz - uHole.xy) < uHole.z) discard;
  }
  vec3 n = normalize(vN);
  /* rock seen from its other side (a fold at a passage mouth) is lit as if facing the eye */
  vec3 Vn = normalize(cameraPosition - vW);
  n = normalize(n - 2.0 * min(dot(n, Vn), 0.0) * Vn); /* mirrored, not flipped: no seam where it turns away */
  float fi = vInfo.y;
  float fr = fi < 0.5 ? 0.0 : fi < 1.5 ? uFeelA.x : fi < 2.5 ? uFeelA.y : fi < 3.5 ? uFeelA.z : fi < 4.5 ? uFeelA.w : uFeelB;
  float seen = max(smoothstep(vInfo.x - 70.0, vInfo.x - 20.0, uHeadS), fi > 0.5 ? smoothstep(vInfo.z - 0.12, vInfo.z, fr) : 0.0);
  seen = max(seen, uSeeAll);
  float line = uKind < 0.5 ? lineAt(vInfo.w / 7.0, 0.5) * smoothstep(2.0, 5.0, vInfo.w) : lineAt(hl / 0.42, 0.5) * smoothstep(0.15, 0.4, hl);
  vec3 L = uHead - vW; float dl2 = dot(L, L); L *= inversesqrt(max(dl2, 1e-4));
  float lam = max(dot(n, L), 0.0);
  float dl = sqrt(dl2);
  vec3 col = vec3(1.0, 0.58, 0.22) * (lam * lam * 0.7 + lam * 0.3) * 0.75 * exp(-0.78 * dl);
  col += vec3(0.03, 0.04, 0.1) * seen * 0.25;
  vec3 V = cameraPosition - vW; float vd2 = dot(V, V); V *= inversesqrt(max(vd2, 1e-4));
  float cone = max(dot(-V, uLampDir), 0.0); cone *= cone; cone *= cone; cone *= cone; cone *= cone;
  col += vec3(1.0, 0.86, 0.62) * uLamp * cone * max(dot(n, V), 0.0) * 0.7 / (1.0 + vd2 * 0.06);
  vec3 T = uTorchP - vW; float td2 = dot(T, T); T *= inversesqrt(max(td2, 1e-4));
  col += vec3(1.0, 0.55, 0.22) * uFx.z * (0.86 + 0.14 * sin(uTime * 9.0) * sin(uTime * 5.3)) * max(dot(n, T), 0.0) * 0.55 * exp(-0.55 * sqrt(td2));
  vec3 E = uExitP - vW; float ed2 = dot(E, E); E *= inversesqrt(max(ed2, 1e-4));
  col += vec3(1.0, 0.93, 0.8) * uFx.w * (0.25 + 0.75 * max(dot(n, E), 0.0)) * 1.6 / (1.0 + ed2 * 0.08);
  vec3 S = uSky.xyz - vW; float sk2 = dot(S, S); S *= inversesqrt(max(sk2, 1e-4));
  col += vec3(0.55, 0.68, 1.0) * uSky.w * max(dot(n, S), 0.0) * pow(max(S.y, 0.0), 3.0) * 0.9 * exp(-0.16 * sqrt(sk2));
  col *= 0.45; /* dark stone: the light pools, the shadows stay deep (Rembrandt, not a lit room) */
  float sd = length(vW - uSonarC), sr = sd - uFx.x;
  col += vec3(0.42, 0.74, 1.0) * uFx.y * (exp(-sr * sr * 5.0) * (0.3 + 0.7 * line) + exp(-sr * sr * 0.5) * 0.03) * exp(-sd * 0.05) * smoothstep(1.5, 4.5, length(vW - cameraPosition)) * 1.2;
  vec3 gc = vW - uGlintC.xyz;
  col += vec3(1.0, 0.78, 0.36) * line * uGlintC.w * exp(-dot(gc, gc) * 0.05) * (0.65 + 0.35 * sin(uTime * 2.0 + vW.y * 3.0 + vW.x * 2.0));
  vec3 da = vW - uDangerA.xyz, db = vW - uDangerB.xyz;
  col += vec3(1.0, 0.3, 0.12) * (0.15 + 0.85 * line) * uDangerA.w * (exp(-dot(da, da) * 0.45) + exp(-dot(db, db) * 0.45)) * (0.7 + 0.3 * sin(uTime * 3.4));
  /* arriving in a chamber: a ring of gold runs out across the floor and along its lines */
  float ar = length(vW.xz - uArr.xz) - uArr.w * 6.5;
  col += vec3(1.0, 0.72, 0.34) * uArr.y * exp(-ar * ar * 5.0) * (0.12 + 0.88 * line) * (uKind < 0.5 ? 1.0 : 0.5 * (1.0 - smoothstep(0.2, 1.4, hl)));
  col += uMemCol * seen * line * 0.15 * uMem * (0.3 + 0.7 * exp(-vDist * 0.08));
  col += vec3(1.0, 0.74, 0.4) * line * (0.1 + lam) * 0.4 * exp(-0.6 * dl);
  if (uKind > 0.5 && uRoofCut < 20.0) col += uMemCol * 1.8 * uRim * (1.0 - smoothstep(0.0, 0.12, uRoofCut - hl));
  col *= exp(-vDist * uFog);
  gl_FragColor = vec4(col, 1.0);
}`;
const ROCK_VS = `
attribute vec4 aInfo;   /* nearest trail point (drawing units), side passage (0 none, 1..5), how far along it, random */
attribute vec2 aKC;     /* contour coordinate, kind (0 floor, 1 wall, 2 roof) */
attribute vec3 aN;      /* which way the rock faces */
uniform float uHeadS, uTime, uScale, uPxCap, uFog, uSeeAll, uSize, uAspect, uLamp, uMem;
uniform vec4 uFeelA; uniform float uFeelB;
uniform vec3 uHead, uSonarC, uTorchP, uExitP;
uniform vec4 uFx;       /* sonar radius (m), sonar strength, torch, daylight */
uniform vec2 uLampNdc;
varying vec3 vCol;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float dist = -mv.z;
  gl_Position = projectionMatrix * mv;
  float fi = aInfo.y;
  float fr = fi < 0.5 ? 0.0 : fi < 1.5 ? uFeelA.x : fi < 2.5 ? uFeelA.y : fi < 3.5 ? uFeelA.z : fi < 4.5 ? uFeelA.w : uFeelB;
  float seen = max(smoothstep(aInfo.x - 70.0, aInfo.x - 20.0, uHeadS), fi > 0.5 ? smoothstep(aInfo.z - 0.12, aInfo.z, fr) : 0.0);
  seen = max(seen, uSeeAll);
  float c = abs(fract(aKC.x) - 0.5) * 2.0;
  float line = smoothstep(0.84, 0.98, c);
  float fog = exp(-max(dist, 0.0) * uFog);
  vec3 toCam = normalize(cameraPosition - position);
  float face = 0.25 + 0.75 * max(dot(aN, toCam), 0.0);
  vec3 mem = vec3(0.26, 0.36, 0.92) * seen * 0.03 * uMem * face * (aKC.y < 0.5 ? 0.45 : 1.0);
  vec3 dh = uHead - position;
  float prox = exp(-dot(dh, dh) * 0.07);
  float lam = max(dot(aN, normalize(dh)), 0.0);
  vec3 gold = vec3(1.0, 0.7, 0.32) * prox * (0.08 + 1.25 * lam) * (0.7 + 0.5 * line);
  vec2 ndc = gl_Position.xy / max(gl_Position.w, 1e-3);
  vec2 ld = (ndc - uLampNdc) * vec2(uAspect, 1.0);
  float lamp = uLamp * exp(-dot(ld, ld) * 10.0) * exp(-max(dist, 0.0) * 0.1) * (0.3 + 0.7 * max(dot(aN, toCam), 0.0)) * (0.6 + 0.4 * line);
  float sr = length(position - uSonarC) - uFx.x;
  float sonar = uFx.y * exp(-sr * sr * 5.0) * exp(-length(position - uSonarC) * 0.05);
  vec3 dt = position - uTorchP;
  float torch = uFx.z * exp(-dot(dt, dt) * 0.05) * (0.1 + 0.9 * max(dot(aN, normalize(-dt)), 0.0)) * (0.86 + 0.14 * sin(uTime * 9.0 + aInfo.w * 6.0) * sin(uTime * 5.3));
  float ex = uFx.w * exp(-length(position - uExitP) * 0.2);
  vCol = mem * fog + gold * 1.05 + vec3(1.0, 0.85, 0.6) * lamp * 0.6 + vec3(0.42, 0.74, 1.0) * sonar * 0.9
       + vec3(1.0, 0.6, 0.28) * torch * 0.9 + vec3(1.0, 0.92, 0.76) * ex * 0.8;
  float sz = 0.011 * (0.7 + 0.6 * aInfo.w) * (1.0 + 0.4 * line) * uSize * (aKC.y < 0.5 ? 0.8 : 1.0);
  float px = sz * uScale / max(dist, 0.05);
  vCol *= min(1.0, px * px) * smoothstep(0.6, 1.8, dist);
  gl_PointSize = clamp(px, 1.0, uPxCap);
  if (max(vCol.r, max(vCol.g, vCol.b)) < 0.002) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const DOT_FS = `
varying vec3 vCol;
void main(){
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = dot(q, q);
  if (r > 1.0) discard;
  float f = 1.0 - r;
  gl_FragColor = vec4(vCol * f * f, 1.0);
}`;

const SWARM_VS = `
attribute vec4 aSeed;
attribute vec4 aRoute;  /* the mote's own place on the route (world) and how far along it (0 mouth, 1 way out) */
uniform vec3 uHead, uVel, uLean, uFA, uFB, uFC, uFD, uShapeB, uShapeR, uFlick, uSonarC, uMapC;
uniform vec4 uFx;
uniform vec3 uNode[8]; uniform vec3 uEA[10]; uniform vec3 uEB[10];
uniform float uTime, uScale, uPxCap, uProbe, uProbeW, uSpread, uGlow, uShape, uForm, uForm2, uPulse, uShapeS, uSz;
varying float vB; varying vec4 vC;
vec3 bez(float t){ float u = 1.0 - t; return u*u*u*uFA + 3.0*u*u*t*uFB + 3.0*u*t*t*uFC + t*t*t*uFD; }
/* the Genome crystal's shell, as portal/crystal.js draws it: apexes at 1.2, four rings of eight, 96 edges */
vec3 ringV(float l, float k){
  float y = l < 0.5 ? 0.74 : l < 1.5 ? 0.22 : l < 2.5 ? -0.22 : -0.74;
  float r = (l < 0.5 || l > 2.5) ? 0.5 : 0.95;
  float a = (mod(l, 2.0) > 0.5 ? 0.3927 : 0.0) + k * 0.7854;
  return vec3(r * cos(a), y, r * sin(a));
}
vec3 crystal(float e, float t){
  vec3 A, B;
  if (e < 32.0) { float l = floor(e / 8.0), k = mod(e, 8.0); A = ringV(l, k); B = ringV(l, k + 1.0); }
  else if (e < 48.0) { float j = e - 32.0; A = vec3(0.0, j < 8.0 ? 1.2 : -1.2, 0.0); B = ringV(j < 8.0 ? 0.0 : 3.0, mod(j, 8.0)); }
  else {
    float j = e - 48.0, b = floor(j / 16.0), m = mod(j, 16.0), k = floor(m / 2.0);
    A = ringV(b < 0.5 ? 0.0 : 2.0, k + mod(m, 2.0)); B = ringV(b < 1.5 ? 1.0 : 3.0, k);
  }
  return mix(A, B, t);
}
/* a murmuration over the Map: a sheet that wanders, stretches, folds and turns, with a wave running through it */
vec3 murm(float u1, float u2, float u3){
  float t = uTime * 0.22;
  vec3 c = uMapC + vec3(6.0 * sin(t * 0.9), 7.5 + 1.5 * sin(t * 1.3), 11.0 * sin(t * 0.7 + 1.0));
  float a = u1 * 6.2831, r = sqrt(u2);
  vec2 d = vec2(cos(a), sin(a)) * r;
  d.x += 0.16 * sin(d.x * 5.0 - uTime * 1.7);
  float sx = 10.0 + 4.0 * sin(t * 1.7), sz = 4.0 + 2.2 * sin(t * 1.3 + 2.0), bend = 0.9 * sin(t * 1.1 + 0.5);
  vec3 l = vec3(d.x * sx, 1.5 * sin(d.x * 2.4 + uTime * 0.6) + 0.8 * sin(d.y * 3.1 - uTime * 0.8) + (u3 - 0.5) * 1.2, d.y * sz);
  l.z += bend * d.x * d.x * sx * 0.5; /* the sheet bends as it turns */
  float ang = t * 1.2 + 0.7 * sin(t * 0.8), ca = cos(ang), sa = sin(ang);
  return c + vec3(ca * l.x - sa * l.z, l.y, sa * l.x + ca * l.z);
}
void main(){
  float dir = aSeed.y < 0.5 ? -1.0 : 1.0;
  float a = aSeed.x * 6.2831 + uTime * (0.22 + 0.5 * aSeed.w) * dir;
  float e = acos(clamp(2.0 * aSeed.y - 1.0, -1.0, 1.0));
  float r = uSpread * (0.1 + 0.9 * pow(max(aSeed.z, 1e-4), 1.15)) * (aSeed.z > 0.955 ? 1.9 : 1.0);
  vec3 off = vec3(sin(e) * cos(a), cos(e) * 0.55, sin(e) * sin(a)) * r;
  off += 0.3 * uSpread * vec3(sin(uTime * 1.3 + aSeed.y * 31.0), sin(uTime * 1.1 + aSeed.z * 27.0), sin(uTime * 0.9 + aSeed.x * 23.0));
  off.y += 0.38 * uSpread * sin(off.x * 2.6 / uSpread + uTime * 1.4 + off.z * 1.3);
  off.xz += 0.25 * uSpread * vec2(sin(off.y * 3.0 + uTime * 1.1), cos(off.y * 2.4 - uTime * 0.9));
  float wave = sin(dot(off, vec3(0.9, 0.35, 0.6)) * 3.0 / uSpread - uTime * 2.3);
  off += vec3(0.15, 1.0, 0.1) * wave * 0.17 * uSpread;
  off += uVel * (aSeed.w - 0.62) * 0.6;
  vec3 p = uHead + off + uLean * (0.35 + 0.65 * aSeed.z);
  float pm = step(aSeed.w, 0.16);
  float reach = uProbe * (0.5 + 0.5 * aSeed.x);
  vec3 pp = bez(reach) + (0.18 + 0.4 * aSeed.y) * vec3(sin(uTime * 2.0 + aSeed.x * 40.0), 0.6 * sin(uTime * 1.7 + aSeed.y * 40.0), cos(uTime * 2.3 + aSeed.z * 40.0));
  p = mix(p, pp, pm * uProbeW);
  vec3 col = vec3(1.0, 0.52, 0.14);
  float bri = 1.0, sz = 1.0, wh = 1.0;
  /* the swarm's shapes, one at a time: each mote has one place in each, and goes to it in its own time (delay) */
  if (uForm > 0.001) {
    float role = fract(aSeed.x * 7.13 + aSeed.w * 3.71 + aSeed.z * 1.37);
    float u1 = fract(aSeed.y * 13.7 + aSeed.z * 5.3), u2 = fract(aSeed.z * 17.3 + aSeed.x * 3.1), u3 = fract(aSeed.w * 11.1 + aSeed.y * 2.3);
    vec3 q = vec3(0.0), tc = col; float tb = 1.0, ts = 1.0, delay = 0.0, tw = 0.8, own = 0.0, f = -1.0;
    /* own 0: q is in the shape's frame (across, up, along); 1: q is a place in the world; 2: q is where the mote is */
    if (uShape < 1.5) {           /* the gate at the way in: an arch with eight lights, its doorway veiled, that opens */
      float Ra = 0.95 * uShapeS, Hp = 1.35, tot = 2.0 * Hp + 3.1416 * Ra;
      if (role < 0.6) {
        float s = role < 0.5 ? u1 * tot : role < 0.56 ? (floor(u3 * 8.0) + 0.5) / 8.0 * tot : fract(u1 + uTime * 0.07 * (u2 < 0.5 ? 1.0 : -1.0)) * tot;
        vec2 c, n;
        if (s < Hp) { c = vec2(-Ra, s); n = vec2(-1.0, 0.0); }
        else if (s < Hp + 3.1416 * Ra) { float th = 3.1416 - (s - Hp) / Ra; n = vec2(cos(th), sin(th)); c = vec2(0.0, Hp) + n * Ra; }
        else { c = vec2(Ra, tot - s); n = vec2(1.0, 0.0); }
        float th2 = u2 * 6.2831, rr = (role < 0.5 ? 0.05 : role < 0.56 ? 0.075 : 0.025) * sqrt(fract(u1 * 9.1 + u3 * 3.7));
        if (role >= 0.5 && role < 0.56) { float ph = acos(2.0 * fract(u1 * 5.7 + u2 * 1.3) - 1.0); q = vec3(c + vec2(sin(ph) * cos(th2), cos(ph)) * rr, sin(ph) * sin(th2) * rr); }
        else q = vec3(c + n * cos(th2) * rr, sin(th2) * rr);
        float hk = c.y / (Hp + Ra);
        float run = exp(-pow((hk - uForm2 * 1.3) * 4.0, 2.0)) * smoothstep(0.0, 0.05, uForm2) * (1.0 - smoothstep(0.7, 1.0, uForm2));
        tc = vec3(1.0, 0.7, 0.3); tb = (role < 0.5 ? 0.85 : role < 0.56 ? 1.8 : 1.3) + 2.2 * run; tw = role < 0.5 ? 0.4 : 0.75;
        ts = role >= 0.5 && role < 0.56 ? 1.3 : 1.0; delay = 0.6 * hk;
      } else {
        float x = (u1 * 2.0 - 1.0) * Ra * 0.9, ym = Hp + sqrt(max(Ra * Ra - x * x, 0.0)), y = 0.03 + u2 * ym * 0.95;
        float o = clamp(uForm2 * 1.6 - (1.0 - abs(x) / Ra) * 0.6, 0.0, 1.0); o = o * o * (3.0 - 2.0 * o);
        x += sign(x) * o * (Ra - abs(x)) * 0.95;
        q = vec3(x, y + 0.04 * sin(uTime * 0.8 + u3 * 30.0), 0.04 * sin(uTime * 1.3 + u1 * 40.0));
        float band = pow(0.5 + 0.5 * sin(x * 4.0 + y * 2.5 - uTime * 1.6), 4.0);
        tc = mix(vec3(0.72, 0.6, 0.46), vec3(1.0, 0.82, 0.5), band); tb = (0.2 + 0.6 * band) * (1.0 - 0.7 * o); tw = 0.6; ts = 0.85;
        delay = 0.75 + 0.25 * u2;
      }
    } else if (uShape < 2.5) {    /* feel the walls: eight lights on the rock, and lines between them where the work flows */
      own = 1.0;
      if (role < 0.16) {          /* each system a small ring of light, facing the eye */
        float k = floor(u3 * 8.0), th = u2 * 6.2831, rr = 0.1 + 0.012 * sin(u1 * 40.0);
        q = uNode[int(k)] + (uShapeR * cos(th) + vec3(0.0, sin(th), 0.0)) * rr + 0.01 * vec3(sin(u1 * 61.0), sin(u1 * 47.0), cos(u1 * 53.0));
        tc = vec3(1.0, 0.76, 0.38); tb = 1.1; tw = 0.55; delay = 0.08 * k;
      } else {                    /* the flows between them: a fine line, and light carried along it */
        float k = floor(u3 * 10.0), pk = step(0.8, role);
        vec3 a = uEA[int(k)], b = uEB[int(k)], m = (a + b) * 0.5;
        vec3 cc = m + (vec3(uShapeB.x, m.y, uShapeB.z) - m) * 0.12;
        float t = pk > 0.5 ? fract(uTime * (0.2 + 0.1 * u1) + u2) : u1;
        t = 0.06 + 0.88 * t; /* the line leaves each ring at its edge */
        q = mix(mix(a, cc, t), mix(cc, b, t), t) + 0.008 * vec3(sin(u2 * 91.0), sin(u2 * 57.0), cos(u2 * 73.0));
        tc = pk > 0.5 ? vec3(1.0, 0.88, 0.62) : vec3(0.98, 0.64, 0.27);
        tb = pk > 0.5 ? 2.4 * sin(3.1416 * t) : 0.9; tw = pk > 0.5 ? 0.85 : 0.35; ts = pk > 0.5 ? 1.0 : 0.7;
        delay = 0.3 + 0.7 * (pk > 0.5 ? 1.0 : t);
      }
      float sr = length(q - uSonarC) - uFx.x;
      tb *= 1.0 + 6.0 * uFx.y * exp(-sr * sr * 3.0); /* the pings light it as they pass */
    } else if (uShape < 3.5) {    /* find the light: five lights, ranked; the brightest opens into the Genome crystal */
      float rk = role < 0.45 ? 0.0 : role < 0.67 ? 1.0 : role < 0.82 ? 2.0 : role < 0.92 ? 3.0 : 4.0;
      vec3 row = vec3((1.1 - 0.55 * rk) * uShapeS, 1.75 - 0.12 * rk, 0.0);
      vec3 row2 = vec3((0.9 - 0.6 * (rk - 1.0)) * uShapeS, 1.0 - 0.05 * rk, 0.0);
      float rad = mix(0.24, 0.07, rk / 4.0), rb = mix(1.6, 0.4, rk / 4.0);
      float th = u2 * 6.2831 + uTime * (0.6 + 0.3 * u3), ph = acos(2.0 * u1 - 1.0), rr = rad * pow(fract(u3 * 7.7 + u1 * 3.1), 0.45);
      vec3 orb = vec3(sin(ph) * cos(th), cos(ph), sin(ph) * sin(th)) * rr;
      if (rk < 0.5) {
        float heart = step(0.88, u3), yaw = uTime * 0.35, cy = cos(yaw), sy = sin(yaw);
        vec3 cp = heart > 0.5 ? orb * 0.9 : crystal(floor(u2 * 96.0), u1);
        cp = vec3(cy * cp.x - sy * cp.z, cp.y, sy * cp.x + cy * cp.z);
        cp.yz = vec2(0.976 * cp.y - 0.218 * cp.z, 0.218 * cp.y + 0.976 * cp.z);
        float g = clamp((uForm2 * 1.6 - u1 * 0.4 - 0.2) / 0.6, 0.0, 1.0); g = g * g * (3.0 - 2.0 * g);
        q = mix(row, vec3(0.0, 1.95, 0.0), uForm2) + mix(orb, cp * 0.42, g);
        tc = mix(vec3(1.0, 0.76, 0.38), heart > 0.5 ? vec3(1.0, 0.86, 0.6) : vec3(1.0, 0.72, 0.32), g);
        tb = mix(rb, heart > 0.5 ? 1.8 : 1.15, g); tw = mix(0.7, 0.5, g); ts = 1.1;
      } else {
        q = mix(row, row2, uForm2) + orb;
        tc = vec3(1.0, 0.68, 0.3); tb = rb * (1.0 - 0.25 * uForm2); tw = 0.6;
      }
      delay = 0.15 * rk + 0.25 * u3;
    } else if (uShape < 4.5) {    /* mark the dangers: five posts across the passage, a chain, red lights on the beat */
      own = 1.0;
      vec3 Fw = cross(uShapeR, vec3(0.0, 1.0, 0.0));
      float k = floor(u3 * 5.0);
      if (role < 0.26) {
        q = uNode[int(k)] + vec3(0.025 * cos(u2 * 6.2831), u1 * 0.95, 0.025 * sin(u2 * 6.2831));
        tc = vec3(0.8, 0.34, 0.1); tb = 0.6; tw = 0.2; delay = 0.12 * k + 0.25 * u1;
      } else if (role < 0.46) {
        float th = u2 * 6.2831, ph = acos(2.0 * u1 - 1.0), rr = 0.075 * (1.0 + 0.4 * uPulse) * sqrt(fract(u1 * 5.3 + u2 * 2.9));
        q = uNode[int(k)] + vec3(0.0, 1.03, 0.0) + vec3(sin(ph) * cos(th), cos(ph), sin(ph) * sin(th)) * rr;
        tc = vec3(1.0, 0.22, 0.07); tb = 0.7 + 2.0 * uPulse; tw = 0.3; ts = 1.3; delay = 0.55 + 0.1 * k;
      } else if (role < 0.88) {
        float j = floor(u3 * 4.0), t = u1, sag = 4.0 * t * (1.0 - t);
        q = mix(uNode[int(j)], uNode[int(j) + 1], t) + vec3(0.0, 0.66 - 0.16 * sag, 0.0) + Fw * 0.03 * sag * sin(uTime * 1.3 + j * 2.0)
          + 0.012 * vec3(sin(u2 * 77.0), sin(u2 * 53.0), cos(u2 * 61.0));
        float run = exp(-pow((fract((j + t) / 4.0) - fract(uTime * 0.27)) * 14.0, 2.0));
        tc = vec3(1.0, 0.4, 0.12); tb = 0.45 + 0.6 * uPulse + 1.4 * run; tw = 0.25; ts = 0.85; delay = 0.7 + 0.2 * t;
      } else {                    /* beyond the line, sparks sink away where the floor falls */
        float lt = fract(uTime * 0.22 + u2), x = (u1 * 2.0 - 1.0) * 1.4 * (1.0 - 0.55 * lt);
        q = uShapeB + uShapeR * x + Fw * (0.5 + 1.3 * u3) * (1.0 - 0.3 * lt) + vec3(0.0, 0.95 * (1.0 - lt) * (1.0 - lt), 0.0);
        tc = vec3(1.0, 0.3, 0.1); tb = (1.0 - lt) * (0.4 + 0.5 * uPulse); tw = 0.1; ts = 0.75; delay = 0.9;
      }
    } else if (uShape > 5.5) {    /* the way out: the swarm lays itself along the whole route, then lifts off it as one */
      own = 2.0;
      float sn = aRoute.w;
      vec3 rp = aRoute.xyz + vec3(0.0, 0.05 * sin(uTime * 2.0 + sn * 70.0), 0.0);
      float ft = clamp((uForm * 1.6 - (1.0 - sn) * 0.9) / 0.7, 0.0, 1.0); ft = ft * ft * (3.0 - 2.0 * ft);
      vec3 on = mix(p, rp, ft); on.y += 0.12 * length(rp - p) * sin(3.1416 * ft);
      float g = clamp((uForm2 * 1.7 - sn * 0.7) / 0.9, 0.0, 1.0); g = g * g * (3.0 - 2.0 * g);
      q = mix(on, murm(u1, u2, u3), g); q.y += 2.0 * sin(3.1416 * g);
      float spark = exp(-pow((sn - fract(uTime * 0.2)) * 14.0, 2.0));
      tc = vec3(1.0, 0.7, 0.32); tb = mix(0.55 + 1.6 * spark, 1.5, g); tw = 0.5; ts = mix(1.0, 1.35, g);
      f = max(ft, g);
    } else
    /* the torch (chamber V): the swarm stands up as a torch, foot first, then the handle, the eight-ribbed cage,
       and the flame catches; a flame mote rises, cools and is born again */
    if (role < 0.06) {            /* the foot: a low cairn the handle stands in */
      float ang = u2 * 6.2831, el = u1 * 1.45;
      float rr = 0.26 * (0.85 + 0.15 * sin(ang * 5.0 + u3 * 3.0));
      q = vec3(cos(ang) * sin(el) * rr, cos(el) * rr * 0.55, sin(ang) * sin(el) * rr);
      tc = vec3(0.62, 0.34, 0.12); tb = 0.55; delay = 0.0;
    } else if (role < 0.25) {     /* the handle, bound in a spiral wrap */
      float y = 0.08 + u1 * 1.14, ang = u2 * 6.2831;
      float wrap = smoothstep(0.55, 1.0, 0.5 + 0.5 * sin(y * 30.0 + ang));
      float rad = mix(0.042, 0.068, y / 1.22) + 0.008 * wrap;
      q = vec3(cos(ang) * rad, y, sin(ang) * rad);
      tc = mix(vec3(0.6, 0.32, 0.1), vec3(1.0, 0.7, 0.3), 0.3 + 0.7 * wrap); tb = 0.55 + 0.55 * wrap; tw = 0.35; delay = 0.06 + 0.34 * u1;
    } else if (role < 0.37) {     /* the cage: eight ribs and three rings */
      float y, ang;
      if (u3 < 0.62) { y = 1.22 + u1 * 0.34; ang = (floor(u2 * 8.0) + 0.5) * 0.7854; }
      else { y = u3 < 0.76 ? 1.22 : u3 < 0.88 ? 1.39 : 1.56; ang = u2 * 6.2831; }
      float k = (y - 1.22) / 0.34, rad = mix(0.07, 0.21, pow(k, 0.75));
      q = vec3(cos(ang) * rad, y, sin(ang) * rad);
      tc = vec3(1.0, 0.72, 0.32); tb = 1.0; tw = 0.55; delay = 0.42 + 0.12 * k;
    } else if (role < 0.88) {     /* the flame: a core and six tongues that lick up, sway and taper to their tips */
      float lt = fract(uTime * (0.55 + 0.4 * u1) + u2);
      float k = floor(u3 * 6.0), core = step(fract(u3 * 6.0), 0.3);
      float lick = 0.5 + 0.5 * sin(uTime * (1.9 + 0.41 * k) + k * 1.9) * sin(uTime * 0.77 + k * 4.1);
      float H = core > 0.5 ? 1.3 + 0.15 * sin(uTime * 3.1) : mix(0.7, 1.95, lick);
      float y = 1.36 + H * lt;
      float ta = (k + 0.5) * 1.0472 + 0.5 * sin(uTime * 0.6 + k);
      vec2 c = vec2(cos(ta), sin(ta)) * (core > 0.5 ? 0.0 : 0.07 + 0.07 * sin(lt * 3.1416));
      c += lt * lt * vec2(0.2 * sin(uTime * 3.7 + k * 1.3 - lt * 4.0), 0.2 * cos(uTime * 3.1 + k * 2.1 - lt * 3.5));
      float R = (core > 0.5 ? 0.19 : 0.09) * pow(1.0 - lt, 0.9) * smoothstep(0.0, 0.1, lt) + 0.01;
      float rr = R * sqrt(fract(u1 * 7.7 + u3 * 3.3)), ang = u1 * 6.2831 + lt * 3.0;
      q = vec3(c.x + cos(ang) * rr, y, c.y + sin(ang) * rr);
      float heat = (1.0 - lt) * (core > 0.5 ? 1.0 : 0.85);
      tc = mix(vec3(0.6, 0.07, 0.03), vec3(1.0, 0.34, 0.06), smoothstep(0.0, 0.3, heat));
      tc = mix(tc, vec3(1.0, 0.64, 0.18), smoothstep(0.3, 0.62, heat));
      tc = mix(tc, vec3(1.0, 0.9, 0.64), smoothstep(0.7, 0.95, heat));
      tb = smoothstep(0.0, 0.08, lt) * (1.0 - smoothstep(0.7, 1.0, lt)) * (core > 0.5 ? 0.75 : 1.35); ts = 1.15; tw = 0.25 * smoothstep(0.55, 0.95, heat); delay = 0.66 + 0.16 * u1;
    } else {                      /* embers, thrown up and drifting off */
      float lt = fract(uTime * 0.3 * (0.7 + 0.6 * u1) + u2);
      vec2 dr = vec2(cos(u3 * 6.2831), sin(u3 * 6.2831)) * (0.08 + 0.7 * lt * u1) + 0.3 * lt * vec2(sin(uTime * 1.3 + u3 * 9.0), cos(uTime * 1.1 + u1 * 9.0));
      q = vec3(dr.x, 1.7 + 2.1 * lt, dr.y);
      tw = 0.1; tc = vec3(1.0, 0.46, 0.12); tb = (1.0 - lt) * (0.55 + 0.45 * sin(uTime * 13.0 + u2 * 40.0)); ts = 0.75; delay = 0.8;
    }
    if (f < 0.0) { f = clamp((uForm * 1.75 - delay) / 0.55, 0.0, 1.0); f = f * f * (3.0 - 2.0 * f); }
    f *= 1.0 - pm * uProbeW; /* the probe's motes stay with the probe */
    if (uShape > 4.5 && uShape < 5.5) q *= 1.2;
    vec3 tgt = own > 0.5 ? q : uShapeB + uShapeR * q.x + vec3(0.0, q.y, 0.0) + cross(uShapeR, vec3(0.0, 1.0, 0.0)) * q.z;
    p = own > 1.5 ? q : mix(p, tgt, f);
    col = mix(col, tc, f); bri = mix(1.0, tb, f); sz = mix(1.0, ts, f); wh = mix(1.0, tw, f);
  }
  /* a flick of the pointer: half the swarm is thrown, then gathers again */
  float fm = step(fract(aSeed.x * 5.31 + aSeed.y * 2.17), 0.5);
  vec3 rd = vec3(sin(aSeed.z * 40.0), sin(aSeed.w * 37.0), cos(aSeed.y * 43.0));
  p += (uFlick * (0.5 + 1.2 * aSeed.y) + rd * length(uFlick) * 0.7) * fm * (0.35 + 0.65 * aSeed.x);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float px = 0.017 * sz * uSz * (0.6 + 0.8 * aSeed.y) * uScale / max(-mv.z, 0.05);
  gl_PointSize = clamp(px, 1.0, uPxCap * 1.5);
  vB = uGlow * bri * (0.55 + 0.45 * sin(uTime * 3.0 + aSeed.x * 50.0)) * min(1.0, px * px);
  vC = vec4(col, wh);
}`;
const SWARM_FS = `
varying float vB; varying vec4 vC;
void main(){
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = dot(q, q);
  if (r > 1.0) discard;
  float f = 1.0 - r;
  vec3 c = mix(vC.rgb, min(vC.rgb + vec3(0.0, 0.32, 0.36) * vC.w, 1.0), f * f);
  gl_FragColor = vec4(c * f * f * vB, 1.0);
}`;

/* the trail of light the swarm leaves on the floor: the Map's own gold line */
const TRAIL_VS = `
attribute float aS;
uniform float uHeadS, uScale, uPxCap, uFog, uTrail, uTSize;
varying vec3 vCol;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float on = smoothstep(aS - 4.0, aS + 4.0, uHeadS);
  float hot = exp(-max(uHeadS - aS, 0.0) * 0.03);
  float dist = max(-mv.z, 0.05);
  float px = 0.035 * uTSize * uScale / dist;
  vCol = vec3(1.0, 0.76, 0.38) * on * (0.10 + 0.5 * hot) * uTrail * exp(-dist * uFog * 0.7) * min(1.0, px * px);
  gl_PointSize = clamp(px, 1.0, uPxCap);
  if (on < 0.001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

/* the chambers' lights: glints in the rock, two marks of danger, the torch, the daylight of the way out, and the
   light falling in at the mouth */
const FX_VS = `
attribute vec2 aKS;     /* kind (0 glint, 1 danger, 2 torch, 3 daylight, 4 mouth), size (m) */
attribute float aPh;
uniform vec4 uAmp; uniform float uMouth, uTime, uScale, uPxCap, uTorchF;
varying vec3 vCol; varying float vKind;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float k = aKS.x;
  float amp = k < 0.5 ? uAmp.x * (0.55 + 0.45 * sin(uTime * 2.2 + aPh * 6.0)) : k < 1.5 ? uAmp.y * (0.6 + 0.4 * sin(uTime * 3.4 + aPh)) :
              k < 2.5 ? uAmp.z * (0.85 + 0.15 * sin(uTime * 11.0 + aPh) * sin(uTime * 4.3)) * (aKS.y > 1.0 ? uTorchF : 1.0 - 0.6 * uTorchF) : k < 3.5 ? uAmp.w : uMouth;
  vec3 col = k < 0.5 ? vec3(1.0, 0.9, 0.62) : k < 1.5 ? vec3(1.0, 0.36, 0.18) : k < 2.5 ? vec3(1.0, 0.62, 0.26) : k < 3.5 ? vec3(1.0, 0.94, 0.8) : vec3(0.62, 0.74, 1.0);
  vCol = col * amp; vKind = k;
  gl_PointSize = clamp(aKS.y * uScale / max(-mv.z, 0.05), 1.0, 900.0);
  if (amp < 0.002) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const FX_FS = `
varying vec3 vCol; varying float vKind;
void main(){
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = length(q);
  if (r > 1.0) discard;
  float g = exp(-r * r * 9.0);
  float v = g;
  if (vKind < 0.5) { float s = max(1.0 - abs(q.x) * 14.0, 0.0) * (1.0 - abs(q.y)) + max(1.0 - abs(q.y) * 14.0, 0.0) * (1.0 - abs(q.x)); v = g + 0.5 * s * s; }
  else if (vKind < 1.5) { float ring = exp(-pow(abs(r - 0.55) * 9.0, 2.0)); v = g * 0.7 + ring * 0.6; }
  else if (vKind > 2.5) { v = exp(-r * r * 3.0) * 0.8 + g * 0.6; }
  gl_FragColor = vec4(vCol * v * (1.0 - r), 1.0);
}`;

const DUST_VS = `
attribute vec4 aSeed;
uniform vec3 uCam, uHead; uniform float uTime, uScale, uPxCap, uDust;
varying vec3 vCol;
void main(){
  vec3 box = vec3(9.0, 5.0, 9.0);
  vec3 p = aSeed.xyz * box + vec3(sin(uTime * 0.1 + aSeed.w * 9.0), sin(uTime * 0.07 + aSeed.w * 5.0) * 0.5 - uTime * 0.03, cos(uTime * 0.09 + aSeed.w * 7.0));
  p = uCam + mod(p - uCam + box * 0.5, box) - box * 0.5;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float d = max(-mv.z, 0.05);
  float px = 0.008 * uScale / d;
  vec3 h = p - uHead;
  float prox = exp(-dot(h, h) * 0.12);
  vCol = (vec3(0.3, 0.38, 0.7) * 0.10 + vec3(1.0, 0.75, 0.4) * prox * 0.9) * uDust * min(1.0, px * px) * exp(-d * 0.15);
  gl_PointSize = clamp(px, 1.0, uPxCap);
}`;

/* ---------- the cave ---------- */
export function createCave(THREE, o) {
  const V3 = THREE.Vector3;
  let Wd = o.width, Ht = o.height;
  const make = (strict) => new THREE.WebGLRenderer({
    canvas: o.canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "high-performance",
    failIfMajorPerformanceCaveat: strict,
  });
  let renderer, soft = false;
  try { renderer = make(!o.allowSoftware); } catch (e) { renderer = make(false); soft = true; }
  renderer.setClearColor(0x000000, 1); /* black: the finish turns light into the screen's colours, and a tinted clear would be lifted twice */
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.autoClear = false;
  let broken = false;
  if (renderer.debug) renderer.debug.onShaderError = () => { broken = true; };

  const ext = renderer.extensions, gl2 = renderer.capabilities.isWebGL2;
  const halfRT = gl2 && (ext.has("EXT_color_buffer_float") || ext.has("EXT_color_buffer_half_float"));
  const small = Math.min(Wd, Ht) < 620;
  const tier = soft ? { name: "basic", rock: 50000, motes: 4096, dust: 400, levels: 0, dprMax: 1 }
    : !small && halfRT ? { name: "high", rock: 170000, motes: 14336, dust: 1600, levels: 5, dprMax: 1.5 }
    : halfRT ? { name: "mid", rock: 110000, motes: 9216, dust: 1000, levels: 5, dprMax: 1.5 }
    : { name: "low", rock: 70000, motes: 6144, dust: 700, levels: 4, dprMax: 1.25 };
  const DPR_STEPS = [0.6, 0.75, 1, 1.25, 1.5];
  const PX_BUDGET = 3.6e6; /* the tank's lesson: past this many pixels the GPU works hard for nothing the eye sees */
  const budget = () => Math.sqrt(PX_BUDGET / Math.max(1, Wd * Ht));
  let dpr = Math.min(o.dpr || 1, tier.dprMax, Math.max(0.6, budget()));
  dpr = DPR_STEPS.filter((s) => s <= dpr + 1e-3).pop() || 0.6;
  let bloomOn = tier.levels > 0;

  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(62, Wd / Ht, 0.05, 400);
  const R = rng(20261211);
  const put = (obj) => { obj.frustumCulled = false; scene.add(obj); return obj; };
  const glow = (vs, fs, uniforms) => new THREE.ShaderMaterial({
    vertexShader: vs, fragmentShader: fs, uniforms, blending: THREE.AdditiveBlending, transparent: true, depthTest: true, depthWrite: false,
  });
  const uTime = { value: 0 }, uScale = { value: 800 }, uPxCap = { value: 4 }, uHeadS = { value: 0 }, uHead = { value: new V3() };
  const uFog = { value: 0.05 };

  const headAt = (s) => { const [x, y] = at(s); return W(V3, x, y, HEAD_H); };

  /* the rock */
  const t0 = performance.now();
  const F = buildField();
  const rock = buildRock(F, tier.rock, R);
  const tBuild = performance.now() - t0;
  const rg = new THREE.BufferGeometry();
  rg.setAttribute("position", new THREE.BufferAttribute(rock.P.subarray(0, rock.n * 3), 3));
  rg.setAttribute("aInfo", new THREE.BufferAttribute(rock.INFO.subarray(0, rock.n * 4), 4));
  rg.setAttribute("aKC", new THREE.BufferAttribute(rock.KC.subarray(0, rock.n * 2), 2));
  rg.setAttribute("aN", new THREE.BufferAttribute(rock.N.subarray(0, rock.n * 3), 3));
  const rockU = {
    uTime, uScale, uPxCap, uFog, uHeadS, uHead, uSeeAll: { value: 0 }, uSize: { value: 1 }, uAspect: { value: Wd / Ht },
    uLamp: { value: 0 }, uLampNdc: { value: new THREE.Vector2(0, 0) }, uMem: { value: 1 },
    uFeelA: { value: new THREE.Vector4() }, uFeelB: { value: 0 },
    uSonarC: { value: new V3() }, uTorchP: { value: new V3() }, uExitP: { value: new V3() }, uFx: { value: new THREE.Vector4() },
  };
  const rockPts = put(new THREE.Points(rg, glow(ROCK_VS, DOT_FS, rockU)));

  /* the shell */
  const shell = buildShell(THREE, F);
  const skyP = W(V3, HOLE[0], HOLE[1], 6.5);
  const shellU = (kind) => ({
    uKind: { value: kind }, uRim: { value: 1 }, uHeadS, uTime, uFog, uSeeAll: rockU.uSeeAll, uRoofCut: { value: 99 }, uLamp: rockU.uLamp, uMem: rockU.uMem, uDrop: { value: DROP },
    uFeelA: rockU.uFeelA, uFeelB: rockU.uFeelB, uHead, uSonarC: rockU.uSonarC, uTorchP: rockU.uTorchP, uExitP: rockU.uExitP,
    uLampDir: { value: new V3(0, 0, 1) }, uMemCol: { value: new THREE.Color(0.2, 0.3, 0.95) }, uHole: { value: new V3((HOLE[0] - 300) * K, HOLE[1] * K, HOLE[2] * K) }, uFx: rockU.uFx, uSky: { value: new THREE.Vector4(skyP.x, skyP.y, skyP.z, 0) },
    uGlintC: { value: new THREE.Vector4() }, uDangerA: { value: new THREE.Vector4() }, uDangerB: { value: new THREE.Vector4() },
    uArr: { value: new THREE.Vector4() },
  });
  const floorU = shellU(0), roofU = shellU(1);
  roofU.uRoofCut = floorU.uRoofCut; roofU.uLampDir = floorU.uLampDir; roofU.uMemCol = floorU.uMemCol; roofU.uSky = floorU.uSky; roofU.uRim = floorU.uRim; roofU.uGlintC = floorU.uGlintC; roofU.uDangerA = floorU.uDangerA; roofU.uDangerB = floorU.uDangerB; roofU.uArr = floorU.uArr;
  const shellMat = (u) => new THREE.ShaderMaterial({ vertexShader: SHELL_VS, fragmentShader: SHELL_FS, uniforms: u, side: THREE.DoubleSide, extensions: { derivatives: true } });
  const floorMesh = put(new THREE.Mesh(shell.floor, shellMat(floorU)));
  const roofMesh = put(new THREE.Mesh(shell.roof, shellMat(roofU)));

  /* the trail */
  const tn = Math.floor(PATH.L / 1.5);
  const tp = new Float32Array(tn * 3), ts = new Float32Array(tn);
  for (let i = 0; i < tn; i++) {
    const s = i * 1.5, [x, y] = at(s), w = W(V3, x, y, 0.06);
    tp[i * 3] = w.x; tp[i * 3 + 1] = w.y; tp[i * 3 + 2] = w.z; ts[i] = s;
  }
  const tg = new THREE.BufferGeometry();
  tg.setAttribute("position", new THREE.BufferAttribute(tp, 3));
  tg.setAttribute("aS", new THREE.BufferAttribute(ts, 1));
  const trailU = { uHeadS, uScale, uPxCap, uFog, uTrail: { value: 1 }, uTSize: { value: 1 } };
  const trailPts = put(new THREE.Points(tg, glow(TRAIL_VS, DOT_FS, trailU)));

  /* the chambers' lights */
  const fx = [];
  const addFx = (v, kind, size) => fx.push([v.x, v.y, v.z, kind, size, R() * 6.28]);
  rock.glints.forEach((g) => addFx(new V3(g[0], g[1], g[2]), 0, 0.3));
  /* the line across the side passage in IV: where the swarm marks the danger (five posts between its walls) */
  const cordon = (() => {
    const fc = FEELERS[3], [px, py] = bez(fc, 0.3), [ax, ay] = bez(fc, 0.26), [bx, by] = bez(fc, 0.34);
    const l = Math.hypot(bx - ax, by - ay), dx = (bx - ax) / l, dy = (by - ay) / l, nx = -dy, ny = dx;
    let a = 0, b = 0;
    while (a < 70 && F.dist(px + nx * a, py + ny * a) > 8) a++;
    while (b < 70 && F.dist(px - nx * b, py - ny * b) > 8) b++;
    const posts = [];
    for (let k = 0; k < 5; k++) { const u = mix(-b, a, k / 4); posts.push(W(V3, px + nx * u, py + ny * u, 0.02)); }
    for (let k = 5; k < 8; k++) posts.push(posts[4].clone());
    const m = (a - b) / 2;
    return { posts, c: W(V3, px + nx * m, py + ny * m, 0.02), r: new V3(dy, 0, -dx) };
  })();
  const dangerA = cordon.c.clone().setY(cordon.c.y + 0.9);
  const torchB = W(V3, 428, 566, 0.02), flameP = W(V3, 428, 566, 2.15), emberP = W(V3, 428, 566, 0.2), torchP = flameP.clone();
  addFx(emberP, 2, 0.22); addFx(flameP, 2, 1.05);
  const exitP = W(V3, 300, 812, 2.0);
  const fg = new THREE.BufferGeometry();
  fg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(fx.flatMap((f) => [f[0], f[1], f[2]])), 3));
  fg.setAttribute("aKS", new THREE.BufferAttribute(new Float32Array(fx.flatMap((f) => [f[3], f[4]])), 2));
  fg.setAttribute("aPh", new THREE.BufferAttribute(new Float32Array(fx.map((f) => f[5])), 1));
  const fxU = { uTime, uScale, uPxCap, uAmp: { value: new THREE.Vector4() }, uMouth: { value: 0.5 }, uTorchF: { value: 0 } };
  const fxPts = put(new THREE.Points(fg, glow(FX_VS, FX_FS, fxU)));
  const eg = new THREE.BufferGeometry();
  eg.setAttribute("position", new THREE.BufferAttribute(new Float32Array([exitP.x, exitP.y, exitP.z]), 3));
  eg.setAttribute("aKS", new THREE.BufferAttribute(new Float32Array([3, 4.0]), 2));
  eg.setAttribute("aPh", new THREE.BufferAttribute(new Float32Array([0]), 1));
  const exitMat = glow(FX_VS, FX_FS, fxU); exitMat.depthTest = false;
  put(new THREE.Points(eg, exitMat)).renderOrder = 5;

  /* dust in the air, around the eye */
  const dn = tier.dust, ds = new Float32Array(dn * 4);
  for (let i = 0; i < dn * 4; i++) ds[i] = i % 4 === 3 ? R() : R() - 0.5;
  const dg = new THREE.BufferGeometry();
  dg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(dn * 3), 3));
  dg.setAttribute("aSeed", new THREE.BufferAttribute(ds, 4));
  const dustU = { uTime, uScale, uPxCap, uCam: { value: new V3() }, uHead, uDust: { value: 1 } };
  const dustPts = put(new THREE.Points(dg, glow(DUST_VS, DOT_FS, dustU)));

  /* the swarm */
  const mn = tier.motes, ms = new Float32Array(mn * 4);
  for (let i = 0; i < mn * 4; i++) ms[i] = R();
  const sg = new THREE.BufferGeometry();
  sg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(mn * 3), 3));
  sg.setAttribute("aSeed", new THREE.BufferAttribute(ms, 4));
  /* each mote's place on the route, for the way out: spread evenly from the way in to the way out */
  const ra = new Float32Array(mn * 4), sA = 130, sB = STOP_S[5];
  for (let k = 0; k < mn; k++) {
    const sn = R(), s = mix(sA, sB, sn), [x, y] = at(s), [x1, y1] = at(s - 2), [x2, y2] = at(s + 2);
    const tl = Math.hypot(x2 - x1, y2 - y1) || 1, j = (R() + R() + R() - 1.5) * 0.35, w = W(V3, x, y, 0.1);
    ra[k * 4] = w.x - ((y2 - y1) / tl) * j; ra[k * 4 + 1] = w.y; ra[k * 4 + 2] = w.z + ((x2 - x1) / tl) * j; ra[k * 4 + 3] = sn;
  }
  sg.setAttribute("aRoute", new THREE.BufferAttribute(ra, 4));
  /* chamber II's network: eight lights on the walls ahead of the eye, joined where they are nearest (a tree, and
     three more lines) */
  const net = (() => {
    const c = headAt(STOP_S[1]), eye = headAt(STOP_S[1] - LAG);
    const fx = c.x - eye.x, fz = c.z - eye.z, fl = Math.hypot(fx, fz);
    let cand = [];
    for (const cone of Wd / Ht < 0.8 ? [0.2, 0.3, 0.5] : [0.4, 0.6, 0.9]) { /* a phone sees a narrower view */
      cand = [];
      for (let k = 0; k < rock.n; k += 2) {
        if (rock.KC[k * 2 + 1] !== 1) continue;
        const x = rock.P[k * 3], y = rock.P[k * 3 + 1], z = rock.P[k * 3 + 2], h = y - base(z / K);
        if (h < 0.5 || h > 2.3) continue;
        const vx = x - eye.x, vz = z - eye.z, dh = Math.hypot(vx, vz);
        if (dh < 4.5 || dh > 11) continue;
        if (Math.acos(clamp((vx * fx + vz * fz) / (dh * fl), -1, 1)) > cone || Math.abs(Math.atan2(y - eye.y - (EYE - HEAD_H), dh)) > 0.3) continue;
        cand.push(new V3(x, y, z));
      }
      if (cand.length >= 40) break;
    }
    if (cand.length < 8) cand = Array.from({ length: 8 }, (_, k) => c.clone().add(new V3(Math.cos(k * 0.785) * 2, 0.4 * Math.sin(k * 1.7), Math.sin(k * 0.785) * 2)));
    const nodes = [cand.reduce((b, p) => (p.distanceTo(c) < b.distanceTo(c) ? p : b), cand[0])];
    while (nodes.length < 8) {
      let best = null, bd = -1;
      for (const p of cand) { const d = Math.min(...nodes.map((n) => n.distanceTo(p))); if (d > bd) { bd = d; best = p; } }
      nodes.push(best.clone());
    }
    const edges = [], inT = [0], key = (a, b) => Math.min(a, b) * 8 + Math.max(a, b), has = new Set();
    while (inT.length < 8) {
      let ba = 0, bb = 0, bd = 1e9;
      for (const a of inT) for (let b = 0; b < 8; b++) if (!inT.includes(b)) { const d = nodes[a].distanceTo(nodes[b]); if (d < bd) { bd = d; ba = a; bb = b; } }
      inT.push(bb); edges.push([ba, bb]); has.add(key(ba, bb));
    }
    const rest = [];
    for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) if (!has.has(key(a, b))) rest.push([a, b, nodes[a].distanceTo(nodes[b])]);
    rest.sort((p, q) => p[2] - q[2]).slice(0, 3).forEach((e) => edges.push([e[0], e[1]]));
    nodes.forEach((p) => { const dx = c.x - p.x, dz = c.z - p.z, l = Math.hypot(dx, dz) || 1; p.x += (dx / l) * 0.3; p.z += (dz / l) * 0.3; }); /* just off the rock */
    const mid = nodes.reduce((m, p) => m.add(p), new V3()).multiplyScalar(1 / 8);
    return { nodes, ea: edges.map((e) => nodes[e[0]]), eb: edges.map((e) => nodes[e[1]]), mid, c: W(V3, ...at(STOP_S[1]), 0), r: new V3(fz / fl, 0, -fx / fl) };
  })();
  /* chamber III's lights stand a little ahead of the swarm, across the way */
  const frameAt = (s) => { const [x1, y1] = at(s - 3), [x2, y2] = at(s + 3), l = Math.hypot(x2 - x1, y2 - y1) || 1; return new V3((y2 - y1) / l, 0, -(x2 - x1) / l); };
  const lights = { c: W(V3, ...at(STOP_S[2] + 10), 0), r: frameAt(STOP_S[2] + 10) };
  const gateB = W(V3, ...at(GATE_S), 0);
  const [mx0, mx1, my0, my1] = F.bounds;
  const SHAPES = [null,
    { b: gateB, r: new V3(1, 0, 0) }, { b: net.c, r: net.r }, { b: lights.c, r: lights.r },
    { b: cordon.c, r: cordon.r }, { b: torchB, r: new V3(1, 0, 0) }, { b: torchB, r: new V3(1, 0, 0) }];
  const swarmU = {
    uTime, uScale, uPxCap, uHead, uVel: { value: new V3() }, uLean: { value: new V3() },
    uFA: { value: new V3() }, uFB: { value: new V3() }, uFC: { value: new V3() }, uFD: { value: new V3() },
    uProbe: { value: 0 }, uProbeW: { value: 0 }, uSpread: { value: 1 },
    uShape: { value: 0 }, uForm: { value: 0 }, uForm2: { value: 0 }, uShapeB: { value: new V3() }, uShapeR: { value: new V3(1, 0, 0) },
    uShapeS: { value: 1 }, uPulse: { value: 0 }, uSz: { value: 1 }, uFlick: { value: new V3() },
    uSonarC: rockU.uSonarC, uFx: rockU.uFx, uMapC: { value: new V3(((mx0 + mx1) / 2 - 300) * K, base((my0 + my1) / 2), ((my0 + my1) / 2) * K) },
    uNode: { value: net.nodes }, uEA: { value: net.ea }, uEB: { value: net.eb },
    uGlow: { value: 0.24 * Math.sqrt(14336 / mn) },
  };
  const swarmPts = put(new THREE.Points(sg, glow(SWARM_VS, SWARM_FS, swarmU)));

  /* ---------- light: the ride's chain ---------- */
  const post = new THREE.Scene(), postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false; post.add(quad);
  const pass = (fs, uniforms, extra) => new THREE.ShaderMaterial(Object.assign({ vertexShader: QUAD_VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false }, extra || {}));
  const preMat = pass(PRE_FS, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThr: { value: 0.32 } });
  const downMat = pass(DOWN_FS, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
  const upMat = pass(UP_FS, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });
  const finMat = pass(FINISH_FS, { tScene: { value: null }, tBloom: { value: null }, uBloom: { value: 0.7 }, uTime, uRes: { value: new THREE.Vector2(1, 1) } });
  const rtOpts = { type: halfRT ? THREE.HalfFloatType : THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false };
  const rtScene = new THREE.WebGLRenderTarget(1, 1, Object.assign({}, rtOpts, { depthBuffer: true }));
  const mips = [];
  for (let i = 0; i < Math.max(tier.levels, 1); i++) mips.push(new THREE.WebGLRenderTarget(1, 1, rtOpts));
  function draw(mat, target, clear) { quad.material = mat; renderer.setRenderTarget(target); if (clear) renderer.clear(); renderer.render(post, postCam); }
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
  function sizes() {
    const w = Math.max(1, Math.round(Wd * dpr)), h = Math.max(1, Math.round(Ht * dpr));
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    rtScene.setSize(w, h);
    for (let i = 0; i < mips.length; i++) mips[i].setSize(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1)));
    finMat.uniforms.uRes.value.set(w, h);
    uScale.value = h / (2 * Math.tan((cam.fov * Math.PI) / 360));
    uPxCap.value = 2.6 * dpr;
  }
  function layout() {
    cam.aspect = Wd / Ht;
    cam.fov = Wd / Ht < 0.8 ? 74 : 62;
    cam.updateProjectionMatrix();
    rockU.uAspect.value = Wd / Ht;
    sizes();
  }
  layout();
  try { renderer.compile(scene, cam); } catch (e) {} /* every program now, not mid-walk */

  /* ---------- the walk: travel, dwell, travel ... and the rise at the way out ---------- */
  const S_START = GATE_S; /* the swarm waits at the gate, the eye a little behind it inside the mouth */
  const INTRO = 5.4; /* the way in: the Map from above, then the dive into the mouth; then the gate waits for Begin */
  const st = { mode: "intro", i: 0, t: 0, from: S_START, to: STOP_S[0], dur: 3.4, paused: false, finale: 0, outT: -1 };
  const feel = [0, 0, 0, 0, 0];
  const lit = { glint: 0, danger: 0, torch: 0 };
  let headS = S_START, camS = S_START - LAG, prevHead = null;
  const look = new V3(), lookT = new V3(), camPos = new V3(), lean = new V3(), leanT = new V3();
  const ptr = { x: 0, y: 0, tx: 0, ty: 0, on: 0, onT: 0 };
  let T = 0, running = false, introSet = false;
  const shape = { id: 0, f: 0, f2: 0 }, gate = { shown: false, t0: -1, done: false };
  const flick = new V3(), flickV = new V3();
  const feelerW = (k) => FEELERS[k].reduce((acc, v, j) => { if (j % 2 === 0) acc.push(W(V3, v, FEELERS[k][j + 1], 1.25)); return acc; }, []);
  const FW = FEELERS.map((_, k) => feelerW(k));
  const focus = [FW[0][3], net.mid, lights.c.clone().setY(lights.c.y + 1.45), cordon.c.clone().setY(cordon.c.y + 0.7), W(V3, 428, 566, 1.9), exitP];
  camS = S_START - GATE_LAG;
  camPos.copy(headAt(camS)).setY(headAt(camS).y + (EYE - HEAD_H));
  look.copy(headAt(headS));

  function travelTo(j) {
    j = clamp(j, 0, STOPS - 1);
    st.mode = "travel"; st.from = headS; st.to = STOP_S[j]; st.i = j; st.t = 0;
    st.dur = 1.3 + Math.abs(st.to - st.from) / 150;
    if (o.onStage) o.onStage(j, "travel");
  }
  function arrive() {
    st.mode = "dwell"; st.t = 0; headS = STOP_S[st.i];
    if (o.onStage) o.onStage(st.i, "dwell");
  }

  function update(dt) {
    if (!st.paused) st.t += dt;
    T += dt;
    uTime.value = T;
    if (st.mode === "intro") {
      headS = S_START;
      if (!gate.shown && st.t >= INTRO - 0.8) { gate.shown = true; if (o.onStage) o.onStage(-1, "gate"); }
    } else if (st.mode === "travel") {
      const u = clamp(st.t / st.dur, 0, 1);
      headS = mix(st.from, st.to, ease(u));
      if (u >= 1) arrive();
    } else if (st.mode === "dwell" && st.i < STOPS - 1 && st.t >= DWELL) {
      travelTo(st.i + 1);
    }
    const dwell = st.mode === "dwell" ? st.t : -1, i = st.i;

    /* the chamber's one thing */
    const probeOn = dwell >= 0 && i < 2; /* from III on the swarm is the chamber's shape, so no probe; the passage still remembers */
    const reach = probeOn ? sm(0.9, 3.0, dwell) * (1 - sm(4.6, 6.8, dwell)) : 0;
    if (dwell >= 0 && i >= 2 && i < 5) feel[i] = Math.max(feel[i], sm(2.0, 4.5, dwell) * 1.15);
    if (probeOn) {
      feel[i] = Math.max(feel[i], sm(0.9, 3.0, dwell) * 1.15);
      const f = FW[i];
      swarmU.uFA.value.copy(f[0]); swarmU.uFB.value.copy(f[1]); swarmU.uFC.value.copy(f[2]); swarmU.uFD.value.copy(f[3]);
    }
    swarmU.uProbe.value = reach;
    swarmU.uProbeW.value = probeOn ? sm(0.8, 1.3, dwell) * (1 - sm(6.2, 7.0, dwell)) : 0;
    rockU.uFeelA.value.set(feel[0], feel[1], feel[2], feel[3]); rockU.uFeelB.value = feel[4];

    const sonarT = i === 1 && dwell >= 0 ? dwell : -1;
    const ring = (t0) => (sonarT >= t0 ? [((sonarT - t0) / 2.6) * 11, sm(0, 0.25, sonarT - t0) * (1 - sm(0.6, 2.6, sonarT - t0)) * 0.5] : [0, 0]);
    const r1 = ring(0.7), r2 = ring(2.6), rr = r2[1] > 0 && r2[1] >= r1[1] * 0.5 ? r2 : r1;
    rockU.uSonarC.value.copy(headAt(STOP_S[1]));
    if (i === 3 && dwell >= 0) lit.danger = Math.max(lit.danger, sm(0.8, 2.0, dwell));
    if (i === 2 && dwell >= 0) lit.glint = Math.max(lit.glint, sm(1.0, 2.4, dwell));
    if (i === 4 && dwell >= 0) lit.torch = Math.max(lit.torch, sm(IGNITE - 0.4, IGNITE + 0.6, dwell));
    /* the swarm's shapes: the gate at the way in, then one in each chamber; one at a time, each let go before the
       next (the gate stays until the eye has passed through it) */
    let want = 0, wantF = 0, want2 = 0;
    if (!gate.done) {
      want = 1;
      wantF = st.mode === "intro" ? sm(INTRO - 2.8, INTRO + 0.4, st.t) : sm(-0.6, 1.0, (GATE_S - camS) * K) * (1 - sm(2.2, 3.2, T - gate.t0));
      want2 = gate.t0 >= 0 ? sm(0, 1.3, T - gate.t0) : 0;
      if (gate.t0 >= 0 && wantF <= 0.001 && shape.f < 0.002) gate.done = true;
    } else if (dwell >= 0) {
      const keep = 1 - sm(6.3, 7.3, dwell);
      if (i === 1) { want = 2; wantF = sm(0.2, 1.8, dwell) * keep; }
      else if (i === 2) { want = 3; wantF = sm(0.6, 2.2, dwell) * keep; want2 = sm(3.0, 4.4, dwell); }
      else if (i === 3) { want = 4; wantF = sm(0.6, 2.4, dwell) * keep; }
      else if (i === 4) { want = 5; wantF = sm(0.5, 2.5, dwell) * keep; }
      else if (i === 5) { want = 6; wantF = sm(1.8, 5.2, dwell); want2 = sm(6.0, 9.0, dwell); }
    }
    if (want !== shape.id) {
      if (shape.f < 0.002) { shape.id = want; shape.f = 0; shape.f2 = 0; }
      else { wantF = 0; want2 = shape.f2; }
    }
    shape.f += (wantF - shape.f) * (wantF > shape.f ? 1 : 1 - Math.exp(-dt * 5));
    shape.f2 += (want2 - shape.f2) * (want2 > shape.f2 ? 1 : 1 - Math.exp(-dt * 3));
    const SH = SHAPES[shape.id];
    swarmU.uShape.value = shape.id; swarmU.uForm.value = shape.f; swarmU.uForm2.value = shape.f2;
    if (SH) { swarmU.uShapeB.value.copy(SH.b); swarmU.uShapeR.value.copy(SH.r); }
    swarmU.uShapeS.value = Wd / Ht < 0.8 ? 0.78 : 1;
    swarmU.uNode.value = shape.id === 4 ? cordon.posts : net.nodes;
    swarmU.uPulse.value = i === 3 && dwell >= 0.8 ? 0.5 + 0.5 * Math.sin(2 * Math.PI * 0.54 * (dwell - 0.8)) : 0; /* the sound's beat */
    const form = shape.id === 5 ? shape.f : 0; /* the torch */
    /* arriving: a ring of gold runs out across the floor */
    const arrC = headAt(STOP_S[i]);
    floorU.uArr.value.set(arrC.x, dwell >= 0 ? sm(0, 0.25, dwell) * (1 - sm(0.8, 2.4, dwell)) * 0.55 : 0, arrC.z, dwell >= 0 ? 1 - Math.pow(1 - clamp(dwell / 2.4, 0, 1), 2.2) : 0);
    const here = (k) => (st.i === k && st.mode === "dwell" ? 1 : 0.45);
    const exitA = i === 5 ? (dwell >= 0 ? sm(0, 2.5, dwell) * (1 - 0.55 * sm(3, 8, dwell)) : 0.3) : 0;
    const flare = i === 4 && dwell >= 0 ? 1 + 1.6 * sm(IGNITE - 0.2, IGNITE + 0.2, dwell) * Math.exp(-Math.max(dwell - IGNITE - 0.2, 0) * 2.0) : 1;
    const blaze = 0.45 + 0.55 * form; /* the torch burns brightest while the swarm is it; after, a smaller flame stays */
    rockU.uFx.value.set(rr[0], rr[1], lit.torch * 1.05 * flare * blaze, exitA * 1.4);
    fxU.uTorchF.value = form;
    torchP.copy(emberP).lerp(flameP, form); /* while the swarm is the torch its light is the flame; after, an ember in the cairn */
    const g3 = headAt(STOP_S[2]);
    floorU.uGlintC.value.set(g3.x, g3.y, g3.z, lit.glint * here(2) * 0.9);
    floorU.uDangerA.value.set(dangerA.x, dangerA.y, dangerA.z, lit.danger * here(3) * 0.8);
    rockU.uTorchP.value.copy(torchP); rockU.uExitP.value.copy(exitP);
    fxU.uAmp.value.set(lit.glint * here(2) * 1.6, lit.danger * here(3) * 1.3, lit.torch * 0.3 * flare * blaze, exitA * 1.5);
    /* the skylight: dim while the gate waits (the arch is the light), and falling in as it opens */
    const gateDim = gate.t0 < 0 ? 1 - 0.65 * sm(INTRO - 2, INTRO, st.t) : 0.35 + 0.65 * sm(0.3, 2.0, T - gate.t0);
    floorU.uSky.value.w = (0.55 + (i === 0 && dwell >= 0 ? 0.9 * sm(0.3, 1.8, dwell) : 0) - 0.35 * sm(STOP_S[0], STOP_S[2], headS)) * (gate.done ? 1 : gateDim);

    /* the swarm's centre: a little ahead of the trail point, rising and settling */
    const head = headAt(headS);
    if (dwell >= 0 && i < 5) head.lerp(focus[i], 0.18 * sm(0.5, 2, dwell) * (1 - sm(5.8, 7.2, dwell)));
    if (i === 5 && dwell >= 0) head.lerp(exitP, 0.35 * sm(0.5, 3.0, dwell));
    head.y += 0.12 * Math.sin(T * 0.9);
    if (prevHead) {
      const v = head.clone().sub(prevHead).multiplyScalar(1 / Math.max(dt, 1e-3));
      swarmU.uVel.value.lerp(v.clampLength(0, 6), 1 - Math.exp(-dt * 4));
    }
    prevHead = head.clone();
    uHead.value.copy(head);
    uHeadS.value = headS;
    swarmU.uSpread.value = st.mode === "dwell" ? 0.8 + 0.07 * Math.sin(T * 0.9) : 0.62;

    /* the eye: behind the swarm, looking at it, turning toward the chamber's thing; the pointer turns it a little */
    const targetS = headS - mix(GATE_LAG, LAG, sm(STOP_S[0] - 24, STOP_S[0], headS)); /* closer at the gate; never backing into the rock */
    camS = mix(camS, targetS, 1 - Math.exp(-dt * 2.2));
    const cp = headAt(camS); cp.y += EYE - HEAD_H;
    lookT.copy(head);
    if (dwell >= 0 && i < 5) lookT.lerp(focus[i], (Wd / Ht < 0.8 ? (i === 1 || i === 3 ? 0.6 : i > 0 ? 0.3 : 0.12) : 0.4) * sm(0.4, 2.2, dwell) * (1 - sm(5.6, 7.2, dwell)));
    if (st.mode === "intro") lookT.y -= (Wd / Ht < 0.8 ? 0.6 : 0.2) * sm(INTRO - 2, INTRO, st.t); /* the gate sits above the words that wait under it */
    ptr.x = mix(ptr.x, ptr.tx, 1 - Math.exp(-dt * 3)); ptr.y = mix(ptr.y, ptr.ty, 1 - Math.exp(-dt * 3));
    ptr.on = mix(ptr.on, ptr.onT, 1 - Math.exp(-dt * 2));

    /* the way out: after the daylight, the eye rises through the rock until the whole cave lies below */
    const out = i === 5 && dwell >= 0;
    const intro = st.mode === "intro" ? 1 - sm(0.9, INTRO - 0.3, st.t) : 0;
    const rise = out ? sm(2.6, 8.0, dwell) : intro;
    st.finale = out ? rise : 0; st.outT = out ? dwell : -1;
    let up = new V3(0, 1, 0);
    if (rise > 0) {
      const [bx0, bx1, by0, by1] = F.bounds;
      const cx = (((bx0 + bx1) / 2) - 300) * K, cz = ((by0 + by1) / 2) * K, spanZ = (by1 - by0) * K, spanX = (bx1 - bx0) * K;
      const th = Math.tan((cam.fov * Math.PI) / 360), asp = Wd / Ht, wide = asp > 1.15;
      const h = Math.max(spanZ / 2 / th, spanX / 2 / (th * asp) * (wide && out ? 1.9 : 1)) * 1.08;
      const shift = wide && out ? th * asp * h * 0.42 : 0;
      const over = new V3(cx + shift, base((by0 + by1) / 2) + h, cz + 0.001);
      const overLook = new V3(cx + shift, base((by0 + by1) / 2), cz);
      const e = ease(rise);
      cp.lerp(over, e); lookT.lerp(overLook, e);
      up.set(0, 1, 0).lerp(new V3(0, 0, -1), sm(0.15, 0.7, rise)).normalize();
      const lit2 = out ? sm(0.2, 0.9, rise) : sm(0.04, 0.4, rise); /* on the way in the Map stays lit until the eye is nearly down */
      rockU.uSeeAll.value = lit2;
      floorU.uRim.value = out ? 1 : 0.35;
      if (out) floorU.uRoofCut.value = mix(14, 0.1, sm(0.05, 0.6, rise));
      else { /* the way in: only rock below the eye is drawn, so the walls rise around it; the roof closes once it is inside */
        const camH = camPos.y + camPos.z * DROP;
        floorU.uRoofCut.value = camH < 2.3 ? 99 : Math.max(0.1, 2.7 - 0.13 * (camH - 2.3));
      }
      const g = out ? e : lit2;
      floorU.uMemCol.value.setRGB(mix(0.2, 0.95, g), mix(0.3, 0.7, g), mix(0.95, 0.34, g));
      uFog.value = mix(0.13, 0.004, out ? e : sm(0.05, 0.5, rise));
      rockU.uSize.value = mix(1, 2.6, e);
      rockU.uMem.value = mix(1, 1.6, e);
      trailU.uTrail.value = mix(1, 2.2, e); trailU.uTSize.value = mix(1, 7, e); swarmU.uSz.value = mix(1, 5, e);
      dustU.uDust.value = 1 - e;
    } else {
      rockU.uSeeAll.value = 0; uFog.value = 0.13; floorU.uRoofCut.value = 99; floorU.uMemCol.value.setRGB(0.2, 0.3, 0.95); rockU.uSize.value = 1; rockU.uMem.value = 1; trailU.uTrail.value = 1; trailU.uTSize.value = 1; dustU.uDust.value = 1; swarmU.uSz.value = 1;
    }
    if (st.mode === "intro" && !introSet) { camPos.copy(cp); look.copy(lookT); introSet = true; }
    camPos.lerp(cp, 1 - Math.exp(-dt * (rise > 0 ? 8 : 5)));
    look.lerp(lookT, 1 - Math.exp(-dt * (rise > 0.02 ? 9 : 3.2)));
    cam.position.copy(camPos);
    cam.up.copy(up);
    const dist = camPos.distanceTo(look);
    const fwd = look.clone().sub(camPos).normalize(), right = new V3().crossVectors(fwd, up).normalize(), upv = new V3().crossVectors(right, fwd);
    const k = 1 - rise;
    const aim = look.clone().addScaledVector(right, ptr.x * dist * 0.28 * k).addScaledVector(upv, ptr.y * dist * 0.14 * k);
    cam.lookAt(aim);
    dustU.uCam.value.copy(camPos);
    cam.updateMatrixWorld();
    floorU.uLampDir.value.set(ptr.x, ptr.y, 0.5).unproject(cam).sub(cam.position).normalize();

    /* the lantern: the pointer's place on screen; the swarm leans toward where it points */
    rockU.uLamp.value = ptr.on * 0.9 * k;
    rockU.uLampNdc.value.set(ptr.x, ptr.y);
    leanT.copy(right).multiplyScalar(ptr.x * 1.1 * ptr.on * k).addScaledVector(upv, ptr.y * 0.5 * ptr.on * k);
    lean.lerp(leanT, 1 - Math.exp(-dt * 2));
    swarmU.uLean.value.copy(lean);

    /* the flick: a spring that throws part of the swarm and brings it home */
    flickV.addScaledVector(flick, -42 * dt).multiplyScalar(Math.exp(-dt * 7.5));
    flick.addScaledVector(flickV, dt);
    swarmU.uFlick.value.copy(flick);
    flickR.copy(right); flickU.copy(upv);
  }
  const flickR = new V3(1, 0, 0), flickU = new V3(0, 1, 0);

  /* ---------- frame-rate guard: one way, down only (sharpness, then bloom) ---------- */
  let acc = 0, frames = 0, slow = 0;
  function govern(ms) {
    acc += ms; frames++;
    if (frames < 45) return;
    const avg = acc / frames; acc = 0; frames = 0;
    if (avg > 23) {
      if (++slow < 2) return;
      slow = 0;
      const i = DPR_STEPS.indexOf(dpr);
      if (i > 0 && dpr > 0.75) { dpr = DPR_STEPS[i - 1]; sizes(); }
      else if (bloomOn) bloomOn = false;
      else if (i > 0) { dpr = DPR_STEPS[i - 1]; sizes(); }
    } else slow = 0;
  }

  let last = 0, raf = 0;
  function frame(now) {
    raf = running ? requestAnimationFrame(frame) : 0;
    if (!last) last = now;
    const ms = now - last, dt = Math.min(0.05, ms / 1000);
    last = now;
    step(dt);
    if (ms > 0 && ms < 250) govern(ms);
  }
  function step(dt) {
    update(dt);
    renderAll();
    if (broken && o.onFail) { o.onFail(new Error("shader")); broken = false; }
  }
  o.canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); running = false; if (o.onFail) o.onFail(new Error("context lost")); });

  return {
    start() { if (running) return; running = true; last = 0; raf = requestAnimationFrame(frame); },
    stop() { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; },
    step,
    next() {
      if (st.mode === "intro") { st.t = Math.max(st.t, INTRO - 1.2); return; }
      if (st.mode === "travel") { st.dur = Math.min(st.dur, st.t + 0.7); return; }
      if (st.i < STOPS - 1) travelTo(st.i + 1);
    },
    prev() { if (st.i > 0 && (st.mode === "dwell" || headS > STOP_S[st.i - 1])) travelTo(st.mode === "dwell" ? st.i - 1 : st.i - 1); },
    go(j) { if (st.mode === "intro") this.begin(j); else travelTo(j); },
    /* the gate opens and the walk begins (Begin, or a numeral, while the gate waits) */
    begin(j) { if (st.mode !== "intro") return; gate.shown = true; gate.t0 = T; travelTo(j || 0); },
    /* for stills: put the walk in chamber j, t seconds in, with everything before it already seen */
    jump(j, t) {
      for (let k = 0; k < j; k++) { if (k < 5) feel[k] = 1.15; }
      if (j > 2) lit.glint = 1; if (j > 3) lit.danger = 1; if (j > 4) lit.torch = 1;
      gate.shown = gate.done = true; gate.t0 = 0; shape.id = 0; shape.f = shape.f2 = 0;
      st.i = j; headS = STOP_S[j]; camS = headS - LAG; arrive(); st.t = 0;
      const steps = Math.round((t || 0) * 30);
      const h = headAt(camS); camPos.copy(h).setY(h.y + EYE - HEAD_H); look.copy(headAt(headS));
      for (let n = 0; n < Math.max(steps, 20); n++) update(n < steps ? 1 / 30 : 0);
    },
    pointer(x, y, on) { ptr.tx = clamp(x, -1, 1); ptr.ty = clamp(y, -1, 1); ptr.onT = on ? 1 : 0; },
    /* a quick flick of the pointer (screen units a second): part of the swarm is thrown that way, then regathers */
    flick(vx, vy) {
      const v = new V3().addScaledVector(flickR, vx).addScaledVector(flickU, vy);
      const sp = Math.min(v.length(), 12);
      if (sp < 1e-3) return;
      flickV.addScaledVector(v.normalize(), sp * 1.6);
      if (flickV.length() > 22) flickV.setLength(22);
    },
    pause(p) { st.paused = !!p; },
    resize(w, h) { Wd = w; Ht = h; dpr = Math.min(dpr, Math.max(0.6, budget())); dpr = DPR_STEPS.filter((s) => s <= dpr + 1e-3).pop() || 0.6; layout(); },
    state() { return { gate: st.mode === "intro" && gate.shown, mode: st.mode, i: st.i, p: st.mode === "dwell" ? clamp(st.t / DWELL, 0, 1) : 0, finale: st.finale, outT: st.outT, paused: st.paused }; },
    layers: { floor: () => floorMesh, roof: () => roofMesh, rock: () => rockPts, trail: () => trailPts, fx: () => fxPts, dust: () => dustPts, swarm: () => swarmPts, bloom: (b) => { bloomOn = b; } },
    info() { return { tier: tier.name, dpr, bloom: bloomOn, rock: rock.n, motes: mn, buildMs: Math.round(tBuild), glints: rock.glints.length }; },
    dispose() {
      running = false; if (raf) cancelAnimationFrame(raf);
      scene.traverse((m) => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); });
      [preMat, downMat, upMat, finMat].forEach((m) => m.dispose());
      quad.geometry.dispose();
      rtScene.dispose(); mips.forEach((m) => m.dispose());
      renderer.dispose();
    },
  };
}
