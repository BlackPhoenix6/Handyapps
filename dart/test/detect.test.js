// Prüfstand: gerenderte Scheibe mit 3D-Pfeil, Schlagschatten, Wackeln und Lichtwechsel
const assert = require('assert');
const C = require('../core.js');
const W = 960, H = 540;
let seed = 11;
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;

function boardColor(x, y) {
  const r = Math.hypot(x, y);
  if (r > 226) return [120, 118, 125];
  if (r > 170) return [28, 28, 30];
  if (r <= C.R.bullInner) return [200, 30, 40];
  if (r <= C.R.bullOuter) return [20, 140, 60];
  let a = Math.atan2(x, -y) * 180 / Math.PI; if (a < 0) a += 360;
  const m = (a + 9) % 18, k = Math.floor(((a + 9) % 360) / 18);
  if (Math.min(m, 18 - m) * Math.PI / 180 * r < 0.8 || [99, 107, 162].some(q => Math.abs(r - q) < 0.8)) return [150, 150, 150];
  const e = k % 2 === 0;
  if ((r >= C.R.tripleIn && r <= C.R.tripleOut) || r >= C.R.doubleIn) return e ? [200, 30, 40] : [20, 140, 60];
  return e ? [35, 35, 35] : [225, 212, 180];
}
// Kamera um yaw (seitlich) und pitch (oben/unten) um die Scheibe gedreht; z zeigt aus der Scheibe zur Kamera
function camera(yaw, pitch, D, f) {
  const a = yaw * Math.PI / 180, b = pitch * Math.PI / 180;
  return (x, y, z) => {
    z = -(z || 0);
    const X = x * Math.cos(a) + z * Math.sin(a), Z1 = -x * Math.sin(a) + z * Math.cos(a);
    const Y = y * Math.cos(b) - Z1 * Math.sin(b), Z = y * Math.sin(b) + Z1 * Math.cos(b) + D;
    return { x: W / 2 + f * X / Z, y: H / 2 + f * Y / Z };
  };
}
const FLIGHTS = [[235, 235, 240], [30, 60, 190], [25, 25, 28], [215, 40, 40], [240, 200, 30]];
function makeDart(x, y) {
  return { x, y, lx: (rnd() - .5) * .5, ly: (rnd() - .5) * .5, f: FLIGHTS[Math.floor(rnd() * 5)], barrel: rnd() < .5 ? [140, 140, 145] : [45, 45, 48], roll: rnd() * 1.5 };
}
const at = (d, z) => [d.x + d.lx * z, d.y + d.ly * z, z];
function inQuad(p, q) { let s = 0; for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4], c = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x); if (Math.abs(c) < 1e-9) continue; if (s && Math.sign(c) !== s) return false; s = Math.sign(c); } return true; }
function shapes(d, pr, light) {
  const P = z => { const q = at(d, z); return light ? pr(q[0] + light[0] * z, q[1] + light[1] * z, 0) : pr(q[0], q[1], z); };
  const PX = (z, ox, oy) => { const q = at(d, z); return light ? pr(q[0] + ox + light[0] * z, q[1] + oy + light[1] * z, 0) : pr(q[0] + ox, q[1] + oy, z); };
  const segs = [[0, 26, 1.1, [165, 165, 170]], [26, 76, 3.3, d.barrel], [76, 112, 2.2, [40, 40, 45]]];
  const quads = [0, Math.PI / 2].map(o => { const c = Math.cos(d.roll + o) * 18, s = Math.sin(d.roll + o) * 18; return [PX(108, c * .5, s * .5), PX(120, c, s), PX(146, c, s), PX(146, -c, -s), PX(120, -c, -s), PX(108, -c * .5, -s * .5)]; });
  return { segs: segs.map(s => [P(s[0]), P(s[1]), s[2], s[3]]), quads };
}
function cover(sh, x, y, scale) {
  for (const q of sh.quads) if (inQuad({ x, y }, [q[1], q[2], q[3], q[4]]) || inQuad({ x, y }, [q[0], q[1], q[4], q[5]])) return 'f';
  for (const s of sh.segs) {
    const dx = s[1].x - s[0].x, dy = s[1].y - s[0].y, l = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - s[0].x) * dx + (y - s[0].y) * dy) / l));
    if (Math.hypot(x - s[0].x - t * dx, y - s[0].y - t * dy) < Math.max(.6, s[2] * scale)) return s[3];
  }
  return null;
}
function render(cam, darts, o) {
  o = Object.assign({ light: [.6, .5], shade: .55, gain: [1, 1, 1], jx: 0, jy: 0, blob: null }, o);
  const pts = C.calTargets(), i2b = C.homography(pts.map(p => cam(p.x, p.y, 0)), pts);
  const c0 = cam(0, 0, 0), c1 = cam(50, 0, 0), c2 = cam(0, 50, 0), scale = (Math.hypot(c1.x - c0.x, c1.y - c0.y) + Math.hypot(c2.x - c0.x, c2.y - c0.y)) / 100;
  const S = darts.map(d => ({ d, body: shapes(d, cam), sh: shapes(d, cam, o.light) }));
  const boxes = S.map(s => [s.body, s.sh].map(q => { const a = q.segs.flatMap(z => [z[0], z[1]]).concat(q.quads.flat()); return [Math.min(...a.map(p => p.x)) - 5, Math.max(...a.map(p => p.x)) + 5, Math.min(...a.map(p => p.y)) - 5, Math.max(...a.map(p => p.y)) + 5]; }));
  const inB = (b, x, y) => x > b[0] && x < b[1] && y > b[2] && y < b[3];
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const px = x + o.jx, py = y + o.jy, b = C.apply(i2b, px, py);
    let c = boardColor(b.x, b.y), m = 1, body = null;
    S.forEach((s, k) => { if (!body && inB(boxes[k][0], px, py)) { const r = cover(s.body, px, py, scale); if (r) body = r === 'f' ? s.d.f : r; } });
    if (body) c = body;
    else if (S.some((s, k) => inB(boxes[k][1], px, py) && cover(s.sh, px, py, scale))) m = o.shade;
    if (o.blob) { const r = Math.hypot(b.x - o.blob[0], b.y - o.blob[1]); m *= 1 - o.blob[3] * Math.max(0, Math.min(1, (o.blob[2] - r) / 12)); }
    const q = 4 * (y * W + x);
    for (let k = 0; k < 3; k++) out[q + k] = c[k] * m * o.gain[k] + (rnd() - .5) * 14;
    out[q + 3] = 255;
  }
  return o.blur ? soften(out) : out;
}
// leichte Unschärfe wie bei einer Handykamera
function soften(a) {
  const b = new Uint8ClampedArray(a);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) for (let k = 0; k < 3; k++) { const i = 4 * (y * W + x) + k; b[i] = (4 * a[i] + 2 * (a[i - 4] + a[i + 4] + a[i - 4 * W] + a[i + 4 * W]) + a[i - 4 - 4 * W] + a[i + 4 - 4 * W] + a[i - 4 + 4 * W] + a[i + 4 + 4 * W]) / 16; }
  return b;
}
const gray = a => { const g = new Uint8Array(W * H); for (let i = 0; i < g.length; i++) g[i] = (a[4 * i] * 77 + a[4 * i + 1] * 150 + a[4 * i + 2] * 29) >> 8; return g; };

const cams = [['rechts 35°', camera(35, 0, 900, 1000)], ['links 30°, oben 15°', camera(-30, 15, 900, 1000)], ['unten 30°', camera(0, -30, 900, 1000)], ['fast frontal', camera(8, 5, 900, 1000)]];
// Feineinmessung: um einige Pixel verschobene Punkte müssen auf unter 0,5 mm genau zurückfinden
for (const [name, cam] of cams) {
  const img = render(cam, [makeDart(40, -60)], { light: [.5, .4] }), off = [[4, -3], [-3, 4], [3, 3], [-4, -2]];
  const f = C.fineBoard(img, W, H, C.calTargets().map((p, i) => { const q = cam(p.x, p.y, 0); return { x: q.x + off[i][0], y: q.y + off[i][1] }; }));
  assert(f.ok, 'Feineinmessung ' + name);
  const HH = C.calibrate(f.points); let worst = 0;
  for (let a = 0; a < 360; a += 30) { const o = C.polar(a, 103), p = cam(o.x, o.y, 0), z = C.apply(HH, p.x, p.y); worst = Math.max(worst, Math.hypot(z.x - o.x, z.y - o.y)); }
  console.log('Feineinmessung', name, worst.toFixed(2) + ' mm'); assert(worst < 0.5, 'Feineinmessung zu ungenau');
}
const N = +process.env.N || 14;
let all = 0, okNew = 0, okOld = 0, falseNew = 0, falseOld = 0, quiet = 0, ms = 0;
const only = process.env.CAM;   // CAM=0..3 prüft nur eine Kameraposition
for (const [name, cam] of cams.filter((c, i) => only == null || i === +only)) {
  if (only != null) seed = 100 + +only;
  const pts = C.calTargets(), HH = C.calibrate(pts.map(p => cam(p.x, p.y, 0))), mask = C.buildMask(HH, W, H, 1, 200), dmask = C.dartMask(HH, W, H);
  console.log('Blickwinkel', C.viewAngle(HH, W, H).toFixed(0) + '°');
  const errs = []; let ok = 0, old = 0;
  for (let i = 0; i < N; i++) {
    const L = [(rnd() - .5) * 1.8, .2 + rnd() * .8], prev = Array.from({ length: i % 3 }, () => { const r = 150 * Math.sqrt(rnd()), a = rnd() * 6.3; return makeDart(r * Math.cos(a), r * Math.sin(a)); });
    const r = 165 * Math.sqrt(rnd()), a = rnd() * 6.3, d = makeDart(r * Math.cos(a), r * Math.sin(a)), g = .92 + rnd() * .16;
    const ref = render(cam, prev, { light: L }), cur = render(cam, prev.concat(d), { light: L, gain: [g, g, g * (.97 + rnd() * .06)], jx: (rnd() - .5) * 3, jy: (rnd() - .5) * 3, shade: .45 + rnd() * .3 });
    const t0 = Date.now(), q = C.findDart(cur, ref, dmask, W, H, { H: HH }); ms += Date.now() - t0;
    const o = C.detectDart(gray(cur), gray(ref), mask, W, H, { maxTotal: 13500 });
    const mm = z => { if (z.status !== 'dart') return 999; const b = C.apply(HH, z.tip.x, z.tip.y); return Math.hypot(b.x - d.x, b.y - d.y); };
    const e = mm(q), eo = mm(o);
    errs.push(e); if (e < 6) ok++; if (eo < 6) old++;
    if (process.env.DBG && e >= 6) console.log(name, i, q.status, e.toFixed(0), JSON.stringify(q), 'soll', cam(d.x, d.y, 0), [d.lx, d.ly], 'flight', d.f, d.barrel);
  }
  errs.sort((x, y) => x - y);
  console.log(name.padEnd(20), 'neu', ok + '/' + N, ' alt', old + '/' + N, ' Median-Fehler', errs[N >> 1].toFixed(1), 'mm');
  all += N; okNew += ok; okOld += old;
  // Kein neuer Pfeil: wandernde Schatten, Schatten von vorhandenen Pfeilen, Licht, Wackeln
  for (let i = 0; i < (+process.env.FA || 6); i++) {
    const prev = i % 2 ? [makeDart(40, -60)] : [], L = [.5, .4], ref = render(cam, prev, { light: L });
    const cur = render(cam, prev, { light: i % 6 > 3 ? [.9, .1] : L, jx: 1.4, jy: -1, gain: [1.08, 1.05, 1.02], blob: [rnd() * 120 - 60, rnd() * 120 - 60, 30 + (i % 6) * 18, .25 + rnd() * .25] });
    const q = C.findDart(cur, ref, dmask, W, H, { H: HH }), o = C.detectDart(gray(cur), gray(ref), mask, W, H, { maxTotal: 13500 });
    quiet++; if (q.status === 'dart') { falseNew++; if (process.env.DBG) console.log('falsch', name, i, JSON.stringify(q)); } if (o.status === 'dart') falseOld++;
  }
}
console.log('Spitze auf 6 mm genau: neu', okNew + '/' + all, 'alt', okOld + '/' + all, '| Fehlalarme: neu', falseNew + '/' + quiet, 'alt', falseOld + '/' + quiet, '|', Math.round(ms / all) + ' ms');
// Schräge Kameras müssen tragen, frontal verdeckt der Flight oft die Spitze (die App weist darauf hin)
assert(okNew >= (only === '3' ? 0.3 : 0.55) * all, 'zu viele falsche Spitzen');
assert(falseNew === 0, 'Schatten als Pfeil erkannt');

// Anderes Licht ist keine Hand: halber Schatten und warme Lampe von der Seite, leer und mit Pfeil; eine echte Hand bleibt eine
if (only == null) {
  seed = 77;
  const cam = camera(35, 0, 900, 1000), HH = C.calibrate(C.calTargets().map(p => cam(p.x, p.y, 0))), dm = C.dartMask(HH, W, H), L = { light: [.5, .4] };
  const lit = (img, f) => { const o = new Uint8ClampedArray(img); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const g = f(x / W, y / H), p = 4 * (y * W + x); for (let c = 0; c < 3; c++) o[p + c] *= g[c]; } return o; };
  const ramp = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  const lights = { Schatten: (x, y) => { const t = ramp((x + .2 * y - .5) / .14); return [1 - .68 * t, 1 - .62 * t, 1 - .5 * t]; }, Lampe: (x, y) => { const t = 1 - ramp((Math.hypot(x - .3, y - .3) - .1) / .5); return [1 + .7 * t, 1 + .45 * t, 1 + .1 * t]; } };
  const empty = render(cam, [], L), d = makeDart(-90, 40), one = render(cam, [d], L);
  for (const k in lights) {
    const q0 = C.findDart(lit(empty, lights[k]), empty, dm, W, H, { H: HH }), q1 = C.findDart(lit(one, lights[k]), empty, dm, W, H, { H: HH });
    assert(q0.status === 'none' || q0.status === 'shadow', k + ' ohne Pfeil: ' + q0.status);
    assert.strictEqual(q1.status, 'dart', k + ' mit Pfeil');
  }
  const hand = new Uint8ClampedArray(empty);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Math.hypot((x - W / 2) / 75, (y - H / 2) / 65) < 1 || y > H / 2 && Math.abs(x - W / 2) < 38) { const p = 4 * (y * W + x), l = .8 + .2 * Math.sin(x / 30); hand[p] = 190 * l; hand[p + 1] = 135 * l; hand[p + 2] = 105 * l; }
  assert.strictEqual(C.findDart(hand, empty, dm, W, H, { H: HH }).status, 'hand');
  console.log('Licht und Hand unterschieden');
}
