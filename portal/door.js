/* The door in the portrait: a click on the picture of Merlyn and Archimedes on the home page opens it.
   The journey (portal/journey.js, the same ride as Talk to Kyle) carries you: the spark leaves the picture where you
   touched it, the swarm runs through the night wood and gathers into the crystal. Then the room (portal/room.js)
   takes the crystal over, and the swarm becomes the picture, in depth.
   Loaded only on that click, with three.js. Any key or click during the ride goes straight to the room; Escape, Back
   or the close button leave it, and the page is where it was. If anything is missing or fails (reduced motion,
   no WebGL, data saver, a slow download, an error) the full-size picture opens instead, in the page's own viewer.
   Nothing is stored and nothing is sent.

   open({ origin: the picture's button, x, y: where it was clicked, img: the picture, fallback: opens the picture itself }) */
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

/* the picture's pixels, small, for the motes: where they land and what colour they turn */
export function pixelsOf(img, n) {
  const c = document.createElement("canvas");
  c.width = n; c.height = n;
  const x = c.getContext("2d", { willReadFrequently: true });
  x.drawImage(img, 0, 0, n, n);
  return x.getImageData(0, 0, n, n);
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
  let THREE = null, J = null, Room = null, journey = null, room = null, pixels = null, image = null;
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
        canvas: rCanvas, width: w, height: h, dpr: dprOf(), image, pixels,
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
    const src = o.img && (o.img.currentSrc || o.img.src);
    const pic = new Image();
    pic.decoding = "async";
    pic.src = src || here("../merlyn-square.jpg");
    Promise.all([
      import(here("../vendor/three.module.min.js")), import(here("./journey.js")), import(here("./room.js")),
      pic.decode().then(() => pic),
    ]).then((m) => {
      clearTimeout(timer);
      if (closed) return;
      THREE = m[0]; J = m[1]; Room = m[2]; image = m[3];
      pixels = pixelsOf(image, 384);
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
