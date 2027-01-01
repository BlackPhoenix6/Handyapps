/* Abgleich der Statistik mit dem Online-Speicher.
   Der Browser bleibt der Arbeitsspeicher der App (schnell, auch ohne Netz). Dieses Modul vergleicht ihn mit dem Konto:
   Was sich lokal seit dem letzten Abgleich geändert hat, wird hochgeladen, was online neuer ist, wird übernommen.
   Je Spiel und Spieler gibt es einen Eintrag: { j: JSON-Text, del: gelöscht?, u: Serverzeit }.
   Schlüssel: g:<id> Spiel, p:<id> Spieler samt Summen der alten App, me = „Ich“.
   backend: pull(seit) -> [{ k, j, del, u }], push([{ k, j, del }]) */
(function (root) {
  'use strict';
  var MAX_GAMES = 400, OVERLAP = 120000, STATE = 'dart.sync';

  function hash(s) {
    var h = 2166136261, i;
    for (i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return s.length + '.' + (h >>> 0).toString(36);
  }
  function parse(s, def) { try { var v = JSON.parse(s); return v == null ? def : v; } catch (e) { return def; } }

  function createSync(ls, backend) {
    function read(k, def) { return parse(ls.getItem(k), def); }
    function fresh(uid) { return { uid: uid, last: 0, seen: {}, dead: {}, alias: {}, at: 0 }; }
    function state() { return read(STATE, null); }
    function save(st) { ls.setItem(STATE, JSON.stringify(st)); }

    // Lokaler Stand als { Schlüssel: JSON-Text }
    function localItems() {
      var out = {}, lg = read('dart.legacy', {}), me = read('dart.me', null);
      read('dart.games', []).forEach(function (g) { out['g:' + g.id] = JSON.stringify(g); });
      read('dart.players', []).forEach(function (p) {
        out['p:' + p.id] = JSON.stringify({ id: p.id, name: p.name, so: p.so ? 1 : 0, fun: p.fun ? 1 : 0, lg: lg[p.id] || null });
      });
      if (me) out.me = JSON.stringify(me);
      return out;
    }
    function store(items) {
      var games = [], players = [], lg = {}, order = {}, sel, me = null;
      read('dart.players', []).forEach(function (p, i) { order[p.id] = i; });
      Object.keys(items).forEach(function (k) {
        var v = parse(items[k], null); if (!v) return;
        if (k === 'me') me = v;
        else if (k[0] === 'g') games.push(v);
        else { var p = { id: v.id, name: v.name }; if (v.so) p.so = 1; if (v.fun) p.fun = 1; players.push(p); if (v.lg) lg[v.id] = v.lg; }
      });
      games.sort(function (a, b) { return a.ts - b.ts; });
      players.sort(function (a, b) { return (a.id in order ? order[a.id] : 1e6) - (b.id in order ? order[b.id] : 1e6); });
      sel = read('dart.sel', []);
      ls.setItem('dart.games', JSON.stringify(games.slice(-MAX_GAMES)));
      ls.setItem('dart.players', JSON.stringify(players));
      ls.setItem('dart.legacy', JSON.stringify(lg));
      ls.setItem('dart.me', JSON.stringify(me));
      return sel;
    }
    function valid(k, v) {
      if (!v) return false;
      if (k === 'me') return typeof v === 'string';
      if (k[0] === 'g') return 'g:' + v.id === k && Array.isArray(v.turns) && Array.isArray(v.pl) && v.turns.every(function (t) { return t && Array.isArray(t.d); });
      return k[0] === 'p' && 'p:' + v.id === k && typeof v.name === 'string' && !!v.name;
    }
    function resolve(alias, id) { var n = 0; while (alias[id] && n++ < 20) id = alias[id]; return id; }

    // Online-Änderungen in den lokalen Stand übernehmen
    function apply(st, rows) {
      var items = localItems(), first = !st.last, k;
      // Neues Gerät an einem Konto mit Daten: vorbelegte Spieler ohne eigene Spiele weichen dem Stand des Kontos
      if (first && rows.some(function (r) { return r.k[0] === 'p' && !r.del; })) {
        var used = {};
        read('dart.games', []).forEach(function (g) { g.pl.forEach(function (id) { used[id] = 1; }); });
        for (k in items) if (k[0] === 'p' && !used[k.slice(2)] && parse(items[k], {}).lg) delete items[k];
      }
      rows.forEach(function (r) {
        var k = r.k, loc = items[k], h = hash(r.j || ''), dirty = loc != null && st.seen[k] !== hash(loc);
        if (r.u > st.last) st.last = r.u;
        if (k === 'share') { ls.setItem('dart.shareCode', JSON.stringify(r.del ? null : { uid: st.uid, code: parse(r.j, null) })); return; }   // Code des geteilten Protokolls, für die Bilder am PC
        if (r.del) {
          if (st.dead[k]) return;
          var to = (parse(r.j, null) || {}).to; if (to) st.alias[k.slice(2)] = to;
          st.dead[k] = 1; delete st.seen[k]; delete items[k];
          return;
        }
        var v = parse(r.j, null);
        if (!valid(k, v) || st.seen[k] === h) return;
        delete st.dead[k]; st.seen[k] = h;
        if (dirty && loc !== r.j) {
          // beide Seiten geändert: lokal gewinnt. Beim ersten Abgleich zählt das Konto, bei Spielen der längere Stand
          if (!first) return;
          if (k[0] === 'g' && parse(loc, { turns: [] }).turns.length > v.turns.length) return;
        }
        items[k] = r.j;
      });
      // Gleicher Name auf zwei Geräten angelegt: zu einem Spieler zusammenlegen
      var by = {}, drop = [];
      Object.keys(items).filter(function (k) { return k[0] === 'p'; }).forEach(function (k) {
        var p = parse(items[k], {}), n = p.name.toLowerCase(); (by[n] || (by[n] = [])).push(p);
      });
      Object.keys(by).forEach(function (n) {
        var l = by[n]; if (l.length < 2) return;
        l.sort(function (a, b) { return !!st.seen['p:' + b.id] - !!st.seen['p:' + a.id] || (a.id < b.id ? -1 : 1); });
        var keep = l[0];
        l.slice(1).forEach(function (p) {
          st.alias[p.id] = keep.id; delete items['p:' + p.id];
          if (st.seen['p:' + p.id]) { drop.push({ k: 'p:' + p.id, j: JSON.stringify({ to: keep.id }), del: true }); delete st.seen['p:' + p.id]; st.dead['p:' + p.id] = 1; }
          if (!keep.lg && p.lg) { keep.lg = p.lg; items['p:' + keep.id] = JSON.stringify(keep); }
        });
      });
      var al = st.alias, map = function (id) { return resolve(al, id); };
      if (Object.keys(al).length) {
        Object.keys(items).forEach(function (k) {
          if (k[0] === 'p') return;
          var v = parse(items[k], null);
          if (k === 'me') { items[k] = JSON.stringify(map(v)); return; }
          if (!v.pl.some(function (id) { return al[id]; }) && !v.turns.some(function (t) { return al[t.p]; })) return;
          v.pl = v.pl.map(map); v.turns.forEach(function (t) { t.p = map(t.p); }); if (v.w) v.w = map(v.w); if (v.so) v.so = v.so.map(map);
          items[k] = JSON.stringify(v);
        });
      }
      if (items.me && !items['p:' + parse(items.me, '')]) delete items.me;
      var sel = store(items);
      ls.setItem('dart.sel', JSON.stringify(sel.map(map).filter(function (id, i, a) { return items['p:' + id] && a.indexOf(id) === i; })));
      return drop;
    }

    // pull=false: nur hochladen (während eines Spiels). Ergebnis: { changed, pushed }
    async function run(uid, pull, idle) {
      var st = state(); if (!st || st.uid !== uid) st = fresh(uid);
      var before = JSON.stringify(localItems()), drop = [], changed = false;
      if (pull) {
        var rows = await backend.pull(st.last ? Math.max(1, st.last - OVERLAP) : 0);
        if (idle && !idle()) return { changed: false, pushed: 0, later: true };   // Spiel wurde inzwischen gestartet
        drop = apply(st, rows); changed = before !== JSON.stringify(localItems());
        if (!st.last) st.last = 1;
        // Verworfene Spieler auch dann noch melden, wenn das Hochladen jetzt scheitert
        st.drop = (st.drop || []).concat(drop); save(st);
      } else if (!st.last) return { changed: false, pushed: 0 };   // erster Abgleich erst nach dem Spiel
      var items = localItems(), gone = read('dart.gone', []), out = (st.drop || []).slice();
      Object.keys(items).forEach(function (k) { if (st.seen[k] !== hash(items[k])) out.push({ k: k, j: items[k], del: false }); });
      gone.forEach(function (k) { if (st.seen[k] && !(k in items)) out.push({ k: k, j: '', del: true }); });
      for (var i = 0; i < out.length; i += 200) {
        var part = out.slice(i, i + 200);
        await backend.push(part);
        part.forEach(function (r) { if (r.del) { delete st.seen[r.k]; st.dead[r.k] = 1; } else { st.seen[r.k] = hash(r.j); delete st.dead[r.k]; } });
        save(st);
      }
      var rest = read('dart.gone', []).filter(function (k) { return gone.indexOf(k) < 0; });
      if (gone.length) ls.setItem('dart.gone', JSON.stringify(rest));
      st.drop = []; st.at = Date.now(); save(st);
      return { changed: changed, pushed: out.length };
    }
    return { run: run, state: state, reset: function () { ls.setItem(STATE, 'null'); } };
  }

  // Meldungen in Klartext
  function errorText(e) {
    var c = String(e && e.code || '');
    if (/popup-blocked/.test(c)) return 'Der Browser hat das Anmeldefenster blockiert. Erlaube Pop-ups für diese Seite und tippe noch einmal.';
    if (/popup-closed|cancelled-popup|user-cancelled/.test(c)) return 'Anmeldung abgebrochen.';
    if (/unauthorized-domain/.test(c)) return 'Diese Adresse ist in Firebase noch nicht freigegeben (Authentication, Einstellungen, Autorisierte Domains).';
    if (/operation-not-allowed|configuration-not-found/.test(c)) return 'Die Google-Anmeldung ist in Firebase noch nicht eingeschaltet.';
    if (/permission-denied/.test(c)) return 'Firebase verweigert den Zugriff. Die Regeln der Datenbank fehlen oder stimmen nicht.';
    if (/not-found/.test(c)) return 'In Firebase ist noch keine Firestore-Datenbank angelegt.';
    if (/resource-exhausted/.test(c)) return 'Das kostenlose Tageslimit ist erreicht. Morgen geht es weiter, bis dahin speichert das Handy.';
    if (/network|unavailable|deadline|^unknown$/.test(c) || /failed to fetch/i.test(String(e && e.message))) return 'Gerade kein Netz. Das Handy speichert weiter, der Abgleich folgt später.';
    if (/^auth\//.test(c)) return 'Die Anmeldung hat nicht geklappt (' + c + '). Prüfe die Internetverbindung und schalte einen Werbeblocker für diese Seite aus.';
    return 'Der Abgleich hat nicht geklappt' + (c ? ' (' + c + ')' : '') + '. Das Handy speichert weiter.';
  }

  // ---------- Fehlerprotokoll teilen ----------
  // Lädt das Protokoll unter einem zufälligen Code hoch: Messwerte in Blöcken je Tag (m<Tag>_0 …), jeden Fall mit Bildern einzeln (i_…).
  // Übertragen wird nur, was sich geändert hat.
  function createLogShare(ls, fb, readAll, readPic) {
    var KEY = 'dart.logShare';
    function state() { try { return JSON.parse(ls.getItem(KEY)); } catch (e) { return null; } }
    function save(s) { ls.setItem(KEY, JSON.stringify(s)); }
    function newCode() { var a = new Uint8Array(16); globalThis.crypto.getRandomValues(a); return Array.from(a).map(function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
    function sum(t) { var h = 5381; for (var i = 0; i < t.length; i++) h = (h * 33 ^ t.charCodeAt(i)) >>> 0; return t.length + '.' + h; }
    return {
      state: state,
      start: function (uid) { var s = state(); if (!s || s.uid !== uid) { s = { code: newCode(), uid: uid, sent: {}, at: 0 }; save(s); } return s; },
      stop: async function (more) { var s = state(); if (s) { await fb.logDel(s.code, Object.keys(s.sent).concat(more || [])); if (fb.push && s.pub) await fb.push([{ k: 'share', j: '', del: true }]); ls.removeItem(KEY); } },
      // opt.wait: neue Bilder erst später schicken (mobiles Netz), opt.step(n): so viele Bilder stehen noch aus
      run: async function (uid, info, opt) {
        opt = opt || {};
        var s = state(); if (!s || s.uid !== uid) return null;
        var l = await readAll(), want = {}, pics = [], part = [], size = 0, n = 0, day = '', i, j, e;
        function flush() { if (part.length) want['m' + day + '_' + n++] = JSON.stringify({ info: info, log: part }); part = []; size = 0; }
        async function put(k, c, body) {
          s.sent[k] = ''; save(s);   // vorher merken, damit auch ein abgebrochener Versuch später gelöscht wird
          await fb.logPut(s.code, k, body);
          if (!state()) { await fb.logDel(s.code, [k]); return false; }   // inzwischen ausgeschaltet
          s.sent[k] = c; save(s); return true;
        }
        for (i = 0; i < l.length; i++) {
          e = l[i];
          if (e.pic) { pics.push(e); want['i_' + e.id] = 1; continue; }
          var d = new Date(e.ts).toISOString().slice(0, 10); if (d !== day) { flush(); day = d; n = 0; }
          j = JSON.stringify(e).length; if (size + j > 600000) flush();
          part.push(e); size += j;
        }
        flush();
        for (j in want) if (want[j] !== 1) { var c = sum(want[j]); if (s.sent[j] !== c && !await put(j, c, want[j])) return null; }
        pics = pics.map(function (q) { return { e: q, k: 'i_' + q.id, c: sum(JSON.stringify(q)) }; }).filter(function (q) { return s.sent[q.k] !== q.c; });
        s.wait = opt.wait ? pics.length : 0;
        if (!opt.wait) for (i = 0; i < pics.length; i++) {
          if (opt.step) opt.step(pics.length - i);
          var img = await readPic(pics[i].e.id); e = Object.assign({}, pics[i].e); delete e.pic;
          var body = JSON.stringify(Object.assign({}, e, img ? { img: img } : {})); if (body.length > 890000) body = JSON.stringify(e);
          if (!await put(pics[i].k, pics[i].c, body)) return null;
        }
        var gone = Object.keys(s.sent).filter(function (q) { return !(q in want); });
        if (gone.length) { await fb.logDel(s.code, gone); gone.forEach(function (q) { delete s.sent[q]; }); }
        // den Code im eigenen Konto hinterlegen, damit der PC die Bilder findet
        if (fb.push && s.pub !== s.code) { await fb.push([{ k: 'share', j: JSON.stringify(s.code), del: false }]); s.pub = s.code; }
        s.at = Date.now(); save(s); return s;
      }
    };
  }

  // Geteilte Bilder lesen, zum Beispiel am PC. Erst nur die Namen, Bilder einzeln erst beim Anzeigen.
  function createLogReader(cfg, get) {
    var host = cfg.emulator ? 'http://127.0.0.1:8080' : 'https://firestore.googleapis.com', key = 'key=' + cfg.apiKey;
    function base(code) { return host + '/v1/projects/' + cfg.projectId + '/databases/(default)/documents/protokolle/' + code + '/e'; }
    async function load(u) { var r = await (get || fetch)(u); if (!r.ok) throw { code: r.status === 403 ? 'permission-denied' : r.status === 429 ? 'resource-exhausted' : 'unavailable' }; return r.json(); }
    async function doc(code, k) { return JSON.parse((await load(base(code) + '/' + encodeURIComponent(k) + '?' + key)).fields.j.stringValue); }
    async function names(code) {
      var page = '', l = [];
      do {
        var j = await load(base(code) + '?pageSize=300&mask.fieldPaths=o&' + key + (page ? '&pageToken=' + encodeURIComponent(page) : ''));
        (j.documents || []).forEach(function (d) { l.push(decodeURIComponent(d.name.split('/').pop())); }); page = j.nextPageToken || '';
      } while (page);
      return l;
    }
    // Bestätigte Spitzen, die andere Geräte hochgeladen haben
    async function tips(code, l) {
      var d = await Promise.all((l || await names(code)).filter(function (k) { return k.slice(0, 2) === 't_'; }).map(function (k) { return doc(code, k).then(function (v) { return { k: k, log: v.log || [] }; }); }));
      return d;
    }
    return {
      names: names, doc: doc, tips: tips,
      // { open: Bilder ohne bestätigte Spitze (neueste zuerst), done: Anzahl, mine: eigene Bestätigungen }
      open: async function (code, me) {
        var l = await names(code), ms = l.filter(function (k) { return k[0] === 'm'; }), done = {}, mine = [], t = await tips(code, l), days = await Promise.all(ms.map(function (k) { return doc(code, k); }));
        days.forEach(function (v) { (v.log || []).forEach(function (e) { if (e.kind === 'tip') done[e.of] = 1; }); });
        t.forEach(function (v) { v.log.forEach(function (e) { done[e.of] = 1; }); if (v.k === me) mine = v.log; });
        return { open: l.filter(function (k) { return k.slice(0, 2) === 'i_' && !done[k.slice(2)]; }).map(function (k) { return { id: k.slice(2) }; }).sort(function (a, b) { return a.id < b.id ? 1 : -1; }), done: Object.keys(done).length, mine: mine };
      }
    };
  }

  var api = { createSync: createSync, createLogShare: createLogShare, createLogReader: createLogReader, errorText: errorText, hash: hash };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DartCloud = api;
})(typeof self !== 'undefined' ? self : this);
