// Prüfstand für „Rescan“ und die Ringmessung, mit denselben gerenderten Scheiben wie detect.test.js
const assert = require('assert'), fs = require('fs'), path = require('path'), C = require('../core.js');
const src = fs.readFileSync(path.join(__dirname, 'detect.test.js'), 'utf8').split('// Feineinmessung: um')[0];
const T = new Function('require', src + '\nreturn { W, H, rnd, render, makeDart, cams };')(m => m === '../core.js' ? C : require(m));
const { W, H, rnd, render, makeDart, cams } = T;
let total = 0, near = 0, extra = 0, want = 0, same = 0, sets = 0;
for (const [name, cam] of cams.slice(0, 3)) {
  const HH = C.calibrate(C.calTargets().map(p => cam(p.x, p.y, 0))), dm = C.dartMask(HH, W, H), L = [.5, .4];
  const spots = [[0, -103], [120, 40], [-70, 60]].map(p => makeDart(p[0] + rnd() * 10 - 5, p[1] + rnd() * 10 - 5));
  const empty = render(cam, [], { light: L });
  const scan = (img, ref, known) => { const next = C.dartScanner(img, ref, dm, W, H, { H: HH }, known), l = []; let d; while (l.length < 4 && (d = next())) l.push(d); return l; };
  const lage = d => ({ x: d.x, y: d.y, lean: [d.lx, d.ly] });
  for (const k of [0, 1, 2, 3]) {   // so viele der drei Pfeile sind schon gezählt
    const img = render(cam, spots, { light: L, gain: [1.05, 1.04, 1.02], jx: .8, jy: -.6 }), left = spots.slice(k), l = scan(img, empty, spots.slice(0, k).map(lage));
    sets++; want += left.length; total += l.length; extra += Math.max(0, l.length - left.length); if (l.length === left.length) same++;
    left.forEach(d => { if (l.some(q => Math.hypot(q.x - d.x, q.y - d.y) < 8)) near++; });
  }
  // Ein einzelner Pfeil darf nie als Doppelwurf zählen
  for (const d of spots) {
    const one = render(cam, [d], { light: L, jx: .8, jy: -.6 }), r = C.findDart(one, empty, dm, W, H, { H: HH }), b = C.apply(HH, r.tip.x, r.tip.y);
    assert.strictEqual(C.secondDart(one, empty, dm, W, H, { H: HH }, { x: b.x, y: b.y, lean: r.lean }, r.area), null, 'Doppelwurf: ' + name);
  }
  const again = render(cam, [], { light: L, gain: [.95, .96, .97], jx: 1, jy: 1 });
  assert.strictEqual(scan(again, empty, []).length, 0, 'leere Scheibe: ' + name);
  // Welches Bild ist die leere Scheibe? Auch wenn die Pfeile im älteren Bild stecken
  for (const n of [1, 3]) {
    const full = render(cam, spots.slice(0, n), { light: L });
    assert(C.emptier(empty, full, W, H, HH) > 0 && C.emptier(full, empty, W, H, HH) < 0, 'leeres Bild erkennen: ' + name + ' ' + n);
  }
  assert.strictEqual(C.emptier(again, empty, W, H, HH), 0, 'gleiche Bilder: ' + name);
  // Umrechnen auf eine leicht andere Einmessung
  const H2 = C.calibrate(C.calTargets().map(p => { const q = cam(p.x, p.y, 0); return { x: q.x + 6, y: q.y - 4 }; })), w2 = C.warpImage(empty, W, H, HH, W, H, H2);
  for (const c of [0, 1, 2]) assert(Math.abs(w2[4 * (200 * W + 400) + c] - empty[4 * (204 * W + 394) + c]) < 12, 'Umrechnen');
  // Normscheibe: gemessene Ringe liegen richtig, eine absichtlich verschobene wird zurückgerechnet
  const f = C.ringFit(empty, W, H, HH);
  assert(f && f.t.concat(f.d).every(v => Math.abs(v) < .6), 'Ringe messen: ' + name + ' ' + JSON.stringify(f));
}
// Verdrehtes Vergleichsbild wird zurechtgerückt, gleiche Bilder bleiben unangetastet; dunkle Bilder werden aufgehellt
{
  const cam = cams[0][1], HH = C.calibrate(C.calTargets().map(p => cam(p.x, p.y, 0))), a = render(cam, [], { light: [.5, .4] }), t = .008;
  const H2 = C.calibrate(C.calTargets().map(p => { const q = cam(p.x * Math.cos(t) - p.y * Math.sin(t), p.x * Math.sin(t) + p.y * Math.cos(t), 0); return { x: q.x + 4, y: q.y - 3 }; }));
  const b = C.warpImage(a, W, H, HH, W, H, H2), dif = (u, v) => { let s = 0, n = 0; for (let y = 200; y < H - 200; y += 3) for (let x = 200; x < W - 200; x += 3) { s += Math.abs(u[4 * (y * W + x)] - v[4 * (y * W + x)]); n++; } return s / n; };
  const c = C.settle(a, b, W, H, HH); assert(c !== b && dif(a, c) < .6 * dif(a, b), 'zurechtrücken ' + dif(a, b) + ' ' + dif(a, c));
  assert.strictEqual(C.settle(a, a, W, H, HH), a);
  const spot = makeDart(30, -90), one = render(cam, [spot], { light: [.5, .4] }), dark = i => i.map((v, k) => k % 4 === 3 ? 255 : v * .3), dm = C.dartMask(HH, W, H);
  const r = C.findDart(dark(one), dark(a), dm, W, H, { H: HH }), p = r.tip && C.apply(HH, r.tip.x, r.tip.y);
  assert(r.status === 'dart' && Math.hypot(p.x - 30, p.y + 90) < 10, 'im Dunkeln: ' + r.status + ' ' + JSON.stringify(p));
}
const z = C.fixRing({ t: [-1.2, 0, 0], d: [1, 0, 0] }, { x: 0, y: -98.2 });
assert.strictEqual(C.scoreAt(z.x, z.y).label, 'T20'); assert.strictEqual(C.scoreAt(0, -98.2).label, 'S20');
assert.deepStrictEqual(C.fixRing(null, { x: 3, y: 4 }), { x: 3, y: 4 });
console.log('Rescan: richtige Anzahl', same + '/' + sets, '| Pfeile auf 8 mm genau', near + '/' + want, '| zu viel', extra);
assert(extra === 0 && same >= sets - 2 && near >= .75 * want);
