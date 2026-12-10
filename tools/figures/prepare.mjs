/* The room's figures: Merlyn and Archimedes as cut-outs, prepared for portal/room.js.

   node tools/figures/prepare.mjs <merlyn.png> [archimedes.png] [--owl <both.png> [--owl-hint <owl.png>]] [--fill-holes]
   (RGBA cut-outs of the same picture, same pose)

   One cut-out makes one layer: Merlyn (with or without Archimedes on his shoulder). Archimedes on his own plane, in
   front (portal/room.js does the rest), comes from a cut-out of him alone, or with --owl from a cut-out of the two
   together, as where it differs from Merlyn alone (in alpha or colour; cleaned to one closed shape on his shoulder;
   --owl-hint adds a rougher cut-out of him, for where the two renders barely differ, as over the hat).
   Both given (archimedes.png and --owl): he is a re-render at his own size, and is scaled and placed to fit where he
   sits in both.png, and kept at up to twice the picture's resolution (a blink and a turn of his head stay sharp).
   With --owl-motes as well, he is not a layer but the room's owl of gold motes: his file is kept small (240 px
   wide), only for where his points go and how bright each is. Run from the site's folder. Needs ffmpeg (with libsvtav1) and
   cwebp on the PATH; it is a tool for the maker, never run by the site. It
   1. crops each cut-out to what it shows and finds where that sits on merlyn-square.jpg: on a canvas the picture's
      size, where it was cut from (checked); otherwise by search, to the pixel (a render larger than the picture is
      scaled to its 1408 first, by its width ratio);
   2. fills Merlyn's holes, with colour spread from around them: with --fill-holes, any hole the cut-out encloses
      (where something in front of him was cut away; not for a cut-out whose holes are real sky); and with a separate
      Archimedes, the bite where he sat (he covers it; a little of the fill shows as the layers shift);
   3. softens the edges (the alpha is feathered over about a pixel and a half) and spreads colour under the clear
      parts, so no dark fringe shows when the picture is filtered;
   4. writes portal/figures/<name>.avif (one image, never tiled) and .webp, and portal/figures.js with where each sits.
      Each file is opaque and twice as tall: the colour above, then a gap of GAP rows, then the alpha as grey; the
      room puts them back together. (ffmpeg's AV1 encoder cannot write AVIF's separate alpha plane, and macOS's
      encoder tiles a picture this size, which Firefox cannot show; this way one plain image serves every browser.)
   A cleaner render later: run it again with the new files. Nothing else changes. */
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";

const REF = "tools/figures/merlyn-square.jpg", N = 1408, OUT = "portal/figures", GAP = 16;
const args = process.argv.slice(2), fillHoles = args.includes("--fill-holes");
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : null; };
const bothSrc = opt("--owl"), hintSrc = opt("--owl-hint"), motes = args.includes("--owl-motes");
let [merlynSrc, owlSrc] = args.filter((a) => !a.startsWith("--"));
if (!merlynSrc) { console.error("usage: node tools/figures/prepare.mjs <merlyn.png> [archimedes.png]"); process.exit(2); }
const tmp = mkdtempSync(join(tmpdir(), "figures-"));
const ff = (...a) => execFileSync("ffmpeg", ["-v", "error", "-y", ...a], { env: Object.assign({}, process.env, { SVT_LOG: "1" }) });
const size = (f) => execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", f]).toString().trim().split(",").map(Number);
function rgba(f, w, h) {
  const out = join(tmp, Math.random().toString(36).slice(2) + ".rgba");
  ff("-i", f, ...(w ? ["-vf", `scale=${w}:${h}:flags=lanczos`] : []), "-f", "rawvideo", "-pix_fmt", "rgba", out);
  return new Uint8Array(readFileSync(out));
}
const ref = rgba(REF);

/* 1. where it sits: the offset that best matches its opaque pixels to the picture (coarse, then fine) */
function register(px, w, h) {
  const pts = [];
  for (let k = 0; k < 6000 && pts.length < 1500; k++) {
    const x = Math.floor(Math.random() * w), y = Math.floor(Math.random() * h), i = (y * w + x) * 4;
    if (px[i + 3] > 250) pts.push([x, y, px[i], px[i + 1], px[i + 2]]);
  }
  const cost = (dx, dy, best) => {
    let s = 0;
    for (let j = 0; j < pts.length && s < best; j++) { const [x, y, r, g, b] = pts[j], i = ((y + dy) * N + x + dx) * 4; s += Math.abs(ref[i] - r) + Math.abs(ref[i + 1] - g) + Math.abs(ref[i + 2] - b); }
    return s;
  };
  let best = [Infinity, 0, 0];
  for (let dy = 0; dy <= N - h; dy += 3) for (let dx = 0; dx <= N - w; dx += 3) { const s = cost(dx, dy, best[0]); if (s < best[0]) best = [s, dx, dy]; }
  const [, cx, cy] = best;
  for (let dy = Math.max(0, cy - 3); dy <= Math.min(N - h, cy + 3); dy++) for (let dx = Math.max(0, cx - 3); dx <= Math.min(N - w, cx + 3); dx++) { const s = cost(dx, dy, best[0]); if (s < best[0]) best = [s, dx, dy]; }
  return { x: best[1], y: best[2], err: best[0] / pts.length / 3 };
}
/* colour spread into the unknown pixels from the known (a push-pull pyramid) */
function spread(px, w, h, known) {
  const levels = [];
  let cw = w, ch = h, c = new Float32Array(w * h * 4);
  for (let i = 0; i < w * h; i++) if (known[i]) { c[i * 4] = px[i * 4]; c[i * 4 + 1] = px[i * 4 + 1]; c[i * 4 + 2] = px[i * 4 + 2]; c[i * 4 + 3] = 1; }
  levels.push([c, cw, ch]);
  while (cw > 1 || ch > 1) {
    const nw = Math.max(1, cw >> 1), nh = Math.max(1, ch >> 1), n = new Float32Array(nw * nh * 4);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
      const sx = Math.min(cw - 1, x * 2 + a), sy = Math.min(ch - 1, y * 2 + b), i = (sy * cw + sx) * 4, o = (y * nw + x) * 4;
      for (let k = 0; k < 4; k++) n[o + k] += c[i + k];
    }
    c = n; cw = nw; ch = nh; levels.push([c, cw, ch]);
  }
  for (let l = levels.length - 2; l >= 0; l--) {
    const [c, cw, ch] = levels[l], [p, pw, ph] = levels[l + 1];
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const o = (y * cw + x) * 4;
      if (c[o + 3] >= 1) continue;
      const q = (Math.min(ph - 1, y >> 1) * pw + Math.min(pw - 1, x >> 1)) * 4, pw8 = p[q + 3] > 0 ? 1 / p[q + 3] : 0, k = 1 - Math.min(1, c[o + 3]);
      for (let j = 0; j < 3; j++) c[o + j] = (c[o + 3] > 0 ? c[o + j] / c[o + 3] : 0) * (1 - k) + p[q + j] * pw8 * k;
      c[o + 3] = 1;
    }
    for (let i = 0; i < cw * ch; i++) if (c[i * 4 + 3] !== 1) { const a = c[i * 4 + 3]; for (let j = 0; j < 3; j++) c[i * 4 + j] /= a; c[i * 4 + 3] = 1; }
  }
  const [c0] = levels[0];
  for (let i = 0; i < w * h; i++) if (!known[i]) for (let j = 0; j < 3; j++) px[i * 4 + j] = Math.round(c0[i * 4 + j]);
}
/* holes the shape encloses: clear pixels the border cannot reach through clear pixels */
function enclosed(alpha, w, h) {
  const seen = new Uint8Array(w * h), st = [];
  for (let x = 0; x < w; x++) st.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) st.push(y * w, y * w + w - 1);
  while (st.length) {
    const i = st.pop();
    if (seen[i] || alpha[i]) continue;
    seen[i] = 1;
    const x = i % w, y = (i / w) | 0;
    if (x > 0) st.push(i - 1); if (x < w - 1) st.push(i + 1); if (y > 0) st.push(i - w); if (y < h - 1) st.push(i + w);
  }
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = !alpha[i] && !seen[i] ? 1 : 0;
  return out;
}
function feather(a, w, h) {
  let t = Float32Array.from(a);
  for (let pass = 0; pass < 2; pass++) {
    const o = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0;
      for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) s += t[Math.min(h - 1, Math.max(0, y + b)) * w + Math.min(w - 1, Math.max(0, x + c))];
      o[y * w + x] = s / 9;
    }
    t = o;
  }
  return t;
}
function load(src) {
  let [w, h] = size(src);
  const whole = w === h && w >= N, k = w > N ? N / w : 1;   /* not larger than the picture it registers to */
  if (k !== 1) { w = Math.round(w * k); h = Math.round(h * k); }
  const px = rgba(src, k !== 1 ? w : 0, h);
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3] > 8) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1, c = new Uint8Array(cw * ch * 4);
  for (let y = 0; y < ch; y++) c.set(px.subarray(((y + y0) * w + x0) * 4, ((y + y0) * w + x0 + cw) * 4), y * cw * 4);
  return { px: c, w: cw, h: ch, at: whole ? { x: x0, y: y0 } : null };
}
/* how far its opaque pixels are from the picture's, there (mean, of 255) */
function differs(F, x, y) {
  let s = 0, n = 0;
  for (let j = 0; j < F.h; j += 3) for (let i = 0; i < F.w; i += 3) {
    const p = (j * F.w + i) * 4, q = ((j + y) * N + i + x) * 4;
    if (F.px[p + 3] > 250) { s += Math.abs(ref[q] - F.px[p]) + Math.abs(ref[q + 1] - F.px[p + 1]) + Math.abs(ref[q + 2] - F.px[p + 2]); n++; }
  }
  return s / n / 3;
}
const place = (F) => F.at ? Object.assign({ err: differs(F, F.at.x, F.at.y) }, F.at) : register(F.px, F.w, F.h);

/* Archimedes, from the two together less Merlyn alone (both on the picture's canvas) */
function boxBlur(src, w, h, r) {
  const t = new Float32Array(w * h), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { let s = 0; for (let k = -r; k <= r; k++) s += src[y * w + Math.min(w - 1, Math.max(0, k))];
    for (let x = 0; x < w; x++) { t[y * w + x] = s / (2 * r + 1); s += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)]; } }
  for (let x = 0; x < w; x++) { let s = 0; for (let k = -r; k <= r; k++) s += t[Math.min(h - 1, Math.max(0, k)) * w + x];
    for (let y = 0; y < h; y++) { o[y * w + x] = s / (2 * r + 1); s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x]; } }
  return o;
}
function liftOwl(bothSrc, aloneSrc, hintSrc) {
  const a = rgba(bothSrc), b = rgba(aloneSrc);
  if (a.length !== N * N * 4 || b.length !== N * N * 4) { console.error(`--owl needs both cut-outs on the picture's ${N} x ${N} canvas`); process.exit(2); }
  const d = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) {
    const dc = (Math.abs(a[i * 4] - b[i * 4]) + Math.abs(a[i * 4 + 1] - b[i * 4 + 1]) + Math.abs(a[i * 4 + 2] - b[i * 4 + 2])) / 3;
    d[i] = a[i * 4 + 3] > 128 ? Math.max(a[i * 4 + 3] - b[i * 4 + 3], dc) : 0;
  }
  /* the two renders differ a little everywhere, in fine detail; he differs a lot, over an area */
  const s = boxBlur(d, N, N, 3);
  let m = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) m[i] = s[i] > 40 ? 1 : 0;
  /* the largest piece is him */
  const lab = new Int32Array(N * N); let best = 0, bestN = 0, L = 0;
  for (let i = 0; i < N * N; i++) if (m[i] && !lab[i]) {
    L++; let n = 0; const st = [i]; lab[i] = L;
    while (st.length) { const j = st.pop(); n++; const x = j % N, y = (j / N) | 0;
      for (const k of [x > 0 ? j - 1 : -1, x < N - 1 ? j + 1 : -1, y > 0 ? j - N : -1, y < N - 1 ? j + N : -1]) if (k >= 0 && m[k] && !lab[k]) { lab[k] = L; st.push(k); } }
    if (n > bestN) { bestN = n; best = L; }
  }
  for (let i = 0; i < N * N; i++) m[i] = lab[i] === best ? 1 : 0;
  if (hintSrc) {
    const H = load(hintSrc), r = place(H);
    console.log(`owl hint at ${r.x},${r.y}, mean difference ${r.err.toFixed(1)}/255`);
    for (let y = 0; y < H.h; y++) for (let x = 0; x < H.w; x++) if (H.px[(y * H.w + x) * 4 + 3] > 127) m[(y + r.y) * N + x + r.x] = 1;
  }
  /* closed, without holes, without specks; soft by a pixel or two; never past the outline of the two together */
  const morph = (src, r, grow) => Uint8Array.from(boxBlur(Float32Array.from(src), N, N, r), (v) => grow ? (v > 0.001 ? 1 : 0) : (v > 0.999 ? 1 : 0));
  m = morph(morph(m, 4, true), 4, false);
  const fill = enclosed(m, N, N);
  for (let i = 0; i < N * N; i++) if (fill[i]) m[i] = 1;
  m = morph(morph(m, 1, false), 1, true);
  const f = feather(m, N, N);
  for (let i = 0; i < N * N; i++) a[i * 4 + 3] = Math.round(Math.min(f[i], a[i * 4 + 3] / 255) * 255);
  return a;
}
const pngOf = (px, w, h, name) => {
  const raw = join(tmp, name + ".raw"), png = join(tmp, name + ".png");
  writeFileSync(raw, px);
  ff("-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${w}x${h}`, "-i", raw, png);
  return png;
};
/* a re-render of Archimedes, scaled and placed on the one lifted from both.png: the scale and shift (no turn) whose
   colours match there best, with his outline inside the lifted one and his clear surroundings outside it */
function fitOwl(F, lifted) {
  let s0 = 12345; const Rn = () => (s0 = (s0 * 16807) % 2147483647) / 2147483647;
  const pts = [], outs = [];
  while (pts.length < 4000) { const x = Math.floor(Rn() * F.w), y = Math.floor(Rn() * F.h), i = (y * F.w + x) * 4; if (F.px[i + 3] > 250) pts.push([x, y, F.px[i], F.px[i + 1], F.px[i + 2]]); }
  for (let k = 0; k < 20000 && outs.length < 1500; k++) { const x = Math.floor(Rn() * F.w), y = Math.floor(Rn() * F.h); if (F.px[(y * F.w + x) * 4 + 3] < 5) outs.push([x, y]); }
  let lx0 = N, ly0 = N, lx1 = 0, ly1 = 0;
  for (let i = 0; i < N * N; i++) if (lifted[i * 4 + 3] > 128) { const x = i % N, y = (i / N) | 0; lx0 = Math.min(lx0, x); lx1 = Math.max(lx1, x); ly0 = Math.min(ly0, y); ly1 = Math.max(ly1, y); }
  const cost = (sc, tx, ty, best) => {
    let t = 0;
    for (const [x, y, r, g, b] of pts) {
      const X = Math.round(sc * x + tx), Y = Math.round(sc * y + ty);
      if (X < 0 || Y < 0 || X >= N || Y >= N) { t += 150; continue; }
      const j = (Y * N + X) * 4;
      t += lifted[j + 3] < 128 ? 150 : (Math.abs(lifted[j] - r) + Math.abs(lifted[j + 1] - g) + Math.abs(lifted[j + 2] - b)) / 3;
      if (t > best) return t;
    }
    for (const [x, y] of outs) { const X = Math.round(sc * x + tx), Y = Math.round(sc * y + ty); if (X >= 0 && Y >= 0 && X < N && Y < N && lifted[(Y * N + X) * 4 + 3] > 128) t += 150; if (t > best) return t; }
    return t;
  };
  const sGuess = Math.sqrt(((lx1 - lx0) * (ly1 - ly0)) / (F.w * F.h));
  let best = [Infinity];
  for (let sc = sGuess * 0.85; sc <= sGuess * 1.15; sc += sGuess * 0.01) {
    const tx0 = (lx0 + lx1) / 2 - sc * F.w / 2, ty0 = (ly0 + ly1) / 2 - sc * F.h / 2;
    for (let dx = -36; dx <= 36; dx += 3) for (let dy = -36; dy <= 36; dy += 3) { const v = cost(sc, tx0 + dx, ty0 + dy, best[0]); if (v < best[0]) best = [v, sc, tx0 + dx, ty0 + dy]; }
  }
  const [, sb, xb, yb] = best;
  for (let sc = sb - sGuess * 0.01; sc <= sb + sGuess * 0.01; sc += sGuess * 0.002) for (let dx = -3; dx <= 3; dx += 0.5) for (let dy = -3; dy <= 3; dy += 0.5) { const v = cost(sc, xb + dx, yb + dy, best[0]); if (v < best[0]) best = [v, sc, xb + dx, yb + dy]; }
  return { s: best[1], x: best[2], y: best[3], err: best[0] / (pts.length + outs.length) };
}

let M = load(merlynSrc), A = null, rm = place(M), ra = null;
if (bothSrc && owlSrc) {
  const lifted = liftOwl(bothSrc, merlynSrc, hintSrc), R0 = load(owlSrc), fit = fitOwl(R0, lifted);
  const g = motes ? Math.min(1, 240 / R0.w) : Math.min(1, 2 * fit.s), tw = Math.round(R0.w * g), th = Math.round(R0.h * g);
  A = { px: rgba(pngOf(R0.px, R0.w, R0.h, "owl-crop"), tw, th), w: tw, h: th, scaled: true };
  ra = { x: +fit.x.toFixed(1), y: +fit.y.toFixed(1), w: +(R0.w * fit.s).toFixed(1), h: +(R0.h * fit.s).toFixed(1), err: fit.err };
  console.log(`archimedes, re-rendered at ${R0.w}x${R0.h}: scaled by ${fit.s.toFixed(4)} to ${ra.w}x${ra.h} at ${ra.x},${ra.y} (match ${fit.err.toFixed(1)}; kept at ${tw}x${th})`);
} else {
  if (bothSrc) owlSrc = pngOf(liftOwl(bothSrc, merlynSrc, hintSrc), N, N, "owl");
  A = owlSrc ? load(owlSrc) : null;
  ra = A ? Object.assign(place(A), { w: A.w, h: A.h }) : null;
}
console.log(`merlyn at ${rm.x},${rm.y} (${M.w}x${M.h}), mean difference ${rm.err.toFixed(1)}/255`);
if (A && !A.scaled) console.log(`archimedes at ${ra.x},${ra.y} (${A.w}x${A.h}), mean difference ${ra.err.toFixed(1)}/255`);
/* a re-render of the same picture differs in its fine detail (about 14/255); a different pose or place, far more */
if (rm.err > 24 || (ra && ra.err > (A.scaled ? 40 : 24))) { console.error("a cut-out does not match the picture: is it the same pose?"); process.exit(1); }

/* 2. Merlyn's holes */
const am = new Uint8Array(M.w * M.h);
for (let i = 0; i < M.w * M.h; i++) am[i] = M.px[i * 4 + 3] > 127 ? 1 : 0;
const fill = fillHoles ? enclosed(am, M.w, M.h) : new Uint8Array(M.w * M.h);
let bite = 0, hole = 0;
for (let i = 0; i < fill.length; i++) hole += fill[i];
for (let y = 0; y < M.h; y++) {
  let first = -1, last = -1;
  for (let x = 0; x < M.w; x++) if (am[y * M.w + x]) { if (first < 0) first = x; last = x; }
  for (let x = Math.max(0, first); x <= last; x++) {
    const i = y * M.w + x;
    if (am[i] || fill[i]) continue;
    if (!A || A.scaled) break;
    const ox = x + rm.x - ra.x, oy = y + rm.y - ra.y;           /* under Archimedes, and between the robe on both sides */
    if (ox >= 0 && oy >= 0 && ox < A.w && oy < A.h && A.px[(oy * A.w + ox) * 4 + 3] > 127) { fill[i] = 1; bite++; }
  }
}
console.log(`filled ${hole} px of enclosed holes` + (A ? ` and ${bite} px of the bite` : ""));
for (let i = 0; i < fill.length; i++) if (fill[i]) am[i] = 1;
spread(M.px, M.w, M.h, Uint8Array.from(M.px.filter((_, j) => j % 4 === 3), (v) => (v > 127 ? 1 : 0)));

/* 3. soft edges, colour under the clear parts */
function finish(F, a) {
  const f = feather(a, F.w, F.h);
  const known = Uint8Array.from(a);
  spread(F.px, F.w, F.h, known);
  for (let i = 0; i < F.w * F.h; i++) F.px[i * 4 + 3] = Math.round(f[i] * 255);
}
finish(M, am);
if (A) {
  const aa = new Uint8Array(A.w * A.h);
  for (let i = 0; i < A.w * A.h; i++) aa[i] = A.px[i * 4 + 3] > 127 ? 1 : 0;
  finish(A, aa);
}

/* 4. files: AVIF and WebP, each one opaque image: colour, a gap, alpha */
const made = {};
function write(name, F) {
  const W = F.w + (F.w & 1), H = F.h * 2 + GAP, Hp = H + (H & 1), out = new Uint8Array(W * Hp * 4);
  for (let y = 0; y < F.h; y++) for (let x = 0; x < W; x++) {
    const sx = Math.min(F.w - 1, x), i = (y * F.w + sx) * 4, a = F.px[i + 3];
    const c = (y * W + x) * 4, al = ((y + F.h + GAP) * W + x) * 4;
    out[c] = F.px[i]; out[c + 1] = F.px[i + 1]; out[c + 2] = F.px[i + 2]; out[c + 3] = 255;
    out[al] = out[al + 1] = out[al + 2] = x < F.w ? a : 0; out[al + 3] = 255;
  }
  for (let y = F.h; y < F.h + GAP; y++) for (let x = 0; x < W; x++) out[(y * W + x) * 4 + 3] = 255;
  for (let y = F.h * 2 + GAP; y < Hp; y++) for (let x = 0; x < W; x++) out[(y * W + x) * 4 + 3] = 255;
  const raw = join(tmp, name + ".raw"), png = join(tmp, name + ".png");
  writeFileSync(raw, out);
  ff("-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${W}x${Hp}`, "-i", raw, "-pix_fmt", "rgb24", png);
  ff("-i", png, "-pix_fmt", "yuv420p", "-c:v", "libsvtav1", "-crf", "30", "-preset", "6", "-svtav1-params", "tune=0", "-frames:v", "1", join(OUT, name + ".avif"));
  execFileSync("cwebp", ["-quiet", "-q", "82", "-m", "6", "-noalpha", png, "-o", join(OUT, name + ".webp")]);
  made[name] = { W, H: Hp };
}
write("merlyn", M);
if (A) write("archimedes", A); else for (const e of ["avif", "webp"]) rmSync(join(OUT, "archimedes." + e), { force: true });
writeFileSync("portal/figures.js", `/* Where the room's figures sit on the portrait (merlyn-square.jpg, ${N} px a side): written by
   tools/figures/prepare.mjs, which also made the files in portal/figures/. A cleaner render: run that again.
   x, y, w, h: where it sits on the picture, in its pixels. Each file is W x H: the figure's colour in its top th rows
   (tw wide; th = h and tw = w where not given), then ${GAP} rows of gap, then its alpha as grey. */
export const REF = ${N}, GAP = ${GAP};
export const FIGURES = {
  merlyn: { x: ${rm.x}, y: ${rm.y}, w: ${M.w}, h: ${M.h}, W: ${made.merlyn.W}, H: ${made.merlyn.H} },
${A ? `  archimedes: { x: ${ra.x}, y: ${ra.y}, w: ${ra.w}, h: ${ra.h}, tw: ${A.w}, th: ${A.h}, W: ${made.archimedes.W}, H: ${made.archimedes.H}${motes ? ", motes: true" : ""} },\n` : ""}};
`);
rmSync(tmp, { recursive: true, force: true });
console.log(`wrote portal/figures/${A ? "{merlyn,archimedes}" : "merlyn"}.{avif,webp} and portal/figures.js`);
