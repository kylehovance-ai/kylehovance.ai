/* Archimedes as points, sampled from his picture (portal/figures/archimedes.*): the one owl of the site. The portrait
   room (portal/door.js, portal/room.js) makes him of these, and the cave's way out (portal/cave-door.js) lands its
   flock as him on the button. Pass the figures (portal/figures.js: FIGURES, REF, GAP, OWL_EYES). */
/* Archimedes as points (the room's owl of gold motes): n of them, where he is opaque, on the picture's square, each
   with his brightness there, whether it is one of his eyes, and whether it is on his edge */
export function owlPointsOf(img, { FIGURES: F, REF, GAP, OWL_EYES }, n) {
  const f = F.archimedes;
  if (!f || !img) return null;
  const tw = f.tw || f.w, th = f.th || f.h, cw = Math.max(8, Math.round(tw / 3)), ch = Math.max(8, Math.round(th / 3));
  const c = document.createElement("canvas");
  c.width = cw; c.height = ch;
  const x = c.getContext("2d", { willReadFrequently: true });
  const part = (sy) => { x.clearRect(0, 0, cw, ch); x.drawImage(img, 0, sy, tw, th, 0, 0, cw, ch); return x.getImageData(0, 0, cw, ch).data; };
  const col = part(0), al = part(th + GAP);
  const X = new Float32Array(n), Y = new Float32Array(n), C = new Float32Array(n * 3);
  let s = 20260321, k = 0;
  const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let tries = 0; k < n && tries < n * 60; tries++) {
    const u = R(), v = R(), i = (Math.floor(v * ch) * cw + Math.floor(u * cw)) * 4;
    if (al[i] < 200) continue;
    const x = (f.x + u * f.w) / REF, y = (f.y + v * f.h) / REF, lin = (j) => Math.pow(col[i + j] / 255, 2.2);
    X[k] = x; Y[k] = y;
    C[k * 3] = 0.2126 * lin(0) + 0.7152 * lin(1) + 0.0722 * lin(2);
    C[k * 3 + 1] = OWL_EYES.some(([ex, ey]) => Math.hypot(x - ex, y - ey) < 0.0125) ? 1 : 0;
    const px = Math.floor(u * cw), py = Math.floor(v * ch), A = (dx, dy) => al[(Math.min(ch - 1, Math.max(0, py + dy)) * cw + Math.min(cw - 1, Math.max(0, px + dx))) * 4];
    C[k * 3 + 2] = Math.min(A(-2, 0), A(2, 0), A(0, -2), A(0, 2)) < 100 ? 1 : 0;
    k++;
  }
  return { n: k, x: X, y: Y, c: C };
}
