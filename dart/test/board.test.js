const assert = require('assert');
const C = require('../core.js');

const W = 640, H = 360;
function boardColor(x, y) {
  const r = Math.hypot(x, y);
  if (r > 200) return [120, 118, 125];           // Wand/Umgebung
  if (r > 170) return [28, 28, 30];              // schwarzer Rand
  if (r <= C.R.bullInner) return [200, 30, 40];
  if (r <= C.R.bullOuter) return [20, 140, 60];
  let ang = Math.atan2(x, -y) * 180 / Math.PI; if (ang < 0) ang += 360;
  const k = Math.floor(((ang + 9) % 360) / 18);
  const red = k % 2 === 0;                       // 20 = schwarz -> roter Doppel/Triple
  if ((r >= C.R.tripleIn && r <= C.R.tripleOut) || r >= C.R.doubleIn) return red ? [200, 30, 40] : [20, 140, 60];
  return red ? [35, 35, 35] : [225, 212, 180];
}

// Lochkamera: Scheibe in der Ebene z=0, um tilt° geneigt, Abstand D mm, Brennweite f (Pixel)
function camera(tiltDeg, D, f, shiftX) {
  const t = tiltDeg * Math.PI / 180;
  return (x, y) => {
    const Yc = y * Math.cos(t), Zc = y * Math.sin(t) + D;
    return { x: W / 2 + (shiftX || 0) + f * x / Zc, y: H / 2 + f * Yc / Zc };
  };
}
function render(proj, rotDeg, light) {
  const probe = C.calTargets();
  const b2i = C.homography(probe, probe.map(p => proj(p.x, p.y))), i2b = C.invert(b2i);
  const data = new Uint8ClampedArray(W * H * 4);
  const rot = -rotDeg * Math.PI / 180, cs = Math.cos(rot), sn = Math.sin(rot);
  let seed = 7;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = C.apply(i2b, x, y);
    const q = { x: p.x * cs - p.y * sn, y: p.x * sn + p.y * cs };
    const c = boardColor(q.x, q.y), o = 4 * (y * W + x);
    for (let k = 0; k < 3; k++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; data[o + k] = c[k] * light + ((seed >> 16) % 13) - 6; }
    data[o + 3] = 255;
  }
  const truth = C.CAL_ANGLES.map(a => { const q = C.polar(a + rotDeg, 170); return C.apply(b2i, q.x, q.y); });
  return { data, truth, b2i };
}

const cases = [
  ['gerade 25°',   camera(25, 750, 700), 0, 1.0],
  ['dunkel',       camera(25, 750, 700), 0, 0.55],
  ['gedreht +10°', camera(25, 750, 700), 10, 1.0],
  ['gedreht -12°', camera(25, 750, 700), -12, 1.0],
  ['schräg 45°',   camera(45, 700, 650), 0, 1.0],
  ['von unten',    camera(-30, 750, 700), 0, 1.0],
  ['nah, Seite',   camera(20, 650, 650, 60), 5, 1.0],
];
for (const [name, proj, rot, light] of cases) {
  const img = render(proj, rot, light);
  const t0 = Date.now(), r = C.findBoard(img.data, W, H), ms = Date.now() - t0;
  if (!r.ok) { console.log(name.padEnd(14), 'FEHLER:', r.reason); process.exitCode = 1; continue; }
  const errs = r.points.map((p, i) => Math.hypot(p.x - img.truth[i].x, p.y - img.truth[i].y));
  const H2 = C.calibrate(r.points); let ok = 0, tot = 0;
  for (let i = 0; i < 600; i++) {
    const a = Math.random() * 360, rad = 20 + Math.random() * 145;
    const want = C.scoreAt(C.polar(a, rad).x, C.polar(a, rad).y);
    const cp = C.polar(a + rot, rad), ip = C.apply(img.b2i, cp.x, cp.y), phys = C.apply(H2, ip.x, ip.y);
    tot++; if (want.label === C.scoreAt(phys.x, phys.y).label) ok++;
  }
  console.log(name.padEnd(14), 'max. Punktfehler', errs.reduce((m, v) => Math.max(m, v), 0).toFixed(1) + 'px', '| Wertung richtig', (100 * ok / tot).toFixed(0) + '%', '|', ms + 'ms');
  if (Math.max(...errs) > 12) { console.log('  -> zu ungenau'); process.exitCode = 1; }
}

// --- Kamera nach dem Einmessen bewegt ---
{
  const base = render(camera(25, 750, 700), 0, 1), f = C.findBoard(base.data, W, H);
  const s0 = C.boardFit(base.data, W, H, f.points);
  const shifted = (dx, dy) => { const cam = camera(25, 750, 700, 0); return render((x, y) => { const q = cam(x, y); return { x: q.x + dx, y: q.y + dy }; }, 0, 1); };
  const ratio = im => C.boardFit(im.data, W, H, f.points) / s0;
  assert(ratio(base) > 0.99, 'unverändert = volle Passung');
  assert(ratio(shifted(2, 0)) >= 0.85, '2 px Verschiebung ist noch ok');
  assert(ratio(shifted(4, 2)) < 0.85, 'ab ca. 4 px wird die Bewegung erkannt');
  assert(ratio(shifted(10, 5)) < 0.5, 'größere Verschiebung klar erkannt');
  for (const [dx, dy] of [[6, 3], [10, 5], [20, 10], [-15, 8]]) {
    const im = shifted(dx, dy), a = C.alignBoard(im.data, W, H, f.points);
    const err = Math.max(...a.points.map((p, i) => Math.hypot(p.x - im.truth[i].x, p.y - im.truth[i].y)));
    assert(err < 5 && a.score / s0 > 0.9, `Nachführen bei ${dx},${dy}: Fehler ${err.toFixed(1)}px`);
  }
  // Hand über der Scheibe: Passung sinkt, aber das Raster bleibt, wo es ist
  const hand = base.data.slice(); for (let y = 100; y < 260; y++) for (let x = 200; x < 360; x++) { const o = 4 * (y * W + x); hand[o] = 190; hand[o + 1] = 150; hand[o + 2] = 130; }
  const ah = C.alignBoard(hand, W, H, f.points);
  assert(Math.max(...ah.points.map((p, i) => Math.hypot(p.x - f.points[i].x, p.y - f.points[i].y))) < 3, 'Hand: Raster bleibt stehen');
  // Handy ganz von der Scheibe weggedreht: nur Wand im Bild
  const wall = base.data.slice(); for (let i = 0; i < wall.length; i += 4) { const n = (i * 2654435761 >>> 0) % 17; wall[i] = 214 + n; wall[i + 1] = 206 + n; wall[i + 2] = 190 + n; }
  const aw = C.alignBoard(wall, W, H, f.points), rw = C.boardFit(wall, W, H, f.points) / s0;
  if (process.env.DBG) console.log('Wand: Passung', rw.toFixed(2), 'Raster bewegt', Math.max(...aw.points.map((p, i) => Math.hypot(p.x - f.points[i].x, p.y - f.points[i].y))).toFixed(1), 'Nachführ-Passung', (aw.score / s0).toFixed(2));
  if (process.env.DBG) console.log('Hand: Passung', (C.boardFit(hand, W, H, f.points) / s0).toFixed(2));
  // app.js warnt, wenn das Raster stehen bleibt und die Passung unter 40 % fällt: Wand ja, Hand nein
  assert(rw < 0.4, 'Wand: Passung unter 40 %');
  assert(C.boardFit(hand, W, H, f.points) / s0 > 0.4, 'Hand: Passung über 40 %, keine Warnung');
  // Bildvergleich: Licht, Farbstich, Schatten und Hand sind keine Bewegung, echtes Verrutschen wird gemessen
  const gray = d => { const g = new Uint8Array(d.length / 4); for (let i = 0; i < g.length; i++) g[i] = (d[4 * i] * 77 + d[4 * i + 1] * 150 + d[4 * i + 2] * 29) >> 8; return g; };
  const tint = (R, G, B, from) => { const d = base.data.slice(); for (let i = 0; i < d.length; i += 4) if ((i / 4) % W >= (from || 0)) { d[i] = Math.min(255, d[i] * R); d[i + 1] = Math.min(255, d[i + 1] * G); d[i + 2] = Math.min(255, d[i + 2] * B); } return d; };
  const sig = C.boardSig(gray(base.data), W, H, f.points), mv = d => C.boardShift(sig, gray(d), W, H);
  for (const [n, d] of [['dunkel', tint(.4, .4, .4)], ['hell', tint(1.3, 1.3, 1.3)], ['warm', tint(1.2, 1, .7)], ['Schatten', tint(.5, .5, .55, W / 2)], ['Hand', hand]]) {
    const m = mv(d); assert(m.fit > 0.35 && m.dx === 0 && m.dy === 0, n + ': keine Bewegung ' + JSON.stringify(m));
  }
  for (const [dx, dy] of [[3, 0], [4, 2], [-9, 6]]) { const m = mv(shifted(dx, dy).data); assert(m.fit > 0.35 && Math.hypot(m.dx - dx, m.dy - dy) < 1.5, 'verrutscht ' + dx + ',' + dy + ' ' + JSON.stringify(m)); }
  assert(mv(wall).fit < 0.35, 'Wand: keine Scheibe');
  console.log('Kamerabewegung: Erkennung und Nachführen ok');
}
