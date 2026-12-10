/* The door in the portrait: a click on the picture of Merlyn and Archimedes on the home page opens it.
   The journey (portal/journey.js, the same ride as Talk to Kyle) carries you: the spark leaves the picture where you
   touched it, the swarm runs through the night wood and gathers into the crystal. Then the room (portal/room.js)
   takes the crystal over, and the swarm becomes the picture, in depth: Merlyn and Archimedes as cut-outs
   (portal/figures/, fetched here, on the click), Archimedes as gold motes, in the room it builds around them.
   Loaded only on that click, with three.js. Any key or click during the ride goes straight to the room; Escape, Back
   or the close button leave it, and the page is where it was. If anything is missing or fails (reduced motion,
   no WebGL, data saver, a slow download, an error) the full-size picture opens instead, in the page's own viewer.
   Nothing is stored and nothing is sent.

   open({ origin: the picture's button, x, y: where it was clicked, fallback: opens the picture itself }) */
const here = (path) => new URL(path, import.meta.url).href;
let active = null;

function sheet(id, href) {
  return new Promise((resolve, reject) => {
    let link = document.getElementById(id);
    if (link && link.sheet) return resolve();
    if (!link) {
      link = document.createElement("link");
      link.id = id; link.rel = "stylesheet"; link.href = href;
      document.head.appendChild(link);
    }
    link.addEventListener("load", () => resolve());
    link.addEventListener("error", () => reject(new Error("styles did not load")));
    setTimeout(() => (link.sheet ? resolve() : reject(new Error("styles timed out"))), 4000);
  });
}

/* Merlyn's own pixels, small, on the picture's square (over black), for the circuitry and the motes: where they
   land and what colour they turn */
export function pixelsOf(img, { FIGURES: F, REF, GAP }, n) {
  const f = F.merlyn, c = document.createElement("canvas");
  c.width = n; c.height = n;
  const x = c.getContext("2d", { willReadFrequently: true });
  const tw = f.tw || f.w, th = f.th || f.h;
  const part = (sy) => {
    x.clearRect(0, 0, n, n);
    x.drawImage(img, 0, sy, tw, th, f.x / REF * n, f.y / REF * n, f.w / REF * n, f.h / REF * n);
    return x.getImageData(0, 0, n, n);
  };
  const a = part(th + GAP).data, px = part(0), d = px.data;
  for (let i = 0; i < d.length; i += 4) { const k = a[i] / 255; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; d[i + 3] = 255; }
  return px;
}
/* a figure: the AVIF, or the WebP where AVIF does not decode */
function figure(name) {
  const load = (ext) => { const im = new Image(); im.decoding = "async"; im.src = here(`./figures/${name}.${ext}`); return im.decode().then(() => im); };
  return load("avif").catch(() => load("webp"));
}
/* Archimedes' flight poses, for later: transparent pictures of the same owl (wings up, wings down, a glide), to sit
   beside figures/archimedes.*. None yet, so none is fetched. When there are, each would be sampled as he is, by
   owlPointsOf, to the same number of points, and passed to the room as o.owlPoses; in flight, the flock's lure would
   carry one of them (each bird its own point in it, matched by rank of position), and the points would morph from
   pose to pose, wingbeat by wingbeat, instead of murmurating (portal/flock.js: where its home() is used, a pose's
   point in place of home). Not built: the list is the seam. */
export const OWL_POSES = [
  /* { name: "wings-up", src: "./figures/archimedes-wings-up" }, */
  /* { name: "wings-down", src: "./figures/archimedes-wings-down" }, */
  /* { name: "glide", src: "./figures/archimedes-glide" }, */
];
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
/* where Merlyn is, on the picture: his cut-out's alpha (and not under Archimedes, on his own), at n x n, for the circuitry */
export function maskOf(figs, { FIGURES: F, REF, GAP }, n) {
  const c = document.createElement("canvas");
  c.width = n; c.height = n;
  const x = c.getContext("2d", { willReadFrequently: true });
  const alpha = (img, f) => {
    x.clearRect(0, 0, n, n);
    const tw = f.tw || f.w, th = f.th || f.h;
    x.drawImage(img, 0, th + GAP, tw, th, f.x / REF * n, f.y / REF * n, f.w / REF * n, f.h / REF * n);
    return x.getImageData(0, 0, n, n).data;
  };
  const m = alpha(figs.merlyn, F.merlyn), o = figs.archimedes ? alpha(figs.archimedes, F.archimedes) : null;
  return (u, v) => { const i = (Math.min(n - 1, Math.floor(v * n)) * n + Math.min(n - 1, Math.floor(u * n))) * 4; return m[i] > 200 && !(o && o[i] > 40); };
}

const MARKUP = `
<canvas class="portal-canvas" aria-hidden="true"></canvas>
<canvas class="room-canvas" aria-hidden="true"></canvas>
<div class="portal-vignette" aria-hidden="true"></div>
<div class="portal-ember" aria-hidden="true"></div>
<div class="portal-flash" aria-hidden="true"></div>
<p class="sr-only portal-say" role="status">Into the portrait. Press Escape to close.</p>
<button type="button" class="portal-skip">Skip <span aria-hidden="true">→</span></button>
<button type="button" class="portal-close" aria-label="Close and go back to the page"><span aria-hidden="true">×</span></button>`;

function build(o) {
  const d = document, win = window, root = d.createElement("div");
  root.className = "portal room";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", "Merlyn and Archimedes");
  root.innerHTML = MARKUP;
  const $ = (sel) => root.querySelector(sel);
  const jCanvas = $(".portal-canvas"), rCanvas = $(".room-canvas"), flash = $(".portal-flash"), ember = $(".portal-ember");
  const skipBtn = $(".portal-skip"), closeBtn = $(".portal-close"), say = $(".portal-say");
  const qs = new URLSearchParams(win.location.search);
  const media = (q) => { try { return win.matchMedia(q).matches; } catch (e) { return false; } };
  const coarse = media("(pointer: coarse)");
  const at = qs.has("pat") ? Math.max(0, parseFloat(qs.get("pat")) || 0) : null;
  let THREE = null, J = null, Room = null, journey = null, room = null, pixels = null, figs = null, mask = null, owlPoints = null, variant = null, merlynPoints = null;
  let closed = false, skipping = false, timer = 0, jTimer = 0;

  const hushed = [];
  Array.prototype.forEach.call(d.body.children, (el) => {
    if (/^(SCRIPT|STYLE|LINK)$/.test(el.tagName)) return;
    hushed.push([el, el.inert, el.getAttribute("aria-hidden")]);
    el.inert = true; el.setAttribute("aria-hidden", "true");
  });
  const overflow = d.documentElement.style.overflow;
  d.documentElement.style.overflow = "hidden";
  d.body.appendChild(root);
  void root.offsetWidth;
  root.classList.add("is-open");
  if (!o.fromHistory) win.history.pushState({ portrait: true }, "");

  const size = () => [root.clientWidth || win.innerWidth, root.clientHeight || win.innerHeight];
  const dprOf = () => Math.min(win.devicePixelRatio || 1, coarse ? 1.5 : 2);

  function note(reason) {
    root.setAttribute("data-skipped", String(reason));
    try { console.info("[portrait] the room did not open:", reason); } catch (e) {}
  }
  /* anything wrong: close, and show the picture full size instead */
  function fail(why) {
    if (closed) return;
    note(why && why.message ? why.message : why || "unknown");
    teardown(true);
    if (win.history.state && win.history.state.portrait) win.history.back();
    if (o.fallback) o.fallback();
  }

  /* the swarm, become the crystal, hands over to the room */
  function enter() {
    if (closed || room) return;
    const [w, h] = size();
    const rect = journey && !skipping ? journey.crystalRect() : null;
    try {
      room = Room.createRoom(THREE, {
        canvas: rCanvas, width: w, height: h, dpr: dprOf(), pixels, figures: figs, mask, owlPoints, variant, merlynPoints,   /* pass-7 variant: variant, merlynPoints */
        from: rect, jt: journey ? journey.time : 0,
        allowSoftware: qs.has("soft"),
        freezeAt: at != null && at >= J.T_FORM ? at - J.T_FORM : null,
        onFail: (e) => fail(e || "render failure"),
      });
      room.start();
    } catch (e) { fail(e); return; }
    if (skipping) room.skip();
    root.classList.add("is-room");
    skipBtn.hidden = true;
    say.textContent = "Merlyn and Archimedes, in their library under the stars. Press Escape to close.";
    if (journey) {
      journey.fadeCrystal(0.7);
      jTimer = setTimeout(() => { if (journey) { journey.dispose(); journey = null; } }, skipping ? 400 : 1300);
    }
    closeBtn.focus({ preventScroll: true });
  }
  function doSkip() {
    if (room || closed) return;
    skipping = true;
    if (journey) journey.skip();               /* the journey's arrival calls enter() */
    else if (Room) enter();
  }

  function ride() {
    const [w, h] = size();
    const cx = o.x != null ? o.x : w / 2, cy = o.y != null ? o.y : h / 2;
    ember.style.left = cx + "px"; ember.style.top = cy + "px";
    root.classList.add("is-riding");
    skipBtn.focus({ preventScroll: true });
    timer = setTimeout(() => fail("slow download (8s)"), 8000);
    const three = import(here("../vendor/three.module.min.js")), jr = import(here("./journey.js"));
    import(here("./room.js")).then((R) => Promise.all([
      three, jr, R,
      figure("merlyn"), R.FIGURES.archimedes ? figure("archimedes") : null,
    ])).then((m) => {
      clearTimeout(timer);
      if (closed) return;
      THREE = m[0]; J = m[1]; Room = m[2];
      figs = { merlyn: m[3], archimedes: m[4] };
      pixels = pixelsOf(figs.merlyn, Room, 384);
      mask = maskOf(figs, Room, 192);
      owlPoints = owlPointsOf(figs.archimedes, Room, 6000);
      /* pass-7 variant: ?ground=, ?fx=, ?motes=1 (preview only) */
      variant = Room.variantOf ? Room.variantOf(win.location.search) : null;
      if (variant && variant.motes) merlynPoints = Room.merlynPointsOf(figs.merlyn, Room, Math.min(w, h) < 620 ? 40000 : 150000);
      if (skipping) { enter(); return; }
      journey = J.createJourney(THREE, {
        canvas: jCanvas, width: w, height: h, dpr: dprOf(),
        origin: [cx / w * 2 - 1, 1 - cy / h * 2],
        allowSoftware: qs.has("soft"),
        freezeAt: at != null ? Math.min(at, J.T_FORM) : null,
        onFlash: (v) => { flash.style.opacity = v < 0.004 ? "0" : v.toFixed(3); },
        onArrive: () => { if (at == null || at >= J.T_FORM) setTimeout(enter, 0); },
        onFail: (e) => { if (!room) fail(e || "render failure"); },
      });
      journey.start();
      if (at != null && at >= J.T_FORM) journey.step(0);
      root.classList.add("is-live");
    }).catch(fail);
  }

  function teardown(quick) {
    if (closed) return;
    closed = true;
    clearTimeout(timer); clearTimeout(jTimer);
    for (const g of [journey, room]) if (g) { try { g.dispose(); } catch (e) {} }
    journey = room = null;
    d.removeEventListener("keydown", onKey, true);
    root.removeEventListener("pointerdown", onPointer, true);
    root.removeEventListener("pointermove", onMove);
    win.removeEventListener("resize", onResize);
    hushed.forEach((x) => { x[0].inert = x[1]; if (x[2] === null) x[0].removeAttribute("aria-hidden"); else x[0].setAttribute("aria-hidden", x[2]); });
    d.documentElement.style.overflow = overflow;
    root.classList.add("is-leaving");
    setTimeout(() => root.remove(), quick ? 0 : 280);
    active = null;
    if (!quick && o.origin && o.origin.focus) o.origin.focus({ preventScroll: true });
  }
  function close() {
    if (win.history.state && win.history.state.portrait) win.history.back(); else teardown();
  }
  function onKey(ev) {
    if (ev.key === "Escape") { ev.preventDefault(); if (room) close(); else doSkip(); return; }
    if (!room) {
      if (ev.repeat || /^(Shift|Control|Alt|Meta|CapsLock|Fn|Tab)$/.test(ev.key)) return;
      if (!(ev.metaKey || ev.ctrlKey || ev.altKey)) ev.preventDefault();
      doSkip(); return;
    }
    if (ev.key === "Tab") { ev.preventDefault(); closeBtn.focus(); }
  }
  function onPointer(ev) {
    if (ev.button > 0 || closeBtn.contains(ev.target)) return;
    if (!room) { doSkip(); return; }
    const [w, h] = size();
    room.pointer(ev.clientX / w * 2 - 1, 1 - ev.clientY / h * 2);
    room.pulse();
  }
  function onMove(ev) {
    if (!room) return;
    const [w, h] = size();
    room.pointer(ev.clientX / w * 2 - 1, 1 - ev.clientY / h * 2);
  }
  function onResize() {
    const [w, h] = size();
    if (journey) journey.resize(w, h);
    if (room) room.resize(w, h);
  }
  d.addEventListener("keydown", onKey, true);
  win.addEventListener("resize", onResize);
  root.addEventListener("pointerdown", onPointer, true);
  root.addEventListener("pointermove", onMove, { passive: true });
  skipBtn.addEventListener("click", doSkip);
  closeBtn.addEventListener("click", close);

  const saveData = !!(navigator.connection && navigator.connection.saveData);
  const why = media("(prefers-reduced-motion: reduce)") ? "prefers-reduced-motion"
    : saveData ? "data saver on" : !win.WebGL2RenderingContext && !win.WebGLRenderingContext ? "no WebGL" : "";
  if (why) { setTimeout(() => fail(why), 0); return { teardown }; }
  try { ride(); } catch (e) { setTimeout(() => fail(e), 0); }
  return { teardown };
}

export async function open(opts) {
  if (active) return;
  active = {};
  try {
    await Promise.all([sheet("portal-css", here("../contact/contact.css")), sheet("room-css", here("./room.css"))]);
    active = build(opts || {});
  } catch (e) {
    active = null;
    throw e;
  }
}

/* Back closes the room. (Forward does not reopen it: the ride is not replayed by history.) */
window.addEventListener("popstate", () => { if (active && active.teardown) active.teardown(); });
