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
