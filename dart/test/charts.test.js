const assert = require('assert');
const C = require('../charts.js');
const Core = require('../core.js');

const clean = s => { assert(!/NaN|undefined|Infinity/.test(s), 'ungültiger Wert im SVG: ' + (s.match(/.{20}(NaN|undefined|Infinity).{20}/) || [''])[0]); return s; };

// Achsen
let t = C.niceTicks(23.4, 31.9, 3);
assert(t.min <= 23.4 && t.max >= 31.9 && t.ticks.length >= 3);
t = C.niceTicks(5, 5, 3); assert(t.max > t.min);
assert.deepStrictEqual(C.niceTicks(0, 7, 3).ticks.slice(-1)[0] >= 7, true);

// Linie: viele, wenige, ein Punkt
const mk = n => Array.from({ length: n }, (_, i) => ({ v: 20 + Math.sin(i) * 8, x: 'T' + i, tip: (20 + i) + '\nSpiel ' + i }));
let l = clean(C.line({ pts: mk(30), ref: { v: 25, label: 'Ø 25' }, label: 'Verlauf' }));
assert.strictEqual((l.match(/class="pt"/g) || []).length, 30);
assert.strictEqual((l.match(/class="dot show"/g) || []).length, 1, 'bei vielen Punkten nur der letzte sichtbar');
assert(/class="ref"/.test(l));
l = clean(C.line({ pts: mk(5), label: 'x' }));
assert.strictEqual((l.match(/class="dot show"/g) || []).length, 5);
clean(C.line({ pts: mk(1), label: 'x' }));
assert.strictEqual(C.line({ pts: [] }), '');
clean(C.line({ pts: [{ v: 0, x: 'a', tip: 'a' }, { v: 0, x: 'b', tip: 'b' }], label: 'flach' }));

// Säulen
let c = clean(C.columns({ items: [{ x: '0', v: 0, tip: 'a' }, { x: '1', v: 5, tip: 'b' }, { x: '2', v: 12, tip: 'c' }], label: 'x', valueLabels: true }));
assert.strictEqual((c.match(/<path class="bar/g) || []).length, 2, 'Nullwert ohne Balken');
clean(C.columns({ items: [{ x: '0', v: 0, tip: 'a' }], label: 'x' }));

// Gestapelt
let st = clean(C.stacked({ items: Array.from({ length: 21 }, (_, i) => ({ x: String(i), segs: [{ v: i, cls: 's' }, { v: 1, cls: 'd' }, { v: i % 3, cls: 't' }], tip: 'x' })), legend: [{ cls: 's', name: 'Single' }], label: 'x' }));
assert(/legend-row/.test(st));
clean(C.stacked({ items: [{ x: '1', segs: [{ v: 0, cls: 's' }], tip: 'leer' }], label: 'leer' }));

// Rangliste
let r = C.ranking({ rows: [{ name: '<b>Ann</b>', v: 30, text: '30,0', tip: 't', hi: true }, { name: 'Ben', v: null, text: '', tip: 't' }] });
assert(!/<b>Ann/.test(r), 'Namen werden maskiert');
assert(/class="rk hi"/.test(r) && /–/.test(r));

// Scheibe
let b = clean(C.board({ sectors: Core.SECTORS, counts: { 20: 10, 1: 3, 25: 2 }, bull50: 1, label: 'x' }));
assert.strictEqual((b.match(/class="sec-w"/g) || []).length, 20);
clean(C.board({ sectors: Core.SECTORS, counts: {}, label: 'leer' }));

// Tabelle maskiert
assert(!/<script/.test(C.table(['<script>'], [['"x"']])));
console.log('Diagramm-Tests bestanden');
