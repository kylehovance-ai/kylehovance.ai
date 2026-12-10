/* Tests for the contact form's logic and a smoke run of the portal journey. No browser needed.
   Run from the repo root:  node --test tools/test_contact_form.mjs */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validate, send, mailtoHref, clean, FORM_HTML, EMAIL } from "../contact/form.js";

const good = { name: " Ada ", email: "ada@example.com", topic: "The Map", message: "Hello there", hp: "" };
const squash = (s) => s.replace(/\s+/g, " ").trim();

test("a good message has no errors, and is trimmed", () => {
  assert.deepEqual(validate(good), {});
  assert.equal(clean(good).name, "Ada");
});
test("missing and malformed fields are named", () => {
  assert.deepEqual(Object.keys(validate({})).sort(), ["email", "message", "name"]);
  for (const email of ["ada", "ada@", "ada@example", "a b@example.com", "@example.com"]) assert.ok(validate({ ...good, email }).email, email);
  assert.ok(validate({ ...good, message: "x".repeat(5001) }).message);
  assert.ok(validate({ ...good, name: "x".repeat(121) }).name);
  assert.equal(validate({ ...good, topic: "" }).topic, undefined);
});
test("send posts JSON with exactly the five fields", async () => {
  let call;
  const res = await send(good, { endpoint: "/api/contact", fetch: async (url, init) => { call = { url, init }; return { status: 200 }; } });
  assert.deepEqual(res, { ok: true, status: 200 });
  assert.equal(call.url, "/api/contact");
  assert.equal(call.init.method, "POST");
  assert.equal(call.init.headers["Content-Type"], "application/json");
  assert.equal(call.init.credentials, "omit");
  assert.deepEqual(JSON.parse(call.init.body), { name: "Ada", email: "ada@example.com", topic: "The Map", message: "Hello there", hp: "" });
});
test("the honeypot value is passed through for the server to judge", async () => {
  let body;
  await send({ ...good, hp: "bot" }, { endpoint: "/x", fetch: async (u, init) => { body = JSON.parse(init.body); return { status: 204 }; } });
  assert.equal(body.hp, "bot");
});
test("any failure resolves ok:false and never throws", async () => {
  for (const status of [301, 400, 404, 405, 500]) assert.equal((await send(good, { endpoint: "/x", fetch: async () => ({ status }) })).ok, false);
  assert.equal((await send(good, { endpoint: "/x", fetch: async () => { throw new Error("offline"); } })).ok, false);
  assert.equal((await send(good, { endpoint: "", fetch: async () => ({ status: 200 }) })).ok, false);
  const hang = (u, init) => new Promise((_, rej) => init.signal.addEventListener("abort", () => rej(new Error("aborted"))));
  assert.equal((await send(good, { endpoint: "/x", fetch: hang, timeoutMs: 20 })).ok, false);
});
test("the fallback email link carries the message", () => {
  const href = mailtoHref(good);
  assert.ok(href.startsWith("mailto:" + EMAIL + "?subject=The%20Map&body=Hello%20there"));
  assert.equal(mailtoHref({}), "mailto:" + EMAIL + "?subject=Talk%20to%20Kyle");
});
test("the contact page carries the same form as the portal", () => {
  const page = readFileSync(new URL("../contact/index.html", import.meta.url), "utf8");
  const m = page.match(/<form class="cform"[\s\S]*?<\/form>/);
  assert.ok(m, "contact/index.html has the form");
  assert.equal(squash(m[0]), squash(FORM_HTML));
  assert.match(page, /<meta name="contact-endpoint" content="[^"]+"/);
});

test("the journey runs start to finish without a browser (fake renderer)", async () => {
  const THREE = await import("../vendor/three.module.min.js");
  const J = await import("../portal/journey.js");
  let renders = 0, passes = 0, arrivals = 0, bad = 0;
  /* a renderer with no GPU: it counts the scene's renders (and the light chain's passes) and checks every transform */
  const renderer = { setPixelRatio() {}, setSize() {}, setClearColor() {}, setRenderTarget() {}, clear() {}, dispose() {},
    capabilities: { isWebGL2: true }, extensions: { has: () => true },
    render(scene, cam) {
      if (!cam.isPerspectiveCamera) { passes++; return; }
      renders++;
      scene.traverse((o) => { for (const v of [o.position.x, o.position.y, o.position.z, o.scale.x, o.quaternion.w]) if (!Number.isFinite(v)) bad++; });
      for (const v of cam.projectionMatrix.elements) if (!Number.isFinite(v)) bad++;
      for (const v of cam.matrixWorld.elements) if (!Number.isFinite(v)) bad++;
    } };
  const j = J.createJourney(THREE, { renderer, width: 1280, height: 800, dpr: 2, origin: [0.6, 0.7], onArrive: () => arrivals++ });
  for (let i = 0; i < 60 * 10; i++) j.step(1 / 60);
  assert.equal(renders, 600);
  assert.ok(passes >= 600 * 2, "the light chain runs every frame");
  assert.equal(bad, 0, "no NaN in any transform");
  assert.equal(arrivals, 1);
  assert.ok(j.arrived && j.time > 9.9);
  const r = j.crystalRect();
  assert.ok(r.x > 0 && r.x < 1280 / 2 && r.y > 0 && r.y < 800 && r.unit > 20, "on a wide screen the crystal rests on the left");
  j.resize(390, 800); j.step(1 / 60);
  const p = j.crystalRect();
  assert.ok(Math.abs(p.x - 195) < 12 && p.y < 400, "on a narrow screen it rests at the top, centred (give or take its slow drift)");
  j.dispose(); j.step(1 / 60);
  assert.equal(renders, 601, "nothing renders after dispose");
  /* distance is continuous and always forward; it ends at rest, within the time before the form shows */
  let prev = -1;
  for (let t = 0; t <= 9; t += 0.01) { const s = J.distAt(t); assert.ok(s >= prev && s - prev < 1.2, "t=" + t); prev = s; }
  assert.ok(Math.abs(J.distAt(J.T_FORM) - J.S_END) < 1e-3 && J.speedAt(J.T_FORM) === 0);
  assert.ok(J.T_FORM <= 6.5, "the ride stays short");

  const k = J.createJourney(THREE, { renderer, width: 800, height: 600, onArrive: () => arrivals++ });
  k.step(0.016); k.skip(); k.step(0.016);
  assert.equal(arrivals, 2, "skip arrives at once");
  assert.ok(k.time > J.T_FORM);
  k.dispose();
});

/* a test picture: a dark sky, with gold traces down his robe from the crystal to his face, and across it */
function tracedPicture(n) {
  const data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) data.set([10, 14, 40, 255], i * 4);
  const dot = (x, y) => { const i = Math.round(y * n) * n + Math.round(x * n); data.set([220, 170, 70, 255], i * 4); };
  for (let y = 0.3; y <= 0.86; y += 0.5 / n) dot(0.56, y);
  for (let x = 0.38; x <= 0.57; x += 0.5 / n) dot(x, 0.5);
  return { width: n, height: n, data };
}

test("Merlyn's circuitry is found on his traces, and the crystal's fire reaches his eyes along them", async () => {
  const N = await import("../portal/network.js");
  const px = tracedPicture(256);
  const net = N.buildNetwork(px, { nodes: 60, seed: 3 });
  assert.ok(net.n >= 20 && net.n < 120, "nodes " + net.n);
  const gold = (x, y) => { let best = 0; for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
    const i = (Math.floor(y * 256) + b) * 256 + Math.floor(x * 256) + a; best = Math.max(best, px.data[i * 4]); } return best > 200; };
  let eyes = 0;
  for (let k = 0; k < net.n; k++) {
    assert.ok(Number.isFinite(net.dist[k]) && net.dist[k] >= 0, "distance " + k);
    if (net.eye[k]) { eyes++; continue; }
    const cell = (v) => (Math.floor(v * 128) + 0.5) / 128;   /* the mask is kept at 128 a side */
    assert.ok(N.onWizard(cell(net.x[k]), cell(net.y[k])) && gold(net.x[k], net.y[k]), `node ${k} at ${net.x[k]},${net.y[k]} is on a trace`);
  }
  assert.ok(eyes >= 2, "his eyes hold stars");
  for (let e = 0; e < net.kind.length; e++) assert.ok(net.edges[e * 2] < net.n && net.edges[e * 2 + 1] < net.n && net.kind[e] <= 1);
  const nearest = (x, y) => { let b = 0, bd = 9; for (let k = 0; k < net.n; k++) { const d = Math.hypot(net.x[k] - x, net.y[k] - y); if (d < bd && !net.eye[k]) { bd = d; b = k; } } return b; };
  const low = net.dist[nearest(0.56, 0.66)], mid = net.dist[nearest(0.56, 0.5)], high = net.dist[nearest(0.56, 0.33)];
  assert.ok(low < mid && mid < high && high <= net.maxDist, [low, mid, high].join(" "));
  assert.ok(net.dist[nearest(0.4, 0.5)] > mid, "across the robe is further than its middle");
});

test("the circuitry keeps to the mask it is given (Merlyn's own cut-out, in the room)", async () => {
  const N = await import("../portal/network.js");
  const px = tracedPicture(256);
  const all = N.buildNetwork(px, { nodes: 60, seed: 3 });
  assert.ok([...all.x].some((x, k) => x < 0.5 && !all.eye[k]), "without a mask, the trace across the robe has nodes");
  const net = N.buildNetwork(px, { nodes: 60, seed: 3, mask: (x) => x > 0.5 });
  assert.ok(net.n >= 10, "nodes " + net.n);
  for (let k = 0; k < net.n; k++) if (!net.eye[k]) assert.ok(net.x[k] > 0.49, `node ${k} at ${net.x[k]} is inside the mask`);
});

test("the room runs start to rest without a browser (fake renderer), and skips, resizes and disposes", async () => {
  const THREE = await import("../vendor/three.module.min.js");
  const R = await import("../portal/room.js");
  let renders = 0, passes = 0, bad = 0;
  const renderer = { setPixelRatio() {}, setSize() {}, setClearColor() {}, setRenderTarget() {}, clear() {}, dispose() {},
    capabilities: { isWebGL2: true }, extensions: { has: () => true },
    render(scene, cam) {
      if (!cam.isPerspectiveCamera) { passes++; return; }
      renders++;
      scene.traverse((o) => { if (o.material && o.material.uniforms) for (const u of Object.values(o.material.uniforms)) {
        const v = u.value;
        if (typeof v === "number" && !Number.isFinite(v)) bad++;
        if (v && v.isVector3) for (const c of [v.x, v.y, v.z]) if (!Number.isFinite(c)) bad++;
      } });
      for (const v of cam.projectionMatrix.elements.concat(cam.matrixWorld.elements)) if (!Number.isFinite(v)) bad++;
    } };
  const pixels = tracedPicture(128);
  const room = R.createRoom(THREE, { renderer, width: 1280, height: 800, dpr: 2, pixels, from: { x: 400, y: 300, unit: 120 }, jt: 6 });
  for (let i = 0; i < 60 * 6; i++) room.step(1 / 60);
  assert.equal(renders, 360);
  assert.ok(passes >= 360 * 2, "the light chain runs every frame");
  assert.equal(bad, 0, "no NaN in any uniform or camera");
  assert.ok(room.time > R.T_REST);
  room.pointer(0.8, -0.5); room.pulse(); room.step(1 / 60);
  room.resize(390, 844); room.step(1 / 60);
  assert.equal(bad, 0, "still no NaN after pointer, pulse and resize");
  room.dispose(); room.step(1 / 60);
  assert.equal(renders, 362, "nothing renders after dispose");
  const k = R.createRoom(THREE, { renderer, width: 800, height: 600, pixels });
  k.step(0.016); k.skip(); k.step(0.016);
  assert.ok(k.time >= R.T_REST, "skip goes straight to the room at rest");
  k.dispose();
});

test("Archimedes' murmuration flies, keeps above the water, and every bird lands in its own place", async () => {
  const { createFlock } = await import("../portal/flock.js");
  const n = 1500;
  let s = 11; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const home = new Float32Array(n * 3), seed = new Float32Array(n * 4), rank = new Float32Array(n);
  for (let i = 0; i < n; i++) { home.set([-0.5 + (R() - 0.5) * 0.3, 0.1 + (R() - 0.5) * 0.5, 0.04], i * 3); for (let k = 0; k < 4; k++) seed[i * 4 + k] = R(); }
  [...Array(n).keys()].sort((a, b) => home[a * 3 + 1] - home[b * 3 + 1]).forEach((k, r) => { rank[k] = r / n; });
  const at = (i, out) => { out[0] = home[i * 3]; out[1] = home[i * 3 + 1]; out[2] = home[i * 3 + 2]; return out; };
  const F = createFlock(n, rank, seed);
  F.burst(at, [-0.5, 0.1, 0.04]);
  const lure = [0, 0, 0], lureV = [0, 0, 0], floor = -0.94;
  let far = 0, below = 0;
  for (let k = 0; k < 60 * 14; k++) {
    const t = k / 60, a = Math.min(t / 8, 1) * Math.PI * 2;
    lure[0] = -0.5 - Math.sin(a) * 1.2; lure[1] = 0.1 + Math.sin(a) * 0.6; lure[2] = Math.sin(a) * -1.5;
    F.step(1 / 60, t, { lure, lureV, tR: t > 8.5 ? 8.5 : Infinity, home: at, floor, avoid: [[0.1, 0.22, 0.3]], D: 3.2, size: 1 });
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < 4; c++) assert.ok(Number.isFinite(F.pos[i * 4 + c]), "bird " + i + " is a number");
      if (F.pos[i * 4 + 1] < floor) below++;
    }
    if (t > 3 && t < 5) far = Math.max(far, Math.hypot(F.centre()[0] + 0.5, F.centre()[1] - 0.1));
  }
  assert.ok(far > 0.5, "the flock leaves the perch (" + far.toFixed(2) + ")");
  assert.equal(below, 0, "no bird goes under the water");
  assert.ok(F.done(), "all landed: " + F.landed());
  for (let i = 0; i < n; i++) assert.ok(Math.abs(F.pos[i * 4] - home[i * 3]) < 1e-6 && Math.abs(F.pos[i * 4 + 1] - home[i * 3 + 1]) < 1e-6, "bird " + i + " in its place");
});

/* the effects around Merlyn run without a browser; Merlyn's motes are built only on the first click on the crystal */
test("the room's effects run to rest, and Merlyn's motes are built only when the crystal is clicked", async () => {
  const THREE = await import("../vendor/three.module.min.js");
  const R = await import("../portal/room.js");
  let bad = 0;
  const renderer = { setPixelRatio() {}, setSize() {}, setClearColor() {}, setRenderTarget() {}, clear() {}, dispose() {},
    capabilities: { isWebGL2: true }, extensions: { has: () => true },
    render(scene, cam) {
      if (!cam.isPerspectiveCamera) return;
      scene.traverse((o) => { if (o.material && o.material.uniforms) for (const u of Object.values(o.material.uniforms)) {
        const v = u.value;
        if (typeof v === "number" && !Number.isFinite(v)) bad++;
        if (v && (v.isVector2 || v.isVector3 || v.isVector4)) for (const c of v.toArray()) if (!Number.isFinite(c)) bad++;
      } });
    } };
  const pixels = tracedPicture(128), mask = (u, v) => u > 0.2 && u < 0.8 && v > 0.15;
  let built = 0;
  const merlynPoints = (n) => { built++; return { n: 500, pos: new Float32Array(1000).map((_, i) => 0.2 + (i % 7) * 0.08), rgb: new Uint8Array(1500).fill(120) }; };
  const room = R.createRoom(THREE, { renderer, width: 1280, height: 800, pixels, mask, merlynPoints });
  for (let i = 0; i < 60 * 6; i++) room.step(1 / 60);
  assert.match(room.info().effects, /fade:\d+ smoke:\d+ aurora rays/);
  room.pointer(0.95, 0.95); room.pulse(); room.step(1 / 60);
  assert.equal(built, 0, "a click on the room does not build Merlyn's motes");
  let hit = null;
  for (let y = -1; y <= 1 && !hit; y += 0.02) for (let x = -1; x <= 1 && !hit; x += 0.02) {
    room.pointer(x, y); room.pulse(); room.step(1 / 60);
    if (built) hit = [x, y];
  }
  assert.ok(hit, "a click on the crystal builds them");
  assert.equal(built, 1);
  assert.match(room.info().effects, /motes:500/);
  for (let i = 0; i < 60 * 2; i++) room.step(1 / 60);
  room.pointer(hit[0], hit[1]); room.pulse();
  for (let i = 0; i < 60 * 6; i++) room.step(1 / 60);
  assert.equal(built, 1, "built once only");
  assert.equal(bad, 0, "no NaN in any uniform");
  room.dispose();
});
