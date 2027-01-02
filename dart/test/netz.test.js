// Netz-Anbindung: Umrechnung der Bilder, Hügel lesen, gemeinsam entscheiden
const assert = require('assert'), fs = require('fs'), C = require('../core.js'), W = require('../netz.js');
const near = (a, b, e) => assert(Math.abs(a - b) < e, a + ' statt ' + b);
// Ein roter Punkt 60 mm rechts und 30 mm über der Mitte landet an der richtigen Stelle
const w = 640, h = 480, H = [0.9, 0.05, -300, 0, 1, -240, 0, 0.0001, 1], inv = C.invert(H), p = C.apply(inv, 60, -30), img = new Uint8ClampedArray(4 * w * h).fill(20);
for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) img[4 * (Math.round(p.y + y) * w + Math.round(p.x + x))] = 250;
const o = W.plane(img, w, h, H, [0, 0, w - 1, h - 1]); let s = 0, sx = 0, sy = 0;
for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) { const v = Math.max(0, o[y * 512 + x] - 40); s += v; sx += v * x; sy += v * y; }
near((sx / s - 255.5) * 440 / 512, 60, 0.8); near((sy / s - 255.5) * 440 / 512, -30, 0.8);
assert.strictEqual(W.plane(img, w, h, H, [300, 0, 301, 1])[0], 0);
const m = new Uint8Array(20); m[6] = m[13] = 1; assert.deepStrictEqual(W.boxOf(m, 5, 4), [1, 1, 3, 2]);
// Zwei Hügel, der sichere zuerst
const k = new Float32Array(65536), hill = (x, y, v) => { for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) k[(y + b) * 256 + x + a] = v * Math.exp(-(a * a + b * b) / 5); };
hill(100, 50, 0.6); hill(200, 180, 0.9);
const P = W.peaks(k, 6); assert.strictEqual(P.length, 2); near(P[0].v, 0.9, 1e-6); near(P[0].x, (200 * 2 + 1 - 256) * 440 / 512, 0.1); near(P[1].y, (50 * 2 + 1 - 256) * 440 / 512, 0.1);
// Entscheiden
const at = (x, y) => C.apply(inv, x, y), dart = (x, y) => ({ status: 'dart', tip: at(x, y), score: 9 }), q = (v, x, y) => [{ v, x, y }];
let r = W.judge(dart(0, 50), q(0.3, 3, 52), H); assert.strictEqual(r.status, 'dart'); near(C.apply(H, r.tip.x, r.tip.y).x, 3, 1e-6);   // einig
r = W.judge(dart(0, 50), q(0.8, 90, 0), H); assert.strictEqual(r.status, 'dart'); near(C.apply(H, r.tip.x, r.tip.y).x, 90, 1e-6); near(r.alt.y, 50, 1e-6);   // das Netz gewinnt
r = W.judge(dart(0, 50), q(0.3, 90, 0), H); assert.strictEqual(r.status, 'unsure'); assert(r.ask);   // uneinig: fragen
r = W.judge(dart(0, 50), [], H); assert.strictEqual(r.status, 'unsure'); assert(r.ask);
assert.strictEqual(W.judge({ status: 'unsure' }, [], H).ask, false);
assert.strictEqual(W.judge({ status: 'none' }, q(0.6, 1, 1), H).status, 'none');
assert.strictEqual(W.judge({ status: 'none' }, q(0.8, 1, 1), H).status, 'dart');
// Rescan: schon gezählte Pfeile nicht noch einmal
const three = [{ v: .9, x: 0, y: 0 }, { v: .8, x: 50, y: 0 }, { v: .2, x: 90, y: 0 }];
assert.deepStrictEqual(W.many(three, [{ x: 4, y: 3 }]).map(a => a.x), [50]);
for (const f of ['netz.onnx', 'netz-worker.js', 'vendor/ort/ort.wasm.min.js', 'vendor/ort/ort-wasm-simd-threaded.mjs', 'vendor/ort/ort-wasm-simd-threaded.wasm']) assert(fs.statSync(__dirname + '/../' + f).size > 500, f);
console.log('Netz: ok');
