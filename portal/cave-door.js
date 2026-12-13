/* The door into the cave: the Map's drawing on the home page opens it (its button, or a click on the drawing).
   The cave (portal/cave.js, on three.js) carries the visitor through the six chambers; each stage's title and line
   are the page's own (read from the stage list beside the drawing), so the words live in one place. At the way out,
   the page's own "Start a Map with Kyle" waits, and it opens Talk to Kyle with the Map as the topic.

   Loaded only on that click, with three.js. The cave opens on the Map from above and dives in to the gate, where
   the swarm waits as an arch and a card says how it works; Begin (or a numeral) opens the gate. From then on the
   swarm moves on by itself, and only the numerals change chamber. Escape, Back or the close button leave, and the
   page is where it was. If anything fails (no WebGL, an error, a failed download) the dialog closes and the drawing
   stays. Nothing is stored or sent.

   Sound is on unless turned off (the card, or the speaker), made in the browser (portal/cave-sound.js). The home
   page makes the AudioContext inside the visitor's click and hands it over (audio), so the browser lets it play.

   open({ origin: the button that opened it, audio: an AudioContext made in the click, at: a chamber to start in
   (tests), still: hold there (tests) }) */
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

const NUM = ["I", "II", "III", "IV", "V", "VI"];

function stagesFromPage() {
  const out = [];
  document.querySelectorAll("#the-map .stage").forEach((li) => {
    const h = li.querySelector("h5"), p = li.querySelector("p");
    out.push({ title: h ? h.textContent.trim() : "", line: p ? p.textContent.trim() : "" });
  });
  return out.length === 6 ? out : null;
}

export async function open(o = {}) {
  if (active) return active;
  const d = document, win = window;
  const stages = stagesFromPage();
  if (!stages) throw new Error("no stages on the page");
  await sheet("cave-css", here("./cave.css"));

  const root = d.createElement("div");
  root.className = "cave-dlg";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-labelledby", "cave-h");
  const end = d.querySelector("#the-map .map-close");
  root.innerHTML = `
<canvas class="cave-canvas" aria-hidden="true"></canvas>
<div class="cave-veil" aria-hidden="true"></div>
<div class="cave-flash" aria-hidden="true"></div>
<button type="button" class="cave-close" aria-label="Close and go back to the page"><span aria-hidden="true">×</span></button>
<button type="button" class="cave-sound" aria-label="Sound" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="spk" d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z"/><path class="wave" d="M15.2 9.2a4 4 0 0 1 0 5.6M17.8 6.6a7.6 7.6 0 0 1 0 10.8"/><path class="mute" d="M15.5 9.5l5 5m0-5l-5 5"/></svg></button>
<div class="cave-gate" hidden>
  <p class="gate-snd"><span class="gate-snd-is">Sound is on.</span> <button type="button" class="gate-snd-btn">Turn sound off</button></p>
  <p class="gate-how">The swarm will guide you through six chambers.<br>Choose a numeral below to move between them.</p>
  <button type="button" class="btn btn-gold cave-begin">Begin</button>
</div>
<div class="cave-card">
  <p class="cave-num" aria-hidden="true"></p>
  <h2 id="cave-h" tabindex="-1"></h2>
  <p class="cave-line"></p>
</div>
<ol class="cave-rail">${stages.map((s, i) => `<li><button type="button" data-i="${i}" aria-label="${s.title.replace(/"/g, "&quot;")}"><span aria-hidden="true">${NUM[i]}</span></button></li>`).join("")}</ol>
<div class="cave-end" hidden>${end ? end.innerHTML : ""}</div>`;
  const $ = (s) => root.querySelector(s);
  const canvas = $(".cave-canvas"), card = $(".cave-card"), num = $(".cave-num"), h2 = $("#cave-h"), line = $(".cave-line");
  const rail = Array.from(root.querySelectorAll(".cave-rail button")), endEl = $(".cave-end");
  const flashEl = $(".cave-flash"), endBtn = endEl.querySelector(".btn"), calm = !!(win.matchMedia && win.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const gateEl = $(".cave-gate"), beginBtn = $(".cave-begin"), gateSnd = $(".gate-snd"), gateSndIs = $(".gate-snd-is"), gateSndBtn = $(".gate-snd-btn");
  const prevFocus = d.activeElement;
  /* the way in: the drawing lifts off the page and grows to where the cave's Map will be, then gives way to it */
  let lift = null;
  const stack = d.querySelector("#the-map .cave-stack");
  if (stack && o.at == null) {
    const r = stack.getBoundingClientRect(), W = win.innerWidth, H = win.innerHeight;
    if (r.width > 0 && r.bottom > 0 && r.top < H) {
      lift = stack.cloneNode(true);
      lift.querySelectorAll("[id]").forEach((e) => e.removeAttribute("id"));
      lift.querySelectorAll(".cave-enter, canvas").forEach((e) => e.remove());
      lift.classList.add("cave-lift"); lift.setAttribute("aria-hidden", "true");
      Object.assign(lift.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
      /* the cave's plan, centred and fitted as the 3D Map frames it (plan bounds in drawing units) */
      const ux = r.width / 600, uy = r.height / 760, sc = Math.min(W / 1.08 / 506, H / 1.08 / 853) / ux;
      const tx = W / 2 - r.left - sc * 302.8 * ux, ty = H / 2 - r.top - sc * 380.3 * uy;
      lift.style.setProperty("--lift", `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${sc.toFixed(4)})`);
    }
  }
  if (lift) root.appendChild(lift);
  root.classList.add("is-gate");
  d.body.appendChild(root);
  if (lift) requestAnimationFrame(() => requestAnimationFrame(() => lift.classList.add("is-lifting")));
  d.documentElement.classList.add("cave-open");
  requestAnimationFrame(() => root.classList.add("is-open"));

  const AC = win.AudioContext || win.webkitAudioContext;
  let cave = null, closed = false, shown = -1, finaleShown = false, raf = 0, snd = null, sndCtx = o.audio || null, sndOn = !!AC, lastFlick = 0;
  let caveMod = null, sndMod = null, begun = o.at != null;
  if (!o.fromHistory) win.history.pushState({ cave: true }, "");

  function showStage(i) {
    if (shown === i) return;
    shown = i;
    card.classList.remove("is-in");
    setTimeout(() => {
      if (closed || shown !== i) return;
      num.textContent = NUM[i];
      h2.textContent = stages[i].title;
      line.textContent = stages[i].line;
      card.classList.add("is-in");
    }, 260);
    rail.forEach((b, k) => { b.classList.toggle("is-here", k === i); b.classList.toggle("is-past", k < i); if (k === i) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current"); });
  }
  function onStage(i, kind) {
    if (kind === "perch" || kind === "fly") { /* Archimedes on the button, or away again */
      root.classList.toggle("is-perched", kind === "perch");
      if (snd) snd.owl(kind);
      return;
    }
    if (snd) snd.stage(i, kind);
    if (kind === "gate") { if (!begun) showGate(); return; }
    if (kind === "dwell") showStage(i);
    else { card.classList.remove("is-in"); shown = -1; rail.forEach((b, k) => b.classList.toggle("is-past", k < i)); }
  }
  /* the timer: each numeral's ring fills while the swarm is in its chamber */
  function tick() {
    raf = closed ? 0 : requestAnimationFrame(tick);
    if (!cave) return;
    const s = cave.state();
    rail.forEach((b, k) => b.style.setProperty("--p", k === s.i && s.mode === "dwell" ? s.p.toFixed(3) : k < s.i ? "1" : "0"));
    flashEl.style.opacity = s.flash > 0.003 ? (s.flash * (calm ? 0.5 : 1)).toFixed(3) : "0"; /* gentler with reduced motion */
    if (s.outT > 8.6 && !finaleShown) {
      finaleShown = true;
      endEl.hidden = false;
      root.classList.add("is-out");
      requestAnimationFrame(() => endEl.classList.add("is-in"));
    } else if (s.outT < 0 && finaleShown) { /* back into the cave: the button goes until the way out again */
      finaleShown = false;
      endEl.classList.remove("is-in"); root.classList.remove("is-out", "is-perched");
      cave.perch(null);
      setTimeout(() => { if (!finaleShown) endEl.hidden = true; }, 900);
    }
    if (finaleShown && endBtn) { /* where Archimedes would land: the button's top edge, on the canvas's terms */
      const r = root.getBoundingClientRect(), b = endBtn.getBoundingClientRect();
      if (b.width > 0) cave.perch({ x0: ((b.left - r.left) / r.width) * 2 - 1, x1: ((b.right - r.left) / r.width) * 2 - 1, y0: 1 - ((b.bottom - r.top) / r.height) * 2, y1: 1 - ((b.top - r.top) / r.height) * 2 });
    }
  }

  function teardown() {
    if (closed) return;
    closed = true;
    if (raf) cancelAnimationFrame(raf);
    win.removeEventListener("keydown", onKey, true);
    win.removeEventListener("resize", onResize);
    d.removeEventListener("visibilitychange", onVis);
    if (snd) snd.dispose(); else if (sndCtx && sndCtx.close) try { sndCtx.close().catch(() => {}); } catch (e) {}
    root.classList.remove("is-open");
    d.documentElement.classList.remove("cave-open");
    setTimeout(() => { if (cave) { try { cave.dispose(); } catch (e) {} cave = null; } root.remove(); }, 450);
    active = null;
    const back = o.origin || prevFocus;
    if (back && back.focus) try { back.focus({ preventScroll: true }); } catch (e) {}
  }
  function close() { if (win.history.state && win.history.state.cave) win.history.back(); else teardown(); }
  function fail() { teardown(); if (win.history.state && win.history.state.cave) win.history.back(); }

  function onKey(ev) {
    if (closed) return;
    const k = ev.key;
    if (k === "Escape") { ev.preventDefault(); close(); return; }
    if (!cave) return;
    if (k === "Tab") { /* keep focus inside the dialog; the chambers change only from the numerals */
      const f = Array.from(root.querySelectorAll("button, a[href]")).filter((e) => !e.closest("[hidden]"));
      if (!f.length) return;
      const first = f[0], lastEl = f[f.length - 1];
      if (ev.shiftKey && d.activeElement === first) { ev.preventDefault(); lastEl.focus(); }
      else if (!ev.shiftKey && d.activeElement === lastEl) { ev.preventDefault(); first.focus(); }
    }
  }
  function onResize() { if (cave) cave.resize(root.clientWidth || win.innerWidth, root.clientHeight || win.innerHeight); }
  function onVis() { if (cave) cave.pause(d.hidden); if (snd) snd.pause(d.hidden); }

  win.addEventListener("keydown", onKey, true);
  win.addEventListener("resize", onResize);
  d.addEventListener("visibilitychange", onVis);
  $(".cave-close").addEventListener("click", close);
  rail.forEach((b) => b.addEventListener("click", () => { if (!cave) return; if (!begun) begin(+b.dataset.i); else cave.go(+b.dataset.i); }));

  /* the gate: the card waits under the arch until Begin (or a numeral) */
  function showGate() {
    gateEl.hidden = false;
    requestAnimationFrame(() => { gateEl.classList.add("is-in"); try { beginBtn.focus({ preventScroll: true }); } catch (e) {} });
  }
  function begin(j) {
    if (begun || !cave) return;
    begun = true;
    wake(); /* inside the click: the browser lets the sound play */
    if (snd) snd.open();
    gateEl.classList.remove("is-in"); root.classList.remove("is-gate");
    setTimeout(() => { gateEl.hidden = true; }, 700);
    cave.begin(j || 0);
    h2.focus({ preventScroll: true });
  }
  beginBtn.addEventListener("click", () => begin(0));

  /* sound: on unless turned off; made in the browser (portal/cave-sound.js, fetched with the cave), nothing remembered */
  const sndBtn = $(".cave-sound");
  function makeSound() {
    if (snd || !sndMod || !sndCtx || closed) return;
    snd = sndMod.createSound(sndCtx, { DWELL: caveMod.DWELL, IGNITE: caveMod.IGNITE });
    const st = cave ? cave.state() : null;
    if (st && st.gate) snd.stage(-1, "gate");
    else if (st && st.mode !== "intro") snd.stage(st.i, st.mode, st.mode === "dwell" ? st.p * caveMod.DWELL : 0);
    snd.level(sndOn);
    if (!sndOn) sndCtx.suspend().catch(() => {});
  }
  function wake() { /* make or wake the context; call from a click */
    if (!AC || !sndOn) return;
    try { if (!sndCtx) sndCtx = new AC(); sndCtx.resume().catch(() => {}); } catch (e) { return; }
    makeSound();
  }
  function setSound(on) {
    sndOn = !!on;
    sndBtn.setAttribute("aria-pressed", String(sndOn));
    gateSndIs.textContent = sndOn ? "Sound is on." : "Sound is off.";
    gateSndBtn.textContent = sndOn ? "Turn sound off" : "Turn sound on";
    if (sndOn) { wake(); if (snd) snd.level(true); }
    else if (snd) {
      snd.level(false);
      setTimeout(() => { if (!sndOn && sndCtx && sndCtx.state === "running") sndCtx.suspend().catch(() => {}); }, 400);
    }
  }
  function noSound() { sndOn = false; sndBtn.hidden = true; gateSnd.hidden = true; }
  if (!AC) noSound();
  sndBtn.setAttribute("aria-pressed", String(sndOn));
  sndBtn.addEventListener("click", () => setSound(!sndOn));
  gateSndBtn.addEventListener("click", () => setSound(!sndOn));
  /* the lantern follows the pointer; on touch, only while a finger is down */
  /* and a quick flick throws part of the swarm, which gathers again */
  let px = 0, py = 0, pT = 0, vx = 0, vy = 0;
  const pt = (ev, on) => {
    if (!cave) return;
    const r = root.getBoundingClientRect();
    const x = ((ev.clientX - r.left) / r.width) * 2 - 1, y = -(((ev.clientY - r.top) / r.height) * 2 - 1), t = ev.timeStamp / 1000;
    cave.pointer(x, y, on);
    const dt = t - pT;
    if (pT && dt > 0.004 && dt < 0.1) {
      const k = Math.min(1, dt / 0.04);
      vx += ((x - px) / dt - vx) * k; vy += ((y - py) / dt - vy) * k;
      const sp = Math.hypot(vx, vy);
      if (sp > 4.5 && t - lastFlick > 0.3 && cave.state().finale <= 0) { lastFlick = t; cave.flick(vx, vy); }
    } else { vx = 0; vy = 0; }
    px = x; py = y; pT = t;
  };
  /* on the whole dialog, so the flock still follows the pointer over the words and the button */
  root.addEventListener("pointermove", (ev) => pt(ev, ev.pointerType === "mouse" || ev.buttons > 0));
  root.addEventListener("pointerdown", (ev) => pt(ev, true));
  root.addEventListener("pointerleave", (ev) => pt(ev, false));
  root.addEventListener("pointerup", (ev) => { if (ev.pointerType !== "mouse") pt(ev, false); });
  /* the way out: the page's own Map button, which opens Talk to Kyle about the Map */
  endEl.addEventListener("click", (ev) => {
    const a = ev.target.closest && ev.target.closest("a[data-portal]");
    if (!a || ev.button || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    ev.preventDefault();
    const topic = a.getAttribute("data-topic") || "";
    const pageLink = d.querySelector('#the-map .map-close a[data-portal]');
    close();
    setTimeout(() => {
      import(here("./overlay.js")).then((m) => m.open({ origin: pageLink, topic })).catch(() => { location.href = a.href; });
    }, 480);
  });

  active = { close };
  tick();
  h2.focus({ preventScroll: true });

  try {
    const [THREE, mod, sm] = await Promise.all([import(here("../vendor/three.module.min.js")), import(here("./cave.js")),
      AC ? import(here("./cave-sound.js")).catch(() => null) : null]);
    if (closed) return active;
    caveMod = mod; sndMod = sm;
    if (AC && !sm) noSound();
    const w = root.clientWidth || win.innerWidth, h = root.clientHeight || win.innerHeight;
    cave = mod.createCave(THREE, { canvas, width: w, height: h, dpr: win.devicePixelRatio || 1, onStage, onFail: fail });
    win.__cave = cave;
    if (o.at != null) cave.jump(o.at, o.t || 0);
    if (o.still) cave.pause(true);
    cave.start();
    if (o.at != null) { root.classList.remove("is-gate"); onStage(o.at, "dwell"); }
    makeSound(); /* audible now if the home page's click made the context; else from Begin */
    /* the owl the flock can become at the way out is the portrait's Archimedes: his picture, sampled to points as the
       portrait room does (16 KB, ours; if it fails, the cave's own drawing of him stays) */
    Promise.all([import(here("./owl-points.js")), import(here("./figures.js"))]).then(([op, fg]) => {
      const load = (ext) => { const im = new Image(); im.decoding = "async"; im.src = here(`./figures/archimedes.${ext}`); return im.decode().then(() => im); };
      return load("avif").catch(() => load("webp")).then((img) => { if (cave && !closed) cave.setOwl(op.owlPointsOf(img, fg, cave.info().birds)); });
    }).catch(() => {});
    requestAnimationFrame(() => root.classList.add("is-live"));
    if (lift) setTimeout(() => lift.classList.add("is-gone"), 700);
    win.__caveReady = true;
  } catch (e) {
    fail();
  }
  return active;
}

window.addEventListener("popstate", () => { if (active) { const a = active; a.close.call(null); } });
