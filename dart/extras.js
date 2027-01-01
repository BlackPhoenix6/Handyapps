/* Kommentare zu Würfen, Auswertung gesprochener Korrekturen und Fehlerprotokoll der Erkennung.
   comment() und parseCorrection() laufen ohne Browser (Tests in Node). */
(function (root) {
  'use strict';

  // ---------- Kommentare ----------
  // {n} = Name, {p} = Punkte der Aufnahme. „all“ kommt ohne Namen aus, „fav“ gilt zusätzlich für Spieler mit mehr Kommentaren.
  // {p} steht nur ganz vorn: Die Zahl ist ein eigener Clip. Neue oder geänderte Texte haben keine Aufnahme, dann spricht die Gerätestimme.
  var TALK = {
    all: {
      max: ['Hundertachtzig! Mehr geht nicht!', 'Hundertachtzig! Ruft jemand beim Fernsehen an?'],
      super: ['{p}! Ich brauche kurz einen Stuhl.', '{p}! Die Scheibe bittet um Gnade!', '{p}! Was für eine Aufnahme!'],
      gut: ['{p}! Sauber geworfen!', '{p}! Das hätte ich genauso geworfen, wenn ich Arme hätte.', '{p}! Da hat jemand Zielwasser getrunken.', '{p}! Und dabei noch gut ausgesehen.'],
      mittel: ['{p}. Solide wie ein Käsebrot.', '{p}. Kann man machen.', '{p}. Kein Feuerwerk, aber eine Wunderkerze.', '{p}. Der Steuerberater wäre zufrieden.', '{p}. Beamtendarts.', '{p}. Kleinvieh macht auch Mist.'],
      schlecht: ['{p}. Abhaken, weitermachen.', '{p}. Die Scheibe hat sich weggeduckt, ich habe es gesehen.', '{p}. Das behalten wir für uns.', '{p}. Jeder Pfeil ein Einzelschicksal.'],
      nullrunde: ['Null Punkte. Respekt, das muss man erst mal schaffen.', 'Null. Die Scheibe ist unverletzt.'],
      klassiker: ['Sechsundzwanzig! Das Frühstück ist serviert.', 'Sechsundzwanzig. Der Klassiker, den keiner bestellt hat.'],
      drilling: ['Dreimal dasselbe Feld! Da wohnt jetzt jemand.', 'Alle drei ins gleiche Feld! Stell doch gleich ein Sofa rein.'],
      serie: ['{p}! Schon wieder! Wer soll das noch stoppen?', '{p}! Das ist kein Lauf mehr, das ist ein Marathon!'],
      comeback: ['{p}! Na also, aufgewacht!', '{p}! Eben noch Kreisliga, jetzt Weltklasse!'],
      fuehrung: ['Führungswechsel! Einmal winken, bitte!', 'Neue Führung! Schnell, macht ein Foto!'],
      finish: ['Das Finish ist in Reichweite. Jetzt wird es ernst.', 'Ich rieche ein Finish. Bitte anschnallen!'],
      doppel: ['Uh, das Doppel zickt!', 'Knapp! Das Doppel spielt schwer zu kriegen.'],
      bust: ['Überworfen! Gierig, ganz gierig.', 'Überworfen. Das Konto ist überzogen.', 'Zu viel des Guten. Überworfen!'],
      bull: ['Bullseye! Olé!', 'Bullseye! Das hat sogar der Pfeil nicht erwartet.'],
      triple: ['Triple! Der saß!', 'Triple! Einmal mit Sahne, bitte.', 'Zack, Triple!'],
      miss: ['Der ging ins Grüne.', 'Daneben. Der Pfeil wollte die Aussicht genießen.', 'Null. Aber mit Stil.'],
      win: ['Gewonnen! Glückwunsch!', 'Gewonnen! Der Applaus gehört dir!', 'Spiel, Satz und Sieg!']
    },
    fav: {
      max: ['Hundertachtzig! {n}, das glaubt dir morgen keiner!'],
      super: ['{p}! {n}, hast du heimlich geübt?', '{p}! {n}, Autogramme gibt es nach dem Spiel!'],
      gut: ['{p}! {n}, das sah richtig nach Profi aus!', '{p}! {n}, soll ich schon mal den Pokal polieren?'],
      mittel: ['{p}. {n}, da schlummert noch was.', '{p}. {n}, dafür gibt es ein halbes Bienchen.'],
      schlecht: ['{p}. {n}, die Scheibe ist die runde da vorne.', '{p}. {n}, der Wind kam von der Seite, oder?', '{p}. {n}, mit geschlossenen Augen war das super.'],
      nullrunde: ['Null! {n}, heute ist wohl Tag der offenen Wand.'],
      klassiker: ['Sechsundzwanzig! {n}, das Übliche? Kommt sofort.'],
      drilling: [], serie: ['{p}! {n}, langsam wird es den anderen unangenehm.'],
      comeback: ['{p}! {n}, wo warst du denn die letzte Runde?'],
      fuehrung: ['{n} führt! Das muss in die Zeitung!'],
      finish: ['{n}, das Finish wartet. Ganz ruhig, einfach atmen.'],
      doppel: ['{n}, das Doppel hat dich nur geneckt.'],
      bust: ['{n}, zu viel Schwung! Überworfen.'],
      bull: ['Bullseye! {n}, wo kam der denn her?'],
      triple: ['Triple! {n}, das war doch Absicht?', 'Uiuiui, {n}, ein Triple!'],
      miss: ['{n}, die Wand hat auch Gefühle.', 'Knapp vorbei ist auch vorbei, {n}.', '{n}, der Pfeil wollte wohl nach Hause.'],
      win: ['{n} gewinnt! Eine Runde für alle!', 'Gewonnen! {n}, die Pokalvitrine ruft!']
    }
  };
  // Tonfall je Anlass: r = Tempo, p = Tonhöhe
  var MOOD = {
    jubel: { r: 1.15, p: 1.25 }, froh: { r: 1.08, p: 1.12 }, trocken: { r: 0.95, p: 0.9 }, spannend: { r: 0.92, p: 0.95 }
  };
  var TONE = { max: 'jubel', super: 'jubel', win: 'jubel', bull: 'jubel', serie: 'jubel', triple: 'froh', gut: 'froh', comeback: 'froh', fuehrung: 'froh', drilling: 'froh', finish: 'spannend' };
  function mood(kind) { return MOOD[TONE[kind] || 'trocken']; }

  /* Was ist nach diesem Wurf passiert? e = evaluateTurn, darts = Würfe der Aufnahme, start = Rest vorher.
     ctx: hist = Punkte der früheren Aufnahmen des Spielers, rivals = Restpunkte der Gegner, out = Rest ist in 3 Pfeilen möglich,
     dbl = Spieler braucht ein Doppel, can(clips) = Aufnahme vorhanden, rnd. null = nichts Besonderes */
  function event(e, darts, start, fav, ctx) {
    ctx = ctx || {};
    var d = darts[darts.length - 1], p = start - e.rem, hist = ctx.hist || [], last = hist[hist.length - 1], rnd = ctx.rnd || Math.random;
    if (!d) return null;
    if (e.won) return 'win';
    if (e.bust) return 'bust';
    if (darts.length === 3) {
      if (p === 180) return 'max';
      if (p >= 100) return 'super';
      if (p === 0) return 'nullrunde';
      if (p === 26) return 'klassiker';
      if (d.pts && darts.every(function (q) { return q.label === d.label; })) return 'drilling';
      var riv = ctx.rivals || [], best = Math.min.apply(null, riv);
      if (riv.length && hist.length && start > best && e.rem < best) return 'fuehrung';
      if (ctx.out && start > 170) return 'finish';
      if (p >= 60 && last >= 60 && hist[hist.length - 2] >= 60) return 'serie';
      if (p >= 45 && last <= 15) return 'comeback';
      if (p >= (fav ? 45 : 60)) return 'gut';
      if (p <= (fav ? 15 : 12)) return 'schlecht';
      return rnd() < (fav ? 0.75 : 0.45) ? 'mittel' : null;
    }
    if (d.n === 25 && d.m === 2) return 'bull';
    if (d.m === 3 && d.n >= (fav ? 10 : 15)) return 'triple';
    var before = e.rem + d.pts;
    if (ctx.dbl && before <= 40 && before % 2 === 0) return rnd() < 0.6 ? 'doppel' : null;
    if (!d.pts) return fav || rnd() < 0.6 ? 'miss' : null;
    return null;
  }
  // Clips, aus denen ein Kommentar besteht: Punktzahl als eigener Clip, dann der Rest
  function clips(t, name, p) {
    var m = /^\{p\}[.!] /.exec(t);
    return (m ? [String(p)] : []).concat(t.slice(m ? m[0].length : 0).replace(/\{n\}/g, name));
  }
  var recent = [];
  function comment(e, darts, start, name, fav, ctx) {
    ctx = ctx || {};
    var rnd = ctx.rnd || Math.random, k = event(e, darts, start, fav, ctx); if (!k) return null;
    var pool = fav ? TALK.fav[k].concat(TALK.all[k]) : TALK.all[k], pts = start - e.rem;
    // lieber einen Spruch, den die aufgenommene Stimme sprechen kann
    if (ctx.can) { var rec = pool.filter(function (t) { return ctx.can(clips(t, name, pts)); }); if (rec.length) pool = rec; }
    var fresh = pool.filter(function (t) { return recent.indexOf(t) < 0; });
    // alle schon gehört: von vorn, nur den letzten nicht direkt wiederholen
    if (!fresh.length) { var lastT = recent.filter(function (t) { return pool.indexOf(t) >= 0; }).pop(); recent = recent.filter(function (t) { return pool.indexOf(t) < 0 || t === lastT; }); fresh = pool.filter(function (t) { return t !== lastT; }); }
    var t = fresh[Math.floor(rnd() * fresh.length)];
    recent.push(t); if (recent.length > 40) recent.shift();
    return { kind: k, mood: mood(k), clip: clips(t, name, pts), text: t.replace(/\{n\}/g, name).replace(/\{p\}/g, String(start - e.rem)).replace(/\{r\}/g, String(e.rem)) };
  }

  // ---------- Gesprochene Korrektur ----------
  var KEY = { falsch: 1, falscher: 1, falsche: 1, nein: 1, korrektur: 1, korrigieren: 1, korrigiere: 1 };
  // „Zusatz“ trägt einen Wurf nach, den die Kamera übersehen hat
  var ADD = { zusatz: 1, zusatzwurf: 1, 'zusätzlich': 1, 'zusätzlicher': 1, extra: 1, dazu: 1, nachtrag: 1 };
  // „Rescan“ in den Schreibweisen, die eine deutsche Spracherkennung daraus machen kann
  var SCAN = /(^| )((re|ri|rie|reh|wie) ?s[ck]+[aäe]nn?(en|e)?|s[ck]+ann?(en|e)?|(noch ?mal|noch einmal|neu) (suchen|schauen|gucken))( |$)/;
  var NUM = { null: 0, ein: 1, eins: 1, eine: 1, einer: 1, zwei: 2, zwo: 2, drei: 3, vier: 4, 'fünf': 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, 'zwölf': 12, dreizehn: 13, vierzehn: 14, 'fünfzehn': 15, sechzehn: 16, siebzehn: 17, achtzehn: 18, neunzehn: 19, zwanzig: 20, 'fünfundzwanzig': 25, 'fünfzig': 50 };
  var MULT = { single: 1, einfach: 1, einfache: 1, double: 2, doppel: 2, doppelt: 2, doppelte: 2, dabbel: 2, triple: 3, tripel: 3, trippel: 3, dreifach: 3, dreifache: 3, dreimal: 3, t: 3, d: 2, s: 1 };
  var WHICH = { erster: 0, erste: 0, ersten: 0, zweiter: 1, zweite: 1, zweiten: 1, dritter: 2, dritte: 2, dritten: 2 };
  /* Ergebnis: null = keine Korrektur; {key:true} = nur „falsch“ gehört, Zahl fehlt;
     {rescan:true} = Scheibe noch mal ansehen; add:true dabei = nach „Zusatz“ statt „falsch“, also zusätzlicher Wurf; {m, n, which} = neuer Wurf; {remove:true, which} = Wurf löschen. which = 0..2 oder null (letzter Wurf) */
  function parseCorrection(text) {
    var w = String(text || '').toLowerCase().replace(/([a-zäöüß])(\d)/g, '$1 $2').replace(/[^a-zäöüß0-9]+/g, ' ').trim().replace(/\bzu satz\b/g, 'zusatz').split(' '), at = -1, i, add = false;
    for (i = 0; i < w.length; i++) if (KEY[w[i]] || ADD[w[i]]) { at = i; add = !!ADD[w[i]]; }
    if (at < 0) return SCAN.test(w.join(' ')) ? { rescan: true, which: null } : null;
    if (add) { var a = parseCorrection('falsch ' + w.slice(at + 1).join(' ')); a.add = true; a.which = null; if (a.remove) { delete a.remove; a.key = true; } return a; }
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
  // maxImages = korrigierte Fälle mit Bildern, maxGood = unkorrigierte
  // Einträge und Bilder liegen getrennt, damit die Liste auch bei vielen Bildern schnell geladen ist.
  // Ein Eintrag mit gespeichertem Bild trägt pic: 1, das Bild selbst holt pic(id).
  function createLog(idb, maxEntries, maxFix, maxGood) {
    var mem = {}, dbp = null;
    function bare(e) { var o = Object.assign({}, e); delete o.img; if (e.img) o.pic = 1; return o; }
    function open() {
      if (!dbp) dbp = new Promise(function (ok) {
        try {
          var q = idb.open('darts-log', 2);
          q.onupgradeneeded = function () {
            var db = q.result, tx = q.transaction;
            if (!db.objectStoreNames.contains('log')) db.createObjectStore('log', { keyPath: 'id' });
            if (db.objectStoreNames.contains('img')) return;
            var im = db.createObjectStore('img', { keyPath: 'id' });
            tx.objectStore('log').openCursor().onsuccess = function (ev) {   // Bilder aus der alten Ablage umziehen
              var c = ev.target.result; if (!c) return;
              if (c.value.img) { im.put({ id: c.value.id, img: c.value.img }); c.update(bare(c.value)); }
              c.continue();
            };
          };
          q.onsuccess = function () { q.result.onversionchange = function () { q.result.close(); dbp = null; }; ok(q.result); }; q.onerror = q.onblocked = function () { ok(null); };
        } catch (e) { ok(null); }
      });
      return dbp;
    }
    // Ergebnis: undefined ohne Datenbank, false bei einem Fehler (z. B. Speicher voll)
    function run(mode, fn) {
      return open().then(function (db) {
        if (!db) return undefined;
        return new Promise(function (ok) {
          var tx = db.transaction(['log', 'img'], mode), r = fn(tx.objectStore('log'), tx.objectStore('img'));
          tx.oncomplete = function () { ok(r ? r.result : null); }; tx.onerror = tx.onabort = function () { ok(false); };
        });
      });
    }
    function dropPics(s, im, l) { l.forEach(function (e) { delete e.pic; s.put(e); im.delete(e.id); }); }
    var api = {
      put: function (e) {
        mem[e.id] = e;
        function write() { return run('readwrite', function (s, im) { s.put(bare(e)); if (e.img) im.put({ id: e.id, img: e.img }); }); }
        return write().then(function (r) {
          if (r !== false || !e.img) return r;
          // Speicher voll: die ältesten Bilder weg und noch ein Versuch, notfalls nur die Messwerte
          return api.all().then(function (l) {
            var p = l.filter(function (q) { return q.pic && q.id !== e.id; });
            return run('readwrite', function (s, im) { dropPics(s, im, p.slice(0, Math.max(10, Math.ceil(p.length / 5)))); });
          }).then(write).then(function (q) { return q === false ? run('readwrite', function (s) { var o = bare(e); delete o.pic; s.put(o); }) : q; });
        });
      },
      all: function () {
        return run('readonly', function (s) { return s.getAll(); }).then(function (l) {
          return (l || Object.keys(mem).map(function (k) { return bare(mem[k]); })).sort(function (a, b) { return a.ts - b.ts; });
        });
      },
      pic: function (id) {
        return run('readonly', function (s, im) { return im.get(id); }).then(function (r) { return r ? r.img : mem[id] && mem[id].img || null; });
      },
      clear: function () { mem = {}; return run('readwrite', function (s, im) { s.clear(); im.clear(); }); },
      // älteste Bilder und Einträge verwerfen, damit der Speicher nicht vollläuft
      trim: function () {
        return open().then(function (db) {
          if (!db) return null;
          mem = {};
          return api.all().then(function (l) {
            var bad = l.filter(function (e) { return e.pic && e.fix; }), good = l.filter(function (e) { return e.pic && !e.fix; }),
              noImg = bad.slice(0, Math.max(0, bad.length - maxFix)).concat(good.slice(0, Math.max(0, good.length - maxGood))),
              old = l.slice(0, Math.max(0, l.length - maxEntries)).filter(function (e) { return !e.pic; });
            if (!noImg.length && !old.length) return null;
            return run('readwrite', function (s, im) { dropPics(s, im, noImg); old.forEach(function (e) { s.delete(e.id); }); });
          });
        });
      }
    };
    return api;
  }
  function logSummary(l) {
    var darts = l.filter(function (e) { return e.kind === 'dart'; });
    return { darts: darts.length, wrong: darts.filter(function (e) { return e.fix && e.fix.to !== e.found; }).length, missed: l.filter(function (e) { return e.kind !== 'dart' && e.fix; }).length, images: l.filter(function (e) { return e.pic || e.img; }).length };
  }

  // Fälle mit Bild, deren Pfeilspitze noch niemand bestätigt hat, neueste zuerst
  function openTips(l) {
    var done = {}; l.forEach(function (e) { if (e.kind === 'tip') done[e.of] = 1; });
    return l.filter(function (e) { return e.pic && !done[e.id]; }).reverse();
  }

  var api = { openTips: openTips, TALK: TALK, mood: mood, clips: clips, event: event, comment: comment, parseCorrection: parseCorrection, KEY: KEY, createLog: createLog, logSummary: logSummary };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DartExtras = api;
})(typeof self !== 'undefined' ? self : this);
