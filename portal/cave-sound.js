/* The cave's sound, made in the browser as it plays: no sound files, nothing fetched, nothing stored. Loaded only
   when the visitor turns sound on (portal/cave-door.js), on the AudioContext that tap created.

   Under everything, a low tone (two quiet notes a fifth apart) and the cave's air (noise through a slow, wandering
   band). Arriving in a chamber, one soft bell, its pitch the chamber's own. Then the chamber's one thing:
     I    light falling in: a high shimmer
     II   the sonar: two pings and their echoes
     III  glints: small high bells, here and there
     IV   danger: a low, uneasy beat, in time with the red light
     V    the torch: the swarm rising (bells climbing), then it catches (a rush and a thump), and it burns (a roar
          and crackle) until the swarm lets go
     VI   the way out: a wide chord opens as the eye rises
   Every chamber's sounds stop when the swarm moves on. Off, the context is suspended, so it costs nothing.

   createSound(ctx, { DWELL, IGNITE }) works on any BaseAudioContext (an OfflineAudioContext renders it for tests)
   and returns { stage(i, kind, at), level(on), pause(p), dispose() }. */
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
  const NOTE = [293.66, 349.23, 440, 196, 392, 587.33];
  const HIGH = [1174.7, 1396.9, 1568, 1760, 2093, 2349.3];

  /* each chamber's sounds live in their own group, faded and dropped when the swarm moves on */
  let group = null;
  function drop(t) {
    if (!group) return;
    const g = group; group = null;
    g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 0.5);
    setTimeout(() => { try { g.disconnect(); } catch (e) {} }, 900);
  }

  function stage(i, kind, at) {
    const t = now();
    drop(t);
    airG.gain.setTargetAtTime(kind === "travel" ? 0.08 : 0.05, t, 0.6);
    if (kind !== "dwell") return;
    const g = ctx.createGain(); g.gain.value = 1; g.connect(bus); group = g;
    const off = at || 0, T = (s) => t + s - off, live = (s) => s >= off; /* joining part-way through: skip what has passed */
    if (live(0.05)) bell(g, T(0.05), NOTE[i], 0.07, 0.35);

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
      for (let k = 0; k < 6; k++) { const s0 = 0.6 + k * 0.2; if (live(s0)) bell(g, T(s0), HIGH[k] / 2, 0.018 + k * 0.003, 0.3); }
      if (live(IGNITE)) {
        const ti = T(IGNITE);
        const rush = noiseSrc(ti - 0.3), lp = ctx.createBiquadFilter(), e = ctx.createGain();
        lp.type = "lowpass"; lp.frequency.setValueAtTime(300, ti - 0.3); lp.frequency.exponentialRampToValueAtTime(2600, ti + 0.05); lp.frequency.exponentialRampToValueAtTime(700, ti + 1.6);
        e.gain.setValueAtTime(0, ti - 0.3); e.gain.linearRampToValueAtTime(0.28, ti + 0.05); e.gain.exponentialRampToValueAtTime(0.02, ti + 1.8); e.gain.linearRampToValueAtTime(0, ti + 2);
        rush.connect(lp); lp.connect(e); e.connect(g); rush.stop(ti + 2.1);
        const th = ctx.createOscillator(), te = ctx.createGain();
        th.frequency.setValueAtTime(95, ti); th.frequency.exponentialRampToValueAtTime(40, ti + 0.4);
        te.gain.setValueAtTime(0, ti); te.gain.linearRampToValueAtTime(0.3, ti + 0.01); te.gain.exponentialRampToValueAtTime(1e-4, ti + 0.7);
        th.connect(te); te.connect(g); th.start(ti); th.stop(ti + 0.75);
      }
      const b0 = Math.max(IGNITE, off), b1 = 6.4;
      if (b0 < b1) { /* it burns: a roar that breathes, and crackle */
        const roar = noiseSrc(T(b0), true), lp = ctx.createBiquadFilter(), e = ctx.createGain(), fl = ctx.createGain();
        lp.type = "lowpass"; lp.frequency.value = 520; fl.gain.value = 0.75;
        e.gain.setValueAtTime(0, T(b0)); e.gain.linearRampToValueAtTime(0.07, T(b0 + 0.4)); e.gain.setValueAtTime(0.07, T(b1)); e.gain.linearRampToValueAtTime(0, T(7.3));
        roar.connect(lp); lp.connect(fl); fl.connect(e); e.connect(g); roar.stop(T(7.4));
        lfo(5.3, 0.15, fl.gain, T(b0)).stop(T(7.4)); lfo(7.9, 0.1, fl.gain, T(b0)).stop(T(7.4));
        const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 1800; hp.connect(g);
        for (let s0 = b0 + 0.2; s0 < 7.0; s0 += 0.04 + Math.random() * 0.16) {
          const c = noiseSrc(T(s0)), ce = ctx.createGain(), d = 0.004 + Math.random() * 0.01;
          ce.gain.setValueAtTime(0.03 + Math.random() * 0.12, T(s0)); ce.gain.exponentialRampToValueAtTime(1e-4, T(s0 + d));
          c.connect(ce); ce.connect(hp); c.stop(T(s0 + d + 0.01));
        }
      }
    }
    if (i === 5) { /* the way out */
      const lp = ctx.createBiquadFilter(), e = ctx.createGain(), s0 = Math.max(2.4, off);
      lp.type = "lowpass"; lp.frequency.setValueAtTime(380, T(s0)); lp.frequency.exponentialRampToValueAtTime(2600, T(Math.max(8, s0 + 0.5)));
      e.gain.setValueAtTime(0, T(s0)); e.gain.linearRampToValueAtTime(1, T(Math.max(6, s0 + 0.5)));
      lp.connect(e); e.connect(g); e.connect(send);
      [[146.83, 0.03], [220, 0.026], [293.66, 0.022], [440, 0.016], [659.25, 0.01]].forEach(([f, a], k) => {
        const s = ctx.createOscillator(), sg = ctx.createGain(); s.type = k % 2 ? "triangle" : "sine"; s.frequency.value = f; s.detune.value = (k - 2) * 3;
        sg.gain.value = a; s.connect(sg); sg.connect(lp); s.start(T(s0));
      });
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
  return { stage, level, pause, dispose, master };
}
