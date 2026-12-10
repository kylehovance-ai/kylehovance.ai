/* Archimedes' murmuration: when he flies, each of his gold motes is a bird, and the flock moves as one mind with no
   leader, as the geese do in the VanceSwarm art (Skein): every bird reads only its neighbours, through a coarse grid of
   their velocities (alignment, and a pressure that keeps the cloud's density even), rides a sheet that ripples and
   folds, follows a slow flow, turns in the travelling waves that run through a murmuration, and keeps near a lure
   that wanders the room on his path. Then the flock pours back onto the perch, and each bird settles into its own
   place in him: his talons first, his ear tufts and his eyes last, each with a flash as it lands.
   The geese do it on the GPU for a hundred thousand birds; a few thousand do on the CPU, in plain arrays, with no
   allocation in the step.

   createFlock(n, rank, seed) -> { pos (n*4: x, y, z, w; for the shader), burst, step, done, landed }
     w: under 1, in flight (its flash); 1 and over, landed (1 + its flash as it lands).
     rank: 0..1 per bird, the order it lands in; seed: n*4 randoms per bird.
   burst(home, c): every bird from its place in him (home: (i, out) -> out, its perched place now), out and up from c.
   step(dt, t, o): one step at flight time t (seconds since the burst). o: { lure, lureV (where the flock is
     drawn, and how it moves), tR (the time it turns home; Infinity before), home, floor (the water), avoid
     ([x, y, r] circles on the picture plane: Merlyn's face, the crystal), D (the eye's distance), size (1 wide) }. */

const G = 28;                                  /* the grid: G cells a side, around the flock's centre */
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createFlock(n, rank, seed) {
  const pos = new Float32Array(n * 4), vel = new Float32Array(n * 3), land = new Float32Array(n).fill(-1);
  const gv = new Float32Array(G * G * G * 4);
  const ctr = [0, 0, 0], hp = [0, 0, 0];
  let landed = 0, h = 0.1, K = 1;
  const cell = (x, y, z) => {
    const i = Math.floor((x - ctr[0]) / h + G / 2), j = Math.floor((y - ctr[1]) / h + G / 2), k = Math.floor((z - ctr[2]) / h + G / 2);
    return i < 0 || j < 0 || k < 0 || i >= G || j >= G || k >= G ? -1 : ((k * G + j) * G + i) * 4;
  };
  const cnt = (x, y, z) => { const c = cell(x, y, z); return c < 0 ? 0 : gv[c + 3]; };

  function burst(home, c) {
    landed = 0; land.fill(-1);
    for (let i = 0; i < n; i++) {
      home(i, hp);
      const s = seed[i * 4], s2 = seed[i * 4 + 1], s3 = seed[i * 4 + 2];
      pos[i * 4] = hp[0]; pos[i * 4 + 1] = hp[1]; pos[i * 4 + 2] = hp[2]; pos[i * 4 + 3] = 0;
      let dx = hp[0] - c[0] + (s - 0.5) * 0.06, dy = hp[1] - c[1] + (s2 - 0.5) * 0.06, dz = (s3 - 0.5) * 0.25;
      const l = Math.hypot(dx, dy, dz) + 1e-4, k = (0.5 + 1.1 * s * s2) / l;
      vel[i * 3] = dx * k * (dx > 0 ? 0.3 : 1) - 0.6; vel[i * 3 + 1] = dy * k + 0.9 + 0.5 * s3; vel[i * 3 + 2] = dz * k + 0.35;
    }
  }

  function step(dt, t, o) {
    const S = o.size || 1;
    h = 0.1 * S; K = 45 / n;                     /* a comfortable density: the flock about 45 cells of the grid */
    /* the grid: each cell's summed velocity and count */
    gv.fill(0);
    let cx = 0, cy = 0, cz = 0, m = 0;
    for (let i = 0; i < n; i++) if (land[i] < 0) { cx += pos[i * 4]; cy += pos[i * 4 + 1]; cz += pos[i * 4 + 2]; m++; }
    if (m) { ctr[0] = cx / m; ctr[1] = cy / m; ctr[2] = cz / m; }
    for (let i = 0; i < n; i++) {
      if (land[i] >= 0) continue;
      const c = cell(pos[i * 4], pos[i * 4 + 1], pos[i * 4 + 2]);
      if (c < 0) continue;
      gv[c] += vel[i * 3]; gv[c + 1] += vel[i * 3 + 1]; gv[c + 2] += vel[i * 3 + 2]; gv[c + 3] += 1;
    }
    /* the sheet the flock rides: it turns slowly, and ripples */
    const ya = t * 0.21 + 0.4, pa = 0.35 * Math.sin(t * 0.17), cyA = Math.cos(ya), syA = Math.sin(ya), cpA = Math.cos(pa), spA = Math.sin(pa);
    const L = o.lure, LV = o.lureV, lvl = Math.hypot(LV[0], LV[1], LV[2]) + 1e-4;
    const floorY = o.floor + 0.07, D = o.D, av = o.avoid || [];
    for (let i = 0; i < n; i++) {
      const i4 = i * 4, i3 = i * 3, s = seed[i4], s2 = seed[i4 + 1];
      if (land[i] >= 0) {
        o.home(i, hp);
        pos[i4] = hp[0]; pos[i4 + 1] = hp[1]; pos[i4 + 2] = hp[2];
        pos[i4 + 3] = 1 + Math.exp(-(t - land[i]) * 4) * (1 + 0.6 * s2);
        continue;
      }
      const px = pos[i4], py = pos[i4 + 1], pz = pos[i4 + 2];
      let vx = vel[i3], vy = vel[i3 + 1], vz = vel[i3 + 2];
      const spd = Math.hypot(vx, vy, vz) + 1e-4, dx = vx / spd, dy = vy / spd, dz = vz / spd;
      let fx = 0, fy = 0, fz = 0;
      /* neighbours, through the grid: fly as they fly; spread where crowded, close up where thin */
      const c = cell(px, py, pz);
      if (c >= 0 && gv[c + 3] > 0) {
        const dens = gv[c + 3] * K, a = 1.1 * sm(0.02, 0.6, dens), w = gv[c + 3];
        fx += (gv[c] / w - vx) * a; fy += (gv[c + 1] / w - vy) * a; fz += (gv[c + 2] / w - vz) * a;
        const gk = K / (2 * h), q = Math.min(1 - dens, 0) * 1.4 + Math.max(1 - dens, 0) * 0.2;
        fx += (cnt(px + h, py, pz) - cnt(px - h, py, pz)) * gk * q;
        fy += (cnt(px, py + h, pz) - cnt(px, py - h, pz)) * gk * q;
        fz += (cnt(px, py, pz + h) - cnt(px, py, pz - h)) * gk * q;
      }
      /* the lure: within a loose radius, free; beyond it, drawn back */
      const rx = px - L[0], ry = py - L[1], rz = pz - L[2], rl = Math.hypot(rx, ry, rz) + 1e-4;
      const R = (0.22 + 0.25 * s * s * s) * S, pull = Math.max(rl - R, 0) * 7;
      fx -= rx / rl * pull + rx * 0.6; fy -= ry / rl * pull + ry * 0.6; fz -= rz / rl * pull + rz * 0.6;
      /* the sheet: folds and turns; edge-on a dark blade, face-on a veil */
      const ax = cyA * rx + syA * rz, az = -syA * rx + cyA * rz, ay = cpA * ry - spA * az, bz = spA * ry + cpA * az;
      const hs = (0.09 * Math.sin(3.2 * ax / S + 0.45 * t) + 0.07 * Math.sin(4.7 * bz / S - 0.33 * t + 1) + 0.04 * Math.sin(7.5 * (ax + bz) / S + 0.7 * t)) * S;
      const gx = (0.09 * 3.2 * Math.cos(3.2 * ax / S + 0.45 * t) + 0.04 * 7.5 * Math.cos(7.5 * (ax + bz) / S + 0.7 * t));
      const gz = (0.07 * 4.7 * Math.cos(4.7 * bz / S - 0.33 * t + 1) + 0.04 * 7.5 * Math.cos(7.5 * (ax + bz) / S + 0.7 * t));
      /* its normal, back in the world (sheet frame: x = ax, y = ay, z = bz) */
      let nx = -gx, ny = 1, nz = -gz;
      const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
      /* undo the pitch (about x), then the yaw (about y) */
      const ny1 = cpA * ny + spA * nz, nz1 = -spA * ny + cpA * nz;
      const wnx = cyA * nx - syA * nz1, wny = ny1, wnz = syA * nx + cyA * nz1;
      const Fs = ay - hs - (s - 0.5) * 0.09 * S * (1 + 0.8 * Math.sin(t * 0.37 + ax * 2)), loose = 1 - 0.65 * sm(0.86, 0.97, s);
      const vn = vx * wnx + vy * wny + vz * wnz, fsh = Math.max(-1, Math.min(1, Fs)) * 9 * loose + vn * 2.2;
      fx -= wnx * fsh; fy -= wny * fsh; fz -= wnz * fsh;
      /* a slow flow, and the cruise */
      const qx = px * 0.6, qy = py * 0.6 + t * 0.015, qz = pz * 0.6, T = t * 0.11;
      let ux = Math.sin(qz + T) + 0.6 * Math.cos(qy + 0.7 * T), uy = 0.8 * Math.sin(qx + 1.3 * T) + Math.cos(qz), uz = 0.6 * Math.sin(qy) + 0.8 * Math.cos(qx + 0.4 * T);
      const un = ux * wnx + uy * wny + uz * wnz; ux -= wnx * un; uy -= wny * un; uz -= wnz * un;
      ux += dx * 0.6; uy += dy * 0.6; uz += dz * 0.6;
      const ul = Math.hypot(ux, uy, uz) + 1e-4, s0 = (0.9 + 0.45 * s) * S + lvl * 0.6;
      fx += (ux / ul * s0 - vx) * 0.5; fy += (uy / ul * s0 - vy) * 0.5; fz += (uz / ul * s0 - vz) * 0.5;
      fx += dx * (s0 - spd) * 1.3; fy += dy * (s0 - spd) * 1.3; fz += dz * (s0 - spd) * 1.3;
      fx += (LV[0] - vx) * 1.1; fy += (LV[1] - vy) * 1.1; fz += (LV[2] - vz) * 1.1;
      /* the travelling waves of turning */
      const wave = Math.sin((px * 0.7 + py * 0.18 + pz * 0.45) / S - t * 1.7) * Math.sin((-px * 0.3 + py * 0.45 + pz * 0.6) / S - t * 0.9 + 1.3);
      let sx = -dz, sz = dx; const sl = Math.hypot(sx, sz) + 1e-4; sx /= sl; sz /= sl;
      fx += sx * 1.6 * wave; fy += 0.8 * wave; fz += sz * 1.6 * wave;
      /* the room's limits: above the water; off Merlyn's face and the crystal (on the picture, as seen) */
      if (py < floorY) { fy += (floorY - py) * 60 - Math.min(vy, 0) * 4; }
      const ps = D / Math.max(D - pz, 0.3);
      for (const [cx2, cy2, r] of av) {
        const ex = px * ps - cx2, ey = py * ps - cy2, el = Math.hypot(ex, ey) + 1e-4;
        if (el < r && pz < D - 1.2) {
          const k = (1 - el / r) * 40, vin = Math.min((vx * ex + vy * ey) / el, 0) * 6;
          fx += ex / el * (k - vin); fy += ey / el * (k - vin);
        }
      }
      /* home: each to its place, softly and then quick */
      const tg = o.tR + 0.35 + 1.5 * rank[i];
      const gi = o.tR < 1e9 ? sm(tg - 0.9, tg, t) : 0;
      if (gi > 0) {
        o.home(i, hp);
        const tx = hp[0] - px, ty = hp[1] - py, tz = hp[2] - pz, w = 2.2 + 7 * gi;
        const k = gi * gi;
        fx = fx * (1 - k) + (tx * w * w - vx * 2 * w) * k;
        fy = fy * (1 - k) + (ty * w * w - vy * 2 * w) * k;
        fz = fz * (1 - k) + (tz * w * w - vz * 2 * w) * k;
        if ((gi > 0.999 && Math.hypot(tx, ty, tz) < 0.02) || t > tg + 0.45) {
          land[i] = t; landed++;
          pos[i4] = hp[0]; pos[i4 + 1] = hp[1]; pos[i4 + 2] = hp[2]; pos[i4 + 3] = 2;
          continue;
        }
      }
      const cap = 14 + 60 * gi, fl = Math.hypot(fx, fy, fz);
      if (fl > cap) { fx *= cap / fl; fy *= cap / fl; fz *= cap / fl; }
      vx += fx * dt; vy += fy * dt; vz += fz * dt;
      const vl = Math.hypot(vx, vy, vz), vc = (2.6 + 6 * gi) * S + lvl;
      if (vl > vc) { vx *= vc / vl; vy *= vc / vl; vz *= vc / vl; }
      if (!(vl < 1e4)) { vx = 0; vy = 0.5; vz = 0; }
      let ny2 = py + vy * dt;
      if (ny2 < o.floor + 0.02) { ny2 = o.floor + 0.02; if (vy < 0) vy *= -0.3; }   /* and never into it */
      vel[i3] = vx; vel[i3 + 1] = vy; vel[i3 + 2] = vz;
      pos[i4] = px + vx * dt; pos[i4 + 1] = ny2; pos[i4 + 2] = Math.min(pz + vz * dt, D - 1.0); pos[i4 + 3] = 0.15 * sm(0.5, 0.0, t);
    }
  }

  return { pos, burst, step, done: () => landed >= n, landed: () => landed, centre: () => ctr };
}
