/* Übungsspiele neben X01. Jeder Spieler hat einen Stand (reines JSON), damit Zurück und Weiterspielen einfach bleiben.
   Ein Modus: { name, hint, col (Spaltenkopf), low (weniger ist besser), init(), dart(st, d, others), end(st), goal(st), show(st), score(st) }
   st.over = 1: für diesen Spieler ist Schluss. st.win = 1: Spiel sofort gewonnen. st.stop = 1: Aufnahme vorzeitig zu Ende. */
(function (root) {
  'use strict';
  var CRICKET = [20, 19, 18, 17, 16, 15, 25], HALVE = [15, 16, 'D', 17, 18, 'T', 19, 20, 25], COUNT_ROUNDS = 10, TRIES = 10;
  function num(n) { return n === 25 ? 'Bull' : String(n); }
  function dbl(n) { return n === 25 ? 'Bull (50)' : 'D' + n; }
  function pts(d) { return d.m * d.n; }

  // Finish-Leiter: Ziel ausmachen, dann höher; sonst eins tiefer
  function ladder(o) {
    return {
      name: o.name, hint: o.hint, col: 'Rest', out: true,
      init: function () { return { t: o.from, rem: o.from, best: 0, tries: 0, left: o.darts(o.from), vs: o.from }; },
      dart: function (s, d) {
        if (s.stop) return;
        s.left--; s.d = (s.d || 0) + 1; var r = s.rem - pts(d);
        if (r === 0 && d.m === 2) { s.hit = 1; s.stop = 1; s.rem = 0; }
        else if (r < 2) { s.bust = 1; s.stop = 1; s.rem = s.vs; }
        else { s.rem = r; if (s.left <= 0) { s.fail = 1; s.stop = 1; } }
      },
      end: function (s) {
        if (!s.hit) s.left -= 3 - (s.d || 0);   // überworfen oder früher weitergetippt: die Aufnahme zählt trotzdem ganz
        if (s.hit || s.left <= 0) {
          s.tries++;
          if (s.hit) { s.best = Math.max(s.best, s.t); if (o.goal && s.t >= o.goal) s.over = 1; s.t = Math.min(o.max, s.t + o.up); } else s.t = Math.max(2, s.t - 1);
          s.rem = s.t; s.left = o.darts(s.t);
          if (s.tries >= TRIES) s.over = 1;
        }
        s.vs = s.rem;
      },
      goal: function (s) { return s.left > 0 ? 'Ziel ' + s.t + ', noch ' + s.left + (s.left === 1 ? ' Dart' : ' Darts') : ''; },
      show: function (s) { return s.rem; },
      score: function (s) { return s.best; },
      info: function (s) { return 'Versuch ' + Math.min(TRIES, s.tries + 1) + ' von ' + TRIES + ', höchstes Finish ' + (s.best || '–'); }
    };
  }
  // Rund um die Uhr: Ziele der Reihe nach treffen
  function round(o) {
    return {
      name: o.name, hint: o.hint, col: 'Ziel', low: true, unit: 'Darts',
      init: function () { return { i: 0, n: 0 }; },
      dart: function (s, d) { if (s.win) return; s.n++; if (d.n === o.list[s.i] && (o.dbl ? d.m === 2 : d.m > 0)) { s.i++; s.good = (s.good || 0) + 1; if (s.i >= o.list.length) { s.win = 1; s.over = 1; } } },
      end: function (s, thrown) { if (!s.win && thrown < 3) s.n += 3 - thrown; },
      goal: function (s) { return s.win ? '' : 'Triff ' + (o.dbl ? dbl(o.list[s.i]) : num(o.list[s.i])); },
      show: function (s) { return s.win ? '✓' : (o.dbl && o.list[s.i] !== 25 ? 'D' : '') + num(o.list[s.i]); },
      score: function (s) { return s.n; },
      info: function (s) { return s.i + ' von ' + o.list.length + ', ' + s.n + ' Darts'; }
    };
  }
  var ONE20 = []; for (var i = 1; i <= 20; i++) ONE20.push(i);

  // KI-Training: erst normal werfen, dann auf angesagte Ziele, dann je drei Pfeile von Hand stecken. Die Ziele ergeben sich aus st.seed.
  var SEC = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5], PARTS = [10, 10, 20], planned = {};
  // Ein Ziel: { t: Text, say: gesprochen, m, n, x, y } mit der Lage in mm
  function spot(m, n, ring, wire) {
    var r = n === 25 ? (m === 2 ? 0 : 11) : m === 3 ? 103 : m === 2 ? 166 : ring === 'innen' ? 60 : 135, a = (n === 25 ? 45 : 18 * SEC.indexOf(n) + (wire ? 7 : 0)) * Math.PI / 180;
    var t = n === 25 ? (m === 2 ? 'Bull' : '25') : m === 1 ? 'S' + n + ' ' + ring : 'DT'[m - 2] + n, s = n === 25 ? (m === 2 ? 'Bull' : 'grüner Ring am Bull') : m === 1 ? n + ' ' + ring : (m === 3 ? 'Triple ' : 'Doppel ') + n;
    return { t: t + (wire ? ' am Draht' : ''), say: s + (wire ? ' am Draht' : ''), m: m, n: n, x: r * Math.sin(a), y: -r * Math.cos(a) };
  }
  // Lage eines Ziels aus seinem Text, z. B. „S6 außen am Draht“
  function aim(t) {
    var q = /^(?:([SDT])(\d+)|(25)|(Bull))(?: (innen|außen))?( am Draht)?$/.exec(t || ''); if (!q) return null;
    return q[1] ? spot({ S: 1, D: 2, T: 3 }[q[1]], +q[2], q[5] || 'außen', q[6]) : spot(q[4] ? 2 : 1, 25);
  }
  function plan(seed) {
    if (planned.seed === seed) return planned;
    var a = seed >>> 0, all = [], thr = [], stick = [], bag = [], prev = [], r, k, i;
    function rnd() { a = (a + 0x6D2B79F5) >>> 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
    function shuffled(l) { l = l.slice(); for (var q = l.length - 1; q > 0; q--) { var j = Math.floor(rnd() * (q + 1)), h = l[q]; l[q] = l[j]; l[j] = h; } return l; }
    SEC.forEach(function (n) { all.push([3, n], [2, n], [1, n, 'innen'], [1, n, 'außen']); }); all.push([1, 25], [2, 25]);
    var s2 = shuffled(all); for (r = 0; r < PARTS[1]; r++) thr.push([0, 1, 2].map(function (q) { var v = s2[3 * r + q]; return spot(v[0], v[1], v[2]); }));
    for (r = 0; r < PARTS[2]; r++) {
      var now = [], tries = 0, far = function (p) { return prev.every(function (q) { return Math.hypot(p.x - q.x, p.y - q.y) > 40; }); };
      for (; now.length < 3; tries++) {
        now = []; if (tries) bag = shuffled(bag.length > 20 ? bag : all);
        for (k = 0; k < 3; k++) for (i = 0; i < all.length; i++) {
          if (!bag.length) bag = shuffled(all);
          var v = bag.shift(), p = spot(v[0], v[1], v[2], v[1] !== 25 && (r + k) % 4 === 1), d = Math.min.apply(null, now.map(function (q) { return Math.hypot(p.x - q.x, p.y - q.y); }));
          // in jeder vierten Runde stecken die drei eng beieinander, denn das ist für die Erkennung am schwersten
          if (far(p) && (!now.length || (r % 4 === 3 && tries < 20 ? d > 15 && d < 50 : d > 25))) { now.push(p); break; }
          bag.push(v);
        }
      }
      stick.push(now); prev = now;
    }
    return (planned = { seed: seed, thr: thr, stick: stick });
  }
  // Teil (1 bis 3) und Ziele der laufenden Runde
  function part(s) { return s.r < PARTS[0] ? 1 : s.r < PARTS[0] + PARTS[1] ? 2 : s.r < PARTS[0] + PARTS[1] + PARTS[2] ? 3 : 0; }
  function targets(s) { var p = part(s), l = plan(s.seed); return p === 2 ? l.thr[s.r - PARTS[0]] : p === 3 ? l.stick[s.r - PARTS[0] - PARTS[1]] : []; }

  var MODES = {
    train: {
      name: 'KI-Training', hint: 'Sammelt Bilder für die KI, etwa 120 Pfeile. Erst 10 Runden normal werfen, dann 10 Runden auf angesagte Ziele, dann 20-mal drei Pfeile an die gezeigten Stellen stecken. Zählt nicht in die Statistik.', col: 'Runde', solo: true, quiet: true,
      init: function () { return { r: 0, n: 0, seed: Math.floor(Math.random() * 1e9) }; },
      dart: function (s, d) { var t = targets(s)[s.d || 0]; s.d = (s.d || 0) + 1; if (part(s) === 2 && t && d.m === t.m && d.n === t.n) s.good = (s.good || 0) + 1; },
      end: function (s, thrown) { s.n += thrown; s.r++; if (!part(s)) s.over = 1; },
      goal: function (s) { var p = part(s), t = targets(s); return p === 1 ? 'Wirf wie in einem normalen Spiel' : p === 2 ? (t[s.d || 0] ? 'Wirf auf ' + t[s.d || 0].t : '') : p === 3 ? t.map(function (q, i) { return (i + 1) + ': ' + q.t; }).join(', ') : ''; },
      show: function (s) { return Math.min(40, s.r + 1); }, score: function (s) { return s.n; },
      info: function (s) { var p = part(s); return !p ? s.n + ' Pfeile' : 'Teil ' + p + ' von 3: ' + ['normal werfen', 'auf Ziele werfen', 'Pfeile stecken'][p - 1] + ', noch ' + (p === 1 ? PARTS[0] - s.r : p === 2 ? PARTS[0] + PARTS[1] - s.r : PARTS[0] + PARTS[1] + PARTS[2] - s.r) + ' Runden'; }
    },
    bob: {
      name: 'Bob’s 27', hint: 'Drei Darts auf jedes Doppel von D1 bis Bull. Treffer zählen dazu, drei Fehlwürfe ziehen ab. Bei 0 ist Schluss.', col: 'Punkte',
      init: function () { return { r: 0, p: 27, h: 0 }; },
      dart: function (s, d) { var t = s.r < 20 ? s.r + 1 : 25; if (d.m === 2 && d.n === t) { s.h++; s.p += 2 * t; s.good = (s.good || 0) + 1; } },
      end: function (s) { var t = s.r < 20 ? s.r + 1 : 25; if (!s.h) s.p -= 2 * t; s.h = 0; s.r++; if (s.p <= 0) { s.p = 0; s.over = 1; } if (s.r > 20) s.over = 1; },
      goal: function (s) { return 'Triff ' + dbl(s.r < 20 ? s.r + 1 : 25); },
      show: function (s) { return s.p; }, score: function (s) { return s.p; },
      info: function (s) { return 'Runde ' + Math.min(21, s.r + 1) + ' von 21'; }
    },
    dclock: round({ name: 'Doppel-Runde', hint: 'Triff alle Doppel von D1 bis D20 der Reihe nach, zum Schluss Bull. Wer zuerst fertig ist, gewinnt.', dbl: true, list: ONE20.concat(25) }),
    c50: ladder({ name: 'Finish-Leiter', hint: 'Mach 50 mit einem Doppel aus. Geschafft: 10 mehr. Verpasst: 1 weniger. Bis 60 hast du 3 Darts, bis 120 sechs. Zehn Versuche.', from: 50, up: 10, max: 170, darts: function (t) { return t <= 60 ? 3 : t <= 120 ? 6 : 9; } }),
    c121: ladder({ name: '121 Checkout', hint: 'Mach 121 in neun Darts mit einem Doppel aus. Geschafft: 1 mehr. Verpasst: 1 weniger. Zehn Versuche.', from: 121, up: 1, max: 170, darts: function () { return 9; } }),
    clock: round({ name: 'Rund um die Uhr', hint: 'Triff 1 bis 20 der Reihe nach. Single, Double und Triple zählen. Wer zuerst fertig ist, gewinnt.', list: ONE20 }),
    shanghai: {
      name: 'Shanghai', hint: 'Sieben Runden auf 1 bis 7, nur das Zielfeld zählt. Single, Double und Triple in einer Aufnahme gewinnen sofort.', col: 'Punkte',
      init: function () { return { r: 0, p: 0, k: [] }; },
      dart: function (s, d) { if (s.win) return; if (d.m && d.n === s.r + 1) { s.p += pts(d); s.good = (s.good || 0) + 1; if (s.k.indexOf(d.m) < 0) s.k.push(d.m); if (s.k.length === 3) { s.win = 1; s.over = 1; } } },
      end: function (s) { s.k = []; s.r++; if (s.r > 6) s.over = 1; },
      goal: function (s) { return s.win ? '' : 'Triff die ' + (s.r + 1); },
      show: function (s) { return s.p; }, score: function (s) { return s.p; },
      info: function (s) { return 'Runde ' + Math.min(7, s.r + 1) + ' von 7'; }
    },
    count: {
      name: 'High Score', hint: 'Zehn Runden, alle Punkte zählen. Übt das Punktesammeln.', col: 'Punkte',
      init: function () { return { r: 0, p: 0 }; },
      dart: function (s, d) { s.p += pts(d); }, end: function (s) { s.r++; if (s.r >= COUNT_ROUNDS) s.over = 1; },
      goal: function () { return ''; }, show: function (s) { return s.p; }, score: function (s) { return s.p; },
      info: function (s) { return 'Runde ' + Math.min(COUNT_ROUNDS, s.r + 1) + ' von ' + COUNT_ROUNDS; }
    },
    halve: {
      name: 'Halbieren', hint: 'Neun Runden mit festem Ziel: 15, 16, ein Doppel, 17, 18, ein Triple, 19, 20, Bull. Ohne Treffer halbieren sich deine Punkte.', col: 'Punkte',
      init: function () { return { r: 0, p: 0, h: 0 }; },
      dart: function (s, d) { var t = HALVE[s.r]; if (d.m && (t === 'D' ? d.m === 2 : t === 'T' ? d.m === 3 : d.n === t)) { s.h++; s.p += pts(d); s.good = (s.good || 0) + 1; } },
      end: function (s) { if (!s.h) s.p = Math.floor(s.p / 2); s.h = 0; s.r++; if (s.r >= HALVE.length) s.over = 1; },
      goal: function (s) { var t = HALVE[s.r]; return 'Triff ' + (t === 'D' ? 'ein Doppel' : t === 'T' ? 'ein Triple' : num(t)); },
      show: function (s) { return s.p; }, score: function (s) { return s.p; },
      info: function (s) { return 'Runde ' + Math.min(9, s.r + 1) + ' von 9'; }
    },
    cricket: {
      name: 'Cricket', hint: 'Triff 15 bis 20 und Bull je dreimal. Danach punktest du dort, bis der andere sie auch zu hat. Ab zwei Spielern.', col: 'Punkte', min: 2,
      init: function () { return { p: 0, k: [0, 0, 0, 0, 0, 0, 0] }; },
      dart: function (s, d, others) {
        var j = d.m ? CRICKET.indexOf(d.n) : -1; if (s.win || j < 0) return;
        var free = Math.max(0, 3 - s.k[j]), extra = Math.max(0, d.m - free); s.k[j] = Math.min(3, s.k[j] + d.m); s.good = (s.good || 0) + 1;
        if (extra && others.some(function (o) { return o.k[j] < 3; })) s.p += extra * d.n;
        if (s.k.every(function (v) { return v === 3; }) && others.every(function (o) { return o.p <= s.p; })) { s.win = 1; s.over = 1; }
      },
      end: function () {}, goal: function () { return ''; }, show: function (s) { return s.p; }, score: function (s) { return s.p; },
      info: function (s) { return CRICKET.map(function (n, j) { return (n === 25 ? 'B' : n) + (s.k[j] === 3 ? '✓' : s.k[j] === 2 ? '••' : s.k[j] ? '•' : ''); }).join('  '); }
    }
  };
  function copy(o) { return JSON.parse(JSON.stringify(o)); }
  // Stand nach den Würfen dieser Aufnahme
  function play(id, st, darts, others) {
    var m = MODES[id], s = copy(st); delete s.good; delete s.bust; delete s.hit; delete s.fail; delete s.stop; delete s.d;
    darts.forEach(function (d) { m.dart(s, d, others || []); });
    return s;
  }
  function finish(id, s, thrown) { var n = copy(s); MODES[id].end(n, thrown); delete n.good; delete n.bust; delete n.hit; delete n.fail; delete n.stop; delete n.d; return n; }
  // Bester Spieler: Index oder -1 bei Gleichstand
  function leader(id, states) {
    var m = MODES[id], w = states.map(function (s) { return s.win; }).indexOf(1); if (w >= 0) return w;
    var v = states.map(m.score), best = m.low ? Math.min.apply(null, v) : Math.max.apply(null, v);
    return v.indexOf(best) === v.lastIndexOf(best) ? v.indexOf(best) : -1;
  }
  var GROUPS = [['Doppel und Finish üben', ['bob', 'dclock', 'c50', 'c121']], ['Genau zielen', ['clock', 'shanghai', 'halve']], ['Punkte und Duell', ['count', 'cricket']], ['Erkennung verbessern', ['train']]];
  var api = { MODES: MODES, GROUPS: GROUPS, STARTS: [101, 121, 170, 201, 401, 601, 901, 1001], play: play, finish: finish, leader: leader, part: part, targets: targets, aim: aim };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DartModes = api;
})(typeof self !== 'undefined' ? self : this);
