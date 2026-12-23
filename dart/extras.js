/* Kommentare zu Würfen, Auswertung gesprochener Korrekturen und Fehlerprotokoll der Erkennung.
   comment() und parseCorrection() laufen ohne Browser (Tests in Node). */
(function (root) {
  'use strict';

  // ---------- Kommentare ----------
  // {n} = Name, {p} = Punkte. fav = Spieler mit mehr und persönlicheren Kommentaren
  var TALK = {
    all: {
      max: ['180! Mehr geht nicht, {n}!', 'Hundertachtzig! {n}, das war perfekt.'],
      super: ['{p} Punkte, stark, {n}!', 'Was für eine Aufnahme! {p} Punkte.', '{n} dreht auf: {p}!'],
      gut: ['Schöne {p}, {n}.', '{p}, das kann sich sehen lassen.', 'Sauber geworfen, {n}.'],
      schlecht: ['{p} Punkte. Abhaken, {n}.', 'Nur {p}. Die nächste wird besser.', '{n} wärmt sich noch auf.'],
      bust: ['Zu viel des Guten, {n}.', 'Überworfen. Gleich noch mal, {n}.'],
      bull: ['Mitten ins Schwarze, {n}!', 'Bullseye!'],
      triple: ['Triple! Stark, {n}.', 'Der saß.'],
      win: ['Gewonnen! Glückwunsch, {n}!', 'Spiel, Satz und Sieg für {n}!']
    },
    fav: {
      max: ['180! {n}, ab zur Weltmeisterschaft!', 'Hundertachtzig! {n}, das glaubt dir morgen keiner.'],
      super: ['{p}! {n}, hast du heimlich geübt?', '{p} Punkte! {n}, die anderen werden nervös.', 'Achtung, {n} ist im Turniermodus: {p}!', '{p}! {n}, Autogramme gibt es nach dem Spiel.'],
      gut: ['{p}! {n}, das sah richtig nach Profi aus.', 'Sehr schön, {n}! {p} Punkte.', '{n}, bitte genau so weitermachen.', '{p} Punkte. {n} hat einen Lauf!', 'Da staunt die Scheibe, {n}: {p}!'],
      schlecht: ['{p} Punkte. {n}, die Scheibe ist die runde da vorne.', 'Nur {p}. {n}, das war bestimmt Taktik.', '{n} schont heute die Scheibe: {p} Punkte.', '{p}. {n}, der Wind kam von der Seite, oder?', '{p} Punkte. {n} lässt die anderen erst mal in Sicherheit wiegen.', '{n}, die Pfeile müssen noch warm werden. {p} Punkte.'],
      bust: ['{n}, zu viel Schwung! Überworfen.', 'Überworfen. {n} macht es gern spannend.', '{n}, weniger wäre heute mehr gewesen. Überworfen.'],
      bull: ['Bullseye! {n}, wo kam der denn her?', 'Mitten rein! {n} braucht keine Brille.', 'Bullseye! {n}, den bitte einrahmen.'],
      triple: ['Triple! {n}, das war doch Absicht?', 'Uiuiui, {n}, ein Triple!', '{n} trifft das Triple, als wäre es nichts.'],
      miss: ['{n}, die Wand hat auch Gefühle.', 'Daneben. {n}, der zählt leider nur fürs Dekor.', 'Knapp vorbei ist auch vorbei, {n}.', '{n}, der Pfeil wollte wohl nach Hause.'],
      win: ['{n} gewinnt! Eine Runde für alle!', 'Gewonnen! {n}, die Pokalvitrine ruft!', '{n} macht den Deckel drauf. Glückwunsch!']
    }
  };
  // Was ist nach diesem Wurf passiert? e = evaluateTurn, darts = Würfe der Aufnahme, start = Rest vorher. null = nichts Besonderes
  function event(e, darts, start, fav) {
    var d = darts[darts.length - 1], p = start - e.rem;
    if (!d) return null;
    if (e.won) return 'win';
    if (e.bust) return 'bust';
    if (darts.length === 3) {
      if (p === 180) return 'max';
      if (p >= 100) return 'super';
      if (p >= (fav ? 45 : 60)) return 'gut';
      if (p <= (fav ? 12 : 9)) return 'schlecht';
    }
    if (d.n === 25 && d.m === 2) return 'bull';
    if (d.m === 3 && d.n >= (fav ? 10 : 19)) return 'triple';
    if (fav && !d.pts) return 'miss';
    return null;
  }
  var recent = [];
  function comment(e, darts, start, name, fav, rnd) {
    rnd = rnd || Math.random;
    var k = event(e, darts, start, fav); if (!k) return null;
    var pool = (fav ? TALK.fav : TALK.all)[k], fresh = pool.filter(function (t) { return recent.indexOf(t) < 0; });
    // alle schon gehört: von vorn, nur den letzten nicht direkt wiederholen
    if (!fresh.length) { var lastT = recent.filter(function (t) { return pool.indexOf(t) >= 0; }).pop(); recent = recent.filter(function (t) { return pool.indexOf(t) < 0 || t === lastT; }); fresh = pool.filter(function (t) { return t !== lastT; }); }
    var t = fresh[Math.floor(rnd() * fresh.length)];
    recent.push(t); if (recent.length > 12) recent.shift();
    return { kind: k, text: t.replace(/\{n\}/g, name).replace(/\{p\}/g, String(start - e.rem)) };
  }

  // ---------- Gesprochene Korrektur ----------
  var KEY = { falsch: 1, falscher: 1, falsche: 1, nein: 1, korrektur: 1, korrigieren: 1, korrigiere: 1 };
  var NUM = { null: 0, ein: 1, eins: 1, eine: 1, einer: 1, zwei: 2, zwo: 2, drei: 3, vier: 4, 'fünf': 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, 'zwölf': 12, dreizehn: 13, vierzehn: 14, 'fünfzehn': 15, sechzehn: 16, siebzehn: 17, achtzehn: 18, neunzehn: 19, zwanzig: 20, 'fünfundzwanzig': 25, 'fünfzig': 50 };
  var MULT = { single: 1, einfach: 1, einfache: 1, double: 2, doppel: 2, doppelt: 2, doppelte: 2, dabbel: 2, triple: 3, tripel: 3, trippel: 3, dreifach: 3, dreifache: 3, dreimal: 3, t: 3, d: 2, s: 1 };
  var WHICH = { erster: 0, erste: 0, ersten: 0, zweiter: 1, zweite: 1, zweiten: 1, dritter: 2, dritte: 2, dritten: 2 };
  /* Ergebnis: null = keine Korrektur; {key:true} = nur „falsch“ gehört, Zahl fehlt;
     {m, n, which} = neuer Wurf; {remove:true, which} = Wurf löschen. which = 0..2 oder null (letzter Wurf) */
  function parseCorrection(text) {
    var w = String(text || '').toLowerCase().replace(/([a-zäöüß])(\d)/g, '$1 $2').replace(/[^a-zäöüß0-9]+/g, ' ').trim().split(' '), at = -1, i;
    for (i = 0; i < w.length; i++) if (KEY[w[i]]) at = i;
    if (at < 0) return null;
    var m = 0, n = null, which = null, bull = false, zero = false, rem = false;
    for (i = at + 1; i < w.length; i++) {
      var t = w[i], v = /^\d+$/.test(t) ? +t : Object.prototype.hasOwnProperty.call(NUM, t) ? NUM[t] : null;
      if (Object.prototype.hasOwnProperty.call(WHICH, t)) which = WHICH[t];
      else if (Object.prototype.hasOwnProperty.call(MULT, t)) m = MULT[t];
      else if (/^(bull|bulls|bullseye|bulleye)$/.test(t)) bull = true;
      else if (/^(daneben|vorbei|nichts)$/.test(t)) zero = true;
      else if (/^(löschen|lösche|entfernen|weg|kein|keiner)$/.test(t)) rem = true;
      else if (v !== null) n = v;
    }
    if (rem) return { remove: true, which: which };
    if (zero || n === 0) return { m: 0, n: 0, which: which };
    if (bull || n === 50) return { m: n === 25 || m === 1 ? 1 : 2, n: 25, which: which };
    if (n === 25) return { m: m === 2 ? 2 : 1, n: 25, which: which };
    if (n >= 1 && n <= 20) return { m: m || 1, n: n, which: which };
    // Punktzahl genannt, die nur auf ein Feld passt, z. B. 60 = T20
    if (n > 20 && !m) {
      var tr = n % 3 === 0 && n <= 60, db = n % 2 === 0 && n <= 40;
      if (tr !== db) return { m: tr ? 3 : 2, n: tr ? n / 3 : n / 2, which: which };
    }
    return { key: true, which: which };
  }

  // ---------- Fehlerprotokoll (IndexedDB, bleibt auf dem Handy) ----------
  function createLog(idb, maxEntries, maxImages) {
    var mem = {}, dbp = null;
    function open() {
      if (!dbp) dbp = new Promise(function (ok) {
        try {
          var q = idb.open('darts-log', 1);
          q.onupgradeneeded = function () { q.result.createObjectStore('log', { keyPath: 'id' }); };
          q.onsuccess = function () { ok(q.result); }; q.onerror = function () { ok(null); };
        } catch (e) { ok(null); }
      });
      return dbp;
    }
    function run(mode, fn) {
      return open().then(function (db) {
        if (!db) return null;
        return new Promise(function (ok) {
          var tx = db.transaction('log', mode), r = fn(tx.objectStore('log'));
          tx.oncomplete = function () { ok(r ? r.result : null); }; tx.onerror = tx.onabort = function () { ok(null); };
        });
      });
    }
    var api = {
      put: function (e) { mem[e.id] = e; return run('readwrite', function (s) { s.put(e); }); },
      all: function () {
        return run('readonly', function (s) { return s.getAll(); }).then(function (l) {
          return (l || Object.keys(mem).map(function (k) { return mem[k]; })).sort(function (a, b) { return a.ts - b.ts; });
        });
      },
      clear: function () { mem = {}; return run('readwrite', function (s) { s.clear(); }); },
      // älteste Bilder und Einträge verwerfen, damit der Speicher nicht vollläuft
      trim: function () {
        mem = {};
        return api.all().then(function (l) {
          var img = l.filter(function (e) { return e.img; }), noImg = img.slice(0, Math.max(0, img.length - maxImages)), old = l.slice(0, Math.max(0, l.length - maxEntries));
          return run('readwrite', function (s) {
            noImg.forEach(function (e) { delete e.img; s.put(e); });
            old.forEach(function (e) { s.delete(e.id); });
          });
        });
      }
    };
    return api;
  }
  function logSummary(l) {
    var darts = l.filter(function (e) { return e.kind === 'dart'; });
    return { darts: darts.length, wrong: darts.filter(function (e) { return e.fix && e.fix.to !== e.found; }).length, missed: l.filter(function (e) { return e.kind !== 'dart' && e.fix; }).length, images: l.filter(function (e) { return e.img; }).length };
  }

  var api = { TALK: TALK, event: event, comment: comment, parseCorrection: parseCorrection, KEY: KEY, createLog: createLog, logSummary: logSummary };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DartExtras = api;
})(typeof self !== 'undefined' ? self : this);
