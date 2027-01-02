/* Die gelernte Pfeil-Erkennung (Netz aus tools/training/netz). Gerechnet wird in netz-worker.js im Hintergrund,
   hier steht, was hinein- und herausgeht und wie das Netz und die bisherige Erkennung (core.js) zusammen entscheiden. */
(function (root) {
  'use strict';
  var N = 512, MM = 440 / N;                       // Bild des Netzes: Scheibe von vorn, Mitte in der Bildmitte
  var C = typeof module !== 'undefined' && module.exports ? require('./core.js') : root.DartCore;

  // Kamerabild -> 3 x 512 x 512. Wie beim Lernen bleibt alles außerhalb von box schwarz
  function plane(img, w, h, Hm, box) {
    var inv = C.invert(Hm), o = new Uint8Array(3 * N * N), n = N * N;
    for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) {
      var X = (x - N / 2 + 0.5) * MM, Y = (y - N / 2 + 0.5) * MM, z = inv[6] * X + inv[7] * Y + inv[8];
      var u = (inv[0] * X + inv[1] * Y + inv[2]) / z, v = (inv[3] * X + inv[4] * Y + inv[5]) / z;
      if (!(u >= box[0] && v >= box[1] && u < box[2] && v < box[3])) continue;
      var ix = u | 0, iy = v | 0, fx = u - ix, fy = v - iy, i = 4 * (iy * w + ix), k = y * N + x;
      for (var c = 0; c < 3; c++) o[c * n + k] = (img[i + c] * (1 - fx) + img[i + 4 + c] * fx) * (1 - fy) + (img[i + 4 * w + c] * (1 - fx) + img[i + 4 * w + 4 + c] * fx) * fy + 0.5;
    }
    return o;
  }
  // Rechteck um die Maske, genauso groß wie die Trainingsbilder
  function boxOf(mask, w, h) {
    var a = w, b = h, c = 0, d = 0;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) if (mask[y * w + x]) { if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; }
    return [a, b, c, d];
  }
  // Hügel in der Karte (256 x 256) -> [{ v: Sicherheit, x, y in mm }], sicherster zuerst
  function peaks(k, max) {
    var M = N / 2, out = []; k = Float32Array.from(k);
    for (var n = 0; n < max; n++) {
      var j = 0, i, x, y; for (i = 1; i < k.length; i++) if (k[i] > k[j]) j = i;
      var v = k[j], px = j % M, py = (j - px) / M, s = 0, sx = 0, sy = 0; if (v < 0.05) break;
      for (y = Math.max(0, py - 2); y <= Math.min(M - 1, py + 2); y++) for (x = Math.max(0, px - 2); x <= Math.min(M - 1, px + 2); x++) { var q = k[y * M + x]; s += q; sx += q * x; sy += q * y; }
      out.push({ v: v, x: (sx / s * 2 + 1 - N / 2) * MM, y: (sy / s * 2 + 1 - N / 2) * MM });
      for (y = Math.max(0, py - 5); y <= Math.min(M - 1, py + 5); y++) for (x = Math.max(0, px - 5); x <= Math.min(M - 1, px + 5); x++) k[y * M + x] = 0;
    }
    return out;
  }
  // Ein Wurf: r ist der Fund von core.js, P sind die Hügel. Zählen nur, wenn das Netz sicher ist oder beide dieselbe Stelle meinen; sonst nachfragen.
  function judge(r, P, Hm) {
    var p = P[0], a = r.tip ? C.apply(Hm, r.tip.x, r.tip.y) : null, seenIt = r.status === 'dart' || r.status === 'unsure';
    var near = !!(p && a && Math.hypot(a.x - p.x, a.y - p.y) < 10), out = {}, k;
    for (k in r) out[k] = r[k];
    out.net = p ? p.v : 0;
    if (p && (near && p.v >= 0.1 || p.v >= (seenIt ? 0.5 : 0.7))) {
      out.status = 'dart'; out.tip = C.apply(C.invert(Hm), p.x, p.y); out.by = 'KI'; out.light = false;
      if (!near) { out.alt = r.status === 'dart' ? a : null; out.margin = p.v < 0.7 ? 0 : 2; out.lean = null; }
      else if (p.v >= 0.7) out.alt = null;
      return out;
    }
    if (!seenIt) return out;
    out.status = 'unsure'; out.ask = false;
    if (p && p.v >= 0.2) { out.tip = C.apply(C.invert(Hm), p.x, p.y); out.ask = true; if (!near) out.lean = null; }
    else if (r.status === 'dart') out.ask = true;
    return out;
  }
  // Mehrere Pfeile auf einmal (Rescan, Stecken): alle sicheren Hügel, die nicht schon gezählt sind
  function many(P, known) {
    var left = (known || []).slice();
    return P.filter(function (p) {
      var b = -1, d = 12; left.forEach(function (q, i) { var e = Math.hypot(q.x - p.x, q.y - p.y); if (e < d) { d = e; b = i; } });
      if (b >= 0) { left.splice(b, 1); return false; }
      return p.v >= 0.35;
    });
  }

  var worker = null, state = 'aus', wait = null, slow = 0, seq = 0, last = 0;
  function off() { state = 'fehler'; if (worker) worker.terminate(); worker = null; if (wait) { var f = wait; wait = null; f.done(null); } }
  function start() {
    if (worker || state === 'fehler' || typeof Worker === 'undefined') return;
    state = 'lädt'; worker = new Worker('netz-worker.js');
    worker.onerror = off;
    worker.onmessage = function (e) {
      var m = e.data;
      if (m.ready) { state = 'bereit'; return; }
      if (m.error) { off(); return; }
      if (wait && wait.id === m.id) { var f = wait; wait = null; clearTimeout(f.t); slow = 0; last = Math.round(performance.now() - f.at); f.done(peaks(m.karte, 6)); }
    };
  }
  // done(Hügel) oder done(null), wenn das Netz nicht rechtzeitig antwortet
  function run(cur, ref, w, h, Hm, box, done) {
    if (state !== 'bereit' || wait) { done(null); return; }
    var a = plane(cur, w, h, Hm, box), b = plane(ref, w, h, Hm, box), id = ++seq;
    wait = { id: id, done: done, at: performance.now(), t: setTimeout(function () { wait = null; if (++slow > 1) off(); done(null); }, 6000) };
    worker.postMessage({ id: id, a: a, b: b }, [a.buffer, b.buffer]);
  }
  // Tempo messen: derselbe Weg wie bei einem Wurf (Bilder gerade ziehen, rechnen, Hügel lesen), n-mal mit Testbildern.
  // step(Anzahl fertig, n), end({ load, ms: [..] }) oder end(null)
  function speed(n, step, end) {
    var w = 1280, h = 720, img = new Uint8ClampedArray(4 * w * h), ms = [], t0 = performance.now(), load = 0, i;
    for (i = 0; i < img.length; i++) img[i] = Math.random() * 255;
    if (state !== 'bereit') load = 1;
    start();
    (function ready() {
      if (state === 'fehler' || state === 'aus' || performance.now() - t0 > 120000) { end(null); return; }
      if (state !== 'bereit') { setTimeout(ready, 100); return; }
      if (load) load = Math.round(performance.now() - t0);
      step(0, n);
      (function next() {
        var t = performance.now();
        run(img, img, w, h, [0.7, 0, -448, 0, 0.7, -252, 0, 0, 1], [0, 0, w - 1, h - 1], function (P) {
          if (!P) { end(null); return; }
          ms.push(Math.round(performance.now() - t)); step(ms.length, n);
          if (ms.length < n) setTimeout(next, 50); else end({ load: load, ms: ms });
        });
      })();
    })();
  }
  var api = { N: N, speed: speed, plane: plane, boxOf: boxOf, peaks: peaks, judge: judge, many: many, start: start, run: run, get state() { return state; }, get ms() { return last; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DartNetz = api;
})(typeof self !== 'undefined' ? self : this);
