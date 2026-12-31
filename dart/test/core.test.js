const assert = require('assert');
const C = require('../core.js');

// --- Wertung ---
const at = (a, r) => { const p = C.polar(a, r); return C.scoreAt(p.x, p.y); };
assert.strictEqual(C.scoreAt(0, 0).label, 'Bull');
assert.strictEqual(C.scoreAt(0, -10).label, '25');
assert.strictEqual(at(0, 130).label, 'S20');
assert.strictEqual(at(0, 103).label, 'T20');
assert.strictEqual(at(0, 166).label, 'D20');
assert.strictEqual(at(0, 175).label, 'Fehl');
assert.strictEqual(at(18, 103).label, 'T1');
assert.strictEqual(at(90, 166).label, 'D6');
assert.strictEqual(at(180, 130).label, 'S3');
assert.strictEqual(at(270, 103).label, 'T11');
assert.strictEqual(at(342, 130).label, 'S5');
// alle 20 Sektoren stimmen mit der Reihenfolge überein
C.SECTORS.forEach((n, i) => assert.strictEqual(at(i * 18, 130).n, n));

// --- Homographie: Rundreise mit einer schiefen Kamera ---
const trueH = C.invert(C.homography(C.calTargets(), [
  { x: 120, y: 80 }, { x: 560, y: 120 }, { x: 600, y: 330 }, { x: 90, y: 300 }])); // Bild -> mm
const board2img = C.invert(trueH);
const imgPts = C.calTargets().map(p => C.apply(board2img, p.x, p.y));
const H = C.calibrate(imgPts);
for (let i = 0; i < 20; i++) {
  const p = C.polar(i * 18 + 3, 130);          // Treffer in S-Feld i
  const px = C.apply(board2img, p.x, p.y);
  const q = C.apply(H, px.x, px.y);
  assert.strictEqual(C.scoreAt(q.x, q.y).n, C.SECTORS[i], 'Sektor ' + i);
}
const m = C.invert(H), id = C.apply(m, 10, -50), back = C.apply(H, id.x, id.y);
assert(Math.abs(back.x - 10) < 1e-6 && Math.abs(back.y + 50) < 1e-6);

// --- Spiellogik ---
const d = (m, n) => C.dart(m, n);
let ev = C.evaluateTurn(501, [d(3, 20), d(3, 20), d(3, 20)], true);
assert(ev.done && !ev.bust && ev.rem === 321);
ev = C.evaluateTurn(40, [d(2, 20)], true); assert(ev.won && ev.rem === 0);
ev = C.evaluateTurn(40, [d(1, 20), d(1, 20)], true); assert(ev.bust && ev.rem === 40);      // 0 ohne Doppel
ev = C.evaluateTurn(20, [d(1, 19)], true); assert(ev.bust);                                // Rest 1
ev = C.evaluateTurn(40, [d(1, 20), d(1, 20)], false); assert(ev.won);
ev = C.evaluateTurn(50, [d(2, 25)], true); assert(ev.won);                                 // Bull-Finish
ev = C.evaluateTurn(30, [d(3, 20)], true); assert(ev.bust && ev.rem === 30);               // zu hoch
ev = C.evaluateTurn(100, [d(1, 20)], true); assert(!ev.done && ev.rem === 80);

// --- Erkennung mit synthetischem Bild ---
const W = 320, Hh = 180;
const mask = new Uint8Array(W * Hh).fill(1);
function img(seed) { const a = new Uint8Array(W * Hh); let s = seed; for (let i = 0; i < a.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; a[i] = 100 + (s >> 16) % 6; } return a; }
const ref = img(1), cur = ref.slice();
// Pfeil: dünne Spitze bei (100,100), Schaft schräg nach oben rechts, breiter Flight am Ende
function put(x, y, v) { cur[Math.round(y) * W + Math.round(x)] = v; }
for (let t = 0; t <= 30; t++) {
  const x = 100 + t * 0.7, y = 100 - t * 0.7, wdt = t < 18 ? 0 : 3;
  for (let o = -wdt; o <= wdt; o++) { put(x + o, y, 230); put(x, y + o, 230); put(x + 1, y, 230); }
}
let r = C.detectDart(cur, ref, mask, W, Hh);
assert.strictEqual(r.status, 'dart');
assert(Math.hypot(r.tip.x - 100, r.tip.y - 100) < 3, 'Spitze bei ' + JSON.stringify(r.tip));
// Kein Pfeil
assert.strictEqual(C.detectDart(ref.slice(), ref, mask, W, Hh).status, 'none');
// Große Fläche = Hand
const hand = ref.slice(); for (let y = 20; y < 120; y++) for (let x = 20; x < 120; x++) hand[y * W + x] = 240;
assert.strictEqual(C.detectDart(hand, ref, mask, W, Hh).status, 'hand');
// Belichtung ändert sich global -> kein Pfeil
const bright = ref.map(v => v + 20);
assert.strictEqual(C.detectDart(bright, ref, mask, W, Hh).status, 'none');

// Bewegung: Rauschen, Flackern und Belichtung sind keine, ein kleiner Pfeil schon
{
  const w = 320, h = 320, M = new Uint8Array(w * h).fill(1), base = new Float32Array(w * h).map((_, i) => ((i % w >> 5) + (i / w >> 5)) % 2 ? 200 : 40);
  let sd = 5; const rnd = () => (sd = (sd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, ns = s => s * (rnd() + rnd() + rnd() + rnd() - 2) * 1.73;
  const im = f => Uint8Array.from(base, (v, i) => Math.max(0, Math.min(255, f(v, i % w, i / w | 0)))), T = f => C.tiles(im(f), M, w, h, 8);
  const n = (a, b) => C.tileChange(T(a), T(b), 10);
  assert(n(v => v + ns(14), v => v + ns(14)) <= 2, 'Rauschen');
  assert(n(v => v * 1.15 + ns(4), v => v + ns(4)) <= 2, 'Belichtung');
  assert(n((v, x) => v * (1 + .1 * Math.sin(x / 40)) + ns(4), v => v + ns(4)) <= 2, 'Flackern');
  assert(n((v, x, y) => (x > 150 && x < 162 && y > 100 && y < 135 ? 230 - v * .9 : v) + ns(10), v => v + ns(10)) > 2, 'Pfeil trotz Rauschen');
}

console.log('alle Tests bestanden');

// Versionsverlauf: lückenlos absteigend, neueste zuerst
{ const V = require('../versions.js'); V.forEach((v, i) => { require('assert')(v.v === V.length - i && v.text && /^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(v.at) && (!i || v.at <= V[i - 1].at), 'Version ' + v.v); }); }
