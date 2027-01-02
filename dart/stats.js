/* Spieler, gespeicherte Spiele und Statistiken (ohne DOM, testbar in Node).
   Datenformat:
   Spieler: {id, name, so: 1 wenn er trotz Double-Out mit jedem Feld beenden darf, fun: 1 für mehr Kommentare}
   Spiel:   {id, ts, start, dbl, so:[ids mit Single-Out trotz dbl], pl:[ids], turns:[Runde], done, w}
   Runde:   {p: Spieler-id, s: Restpunkte vor der Runde, d:[[m,n,x,y],...], b: 1 wenn überworfen}
   Wurf:    [Multiplikator, Zahl, x_mm, y_mm]  (x,y nur bei Kamera-Erkennung, sonst null) */
(function (root) {
  'use strict';

  function pts(m, n) { return !m || !n ? 0 : n === 25 ? (m >= 2 ? 50 : 25) : m * n; }
  function isDoubleChance(rem) { return rem === 50 || (rem >= 2 && rem <= 40 && rem % 2 === 0); }

  // Muss dieser Spieler im Spiel g mit einem Doppel beenden?
  function needsDouble(g, pid) { return !!g.dbl && !(g.so && g.so.indexOf(pid) >= 0); }

  // Beendet diese Aufnahme das Leg?
  function turnWins(g, t) {
    var rem = t.s, l = t.d[t.d.length - 1]; if (!l || t.b) return false;
    t.d.forEach(function (d) { rem -= pts(d[0], d[1]); });
    return rem === 0 && (!needsDouble(g, t.p) || l[0] === 2);
  }

  // ---------- Speicher ----------
  function createStore(storage) {
    function read(k, def) { try { var v = storage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } }
    function write(k, v) { try { storage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
    function newId(prefix) { return prefix + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36); }
    // Gelöschtes merken, damit es auch aus dem Online-Speicher verschwindet
    function gone(keys) { if (keys.length) write('dart.gone', read('dart.gone', []).concat(keys).slice(-1000)); }
    var api = {
      players: function () { return read('dart.players', []); },
      addPlayer: function (name) {
        name = String(name || '').trim().slice(0, 20);
        if (!name) return null;
        var list = api.players(), low = name.toLowerCase();
        for (var i = 0; i < list.length; i++) if (list[i].name.toLowerCase() === low) return list[i];
        var p = { id: newId('p'), name: name };
        list.push(p); write('dart.players', list);
        return p;
      },
      renamePlayer: function (id, name) {
        name = String(name || '').trim().slice(0, 20); if (!name) return false;
        var list = api.players();
        list.forEach(function (p) { if (p.id === id) p.name = name; });
        return write('dart.players', list);
      },
      setFlag: function (id, key, on) {
        var list = api.players();
        list.forEach(function (p) { if (p.id === id) { if (on) p[key] = 1; else delete p[key]; } });
        return write('dart.players', list);
      },
      // Spieler entfernen; deleteData=true löscht auch seine Würfe aus allen Spielen
      removePlayer: function (id, deleteData) {
        write('dart.players', api.players().filter(function (p) { return p.id !== id; })); gone(['p:' + id]);
        var lg = read('dart.legacy', {}); if (lg[id]) { delete lg[id]; write('dart.legacy', lg); }
        if (read('dart.me', null) === id) write('dart.me', null);
        if (deleteData) {
          var games = api.games().map(function (g) {
            g.turns = g.turns.filter(function (t) { return t.p !== id; });
            g.pl = g.pl.filter(function (x) { return x !== id; });
            if (g.w === id) g.w = null;
            if (g.res) delete g.res[id];
            return g;
          }).filter(function (g) { if (g.mode && g.pl.length) return true; if (!g.turns.length) gone(['g:' + g.id]); return g.turns.length > 0; });
          write('dart.games', games);
        }
      },
      games: function () { return read('dart.games', []); },
      // Angefangene Spiele mit vollem Verlauf, neuestes zuerst (nur auf diesem Gerät)
      openGames: function () { return read('dart.open', []); },
      saveOpen: function (o) { return write('dart.open', [o].concat(api.openGames().filter(function (x) { return x.id !== o.id; })).slice(0, 8)); },
      dropOpen: function (id) {
        var l = api.openGames(), rest = l.filter(function (x) { return x.id !== id && x.gid !== id; });
        if (rest.length < l.length) write('dart.open', rest);
      },
      upsertGame: function (g) {
        var games = api.games(), found = false;
        for (var i = 0; i < games.length; i++) if (games[i].id === g.id) { games[i] = g; found = true; }
        if (!found) games.push(g);
        if (games.length > 400) games = games.slice(games.length - 400);
        return write('dart.games', games);
      },
      removeGame: function (id) {
        var gs = api.games(), rest = gs.filter(function (g) { return g.id !== id; });
        if (rest.length < gs.length) { write('dart.games', rest); gone(['g:' + id]); }
      },
      // Sieger nachtragen, wenn ein Spiel nicht ordentlich beendet wurde
      setWinner: function (id, pid) {
        return write('dart.games', api.games().map(function (g) { if (g.id === id && g.pl.indexOf(pid) >= 0) { g.done = true; g.w = pid; } return g; }));
      },
      // Aufnahme i einem anderen Spieler zuordnen; rest=true nimmt auch alle späteren Aufnahmen desselben Spielers mit
      moveTurns: function (id, i, pid, rest) {
        var ok = false, gs = api.games();
        gs.forEach(function (g) {
          var t = g.id === id && g.turns[i], from = t && t.p; if (!t || from === pid) return;
          g.turns.forEach(function (q, k) { if (k === i || (rest && k > i && q.p === from)) q.p = pid; });
          var last = g.turns[g.turns.length - 1], so = g.so || [];
          if (g.pl.indexOf(pid) < 0) { g.pl.splice(g.pl.indexOf(from) + 1, 0, pid); if (so.indexOf(from) >= 0) g.so = so.concat(pid); }
          if (!g.turns.some(function (q) { return q.p === from; })) g.pl = g.pl.filter(function (x) { return x !== from; });
          if (g.done && g.w === from && (last.p === pid || g.pl.indexOf(from) < 0)) g.w = pid;
          ok = true;
        });
        return ok && write('dart.games', gs);
      },
      // Offene Spiele, deren letzter Wurf ein Finish war, sind gewonnen
      repairWins: function () {
        var n = 0, gs = api.games();
        gs.forEach(function (g) { var t = g.turns[g.turns.length - 1]; if (!g.done && t && turnWins(g, t)) { g.done = true; g.w = t.p; n++; } });
        if (n) write('dart.games', gs);
        return n;
      },
      newGameId: function () { return newId('g'); },
      // „Ich“: dieser Spieler steht in der Statistik immer zuerst
      me: function () { var id = read('dart.me', null); return api.players().some(function (p) { return p.id === id; }) ? id : null; },
      setMe: function (id) { return write('dart.me', id); },
      selection: function () { return read('dart.sel', []); },
      setSelection: function (ids) { write('dart.sel', ids); },
      // Summen aus der alten App (nur Zahlen pro Spieler, keine einzelnen Würfe)
      legacy: function (pid) { return read('dart.legacy', {})[pid] || null; },
      // Spieler nach Namen anlegen oder finden und ihre alten Summen daran hängen. Mehrfaches Aufrufen ändert nichts.
      importLegacy: function (seed) {
        var n = 0;
        (seed || []).forEach(function (r) {
          var p = r && api.addPlayer(r.name); if (!p) return;
          var o = {}; Object.keys(r).forEach(function (k) { if (k !== 'name') o[k] = r[k]; });
          var m = read('dart.legacy', {}); m[p.id] = o; write('dart.legacy', m); n++;
        });
        return n;
      },
      exportAll: function () { return { v: 1, players: api.players(), games: api.games(), legacy: read('dart.legacy', {}) }; },
      // Sicherung einspielen (fügt zusammen, überschreibt nichts Vorhandenes mit gleicher id)
      importAll: function (obj) {
        if (!obj || obj.v !== 1 || !Array.isArray(obj.players) || !Array.isArray(obj.games)) return false;
        var pl = api.players(), have = {}, gs = api.games(), hg = {};
        pl.forEach(function (p) { have[p.id] = 1; }); gs.forEach(function (g) { hg[g.id] = 1; });
        obj.players.forEach(function (p) { if (p && p.id && p.name && !have[p.id]) { var np = { id: String(p.id), name: String(p.name).slice(0, 20) }; if (p.so) np.so = 1; if (p.fun) np.fun = 1; pl.push(np); } });
        obj.games.forEach(function (g) { if (g && g.id && Array.isArray(g.turns) && !hg[g.id]) gs.push(g); });
        gs.sort(function (a, b) { return a.ts - b.ts; });
        if (obj.legacy && typeof obj.legacy === 'object') {
          var lg = read('dart.legacy', {});
          Object.keys(obj.legacy).forEach(function (id) { if (!lg[id] && obj.legacy[id] && typeof obj.legacy[id] === 'object') lg[id] = obj.legacy[id]; });
          write('dart.legacy', lg);
        }
        return write('dart.players', pl) && write('dart.games', gs);
      }
    };
    return api;
  }

  // ---------- Kennzahlen ----------
  function computeStats(games, pid, short) {
    var s = {
      games: 0, wins: 0, winPct: 0, darts: 0, points: 0, avg3: 0, first9: 0,
      highTurn: 0, c180: 0, c140: 0, c100: 0, c60: 0, highFinish: 0, avgFinish: 0, bestLeg: 0,
      dblAttempts: 0, dblHits: 0, dblPct: 0,
      dist: { miss: 0, single: 0, double: 0, triple: 0, bull25: 0, bull50: 0 },
      fields: {}, favs: [], trend: [], heatGames: [], t20: 0, t20Pct: 0,
      turns: 0, busts: 0, hist: [0, 0, 0, 0, 0, 0, 0],          // Aufnahmen nach Punkten: 0-19, 20-39, 40-59, 60-79, 80-99, 100-139, 140+
      pos: [{ p: 0, n: 0 }, { p: 0, n: 0 }, { p: 0, n: 0 }],     // Punkte und Darts je Pfeil 1/2/3 einer Aufnahme
      num: {}, dblBy: {}, triPct: 0, form: []                     // Treffer je Zahl {s,d,t}, Doppel je Feld {a,h}, letzte Spiele (true = Sieg)
    };
    var p9 = 0, d9 = 0, finishes = [], bestLeg = Infinity;
    games.forEach(function (g) {
      var mine = g.turns.filter(function (t) { return t.p === pid; });
      if (!mine.length) return;
      var dbl = needsDouble(g, pid);
      if (g.done) { s.games++; if (g.w === pid) s.wins++; }
      var gp = 0, gd = 0, heat = [], da0 = s.dblAttempts, dh0 = s.dblHits;
      mine.forEach(function (t, ti) {
        var total = 0, rem = t.s;
        t.d.forEach(function (d, di) {
          var m = d[0], n = d[1], pt = pts(m, n);
          if (dbl && isDoubleChance(rem)) {
            var hit = rem - pt === 0 && m === 2, dk = rem === 50 ? 25 : rem / 2, db = s.dblBy[dk] || (s.dblBy[dk] = { a: 0, h: 0 });
            s.dblAttempts++; db.a++;
            if (hit) { s.dblHits++; db.h++; }
          }
          if (di < 3) { s.pos[di].n++; if (!t.b) s.pos[di].p += pt; }
          if (m && n) { var nm = s.num[n] || (s.num[n] = { s: 0, d: 0, t: 0 }); if (m === 1) nm.s++; else if (m === 2 || n === 25) nm.d++; else nm.t++; }
          var nr = rem - pt;
          if (nr >= 0 && !(dbl && nr === 1)) rem = nr;
          if (!m || !n) s.dist.miss++;
          else if (n === 25) { if (m >= 2) s.dist.bull50++; else s.dist.bull25++; }
          else if (m === 1) s.dist.single++; else if (m === 2) s.dist.double++; else s.dist.triple++;
          if (n) s.fields[n] = (s.fields[n] || 0) + 1;
          if (m === 3 && n === 20) s.t20++;
          if (d[2] != null && d[3] != null) heat.push({ x: d[2], y: d[3], i: di + 1, m: m, n: n, ts: g.ts });
          total += pt;
        });
        var scored = t.b ? 0 : total;
        gp += scored; gd += t.d.length;
        s.points += scored; s.darts += t.d.length; s.turns++; if (t.b) s.busts++;
        s.hist[scored < 20 ? 0 : scored < 40 ? 1 : scored < 60 ? 2 : scored < 80 ? 3 : scored < 100 ? 4 : scored < 140 ? 5 : 6]++;
        if (scored > s.highTurn) s.highTurn = scored;
        if (scored === 180) s.c180++;
        if (scored >= 140) s.c140++;
        if (scored >= 100) s.c100++;
        if (scored >= 60) s.c60++;
        if (ti < 3) { p9 += scored; d9 += t.d.length; }
      });
      // von Hand eingetragene Sieger haben keinen letzten Wurf: kein Finish und kein bestes Leg daraus ableiten
      var last = mine[mine.length - 1];
      if (g.done && g.w === pid && turnWins(g, last)) {
        finishes.push(last.s);
        if (last.s > s.highFinish) s.highFinish = last.s;
        if (gd < bestLeg && (short || g.start >= 301)) bestLeg = gd;
      }
      if (g.done) { s.form.push(g.w === pid); }
      if (gd) s.trend.push({ ts: g.ts, avg: gp / gd * 3, a: s.dblAttempts - da0, h: s.dblHits - dh0, win: !!(g.done && g.w === pid) });
      s.heatGames.push({ ts: g.ts, pts: heat });
    });
    s.avg3 = s.darts ? s.points / s.darts * 3 : 0;
    s.p9 = p9; s.d9 = d9; s.first9 = d9 ? p9 / d9 * 3 : 0;
    s.winPct = s.games ? s.wins / s.games * 100 : 0;
    s.avgFinish = finishes.length ? finishes.reduce(function (a, b) { return a + b; }, 0) / finishes.length : 0;
    s.bestLeg = bestLeg === Infinity ? 0 : bestLeg;
    s.dblPct = s.dblAttempts ? s.dblHits / s.dblAttempts * 100 : 0;
    s.t20Pct = s.darts ? s.t20 / s.darts * 100 : 0;
    s.triPct = s.darts ? s.dist.triple / s.darts * 100 : 0;
    s.form = s.form.slice(-5);
    s.favs = Object.keys(s.fields).map(function (k) { return { n: +k, count: s.fields[k] }; })
      .sort(function (a, b) { return b.count - a.count || a.n - b.n; }).slice(0, 5);
    s.trend = s.trend.slice(-30);
    return s;
  }

  // Würfe mit Position (für die Heatmap); lastN = nur die letzten N Spiele (0 = alle); pos = nur Pfeil 1, 2 oder 3 (0 = alle)
  function heatPoints(stats, lastN, pos) {
    var g = stats.heatGames;
    if (lastN > 0) g = g.slice(-lastN);
    var out = [];
    g.forEach(function (x) { out = out.concat(x.pts); });
    if (pos > 0) out = out.filter(function (p) { return p.i === pos; });
    return out;
  }

  // Checkout-Vorschlag: kürzester Weg mit üblichen Feldern; null, wenn es mit den übrigen Darts nicht geht
  var CO = null;
  function coTargets() {
    if (CO) return CO;
    var single = [], fin = [], i;
    for (i = 1; i <= 20; i++) {
      single.push({ l: String(i), v: i, p: 0 });
      single.push({ l: 'T' + i, v: 3 * i, p: i === 20 ? 1 : i === 19 ? 1.5 : i === 18 ? 2 : i === 17 ? 2.5 : i === 16 ? 3 : 4 + (20 - i) * 0.05 });
      single.push({ l: 'D' + i, v: 2 * i, p: 3 });
    }
    single.push({ l: '25', v: 25, p: 3 }); single.push({ l: 'Bull', v: 50, p: 4 });
    var dpref = { 16: 0, 20: 0.2, 8: 0.6, 18: 0.6, 12: 0.6, 10: 0.6, 4: 0.9, 14: 1, 6: 1, 2: 1.2 };
    for (i = 1; i <= 20; i++) fin.push({ l: 'D' + i, v: 2 * i, p: dpref[i] != null ? dpref[i] : 1.5 });
    fin.push({ l: 'Bull', v: 50, p: 2 });
    CO = { all: single, dbl: fin };
    return CO;
  }
  function checkout(rem, darts, dbl) {
    if (!(rem > 0) || rem > 180 || !(darts >= 1)) return null;
    var T = coTargets(), last = dbl ? T.dbl : T.all, best = null, n, a, b, c;
    function take(path, p) { if (!best || p < best.p) best = { path: path, p: p }; }
    for (n = 1; n <= Math.min(3, darts) && !best; n++) {
      for (c = 0; c < last.length; c++) {
        var z = last[c];
        if (n === 1) { if (z.v === rem) take([z.l], z.p); continue; }
        for (a = 0; a < T.all.length; a++) {
          var x = T.all[a];
          if (n === 2) { if (x.v + z.v === rem) take([x.l, z.l], x.p + z.p); continue; }
          for (b = 0; b < T.all.length; b++) { var y = T.all[b]; if (x.v + y.v + z.v === rem) take([x.l, y.l, z.l], x.p + y.p + z.p); }
        }
      }
    }
    if (!best) return null;
    // Aufbau-Darts in üblicher Reihenfolge: höchster Wert zuerst, das Doppel bleibt am Ende
    var val = function (l) { return l === 'Bull' ? 50 : l === '25' ? 25 : l[0] === 'T' ? 3 * +l.slice(1) : l[0] === 'D' ? 2 * +l.slice(1) : +l; };
    var setup = best.path.slice(0, -1).sort(function (x, y) { return val(y) - val(x); });
    return setup.concat(best.path.slice(-1));
  }

  // Zeitraum-Filter für die Statistik: 'all' | '30' | '7' | 'today'
  function filterGames(games, period, now) {
    now = now || Date.now();
    var from = 0;
    if (period === 'today') { var d = new Date(now); d.setHours(0, 0, 0, 0); from = d.getTime(); }
    else if (period === '7') from = now - 7 * 864e5;
    else if (period === '30') from = now - 30 * 864e5;
    return from ? games.filter(function (g) { return g.ts >= from; }) : games;
  }

  // Summen der alten App einrechnen. Dort gibt es nur Schnitte und Quoten je Spieler; daraus ergeben sich die Anzahlen:
  // Darts = Pfeile je Spiel x Spiele, Punkte = Ø x Darts / 3, Versuche aufs Finish = gewonnene Legs / Checkout-Quote.
  // First 9 wird mit 9 Darts je Leg gewichtet (Näherung). Triple 20 und Überworfen kennt die alte App nicht.
  function merge(st, lg) {
    var o = {}, k; for (k in st) o[k] = st[k];
    o.newDarts = st.darts; o.triples = st.dist.triple;
    if (lg) {
      var d = Math.round((lg.darts || 0) * (lg.games || 0)), n9 = Math.min(d, 9 * (lg.legs || lg.games || 0));
      o.games += lg.games || 0; o.wins += lg.wins || 0;
      o.darts += d; o.points += (lg.avg || 0) * d / 3;
      o.d9 += n9; o.p9 += (lg.first9 || 0) * n9 / 3;
      o.triples += Math.round((lg.tri || 0) * d / 100);
      if (lg.coPct) { o.dblHits += lg.legsWon || 0; o.dblAttempts += Math.round((lg.legsWon || 0) / lg.coPct * 100); }
      ['c60', 'c100', 'c140', 'c180'].forEach(function (c) { o[c] += lg[c] || 0; });
      o.highTurn = Math.max(o.highTurn, lg.max || 0); o.highFinish = Math.max(o.highFinish, lg.maxCo || 0);
      if (lg.minDarts) o.bestLeg = o.bestLeg ? Math.min(o.bestLeg, lg.minDarts) : lg.minDarts;
    }
    o.avg3 = o.darts ? o.points / o.darts * 3 : 0; o.first9 = o.d9 ? o.p9 / o.d9 * 3 : 0;
    o.winPct = o.games ? o.wins / o.games * 100 : 0; o.dblPct = o.dblAttempts ? o.dblHits / o.dblAttempts * 100 : 0;
    o.triPct = o.darts ? o.triples / o.darts * 100 : 0;
    return o;
  }
  // Kennzahlen für den Spielervergleich; null, wenn es keinen Wert gibt
  function metrics(st, lg) {
    var o = merge(st, lg);
    return {
      games: o.games, wins: o.wins, winPct: o.games ? o.winPct : null, avg: o.darts ? o.avg3 : null,
      dblPct: o.dblAttempts ? o.dblPct : null, triPct: o.darts ? o.triPct : null,
      c60: o.c60, c180: o.c180, highTurn: o.highTurn, highFinish: o.highFinish
    };
  }

  // Schwerpunkt und Streuung der Würfe (mm); Mitte der Scheibe = 0/0, y nach unten
  function bias(points) {
    var n = points.length; if (!n) return null;
    var mx = 0, my = 0, i;
    for (i = 0; i < n; i++) { mx += points[i].x; my += points[i].y; }
    mx /= n; my /= n;
    var v = 0;
    for (i = 0; i < n; i++) v += Math.pow(points[i].x - mx, 2) + Math.pow(points[i].y - my, 2);
    return { x: mx, y: my, spread: Math.sqrt(v / n), n: n };
  }

  // Dichte-Raster (n x n) über [-extent, extent] mm, normiert auf 0..1
  function heatGrid(points, n, extent, sigma) {
    var grid = new Float32Array(n * n), cs = 2 * extent / n, rad = Math.ceil(3 * sigma / cs), max = 0, k, gx, gy;
    for (k = 0; k < points.length; k++) {
      var cx = (points[k].x + extent) / cs - 0.5, cy = (points[k].y + extent) / cs - 0.5;
      for (gy = Math.max(0, Math.floor(cy) - rad); gy <= Math.min(n - 1, Math.ceil(cy) + rad); gy++) {
        for (gx = Math.max(0, Math.floor(cx) - rad); gx <= Math.min(n - 1, Math.ceil(cx) + rad); gx++) {
          var dx = (gx - cx) * cs, dy = (gy - cy) * cs;
          grid[gy * n + gx] += Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma));
        }
      }
    }
    for (k = 0; k < grid.length; k++) if (grid[k] > max) max = grid[k];
    if (max > 0) for (k = 0; k < grid.length; k++) grid[k] /= max;
    return grid;
  }

  var api = { needsDouble: needsDouble, pts: pts, isDoubleChance: isDoubleChance, createStore: createStore, computeStats: computeStats, heatPoints: heatPoints, checkout: checkout, filterGames: filterGames, metrics: metrics, merge: merge, turnWins: turnWins, bias: bias, heatGrid: heatGrid };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DartStats = api;
})(typeof self !== 'undefined' ? self : this);
