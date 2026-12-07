/* The contact form: what it checks, what it sends, and how it behaves on the page.
   The first half is plain logic with no page in it (tools/test_contact_form.mjs runs it in Node).
   Nothing is stored in the browser, and nothing is sent anywhere until the visitor presses Send. */

export const EMAIL = "kyle@vancedcorp.com";
export const TOPICS = ["The Map", "A smaller job", "Something else"];
export const LIMITS = { name: 120, email: 254, topic: 120, message: 5000 };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function clean(raw) {
  const out = {};
  for (const key of ["name", "email", "topic", "message", "hp"]) out[key] = String((raw && raw[key]) || "").trim();
  return out;
}

/* returns { field: message } for every field that needs fixing; empty when the form is good to send */
export function validate(raw) {
  const d = clean(raw), errors = {};
  if (!d.name) errors.name = "Please tell me your name.";
  else if (d.name.length > LIMITS.name) errors.name = "That name is too long.";
  if (!d.email) errors.email = "Please add your email so I can reply.";
  else if (d.email.length > LIMITS.email || !EMAIL_RE.test(d.email)) errors.email = "That email doesn’t look right. Check it and try again.";
  if (d.topic.length > LIMITS.topic) errors.topic = "That topic is too long.";
  if (!d.message) errors.message = "Please write a short message.";
  else if (d.message.length > LIMITS.message) errors.message = "That message is too long. Keep it under " + LIMITS.message + " characters.";
  return errors;
}

/* a ready-made email with the same words, for when the form can't deliver */
export function mailtoHref(raw) {
  const d = clean(raw);
  const subject = d.topic || "Talk to Kyle";
  const body = d.message + (d.name ? "\n\n" + d.name : "");
  return "mailto:" + EMAIL + "?subject=" + encodeURIComponent(subject) + (body.trim() ? "&body=" + encodeURIComponent(body.slice(0, 1500)) : "");
}

/* POST the message as JSON. Resolves { ok: true } only on a 2xx answer; never throws. */
export async function send(raw, opts) {
  const o = opts || {}, d = clean(raw);
  const doFetch = o.fetch || (typeof fetch === "function" ? fetch : null);
  if (!o.endpoint || !doFetch) return { ok: false, status: 0 };
  const ctl = typeof AbortController === "function" ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), o.timeoutMs || 12000) : 0;
  try {
    const res = await doFetch(o.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ name: d.name, email: d.email, topic: d.topic, message: d.message, hp: d.hp }),
      credentials: "omit",
      signal: ctl ? ctl.signal : undefined,
    });
    return { ok: !!res && res.status >= 200 && res.status < 300, status: res ? res.status : 0 };
  } catch (e) {
    return { ok: false, status: 0 };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/* The form itself. contact/index.html carries this same markup as plain HTML (the test checks they match). */
export const FORM_HTML = `<form class="cform" novalidate>
  <div class="cf-fields">
    <div class="cf-field">
      <label for="cf-name">Your name</label>
      <input id="cf-name" name="name" type="text" autocomplete="name" required maxlength="120" aria-describedby="cf-name-err" />
      <p class="cf-err" id="cf-name-err" hidden></p>
    </div>
    <div class="cf-field">
      <label for="cf-email">Email</label>
      <input id="cf-email" name="email" type="email" autocomplete="email" inputmode="email" required maxlength="254" aria-describedby="cf-email-err" />
      <p class="cf-err" id="cf-email-err" hidden></p>
    </div>
    <div class="cf-field">
      <label for="cf-topic">Topic <span class="cf-opt">(optional)</span></label>
      <select id="cf-topic" name="topic">
        <option value="">Not sure yet</option>
        <option>The Map</option>
        <option>A smaller job</option>
        <option>Something else</option>
      </select>
    </div>
    <div class="cf-field">
      <label for="cf-message">Message</label>
      <textarea id="cf-message" name="message" rows="5" required maxlength="5000" aria-describedby="cf-message-err"></textarea>
      <p class="cf-err" id="cf-message-err" hidden></p>
    </div>
    <div class="cf-hp" aria-hidden="true">
      <label for="cf-website">Leave this one empty</label>
      <input id="cf-website" name="hp" type="text" tabindex="-1" autocomplete="off" />
    </div>
    <div class="cf-actions">
      <button class="btn btn-gold" type="submit">Send to Kyle</button>
    </div>
  </div>
  <div class="cf-status" role="status" aria-live="polite" tabindex="-1"></div>
  <p class="cf-fine">We collect your name, email, topic and message, and use them only to reply. <a href="/privacy/">Privacy</a>.</p>
</form>`;

/* Bring a form on the page to life. Returns { setTopic, focusFirst }. */
export function wire(form, opts) {
  const o = opts || {}, doc = form.ownerDocument;
  const meta = doc.querySelector('meta[name="contact-endpoint"]');
  const endpoint = o.endpoint || (meta && meta.getAttribute("content")) || "";
  const el = (name) => form.elements[name];
  const status = form.querySelector(".cf-status"), fields = form.querySelector(".cf-fields"), button = form.querySelector('button[type="submit"]');
  let busy = false;

  function read() {
    return { name: el("name").value, email: el("email").value, topic: el("topic").value, message: el("message").value, hp: el("hp").value };
  }
  function showErrors(errors) {
    let first = null;
    for (const name of ["name", "email", "message"]) {
      const input = el(name), note = doc.getElementById("cf-" + name + "-err"), msg = errors[name] || "";
      note.textContent = msg; note.hidden = !msg;
      if (msg) { input.setAttribute("aria-invalid", "true"); first = first || input; } else input.removeAttribute("aria-invalid");
    }
    return first;
  }
  function say(text, extra) {
    status.textContent = "";
    if (text) { const p = doc.createElement("p"); p.textContent = text; status.appendChild(p); }
    if (extra) status.appendChild(extra);
  }
  function fallback(data) {
    const p = doc.createElement("p"), a = doc.createElement("a");
    p.className = "cf-mail";
    p.appendChild(doc.createTextNode("Please email " + EMAIL + " instead. "));
    a.href = mailtoHref(data); a.textContent = "Open it in your mail app";
    p.appendChild(a);
    p.appendChild(doc.createTextNode(" (your message comes along)."));
    return p;
  }
  function setTopic(topic) {
    const sel = el("topic"), t = String(topic || "").trim().slice(0, LIMITS.topic);
    if (!t) return;
    if (!Array.prototype.some.call(sel.options, (op) => op.value === t)) {
      const op = doc.createElement("option"); op.textContent = t; sel.appendChild(op);
    }
    sel.value = t;
  }

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (busy) return;
    const data = read(), first = showErrors(validate(data));
    if (first) { say("Please check the marked fields."); first.focus(); return; }
    busy = true; button.disabled = true; form.setAttribute("aria-busy", "true");
    say("Sending…");
    const res = await send(data, { endpoint: endpoint, fetch: o.fetch });
    busy = false; button.disabled = false; form.removeAttribute("aria-busy");
    if (res.ok) {
      fields.hidden = true;
      form.classList.add("is-sent");
      say("Thank you. Your message is on its way, and Kyle will reply himself.");
      status.focus();
      if (o.onSent) o.onSent();
    } else {
      form.classList.add("is-failed");
      say("That didn’t go through, and it isn’t your fault.", fallback(data));
    }
  });
  form.addEventListener("input", (ev) => {
    const t = ev.target;
    if (t && t.getAttribute && t.getAttribute("aria-invalid")) {
      t.removeAttribute("aria-invalid");
      const note = doc.getElementById(t.id + "-err");
      if (note) { note.textContent = ""; note.hidden = true; }
    }
  });
  if (o.topic) setTopic(o.topic);
  return { setTopic, focusFirst() { el("name").focus({ preventScroll: true }); } };
}
