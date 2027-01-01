// Abgleich zwischen mehreren Geräten gegen einen nachgebauten Online-Speicher
const assert = require('assert'), S = require('../stats.js'), C = require('../cloud.js'), seed = require('../legacy-seed.js');
const mem = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, m }; };
let clock = 1e12;
const server = () => { const d = {}; return { d, fail: false, pushes: 0,
  async pull(s) { if (this.fail) throw { code: 'unavailable' }; return Object.values(d).filter(r => r.u > s).sort((a, b) => a.u - b.u).map(r => ({ ...r })); },
  async push(rows) { if (this.fail) throw { code: 'unavailable' }; clock += 1000; this.pushes += rows.length; rows.forEach(r => { d[r.k] = { ...r, u: clock }; }); } }; };
const device = (sv, seeded) => { const ls = mem(), st = S.createStore(ls), sy = C.createSync(ls, sv); if (seeded) st.importLegacy(seed); return { ls, st, sync: (pull = true, idle) => sy.run('u1', pull, idle), sy }; };
const game = (id, ts, pl, n = 1) => ({ id, ts, start: 501, dbl: true, so: [], pl, done: false, w: null, turns: Array.from({ length: n }, (_, i) => ({ p: pl[i % pl.length], s: 501, d: [[1, 20, 1.5, -100]], b: 0 })) });
const id = (dv, n) => dv.st.players().find(p => p.name === n).id, names = dv => dv.st.players().map(p => p.name).sort();

(async () => {
  // Handy mit alten Summen, danach ein neues Gerät mit eigenen vorbelegten Spielern
  const sv = server(), A = device(sv, true), B = device(sv, true);
  A.st.setMe(id(A, 'Arthur')); A.st.setFlag(id(A, 'Birgit'), 'so', true); A.st.renamePlayer(id(A, 'Zoe'), 'Zoé'); A.st.removePlayer(id(A, 'Felix'), true);
  A.st.upsertGame(game('g1', 1, [id(A, 'Arthur'), id(A, 'Birgit')], 2));
  assert.strictEqual((await A.sync()).pushed, 8 + 1 + 1);
  assert.strictEqual((await A.sync()).pushed, 0, 'ohne Änderung wird nichts geschrieben');
  B.st.upsertGame(game('g2', 2, [id(B, 'Birgit'), id(B, 'Levi')], 2));
  assert.strictEqual((await B.sync()).changed, true);
  assert.deepStrictEqual(names(B), names(A), 'keine doppelten, umbenannten oder gelöschten Spieler');
  assert.strictEqual(id(B, 'Birgit'), id(A, 'Birgit')); assert.strictEqual(B.st.me(), id(A, 'Arthur'));
  assert.strictEqual(B.st.players().find(p => p.name === 'Birgit').so, 1); assert.strictEqual(B.st.legacy(id(B, 'Birgit')).games, 7);
  assert.strictEqual(B.st.games().length, 2); assert.strictEqual(S.computeStats(B.st.games(), id(B, 'Birgit')).turns, 2, 'Spiel vom zweiten Gerät zählt für dieselbe Birgit');
  await A.sync(); assert.deepStrictEqual(A.st.games(), B.st.games()); assert.deepStrictEqual(names(A), names(B));

  // Löschen und ändern kommt drüben an, nichts kehrt zurück
  A.st.removeGame('g1'); B.st.setWinner('g2', id(B, 'Birgit')); await A.sync(); await B.sync(); await A.sync(); await B.sync();
  for (const x of [A, B]) { assert.deepStrictEqual(x.st.games().map(g => g.id), ['g2']); assert.strictEqual(x.st.games()[0].w, id(A, 'Birgit')); }
  A.st.removePlayer(id(A, 'Levi'), true); await A.sync(); await B.sync(); assert(!names(B).includes('Levi'));

  // Gleicher neuer Name auf beiden Geräten, beide spielen damit
  A.st.addPlayer('Tom'); B.st.addPlayer('Tom'); A.st.upsertGame(game('t1', 5, [id(A, 'Tom')])); B.st.upsertGame(game('t2', 6, [id(B, 'Tom')]));
  await A.sync(false); await B.sync(false);                        // beide laden hoch, ohne voneinander zu wissen
  B.st.upsertGame(game('t3', 7, [id(B, 'Tom')]));
  for (let i = 0; i < 3; i++) { await A.sync(); await B.sync(); }
  for (const x of [A, B]) { assert.strictEqual(names(x).filter(n => n === 'Tom').length, 1); assert.strictEqual(S.computeStats(x.st.games(), id(x, 'Tom')).turns, 3); }
  assert.strictEqual(id(A, 'Tom'), id(B, 'Tom'));
  const p0 = sv.pushes; await A.sync(); await B.sync(); assert.strictEqual(sv.pushes, p0, 'kommt zur Ruhe');

  // Kein Netz: Änderungen bleiben und werden nachgeholt
  sv.fail = true; A.st.upsertGame(game('n1', 9, [id(A, 'Tom')])); await assert.rejects(A.sync()); sv.fail = false;
  assert(A.st.games().some(g => g.id === 'n1')); await A.sync(); await B.sync(); assert(B.st.games().some(g => g.id === 'n1'));

  // Browserdaten gelöscht: alles kommt aus dem Konto zurück
  const N = device(sv, true); await N.sync(); assert.deepStrictEqual(names(N), names(A)); assert.deepStrictEqual(N.st.games(), A.st.games());

  // Während eines Spiels: nur hochladen; startet es mitten im Abruf, bleibt der lokale Stand unberührt
  const F = device(sv, true), f0 = JSON.stringify(F.ls.m); assert.strictEqual((await F.sync(false)).pushed, 0); assert.strictEqual((await F.sync(true, () => false)).later, true); assert.strictEqual(JSON.stringify(F.ls.m), f0);

  // Mehr als 400 Spiele: lokal gekürzt, online bleibt alles
  const v2 = server(), G = device(v2); G.st.addPlayer('X'); for (let i = 0; i < 400; i++) G.st.upsertGame(game('m' + i, i, [id(G, 'X')])); await G.sync();
  for (let i = 400; i < 405; i++) G.st.upsertGame(game('m' + i, i, [id(G, 'X')])); await G.sync();
  assert.strictEqual(G.st.games().length, 400); assert.strictEqual(Object.values(v2.d).filter(r => r.k[0] === 'g' && !r.del).length, 405);

  // Kaputte Einträge werden übergangen; anderes Konto beginnt neu
  sv.d['g:x'] = { k: 'g:x', j: '{"id":"x"}', del: false, u: ++clock }; sv.d['p:y'] = { k: 'p:y', j: 'kaputt', del: false, u: ++clock }; await A.sync(); assert(!A.st.games().some(g => g.id === 'x'));
  const v3 = server(); await C.createSync(A.ls, v3).run('u2', true); assert.strictEqual(Object.keys(v3.d).filter(k => k[0] === 'g').length, A.st.games().length);
  assert(/Pop-ups/.test(C.errorText({ code: 'auth/popup-blocked' })) && /Regeln/.test(C.errorText({ code: 'permission-denied' })));
  assert(/kein Netz/.test(C.errorText({ code: 'unknown', message: 'Failed to fetch' })) && /Anmeldung/.test(C.errorText({ code: 'auth/internal-error' })));
  console.log('Abgleich-Tests bestanden');
})().catch(e => { console.error(e); process.exit(1); });

// Fehlerprotokoll teilen: nur Änderungen übertragen, Verschwundenes löschen, Ausschalten räumt auf
(async () => {
  const A = require('assert'), m = {}, ls = { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = v; }, removeItem: k => { delete m[k]; } };
  const on = {}; let puts = 0, l = [{ id: 'a', ts: 1 }, { id: 'b', ts: 2, img: { ref: 'x' } }];
  const P = { b: { ref: 'x' }, c: { ref: 'y'.repeat(900000) } }, T = 86400000; let geholt = 0, stop = null;
  const s = require('../cloud.js').createLogShare(ls, { logPut: async (c, k, j) => { puts++; on[k] = j; if (stop) stop(); }, logDel: async (c, ks) => { ks.forEach(k => delete on[k]); } }, async () => l, async id => { geholt++; return P[id]; });
  l = [{ id: 'a', ts: 1 }, { id: 'b', ts: 2, pic: 1 }];
  A.strictEqual(await s.run('u1', {}), null, 'ohne Einschalten nichts hochladen');
  const code = s.start('u1').code; A(/^[0-9a-f]{32}$/.test(code)); A.strictEqual(s.start('u1').code, code);
  await s.run('u1', {}, { wait: true }); A.deepStrictEqual(Object.keys(on), ['m1970-01-01_0']); A.strictEqual(s.state().wait, 1, 'Bild wartet auf WLAN');
  await s.run('u1', {}); A.deepStrictEqual(Object.keys(on).sort(), ['i_b', 'm1970-01-01_0']); A.strictEqual(puts, 2); A.deepStrictEqual(JSON.parse(on.i_b), { id: 'b', ts: 2, img: { ref: 'x' } });
  await s.run('u1', {}); A.strictEqual(puts, 2, 'nichts doppelt'); A.strictEqual(geholt, 1, 'Bilder nicht unnötig laden');
  l.push({ id: 'd', ts: T }); await s.run('u1', {}); A.strictEqual(puts, 3, 'nur der neue Tag');
  l[1].fix = { to: 'T20' }; await s.run('u1', {}); A.strictEqual(puts, 4); A(/T20/.test(on.i_b), 'spätere Korrektur');
  A.strictEqual(await s.run('u2', {}), null, 'anderes Konto'); A.notStrictEqual(JSON.stringify(s.state()).indexOf(code), -1);
  l = [{ id: 'a', ts: 1 }, { id: 'c', ts: 3, pic: 1 }];
  await s.run('u1', {}); A.deepStrictEqual(Object.keys(on).sort(), ['i_c', 'm1970-01-01_0']); A(on.i_c.length < 2000, 'zu großes Bild weglassen');
  l.push({ id: 'b', ts: 4, pic: 1 }); stop = () => ls.removeItem('dart.logShare'); await s.run('u1', {}); stop = null; A(!('i_b' in on), 'beim Ausschalten nichts liegen lassen');
  s.start('u1'); await s.run('u1', {}); await s.stop(); A.deepStrictEqual(on, {}); A.strictEqual(s.state(), null);
  // Code im Konto hinterlegen und am PC lesen
  const pushed = [], s3 = require('../cloud.js').createLogShare(ls, { push: async r => pushed.push(...r), logPut: async (c, k, j) => { on[k] = j; }, logDel: async (c, ks) => ks.forEach(k => delete on[k]) }, async () => l, async id => P[id]);
  const c3 = s3.start('u1').code; await s3.run('u1', {}); await s3.run('u1', {}); A.strictEqual(pushed.length, 1); A.strictEqual(JSON.parse(pushed[0].j), c3);
  on.t_pc = JSON.stringify({ log: [{ id: 'tip_c', kind: 'tip', of: 'c' }] });
  const rd = require('../cloud.js').createLogReader({ apiKey: 'k', projectId: 'p' }, async u => { const m = u.match(/\/e\/([^?]+)/); return { ok: true, json: async () => m ? { fields: { j: { stringValue: on[decodeURIComponent(m[1])] } } } : { documents: Object.keys(on).map(k => ({ name: 'x/e/' + k })) } }; });
  const ro = await rd.open(c3, 't_pc'); A(ro.open.length && !ro.open.some(e => e.id === 'c')); A.strictEqual(ro.mine.length, 1); A.strictEqual(ro.done, 1);
  await s3.stop(['t_pc']); A.deepStrictEqual(on, {}); A.strictEqual(pushed[1].del, true);
  const C2 = mem => ({ getItem: k => k in mem ? mem[k] : null, setItem: (k, v) => { mem[k] = v; }, removeItem: k => { delete mem[k]; } }), pc = {};
  await require('../cloud.js').createSync(C2(pc), { pull: async () => [{ k: 'share', j: JSON.stringify(c3), del: false, u: 5 }], push: async () => {} }).run('u1', true); A.deepStrictEqual(JSON.parse(pc['dart.shareCode']), { uid: 'u1', code: c3 });
  console.log('Protokoll teilen: Tests bestanden');
})().catch(e => { console.error(e); process.exit(1); });
