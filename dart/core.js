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

  // ----- Bewegung vor der Scheibe -----
  // Mittelwerte quadratischer Kacheln (Kantenlänge B): Rauschen mittelt sich heraus
  function tiles(gray, mask, w, h, B) {
    var half = B >> 1, W = Math.floor(w / B), Hh = Math.floor(h / B), v = new Float32Array(W * Hh), n = 0;
    for (var y = 0; y < Hh; y++) for (var x = 0; x < W; x++) {
      var o = y * W + x, sum = 0; v[o] = -1;
      if (!mask[(y * B + half) * w + x * B + half]) continue;
      for (var j = 0; j < B; j++) for (var i = 0, q = (y * B + j) * w + x * B; i < B; i++) sum += gray[q + i];
      v[o] = sum / (B * B); n++;
    }
    return { v: v, w: W, h: Hh, n: n };
  }
  function median(l) { l.sort(function (a, b) { return a - b; }); return l.length ? l[l.length >> 1] : 1; }
  // Zahl der Kacheln, in denen sich wirklich etwas verändert hat. Heller, dunkler und die Streifen flackernder Lampen
  // betreffen ganze Zeilen oder Spalten gleich stark und werden vorher herausgerechnet.
  function tileChange(a, b, thr) {
    var W = a.w, Hh = a.h, r = new Float32Array(W * Hh), x, y, o, l, m, c = 0;
    for (o = 0; o < r.length; o++) r[o] = a.v[o] < 0 ? 0 : (a.v[o] + 6) / (b.v[o] + 6);
    for (y = 0; y < Hh; y++) { for (l = [], x = 0; x < W; x++) if (r[y * W + x]) l.push(r[y * W + x]); m = median(l); for (x = 0; x < W; x++) r[y * W + x] /= m; }
    for (x = 0; x < W; x++) { for (l = [], y = 0; y < Hh; y++) if (r[y * W + x]) l.push(r[y * W + x]); m = median(l); for (y = 0; y < Hh; y++) r[y * W + x] /= m; }
    for (l = [], o = 0; o < r.length; o++) if (r[o]) { r[o] = Math.abs(r[o] - 1) * (b.v[o] + 6); l.push(r[o]); }
    // Die mittlere Abweichung aller Kacheln ist das Rauschen dieses Bildes; was sich bewegt, liegt weit darüber
    thr = Math.max(thr, Math.min(2.5 * thr, 7 * median(l)));
    for (o = 0; o < r.length; o++) if (r[o] > thr) c++;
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


  // Feineinmessung: vermisst Ringkanten und Feldgrenzen im Bild und rückt die 4 Punkte passend.
  // Rückgabe: {ok, points, rms (px), used (Anteil brauchbarer Messstellen)}
  function fineBoard(data, w, h, pts4) {
    var pts = pts4.map(function (p) { return { x: p.x, y: p.y }; }), spots = [], a, r, i, k;
    for (a = 0; a < 360; a += 4.5) if ((a + 9) % 18 > 2) [170, 162, 107, 99].forEach(function (q) { spots.push([a, q, 0]); });
    for (a = 9; a < 360; a += 18) for (r = 40; r <= 154; r += 6) if (r < 95 || r > 112) spots.push([a, r, 1]);
    function px(x, y, c) {
      var x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, o = 4 * (y0 * w + x0) + c;
      return (data[o] * (1 - fx) + data[o + 4] * fx) * (1 - fy) + (data[o + 4 * w] * (1 - fx) + data[o + 4 * w + 4] * fx) * fy;
    }
    var rms = 0, used = 0;
    for (var it = 0; it < 6; it++) {
      var Hm = calibrate(pts), b2i = Hm && invert(Hm); if (!b2i) return { ok: false };
      // so bewegt sich ein Bildpunkt, wenn einer der 4 Punkte um 1 px rückt
      var moved = [];
      for (k = 0; k < 8; k++) { var q4 = pts.map(function (p) { return { x: p.x, y: p.y }; }); if (k & 1) q4[k >> 1].y += 1; else q4[k >> 1].x += 1; var hk = calibrate(q4); moved.push(hk && invert(hk)); }
      var win = it < 2 ? 7 : 4, rows = [];
      spots.forEach(function (sp) {
        var b = polar(sp[0], sp[1]), b2 = sp[2] ? polar(sp[0] + 1, sp[1]) : polar(sp[0], sp[1] + 1);
        var p = apply(b2i, b.x, b.y), p2 = apply(b2i, b2.x, b2.y), dx = p2.x - p.x, dy = p2.y - p.y, l = Math.hypot(dx, dy) || 1;
        // Suchrichtung: senkrecht zur Kante im Bild
        var tb = sp[2] ? polar(sp[0], sp[1] + 1) : polar(sp[0] + 1, sp[1]), tp = apply(b2i, tb.x, tb.y), tx = tp.x - p.x, ty = tp.y - p.y, tl = Math.hypot(tx, ty) || 1;
        var nx = -ty / tl, ny = tx / tl; if (nx * dx + ny * dy < 0) { nx = -nx; ny = -ny; }
        if (p.x < 14 || p.y < 14 || p.x > w - 15 || p.y > h - 15 || l < 1e-6) return;
        var best = 0, bs = 0, g = [], u;
        for (u = -win; u <= win; u += 0.5) {
          var d = 0;
          for (var c = 0; c < 3; c++) d += Math.abs(px(p.x + nx * (u + 2.5), p.y + ny * (u + 2.5), c) + px(p.x + nx * (u + 1.5), p.y + ny * (u + 1.5), c) - px(p.x + nx * (u - 2.5), p.y + ny * (u - 2.5), c) - px(p.x + nx * (u - 1.5), p.y + ny * (u - 1.5), c));
          g.push(d); if (d > best) { best = d; bs = u; }
        }
        if (best < 90) return;
        var sw = 0, su = 0;
        g.forEach(function (d, gi) { var u2 = gi * 0.5 - win; if (Math.abs(u2 - bs) <= 2.5) { var wd = Math.max(0, d - best * 0.5); sw += wd; su += wd * u2; } });
        var J = moved.map(function (mh) { var z = apply(mh, b.x, b.y); return (z.x - p.x) * nx + (z.y - p.y) * ny; });
        rows.push([su / sw, J]);
      });
      if (rows.length < 80) return { ok: false };
      var sorted = rows.map(function (R2) { return R2[0]; }).sort(function (u, v) { return u - v; }), med = sorted[sorted.length >> 1];
      var dev = rows.map(function (R2) { return Math.abs(R2[0] - med); }).sort(function (u, v) { return u - v; });
      var cut = Math.max(0.8, 2.5 * dev[dev.length >> 1]);
      var N = [], bb = [], cntU = 0, ss = 0;
      for (i = 0; i < 8; i++) { N.push([0, 0, 0, 0, 0, 0, 0, 0]); bb.push(0); N[i][i] = 1e-3; }
      rows.forEach(function (R2) {
        var e = R2[0], wt = 1 / (1 + Math.pow(e / cut, 2)); wt *= wt;
        if (Math.abs(e) < 1.5) { cntU++; ss += e * e; }
        for (var i2 = 0; i2 < 8; i2++) { bb[i2] += wt * R2[1][i2] * e; for (var j2 = 0; j2 < 8; j2++) N[i2][j2] += wt * R2[1][i2] * R2[1][j2]; }
      });
      rms = Math.sqrt(ss / Math.max(1, cntU)); used = cntU / spots.length;
      if (it === 5) break;
      var dl = solve(N, bb); if (!dl) return { ok: false };
      pts = pts.map(function (p, i3) { return { x: p.x + dl[2 * i3], y: p.y + dl[2 * i3 + 1] }; });
    }
    var far = Math.max.apply(null, pts.map(function (p, i4) { return Math.hypot(p.x - pts4[i4].x, p.y - pts4[i4].y); }));
    return { ok: used > 0.55 && far < 0.02 * w, points: pts, rms: rms, used: used, moved: far };
  }

  // ---- Pfeil-Erkennung in Farbe -----------------------------------------
  // Bildrichtung, in die ein Pfeil aus der Scheibe ragt (Projektion der Scheibennormalen).
  // b2i: Scheibe (mm) -> Bild (px). Rückgabe: Funktion (x,y mm, Höhe mm) -> Bildpunkt, oder null
  // cam = {cx, cy, w}: Bildmitte und Bildbreite der ganzen Kamera, falls nur ein Ausschnitt untersucht wird
  function poseOf(b2i, w, h, cam) {
    var cx = cam ? cam.cx : w / 2, cy = cam ? cam.cy : h / 2; if (cam) w = cam.w;
    var S = [1, 0, -cx, 0, 1, -cy, 0, 0, 1], M = [], r, c, k;
    for (r = 0; r < 3; r++) for (c = 0; c < 3; c++) { var v = 0; for (k = 0; k < 3; k++) v += S[3 * r + k] * b2i[3 * k + c]; M.push(v); }
    var den = M[7] * M[7] - M[6] * M[6], f2 = 0;
    var n1 = M[0] * M[0] + M[3] * M[3], n2 = M[1] * M[1] + M[4] * M[4], cr = M[6] * M[7];
    // zwei Bedingungen für die Brennweite, die besser bestimmte zählt
    if (Math.abs(den) > Math.abs(cr)) f2 = (n1 - n2) / den; else if (cr) f2 = -(M[0] * M[1] + M[3] * M[4]) / cr;
    var f = f2 > 0 ? Math.sqrt(f2) : 0;
    if (!(f > 0.6 * w && f < 5 * w)) f = 0.95 * w;
    var a = [M[0] / f, M[3] / f, M[6]], b = [M[1] / f, M[4] / f, M[7]], t = [M[2] / f, M[5] / f, M[8]];
    var sc = 2 / (Math.hypot(a[0], a[1], a[2]) + Math.hypot(b[0], b[1], b[2]));
    if (t[2] < 0) sc = -sc;
    a = a.map(function (q) { return q * sc; }); b = b.map(function (q) { return q * sc; }); t = t.map(function (q) { return q * sc; });
    var n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    if (n[2] > 0) n = n.map(function (q) { return -q; });   // zur Kamera hin
    var proj = function (x, y, z) {
      var X = a[0] * x + b[0] * y + n[0] * z + t[0], Y = a[1] * x + b[1] * y + n[1] * z + t[1], Z = a[2] * x + b[2] * y + n[2] * z + t[2];
      return { x: cx + f * X / Z, y: cy + f * Y / Z };
    };
    return isFinite(proj(0, 0, 100).x) ? proj : null;
  }

  // Winkel zwischen Blickrichtung und Scheibennormale in Grad (0 = genau von vorn)
  function viewAngle(Hm, w, h) {
    var pose = poseOf(invert(Hm), w, h); if (!pose) return null;
    var c = pose(0, 0, 0), t = pose(0, 0, 100), a = pose(50, 0, 0), b = pose(0, 50, 0);
    var side = Math.hypot(t.x - c.x, t.y - c.y) / 100, flat = Math.max(Math.hypot(a.x - c.x, a.y - c.y), Math.hypot(b.x - c.x, b.y - c.y)) / 50;
    return Math.asin(Math.min(1, side / flat)) * 180 / Math.PI;
  }

  // Bildbereich, in dem Pfeile zu sehen sein können: Scheibe plus der Raum bis 150 mm davor
  function dartMask(Hm, w, h, cam) {
    var pose = poseOf(invert(Hm), w, h, cam), mask = buildMask(Hm, w, h, 1, 200), t = calTargets();
    if (pose) [50, 100, 150].forEach(function (z) {
      var Hz = calibrate(t.map(function (p) { return pose(p.x, p.y, z); })), m = Hz && buildMask(Hz, w, h, 1, 185);
      if (m) for (var i = 0; i < m.length; i++) if (m[i]) mask[i] = 1;
    });
    return mask;
  }

  // Kleiner Bildversatz (Wackeln) zwischen Referenz und aktuellem Bild, in ganzen Pixeln
  function findShift(cur, ref, mask, w, h, max) {
    var idx = [], x, y;
    for (y = max + 1; y < h - max - 1; y += 4) for (x = max + 1 + (y % 3); x < w - max - 1; x += 5) if (mask[y * w + x]) idx.push(y * w + x);
    var best = Infinity, bx = 0, by = 0;
    for (var dy = -max; dy <= max; dy++) for (var dx = -max; dx <= max; dx++) {
      var s = 0, o = dy * w + dx;
      for (var i = 0; i < idx.length; i++) { var d = cur[4 * idx[i] + 1] - ref[4 * (idx[i] + o) + 1]; s += Math.min(60, d < 0 ? -d : d); }
      s += (Math.abs(dx) + Math.abs(dy)) * idx.length * 0.02;
      if (s < best) { best = s; bx = dx; by = dy; }
    }
    return { x: bx, y: by };
  }

  // Gewichte der Merkmale in score()
  // (an 840 gerenderten Szenen mit Schatten, Wackeln und Unschärfe gelernt, an anderen geprüft)
  var WEIGHTS = [
    0.2, 0.279, -0.423, -0.108, 0.437, 0.213, 0.136, -0.028, -0.25, 0.192, 0.181, 0.093,
    0.189, -0.152, -1.598, -0.026, -0.012, -1.029, -0.162, 0.118, -1.152, -0.192, -0.204, 0.234,
    -1.793, 0.343, -0.579, -1.217, -0.082, -0.114, 11.048, -8.427, 0.71, 1.675];

  function halve(a, w, h) {
    var hw = w >> 1, hh = h >> 1, b = new Uint8ClampedArray(hw * hh * 4);
    for (var y = 0; y < hh; y++) for (var x = 0; x < hw; x++) for (var c = 0, i = 4 * (2 * y * w + 2 * x), k = 4 * (y * hw + x); c < 3; c++) b[k + c] = (a[i + c] + a[i + 4 + c] + a[i + 4 * w + c] + a[i + 4 * w + 4 + c]) / 4;
    return b;
  }

  // Neuen Pfeil in RGBA-Bildern finden. Schatten (alle Farben gleich stark abgedunkelt) zählen nicht.
  // Vergleichsbild Fläche für Fläche an das jetzige Licht anpassen. covered = Anteil der Flächen, deren Muster nicht mehr zu sehen ist
  // ---------- Gelerntes Pfeilbild ----------
  var NOSE = 3;   // ab hier gilt ein Pfeil als sicher wiedererkannt (Pfeile liegen im Schnitt bei 4)
  // Aus echten Bildern gelernt, wie Nadel, Barrel und Umgebung um die Spitze aussehen (tools/README in barrel.js).
  // Je Stelle vier Werte: Helligkeit, Gelbstich, Rotstich, Änderung zum Vergleichsbild.
  var barrel = null;
  function barrelNet() {
    if (barrel) return barrel;
    var B = typeof module !== 'undefined' && module.exports ? require('./barrel.js') : root.DartBarrel; if (!B) return null;
    function net(b) {
      var s = atob(b.w), W = new Float32Array(s.length / 2);
      for (var i = 0; i < W.length; i++) { var v = s.charCodeAt(2 * i) | s.charCodeAt(2 * i + 1) << 8; W[i] = (v > 32767 ? v - 65536 : v) * b.scale; }
      return { W: W, bias: b.bias };
    }
    return (barrel = { all: net(B), kinds: (B.sorten || []).map(net), na: B.na, nc: B.nc });
  }
  function setBarrel(B) { barrel = null; if (typeof module !== 'undefined') Object.assign(require('./barrel.js'), B); }   // nur für Tests
  function mmScale(b2i) { var a = apply(b2i, 0, 0), b = apply(b2i, 50, 0), c = apply(b2i, 0, 50); return (Math.hypot(b.x - a.x, b.y - a.y) + Math.hypot(c.x - a.x, c.y - a.y)) / 100; }
  var AHEAD = 3;   // Abzug, wenn vor der Spitze noch ein Barrel kommt
  function barrelFinder(cur, ref, w, h, Hm, cam) {
    var N = barrelNet(); if (!N || !Hm) return null;
    var b2i = invert(Hm), mm = mmScale(b2i), c0 = apply(b2i, 0, 0), pose = poseOf(b2i, w, h, cam); if (!pose || mm < 1.1) return null;   // zu grob aufgelöst
    var n = w * h, raw = new Float32Array(4 * n), ch = new Float32Array(4 * n), i, c, x, y, q = [], g = [1, 1, 1];
    for (c = 0; c < 3; c++) {
      var l = []; for (y = Math.max(0, c0.y - 120 * mm | 0); y < Math.min(h, c0.y + 120 * mm); y += 5) for (x = Math.max(0, c0.x - 120 * mm | 0); x < Math.min(w, c0.x + 120 * mm); x += 5) { i = 4 * (y * w + x); if (ref[i + c] > 50) l.push(cur[i + c] / ref[i + c]); if (!c) q.push(Math.max(cur[i], cur[i + 1], cur[i + 2])); }
      if (l.length > 50) g[c] = median(l);
    }
    q.sort(function (a, b) { return a - b; }); q = q[Math.floor(q.length * 0.9)] || 255;
    for (i = 0; i < 4 * n; i += 4) {
      var R = cur[i], G = cur[i + 1], B = cur[i + 2], m = Math.max(R, G, B);
      raw[i] = m / q; raw[i + 1] = (R - B) / (m + 20); raw[i + 2] = (R - G) / (m + 20);
      raw[i + 3] = Math.min(1, Math.max(Math.abs(R - ref[i] * g[0]), Math.abs(G - ref[i + 1] * g[1]), Math.abs(B - ref[i + 2] * g[2])) / 60);
    }
    for (y = 1; y < h - 1; y++) for (x = 1; x < w - 1; x++) for (c = 0, i = 4 * (y * w + x); c < 4; c++, i++) ch[i] = (2 * raw[i] + raw[i - 4] + raw[i + 4] + raw[i - 4 * w] + raw[i + 4 * w]) / 6;
    var z = mm / 1.7, na = N.na, nc = N.nc;
    function score(M, x0, y0, a) {
      var ux = Math.cos(a) * z, uy = Math.sin(a) * z, W = M.W, s = M.bias, k = 0;
      for (var p = 0; p < na; p++) for (var r = 0; r < nc; r++, k += 4) {
        var A = 2.5 * p - 14, C2 = 2 * r - 10, X = Math.round(x0 + A * ux - C2 * uy), Y = Math.round(y0 + A * uy + C2 * ux);
        X = X < 0 ? 0 : X >= w ? w - 1 : X; Y = Y < 0 ? 0 : Y >= h ? h - 1 : Y;
        var j = 4 * (Y * w + X); s += W[k] * ch[j] + W[k + 1] * ch[j + 1] + W[k + 2] * ch[j + 2] + W[k + 3] * ch[j + 3];
      }
      return s;
    }
    function at(x0, y0, a) { return score(N.all, x0, y0, a); }
    // Gemeinsames Modell und das der passenden Pfeilsorte zusammen
    function atFine(x0, y0, a) { var s = score(N.all, x0, y0, a), k = -1e9; N.kinds.forEach(function (M) { k = Math.max(k, score(M, x0, y0, a)); }); return N.kinds.length ? (s + k) / 2 : s; }
    // Liegt vor der vermuteten Spitze noch ein Barrel (zusammenhängende Änderung), sitzt sie am Heck desselben Pfeils
    function ahead(t) {
      var best = 0, a0 = dir(apply(Hm, t.x, t.y)), lo = Math.min(t.a, a0) - 0.42, hi = Math.max(t.a, a0) + 0.42;
      for (var a = lo; a <= hi; a += 0.07) {
        var ux = Math.cos(a) * z, uy = Math.sin(a) * z, run = 0;
        for (var d = 9; d <= 112; d += 3) {
          var X = Math.round(t.x - d * ux), Y = Math.round(t.y - d * uy), c1 = X >= 0 && Y >= 0 && X < w && Y < h ? ch[4 * (Y * w + X) + 3] : 0;
          run = c1 > 0.45 ? run + 1 : Math.max(0, run - 2); if (run > best) best = run;
        }
      }
      return AHEAD * Math.min(1, Math.max(0, best - 4) / 5);
    }
    function grid(s0, rad, step, da, f) {
      f = f || at;
      var o = [];
      for (var dx = -rad; dx <= rad + 0.01; dx += step) for (var dy = -rad; dy <= rad + 0.01; dy += step) for (var k = -1; k <= 1; k++) { var X = s0.x + dx * z, Y = s0.y + dy * z; o.push({ x: X, y: Y, a: s0.a + k * da, s: f(X, Y, s0.a + k * da) }); }
      return o.sort(function (u, v) { return v.s - u.s; });
    }
    function sharpen(s0) { var b = grid(s0, 3, 1, 0.07)[0]; b = grid(b, 1, 0.5, 0.035, atFine)[0]; b.s -= ahead(b); return b; }
    // Steckt die vermutete Spitze mitten auf dem Pfeil (Schaft, Flight)? Entlang der Achse nach der echten Spitze suchen
    function slide(s0) {
      var o = [];
      for (var k = -1; k <= 1; k++) for (var d = 24; d <= 120; d += 3) for (var v = -6; v <= 6; v += 3) { var a = s0.a + 0.08 * k, X = s0.x - d * z * Math.cos(a) - v * z * Math.sin(a), Y = s0.y - d * z * Math.sin(a) + v * z * Math.cos(a); o.push({ x: X, y: Y, a: a, s: at(X, Y, a), off: s0.off || 0 }); }
      return o.sort(function (u, v2) { return v2.s - u.s; }).slice(0, 3);
    }
    // Richtung zum Heck an einer Stelle der Scheibe
    function dir(p, lean) { var a = pose(p.x, p.y, 0), b = pose(p.x + (lean ? lean[0] : 0) * 146, p.y + (lean ? lean[1] : 0) * 146, 146); return Math.atan2(b.y - a.y, b.x - a.x); }
    function lean(t) {   // Neigung, die zur Richtung im Bild passt
      var p = apply(Hm, t.x, t.y), best = 1e9, o = [0, 0];
      for (var a = -0.4; a <= 0.41; a += 0.05) for (var b = -0.4; b <= 0.41; b += 0.05) { var d = dir(p, [a, b]) - t.a, e = Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) + 0.15 * (a * a + b * b); if (e < best) { best = e; o = [a, b]; } }
      return o;
    }
    return {
      ch: ch, mm: mm, at: at, lean: lean, pose: pose,
      near: function (seeds) {   // rund um vermutete Spitzen nachmessen
        var l = []; seeds.forEach(function (s0, k0) { l = l.concat(grid(s0, 24, 3, 0.14).slice(0, 4).map(function (t) { t.off = s0.off || 0; return t; })); if (k0 < 3) l = l.concat(slide(s0)); });
        l.sort(function (u, v) { return v.s - v.off - u.s + u.off; });
        return l.slice(0, 14).map(function (t) { var q3 = sharpen(t); q3.off = t.off; return q3; }).sort(function (u, v) { return v.s - v.off - u.s + u.off; });
      },
      all: function (mask) {     // ganze Scheibe absuchen, nur wo sich etwas verändert hat
        var l = [], st = 4 * z;
        for (var y = 20; y < h - 20; y += st) for (var x = 20; x < w - 20; x += st) {
          var p = apply(Hm, x, y); if (p.x * p.x + p.y * p.y > 200 * 200) continue;
          var a = dir(p), ux = Math.cos(a) * z, uy = Math.sin(a) * z, hit = 0;
          for (var k = 14; k < 56; k += 6) { var X = Math.round(x + k * ux), Y = Math.round(y + k * uy); if (X >= 0 && Y >= 0 && X < w && Y < h && (!mask || mask[Y * w + X]) && ch[4 * (Y * w + X) + 3] > 0.3) hit++; }
          if (hit < 3) continue;
          for (k = -2; k <= 2; k++) { var s = at(x, y, a + 0.13 * k); if (s > 0) l.push({ x: x, y: y, a: a + 0.13 * k, s: s }); }
        }
        l.sort(function (u, v) { return v.s - u.s; });
        var top = []; l.forEach(function (q2) { if (top.length < 14 && top.every(function (t) { return Math.hypot(t.x - q2.x, t.y - q2.y) > 7 * z; })) top.push(q2); });
        var fine = top.map(sharpen).sort(function (u, v) { return v.s - u.s; }), out = [];
        // Ein Pfeil bleibt übrig: Nachbarn auf derselben Achse sind derselbe Pfeil
        fine.forEach(function (f) {
          if (out.every(function (t) { var dx = f.x - t.x, dy = f.y - t.y, u = dx * Math.cos(t.a) + dy * Math.sin(t.a), v = Math.abs(dy * Math.cos(t.a) - dx * Math.sin(t.a)); return Math.hypot(dx, dy) > 9 * z && !(v < 8 * z && u > -75 * z && u < 110 * z); })) out.push(f);
        });
        return out;
      }
    };
  }

  // Vergleichsbild ortsweise auf das aktuelle Bild schieben (Handy leicht gedreht oder gekippt).
  // Rückgabe: ref selbst, wenn schon alles passt, sonst ein umgerechnetes Bild.
  function settle(cur, ref, w, h, Hm) {
    var b2i = invert(Hm), mm = mmScale(b2i), n = w * h, a = new Float32Array(n), b = new Float32Array(n), i, pts = [], B = Math.round(24 * mm);
    for (i = 0; i < n; i++) { a[i] = cur[4 * i] + cur[4 * i + 1] + cur[4 * i + 2]; b[i] = ref[4 * i] + ref[4 * i + 1] + ref[4 * i + 2]; }
    function stat(q, x, y) { var s = 0, s2 = 0, k = 0; for (var v = -B; v <= B; v += 3) for (var u = -B; u <= B; u += 3) { var t = q[(y + v) * w + x + u]; s += t; s2 += t * t; k++; } s /= k; return [s, Math.sqrt(Math.max(1, s2 / k - s * s))]; }
    for (var gy = -2; gy <= 2; gy++) for (var gx = -2; gx <= 2; gx++) {
      var c = apply(b2i, gx * 62, gy * 62), x = Math.round(c.x), y = Math.round(c.y), M = 11, best = null, zero = 0;
      if (gx * gx + gy * gy > 6 || x < B + M || y < B + M || x >= w - B - M || y >= h - B - M) continue;
      var sa = stat(a, x, y), sb = stat(b, x, y);
      for (var sy = -10; sy <= 10; sy++) for (var sx = -10; sx <= 10; sx++) {
        var e = 0, k = 0;
        for (var v = -B; v <= B; v += 3) for (var u = -B; u <= B; u += 3) { var d = Math.abs((a[(y + v) * w + x + u] - sa[0]) / sa[1] - (b[(y + v + sy) * w + x + u + sx] - sb[0]) / sb[1]); e += d < 0.8 ? d : 0.8; k++; }
        e /= k; if (!sx && !sy) zero = e; if (!best || e < best[0]) best = [e, sx, sy];
      }
      if (best[0] < 0.45 && Math.abs(best[1]) < 10 && Math.abs(best[2]) < 10) pts.push([x, y, best[1], best[2], best[0]]);
    }
    if (pts.length < 7 || !pts.some(function (p) { return Math.hypot(p[2], p[3]) >= 1.5; })) return ref;
    var cx = w / 2, use = pts, fx, fy;
    function row(p) { var X = (p[0] - cx) / cx, Y = (p[1] - h / 2) / cx; return [1, X, Y, X * Y]; }
    function fit(k) {
      var A = [0, 1, 2, 3].map(function () { return [0, 0, 0, 0]; }), z = [0, 0, 0, 0];
      use.forEach(function (p) { var r = row(p); for (var i2 = 0; i2 < 4; i2++) { z[i2] += r[i2] * p[k]; for (var j = 0; j < 4; j++) A[i2][j] += r[i2] * r[j]; } });
      for (var i3 = 0; i3 < 4; i3++) A[i3][i3] += 0.05; return solve(A, z);
    }
    function val(f, p) { var r = row(p); return f[0] + f[1] * r[1] + f[2] * r[2] + f[3] * r[3]; }
    for (var it = 0; it < 3; it++) {
      fx = fit(2); fy = fit(3); if (!fx || !fy) return ref;
      var err = pts.map(function (p) { return [Math.hypot(p[2] - val(fx, p), p[3] - val(fy, p)), p]; }).sort(function (u, v) { return u[0] - v[0]; });
      use = err.filter(function (q, k) { return k < 7 || q[0] < 2; }).map(function (q) { return q[1]; });
    }
    if (use.length < 0.6 * pts.length) return ref;
    var out = new Uint8ClampedArray(4 * n);
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      var p2 = [x, y], X2 = Math.max(0, Math.min(w - 1.001, x + val(fx, p2))), Y2 = Math.max(0, Math.min(h - 1.001, y + val(fy, p2)));
      var x1 = X2 | 0, y1 = Y2 | 0, u1 = X2 - x1, v1 = Y2 - y1, j1 = 4 * (y1 * w + x1), o1 = 4 * (y * w + x);
      for (var c3 = 0; c3 < 3; c3++) out[o1 + c3] = (ref[j1 + c3] * (1 - u1) + ref[j1 + 4 + c3] * u1) * (1 - v1) + (ref[j1 + 4 * w + c3] * (1 - u1) + ref[j1 + 4 * w + 4 + c3] * u1) * v1;
      out[o1 + 3] = 255;
    }
    return out;
  }

  function relight(cur, ref, mask, w, h, pxmm) {
    var B = Math.max(12, Math.round(30 * pxmm)), W = Math.ceil(w / B), Hh = Math.ceil(h / B), g = [], bad = 0, all = 0, x, y, c, i, j, k;
    for (y = 0; y < Hh; y++) for (x = 0; x < W; x++) {
      var q = [[], [], []], a = [], b = [];
      for (j = y * B + 2; j < Math.min(h - 2, (y + 1) * B); j += 2) for (i = x * B + 2; i < Math.min(w - 2, (x + 1) * B); i += 2) {
        k = j * w + i; if (!mask[k]) continue;
        var ca = 0, rb = 0;
        for (c = 0; c < 3; c++) {
          var u = 4 * k + c, v = u, cu = (cur[u] + cur[u + 4] + cur[u + 4 * w] + cur[u + 4 * w + 4]) / 4, rv = (ref[v] + ref[v + 4] + ref[v + 4 * w] + ref[v + 4 * w + 4]) / 4;
          ca += cu; rb += rv; q[c].push((cu + 4) / (rv + 4));
        }
        a.push(ca); b.push(rb);
      }
      if (a.length < 25) { g.push(null); continue; }
      var ma = 0, mb = 0, sa = 0, sb = 0, sab = 0, n = a.length;
      for (i = 0; i < n; i++) { ma += a[i]; mb += b[i]; } ma /= n; mb /= n;
      for (i = 0; i < n; i++) { sa += (a[i] - ma) * (a[i] - ma); sb += (b[i] - mb) * (b[i] - mb); sab += (a[i] - ma) * (b[i] - mb); }
      if (sb / n > 150) { all++; if (sab < 0.45 * Math.sqrt(sa * sb)) bad++; }
      g.push(q.map(median));
    }
    // Median mit den Nachbarn: ein Pfeil in einer Fläche verfälscht sie nicht
    var sm = g.map(function (t, o) {
      return [0, 1, 2].map(function (c) {
        var l = [], ox = o % W, oy = (o / W) | 0;
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) { var X = ox + dx, Y = oy + dy; if (X >= 0 && Y >= 0 && X < W && Y < Hh && g[Y * W + X]) l.push(g[Y * W + X][c]); }
        return l.length ? median(l) : 1;
      });
    });
    var out = new Uint8ClampedArray(ref.length);
    for (y = 0; y < h; y++) {
      var fy = Math.max(0, Math.min(Hh - 1, (y + 0.5) / B - 0.5)), y0 = fy | 0, y1 = Math.min(Hh - 1, y0 + 1), ty = fy - y0;
      for (x = 0; x < w; x++) {
        var fx = Math.max(0, Math.min(W - 1, (x + 0.5) / B - 0.5)), x0 = fx | 0, x1 = Math.min(W - 1, x0 + 1), tx = fx - x0, p = 4 * (y * w + x);
        for (c = 0; c < 3; c++) out[p + c] = ref[p + c] * ((sm[y0 * W + x0][c] * (1 - tx) + sm[y0 * W + x1][c] * tx) * (1 - ty) + (sm[y1 * W + x0][c] * (1 - tx) + sm[y1 * W + x1][c] * tx) * ty);
        out[p + 3] = 255;
      }
    }
    return { ref: out, covered: all ? bad / all : 1 };
  }

  // opts: thr, H (Bild -> mm). Rückgabe: {status:'none'|'shadow'|'hand'|'unsure'|'dart', tip}
  // Erst normal suchen. Ohne klaren Fund: Hand oder nur anderes Licht? Unter einer Hand verschwinden Drähte und Felder, bei anderem Licht bleiben sie sichtbar
  // Wie hell ist die Scheibe im Bild? (helle Felder, 0..255)
  function boardLight(img, w, h, Hm) {
    var b2i = invert(Hm), mm = mmScale(b2i), c = apply(b2i, 0, 0), q = [], R = 120 * mm;
    for (var y = Math.max(0, c.y - R | 0); y < Math.min(h, c.y + R); y += 5) for (var x = Math.max(0, c.x - R | 0); x < Math.min(w, c.x + R); x += 5) { var i = 4 * (y * w + x); q.push(Math.max(img[i], img[i + 1], img[i + 2])); }
    q.sort(function (a, b) { return a - b; }); return q[Math.floor(q.length * 0.9)] || 255;
  }
  // Dunkle Bilder auf Tageslicht-Helligkeit bringen; je stärker verstärkt wird, desto mehr glätten (Rauschen)
  function brighten(img, w, h, k) {
    var out = new Uint8ClampedArray(img.length), W4 = 4 * w, side = k > 1.5 ? (k > 2.2 ? 1 : 0.6) : 0, sum = 1 + 4 * side;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) for (var c = 0, i = 4 * (y * w + x); c < 4; c++, i++) {
      if (c === 3) { out[i] = 255; continue; }
      out[i] = side && x && y && x < w - 1 && y < h - 1 ? k * (img[i] + side * (img[i - 4] + img[i + 4] + img[i - W4] + img[i + W4])) / sum : k * img[i];
    }
    return out;
  }
  function daylight(cur, ref, w, h, Hm) {
    var q = boardLight(cur, w, h, Hm); if (q >= 120 || q < 12) return null;
    var k = Math.min(5, 145 / q); return { cur: brighten(cur, w, h, k), ref: brighten(ref, w, h, k), k: k };
  }
  function findDart(cur, ref, mask, w, h, opts) {
    var lit = opts && opts.H && !opts.lit ? daylight(cur, ref, w, h, opts.H) : null; if (lit) { cur = lit.cur; ref = lit.ref; }
    var used = { ref: ref }, r = seekDart(cur, ref, mask, w, h, opts, used), o = opts || {};
    return !o.H || o.quick || r.status === 'hand' || !r.cands ? r : aim(r, cur, used.ref, mask, w, h, o);
  }
  // Fundstelle mit dem gelernten Pfeilbild nachmessen. Passt es nicht (andere Pfeile), bleibt das bisherige Ergebnis.
  function aim(r, cur, ref, mask, w, h, o) {
    var F = barrelFinder(cur, ref, w, h, o.H, o.cam); if (!F) return r;
    var LEN = 146, z = F.mm / 1.7, PULL = 0.15;
    function free(t) { var k = 0; for (var d = 10; d <= 50; d += 10) { var X = Math.round(t.x + d * z * Math.cos(t.a)), Y = Math.round(t.y + d * z * Math.sin(t.a)); if (X < 0 || Y < 0 || X >= w || Y >= h || mask[Y * w + X]) k++; } return k >= 4; }
    var seeds = r.cands.slice(0, 5).map(function (c) { var a = F.pose(c[1], c[2], 0), b = F.pose(c[1] + c[3] * LEN, c[2] + c[4] * LEN, LEN); return { x: a.x, y: a.y, a: Math.atan2(b.y - a.y, b.x - a.x), off: PULL * Math.min(12, r.cands[0][0] - c[0]) }; });   // off: Rückstand in der bisherigen Suche
    // Zahlen und weißer Ring außen sind kontrastreich: Schon ein Pixel Versatz sieht dort wie ein Pfeil aus
    function ring(t) { var q = apply(o.H, t.x, t.y); if (Math.hypot(q.x, q.y) > 174) t.s -= 1.5; return t; }
    var l = F.near(seeds).filter(free).map(ring).sort(function (u, v) { return v.s - v.off - u.s + u.off; });
    if (!l.length || l[0].s < NOSE) l = l.concat(F.all(mask).filter(free).map(function (t) { t.off = 1; return ring(t); })).sort(function (u, v) { return v.s - v.off - u.s + u.off; });
    var B = l[0]; r.nose = B ? B.s : 0;
    if (!B || B.s < NOSE) return r;
    function field(t) { var q = fixRing(o.rings, apply(o.H, t.x, t.y)); return scoreAt(q.x, q.y).label; }
    var lab = field(B), alt = null;
    for (var dx = -8; dx <= 8; dx += 2) for (var dy = -8; dy <= 8; dy += 2) { var t = { x: B.x + dx * z, y: B.y + dy * z, a: B.a }; if (field(t) === lab) continue; t.s = F.at(t.x, t.y, t.a); if (!alt || t.s > alt.s) alt = t; }
    delete r.alt; delete r.margin;
    if (alt) { r.alt = apply(o.H, alt.x, alt.y); r.margin = B.s - alt.s; }
    r.base = r.score; r.status = 'dart'; r.score = Math.max(r.score, 11.5 + B.s - NOSE); r.lean = F.lean(B); r.tip = { x: B.x, y: B.y };
    var tb = apply(o.H, B.x, B.y); r.tail = F.pose(tb.x + r.lean[0] * LEN, tb.y + r.lean[1] * LEN, LEN);
    return r;
  }
  function seekDart(cur, ref, mask, w, h, opts, used) {
    var r = searchDart(cur, ref, mask, w, h, opts);
    if (r.status === 'dart' || r.status === 'changed' || r.status !== 'hand' && r.status !== 'unsure' && !r.wide) return r;
    var o = opts || {}, b2i = o.H ? invert(o.H) : null, c0 = b2i && apply(b2i, 0, 0), e0 = b2i && apply(b2i, 50, 0), px = b2i ? Math.hypot(e0.x - c0.x, e0.y - c0.y) / 50 : w / 700;
    var lit = relight(cur, ref, mask, w, h, px);
    r.covered = lit.covered;
    if (r.status === 'unsure' && lit.covered > 0.12) { r.status = 'hand'; return r; }   // verdeckt mehr als jeder Pfeil
    if (lit.covered > 0.06 || r.status !== 'hand' && !r.wide) return r;
    used.ref = lit.ref;
    var q = searchDart(cur, lit.ref, mask, w, h, opts); q.light = true; q.covered = lit.covered;
    return q;
  }
  function searchDart(cur, ref, mask, w, h, opts) {
    var o = opts || {}, thr = o.thr || 35, n = w * h, i, c, k;
    var b2i = o.H ? invert(o.H) : null, pose = b2i ? poseOf(b2i, w, h, o.cam) : null;
    var c0 = b2i ? apply(b2i, 0, 0) : null, e0 = b2i ? apply(b2i, 50, 0) : null, e1 = b2i ? apply(b2i, 0, 50) : null;
    var pxmm = b2i ? (Math.hypot(e0.x - c0.x, e0.y - c0.y) + Math.hypot(e1.x - c0.x, e1.y - c0.y)) / 100 : w / 700;
    // Hohe Auflösung: erst im halb so großen Bild suchen, dann nur die besten Lagen im scharfen Bild nachmessen
    if (b2i && pxmm > 1.4 && !o.seeds) {
      var hw = w >> 1, hh = h >> 1, hm = new Uint8Array(hw * hh), S2 = [2, 0, 0.5, 0, 2, 0.5, 0, 0, 1], H2 = [], hr, hc;
      for (i = 0; i < hm.length; i++) hm[i] = mask[2 * ((i / hw) | 0) * w + 2 * (i % hw)];
      for (hr = 0; hr < 3; hr++) for (hc = 0; hc < 3; hc++) H2.push(o.H[3 * hr] * S2[hc] + o.H[3 * hr + 1] * S2[3 + hc] + o.H[3 * hr + 2] * S2[6 + hc]);
      var o2 = {}, cm = o.cam || { cx: w / 2, cy: h / 2, w: w }; Object.keys(o).forEach(function (key) { o2[key] = o[key]; });
      o2.H = H2; o2.cam = { cx: (cm.cx - 0.5) / 2, cy: (cm.cy - 0.5) / 2, w: cm.w / 2 }; o2.minScore = -1e9; delete o2.probe; delete o2.weights;
      var half = searchDart(halve(cur, w, h), halve(ref, w, h), hm, hw, hh, o2);
      if (!half.cands) return half;
      o2 = {}; Object.keys(o).forEach(function (key) { o2[key] = o[key]; }); o2.seeds = half.cands;
      var fine = searchDart(cur, ref, mask, w, h, o2);
      fine.area = half.area; fine.wide = half.wide;
      return fine;
    }

    var sh = findShift(cur, ref, mask, w, h, pxmm > 1.4 ? 5 : 3), so = sh.y * w + sh.x;
    // Belichtung / Weißabgleich: mittleres Verhältnis je Farbkanal
    var gain = [1, 1, 1], cnt = 0;
    for (c = 0; c < 3; c++) {
      var q = [];
      for (i = 0; i < n; i += 13) if (mask[i] && i + so >= 0 && i + so < n && ref[4 * (i + so) + c] > 50) q.push(cur[4 * i + c] / ref[4 * (i + so) + c]);
      if (q.length > 50) { q.sort(function (a, b) { return a - b; }); gain[c] = q[q.length >> 1]; }
    }

    // 0 = gleich, 1 = Pfeil-Kandidat, 2 = nur dunkler (Schatten), 5 = nur heller
    var cls = new Uint8Array(n), strong = 0, soft = 0;
    for (var y = 5; y < h - 5; y++) for (var x = 5; x < w - 5; x++) {
      i = y * w + x;
      if (!mask[i]) continue;
      cnt++;
      var j = i + so, dmax = 0;
      for (c = 0; c < 3; c++) { var d0 = Math.abs(cur[4 * i + c] - ref[4 * j + c] * gain[c]); if (d0 > dmax) dmax = d0; }
      if (dmax <= thr) continue;
      // Kanten (Drähte, Feldgrenzen) dürfen um einen Pixel wandern; zugleich auf Schatten prüfen
      var same = false, shade = 0;
      for (var dy = -1; dy <= 1 && !same; dy++) for (var dx = -1; dx <= 1; dx++) {
        var jj = 4 * (j + dy * w + dx), dm = 0, lo = 9, hi = 0;
        for (c = 0; c < 3; c++) {
          var rv = ref[jj + c] * gain[c], cv = cur[4 * i + c], df = Math.abs(cv - rv), ra = (cv + 6) / (rv + 6);
          if (df > dm) dm = df; if (ra < lo) lo = ra; if (ra > hi) hi = ra;
        }
        if (dm <= thr * 0.8) { same = true; break; }
        if (lo > 0.36 && hi < 2.2 && hi - lo < 0.17 * (hi + lo) / 2 + 0.02 + 10 / (Math.min(ref[jj], ref[jj + 1], ref[jj + 2]) + 20)) shade = lo + hi > 2 ? 5 : 2;
      }
      if (same) continue;
      if (shade) { cls[i] = shade; soft++; } else { cls[i] = 1; strong++; }
    }
    var minA = Math.max(10, 45 * pxmm * pxmm);
    if (strong > (o.multi ? 0.25 : 0.09) * cnt) return { status: 'hand', strong: strong, soft: soft, wide: true };
    var wide = soft > 0.03 * cnt;   // auf einer großen Fläche anderes Licht
    if (strong < minA) return { status: soft > 3 * minA ? 'shadow' : 'none', strong: strong, soft: soft, wide: wide };

    // Einzelne Sprenkel (Rauschen, Schattenränder) entfernen, dann muss genug übrig bleiben
    var clean = new Uint8Array(n), kept = 0, pos = [];
    for (i = 0; i < n; i++) {
      if (cls[i] === 2 || cls[i] === 5) { clean[i] = cls[i]; continue; }
      if (cls[i] !== 1) continue;
      var nb = 0;
      for (var ay = -1; ay <= 1; ay++) for (var ax = -1; ax <= 1; ax++) if (cls[i + ay * w + ax] === 1) nb++;
      if (nb >= 5) { clean[i] = 1; kept++; pos.push(i); } else clean[i] = 2;
    }
    for (i = 0; i < n; i++) {
      if (!mask[i]) clean[i] = 4;
      else if (!clean[i]) { var jr = 4 * Math.max(0, Math.min(n - 1, i + so)); if (Math.max(ref[jr] * gain[0], ref[jr + 1] * gain[1], ref[jr + 2] * gain[2]) < 75) clean[i] = 3; }
    }
    var out = { strong: strong, soft: soft, area: kept, wide: wide };
    if (kept < minA) { out.status = soft > 3 * minA ? 'shadow' : 'none'; return out; }
    // großer Schatten auf der Scheibe und nur ein paar Sprenkel: kein Pfeil
    if (soft > 0.04 * cnt && kept < 0.0045 * cnt) { out.status = 'shadow'; return out; }
    if (o.quick) { out.status = 'changed'; return out; }   // nur fragen, wie viel sich verändert hat
    if (!pose) { out.status = 'unsure'; return out; }

    // Suchbereich: Scheibenkoordinaten der dichtesten Stelle, großzügig erweitert
    var CS = 16, gw = Math.ceil(w / CS), cells = {}, bc = -1, bn = 0;
    pos.forEach(function (q2) { var key = ((q2 / w / CS) | 0) * gw + (((q2 % w) / CS) | 0); cells[key] = (cells[key] || 0) + 1; if (cells[key] > bn) { bn = cells[key]; bc = key; } });
    var mid = apply(o.H, (bc % gw + 0.5) * CS, (((bc / gw) | 0) + 0.5) * CS);
    function val(x, y) { x = Math.round(x); y = Math.round(y); return x < 5 || y < 5 || x >= w - 5 || y >= h - 5 ? 4 : clean[y * w + x]; }
    // Veränderte Stellen ausgedünnt: je Kachel ein Punkt, damit der dünne Schaft so viel zählt wie der breite Flight
    var TS = Math.max(3, Math.round(6 * pxmm)), tiles = {}, SX = [], SY = [], SW = [], wsum = 0;
    pos.forEach(function (q2) { var X = q2 % w, Y = (q2 / w) | 0, key = ((Y / TS) | 0) * 4096 + ((X / TS) | 0), T = tiles[key] || (tiles[key] = [0, 0, 0]); T[0] += X; T[1] += Y; T[2]++; });
    var tl = Object.keys(tiles).map(function (key) { 
      var T = tiles[key], nb = 0; key = +key;
      for (var a5 = -2; a5 <= 2; a5++) for (var b5 = -2; b5 <= 2; b5++) if (tiles[key + a5 * 4096 + b5]) nb++;
      T[3] = nb; return T;   // viele Nachbarn = Fläche (Flight), wenige = dünne Linie (Schaft, Nadel)
    }).filter(function (T) { return T[2] >= 3; });
    tl.sort(function (a, b) { return b[2] - a[2]; }); tl = tl.slice(0, 140);
    var full = tl.length ? tl[0][2] : 1;
    tl.forEach(function (T) { var wt = Math.min(1, 3 * T[2] / full) / T[3]; SX.push(T[0] / T[2]); SY.push(T[1] / T[2]); SW.push(wt); wsum += wt; });
    // Anteil der veränderten Stellen, die der Pfeil erklärt
    // (multi: Es stecken womöglich mehrere Pfeile, dann zählt nur die Umgebung dieses Pfeils)
    function covered(p0, dx, dy, L) {
      var got = 0, all = 0, ux = dx / L, uy = dy / L, slim = 5 * pxmm, wide = 21 * pxmm, near = 32 * pxmm;
      for (var i2 = 0; i2 < SX.length; i2++) {
        var qx = SX[i2] - p0.x, qy = SY[i2] - p0.y, t = qx * ux + qy * uy, v = Math.abs(qy * ux - qx * uy);
        // Schaft: schmales Band. Flight: Umkreis um das hintere Stück der Achse
        var back = t < 0.76 * L ? 0.76 * L - t : t > L ? t - L : 0;
        if ((t > -2 && t < L && v < slim) || Math.hypot(back, v) < wide) { got += SW[i2]; all += SW[i2]; }
        else if (t > -near && t < L + near && v < near) all += SW[i2];
      }
      return got / (o.multi ? all || 1 : wsum);
    }
    // Farbabstand zum Vorher-Bild an einer Stelle (0..1), kleine Verschiebungen erlaubt
    var rawC = {};
    function raw(x, y) {
      x = Math.round(x); y = Math.round(y);
      if (x < 5 || y < 5 || x >= w - 5 || y >= h - 5) return 0;
      var i3 = y * w + x, m3 = rawC[i3]; if (m3 !== undefined) return m3;
      m3 = 255;
      for (var ry = -1; ry <= 1; ry++) for (var rx = -1; rx <= 1; rx++) {
        var j3 = 4 * (i3 + so + ry * w + rx), d3 = 0;
        for (var c3 = 0; c3 < 3; c3++) d3 = Math.max(d3, Math.abs(cur[4 * i3 + c3] - ref[j3 + c3] * gain[c3]));
        if (d3 < m3) m3 = d3;
      }
      return (rawC[i3] = Math.min(1, Math.max(0, m3 - 6) / 60));
    }
    // Wie gut passt ein Pfeil mit Spitze (x,y) mm und Neigung (lx,ly)? Merkmale F zählen, dann mit WEIGHTS gewichten.
    var LEN = 146, R1 = 9 * pxmm, WT = o.weights || WEIGHTS, F = new Float64Array(WEIGHTS.length);
    var HX = (bc % gw + 0.5) * CS, HY = (((bc / gw) | 0) + 0.5) * CS;
    var KIND = [3, 0, 1, 2, -1, 4];   // Klasse -> Spalte (unverändert, Farbe, Schatten, dunkler Grund, außerhalb, heller)
    function score(p0, x, y, lx, ly, ray) {
      var pe = pose(x + lx * LEN, y + ly * LEN, LEN), dx = pe.x - p0.x, dy = pe.y - p0.y, L = Math.hypot(dx, dy) || 1;
      // schnell aussortieren: der Pfeil muss an der dichtesten Stelle vorbeiführen
      var ht = Math.max(0, Math.min(1, ((HX - p0.x) * dx + (HY - p0.y) * dy) / (L * L)));
      if (Math.hypot(HX - p0.x - dx * ht, HY - p0.y - dy * ht) > 30 * pxmm + CS / 2) return -99;
      var nx = -dy / L, ny = dx / L, t, v, v1, v2, X, Y, kk;
      F.fill(0);
      for (var z = 3; z < 116; z += z < 26 ? 4 : 7) {
        t = z / LEN; X = p0.x + dx * t; Y = p0.y + dy * t;
        var zone = z < 26 ? 0 : z < 76 ? 5 : 10;                 // Nadel, Barrel, Schaft
        if (L * (0.76 - t) < 17 * pxmm) { F[15]++; continue; }   // vom Flight verdeckt
        v = val(X, Y); v1 = val(X + nx, Y + ny); v2 = val(X - nx, Y - ny);
        kk = KIND[v === 1 || v1 === 1 || v2 === 1 ? 1 : v === 2 || v1 === 2 || v2 === 2 ? 2 : v === 5 || v1 === 5 || v2 === 5 ? 5 : v];
        if (kk >= 0) F[zone + kk]++;
        if (z < 26) F[16] += Math.max(raw(X, Y), raw(X + nx, Y + ny), raw(X - nx, Y - ny));
        if (z > 8 && z < 100 && L * (0.76 - t) > 20 * pxmm) {
          v1 = val(X + nx * R1, Y + ny * R1); v2 = val(X - nx * R1, Y - ny * R1);
          F[17] += (v1 === 1) + (v2 === 1); F[18] += (v1 === 2) + (v2 === 2);
        }
      }
      for (t = 0.84; t < 1; t += 0.06) for (var k2 = -1; k2 <= 1; k2++) {
        kk = KIND[val(p0.x + dx * t + nx * k2 * R1, p0.y + dy * t + ny * k2 * R1)];
        if (kk >= 0) F[19 + kk]++;
      }
      // vor der Spitze darf der Schaft nicht weiterlaufen
      for (var e = 3; e <= 21; e += 3) {
        X = p0.x - dx / L * e * pxmm; Y = p0.y - dy / L * e * pxmm; v = val(X, Y);
        var nearF = e < 10 ? 0 : 3;
        if (v === 1) F[24 + nearF]++; else if (v === 2 || v === 5) F[25 + nearF]++;
        F[26 + nearF] += Math.max(raw(X, Y), raw(X + nx, Y + ny), raw(X - nx, Y - ny));
      }
      F[30] = covered(p0, dx, dy, L); F[31] = lx * lx + ly * ly; F[32] = Math.min(1, L / (90 * pxmm)); F[33] = ray || 0;
      var sc = 0; for (kk = 0; kk < F.length; kk++) sc += F[kk] * WT[kk];
      return sc;
    }
    // Schatten und Pfeil treffen sich genau an der Spitze: bester dünner Schattenstrahl ab (x,y)
    function shadowRay(p0, dx, dy, L) {
      var bestR = 0, r0 = pxmm;
      for (var a = 0; a < 96; a++) {
        var c4 = Math.cos(a * Math.PI / 48), s4 = Math.sin(a * Math.PI / 48), g = 0, m4 = 0;
        if ((c4 * dx + s4 * dy) / L > 0.93) continue;
        for (var d4 = 8; d4 <= 64; d4 += 4) {
          var X = p0.x + c4 * d4 * r0, Y = p0.y + s4 * d4 * r0, v = val(X, Y);
          if (v !== 2 && (val(X - 1.5 * s4, Y + 1.5 * c4) === 2 || val(X + 1.5 * s4, Y - 1.5 * c4) === 2)) v = 2;
          if (v === 3 || v === 4) continue;
          m4++; if (v === 2) { g++; if (val(X - s4 * R1, Y + c4 * R1) === 2 && val(X + s4 * R1, Y - c4 * R1) === 2) g -= 1; } else g -= 0.4;
        }
        // hinter der Spitze darf der Strahl nicht weiterlaufen
        if (m4 >= 5) { for (var b4 = 6; b4 <= 14; b4 += 4) if (val(p0.x - c4 * b4 * r0, p0.y - s4 * b4 * r0) === 2) g -= 2; bestR = Math.max(bestR, g / Math.max(m4, 8)); }
      }
      return bestR;
    }
    function total(p0, x, y, lx, ly) {
      var pe = pose(x + lx * LEN, y + ly * LEN, LEN), dx = pe.x - p0.x, dy = pe.y - p0.y;
      return score(p0, x, y, lx, ly, shadowRay(p0, dx, dy, Math.hypot(dx, dy) || 1));
    }
    var top = [], RT = 180, x0, y0, lx, ly, p0, v0;
    if (o.seeds) top = o.seeds.map(function (q3) { return q3.slice(); });
    else for (y0 = mid.y - RT; y0 <= mid.y + RT; y0 += 6) for (x0 = mid.x - RT; x0 <= mid.x + RT; x0 += 6) {
      if (x0 * x0 + y0 * y0 > 190 * 190) continue;
      p0 = pose(x0, y0, 0); var loc = -99, la = 0, lb = 0;
      for (lx = -0.3; lx <= 0.31; lx += 0.1) for (ly = -0.3; ly <= 0.31; ly += 0.1) {
        v0 = score(p0, x0, y0, lx, ly);
        if (v0 > loc) { loc = v0; la = lx; lb = ly; }
      }
      top.push([loc, x0, y0, la, lb]);
    }
    top = top.filter(function (q3) { return q3[0] > -99; });
    if (!top.length) { out.status = 'unsure'; return out; }
    top.sort(function (u, v) { return v[0] - u[0]; });
    top = top.slice(0, 150);
    top.forEach(function (c3) { c3[0] = total(pose(c3[1], c3[2], 0), c3[1], c3[2], c3[3], c3[4]); });
    top.sort(function (u, v) { return v[0] - u[0]; });
    var rough = o.probe ? top.slice() : null;
    // die besten, deutlich verschiedenen Lagen (mindestens 9 mm auseinander) genauer untersuchen
    var pick = [];
    for (k = 0; k < top.length && pick.length < 9; k++) if (pick.every(function (q3) { return Math.hypot(q3[1] - top[k][1], q3[2] - top[k][2]) >= 9; })) pick.push(top[k]);
    top = pick.map(function (c3) {
      [[3, 0.04], [1.5, 0.025], [0.7, 0.012]].forEach(function (st) {
        var b0 = c3.slice();
        for (var iy = -2; iy <= 2; iy++) for (var ix = -2; ix <= 2; ix++) {
          var xx = c3[1] + ix * st[0], yy = c3[2] + iy * st[0], pp = pose(xx, yy, 0);
          var sr = null;
          for (var ja = -2; ja <= 2; ja++) for (var jb = -2; jb <= 2; jb++) {
            if (sr === null) { var pq = pose(xx + c3[3] * LEN, yy + c3[4] * LEN, LEN); sr = shadowRay(pp, pq.x - pp.x, pq.y - pp.y, Math.hypot(pq.x - pp.x, pq.y - pp.y) || 1); }
            var vv = score(pp, xx, yy, c3[3] + ja * st[1], c3[4] + jb * st[1], sr);
            if (vv > b0[0]) b0 = [vv, xx, yy, c3[3] + ja * st[1], c3[4] + jb * st[1]];
          }
        }
        c3 = b0;
      });
      return c3;
    });
    top.sort(function (u, v) { return v[0] - u[0]; });
    if (o.probe) o.probe(top.concat(rough), function (x, y, lx, ly) { total(pose(x, y, 0), x, y, lx, ly); return Array.from(F); });
    out.cands = top;
    var B = top[0];
    // zweitbeste Lage in einem anderen Feld: kleiner Abstand = unsicher
    function field(q3) { var z = fixRing(o.rings, { x: q3[1], y: q3[2] }); return scoreAt(z.x, z.y).label; }
    var lab = field(B);
    for (k = 1; k < top.length; k++) if (field(top[k]) !== lab) { out.alt = { x: top[k][1], y: top[k][2] }; out.margin = B[0] - top[k][0]; break; }
    var pt = pose(B[1], B[2], 0), pl = pose(B[1] + B[3] * LEN, B[2] + B[4] * LEN, LEN);
    out.cover = covered(pt, pl.x - pt.x, pl.y - pt.y, Math.hypot(pl.x - pt.x, pl.y - pt.y) || 1);
    out.score = B[0]; out.lean = [B[3], B[4]];
    out.status = B[0] >= (o.minScore || 9.5) ? 'dart' : 'unsure';
    out.tip = pose(B[1], B[2], 0); out.tip.x += sh.x; out.tip.y += sh.y; out.tail = pose(B[1] + B[3] * LEN, B[2] + B[4] * LEN, LEN);
    return out;
  }

  // Wo liegen Triple- und Doppelring dieser Scheibe wirklich? Viele Scheiben und Objektive weichen 1 bis 2 mm von
  // den Normmaßen ab. Misst die farbige Fläche beider Ringe je Viertel. Rückgabe {t, d}: Abweichung in mm als
  // [Mittel, Anteil nach oben, Anteil nach rechts], oder null, wenn die Messung nicht eindeutig ist.
  function ringFit(data, w, h, Hm) {
    var inv = Hm && invert(Hm); if (!inv) return null;
    function mid(lo, hi, a0) {
      var v = [], best = 0, r, i, a, b;
      for (r = lo; r <= hi; r += 0.25) {
        var s = 0;
        for (var k = -2; k <= 2; k++) for (var e = -6; e <= 6; e += 2) {
          var sec = Math.round(a0 / 18) + k, m = polar(sec * 18 + e, r), p = apply(inv, m.x, m.y), x = Math.round(p.x), y = Math.round(p.y);
          if (x < 0 || y < 0 || x >= w || y >= h) return null;
          i = 4 * (y * w + x); s += Math.abs(sec % 2) ? Math.max(0, data[i + 1] - data[i]) : Math.max(0, data[i] - 1.9 * data[i + 1]);
        }
        v.push(s); if (s > best) { best = s; b = v.length - 1; }
      }
      if (best < 35 * 12) return null;
      for (a = b; a > 0 && v[a] > best / 2; a--);
      for (; b < v.length - 1 && v[b] > best / 2; b++);
      var wd = (b - a) / 4;
      return a > 0 && b < v.length - 1 && wd > 5 && wd < 10.5 ? lo + (a + b) / 8 : null;
    }
    function ring(lo, hi, norm) {
      var q = [0, 90, 180, 270].map(function (a0) { return mid(lo, hi, a0); });
      if (q.some(function (z) { return z === null || Math.abs(z - norm) > 3.5; })) return null;
      return [(q[0] + q[1] + q[2] + q[3]) / 4 - norm, (q[0] - q[2]) / 2, (q[1] - q[3]) / 2];
    }
    var t = ring(90, 116, 103), d = ring(153, 179, 166);
    return t && d ? { t: t, d: d } : null;
  }
  // Punkt so verschieben, dass die gemessenen Ringe auf den Normmaßen liegen
  function fixRing(fit, b) {
    var r = Math.hypot(b.x, b.y); if (!fit || r < R.bullOuter) return { x: b.x, y: b.y };
    var up = -b.y / r, rt = b.x / r;
    function off(f) { return f[0] + f[1] * up + f[2] * rt; }
    var t = off(fit.t), d = off(fit.d), rt3 = 103 + t, rd = 166 + d;
    var o = r < rt3 ? t * (r - R.bullOuter) / (rt3 - R.bullOuter) : r < rd ? t + (d - t) * (r - rt3) / (rd - rt3) : d;
    return { x: b.x * (r - o) / r, y: b.y * (r - o) / r };
  }

  // Welches von zwei Bildern zeigt eher die leere Scheibe? > 0: a, < 0: b, 0: kein nennenswerter Unterschied.
  // An veränderten Stellen passt die leere Scheibe zur üblichen Farbe des Feldes, ein Pfeil oder Schatten nicht.
  function emptier(a, b, w, h, Hm) {
    var bins = [0, 1, 2, 3].map(function () { return []; }), i, n = 0, sum = 0, all = 0;
    for (var y = 2; y < h - 2; y += 2) for (var x = 2; x < w - 2; x += 2) {
      var p = apply(Hm, x, y), r = Math.hypot(p.x, p.y); if (r > 167 || r < 30) continue;
      var an = (Math.atan2(p.x, -p.y) * 180 / Math.PI + 369) % 360, k = Math.floor(an / 18) % 2, s = an % 18;
      var rg = (r > 101 && r < 105) || r > 164; if (Math.min(s, 18 - s) * Math.PI / 180 * r < 4 || (!rg && (r > 95 && r < 111 || r > 158))) continue;   // Drähte auslassen
      all++; bins[k + (rg ? 2 : 0)].push(4 * (y * w + x));
    }
    function med(img, L, c) { var v = L.map(function (q) { return img[q + c]; }).sort(function (u, z) { return u - z; }); return v[v.length >> 1]; }
    bins.forEach(function (L) {
      if (L.length < 20) return;
      var A = [0, 1, 2].map(function (c) { return med(a, L, c); }), B = [0, 1, 2].map(function (c) { return med(b, L, c); });
      L.forEach(function (q) {
        var da = 0, db = 0, df = 0;
        for (var c = 0; c < 3; c++) { var u = a[q + c] - A[c], z = b[q + c] - B[c]; da = Math.max(da, Math.abs(u)); db = Math.max(db, Math.abs(z)); df = Math.max(df, Math.abs(u - z)); }
        if (df > 45) { n++; sum += db - da; }
      });
    });
    return n < 0.0015 * all ? 0 : sum / n;
  }

  // Pfeil mit bekannter Lage {x, y, lean} aus der Suchmaske nehmen, damit der nächste gesucht werden kann
  function hideDart(mask, w, h, Hm, cam, d) {
    var pose = poseOf(invert(Hm), w, h, cam); if (!pose || !d.lean) return;
    var LEN = 146, a = pose(d.x, d.y, 0), b = pose(d.x + d.lean[0] * LEN, d.y + d.lean[1] * LEN, LEN);
    var q = pose(d.x + 50, d.y, 0), q2 = pose(d.x, d.y + 50, 0), mm = (Math.hypot(q.x - a.x, q.y - a.y) + Math.hypot(q2.x - a.x, q2.y - a.y)) / 100;
    var dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1, R = 27 * mm, slim = 7 * mm;
    var x0 = Math.max(0, Math.floor(Math.min(a.x, b.x) - R)), x1 = Math.min(w - 1, Math.ceil(Math.max(a.x, b.x) + R));
    var y0 = Math.max(0, Math.floor(Math.min(a.y, b.y) - R)), y1 = Math.min(h - 1, Math.ceil(Math.max(a.y, b.y) + R));
    for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
      var px = x - a.x, py = y - a.y, t = (px * dx + py * dy) / L, v = Math.abs(py * dx - px * dy) / L;
      var back = t < 0.72 * L ? 0.72 * L - t : t > L ? t - L : 0;
      if ((t > -7 * mm && t < L && v < slim) || Math.hypot(back, v) < R) mask[y * w + x] = 0;
    }
  }

  // Alle Pfeile finden, die gegenüber der leeren Scheibe dazugekommen sind.
  // known: schon gezählte Pfeile mit Lage {x, y, lean}, werden übersprungen. Rückgabe: Schrittfunktion,
  // jeder Aufruf liefert den nächsten Pfeil {x, y, lean, r} oder null. So kann die App zwischendurch zeichnen.
  // Ziele und Funde paaren, das nächste Paar zuerst. Rückgabe: je Ziel der Fund oder null
  function pairUp(goals, found) {
    var out = goals.map(function () { return null; }), left = found.slice(), bi, bj, bv;
    while (left.length) {
      bv = Infinity;
      goals.forEach(function (g, i) { if (!out[i]) left.forEach(function (f, j) { var v = Math.hypot(f.x - g.x, f.y - g.y); if (v < bv) { bv = v; bi = i; bj = j; } }); });
      if (bv === Infinity) break;
      out[bi] = left.splice(bj, 1)[0];
    }
    return out;
  }
  function dartScanner(cur, empty, mask, w, h, opts, known) {
    var m = new Uint8Array(mask), o = {}, first = 0;
    if (opts.H) {
      var lit = daylight(cur, empty, w, h, opts.H); if (lit) { cur = lit.cur; empty = lit.ref; }
      empty = settle(cur, empty, w, h, opts.H); o.lit = true;
    }
    Object.keys(opts).forEach(function (k) { o[k] = opts[k]; }); o.multi = true; o.lit = !!opts.H;
    (known || []).forEach(function (d) { hideDart(m, w, h, o.H, o.cam, d); });
    function next() {
      var r = findDart(cur, empty, m, w, h, o); next.last = r;
      if (r.status !== 'dart' || r.area < 0.05 * first) return null;
      first = Math.max(first, r.area);
      var b = apply(o.H, r.tip.x, r.tip.y), d = { x: b.x, y: b.y, lean: r.lean, r: r };
      hideDart(m, w, h, o.H, o.cam, d);
      return d;
    }
    return next;
  }

  // Kam zusammen mit Pfeil d (Lage {x, y, lean}, Fläche area) noch ein zweiter? Rückgabe wie findDart oder null.
  // Streng, damit Reste vom ersten Pfeil oder sein Schatten nicht als Wurf zählen.
  function secondDart(cur, ref, mask, w, h, opts, d, area) {
    var m = new Uint8Array(mask), o = {}, r;
    Object.keys(opts).forEach(function (k) { o[k] = opts[k]; });
    o.multi = true; o.quick = true; hideDart(m, w, h, o.H, o.cam, d);
    r = findDart(cur, ref, m, w, h, o); if (r.status !== 'changed' || r.area < 0.2 * area) return null;
    o.quick = false; r = findDart(cur, ref, m, w, h, o);
    return r.status === 'dart' && ((r.base == null ? r.score : r.base) >= 11.5 || r.nose >= 4.2) ? r : null;
  }

  // Bild so umrechnen, als wäre es mit einer anderen Einmessung aufgenommen (Kamera leicht verrutscht)
  function warpImage(src, sw, sh, Hsrc, w, h, Hdst) {
    var inv = invert(Hsrc), M = [], r, c, k, out = new Uint8ClampedArray(w * h * 4);
    for (r = 0; r < 3; r++) for (c = 0; c < 3; c++) { var v = 0; for (k = 0; k < 3; k++) v += inv[3 * r + k] * Hdst[3 * k + c]; M.push(v); }
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var z = M[6] * x + M[7] * y + M[8], X = Math.max(0, Math.min(sw - 1.001, (M[0] * x + M[1] * y + M[2]) / z)), Y = Math.max(0, Math.min(sh - 1.001, (M[3] * x + M[4] * y + M[5]) / z));
      var ix = X | 0, iy = Y | 0, fx = X - ix, fy = Y - iy, i = 4 * (iy * sw + ix), j = 4 * (y * w + x);
      for (c = 0; c < 3; c++) out[j + c] = (src[i + c] * (1 - fx) + src[i + 4 + c] * fx) * (1 - fy) + (src[i + 4 * sw + c] * (1 - fx) + src[i + 4 * sw + 4 + c] * fx) * fy;
      out[j + 3] = 255;
    }
    return out;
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

  // ----- Steht die Kamera noch? -----
  // Feine Struktur (Drähte, Zahlen) rund um die Scheibe, örtlich normiert: Helligkeit, Farbstich und Schatten fallen heraus
  function boardSig(gray, w, h, pts) {
    var cx = 0, cy = 0, r = 0, i, x, y;
    for (i = 0; i < 4; i++) { cx += pts[i].x / 4; cy += pts[i].y / 4; }
    for (i = 0; i < 4; i++) r = Math.max(r, Math.hypot(pts[i].x - cx, pts[i].y - cy));
    r *= 1.25;
    var x0 = Math.max(0, Math.floor(cx - r)), y0 = Math.max(0, Math.floor(cy - r)), x1 = Math.min(w, Math.ceil(cx + r)), y1 = Math.min(h, Math.ceil(cy + r));
    var W = x1 - x0, Hh = y1 - y0, R = 5, S = W + 1; if (W < 40 || Hh < 40) return null;
    var a = new Float64Array(S * (Hh + 1)), q = new Float64Array(S * (Hh + 1)), out = new Float32Array(W * Hh);
    for (y = 0; y < Hh; y++) for (x = 0, i = 0; x < W; x++) {
      var v = gray[(y + y0) * w + x + x0], o = (y + 1) * S + x + 1;
      a[o] = v + a[o - 1] + a[o - S] - a[o - S - 1]; q[o] = v * v + q[o - 1] + q[o - S] - q[o - S - 1];
    }
    for (y = 0; y < Hh; y++) for (x = 0; x < W; x++) {
      var l = Math.max(0, x - R), t = Math.max(0, y - R), rr = Math.min(W, x + R + 1), b = Math.min(Hh, y + R + 1), n = (rr - l) * (b - t);
      var m = (a[b * S + rr] - a[t * S + rr] - a[b * S + l] + a[t * S + l]) / n, s2 = (q[b * S + rr] - q[t * S + rr] - q[b * S + l] + q[t * S + l]) / n - m * m;
      out[y * W + x] = (gray[(y + y0) * w + x + x0] - m) / (Math.sqrt(Math.max(0, s2)) + 3);
    }
    return { d: out, w: W, h: Hh, x: x0, y: y0, cx: cx, cy: cy, pts: pts };
  }
  // Verschiebung des neuen Bildes gegen die gemerkte Struktur. fit: 0..1, wie ähnlich die Bilder an dieser Stelle sind
  function boardShift(ref, gray, w, h) {
    var c = boardSig(gray, w, h, ref.pts), M = 12, best = { fit: -1, dx: 0, dy: 0 }, W = ref.w, dx, dy, x, y;
    for (dy = -M; dy <= M; dy++) for (dx = -M; dx <= M; dx++) {
      var ab = 0, aa = 0, bb = 0;
      for (y = M; y < ref.h - M; y += 3) for (x = M + y % 2; x < W - M; x += 3) {
        var p = ref.d[y * W + x], q = c.d[(y + dy) * W + x + dx]; ab += p * q; aa += p * p; bb += q * q;
      }
      var f = ab / Math.sqrt(aa * bb + 1e-9); if (f > best.fit) best = { fit: f, dx: dx, dy: dy };
    }
    return best;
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
    buildMask: buildMask, tiles: tiles, tileChange: tileChange, boardSig: boardSig, boardShift: boardShift, findBoard: findBoard, boardFit: boardFit, alignBoard: alignBoard, classifyRG: classifyRG, motionCount: motionCount, detectDart: detectDart, findDart: findDart, ringFit: ringFit, fixRing: fixRing, emptier: emptier, dartScanner: dartScanner, pairUp: pairUp, secondDart: secondDart, warpImage: warpImage, settle: settle, boardLight: boardLight, barrelFinder: barrelFinder, setBarrel: setBarrel, fineBoard: fineBoard, dartMask: dartMask, viewAngle: viewAngle, poseOf: poseOf
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DartCore = api;
})(typeof self !== 'undefined' ? self : this);
