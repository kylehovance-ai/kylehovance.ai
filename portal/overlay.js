/* The portal: a dialog that opens over the page when a visitor asks to talk to Kyle.
   It plays the journey (portal/journey.js, on three.js) and ends at the contact form. Any key or click skips it.
   Loaded only on that click. If anything is missing or slow (reduced motion, no WebGL, a weak device,
   a failed download, an error) the form simply fades in over a still background.
   Back and Escape always work. Nothing is stored and nothing is sent until the form is submitted. */
import { FORM_HTML, wire } from "../contact/form.js";

const here = (path) => new URL(path, import.meta.url).href;
let active = null;

function styles() {
  return new Promise((resolve, reject) => {
    let link = document.getElementById("portal-css");
    if (link && link.sheet) return resolve();
    if (!link) {
      link = document.createElement("link");
      link.id = "portal-css"; link.rel = "stylesheet"; link.href = here("../contact/contact.css");
      document.head.appendChild(link);
    }
    link.addEventListener("load", () => resolve());
    link.addEventListener("error", () => reject(new Error("portal styles did not load")));
    setTimeout(() => (link.sheet ? resolve() : reject(new Error("portal styles timed out"))), 4000);
  });
}

const MARKUP = `
<canvas class="portal-canvas" aria-hidden="true"></canvas>
<svg class="arrive-crystal" viewBox="0 0 400 400" aria-hidden="true" focusable="false"><use href="#crystal-8" /></svg>
<div class="arrive-crystal-live" aria-hidden="true"><canvas></canvas></div>
<div class="portal-vignette" aria-hidden="true"></div>
<div class="portal-ember" aria-hidden="true"></div>
<div class="portal-flash" aria-hidden="true"></div>
<p class="sr-only portal-say" role="status">On the way to the contact form. Press Escape to skip.</p>
<button type="button" class="portal-skip">Skip <span aria-hidden="true">→</span></button>
<div class="arrive" hidden>
  <button type="button" class="portal-close" aria-label="Close and go back to the page"><span aria-hidden="true">×</span></button>
  <div class="arrive-grid">
    <div class="arrive-intro">
      <p class="kicker">You made it through</p>
      <h2 id="portal-title" tabindex="-1">Talk to Kyle</h2>
      <p class="lede">Tell me what you’re working on. I read every message and reply myself. It starts with a 20-minute conversation.</p>
    </div>
    <div class="cpanel">${FORM_HTML}</div>
  </div>
</div>`;

function build(o) {
  const d = document, win = window, root = d.createElement("div");
  root.className = "portal arrive-static";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-labelledby", "portal-title");
  root.innerHTML = MARKUP;
  const $ = (sel) => root.querySelector(sel);
  const canvas = $(".portal-canvas"), flash = $(".portal-flash"), ember = $(".portal-ember"), skip = $(".portal-skip");
  const arriveEl = $(".arrive"), title = $("#portal-title"), say = $(".portal-say");
  const form = wire($(".cform"), { topic: o.topic });
  const qs = new URLSearchParams(win.location.search);
  const media = (q) => { try { return win.matchMedia(q).matches; } catch (e) { return false; } };
  const coarse = media("(pointer: coarse)");
  let journey = null, arrived = false, closed = false, timer = 0, live = null, liveTimer = 0;
  const liveEl = $(".arrive-crystal-live");

  /* everything behind the dialog goes quiet while it is open */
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
  if (!o.fromHistory) win.history.pushState({ portal: true }, "");

  function note(reason) {
    root.setAttribute("data-skipped", String(reason));
    try { console.info("[portal] skipped the ride:", reason); } catch (e) {}
    if (qs.has("debug")) {
      const tag = d.createElement("p");
      tag.style.cssText = "position:fixed;left:12px;bottom:12px;z-index:9;margin:0;padding:6px 10px;font:12px/1.3 monospace;color:#05080f;background:#f3c97a;border-radius:4px";
      tag.textContent = "portal skipped: " + reason;
      root.appendChild(tag);
    }
  }
  function placeLive() {
    if (!journey || !journey.crystalRect) return false;
    const c = journey.crystalRect(), size = Math.round(c.unit * 4);
    if (!(size > 40)) return false;
    Object.assign(liveEl.style, { left: Math.round(c.x - size / 2) + "px", top: Math.round(c.y - size / 2) + "px",
      width: size + "px", height: size + "px", marginLeft: "0" });
    return true;
  }
  function goLive() {
    if (closed || live) return;
    import(here("./crystal.js")).then((m) => {
      if (closed || live) return;
      placeLive();
      live = m.mountCrystal(liveEl);
      void liveEl.offsetWidth;
      root.classList.add("has-live-crystal");
      if (journey && journey.fadeCrystal) journey.fadeCrystal(0.9);
    }).catch((e) => { try { console.info("[portal] live crystal unavailable:", e && e.message); } catch (x) {} });
  }
  function arrive() {
    if (arrived || closed) return;
    arrived = true;
    clearTimeout(timer);
    skip.hidden = true;
    say.textContent = "";
    arriveEl.hidden = false;
    root.classList.add("is-arrived");
    void arriveEl.offsetWidth;
    arriveEl.classList.add("is-in");
    /* the hero's own crystal takes over: same form, same slow turn, leaning toward the mouse */
    liveTimer = setTimeout(goLive, journey ? 500 : 0);
    /* focus goes into the form; on touch screens it goes to the form's heading, so the keyboard doesn't cover the arrival */
    if (coarse) title.focus({ preventScroll: true }); else form.focusFirst();
  }
  function fail(why) {
    if (closed) return;
    note(why && why.message ? why.message : why || "unknown");
    if (journey) { try { journey.dispose(); } catch (e) {} journey = null; }
    root.classList.remove("is-live");
    arrive();
  }
  function doSkip() {
    if (journey) journey.skip();
    arrive();
  }
  function ride() {
    const r = o.origin && o.origin.getBoundingClientRect ? o.origin.getBoundingClientRect() : null;
    const w = root.clientWidth || win.innerWidth, h = root.clientHeight || win.innerHeight;
    const seen = r && r.width && r.bottom > 0 && r.top < h;
    const cx = seen ? r.left + r.width / 2 : w / 2, cy = seen ? r.top + r.height / 2 : h * 0.62;
    ember.style.left = cx + "px"; ember.style.top = cy + "px";
    root.classList.add("is-riding");
    skip.focus({ preventScroll: true });
    timer = setTimeout(() => fail("slow download (8s)"), 8000);
    Promise.all([import(here("../vendor/three.module.min.js")), import(here("./journey.js"))]).then((mods) => {
      clearTimeout(timer);
      if (closed) return;
      journey = mods[1].createJourney(mods[0], {
        canvas: canvas, width: w, height: h,
        dpr: Math.min(win.devicePixelRatio || 1, coarse ? 1.5 : 2),
        origin: [cx / w * 2 - 1, 1 - cy / h * 2],
        allowSoftware: qs.has("soft"),
        freezeAt: qs.has("at") ? parseFloat(qs.get("at")) || 0 : null,
        onFlash: (v) => { flash.style.opacity = v < 0.004 ? "0" : v.toFixed(3); },
        onArrive: arrive,
        onFail: (e) => fail(e || "render failure"),
      });
      journey.start();
      root.classList.add("is-live");
      if (arrived) journey.skip();
    }).catch(fail);
  }

  function teardown() {
    if (closed) return;
    closed = true;
    clearTimeout(timer); clearTimeout(liveTimer);
    if (live) { try { live.destroy(); } catch (e) {} live = null; }
    if (journey) { try { journey.dispose(); } catch (e) {} journey = null; }
    d.removeEventListener("keydown", onKey, true);
    root.removeEventListener("pointerdown", onPointer, true);
    root.removeEventListener("click", onClick, true);
    win.removeEventListener("resize", onResize);
    hushed.forEach((h) => { h[0].inert = h[1]; if (h[2] === null) h[0].removeAttribute("aria-hidden"); else h[0].setAttribute("aria-hidden", h[2]); });
    d.documentElement.style.overflow = overflow;
    root.classList.add("is-leaving");
    setTimeout(() => root.remove(), 280);
    active = null;
    if (o.origin && o.origin.focus) o.origin.focus({ preventScroll: true });
  }
  function close() {
    if (win.history.state && win.history.state.portal) win.history.back(); else teardown();
  }
  function onKey(ev) {
    if (ev.key === "Escape") { ev.preventDefault(); if (arrived) close(); else doSkip(); return; }
    /* during the ride, any key (not a lone modifier, not a held repeat) goes straight to the form */
    if (!arrived) {
      if (ev.repeat || /^(Shift|Control|Alt|Meta|CapsLock|Fn)$/.test(ev.key)) return;
      if (!(ev.metaKey || ev.ctrlKey || ev.altKey)) ev.preventDefault(); /* browser shortcuts still work */
      doSkip(); return;
    }
    if (ev.key !== "Tab") return;
    const list = Array.prototype.filter.call(
      root.querySelectorAll('a[href], button:not([disabled]), input:not([tabindex="-1"]), select, textarea'),
      (el) => el.getClientRects().length > 0);
    if (!list.length) { ev.preventDefault(); return; }
    const first = list[0], last = list[list.length - 1], at = d.activeElement;
    if (!root.contains(at) || list.indexOf(at) < 0) { ev.preventDefault(); first.focus(); }
    else if (ev.shiftKey && at === first) { ev.preventDefault(); last.focus(); }
    else if (!ev.shiftKey && at === last) { ev.preventDefault(); first.focus(); }
  }
  /* during the ride, any click or tap goes straight to the form; the click that follows is swallowed, so it
     can't land on a field that has just appeared under the finger */
  let swallowUntil = 0;
  function onPointer(ev) {
    if (arrived) return;
    if (ev.button > 0) return;
    swallowUntil = Date.now() + 700;
    doSkip();
  }
  function onClick(ev) {
    if (Date.now() < swallowUntil) { ev.preventDefault(); ev.stopPropagation(); swallowUntil = 0; }
  }
  function onResize() { if (journey) { journey.resize(root.clientWidth || win.innerWidth, root.clientHeight || win.innerHeight); if (live) placeLive(); } }

  d.addEventListener("keydown", onKey, true);
  win.addEventListener("resize", onResize);
  root.addEventListener("pointerdown", onPointer, true);
  root.addEventListener("click", onClick, true);
  skip.addEventListener("click", doSkip);
  $(".portal-close").addEventListener("click", close);

  /* No core-count or memory checks: privacy browsers (Brave) report fake low values, which skipped the ride on a fast
     Mac (S144). A slow device is caught by the 8s download timer and the journey's own frame-rate check instead. */
  const saveData = !!(navigator.connection && navigator.connection.saveData);
  const why = o.instant ? "instant (history)" : media("(prefers-reduced-motion: reduce)") ? "prefers-reduced-motion"
    : saveData ? "data saver on" : !win.WebGLRenderingContext ? "no WebGL" : "";
  try {
    if (why) { note(why); arrive(); }
    else ride();
  } catch (e) { fail(e); }

  return { teardown };
}

/* open({ origin: the clicked link, topic: "The Map" }) */
export async function open(opts) {
  if (active) return;
  active = {};
  try {
    await styles();
    active = build(opts || {});
  } catch (e) {
    active = null;
    throw e;
  }
}

/* Back closes the portal; Forward brings the form back without the ride */
window.addEventListener("popstate", (ev) => {
  if (active && active.teardown) active.teardown();
  else if (!active && ev.state && ev.state.portal) open({ instant: true, fromHistory: true }).catch(() => {});
});
