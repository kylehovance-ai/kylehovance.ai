/* The cave's sound, made in the browser as it plays: no sound files, nothing fetched, nothing stored. Loaded only
   when the visitor turns sound on (portal/cave-door.js), on the AudioContext that tap created.

   Under everything, a low tone (two quiet notes a fifth apart) and the cave's air (noise through a slow, wandering
   band). At the gate, eight small bells as the arch's lights come on, over a low D; Begin opens it with a rush of
   air. The theme: six notes (A D E F A D), and arriving in each chamber the bells play it as far as that chamber, so
   it grows by a note each time and is whole at the way out. When the swarm's shape lands, a soft chord holds under
   it. Then the chamber's one thing:
     I    light falling in: a high shimmer
     II   the sonar: two pings and their echoes; the network's chord (B-flat)
     III  the lights: small high bells; the crystal's chord (F)
     IV   danger: a low, uneasy beat, in time with the red lights, over a chord that does not resolve (A sus)
     V    the torch: it catches (a rush and a thump), and it burns (a roar with a low body, and crackle) until the
          swarm lets go; its chord (C)
     VI   the way out: the theme whole, a wide D major opening; air rising as the eye flies into the light, a bloom
          of bells as the light fills the screen; then a slow lullaby in D major on soft bells over breathing chords,
          for as long as the visitor stays, and bells as the birds lift off. Archimedes, if he lands on the
          button, hoots twice; his wings flutter when he goes
   Every chamber's sounds stop when the swarm moves on. Off, the context is suspended, so it costs nothing.

   createSound(ctx, { DWELL, IGNITE }) works on any BaseAudioContext (an OfflineAudioContext renders it for tests)
   and returns { stage(i, kind, at), open(), owl(kind), level(on), pause(p), dispose() }; stage(-1, "gate") is the gate. */
export function createSound(ctx, o) {
  const IGNITE = o.IGNITE, sr = ctx.sampleRate;
  const now = () => ctx.currentTime;

  /* the mix: everything into one bus, a little echo, a gentle limiter */
  const master = ctx.createGain(); master.gain.value = 0;
  const lim = ctx.createDynamicsCompressor();
  lim.threshold.value = -14; lim.knee.value = 10; lim.ratio.value = 4; lim.attack.value = 0.005; lim.release.value = 0.25;
  master.connect(lim); lim.connect(ctx.destination);
  const bus = ctx.createGain(); bus.connect(master);
  const send = ctx.createGain(); send.gain.value = 1;
  const echo = [0.29, 0.41].map((t, k) => {
    const d = ctx.createDelay(1), fb = ctx.createGain(), lp = ctx.createBiquadFilter(), out = ctx.createGain();
    d.delayTime.value = t; fb.gain.value = 0.38; lp.type = "lowpass"; lp.frequency.value = 1800; out.gain.value = 0.45;
    send.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(out);
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = k ? 0.6 : -0.6; out.connect(p); p.connect(master); }
    else out.connect(master);
    return d;
  });

  /* one second of noise, shared by the air, the rush and the crackle */
  const noise = ctx.createBuffer(1, sr, sr);
  { const ch = noise.getChannelData(0); let b = 0; for (let i = 0; i < sr; i++) { const w = Math.random() * 2 - 1; b = b * 0.6 + w * 0.4; ch[i] = b; } }
  const noiseSrc = (t, loop) => { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = !!loop; s.start(t, Math.random() * 0.9); return s; };
  const lfo = (f, depth, target, t) => { const l = ctx.createOscillator(), g = ctx.createGain(); l.frequency.value = f; g.gain.value = depth; l.connect(g); g.connect(target); l.start(t); return l; };

  /* the bed: the low tone and the air, always on */
  const bed = ctx.createGain(); bed.gain.value = 0; bed.connect(bus);
  const t0 = now();
  [[55, 0.05, "sine"], [82.6, 0.03, "sine"], [110.2, 0.014, "triangle"]].forEach(([f, a, type]) => {
    const s = ctx.createOscillator(), g = ctx.createGain(); s.type = type; s.frequency.value = f; g.gain.value = a;
    s.connect(g); g.connect(bed); s.start(t0); lfo(0.05 + f / 4000, a * 0.3, g.gain, t0);
  });
  const air = ctx.createBiquadFilter(); air.type = "bandpass"; air.frequency.value = 420; air.Q.value = 0.7;
  const airG = ctx.createGain(); airG.gain.value = 0.05;
  noiseSrc(t0, true).connect(air); air.connect(airG); airG.connect(bed);
  lfo(0.11, 170, air.frequency, t0); lfo(0.17, 0.02, airG.gain, t0);
  bed.gain.setValueAtTime(0, t0); bed.gain.linearRampToValueAtTime(1, t0 + 3);

  /* a bell: three partials, a soft strike, a long tail into the echo */
  function bell(g, t, f, a, wet) {
    [[1, 1, 2.6], [2.76, 0.32, 1.2], [5.4, 0.1, 0.6]].forEach(([m, k, dec]) => {
      const s = ctx.createOscillator(), e = ctx.createGain();
      s.frequency.value = f * m; e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(a * k, t + 0.006);
      e.gain.exponentialRampToValueAtTime(1e-4, t + dec);
      s.connect(e); e.connect(g); if (wet) { const w = ctx.createGain(); w.gain.value = wet; e.connect(w); w.connect(send); }
      s.start(t); s.stop(t + dec + 0.05);
    });
  }
  const THEME = [220, 293.66, 329.63, 349.23, 440, 587.33];
  const HIGH = [1174.7, 1396.9, 1568, 1760, 2093, 2349.3];
  const CHORD = [null, [116.54, 174.61, 220, 293.66], [174.61, 261.63, 329.63, 392], [110, 164.81, 293.66], [130.81, 196, 329.63, 523.25]];
  /* a soft chord, a to b (seconds on the context's clock) */
  function pad(g, a, b, notes, amp) {
    const lp = ctx.createBiquadFilter(), e = ctx.createGain(), w = ctx.createGain();
    lp.type = "lowpass"; lp.frequency.value = 1100; w.gain.value = 0.3;
    e.gain.setValueAtTime(0, a); e.gain.linearRampToValueAtTime(1, a + 1.4); e.gain.setValueAtTime(1, Math.max(a + 1.4, b - 0.9)); e.gain.linearRampToValueAtTime(0, b);
    lp.connect(e); e.connect(g); e.connect(w); w.connect(send);
    notes.forEach((f, k) => {
      const s = ctx.createOscillator(), v = ctx.createGain();
      s.type = "triangle"; s.frequency.value = f; s.detune.value = k % 2 ? 4 : -4; v.gain.value = amp || 0.012;
      s.connect(v); v.connect(lp); s.start(a); s.stop(b + 0.05);
    });
  }

  /* each chamber's sounds live in their own group, faded and dropped when the swarm moves on */
  let group = null;
  function drop(t) {
    if (!group) return;
    const g = group; group = null;
    g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 0.5);
    (g.src || []).forEach((x) => { try { x.stop(t + 0.6); } catch (e) {} }); /* the ones that would hold for ever */
    setTimeout(() => { try { g.disconnect(); } catch (e) {} }, 900);
  }

  /* the gate: eight small bells as the arch's lights come on, over a low D that holds until it opens */
  function gate() {
    const t = now();
    drop(t);
    const g = ctx.createGain(); g.gain.value = 1; g.connect(bus); group = g;
    [587.33, 698.46, 783.99, 880, 1046.5, 1174.7, 1396.9, 1568].forEach((f, k) => bell(g, t + 0.2 + k * 0.28, f, 0.014 + k * 0.001, 0.45));
    const s = ctx.createOscillator(), e = ctx.createGain(); s.frequency.value = 73.42;
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.05, t + 3);
    s.connect(e); e.connect(g); s.start(t); g.src = [s];
  }
  /* Begin: the gate opens with a rush of air rising, and the low D swells and lets go */
  function open() {
    const t = now(), n = noiseSrc(t), bp = ctx.createBiquadFilter(), e = ctx.createGain();
    bp.type = "bandpass"; bp.Q.value = 1.2; bp.frequency.setValueAtTime(260, t); bp.frequency.exponentialRampToValueAtTime(2400, t + 1.3);
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.16, t + 0.5); e.gain.exponentialRampToValueAtTime(0.002, t + 2.2);
    n.connect(bp); bp.connect(e); e.connect(bus); e.connect(send); n.stop(t + 2.3);
    bell(bus, t + 0.15, 146.83, 0.05, 0.4);
  }

  function stage(i, kind, at) {
    if (kind === "gate") { gate(); return; }
    const t = now();
    drop(t);
    airG.gain.setTargetAtTime(kind === "travel" ? 0.08 : 0.05, t, 0.6);
    if (kind !== "dwell") return;
    const g = ctx.createGain(); g.gain.value = 1; g.connect(bus); group = g;
    const off = at || 0, T = (s) => t + s - off, live = (s) => s >= off; /* joining part-way through: skip what has passed */
    for (let n = 0; n <= i; n++) { const s0 = 0.05 + n * 0.3; if (live(s0)) bell(g, T(s0), THEME[n], n === i ? 0.07 : 0.045, 0.35); }
    const P = [0, 2.6, 3.4, 1.5, IGNITE + 0.2][i]; /* when the shape lands, its chord */
    if (CHORD[i] && P >= off) pad(g, T(P), T(7.3), CHORD[i], i === 3 ? 0.016 : 0.012);

    if (i === 0 && live(0.3)) { /* light falling in */
      [1174.7, 1760].forEach((f, k) => {
        const s = ctx.createOscillator(), e = ctx.createGain(); s.frequency.value = f;
        e.gain.setValueAtTime(0, T(0.3)); e.gain.linearRampToValueAtTime(0.012 - k * 0.004, T(1.8)); e.gain.linearRampToValueAtTime(0, T(5));
        s.connect(e); e.connect(g); e.connect(send); s.start(T(0.3)); s.stop(T(5.1)); lfo(5 + k, 4, s.frequency, T(0.3)).stop(T(5.1));
      });
    }
    if (i === 1) [0.7, 2.6].forEach((s0) => { /* the sonar */
      if (!live(s0)) return;
      const s = ctx.createOscillator(), e = ctx.createGain(), w = ctx.createGain();
      s.frequency.setValueAtTime(1318.5, T(s0)); s.frequency.exponentialRampToValueAtTime(1290, T(s0 + 0.9));
      e.gain.setValueAtTime(0, T(s0)); e.gain.linearRampToValueAtTime(0.06, T(s0 + 0.01)); e.gain.exponentialRampToValueAtTime(1e-4, T(s0 + 0.9));
      w.gain.value = 0.9; s.connect(e); e.connect(g); e.connect(w); w.connect(send); s.start(T(s0)); s.stop(T(s0 + 1));
    });
    if (i === 2) for (let k = 0; k < 9; k++) { /* glints */
      const s0 = 1.0 + k * 0.27 + Math.random() * 0.2;
      if (live(s0)) bell(g, T(s0), HIGH[(k * 3 + (Math.random() * 3 | 0)) % HIGH.length], 0.02 + Math.random() * 0.02, 0.5);
    }
    if (i === 3 && live(0.8)) { /* danger */
      const lp = ctx.createBiquadFilter(), e = ctx.createGain(), trem = ctx.createGain();
      lp.type = "lowpass"; lp.frequency.value = 170; trem.gain.value = 0.6;
      e.gain.setValueAtTime(0, T(0.8)); e.gain.linearRampToValueAtTime(0.09, T(2.0)); e.gain.setValueAtTime(0.09, T(5.5)); e.gain.linearRampToValueAtTime(0, T(7.2));
      [49, 51.9].forEach((f) => { const s = ctx.createOscillator(); s.type = "sawtooth"; s.frequency.value = f; s.connect(lp); s.start(T(0.8)); s.stop(T(7.3)); });
      lp.connect(trem); trem.connect(e); e.connect(g);
      lfo(0.54, 0.4, trem.gain, T(0.8)).stop(T(7.3));
    }
    if (i === 4) { /* the torch */
      if (live(IGNITE)) {
        const ti = T(IGNITE);
        const rush = noiseSrc(ti - 0.3), lp = ctx.createBiquadFilter(), e = ctx.createGain();
        lp.type = "lowpass"; lp.frequency.setValueAtTime(300, ti - 0.3); lp.frequency.exponentialRampToValueAtTime(2600, ti + 0.05); lp.frequency.exponentialRampToValueAtTime(700, ti + 1.6);
        e.gain.setValueAtTime(0, ti - 0.3); e.gain.linearRampToValueAtTime(0.36, ti + 0.05); e.gain.exponentialRampToValueAtTime(0.02, ti + 1.8); e.gain.linearRampToValueAtTime(0, ti + 2);
        rush.connect(lp); lp.connect(e); e.connect(g); rush.stop(ti + 2.1);
        const th = ctx.createOscillator(), te = ctx.createGain();
        th.frequency.setValueAtTime(95, ti); th.frequency.exponentialRampToValueAtTime(40, ti + 0.4);
        te.gain.setValueAtTime(0, ti); te.gain.linearRampToValueAtTime(0.42, ti + 0.01); te.gain.exponentialRampToValueAtTime(1e-4, ti + 0.9);
        th.connect(te); te.connect(g); th.start(ti); th.stop(ti + 0.75);
      }
      const b0 = Math.max(IGNITE, off), b1 = 6.4;
      if (b0 < b1) { /* it burns: a roar that breathes, and crackle */
        const roar = noiseSrc(T(b0), true), lp = ctx.createBiquadFilter(), e = ctx.createGain(), fl = ctx.createGain();
        lp.type = "lowpass"; lp.frequency.value = 520; fl.gain.value = 0.75;
        e.gain.setValueAtTime(0, T(b0)); e.gain.linearRampToValueAtTime(0.13, T(b0 + 0.4)); e.gain.setValueAtTime(0.13, T(b1)); e.gain.linearRampToValueAtTime(0, T(7.3));
        roar.connect(lp); lp.connect(fl); fl.connect(e); e.connect(g); roar.stop(T(7.4));
        lfo(5.3, 0.15, fl.gain, T(b0)).stop(T(7.4)); lfo(7.9, 0.1, fl.gain, T(b0)).stop(T(7.4)); lfo(0.7, 0.2, fl.gain, T(b0)).stop(T(7.4));
        /* and under it the fire's low body */
        const rum = noiseSrc(T(b0), true), rl = ctx.createBiquadFilter(), re = ctx.createGain();
        rl.type = "lowpass"; rl.frequency.value = 140; re.gain.setValueAtTime(0, T(b0)); re.gain.linearRampToValueAtTime(0.22, T(b0 + 0.6)); re.gain.setValueAtTime(0.22, T(b1)); re.gain.linearRampToValueAtTime(0, T(7.3));
        rum.connect(rl); rl.connect(re); re.connect(g); rum.stop(T(7.4));
        const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 1800; hp.connect(g);
        for (let s0 = b0 + 0.2; s0 < 7.0; s0 += 0.03 + Math.random() * 0.12) {
          const c = noiseSrc(T(s0)), ce = ctx.createGain(), d = 0.004 + Math.random() * 0.014;
          ce.gain.setValueAtTime(0.05 + Math.random() * 0.2 * (Math.random() < 0.15 ? 1.8 : 1), T(s0)); ce.gain.exponentialRampToValueAtTime(1e-4, T(s0 + d));
          c.connect(ce); ce.connect(hp); c.stop(T(s0 + d + 0.01));
        }
      }
    }
    if (i === 5) { /* the way out */
      if (off < 7.5) { /* a wide D major opening as the eye flies into the light, letting go once the song begins */
        const lp = ctx.createBiquadFilter(), e = ctx.createGain(), s0 = Math.max(2.4, off);
        lp.type = "lowpass"; lp.frequency.setValueAtTime(380, T(s0)); lp.frequency.exponentialRampToValueAtTime(2600, T(Math.max(4.2, s0 + 0.5)));
        e.gain.setValueAtTime(0, T(s0)); e.gain.linearRampToValueAtTime(1, T(Math.max(3.6, s0 + 0.5)));
        e.gain.setValueAtTime(1, T(Math.max(4.6, s0 + 0.6))); e.gain.linearRampToValueAtTime(0, T(7.4));
        lp.connect(e); e.connect(g); e.connect(send);
        [[146.83, 0.03], [220, 0.026], [293.66, 0.022], [369.99, 0.016], [440, 0.014], [659.25, 0.009]].forEach(([f, a], k) => {
          const s = ctx.createOscillator(), sg = ctx.createGain(); s.type = k % 2 ? "triangle" : "sine"; s.frequency.value = f; s.detune.value = (k - 2) * 3;
          sg.gain.value = a; s.connect(sg); sg.connect(lp); s.start(T(s0)); s.stop(T(7.5));
        });
      }
      song(g, t, off);
      if (live(1.6)) { /* flying into the light: air rising to the flash, and a bloom of bells as it fills the screen */
        const n = noiseSrc(T(1.6)), bp = ctx.createBiquadFilter(), ne = ctx.createGain();
        bp.type = "bandpass"; bp.Q.value = 0.9; bp.frequency.setValueAtTime(220, T(1.6)); bp.frequency.exponentialRampToValueAtTime(3200, T(3.3));
        ne.gain.setValueAtTime(0, T(1.6)); ne.gain.linearRampToValueAtTime(0.2, T(3.2)); ne.gain.exponentialRampToValueAtTime(0.002, T(5.2));
        n.connect(bp); bp.connect(ne); ne.connect(g); ne.connect(send); n.stop(T(5.3));
      }
      [587.33, 880, 1174.7, 1760].forEach((f, k) => { const s1 = 3.3 + k * 0.05; if (live(s1)) bell(g, T(s1), f, 0.022 - k * 0.003, 0.6); });
      for (let k = 0; k < 10; k++) { const s1 = 7.0 + k * 0.16; if (live(s1)) bell(g, T(s1), HIGH[k % 6] * (k > 5 ? 2 : 1), 0.012, 0.5); } /* the birds lift off */
    }
  }

  /* the way out's song: a slow lullaby in D major on soft bells (the theme's notes, now in the major), over chords
     that breathe (D, G, B minor, A), four bars of six slow beats; then again, sparer, with the chords rolled like a
     harp; and so on, for as long as the visitor stays. Scheduled a few bars ahead while its group is the one playing */
  const SONG = [
    [[146.83, 220, 329.63, 369.99], [[739.99, 1], [659.25, 1], [587.33, 1], [440, 3]]],
    [[196, 246.94, 293.66, 369.99], [[493.88, 1], [554.37, 1], [587.33, 1], [659.25, 3]]],
    [[123.47, 246.94, 293.66, 369.99], [[739.99, 1], [880, 1], [783.99, 1], [739.99, 2], [659.25, 1]]],
    [[110, 220, 277.18, 329.63], [[587.33, 1], [659.25, 1], [554.37, 1], [587.33, 3]]],
  ];
  function tone(g, at, f, a) { /* a soft bell: nearly a sine, a little octave, a long fall into the echo */
    [[1, 1, 3.4], [2, 0.16, 1.6], [3, 0.04, 0.8]].forEach(([m, k, dec]) => {
      const s = ctx.createOscillator(), e = ctx.createGain();
      s.frequency.value = f * m; e.gain.setValueAtTime(0, at); e.gain.linearRampToValueAtTime(a * k, at + 0.025);
      e.gain.exponentialRampToValueAtTime(1e-4, at + dec);
      s.connect(e); e.connect(g); const w = ctx.createGain(); w.gain.value = 0.55; e.connect(w); w.connect(send);
      s.start(at); s.stop(at + dec + 0.05);
    });
  }
  function song(g, t, off) {
    const BEAT = 0.9, BAR = 6 * BEAT, S0 = 5.0;
    let bar = Math.max(0, Math.ceil((off - S0) / BAR)), next = S0 + bar * BAR;
    const play = (b, s) => {
      const [ch, mel] = SONG[b % 4], sparse = Math.floor(b / 4) % 2 === 1, at = t + s - off;
      pad(g, at, at + BAR + 0.9, ch, 0.0055);
      let u = 0;
      mel.forEach(([f, n]) => { if (!sparse || n >= 2) tone(g, at + u * BEAT, f, sparse ? 0.016 : 0.019); u += n; });
      if (sparse) ch.forEach((f, k) => tone(g, at + 0.12 + k * 0.24, f * 2, 0.007));
    };
    const fill = (h) => { while (next < h) { play(bar++, next); next += BAR; } };
    fill(Math.max(off, S0) + 4 * BAR);
    if (typeof setInterval === "function") {
      const iv = setInterval(() => {
        if (group !== g || ctx.state === "closed") { clearInterval(iv); return; }
        try { fill(now() - t + off + 3 * BAR); } catch (e) { clearInterval(iv); }
      }, 2000);
    }
  }

  /* Archimedes at the way out: two soft hoots as he lands on the button; a flutter of wings when he goes */
  function owl(kind) {
    const t = now();
    if (kind === "perch") {
      [[0.15, 0.55], [0.85, 0.9]].forEach(([d0, len], k) => {
        const s = ctx.createOscillator(), f = ctx.createBiquadFilter(), e = ctx.createGain(), a = t + d0;
        s.type = "triangle"; s.frequency.setValueAtTime(k ? 349 : 392, a); s.frequency.exponentialRampToValueAtTime(k ? 311 : 349, a + len);
        f.type = "lowpass"; f.frequency.value = 900;
        e.gain.setValueAtTime(0, a); e.gain.linearRampToValueAtTime(0.05, a + 0.08); e.gain.setValueAtTime(0.05, a + len * 0.6); e.gain.exponentialRampToValueAtTime(1e-4, a + len);
        s.connect(f); f.connect(e); e.connect(bus); e.connect(send); s.start(a); s.stop(a + len + 0.05);
        lfo(5.5, 5, s.frequency, a).stop(a + len + 0.05);
      });
    } else {
      const n = noiseSrc(t), bp = ctx.createBiquadFilter(), e = ctx.createGain(), am = ctx.createGain();
      bp.type = "bandpass"; bp.frequency.value = 900; bp.Q.value = 0.8; am.gain.value = 0.5;
      e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(kind === "fly" ? 0.14 : 0.07, t + 0.05); e.gain.exponentialRampToValueAtTime(0.002, t + 0.9);
      n.connect(bp); bp.connect(am); am.connect(e); e.connect(bus); n.stop(t + 1);
      lfo(17, 0.5, am.gain, t).stop(t + 1);
    }
  }

  let on = false;
  function level(v) {
    on = !!v;
    const t = now();
    master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(master.gain.value, t);
    master.gain.linearRampToValueAtTime(on ? 0.9 : 0, t + (on ? 0.8 : 0.3));
  }
  function pause(p) { if (ctx.suspend && ctx.state !== "closed") { if (p) ctx.suspend(); else if (on) ctx.resume(); } }
  function dispose() {
    level(false);
    setTimeout(() => { try { if (ctx.close) ctx.close(); } catch (e) {} }, 350);
  }
  return { stage, open, owl, level, pause, dispose, master };
}
