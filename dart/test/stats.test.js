const assert = require('assert');
const S = require('../stats.js');

// Fake-Speicher
const mem = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = v; }, m }; };
const st = S.createStore(mem());

// Spieler
const a = st.addPlayer('  Anna '), b = st.addPlayer('Ben');
assert.strictEqual(a.name, 'Anna');
assert.strictEqual(st.addPlayer('anna').id, a.id, 'Doppelter Name ergibt denselben Spieler');
assert.strictEqual(st.addPlayer('   '), null);
assert.strictEqual(st.players().length, 2);

// Spiel 1: 101, Double-Out. Anna: 60,60 -> Rest 41; Ben: 3x S1 (3 Pkt); Anna: S1 -> 40, D20 -> 0 (Sieg)
const T = (p, s, d, bst) => ({ p, s, d, b: bst ? 1 : 0 });
const g1 = { id: 'g1', ts: 1000, start: 101, dbl: true, pl: [a.id, b.id], done: true, w: a.id, turns: [
  T(a.id, 101, [[3, 20, 0, -103], [0, 0, null, null], [1, 20, 5, -130]]),   // 60 + Fehl + 20 = 80 -> Rest 21
  T(b.id, 101, [[1, 1, 3, -120], [1, 1, 4, -110], [1, 1, 5, -100]]),
  T(a.id, 21, [[1, 1, 2, -120], [2, 10, 60, 150]]),   // 21-1=20 -> D10 = 0 -> Sieg
] };
st.upsertGame(g1);
st.upsertGame(g1); // idempotent
assert.strictEqual(st.games().length, 1);

// Aufnahme umbuchen
{
  const q = S.createStore(mem()), x = q.addPlayer('X'), y = q.addPlayer('Y'), z = q.addPlayer('Z'), hi = [[3, 18, 0, 0], [1, 18, 0, 0], [2, 25, 0, 0]], lo = [[1, 1, 0, 0]];
  const mk = () => q.upsertGame({ id: 'u', ts: 1, start: 301, dbl: false, so: [x.id], pl: [x.id, y.id], done: true, w: x.id, turns: [T(x.id, 301, lo), T(y.id, 301, lo), T(x.id, 300, hi), T(y.id, 300, lo), T(x.id, 1, lo)] });
  mk(); assert(q.moveTurns('u', 2, z.id, false)); let g = q.games()[0];
  assert.strictEqual(S.computeStats([g], x.id).highTurn, 1); assert.strictEqual(S.computeStats([g], z.id).highTurn, 122);
  assert.deepStrictEqual(g.pl, [x.id, z.id, y.id]); assert.deepStrictEqual(g.so, [x.id, z.id]); assert.strictEqual(g.w, x.id);
  assert(q.moveTurns('u', 2, x.id, false)); assert.deepStrictEqual(q.games()[0].pl, [x.id, y.id]);
  mk(); q.moveTurns('u', 2, z.id, true); g = q.games()[0]; assert.strictEqual(g.w, z.id); assert.strictEqual(g.turns[0].p, x.id); assert.strictEqual(g.turns[4].p, z.id);
  mk(); q.moveTurns('u', 0, z.id, true); assert.deepStrictEqual(q.games()[0].pl, [z.id, y.id]);
  assert(!q.moveTurns('u', 99, x.id)); assert(!q.moveTurns('weg', 0, x.id));
}

// Spiel 2: Anna überwirft (180 darstellen), nicht beendet
const g2 = { id: 'g2', ts: 2000, start: 501, dbl: true, pl: [a.id], done: false, w: null, turns: [
  T(a.id, 501, [[3, 20, 1, -105], [3, 20, -1, -104], [3, 20, 0, -103]]),   // 180
  T(a.id, 321, [[3, 20, 1, -100], [3, 20, 2, -101], [3, 20, 0, -103]]),   // 180 -> 141
  T(a.id, 141, [[3, 20, 0, 0], [3, 20, 0, 0], [3, 20, 0, 0]], true),      // überworfen: nicht gezählt
] };
st.upsertGame(g2);

const sa = S.computeStats(st.games(), a.id);
assert.strictEqual(sa.games, 1);                 // nur beendete Spiele zählen
assert.strictEqual(sa.wins, 1);
assert.strictEqual(sa.c180, 2);
assert.strictEqual(sa.highTurn, 180);
assert.strictEqual(sa.highFinish, 21);
assert.strictEqual(sa.bestLeg, 0);               // kurze Startzahlen unter 301 zählen nicht als bestes Leg
assert.strictEqual(S.computeStats([Object.assign({}, g1, { start: 301 })], a.id).bestLeg, 5);   // 3 + 2 Darts
assert.strictEqual(S.computeStats([g1], a.id, true).bestLeg, 5);   // nach Startzahl gefiltert zählt auch 101
// Angefangene Spiele und Übungsspiele
{
  const m = {}, q = S.createStore({ getItem: k => k in m ? m[k] : null, setItem: (k, v) => { m[k] = v; }, removeItem: k => { delete m[k]; } }), x = q.addPlayer('X'), y = q.addPlayer('Y');
  for (let i = 0; i < 10; i++) q.saveOpen({ id: 'o' + i, gid: 'g' + i });
  q.saveOpen({ id: 'o5', gid: 'neu' });
  assert.deepStrictEqual(q.openGames().map(o => o.id), ['o5', 'o9', 'o8', 'o7', 'o6', 'o4', 'o3', 'o2']);
  q.dropOpen('o9'); q.dropOpen('neu'); assert.strictEqual(q.openGames().length, 6);
  q.upsertGame({ id: 'm', ts: 1, mode: 'bob', pl: [x.id, y.id], turns: [], res: { [x.id]: 40, [y.id]: 30 }, done: true, w: x.id });
  q.removePlayer(y.id, true); assert.deepStrictEqual(q.games()[0].res, { [x.id]: 40 });
}
// Punkte: g1 = 80 + 21 = 101; g2 = 180 + 180 + 0 -> 461 gesamt
assert.strictEqual(sa.points, 461);
assert.strictEqual(sa.darts, 3 + 2 + 9);
assert(Math.abs(sa.avg3 - 461 / 14 * 3) < 1e-9);
// Doppelversuche: Spiel 1 Runde 3: Rest 21 -> kein Doppelversuch; nach S1 Rest 20 -> Versuch D10 Treffer
assert.strictEqual(sa.dblAttempts >= 1, true);
assert.strictEqual(sa.dblHits, 1);
assert.strictEqual(sa.dist.triple, 10);          // 1 in Spiel 1, 9 in Spiel 2 (auch der überworfene Wurf zählt als Wurf)
assert.strictEqual(sa.dist.miss, 1);
assert.strictEqual(sa.favs[0].n, 20);
assert.strictEqual(sa.t20, 10);

const sb = S.computeStats(st.games(), b.id);
assert.strictEqual(sb.games, 1); assert.strictEqual(sb.wins, 0); assert.strictEqual(sb.avg3, 3);

// Heatmap: Punkte nur mit Koordinaten, Filter letzte Spiele
const all = S.heatPoints(sa, 0), last1 = S.heatPoints(sa, 1);

assert(last1.length === 9 && all.length > last1.length);
const bi = S.bias([{ x: 10, y: 0 }, { x: -10, y: 0 }, { x: 10, y: 20 }, { x: -10, y: 20 }]);
assert(Math.abs(bi.x) < 1e-9 && Math.abs(bi.y - 10) < 1e-9 && Math.abs(bi.spread - Math.hypot(10, 10)) < 1e-9);
const grid = S.heatGrid([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 100, y: 100 }], 50, 200, 10);
const mid = grid[25 * 50 + 25], far = grid[(25 + 12) * 50 + 25 + 12];
assert(mid > 0.9 && far > 0 && far < mid);

// Sicherung
const st2 = S.createStore(mem());
assert(st2.importAll(JSON.parse(JSON.stringify(st.exportAll()))));
assert.strictEqual(st2.players().length, 2); assert.strictEqual(st2.games().length, 2);
assert(st2.importAll(st.exportAll())); assert.strictEqual(st2.games().length, 2, 'Import ist idempotent');
assert.strictEqual(st2.importAll({ v: 9 }), false);

// Löschen
st.removePlayer(b.id, true);
assert.strictEqual(st.players().length, 1);
assert.strictEqual(st.games().length, 2);                    // g1 behält Annas Runden
assert.strictEqual(st.games().find(g => g.id === 'g1').turns.length, 2);
st.removePlayer(a.id, true);
assert.strictEqual(st.games().length, 0);

// Checkout-Vorschläge (Double-Out)
{
  const co = (r, d) => (S.checkout(r, d == null ? 3 : d, true) || ['–']).join(' ');
  assert.strictEqual(co(170), 'T20 T20 Bull');
  assert.strictEqual(co(100), 'T20 D20');
  assert.strictEqual(co(60), '20 D20');
  assert.strictEqual(co(81), 'T19 D12');
  assert.strictEqual(co(97), 'T19 D20');
  assert.strictEqual(co(32), 'D16');
  assert.strictEqual(co(50), 'Bull');
  for (const bogey of [169, 168, 166, 165, 163, 162, 159]) assert.strictEqual(S.checkout(bogey, 3, true), null, 'kein Weg für ' + bogey);
  assert.strictEqual(S.checkout(100, 1, true), null, 'mit einem Dart nicht möglich');
  assert.strictEqual(co(41, 1), '–');
  assert.strictEqual(S.checkout(1, 3, true), null);
  // jeder Vorschlag ergibt genau den Rest und endet auf einem Doppel
  const val = l => l === 'Bull' ? 50 : l === '25' ? 25 : l[0] === 'T' ? 3 * +l.slice(1) : l[0] === 'D' ? 2 * +l.slice(1) : +l;
  for (let r = 2; r <= 170; r++) { const p = S.checkout(r, 3, true); if (!p) continue;
    assert.strictEqual(p.reduce((s, l) => s + val(l), 0), r, 'Summe ' + r);
    assert(/^D|^Bull$/.test(p[p.length - 1]), 'Doppel am Ende ' + r); }
  // ohne Double-Out reicht ein beliebiges Feld
  assert.strictEqual(S.checkout(57, 1, false).join(' '), 'T19');
}

// „Ich“-Spieler
{
  const sm = S.createStore(mem()), x = sm.addPlayer('Max'), y = sm.addPlayer('Mia');
  assert.strictEqual(sm.me(), null);
  sm.setMe(y.id); assert.strictEqual(sm.me(), y.id);
  sm.removePlayer(y.id, true); assert.strictEqual(sm.me(), null, 'gelöschter Spieler ist nicht mehr ich');
  assert.strictEqual(sm.players().length, 1 + 0 * x.id.length);
}

// Alte App: Spieler und Summen übernehmen
{
  const seed = require('../legacy-seed.js');
  assert.strictEqual(seed.length, 9);
  const m2 = mem(), s2 = S.createStore(m2);
  s2.addPlayer('arthur');   // gibt es schon -> wird gefunden, nicht doppelt angelegt
  assert.strictEqual(s2.importLegacy(seed), 9);
  assert.strictEqual(s2.players().length, 9);
  const art = s2.players().find(p => p.name === 'arthur');
  assert.strictEqual(s2.legacy(art.id).games, 18);
  assert.strictEqual(s2.legacy(art.id).max, 114);
  s2.importLegacy(seed);   // zweites Mal ändert nichts
  assert.strictEqual(s2.players().length, 9);
  // Sicherung enthält die Altdaten und lässt sich in einen leeren Speicher einspielen
  const s3 = S.createStore(mem());
  assert(s3.importAll(JSON.parse(JSON.stringify(s2.exportAll()))));
  assert.strictEqual(s3.legacy(art.id).wins, 11);
  // Spieler löschen entfernt auch die Altdaten
  s3.removePlayer(art.id, true);
  assert.strictEqual(s3.legacy(art.id), null);
  assert.strictEqual(s3.players().length, 8);
  // Plausibilität der abgetippten Zahlen: Siege <= Spiele, Legs gewonnen <= Legs
  seed.forEach(r => { assert(r.wins <= r.games && r.legsWon <= r.legs, r.name); });
}

// Erweiterte Kennzahlen
{
  const st9 = S.createStore(mem()), pa = st9.addPlayer('Anna'), pb = st9.addPlayer('Ben');
  st9.upsertGame({ id: 'x1', ts: 1000, start: 101, dbl: true, pl: [pa.id, pb.id], done: true, w: pa.id, turns: [
    T(pa.id, 101, [[3, 20, 0, -103], [0, 0, null, null], [1, 20, 5, -130]]),
    T(pb.id, 101, [[1, 1, 3, -120], [1, 1, 4, -110], [1, 1, 5, -100]]),
    T(pa.id, 21, [[1, 1, 2, -120], [2, 10, 60, 150]]),
  ] });
  const sa = S.computeStats(st9.games(), pa.id), a = pa;
  assert.strictEqual(sa.turns, 2);
  assert.strictEqual(sa.busts, 0);
  assert.deepStrictEqual(sa.hist, [0, 1, 0, 0, 1, 0, 0], 'Aufnahmen 21 und 80');
  assert.strictEqual(sa.hist.reduce((x, y) => x + y, 0), sa.turns);
  assert.deepStrictEqual(sa.num[20], { s: 1, d: 0, t: 1 });
  assert.deepStrictEqual(sa.num[10], { s: 0, d: 1, t: 0 });
  assert.strictEqual(sa.pos[0].n, 2); assert.strictEqual(sa.pos[2].n, 1);
  assert.strictEqual(sa.pos[0].p, 60 + 1);                              // erster Pfeil: T20 und S1
  // Doppelversuche je Feld: Rest 20 -> D10 getroffen
  assert.deepStrictEqual(sa.dblBy[10], { a: 1, h: 1 });
  assert.strictEqual(sa.trend[0].win, true);
  assert.deepStrictEqual(sa.form, [true]);
  assert(Math.abs(sa.triPct - 1 / 5 * 100) < 1e-9);
  // Heatmap nach Pfeilnummer
  const h1 = S.heatPoints(sa, 0, 1), h3 = S.heatPoints(sa, 0, 3);
  assert.strictEqual(h1.length + S.heatPoints(sa, 0, 2).length + h3.length, S.heatPoints(sa, 0, 0).length);
  assert(h1.every(p => p.i === 1) && h3.every(p => p.i === 3));
  // Zeitraum
  const now = new Date(2026, 5, 15, 14, 0, 0).getTime(), day = 864e5;
  const gs = [{ ts: now - 40 * day }, { ts: now - 10 * day }, { ts: now - 2 * day }, { ts: now - 3600e3 }];
  assert.strictEqual(S.filterGames(gs, 'all', now).length, 4);
  assert.strictEqual(S.filterGames(gs, '30', now).length, 3);
  assert.strictEqual(S.filterGames(gs, '7', now).length, 2);
  assert.strictEqual(S.filterGames(gs, 'today', now).length, 1);
  // Vergleich mit Altdaten
  const m = S.metrics(S.computeStats([], a.id), { games: 5, wins: 2, avg: 27.5, dbl: 4, tri: 6, c60: 3, c180: 1, max: 100, maxCo: 40 });
  assert.strictEqual(m.games, 5); assert.strictEqual(m.avg, null, 'ohne Darts kein Schnitt'); assert.strictEqual(m.winPct, 40);
  assert.strictEqual(m.c60, 3); assert.strictEqual(m.highFinish, 40);
  const m0 = S.metrics(S.computeStats([], a.id), null);
  assert.strictEqual(m0.avg, null); assert.strictEqual(m0.winPct, null);
}

// Single-Out für einzelne Spieler trotz Double-Out
{
  const m = {}, st = S.createStore({ getItem: k => k in m ? m[k] : null, setItem: (k, v) => { m[k] = v; } });
  const a = st.addPlayer('A'), b = st.addPlayer('B'); st.setFlag(b.id, 'so', true);
  assert.deepStrictEqual(st.players().map(p => !!p.so), [false, true]);
  const g = { id: 'g', ts: 1, start: 301, dbl: true, so: [b.id], pl: [a.id, b.id], done: true, w: b.id,
    turns: [{ p: a.id, s: 20, d: [[1, 5, null, null]], b: 0 }, { p: b.id, s: 20, d: [[1, 20, null, null]], b: 0 }] };
  assert(S.needsDouble(g, a.id) && !S.needsDouble(g, b.id));
  assert(S.needsDouble({ dbl: true }, a.id) && !S.needsDouble({ dbl: false }, a.id));
  const sa = S.computeStats([g], a.id), sb = S.computeStats([g], b.id);
  assert.strictEqual(sa.dblAttempts, 1); assert.strictEqual(sb.dblAttempts, 0); assert.strictEqual(sb.highFinish, 20);
  const m2 = {}, s2 = S.createStore({ getItem: k => k in m2 ? m2[k] : null, setItem: (k, v) => { m2[k] = v; } });
  s2.importAll(st.exportAll()); assert.deepStrictEqual(s2.players().map(p => !!p.so), [false, true]);
  st.setFlag(b.id, 'so', false); assert(!st.players()[1].so);
}

// Alte Summen werden mit den neuen Spielen verrechnet
{
  const seed = require('../legacy-seed.js'), lg = seed.find(r => r.name === 'Arthur');
  const g = { id: 'n', ts: 1, start: 101, dbl: true, pl: ['a'], done: true, w: 'a', turns: [T('a', 101, [[3, 20, 0, 0], [1, 1, 0, 0], [1, 20, 0, 0]]), T('a', 20, [[2, 10, 0, 0]])] };
  const st = S.computeStats([g], 'a'), only = S.merge(S.computeStats([], 'a'), lg), both = S.merge(st, lg);
  assert(Math.abs(only.avg3 - 29.64) < 1e-6 && Math.abs(only.first9 - 37.58) < 1e-6 && Math.abs(only.dblPct - 8.9) < 0.01 && Math.abs(only.triPct - 6.99) < 0.01);
  assert.strictEqual(both.darts, 815 + 4); assert.strictEqual(both.games, 19); assert.strictEqual(both.wins, 12);
  assert.strictEqual(both.dblAttempts, 146 + 2); assert.strictEqual(both.triples, 57 + 1); assert.strictEqual(both.bestLeg, 25, '101 zählt nicht als bestes Leg');
  assert.strictEqual(S.merge(S.computeStats([Object.assign({}, g, { start: 301 })], 'a'), lg).bestLeg, 4);
  assert(both.avg3 > 29.64 && both.avg3 < st.avg3); assert.strictEqual(st.games, 1, 'Ausgangswerte bleiben unverändert');
}

// Nicht ordentlich beendete Spiele: Sieg erkennen oder nachtragen
{
  const s = S.createStore(mem()), a = s.addPlayer('A'), b = s.addPlayer('B'), base = { start: 101, dbl: true, so: [b.id], pl: [a.id, b.id], done: false, w: null };
  s.upsertGame({ ...base, id: '1', ts: 1, turns: [T(a.id, 40, [[2, 20, 0, 0]])] });              // Finish mit Doppel
  s.upsertGame({ ...base, id: '2', ts: 2, turns: [T(b.id, 20, [[1, 20, 0, 0]])] });              // Single-Out-Spieler
  s.upsertGame({ ...base, id: '3', ts: 3, turns: [T(a.id, 20, [[1, 20, 0, 0]])] });              // kein gültiges Finish
  s.upsertGame({ ...base, id: '4', ts: 4, turns: [T(b.id, 60, [[1, 20, 0, 0]])] });
  assert.strictEqual(s.repairWins(), 2); assert.strictEqual(s.repairWins(), 0);
  assert.deepStrictEqual(s.games().map(g => g.w), [a.id, b.id, null, null]);
  s.setWinner('4', b.id); const sb = S.computeStats(s.games(), b.id);
  assert.strictEqual(sb.wins, 2); assert.strictEqual(sb.highFinish, 20, 'nachgetragener Sieg zählt nicht als Finish'); assert.strictEqual(sb.bestLeg, 0);
}

console.log('Statistik-Tests bestanden');
