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

test("the room's relief: the sky is far, then the shelves, the wizard, the owl, and his hand and the crystal nearest", async () => {
  const R = await import("../portal/room.js");
  const rel = R.buildRelief(128);
  const at = (x, y) => rel.depth[Math.floor(y * 128) * 128 + Math.floor(x * 128)];
  const sky = at(0.7, 0.08), shelf = at(0.08, 0.5), robe = at(0.5, 0.62), owl = at(0.3, 0.45), hand = at(0.6, 0.94), gem = at(0.589, 0.775);
  assert.ok(sky < 0.05, "sky " + sky);
  assert.ok(sky < shelf && shelf < robe && robe < owl && owl < hand && hand <= gem + 0.02, [sky, shelf, robe, owl, hand, gem].join(" "));
  assert.ok(rel.robe[Math.floor(0.62 * 128) * 128 + 64] > 0.9 && rel.sky[Math.floor(0.08 * 128) * 128 + 90] > 0.9, "the robe and sky masks");
  /* from the resting eye the relief is exactly the flat picture: each place lies on its own ray */
  for (const [x, y] of [[0.1, 0.1], [0.589, 0.775], [0.3, 0.4], [0.95, 0.9]]) {
    const p = R.placeOf(rel, x, y, [0, 0, 0]), D = 3.2;
    const sx = p[0] * D / (D - p[2]), sy = p[1] * D / (D - p[2]);
    assert.ok(Math.abs(sx - (x * 2 - 1)) < 1e-9 && Math.abs(sy - (1 - y * 2)) < 1e-9, `${x},${y}`);
  }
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
  /* a small picture: a dark sky over a gold middle */
  const n = 32, data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) { const g = (i / n) > n / 2; data.set(g ? [200, 160, 80, 255] : [10, 14, 40, 255], i * 4); }
  const pixels = { width: n, height: n, data };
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
