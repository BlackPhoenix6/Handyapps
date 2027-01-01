const assert = require('assert'), X = require('../extras.js'), C = require('../core.js');
const say = t => { const r = X.parseCorrection(t); return r && (r.rescan ? 'scan' : r.key ? 'key' : r.remove ? 'weg' : C.dart(r.m, r.n).label) + (r.which == null ? '' : '#' + r.which) + (r.add ? '+' : ''); };
const L = (m, n) => C.dart(m, n).label;
for (const [t, want] of [
  ['falsch 20', L(1, 20)], ['Falsch, Triple 20', L(3, 20)], ['falsch Tripel zwanzig', L(3, 20)], ['nein doppel sechzehn', L(2, 16)], ['Falsch T20', L(3, 20)],
  ['das war falsch, das war eine 5', L(1, 5)], ['falsch dreifach fünf', L(3, 5)], ['falsch drei', L(1, 3)], ['falsch Bull', L(2, 25)], ['falsch Bullseye', L(2, 25)],
  ['falsch single bull', L(1, 25)], ['falsch 25', L(1, 25)], ['falsch 60', L(3, 20)], ['falsch 57', L(3, 19)], ['falsch 40', L(2, 20)], ['falsch 36', 'key'], ['falsch 61', 'key'],
  ['falsch daneben', L(0, 0)], ['falsch null', L(0, 0)], ['falsch', 'key'], ['falsch kein Wurf', 'weg'], ['falsch zweiter Triple 19', L(3, 19) + '#1'], ['falsch erster 7', L(1, 7) + '#0'],
  ['Triple 20', null], ['', null], ['60', null], ['falsch 19 nein 7', L(1, 7)],
  ['Zusatz 20', L(1, 20) + '+'], ['zusatz triple zwanzig', L(3, 20) + '+'], ['Zu Satz Doppel 16', L(2, 16) + '+'], ['Zusatz daneben', L(0, 0) + '+'], ['Zusatz', 'key+'], ['Zusatz Bull', L(2, 25) + '+'], ['Zusatz 5 falsch 7', L(1, 7)], ['Zusatz20', L(1, 20) + '+'],
  ['Rescan', 'scan'], ['rescan bitte', 'scan'], ['Re-Scan', 'scan'], ['Reskan', 'scan'], ['Riskan', 'scan'], ['scannen', 'scan'], ['Noch mal suchen', 'scan'], ['falsch 20 rescan', L(1, 20)], ['riskant', null], ['Skandal', null], ['Zwanzig', null]
]) assert.strictEqual(say(t), want, t);

const D = (m, n) => C.dart(m, n), turn = (start, ds, fav, ctx) => X.event(C.evaluateTurn(start, ds, true), ds, start, fav, Object.assign({ rnd: () => 0.99 }, ctx));
assert.strictEqual(turn(501, [D(3, 20), D(3, 20), D(3, 20)]), 'max');
assert.strictEqual(turn(501, [D(3, 20), D(1, 20), D(1, 20)]), 'super');
assert.strictEqual(turn(501, [D(1, 20), D(1, 20), D(1, 5)]), null);
assert.strictEqual(turn(501, [D(1, 20), D(1, 20), D(1, 5)], true), 'gut');
assert.strictEqual(turn(501, [D(1, 1), D(0, 0), D(1, 5)]), 'schlecht');
assert.strictEqual(turn(501, [D(0, 0)]), null); assert.strictEqual(turn(501, [D(0, 0)], true), 'miss');
assert.strictEqual(turn(20, [D(1, 19)]), 'bust'); assert.strictEqual(turn(20, [D(2, 10)]), 'win');
assert.strictEqual(turn(501, [D(2, 25)]), 'bull');
assert.strictEqual(turn(501, [D(1, 20), D(1, 5), D(1, 1)]), 'klassiker');
assert.strictEqual(turn(501, [D(0, 0), D(0, 0), D(0, 0)]), 'nullrunde');
assert.strictEqual(turn(501, [D(1, 7), D(1, 7), D(1, 7)]), 'drilling');
assert.strictEqual(turn(300, [D(1, 20), D(1, 20), D(1, 10)], false, { hist: [40], rivals: [280] }), 'fuehrung');
assert.strictEqual(turn(300, [D(1, 20), D(1, 20), D(1, 10)], false, { hist: [40], rivals: [200] }), null);
assert.strictEqual(turn(200, [D(1, 20), D(1, 20), D(1, 10)], false, { out: true }), 'finish');
assert.strictEqual(turn(400, [D(3, 20), D(1, 2), D(1, 1)], false, { hist: [70, 60] }), 'serie');
assert.strictEqual(turn(400, [D(1, 20), D(1, 19), D(1, 10)], false, { hist: [9] }), 'comeback');
assert.strictEqual(turn(32, [D(1, 16)], false, { dbl: true, rnd: () => 0 }), 'doppel');
assert.strictEqual(turn(501, [D(1, 20), D(1, 8), D(1, 5)], false, { rnd: () => 0 }), 'mittel');
for (const k in X.TALK.all) assert(X.TALK.fav[k] && X.mood(k).r, k);
// Die App darf sich beim Ansagen nicht selbst korrigieren; jeder Kommentar muss vollständig gefüllt sein
for (const g of [X.TALK.all, X.TALK.fav]) for (const k in g) for (const t of g[k]) assert.strictEqual(X.parseCorrection(t), null, t);
let last = null;
for (let i = 0; i < 60; i++) { const ds = [D(1, 1), D(1, 1), D(1, 1)], c = X.comment(C.evaluateTurn(501, ds, true), ds, 501, 'Birgit', true); assert(!/[{}]/.test(c.text)); assert.notStrictEqual(c.text, last); last = c.text; }

// Zu jedem Spruch gibt es eine Aufnahme, und das Tonpaket ist vollständig
const fs = require('fs'), V = __dirname + '/../voice/', map = JSON.parse(fs.readFileSync(V + 'clips.json')), size = fs.statSync(V + 'clips.bin').size;
for (const n of ['Birgit', 'Renate']) {
  assert(map[n + ' ist dran!']);
  for (const g of [X.TALK.all, X.TALK.fav]) for (const k in g) for (const t of g[k]) for (const c of X.clips(t, n, 60)) assert(map[c], c);
}
for (const g of [X.TALK.all, X.TALK.fav]) for (const k in g) for (const t of g[k]) assert(map['b:' + X.clips(t, 'Birgit', 60).pop()], 'Birgit: ' + t);
const sums = new Set(), single = [0, 25, 50]; for (let i = 1; i <= 20; i++) single.push(i, 2 * i, 3 * i);
for (const a of single) for (const b of single) for (const c of single) sums.add(a + b + c);
for (const p of sums) if (p !== 180) assert(map[p], 'Zahl ' + p);
assert(Object.values(map).every(([o, l]) => l > 500 && o + l <= size));
// andere Spieler bekommen nur Sprüche, die aufgenommen sind
for (let i = 0; i < 40; i++) { const ds = [D(3, 20), D(3, 20), D(1, 1)], c = X.comment(C.evaluateTurn(501, ds, true), ds, 501, 'Zoe', true, { can: l => l.every(q => map[q]) }); assert(c.clip.every(q => map[q]), c.text); }

const s = X.logSummary([{ kind: 'dart', found: 'S20' }, { kind: 'dart', found: 'S20', fix: { to: 'T20' }, img: {} }, { kind: 'dart', found: 'S20', fix: { to: 'S20' } }, { kind: 'unsure', fix: { to: 'S1' } }]);
assert.deepStrictEqual(s, { darts: 3, wrong: 1, missed: 1, images: 1 });
// Offene Pfeilspitzen: nur Fälle mit Bild, ohne bestätigte, neueste zuerst
assert.deepStrictEqual(X.openTips([{ id: 'a', kind: 'dart', pic: 1 }, { id: 'b', kind: 'dart' }, { id: 'c', kind: 'missed', pic: 1, fix: { to: 'S5' } }, { id: 'd', kind: 'dart', pic: 1 }, { id: 'tip_d', kind: 'tip', of: 'd', none: 1 }]).map(e => e.id), ['c', 'a']);
console.log('Kommentar-, Sprach- und Protokoll-Tests bestanden');
