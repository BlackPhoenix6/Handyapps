/* Darts-Kern: Geometrie, Punktewertung, Spiellogik, Pfeil-Erkennung.
   Reine Funktionen ohne DOM, damit sie sich in Node testen lassen. */
(function (root) {
  'use strict';

  var SECTORS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  var R = { bullInner: 6.35, bullOuter: 15.9, tripleIn: 99, tripleOut: 107, doubleIn: 162, doubleOut: 170 };
  // Kalibrierpunkte: Drahtkreuzungen am äußeren Rand des Doppelrings,
  // Winkel im Uhrzeigersinn von oben: 20|1, 6|10, 3|19, 11|14
  var CAL_ANGLES = [9, 99, 189, 279];
  var CAL_NAMES = ['20 | 1 (oben)', '6 | 10 (rechts)', '3 | 19 (unten)', '11 | 14 (links)'];

  function polar(angleDeg, r) {
    var t = angleDeg * Math.PI / 180;
    return { x: r * Math.sin(t), y: -r * Math.cos(t) };
  }
  function calTargets() { return CAL_ANGLES.map(function (a) { return polar(a, R.doubleOut); }); }

  function solve(A, b) {
    var n = b.length, i, r, c;
    for (i = 0; i < n; i++) {
      var p = i;
      for (r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
      if (Math.abs(A[p][i]) < 1e-12) return null;
      var t = A[i]; A[i] = A[p]; A[p] = t;
      var tb = b[i]; b[i] = b[p]; b[p] = tb;
      for (r = i + 1; r < n; r++) {
        var f = A[r][i] / A[i][i];
        for (c = i; c < n; c++) A[r][c] -= f * A[i][c];
        b[r] -= f * b[i];
      }
    }
    var x = new Array(n);
    for (i = n - 1; i >= 0; i--) {
      var s = b[i];
      for (c = i + 1; c < n; c++) s -= A[i][c] * x[c];
      x[i] = s / A[i][i];
    }
    return x;
  }

  // Homographie src -> dst aus 4 Punktpaaren; Ergebnis: 9 Werte (zeilenweise 3x3)
  function homography(src, dst) {
    var A = [], b = [];
    for (var i = 0; i < 4; i++) {
      var x = src[i].x, y = src[i].y, u = dst[i].x, v = dst[i].y;
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
    }
    var h = solve(A, b);
    if (!h) return null;
    h.push(1);
    return h;
  }
  function apply(h, x, y) {
    var w = h[6] * x + h[7] * y + h[8];
    return { x: (h[0] * x + h[1] * y + h[2]) / w, y: (h[3] * x + h[4] * y + h[5]) / w };
  }
  function invert(m) {
    var a = m[0], b = m[1], c = m[2], d = m[3], e = m[4], f = m[5], g = m[6], h = m[7], i = m[8];
    var A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
    var det = a * A + b * B + c * C;
    if (Math.abs(det) < 1e-14) return null;
    return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det,
            B / det, (a * i - c * g) / det, -(a * f - c * d) / det,
            C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
  }
  // Bild-Kalibrierpunkte (Pixel) -> Homographie Bild -> Scheibe (mm)
  function calibrate(imgPoints) {
    if (!imgPoints || imgPoints.length !== 4) return null;
    return homography(imgPoints, calTargets());
  }

  function dart(m, n) {
    if (!m || !n) return { m: 0, n: 0, pts: 0, label: 'Fehl' };
    if (n === 25) return m >= 2 ? { m: 2, n: 25, pts: 50, label: 'Bull' } : { m: 1, n: 25, pts: 25, label: '25' };
    return { m: m, n: n, pts: m * n, label: (m === 3 ? 'T' : m === 2 ? 'D' : 'S') + n };
  }
  // Punkt in Scheibenkoordinaten (mm, Mitte = 0/0, y nach unten) -> Wertung
  function scoreAt(x, y) {
    var r = Math.hypot(x, y);
    if (r <= R.bullInner) return dart(2, 25);
    if (r <= R.bullOuter) return dart(1, 25);
    if (r > R.doubleOut) return dart(0, 0);
    var ang = Math.atan2(x, -y) * 180 / Math.PI;
    if (ang < 0) ang += 360;
    var n = SECTORS[Math.floor(((ang + 9) % 360) / 18)];
    var m = 1;
    if (r >= R.tripleIn && r <= R.tripleOut) m = 3;
    else if (r >= R.doubleIn) m = 2;
    return dart(m, n);
  }

  // X01-Runde auswerten. start = Restpunkte vor der Runde.
  function evaluateTurn(start, darts, doubleOut) {
    var rem = start, bust = false, won = false;
    for (var i = 0; i < darts.length; i++) {
      var d = darts[i], nr = rem - d.pts;
      if (nr < 0 || (doubleOut && nr === 1) || (nr === 0 && doubleOut && d.m !== 2)) { bust = true; break; }
      rem = nr;
      if (nr === 0) { won = true; break; }
    }
    return { rem: bust ? start : rem, bust: bust, won: won, done: bust || won || darts.length >= 3 };
  }

  // ---- Bilderkennung -------------------------------------------------
  // Maske: 1 für Pixel, die innerhalb von rmm um die Scheibenmitte liegen.
  // H: Video-Pixel -> mm, k: Skalierung Erkennungsbild -> Video-Pixel
  function buildMask(H, w, h, k, rmm) {
    var mask = new Uint8Array(w * h);
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var p = apply(H, x * k, y * k);
        if (isFinite(p.x) && Math.hypot(p.x, p.y) <= rmm) mask[y * w + x] = 1;
      }
    }
    return mask;
  }

  function motionCount(cur, prev, mask, thr) {
    var c = 0;
    for (var i = 0; i < cur.length; i++) {
      if (mask[i]) { var d = cur[i] - prev[i]; if (d > thr || d < -thr) c++; }
    }
    return c;
  }

  // Neuen Pfeil im Bild finden (Differenz zum Referenzbild).
  // Rückgabe: {status:'none'|'hand'|'dart', tip:{x,y}, area, total}
  function detectDart(cur, ref, mask, w, h, opts) {
    var o = { thr: 35, minArea: 30, maxTotal: 6000 };
    if (opts) for (var key in opts) o[key] = opts[key];
    var n = w * h, i, cnt = 0, sc = 0, sr = 0;
    for (i = 0; i < n; i++) if (mask[i]) { sc += cur[i]; sr += ref[i]; cnt++; }
    var off = cnt ? (sc - sr) / cnt : 0; // Belichtungsänderung ausgleichen
    var bin = new Uint8Array(n), total = 0;
    for (i = 0; i < n; i++) {
      if (!mask[i]) continue;
      var d = cur[i] - ref[i] - off;
      if (d > o.thr || d < -o.thr) { bin[i] = 1; total++; }
    }
    if (total < o.minArea) return { status: 'none', total: total };
    if (total > o.maxTotal) return { status: 'hand', total: total };

    // größte zusammenhängende Fläche (8er-Nachbarschaft)
    var stack = new Int32Array(n), best = null, bestArea = 0;
    for (i = 0; i < n; i++) {
      if (bin[i] !== 1) continue;
      var sp = 0, list = [];
      stack[sp++] = i; bin[i] = 2;
      while (sp) {
        var q = stack[--sp]; list.push(q);
        var qx = q % w, qy = (q - qx) / w;
        for (var dy = -1; dy <= 1; dy++) {
          var yy = qy + dy; if (yy < 0 || yy >= h) continue;
          for (var dx = -1; dx <= 1; dx++) {
            var xx = qx + dx; if (xx < 0 || xx >= w) continue;
            var j = yy * w + xx;
            if (bin[j] === 1) { bin[j] = 2; stack[sp++] = j; }
          }
        }
      }
      if (list.length > bestArea) { bestArea = list.length; best = list; }
    }
    if (!best || bestArea < o.minArea) return { status: 'none', total: total };

    // Hauptachse des Pfeils (PCA); die dünnere Seite ist die Spitze (Flight ist breiter)
    var mx = 0, my = 0, L = best.length, k;
    for (k = 0; k < L; k++) { mx += best[k] % w; my += Math.floor(best[k] / w); }
    mx /= L; my /= L;
    var cxx = 0, cxy = 0, cyy = 0;
    for (k = 0; k < L; k++) {
      var px = best[k] % w - mx, py = Math.floor(best[k] / w) - my;
      cxx += px * px; cxy += px * py; cyy += py * py;
    }
    var th = 0.5 * Math.atan2(2 * cxy, cxx - cyy), ax = Math.cos(th), ay = Math.sin(th);
    var tmin = Infinity, tmax = -Infinity, ts = new Float32Array(L);
    for (k = 0; k < L; k++) {
      var t = (best[k] % w - mx) * ax + (Math.floor(best[k] / w) - my) * ay;
      ts[k] = t; if (t < tmin) tmin = t; if (t > tmax) tmax = t;
    }
    var len = tmax - tmin, tipIdx = -1;
    if (len < 6) {
      return { status: 'dart', tip: { x: mx, y: my }, area: L, total: total };
    }
    var lo = 0, hi = 0;
    for (k = 0; k < L; k++) { if (ts[k] < tmin + 0.25 * len) lo++; else if (ts[k] > tmax - 0.25 * len) hi++; }
    var tipAtMin = lo <= hi, bt = tipAtMin ? Infinity : -Infinity;
    for (k = 0; k < L; k++) {
      if (tipAtMin ? ts[k] < bt : ts[k] > bt) { bt = ts[k]; tipIdx = k; }
    }
    return { status: 'dart', tip: { x: best[tipIdx] % w, y: Math.floor(best[tipIdx] / w) }, area: L, total: total };
  }

  var api = {
    SECTORS: SECTORS, R: R, CAL_ANGLES: CAL_ANGLES, CAL_NAMES: CAL_NAMES,
    polar: polar, calTargets: calTargets, homography: homography, apply: apply, invert: invert,
    calibrate: calibrate, dart: dart, scoreAt: scoreAt, evaluateTurn: evaluateTurn,
    buildMask: buildMask, motionCount: motionCount, detectDart: detectDart
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DartCore = api;
})(typeof self !== 'undefined' ? self : this);
