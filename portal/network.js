/* Merlyn's circuitry, found in his portrait: the gold traces and the blue-white constellation lines on his hat, his
   face and his robe, turned into a network of nodes and the lines between them, and every node's distance from
   the crystal over his hand along that network. Plain JS, no DOM: it works on the picture's pixels.

   buildNetwork({ width, height, data }, { nodes, seed, mask }) returns
   { n, x, y, dist, eye, col, edges, kind, maxDist }   (x right, y down, 0…1; edges as index pairs; kind 1 = a faint link)
   mask(x, y), if given, narrows where the circuitry may be (the room passes Merlyn's own cut-out, so it sits on him) */

export const PALM = [0.589, 0.775];       /* the crystal over his hand */
export const MERLYN_EYES = [[0.522, 0.302], [0.598, 0.302]];

const pc = (pts) => pts.map(([x, y]) => [x / 100, y / 100]);
/* the wizard (hat, face and robe) and what lies in front of him, traced by hand, in percent */
const WIZARD = [
  pc([[35, 6.5], [40, 3.5], [45, 2], [49, 2.5], [51.5, 6], [53.5, 12], [55.5, 18], [58, 20.5], [63, 22], [70, 23.8],
    [76, 25.8], [79, 27.6], [78.6, 30], [76, 33], [71, 36], [66, 38.5], [61, 40], [58.5, 41], [58, 44], [57, 46.5], [56, 48],
    [58, 50], [61, 52], [64.5, 54.5], [67, 59], [69, 64], [71, 71], [73, 76], [75, 80], [77, 86], [78, 90], [79.5, 100],
    [0, 100], [0, 99], [3, 92], [5.5, 85], [7, 82], [9, 75], [10.6, 71], [12.5, 67], [14, 64.5], [16, 61], [18, 52], [21, 42],
    [24, 32], [24.5, 30.5], [27, 28], [32, 25.5], [37, 23.5], [39.5, 20], [39, 14], [37, 11]]),
  pc([[36, 11], [33, 9.8], [30.6, 11.5], [29.4, 14.5], [29.6, 16.8], [30.5, 16.6], [31, 14], [32.6, 12], [35, 12.2]]),
];
const OWL = pc([[26.6, 28.3], [31.2, 30.2], [36.6, 29.1], [37.1, 33.4], [36.9, 39.8], [37, 45.5], [36.5, 49], [34.5, 52], [34, 55],
  [33.4, 58], [28, 59.5], [23.4, 59.2], [16.3, 61], [14.2, 65], [14.5, 58], [16, 52], [17, 49], [18, 42.6], [20.6, 39.8],
  [23.8, 35.5], [24.9, 32]]);
const HAND = pc([[44, 88.5], [47, 87], [52, 87.3], [57, 88.2], [60, 90], [63, 88.5], [65.5, 86.5], [67.5, 86.5], [68.5, 88],
  [70.5, 89.5], [69.5, 91.5], [66, 94], [62, 96.5], [57, 99.2], [52, 100], [44, 100], [43, 94]]);

function inside(x, y, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
/* where the circuitry may be: on the wizard, not on the owl, his hand, or the painted crystal */
export function onWizard(x, y) {
  const gx = (x - PALM[0]) / 0.075, gy = (y - PALM[1]) / 0.085;
  if (gx * gx + gy * gy < 1) return false;
  if (inside(x, y, OWL) || inside(x, y, HAND)) return false;
  return inside(x, y, WIZARD[0]) || inside(x, y, WIZARD[1]);
}

function boxBlur(a, w, h, r) {
  const t = new Float32Array(a.length), o = new Float32Array(a.length);
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += a[y * w + Math.min(w - 1, Math.max(0, k))];
    for (let x = 0; x < w; x++) {
      t[y * w + x] = s / (2 * r + 1);
      s += a[y * w + Math.min(w - 1, x + r + 1)] - a[y * w + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += t[Math.min(h - 1, Math.max(0, k)) * w + x];
    for (let y = 0; y < h; y++) {
      o[y * w + x] = s / (2 * r + 1);
      s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x];
    }
  }
  return o;
}
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };

export function buildNetwork(px, opt = {}) {
  const W = px.width, H = px.height, d = px.data, N = W * H, target = opt.nodes || 1800;
  let s0 = (opt.seed || 7) >>> 0;
  const R = () => { s0 = (s0 + 0x6D2B79F5) >>> 0; let t = s0; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  /* the mask, at a coarse grid */
  const MG = 128, mask = new Uint8Array(MG * MG);
  for (let j = 0; j < MG; j++) for (let i = 0; i < MG; i++) {
    const x = (i + 0.5) / MG, y = (j + 0.5) / MG;
    mask[j * MG + i] = onWizard(x, y) && (!opt.mask || opt.mask(x, y)) ? 1 : 0;
  }
  const L = new Float32Array(N);
  for (let i = 0; i < N; i++) L[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
  const mean = boxBlur(L, W, H, Math.max(2, Math.round(W / 90)));
  /* a trace: brighter than its surroundings, bright enough, gold or blue-white, on the wizard */
  const T = new Float32Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!mask[Math.floor(y / H * MG) * MG + Math.floor(x / W * MG)]) continue;
    const r = d[i * 4] / 255, b = d[i * 4 + 2] / 255;
    const tint = Math.max(sm(0.04, 0.16, r - b), sm(0.0, 0.12, b - r) * sm(0.3, 0.55, L[i]));
    T[i] = sm(0.02, 0.1, L[i] - mean[i]) * sm(0.12, 0.3, L[i]) * (0.35 + 0.65 * tint);
  }
  const at = (x, y) => T[Math.min(H - 1, Math.max(0, Math.round(y * H - 0.5))) * W + Math.min(W - 1, Math.max(0, Math.round(x * W - 0.5)))];

  /* the nodes: the strongest trace points, no two closer than rmin (tuned to give about the number asked for) */
  const cand = [];
  for (let i = 0; i < N; i++) if (T[i] > 0.2) cand.push(i);
  cand.sort((a, b) => T[b] - T[a]);
  let rmin = 0.011, xs = [], ys = [];
  for (let pass = 0; pass < 8; pass++) {
    xs = []; ys = [];
    const cell = rmin, G = Math.ceil(1 / cell), grid = new Map();
    for (const i of cand) {
      const x = (i % W + 0.5) / W, y = (Math.floor(i / W) + 0.5) / H, gx = Math.floor(x / cell), gy = Math.floor(y / cell);
      let ok = true;
      for (let a = -1; a <= 1 && ok; a++) for (let b = -1; b <= 1 && ok; b++) {
        const l = grid.get((gy + b) * G + gx + a);
        if (l) for (const k of l) if ((xs[k] - x) ** 2 + (ys[k] - y) ** 2 < rmin * rmin) { ok = false; break; }
      }
      if (!ok) continue;
      const key = gy * G + gx;
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(xs.length);
      xs.push(x); ys.push(y);
    }
    if (xs.length > target * 1.12) rmin *= 1.08; else if (xs.length < target * 0.88 && pass < 7) rmin *= 0.93; else break;
  }
  /* his eyes hold stars: make sure each has a node */
  const eyeStart = xs.length;
  for (const [ex, ey] of MERLYN_EYES) { xs.push(ex); ys.push(ey); }
  const n = xs.length;

  /* the lines: to near neighbours, where the picture's own trace runs between them; a lone node links to its nearest */
  const rmax = rmin * 3.6, cell = rmax, G = Math.ceil(1 / cell) + 1, grid = new Map();
  for (let k = 0; k < n; k++) { const key = Math.floor(ys[k] / cell) * G + Math.floor(xs[k] / cell); if (!grid.has(key)) grid.set(key, []); grid.get(key).push(k); }
  const deg = new Uint8Array(n), seen = new Set(), E = [], K = [];
  const follow = (a, b) => { let s = 0; for (let t = 1; t <= 7; t++) { const u = t / 8; s += at(xs[a] + (xs[b] - xs[a]) * u, ys[a] + (ys[b] - ys[a]) * u); } return s / 7; };
  const near = (k) => {
    const out = [], gx = Math.floor(xs[k] / cell), gy = Math.floor(ys[k] / cell);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const l = grid.get((gy + b) * G + gx + a);
      if (l) for (const m of l) if (m !== k) { const dd = Math.hypot(xs[m] - xs[k], ys[m] - ys[k]); if (dd < rmax) out.push([m, dd]); }
    }
    return out.sort((p, q) => p[1] - q[1]);
  };
  const link = (a, b, kind) => {
    const key = a < b ? a * n + b : b * n + a;
    if (seen.has(key)) return false;
    seen.add(key); E.push(a, b); K.push(kind); deg[a]++; deg[b]++;
    return true;
  };
  const nb = [];
  for (let k = 0; k < n; k++) nb.push(near(k));
  for (let k = 0; k < n; k++) {
    let made = 0;
    for (const [m, dd] of nb[k]) {
      if (made >= 3 || deg[k] >= 4) break;
      if (deg[m] >= 4) continue;
      if (follow(k, m) > 0.15 && link(k, m, 0)) made++;
    }
  }
  for (let k = 0; k < n; k++) { const want = k >= eyeStart ? 3 : 2; for (const [m] of nb[k]) { if (deg[k] >= want) break; link(k, m, 1); } }

  /* distance along the network from the crystal (Dijkstra); islands it cannot reach take a jump from the nearest node it reached */
  const adj = Array.from({ length: n }, () => []);
  for (let e = 0; e < K.length; e++) {
    const a = E[e * 2], b = E[e * 2 + 1], w = Math.hypot(xs[a] - xs[b], ys[a] - ys[b]) * (K[e] ? 1.5 : 1);
    adj[a].push(b, w); adj[b].push(a, w);
  }
  const dist = new Float32Array(n).fill(Infinity), done = new Uint8Array(n);
  for (let k = 0; k < n; k++) { const dd = Math.hypot(xs[k] - PALM[0], (ys[k] - PALM[1]) * 0.9); if (dd < 0.11) dist[k] = dd; }
  for (;;) {
    let u = -1, best = Infinity;
    for (let k = 0; k < n; k++) if (!done[k] && dist[k] < best) { best = dist[k]; u = k; }
    if (u < 0) break;
    done[u] = 1;
    const l = adj[u];
    for (let i = 0; i < l.length; i += 2) { const v = l[i], nd = best + l[i + 1]; if (nd < dist[v]) dist[v] = nd; }
  }
  const reached = [];
  for (let k = 0; k < n; k++) if (Number.isFinite(dist[k])) reached.push(k);
  for (let k = 0; k < n; k++) if (!Number.isFinite(dist[k])) {
    let best = Infinity;
    for (const m of reached) best = Math.min(best, dist[m] + 1.5 * Math.hypot(xs[m] - xs[k], ys[m] - ys[k]));
    dist[k] = Number.isFinite(best) ? best : 1.5 * Math.hypot(xs[k] - PALM[0], ys[k] - PALM[1]);
  }
  let maxDist = 0;
  for (let k = 0; k < n; k++) maxDist = Math.max(maxDist, dist[k]);

  const col = new Float32Array(n * 3), eye = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    const i = Math.min(H - 1, Math.floor(ys[k] * H)) * W + Math.min(W - 1, Math.floor(xs[k] * W));
    col[k * 3] = lin(d[i * 4]); col[k * 3 + 1] = lin(d[i * 4 + 1]); col[k * 3 + 2] = lin(d[i * 4 + 2]);
    for (const [ex, ey] of MERLYN_EYES) if (Math.hypot(xs[k] - ex, ys[k] - ey) < 0.03) eye[k] = 1;
  }
  return { n, x: Float32Array.from(xs), y: Float32Array.from(ys), dist, eye, col, edges: Uint32Array.from(E), kind: Uint8Array.from(K), maxDist };
}
