/* The crystal from the home page's hero, as a module, so the portal's arrival and /contact/ show the very same form:
   an eight-fold wireframe, a lattice and a warm heart, turning slowly, leaning toward the mouse, draggable.
   A faithful copy of the inline script in index.html (S144). If one changes, change both.
   mountCrystal(host) draws into host's <canvas>; it returns { destroy() } to stop drawing and drop every listener. */
export function mountCrystal(host) {
        var cv = host && host.querySelector("canvas");
        var ctx = cv && cv.getContext && cv.getContext("2d");
        if (!ctx || !window.requestAnimationFrame) return { destroy: function () {} };
        var TAU = Math.PI * 2, STEP = TAU / 8, HALF = TAU / 16;
        var V = [], G = [], E = [], F = [];
        function vert(x, y, z, g) { V.push([x, y, z]); G.push(g); return V.length - 1; }
        function ring(y, r, ph, g) { var s = V.length; for (var k = 0; k < 8; k++) vert(r * Math.cos(ph + k * STEP), y, r * Math.sin(ph + k * STEP), g); return s; }
        function loop(s, w) { for (var k = 0; k < 8; k++) E.push([s + k, s + (k + 1) % 8, w]); }
        function fan(a, s, w) { for (var k = 0; k < 8; k++) { E.push([a, s + k, w]); F.push([a, s + k, s + (k + 1) % 8]); } }
        function band(A, B, w) {
          for (var k = 0; k < 8; k++) {
            var k1 = (k + 1) % 8;
            E.push([A + k, B + k, w], [A + k1, B + k, w]);
            F.push([A + k, A + k1, B + k], [B + k, B + k1, A + k1]);
          }
        }
        /* the shell */
        var top = vert(0, 1.2, 0, 0), r1 = ring(0.74, 0.5, 0, 0), r2 = ring(0.22, 0.95, HALF, 0),
            r3 = ring(-0.22, 0.95, 0, 0), r4 = ring(-0.74, 0.5, HALF, 0), bot = vert(0, -1.2, 0, 0);
        loop(r1, 1); loop(r2, 1); loop(r3, 1); loop(r4, 1);
        fan(top, r1, 1); fan(bot, r4, 1); band(r1, r2, 1); band(r3, r2, 1); band(r3, r4, 1);
        var shellEdges = E.length;
        /* the lattice inside: two small rings of eight, three nodes on the axis, and the struts that tie them
           to each other and out to the shell */
        var la = ring(0.37, 0.44, HALF, 1), lb = ring(-0.37, 0.44, 0, 1);
        var ln = vert(0, 0.74, 0, 1), lh = vert(0, 0, 0, 1), ls = vert(0, -0.74, 0, 1);
        for (var q = 0; q < 8; q++) {
          E.push([la + q, lb + q, 0.8], [la + q, lb + (q + 1) % 8, 0.8]);
          E.push([ln, la + q, 0.7], [ls, lb + q, 0.7]);
          E.push([lh, la + q, 0.42], [lh, lb + q, 0.42]);
          E.push([la + q, r2 + q, 0.4], [lb + q, r3 + q, 0.4]);
        }
        E.push([top, ln, 0.7], [bot, ls, 0.7]);
        var latticeEdges = E.length;
        /* the orbiting ring */
        var halo = ring(0, 1.5, HALF, 2);
        loop(halo, 0.8);

        var adj = V.map(function () { return []; });
        for (var i = 0; i < shellEdges; i++) { adj[E[i][0]].push(i); adj[E[i][1]].push(i); }
        var P = V.map(function () { return [0, 0, 0, 0, 0, 0]; }); /* x y z in space, then x y on screen, and scale */

        /* a heartbeat for every node: its own pace and its own moment, so the crystal never blinks as one */
        function frac(x) { return x - Math.floor(x); }
        var RH = V.map(function (_, i) { return [1.9 + 1.9 * frac(i * 0.618034 + 0.13), frac(i * 0.754878 + 0.41)]; });
        var Q = V.map(function () { return 0; });
        function beat(u) { var a = (u - 0.12) / 0.06, b = (u - 0.34) / 0.1; return Math.exp(-a * a) + 0.55 * Math.exp(-b * b); }

        function sprite(c0, c1, c2) {
          var c = document.createElement("canvas");
          c.width = c.height = 64;
          var g = c.getContext("2d"), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
          gr.addColorStop(0, c0); gr.addColorStop(0.22, c1); gr.addColorStop(1, c2);
          g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
          return c;
        }
        var glow = sprite("rgba(255,244,214,1)", "rgba(243,201,122,0.42)", "rgba(243,201,122,0)");
        var cool = sprite("rgba(236,246,255,1)", "rgba(120,184,255,0.62)", "rgba(90,146,255,0)");
        var ember = sprite("rgba(255,226,160,1)", "rgba(240,168,74,0.5)", "rgba(224,140,50,0)");

        var S = 0, dpr = 1;
        var IDLE = 0.16, spin = 0.62, vel = IDLE, lean = 0, pit = 0, tx = 0, ty = 0;
        var spark = { e: -1, from: 0, to: 0, t: 0, hops: 0, wait: 1.4 };

        function place(time) {
          var pitch = Math.max(-0.12, Math.min(0.82, 0.36 + pit)), roll = 0.1 - lean * 0.4;
          var cp = Math.cos(pitch), sp = Math.sin(pitch), cr2 = Math.cos(roll), sr = Math.sin(roll);
          var yaws = [spin + lean, spin + lean, -spin * 0.45 + lean];
          var d = 5.2, sc = S * 0.25, bob = Math.sin(time * 0.7) * 0.03;
          for (var i = 0; i < V.length; i++) {
            var v = V[i], g = G[i], x = v[0], y = v[1], z = v[2];
            if (g === 2) { var ty2 = y * 0.974 - z * 0.225; z = y * 0.225 + z * 0.974; y = ty2; } /* the ring sits a little askew, so it precesses */
            var a = yaws[g], ca = Math.cos(a), sa = Math.sin(a);
            var x1 = x * ca + z * sa, z1 = -x * sa + z * ca;
            y += bob;
            var y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
            var x3 = x1 * cr2 - y2 * sr, y3 = x1 * sr + y2 * cr2;
            var f = d / (d - z2), p = P[i];
            p[0] = x3; p[1] = y3; p[2] = z2; p[3] = S / 2 + x3 * sc * f; p[4] = S / 2 - y3 * sc * f; p[5] = f;
          }
        }
        function depth(z) { var n = (z + 1.3) / 2.6; return n < 0 ? 0 : n > 1 ? 1 : n; }

        function draw(time, still) {
          place(time);
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, S, S);
          ctx.globalCompositeOperation = "lighter";
          ctx.lineCap = "round";
          var i, a, b, n;
          for (i = 0; i < V.length; i++) Q[i] = still ? 0.25 + 0.75 * RH[i][1] : beat(frac(time / RH[i][0] + RH[i][1]));
          /* the heart: a warm light inside, on its own slow double beat */
          var hb = still ? 0.6 : beat(frac(time / 3.1)), hs = S * (0.56 + 0.07 * hb), h = P[lh];
          ctx.globalAlpha = 0.3 + 0.1 * hb; ctx.drawImage(ember, h[3] - hs / 2, h[4] - hs / 2, hs, hs);
          hs = S * (0.2 + 0.05 * hb);
          ctx.globalAlpha = 0.5 + 0.35 * hb; ctx.drawImage(glow, h[3] - hs / 2, h[4] - hs / 2, hs, hs);
          /* facets that face us catch a little light */
          for (i = 0; i < F.length; i++) {
            var f = F[i], A = P[f[0]], B = P[f[1]], C = P[f[2]];
            var ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
            var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
            if (nx * (A[0] + B[0] + C[0]) + ny * (A[1] + B[1] + C[1] - 0) + nz * (A[2] + B[2] + C[2]) < 0) { nx = -nx; ny = -ny; nz = -nz; }
            if (nz <= 0) continue;
            var len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
            var lit = (-0.42 * nx + 0.68 * ny + 0.6 * nz) / len;
            if (lit <= 0) continue;
            ctx.globalAlpha = 0.14 * lit * lit;
            ctx.fillStyle = "#f3c97a";
            ctx.beginPath(); ctx.moveTo(A[3], A[4]); ctx.lineTo(B[3], B[4]); ctx.lineTo(C[3], C[4]); ctx.closePath(); ctx.fill();
          }
          /* the struts of the lattice: fine, and brighter while the nodes at their ends are beating */
          ctx.strokeStyle = "#f7dfae";
          for (i = shellEdges; i < latticeEdges; i++) {
            a = P[E[i][0]]; b = P[E[i][1]]; n = depth((a[2] + b[2]) / 2);
            ctx.globalAlpha = (0.16 + 0.5 * n) * E[i][2] * (0.5 + 0.5 * Math.max(Q[E[i][0]], Q[E[i][1]]));
            ctx.lineWidth = (0.45 + 0.55 * n) * dpr;
            ctx.beginPath(); ctx.moveTo(a[3], a[4]); ctx.lineTo(b[3], b[4]); ctx.stroke();
          }
          /* the shell and the ring: brighter and heavier the nearer they are */
          ctx.strokeStyle = "#e8be68";
          for (i = 0; i < E.length; i++) {
            if (i === shellEdges) i = latticeEdges;
            a = P[E[i][0]]; b = P[E[i][1]]; n = depth((a[2] + b[2]) / 2);
            ctx.globalAlpha = (0.09 + 0.8 * n * n) * Math.min(1, E[i][2]);
            ctx.lineWidth = (0.5 + 1.1 * n) * dpr * Math.max(1, E[i][2]);
            ctx.beginPath(); ctx.moveTo(a[3], a[4]); ctx.lineTo(b[3], b[4]); ctx.stroke();
          }
          /* nodes: gold on the shell, a faint electric blue where the lattice joins */
          for (i = 0; i < V.length; i++) {
            a = P[i]; n = depth(a[2]);
            var g = G[i], pulse = Q[i], r, gs;
            if (g === 1) {
              r = (1 + 1.2 * n) * dpr * (0.85 + 0.35 * pulse); gs = r * (3.4 + 6 * pulse);
              ctx.globalAlpha = (0.4 + 0.6 * n) * (0.35 + 0.65 * pulse);
              ctx.drawImage(cool, a[3] - gs, a[4] - gs, gs * 2, gs * 2);
              ctx.fillStyle = "#e4f1ff"; ctx.globalAlpha = 0.5 + 0.5 * n;
            } else {
              r = (1 + 1.7 * n) * dpr * (g === 2 ? 0.8 : 1) * (0.85 + 0.3 * pulse); gs = r * (g === 2 ? 2.6 + 3.6 * pulse : 3 + 6.5 * pulse);
              ctx.globalAlpha = (0.2 + 0.8 * n) * (0.22 + 0.7 * pulse);
              ctx.drawImage(glow, a[3] - gs, a[4] - gs, gs * 2, gs * 2);
              ctx.fillStyle = "#fff0c8"; ctx.globalAlpha = 0.35 + 0.65 * n;
            }
            ctx.beginPath(); ctx.arc(a[3], a[4], r, 0, TAU); ctx.fill();
          }
          /* now and then, a light runs along an edge */
          if (spark.e >= 0) {
            a = P[spark.from]; b = P[spark.to];
            var t = spark.t, e = t * t * (3 - 2 * t), t0 = Math.max(0, e - 0.5);
            var hx = a[3] + (b[3] - a[3]) * e, hy = a[4] + (b[4] - a[4]) * e;
            n = depth(a[2] + (b[2] - a[2]) * e);
            ctx.strokeStyle = "#fff4d6"; ctx.lineWidth = (1.2 + 1.2 * n) * dpr; ctx.globalAlpha = 0.5 + 0.5 * n;
            ctx.beginPath(); ctx.moveTo(a[3] + (b[3] - a[3]) * t0, a[4] + (b[4] - a[4]) * t0); ctx.lineTo(hx, hy); ctx.stroke();
            var ss = (9 + 9 * n) * dpr;
            ctx.globalAlpha = 1; ctx.drawImage(glow, hx - ss, hy - ss, ss * 2, ss * 2);
          }
          ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
        }

        function runSpark(dt) {
          if (spark.e < 0) {
            spark.wait -= dt;
            if (spark.wait > 0) return;
            spark.e = Math.floor(Math.random() * shellEdges);
            var fwd = Math.random() < 0.5;
            spark.from = E[spark.e][fwd ? 0 : 1]; spark.to = E[spark.e][fwd ? 1 : 0];
            spark.t = 0; spark.hops = 2 + Math.floor(Math.random() * 4);
            return;
          }
          spark.t += dt / 0.55;
          if (spark.t < 1) return;
          if (--spark.hops <= 0) { spark.e = -1; spark.wait = 1.6 + Math.random() * 3.2; return; }
          var opts = adj[spark.to].filter(function (k) { return k !== spark.e; });
          var next = opts[Math.floor(Math.random() * opts.length)];
          spark.from = spark.to; spark.to = E[next][0] === spark.from ? E[next][1] : E[next][0];
          spark.e = next; spark.t = 0;
        }

        function fit() {
          var w = host.getBoundingClientRect().width;
          dpr = Math.min(2, window.devicePixelRatio || 1);
          var px = Math.max(1, Math.round(w * dpr));
          if (px !== S) { S = px; cv.width = cv.height = px; }
        }

        var reduced = false;
        try { reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) {}
        fit();
        host.classList.add("is-live");
        if (reduced) {
          var still = function () { fit(); draw(2.4, true); };
          still();
          window.addEventListener("resize", still);
          return { destroy: function () { window.removeEventListener("resize", still); } };
        }

        var onScreen = true, running = false, last = 0, held = null, dead = false, io = null, ro = null;
        function frame(now) {
          if (!running || dead) return;
          var dt = Math.min(0.05, (now - last) / 1000); last = now;
          if (!held) vel += (IDLE - vel) * (1 - Math.exp(-dt * 1.4));
          spin += vel * dt;
          var k = 1 - Math.exp(-dt * 4.5);
          lean += (tx * 0.6 - lean) * k; pit += (ty * 0.42 - pit) * k;
          runSpark(dt);
          draw(now / 1000, false);
          requestAnimationFrame(frame);
        }
        function check() {
          var want = onScreen && !document.hidden && !dead;
          if (want && !running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
          else if (!want) running = false;
        }
        if ("IntersectionObserver" in window) {
          io = new IntersectionObserver(function (es) { onScreen = es[es.length - 1].isIntersecting; check(); }, { threshold: 0.02 }); io.observe(host);
        }
        document.addEventListener("visibilitychange", check);
        if ("ResizeObserver" in window) { ro = new ResizeObserver(fit); ro.observe(host); } else window.addEventListener("resize", fit);

        function clamp(v) { return v < -1 ? -1 : v > 1 ? 1 : v; }
        /* a mouse anywhere on the page: the crystal leans and turns toward it */
        function onMove(ev) {
          if (held || ev.pointerType !== "mouse" || !running) return;
          var r = host.getBoundingClientRect();
          tx = clamp((ev.clientX - (r.left + r.width / 2)) / (window.innerWidth * 0.42));
          ty = clamp((ev.clientY - (r.top + r.height / 2)) / (window.innerHeight * 0.55));
        }
        function onLeave() { if (!held) { tx = 0; ty = 0; } }
        window.addEventListener("pointermove", onMove, { passive: true });
        document.documentElement.addEventListener("mouseleave", onLeave);
        /* a finger (or a held mouse) on the crystal itself: drag to spin and tilt; up-and-down swipes still scroll the page */
        cv.addEventListener("pointerdown", function (ev) {
          held = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, t: performance.now() };
          cv.classList.add("is-held");
          try { cv.setPointerCapture(ev.pointerId); } catch (e) {}
        });
        cv.addEventListener("pointermove", function (ev) {
          if (!held || ev.pointerId !== held.id) return;
          var now = performance.now(), dx = ev.clientX - held.x, dy = ev.clientY - held.y, dt = Math.max(8, now - held.t) / 1000;
          var turn = dx / (S / dpr) * 3.2;
          spin += turn;
          vel = Math.max(-5, Math.min(5, vel * 0.6 + (turn / dt) * 0.4));
          ty = clamp(ty + dy / (S / dpr) * 2.2);
          held.x = ev.clientX; held.y = ev.clientY; held.t = now;
        });
        function release(ev) {
          if (!held || ev.pointerId !== held.id) return;
          held = null; cv.classList.remove("is-held");
          if (ev.pointerType !== "mouse") { tx = 0; ty = 0; }
        }
        cv.addEventListener("pointerup", release);
        cv.addEventListener("pointercancel", release);
        check();
        return {
          destroy: function () {
            dead = true; running = false;
            window.removeEventListener("pointermove", onMove);
            document.documentElement.removeEventListener("mouseleave", onLeave);
            document.removeEventListener("visibilitychange", check);
            window.removeEventListener("resize", fit);
            if (io) io.disconnect();
            if (ro) ro.disconnect();
          },
        };
}
