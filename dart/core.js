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


  // ---- Automatische Scheibenerkennung ---------------------------------
  // Rot = 1, Grün = 2, sonst 0 (Doppel-/Triple-Ring und Bull sind rot/grün)
  function classifyRG(r, g, b) {
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    if (mx < 45 || d < 0.35 * mx) return 0;
    var hue;
    if (mx === r) hue = ((g - b) / d + 6) % 6; else if (mx === g) hue = (b - r) / d + 2; else hue = (r - g) / d + 4;
    hue *= 60;
    if (hue < 20 || hue > 340) return 1;
    if (hue >= 75 && hue <= 175) return 2;
    return 0;
  }

  function convexHull(pts) {
    pts.sort(function (a, b) { return a.x - b.x || a.y - b.y; });
    function cross(o, a, b) { return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x); }
    var lo = [], up = [], i;
    for (i = 0; i < pts.length; i++) {
      while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], pts[i]) <= 0) lo.pop();
      lo.push(pts[i]);
    }
    for (i = pts.length - 1; i >= 0; i--) {
      while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], pts[i]) <= 0) up.pop();
      up.push(pts[i]);
    }
    lo.pop(); up.pop();
    return lo.concat(up);
  }

  // Ellipse per Kegelschnitt-Fit (mit Ausreißer-Kappung). Rückgabe: {cx,cy,s1,s2,th} oder null
  function fitEllipse(pts) {
    var mx = 0, my = 0, i;
    for (i = 0; i < pts.length; i++) { mx += pts[i].x; my += pts[i].y; }
    mx /= pts.length; my /= pts.length;
    var S = 100, P = pts.map(function (p) { return { x: (p.x - mx) / S, y: (p.y - my) / S }; }), co = null;
    for (var iter = 0; iter < 4; iter++) {
      var N = [[0,0,0,0,0],[0,0,0,0,0],[0,0,0,0,0],[0,0,0,0,0],[0,0,0,0,0]], bb = [0,0,0,0,0];
      for (i = 0; i < P.length; i++) {
        var x = P[i].x, y = P[i].y, f = [x * x, x * y, y * y, x, y];
        for (var a = 0; a < 5; a++) { bb[a] += f[a]; for (var c = 0; c < 5; c++) N[a][c] += f[a] * f[c]; }
      }
      co = solve(N, bb);
      if (!co) return null;
      if (iter === 3) break;
      var res = P.map(function (p) {
        return { p: p, e: Math.abs(co[0] * p.x * p.x + co[1] * p.x * p.y + co[2] * p.y * p.y + co[3] * p.x + co[4] * p.y - 1) };
      });
      res.sort(function (u, v) { return u.e - v.e; });
      P = res.slice(0, Math.max(10, Math.floor(res.length * 0.92))).map(function (r) { return r.p; });
    }
    var A = co[0], B = co[1], Cc = co[2], D = co[3], E = co[4];
    var det = 4 * A * Cc - B * B;
    if (Math.abs(det) < 1e-12) return null;
    var x0 = (B * E - 2 * Cc * D) / det, y0 = (B * D - 2 * A * E) / det;
    var f0 = A * x0 * x0 + B * x0 * y0 + Cc * y0 * y0 + D * x0 + E * y0 - 1;
    var m = (A + Cc) / 2, dd = Math.sqrt(Math.pow((A - Cc) / 2, 2) + B * B / 4);
    var l1 = m + dd, l2 = m - dd;
    if (!(l1 > 0 && l2 > 0 && f0 < 0)) return null;
    return { cx: mx + x0 * S, cy: my + y0 * S, s1: Math.sqrt(-f0 / l1) * S, s2: Math.sqrt(-f0 / l2) * S, th: 0.5 * Math.atan2(B, A - Cc) };
  }

  // Bild-Punkt für Scheiben-Winkel (rectified t, Grad) und Radiusanteil rho
  function ellipsePoint(el, tDeg, rho) {
    var t = tDeg * Math.PI / 180, c = Math.cos(el.th), s = Math.sin(el.th);
    var u = el.s1 * Math.cos(t) * rho, v = el.s2 * Math.sin(t) * rho;
    return { x: el.cx + u * c - v * s, y: el.cy + u * s + v * c };
  }


  // Weichgezeichnete Rot-/Grün-Karte (0..1) per Box-Filter
  function blurMap(cls, w, h, which, rad) {
    var n = w * h, a = new Float32Array(n), b = new Float32Array(n), i, x, y, acc, d = 2 * rad + 1;
    for (i = 0; i < n; i++) a[i] = cls[i] === which ? 1 : 0;
    for (y = 0; y < h; y++) {
      acc = 0;
      for (x = -rad; x <= rad; x++) acc += a[y * w + Math.min(w - 1, Math.max(0, x))];
      for (x = 0; x < w; x++) {
        b[y * w + x] = acc / d;
        acc += a[y * w + Math.min(w - 1, x + rad + 1)] - a[y * w + Math.max(0, x - rad)];
      }
    }
    for (x = 0; x < w; x++) {
      acc = 0;
      for (y = -rad; y <= rad; y++) acc += b[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (y = 0; y < h; y++) {
        a[y * w + x] = acc / d;
        acc += b[Math.min(h - 1, y + rad + 1) * w + x] - b[Math.max(0, y - rad) * w + x];
      }
    }
    return a;
  }

  // Erwartete Farbpunkte der Scheibe (e=+1 rot, -1 grün) in Scheibenkoordinaten
  var PATTERN = (function () {
    var pts = [], i, a;
    [166, 103].forEach(function (r) {
      for (i = 0; i < 180; i++) {
        a = i * 2 + 1; // nicht exakt auf Sektorgrenzen
        var k = Math.floor(((a + 9) % 360) / 18), p = polar(a, r);
        pts.push({ x: p.x, y: p.y, e: k % 2 === 0 ? 1 : -1 });
      }
    });
    for (i = 0; i < 12; i++) { var q = polar(i * 30, 11); pts.push({ x: q.x, y: q.y, e: -1 }); }
    pts.push({ x: 0, y: 0, e: 1 });
    return pts;
  })();

  function patternScore(pts4, maps, w, h) {
    var Hm = calibrate(pts4); if (!Hm) return -1e9;
    var Hi = invert(Hm); if (!Hi) return -1e9;
    var sc = 0, i;
    for (i = 0; i < PATTERN.length; i++) {
      var p = apply(Hi, PATTERN[i].x, PATTERN[i].y), x = Math.round(p.x), y = Math.round(p.y);
      if (!(x >= 0 && y >= 0 && x < w && y < h)) { sc -= 1; continue; }
      var o = y * w + x;
      sc += PATTERN[i].e * (maps.R[o] - maps.G[o]);
    }
    return sc;
  }

  // Die 4 Kalibrierpunkte per Mustersuche verfeinern (grob -> fein)
  function refinePoints(start, cls, w, h) {
    var levels = [{ rad: 7, step: 8 }, { rad: 4, step: 4 }, { rad: 2, step: 2 }, { rad: 1, step: 1 }];
    var pts = start.map(function (p) { return { x: p.x, y: p.y }; }), best = -1e9, li, it, c, d, improved;
    for (li = 0; li < levels.length; li++) {
      var maps = { R: blurMap(cls, w, h, 1, levels[li].rad), G: blurMap(cls, w, h, 2, levels[li].rad) };
      best = patternScore(pts, maps, w, h);
      var step = levels[li].step;
      while (step >= levels[li].step / 4 - 1e-9) {
        improved = false;
        for (it = 0; it < 40; it++) {
          var any = false;
          for (c = 0; c < 4; c++) for (d = 0; d < 4; d++) {
            var dx = d === 0 ? step : d === 1 ? -step : 0, dy = d === 2 ? step : d === 3 ? -step : 0;
            var old = pts[c]; pts[c] = { x: old.x + dx, y: old.y + dy };
            var sc = patternScore(pts, maps, w, h);
            if (sc > best + 1e-6) { best = sc; any = true; } else pts[c] = old;
          }
          if (!any) break;
          improved = true;
        }
        step /= 2;
      }
    }
    return { points: pts, score: best / PATTERN.length };
  }

  function classifyAll(data, w, h) {
    var n = w * h, cls = new Uint8Array(n);
    for (var i = 0; i < n; i++) cls[i] = classifyRG(data[4 * i], data[4 * i + 1], data[4 * i + 2]);
    return cls;
  }
  // Wie gut passt das Raster (4 Kalibrierpunkte im Erkennungsbild) zum Farbmuster der Scheibe? (ca. 0..1)
  function boardFit(data, w, h, pts) {
    var cls = classifyAll(data, w, h);
    return patternScore(pts, { R: blurMap(cls, w, h, 1, 2), G: blurMap(cls, w, h, 2, 2) }, w, h) / PATTERN.length;
  }
  // Raster nach einer Verschiebung der Kamera nachführen. Rückgabe: {points, score} (score wie boardFit)
  function alignBoard(data, w, h, pts) {
    var cls = classifyAll(data, w, h), rf = refinePoints(pts, cls, w, h);
    var sc = patternScore(rf.points, { R: blurMap(cls, w, h, 1, 2), G: blurMap(cls, w, h, 2, 2) }, w, h) / PATTERN.length;
    return { points: rf.points, score: sc };
  }

  // Scheibe in einem RGBA-Bild suchen. Rückgabe: {ok, points[4], reason}
  function findBoard(data, w, h, opts) {
    var n = w * h, i, x, y, cls = new Uint8Array(n), nz = 0;
    for (i = 0; i < n; i++) { cls[i] = classifyRG(data[4 * i], data[4 * i + 1], data[4 * i + 2]); if (cls[i]) nz++; }
    if (nz < 300) return { ok: false, reason: 'Keine roten/grünen Ringe gefunden' };
    var m = new Uint8Array(n);
    for (y = 1; y < h - 1; y++) for (x = 1; x < w - 1; x++) {
      i = y * w + x;
      if (cls[i] || cls[i - 1] || cls[i + 1] || cls[i - w] || cls[i + w]) m[i] = 1;
    }
    var stack = new Int32Array(n), best = null;
    for (i = 0; i < n; i++) {
      if (m[i] !== 1) continue;
      var sp = 0, list = [];
      stack[sp++] = i; m[i] = 2;
      while (sp) {
        var q = stack[--sp]; list.push(q);
        var qx = q % w, qy = (q - qx) / w;
        for (var dy = -1; dy <= 1; dy++) {
          var yy = qy + dy; if (yy < 0 || yy >= h) continue;
          for (var dx = -1; dx <= 1; dx++) {
            var xx = qx + dx; if (xx < 0 || xx >= w) continue;
            var j = yy * w + xx;
            if (m[j] === 1) { m[j] = 2; stack[sp++] = j; }
          }
        }
      }
      if (!best || list.length > best.length) best = list;
    }
    if (!best || best.length < 400) return { ok: false, reason: 'Ring zu klein' };
    var inC = new Uint8Array(n), k, orig = 0;
    for (k = 0; k < best.length; k++) { inC[best[k]] = 1; if (cls[best[k]]) orig++; }
    var bpts = [];
    for (k = 0; k < best.length; k++) {
      i = best[k]; x = i % w; y = (i - x) / w;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || !inC[i - 1] || !inC[i + 1] || !inC[i - w] || !inC[i + w]) bpts.push({ x: x, y: y });
    }
    var hull = convexHull(bpts), dense = [];
    for (k = 0; k < hull.length; k++) {
      var a = hull[k], b = hull[(k + 1) % hull.length], len = Math.hypot(b.x - a.x, b.y - a.y), steps = Math.max(1, Math.round(len / 2));
      for (var s = 0; s < steps; s++) dense.push({ x: a.x + (b.x - a.x) * s / steps, y: a.y + (b.y - a.y) * s / steps });
    }
    if (dense.length < 20) return { ok: false, reason: 'Form unklar' };
    var el = fitEllipse(dense);
    if (!el) return { ok: false, reason: 'Keine Ellipse gefunden' };
    var amin = Math.min(el.s1, el.s2), amax = Math.max(el.s1, el.s2);
    if (amin / amax < 0.3) return { ok: false, reason: 'Kamerawinkel zu schräg' };
    if (amax < w * 0.1 || amax > w * 0.9) return { ok: false, reason: 'Scheibe zu klein oder zu groß im Bild' };
    var ratio = orig / (Math.PI * el.s1 * el.s2);
    if (ratio < 0.04 || ratio > 0.16) return { ok: false, reason: 'Ring passt nicht zur Scheibe' };

    // Drehung über das Rot/Grün-Muster im Doppelring bestimmen
    function colAt(t) {
      var p = ellipsePoint(el, t, 0.976), px = Math.round(p.x), py = Math.round(p.y), v = 0, dxx, dyy;
      if (px < 1 || py < 1 || px >= w - 1 || py >= h - 1) return 0;
      for (dxx = -1; dxx <= 1; dxx++) for (dyy = -1; dyy <= 1; dyy++) {
        var c = cls[(py + dyy) * w + px + dxx]; v += c === 1 ? 1 : c === 2 ? -1 : 0;
      }
      return v > 0 ? 1 : v < 0 ? -1 : 0;
    }
    var col = new Int8Array(360), t0;
    for (t0 = 0; t0 < 360; t0++) col[t0] = colAt(t0);
    var bestPhi = 0, bestScore = -1e9, phi;
    for (phi = 0; phi < 36; phi++) {
      var sc = 0;
      for (k = 0; k < 20; k++) sc += (k % 2 ? -1 : 1) * col[(phi + 18 * k) % 360];
      if (sc > bestScore) { bestScore = sc; bestPhi = phi; }
    }
    if (bestScore < 9) return { ok: false, reason: 'Rot/Grün-Muster nicht erkannt' };
    // von den 10 möglichen „20“-Richtungen die nehmen, die im Bild am ehesten oben liegt
    var t20 = 0, bestOff = 1e9, j;
    for (j = 0; j < 10; j++) {
      var tt = bestPhi + 36 * j, pp = ellipsePoint(el, tt, 1);
      var off = Math.abs(Math.atan2(pp.x - el.cx, -(pp.y - el.cy)) * 180 / Math.PI);
      if (off < bestOff) { bestOff = off; t20 = tt; }
    }
    t20 += 36 * ((opts && opts.rotSteps) || 0);
    var pts = CAL_ANGLES.map(function (a) { return ellipsePoint(el, t20 + a, 1); });
    var rf = refinePoints(pts, cls, w, h);
    return { ok: true, points: rf.points, initial: pts, ellipse: el, score: bestScore, fit: rf.score, offsetFromUp: bestOff };
  }

  var api = {
    SECTORS: SECTORS, R: R, CAL_ANGLES: CAL_ANGLES, CAL_NAMES: CAL_NAMES,
    polar: polar, calTargets: calTargets, homography: homography, apply: apply, invert: invert,
    calibrate: calibrate, dart: dart, scoreAt: scoreAt, evaluateTurn: evaluateTurn,
    buildMask: buildMask, findBoard: findBoard, boardFit: boardFit, alignBoard: alignBoard, classifyRG: classifyRG, motionCount: motionCount, detectDart: detectDart
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DartCore = api;
})(typeof self !== 'undefined' ? self : this);
