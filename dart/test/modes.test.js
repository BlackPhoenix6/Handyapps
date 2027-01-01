const A = require('assert'), M = require('../modes.js'), d = s => { const m = { S: 1, D: 2, T: 3 }[s[0]]; return s === '0' ? { m: 0, n: 0 } : s === '25' ? { m: 1, n: 25 } : s === 'Bull' ? { m: 2, n: 25 } : { m, n: +s.slice(1) }; };
const go = (id, turns, st = M.MODES[id].init(), others) => { turns.forEach(t => { const w = t.split(' ').filter(Boolean).map(d); st = M.finish(id, M.play(id, st, w, others), w.length); }); return st; };
// Bob's 27: Beispiel aus den Regeln 27 +2 -4 +12 -8 +10 = 39; alles getroffen 1437
A.strictEqual(go('bob', ['D1 0 0', '0 0 0', 'D3 D3 0', '0 0 0', 'D5 0 0']).p, 39);
const all = go('bob', Array.from({ length: 21 }, (_, i) => Array(3).fill(i < 20 ? 'D' + (i + 1) : 'Bull').join(' '))); A.strictEqual(all.p, 1437); A(all.over);
A(go('bob', Array(5).fill('0 0 0')).over, '27-2-4-6-8-10 = -3, Schluss');
A.strictEqual(go('bob', Array(4).fill('S1 S2 S3')).p, 7);
// Rund um die Uhr: mehrere in einer Aufnahme, Darts zählen
let s = go('clock', ['S1 T2 D3', 'S5 S4']); A.strictEqual(s.i, 4); A.strictEqual(s.n, 6);
s = M.play('clock', { i: 19, n: 40 }, [d('0'), d('S20')]); A(s.win); A.strictEqual(s.n, 42);
A.strictEqual(go('dclock', ['S1 D1 D2']).i, 2);
// 121: neun Darts, geschafft +1, verpasst -1, Überwerfen setzt auf den Stand vor der Aufnahme
s = go('c121', ['T20 S20 S1']); A.strictEqual(s.rem, 40); A.strictEqual(s.left, 6);
s = go('c121', ['S20 S20 S1'], s); A.strictEqual(s.rem, 40, 'überworfen'); A.strictEqual(s.left, 3);
let g = go('c121', ['D20'], s); A.deepStrictEqual([g.t, g.rem, g.left, g.best, g.tries], [122, 122, 9, 121, 1]);
g = go('c121', ['S1 S1 S1'], s); A.deepStrictEqual([g.t, g.left, g.best, g.tries], [120, 9, 0, 1]);
A(M.play('c121', s, [d('S20'), d('S20')]).bust, 'Finish ohne Doppel ist überworfen');
A.strictEqual(M.play('c121', s, [d('S20'), d('S19')]).bust, 1, 'Rest 1');
// Finish-Leiter: 50 mit 3 Darts, dann 60, dann 70 mit 6
s = go('c50', ['S10 D20', 'S20 D20']); A.deepStrictEqual([s.t, s.left, s.best], [70, 6, 60]);
A(go('c50', Array(10).fill('0 0 0')).over); A.strictEqual(go('c50', ['0 0 0']).t, 49);
// Shanghai, Halbieren, High Score
A(M.play('shanghai', M.MODES.shanghai.init(), ['S1', 'D1', 'T1'].map(d)).win); A.strictEqual(go('shanghai', ['S1 S1 S5', 'T2 0 0']).p, 8);
A.strictEqual(go('halve', ['S15 S15 S2', 'S7 S8 S11', 'D10 S5 S20', 'T17 S17 S2']).p, 103);
A.strictEqual(go('count', Array(10).fill('T20 S20 S5')).p, 850); A(go('count', Array(10).fill('0 0 0')).over);
// Cricket: Punkte nur, solange der andere offen ist; Sieg erst mit mindestens gleich vielen Punkten
const o = M.MODES.cricket.init(); s = M.play('cricket', M.MODES.cricket.init(), ['T20', 'S20', 'D25'].map(x => x === 'D25' ? d('Bull') : d(x)), [o]);
A.deepStrictEqual([s.p, s.k[0], s.k[6]], [20, 3, 2]);
A.strictEqual(M.play('cricket', s, [d('T20')], [{ p: 0, k: [3, 0, 0, 0, 0, 0, 0] }]).p, 20);
const full = { p: 10, k: [3, 3, 3, 3, 3, 3, 2] }; A(M.play('cricket', full, [d('25')], [{ p: 10, k: o.k }]).win); A(!M.play('cricket', full, [d('25')], [{ p: 30, k: o.k }]).win);
// KI-Training: 40 Runden, Ziele beim Umstecken weit genug vom letzten Foto weg, gleicher Seed = gleiche Ziele
for (let seed = 1; seed < 200; seed++) {
  let q = { r: 0, n: 0, seed }, prev = [], parts = [0, 0, 0, 0];
  while (!q.over) {
    const p = M.part(q), t = M.targets(q); parts[p]++; A.strictEqual(t.length, p === 1 ? 0 : 3);
    if (p === 3) { t.forEach((a, i) => { A(prev.every(b => Math.hypot(a.x - b.x, a.y - b.y) > 40), 'umstecken ' + seed); A(t.every((b, j) => i === j || Math.hypot(a.x - b.x, a.y - b.y) > 15)); }); prev = t; }
    q = M.finish('train', M.play('train', q, [d('S1'), d('T20'), d('0')]), 3);
  }
  A.deepStrictEqual(parts, [0, 10, 10, 20]); A.strictEqual(q.n, 120);
}
A.deepStrictEqual(M.targets({ r: 25, seed: 7 }).map(t => t.t), M.targets({ r: 25, seed: 7 }).map(t => t.t));
{ const t = M.targets({ r: 10, seed: 7 })[0]; A.strictEqual(M.play('train', { r: 10, n: 0, seed: 7 }, [{ m: t.m, n: t.n }]).good, 1); }
M.targets({ r: 20, seed: 7 }).concat(M.targets({ r: 21, seed: 7 }), M.aim('25'), M.aim('Bull')).forEach(t => A.deepStrictEqual(M.aim(t.t), t)); A.strictEqual(M.aim('Fehl'), null);
// Rangfolge
A.strictEqual(M.leader('bob', [{ p: 30 }, { p: 40 }]), 1); A.strictEqual(M.leader('bob', [{ p: 40 }, { p: 40 }]), -1);
Object.keys(M.MODES).forEach(k => { const m = M.MODES[k], i = m.init(); A.deepStrictEqual(JSON.parse(JSON.stringify(i)), i); m.goal(i); m.show(i); m.info(i); A(M.GROUPS.some(q => q[1].includes(k)), k); });
console.log('Spielmodi-Tests bestanden');
