(function () {
  'use strict';
  var C = window.DartCore, SD = window.DartStats, M = window.DartModes, Netz = window.DartNetz;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  // ---------- Zustand ----------
  var stream = null, vw = 0, vh = 0, DW = 640, DH = 360, K = 1;
  var hi = document.createElement('canvas'), hctx = null, HW = 0, HH = 0, roi = null, Hhi = null, dmask = null, miniBox = null;
  var small = document.createElement('canvas'), sctx = null;
  var calPts = [], H = null, Hinv = null, mask = null;
  var phase = 'setup';                     // setup | cal | game
  var cfg = { start: 501, dbl: true, so: [], legs: 1, sets: 1 }, match = null;
  var players = [], cur = 0, turn = { start: 501, darts: [] }, history = [];
  var soundOn = true, lastTip = null, thr = 35;
  var det = { prev: null, baseline: null, lastMotion: 0, changed: false, rebase: true, turnStart: true, empty: null, still: null, noise: [], moveN: 0, look: 0, handN: 0, onBoard: false, full: 0, want: 0, scan: false, vt: -1, vtAt: 0, froze: false, keep: null, skip: null, retry: false, hold: 0, moved: false, net: false }, rings = null, bare = null, maskN = 1, tileB = 8;
  function clearTurnState() { det.free = false; det.block = 0; det.keep = null; det.skip = null; det.retry = false; det.empty = null; det.onBoard = false; det.full = 0; det.handN = 0; det.recheck = 0; det.force = false; det.near = null; }
  var cs0 = getComputedStyle(document.documentElement);
  function cv(n, d) { return (cs0.getPropertyValue(n) || d).trim() || d; }
  var COL = { accent: cv('--accent', '#a78bfa'), gold: cv('--gold', '#e8b94a'), red: cv('--red', '#e5484d') };
  var NUMFONT = '800 %spx "Big Shoulders Display", system-ui, sans-serif';
  var align = { ref: null, img: null, bad: 0, next: 0, lost: false, up: false };
  var dragIdx = -1, autoTry = false, autoStable = null, rotSteps = 0, calAuto = false;
  var lightNow = 0, padCb = null, padMult = 1, track = null, zoomCaps = null, zoomTimer = null;

  var X = window.DartExtras, log = X.createLog(window.indexedDB, 5000, 500, 700), shots = [];
  var putRaw = log.put; log.put = function (e) { if (!e.v) e.v = VER; return putRaw(e); };   // mit welcher Version aufgezeichnet

  // ---------- Speicher & Spieler ----------
  var cloud = { on: !!(window.DartFirebaseConfig && window.DartCloud), ready: false, user: null, state: '', err: '', busy: null, again: 0, timer: null };
  var mem = {}, memStore = { getItem: function (k) { return k in mem ? mem[k] : null; }, setItem: function (k, v) { mem[k] = String(v); } }, ls = memStore;
  try { window.localStorage.setItem('dart.t', '1'); window.localStorage.removeItem('dart.t'); ls = window.localStorage; } catch (e) {}
  var store = DartStats.createStore({ getItem: function (k) { return ls.getItem(k); }, setItem: function (k, v) { ls.setItem(k, v); cloudTouch(); } }), selected = store.selection(), gameLog = null;
  var view = 'play', page = '', statsY = 0, moveAt = -1, markAt = -1;   // markAt: hervorgehobene, moveAt: zum Umbuchen geöffnete Aufnahme
  var statsModes = [], statsPid = null, statsTab = 'ueber', statsPeriod = 'all', cmpMetric = 'avg', heatPos = 0, heatMode = 'punkte', heatZoom = 'full', heatGame = 'all', heatSpread = true;
  store.repairWins();
  // Bittet den Browser, die Daten bei Platzmangel nicht von selbst zu löschen
  try { navigator.storage.persist().catch(function () {}); } catch (e) {}
  // Beim allerersten Start die Spieler und Summen aus der alten App übernehmen (einmalig)
  if (window.DartLegacySeed && !ls.getItem('dart.seeded')) { store.importLegacy(window.DartLegacySeed); ls.setItem('dart.seeded', '1'); }
  // „Ich“ vorbelegen, solange nichts gewählt ist (änderbar unter Einstellungen → Spieler)
  if (!store.me()) { var meP = store.players().filter(function (p) { return p.name.toLowerCase() === 'arthur'; })[0]; if (meP) store.setMe(meP.id); }
  // Birgit und Renate beenden mit Single-Out (einmalig vorbelegt, danach gilt der Schalter)
  if (!ls.getItem('dart.soSeeded')) {
    store.players().forEach(function (p) { if (/^(birgit|renate)$/i.test(p.name)) store.setFlag(p.id, 'so', true); });
    ls.setItem('dart.soSeeded', '1');
  }

  // … und bekommen mehr Kommentare (ebenfalls nur einmalig vorbelegt)
  if (!ls.getItem('dart.funSeeded')) {
    store.players().forEach(function (p) { if (/^(birgit|renate)$/i.test(p.name)) store.setFlag(p.id, 'fun', true); });
    ls.setItem('dart.funSeeded', '1');
  }

  // ---------- Setup ----------
  function renderPlayers() {
    var list = store.players();
    selected = selected.filter(function (id) { return list.some(function (p) { return p.id === id; }); });
    $('plist').innerHTML = list.length ? list.map(function (p) {
      var i = selected.indexOf(p.id);
      return '<button class="pchip' + (i >= 0 ? ' on' : '') + '" data-id="' + p.id + '">' + (i >= 0 ? '<b>' + (i + 1) + '</b>' : '') + esc(p.name) + '</button>';
    }).join('') : '<p class="hint">Noch keine Spieler. Namen eingeben und „Hinzufügen“ tippen. Spieler und Statistiken bleiben auf diesem Handy gespeichert.</p>';
    renderOuts(list); renderOpen();
  }
  // Single-Out je ausgewähltem Spieler, nur sinnvoll bei Double-Out
  function renderOuts(list) {
    var sel = selected.map(function (id) { return list.filter(function (p) { return p.id === id; })[0]; }).filter(Boolean);
    $('soutBox').classList.toggle('hidden', !$('doubleOut').checked || !sel.length);
    $('soutList').innerHTML = sel.map(function (p) {
      return '<label class="switch"><span>' + esc(p.name) + '</span><input type="checkbox" data-id="' + p.id + '" aria-label="Single-Out für ' + esc(p.name) + '"' + (p.so ? ' checked' : '') + '></label>';
    }).join('');
    renderFun(sel);
  }
  $('soutList').onchange = function (e) { store.setFlag(e.target.getAttribute('data-id'), 'so', e.target.checked); };
  function renderFun(sel) {
    $('funBox').classList.toggle('hidden', !$('talk').checked || !sel.length);
    $('funList').innerHTML = sel.map(function (p) { return '<button class="pchip' + (p.fun ? ' on' : '') + '" data-id="' + p.id + '" aria-pressed="' + !!p.fun + '">' + (p.fun ? '<b><svg class="i"><use href="#i-check"/></svg></b>' : '') + esc(p.name) + '</button>'; }).join('');
  }
  $('funList').onclick = function (e) {
    var b = e.target.closest('.pchip'); if (!b) return;
    store.setFlag(b.getAttribute('data-id'), 'fun', b.getAttribute('aria-pressed') !== 'true'); renderOuts(store.players());
  };
  $('talk').checked = ls.getItem('dart.talk') !== '0';
  $('talk').onchange = function () { ls.setItem('dart.talk', this.checked ? '1' : '0'); renderOuts(store.players()); };
  $('doubleOut').onchange = function () { renderOuts(store.players()); };
  $('plist').onclick = function (e) {
    var b = e.target.closest('.pchip'); if (!b) return;
    var id = b.getAttribute('data-id'), i = selected.indexOf(id);
    if (i >= 0) selected.splice(i, 1); else if (selected.length < 6) selected.push(id);
    store.setSelection(selected); renderPlayers();
  };
  function addNewPlayer() {
    var p = store.addPlayer($('newName').value);
    if (!p) return;
    $('newName').value = '';
    if (selected.indexOf(p.id) < 0 && selected.length < 6) selected.push(p.id);
    store.setSelection(selected); renderPlayers();
  }
  $('addNew').onclick = addNewPlayer;
  $('newName').addEventListener('keydown', function (e) { if (e.key === 'Enter') addNewPlayer(); });
  // Startzahl oder Übungsspiel: pick = { v: Zahl } oder { mode: Kürzel }
  var pick = { v: 501 }, customOpen = false;
  function setPick(p) {
    pick = p; if (p.v) $('startScore').value = p.v;
    try { ls.setItem('dart.pick', JSON.stringify(p)); } catch (e) {}
    $('camError').classList.add('hidden'); renderPick(); if (p.mode === 'train') trainOn();
  }
  // Das KI-Training braucht die Bilder aller Würfe
  function trainOn() { if (!$('trainMode').checked) { $('trainMode').checked = true; $('trainMode').onchange(); } }
  function renderPick() {
    var m = pick.mode ? M.MODES[pick.mode] : null, std = !m && [301, 501, 701].indexOf(pick.v) >= 0;
    function mark(x, on) { x.classList.toggle('on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); }
    [].forEach.call($('startSeg').children, function (x) { mark(x, x.id === 'customBtn' ? !std : +x.getAttribute('data-v') === pick.v); });
    $('customBtn').setAttribute('aria-expanded', customOpen ? 'true' : 'false');
    $('customBox').classList.toggle('hidden', !customOpen);
    $('x01Opts').classList.toggle('hidden', !!m);
    $('pickInfo').classList.toggle('hidden', std);
    $('pickInfo').innerHTML = m ? '<b>' + m.name + '.</b> ' + m.hint : '<b>Startzahl ' + pick.v + '</b>';
    $('startMore').innerHTML = M.STARTS.map(function (v) { return '<button type="button" class="pchip' + (pick.v === v ? ' on' : '') + '" data-v="' + v + '" aria-pressed="' + (pick.v === v) + '">' + v + '</button>'; }).join('');
    $('modeList').innerHTML = M.GROUPS.map(function (g) {
      return '<h3>' + g[0] + '</h3>' + g[1].map(function (k) { var q = M.MODES[k]; return '<button type="button" class="mode' + (pick.mode === k ? ' on' : '') + '" data-mode="' + k + '" aria-pressed="' + (pick.mode === k) + '">' + q.name + '<small>' + q.hint + '</small></button>'; }).join('');
    }).join('');
  }
  $('startSeg').onclick = function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.id === 'customBtn') { customOpen = !customOpen; renderPick(); return; }
    customOpen = false; $('ownStart').value = ''; setPick({ v: +b.getAttribute('data-v') });
  };
  $('customBox').onclick = function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var k = b.getAttribute('data-mode'); $('ownStart').value = '';
    if (k) customOpen = false;
    setPick(k ? { mode: k } : { v: +b.getAttribute('data-v') });
    if (k) $('startSeg').scrollIntoView({ block: 'center' });
  };
  $('ownStart').oninput = function () { var v = +this.value; if (v % 1 === 0 && v >= 2 && v <= 9999) setPick({ v: v }); };
  try { var pk = JSON.parse(ls.getItem('dart.pick')); if (pk && (M.MODES[pk.mode] || pk.v >= 2)) { pick = pk; if (pk.v) $('startScore').value = pk.v; } } catch (e) {}
  renderPick();

  // Angefangene Spiele
  function openName(o) { return o.c.mode ? M.MODES[o.c.mode].name : o.c.start + (o.match.sets > 1 ? ', Satz ' + o.match.set : '') + (o.match.legs * o.match.sets > 1 ? ', Leg ' + o.match.leg : ''); }
  function renderOpen() {
    var l = store.openGames().filter(function (o) { return !o.c.mode || M.MODES[o.c.mode]; });
    $('openBox').classList.toggle('hidden', !l.length);
    var cards = l.map(function (o) {
      return '<div class="ogame"><p><b>' + openName(o) + '</b>' + o.players.map(function (p, i) { return esc(p.name) + ' ' + (o.c.mode ? M.MODES[o.c.mode].show(p.st) : i === o.cur ? C.evaluateTurn(o.turn.start, o.turn.darts, SD.needsDouble(o.c, p.id)).rem : p.rem); }).join(', ') +
        '<br>' + new Date(o.ts).toLocaleString('de-DE', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' Uhr</p><div class="r"><button class="primary" data-open="' + esc(o.id) + '">Weiterspielen</button><button class="ghost" data-odel="' + esc(o.id) + '">Verwerfen</button></div></div>';
    });
    $('openBox').innerHTML = l.length ? '<h2>Weiterspielen</h2>' + cards[0] + (l.length > 1 ? '<details><summary><svg class="i chev"><use href="#i-next"/></svg>' + (l.length - 1) + (l.length > 2 ? ' ältere Spiele' : ' älteres Spiel') + '</summary>' + cards.slice(1).join('') + '</details>' : '') : '';
  }
  $('openBox').onclick = function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var id = b.getAttribute('data-open') || b.getAttribute('data-odel'), o = store.openGames().filter(function (x) { return x.id === id; })[0];
    if (!o) { renderOpen(); return; }
    if (b.hasAttribute('data-odel')) { if (confirm('Dieses Spiel verwerfen? Weiterspielen geht dann nicht mehr. Schon geworfene Pfeile bleiben in der Statistik.')) { store.dropOpen(id); renderOpen(); } return; }
    pend = o; if (o.cam) runCam(); else startGame();
  };
  // Nach jeder Änderung den ganzen Spielstand sichern
  function saveOpen() {
    if (!match) return;
    if (ev().won && afterLeg(players[cur]).all) { store.dropOpen(match.id); return; }
    if (!turn.darts.length && !history.length) { store.dropOpen(match.id); return; }
    var logs = [];
    function li(l) { if (!l) return -1; var i = logs.indexOf(l); return i < 0 ? logs.push(l) - 1 : i; }
    var hist = history.map(function (h) { return Object.assign({}, h, { log: li(h.log) }); }), gl = li(gameLog);
    var ok = store.saveOpen({ id: match.id, gid: gameLog ? gameLog.id : null, ts: Date.now(), cam: !!stream, c: { start: cfg.start, dbl: cfg.dbl, so: cfg.so, mode: cfg.mode }, match: match, players: players, cur: cur, turn: turn, hist: hist, logs: logs, gl: gl });
    if (!ok) $('saveErr').classList.remove('hidden');
  }
  function resumeGame(o) {
    cfg.start = o.c.start; cfg.dbl = o.c.dbl; cfg.so = o.c.so; cfg.mode = o.c.mode;
    match = o.match; players = o.players; cur = o.cur; turn = o.turn; gameLog = o.logs[o.gl] || null;
    history = o.hist.map(function (h) { h.log = o.logs[h.log] || null; return h; });
    lastTip = null; lastBig = { id: null, val: null }; lastDarts = turn.darts.length;
    backToGame();
  }
  // Gewinnlegs und Gewinnsätze
  function renderMatch() {
    ['legs', 'sets'].forEach(function (k) {
      $(k + 'Val').textContent = cfg[k];
      $(k + 'Minus').disabled = cfg[k] <= 1; $(k + 'Plus').disabled = cfg[k] >= 9;
    });
    $('matchHint').textContent = cfg.sets > 1
      ? 'Einen Satz gewinnt, wer zuerst ' + legsText(cfg.legs) + ' hat. Das Spiel gewinnt, wer zuerst ' + setsText(cfg.sets) + ' hat.'
      : cfg.legs > 1 ? 'Wer zuerst ' + legsText(cfg.legs) + ' hat, gewinnt.' : 'Ein einzelnes Leg.';
  }
  function legsText(n) { return n + (n === 1 ? ' Leg' : ' Legs'); }
  function setsText(n) { return n + (n === 1 ? ' Satz' : ' Sätze'); }
  ['legs', 'sets'].forEach(function (k) {
    cfg[k] = Math.max(1, Math.min(9, parseInt(ls.getItem('dart.' + k), 10) || 1));
    function step(n) { return function () { cfg[k] = Math.max(1, Math.min(9, cfg[k] + n)); try { ls.setItem('dart.' + k, String(cfg[k])); } catch (e) {} renderMatch(); }; }
    $(k + 'Minus').onclick = step(-1); $(k + 'Plus').onclick = step(1);
  });
  renderMatch();
  function needPlayers() {
    var need = pick.mode && M.MODES[pick.mode].min || 1;
    if (selected.length && selected.length < need) {
      $('camError').textContent = M.MODES[pick.mode].name + ' braucht mindestens ' + need + ' Spieler.';
      $('camError').classList.remove('hidden'); return false;
    }
    if (pick.mode && M.MODES[pick.mode].solo && selected.length > 1) {
      $('camError').textContent = 'Das KI-Training geht nur allein. Bitte nur eine Person auswählen.';
      $('camError').classList.remove('hidden'); return false;
    }
    if (!selected.length) {
      $('camError').textContent = 'Bitte mindestens einen Spieler auswählen oder hinzufügen.';
      $('camError').classList.remove('hidden'); return false;
    }
    return true;
  }
  // Empfindlichkeit: rechts = empfindlicher = kleinere Schwelle. „Auto“ gleicht dunkle Bilder an und schaut bei Zweifeln genauer hin.
  var sens = { auto: true, v: 30 };
  try { sens = Object.assign(sens, JSON.parse(localStorage.getItem('dart.sens') || '{}')); } catch (e) {}
  function setSens(save) {
    thr = sens.auto ? 30 : 65 - sens.v;
    [].forEach.call(document.querySelectorAll('[data-sens]'), function (b) { b.querySelector('[type=checkbox]').checked = sens.auto; b.querySelector('[type=range]').value = sens.v; b.querySelector('.sensman').classList.toggle('hidden', sens.auto); });
    $('btnSens').textContent = 'Empfindlichkeit: ' + (sens.auto ? 'Auto' : sens.v > 36 ? 'hoch' : sens.v < 24 ? 'niedrig' : 'mittel');
    if (save) try { localStorage.setItem('dart.sens', JSON.stringify(sens)); } catch (e) {}
  }
  [].forEach.call(document.querySelectorAll('[data-sens]'), function (b) {
    b.innerHTML = '<label class="switch"><span>Automatisch<small>Die App passt sich dem Licht selbst an.</small></span><input type="checkbox"></label><div class="sensman"><label>Von Hand<input type="range" min="15" max="50" autocomplete="off"></label><p class="hint">Nach rechts sieht die App mehr. Nach links, wenn Schatten oder Flackern als Wurf gezählt werden.</p></div>';
    b.querySelector('[type=checkbox]').onchange = function () { sens.auto = this.checked; setSens(true); };
    b.querySelector('[type=range]').oninput = function () { sens.v = +this.value; setSens(true); };
  });
  setSens();
  $('btnSens').onclick = function () {
    $('lightInfo').textContent = !lightNow ? '' : 'Licht auf der Scheibe: ' + (lightNow > 120 ? 'gut' : lightNow > 60 ? 'wenig, das Bild wird aufgehellt' : 'sehr wenig. Eine hellere Lampe hilft hier am meisten') + '.';
    $('sensBox').classList.remove('hidden');
  };
  $('sensClose').onclick = function () { $('sensBox').classList.add('hidden'); };
  $('sensBox').addEventListener('pointerdown', function (e) { if (e.target === this) this.classList.add('hidden'); });
  renderPlayers();

  function show(p) {
    phase = p;
    var mainEl = document.querySelector('main'); if (mainEl) mainEl.scrollTop = 0;
    $('setup').classList.toggle('hidden', p !== 'setup');
    $('cal').classList.toggle('hidden', p !== 'cal');
    $('game').classList.toggle('hidden', p !== 'game');
    $('camwrap').classList.toggle('hidden', !stream || p === 'setup');
    $('zoomRow').classList.toggle('hidden', !zoomCaps || p !== 'cal');
    document.body.classList.toggle('ingame', p === 'game'); setBig(false);
    document.body.classList.toggle('nocam', !stream || p === 'setup');
    $('btnNew').classList.toggle('hidden', p === 'setup'); $('btnStats').classList.toggle('hidden', p === 'setup');
    document.body.classList.toggle('hasnav', p === 'setup'); $('statsClose').classList.toggle('hidden', p === 'setup');
    if (p === 'setup') renderPlayers();
    $('btnRecal').classList.toggle('hidden', !(p === 'game' && stream));
    drawOverlay();
  }

  // Die letzten Meldungen kommen mit ins Protokoll, damit sich fehlende Würfe später erklären lassen
  var trail = [];
  function setStatus(t) {
    if (sticking() && /^Bereit/.test(t)) t = 'Steck die drei Pfeile';
    if (t && (!trail.length || trail[trail.length - 1].s !== t)) { trail.push({ t: Date.now(), s: t }); if (trail.length > 14) trail.shift(); }
    $('status').textContent = t; $('miniStatus').textContent = t;
  }
  function recent() { var n = Date.now(); return trail.map(function (q) { return [Math.round((n - q.t) / 100) / 10, q.s]; }); }
  // Im Spiel ist die Kamera klein; Tippen zeigt sie groß
  function setBig(on) { document.body.classList.toggle('cambig', !!on); }
  $('miniBtn').onclick = function () { setBig(true); };
  $('camSmall').onclick = function () { setBig(false); };

  // ---------- Kamera ----------
  async function startCamera() {
    if (kiOn()) Netz.start();
    if (stream) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('Kamera-Zugriff braucht https (oder localhost).');
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1440 } }, audio: false
    });
    var v = $('video');
    v.srcObject = stream;
    await v.play();
    if (!v.videoWidth) await new Promise(function (r) { v.onloadedmetadata = r; });
    vw = v.videoWidth; vh = v.videoHeight;
    $('overlay').width = vw; $('overlay').height = vh;
    DW = 640; DH = Math.round(DW * vh / vw); K = vw / DW;
    document.documentElement.style.setProperty('--ar', (vw / vh).toFixed(4));
    small.width = DW; small.height = DH;
    sctx = small.getContext('2d', { willReadFrequently: true });
    // Pfeile werden in höherer Auflösung gesucht als Bewegung, aber nur im Ausschnitt mit der Scheibe (setRoi)
    roi = null;
    hctx = hi.getContext('2d', { willReadFrequently: true });
    track = stream.getVideoTracks()[0];
    zoomCaps = null;
    try {
      var caps = track.getCapabilities ? track.getCapabilities() : null;
      if (caps && caps.zoom && caps.zoom.max > caps.zoom.min) {
        zoomCaps = caps.zoom;
        var z = $('zoom'); z.min = caps.zoom.min; z.max = caps.zoom.max; z.step = caps.zoom.step || 0.1;
        z.value = (track.getSettings && track.getSettings().zoom) || caps.zoom.min; showZoom();
      }
    } catch (e) { zoomCaps = null; }
    try { if (navigator.wakeLock) navigator.wakeLock.request('screen').catch(function () {}); } catch (e) {}
  }

  var pend = null;   // angefangenes Spiel, das gleich weitergehen soll
  $('goCam').onclick = function () { pend = null; runCam(); };
  async function runCam() {
    $('camError').classList.add('hidden');
    if (!pend && !needPlayers()) return;
    try {
      await startCamera();
    } catch (e) {
      if (pend) { startGame(); note('Kamera nicht verfügbar. Das Spiel geht ohne Kamera weiter.'); return; }
      $('camError').textContent = 'Kamera nicht verfügbar: ' + (e && e.message ? e.message : e) + ' – Zugriff erlauben oder „Ohne Kamera“ nutzen.';
      $('camError').classList.remove('hidden');
      return;
    }
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem('dart.cal')); } catch (e) {}
    if (saved && saved.vw === vw && saved.vh === vh && saved.pts && saved.pts.length === 4) {
      if (saved.zoom && zoomCaps) { try { await track.applyConstraints({ advanced: [{ zoom: saved.zoom }] }); $('zoom').value = saved.zoom; showZoom(); } catch (e) {} }
      calPts = saved.pts; applyCal(); align.ref = typeof saved.score === 'number' ? saved.score : null; align.up = !!saved.up; startGame();
    } else { enterCal(); }
  }
  $('goManual').onclick = function () { pend = null; $('camError').classList.add('hidden');
    if (pick.mode === 'train') { $('camError').textContent = 'Das KI-Training braucht die Kamera.'; $('camError').classList.remove('hidden'); return; }
    if (needPlayers()) startGame(); };
  $('btnRecal').onclick = function () { enterCal(); };

  // ---------- Zoom (Kamera-Hardware-Zoom) ----------
  function showZoom() { $('zoomVal').textContent = (+$('zoom').value).toFixed(1).replace(/\.0$/, '') + '×'; }
  function setZoom(v, done) {
    if (!zoomCaps || !track) return;
    v = Math.min(zoomCaps.max, Math.max(zoomCaps.min, v));
    $('zoom').value = v; showZoom();
    clearTimeout(zoomTimer);
    zoomTimer = setTimeout(function () {
      track.applyConstraints({ advanced: [{ zoom: v }] }).catch(function () {});
    }, 60);
    if (done) {
      // Bildausschnitt hat sich geändert: Scheibe neu einmessen
      try { localStorage.removeItem('dart.cal'); } catch (e) {}
      if (phase === 'game' || phase === 'cal') setTimeout(enterCal, 400);
    }
  }
  $('zoom').addEventListener('input', function () { setZoom(+this.value, false); });
  $('zoom').addEventListener('change', function () { setZoom(+this.value, true); });
  $('zoomIn').onclick = function () { setZoom(+$('zoom').value + Math.max(0.5, (zoomCaps ? zoomCaps.max - zoomCaps.min : 1) / 10), true); };
  $('zoomOut').onclick = function () { setZoom(+$('zoom').value - Math.max(0.5, (zoomCaps ? zoomCaps.max - zoomCaps.min : 1) / 10), true); };

  // ---------- Kalibrierung ----------
  var calBack = false;   // Einmessen mitten im Spiel: danach dort weitermachen
  function enterCal() {
    calBack = phase === 'game' && players.length > 0;
    calPts = []; H = null; Hinv = null; rotSteps = 0; calAuto = false; autoStable = null; autoTry = true;
    show('cal'); updateCalUi();
  }
  function grabRGBA() {
    sctx.drawImage($('video'), 0, 0, DW, DH);
    return sctx.getImageData(0, 0, DW, DH).data;
  }
  // Scheibe automatisch suchen. manual=true: sofort übernehmen, sonst erst nach 2 gleichen Treffern
  function runAuto(manual) {
    if (!stream || phase !== 'cal' || !sctx || $('video').readyState < 2) return;
    var r = C.findBoard(grabRGBA(), DW, DH, { rotSteps: rotSteps });
    if (!r.ok) {
      autoStable = null;
      if (manual || calPts.length === 0) $('calText').innerHTML = 'Suche Scheibe… <span class="hint">(' + r.reason + ')</span><br>Oder die 4 Punkte selbst antippen.';
      return;
    }
    var pts = r.points.map(function (p) { return { x: p.x * K, y: p.y * K }; });
    if (!manual) {
      var same = autoStable && autoStable.every(function (a, i) { return Math.hypot(a.x - pts[i].x, a.y - pts[i].y) < 5 * K; });
      if (!same) { autoStable = pts; return; }
    }
    calPts = sharpen(pts) || pts; autoTry = false; calAuto = true; updateCalUi();
  }
  setInterval(function () { if (phase === 'cal' && autoTry && calPts.length === 0) runAuto(false); }, 900);
  $('calAuto').onclick = function () { rotSteps = 0; runAuto(true); autoTry = calPts.length === 0; };
  $('calRot').onclick = function () { rotSteps = (rotSteps + 1) % 10; calPts = []; runAuto(true); };
  function applyCal() {
    H = calPts.length === 4 ? C.calibrate(calPts) : null;
    Hinv = H ? C.invert(H) : null;
    mask = null;
    dmask = null; miniBox = null;
    if (!H) return;
    mask = C.buildMask(H, DW, DH, K, 200); maskN = 0;
    for (var mi = 0; mi < mask.length; mi++) maskN += mask[mi];
    var tb = Math.max(4, Math.min(10, Math.round(Math.sqrt(maskN / 1500))));   // rund 1500 Kacheln auf der Scheibe
    if (tb !== tileB) { tileB = tb; det.prev = null; det.still = null; det.noise = []; }
    setRoi(calPts);
    Hhi = C.calibrate(calPts.map(toHi));
    dmask = C.dartMask(Hhi, HW, HH, camHi());
    // Ausschnitt für das kleine Kamerabild: die Scheibe mit etwas Rand
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (var i = 0; i < 36; i++) { var b = C.polar(i * 10, 190), q = C.apply(Hinv, b.x, b.y); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
    var s = Math.max(x1 - x0, y1 - y0);
    miniBox = { x: (x0 + x1 - s) / 2, y: (y0 + y1 - s) / 2, s: s };
  }
  function updateCalUi() {
    var n = calPts.length;
    $('calText').innerHTML = n < 4
      ? 'Punkt <b>' + (n + 1) + ' von 4</b>: Draht zwischen <b>' + C.CAL_NAMES[n] + '</b>'
      : (calAuto ? 'Scheibe erkannt. Liegt das Raster genau auf der Scheibe und steht die <b>20 oben</b>? Dann <b>Fertig</b>. Sonst „Drehen“ oder Punkte verschieben.'
                 : 'Passt das Raster auf die Scheibe? Sonst Punkte verschieben.');
    $('calDone').disabled = n < 4;
    if (n === 4) {
      H = C.calibrate(calPts); Hinv = H ? C.invert(H) : null;
      var va = H ? C.viewAngle(H, vw, vh) : null;
      if (va !== null && va < 20) $('calText').innerHTML += '<br><span class="warnline">Die Kamera steht fast genau vor der Scheibe. Von dort verdeckt der Flight oft die Spitze. Stell das Handy weiter zur Seite, dann trifft die Erkennung deutlich besser.</span>';
    }
    drawOverlay();
  }
  $('calReset').onclick = function () { calPts = []; H = null; Hinv = null; calAuto = false; autoTry = false; updateCalUi(); };
  $('calDone').onclick = function () {
    if (!calAuto) calPts = sharpen(calPts) || calPts;
    applyCal(); rings = null;
    if (H && roi && $('video').readyState > 1) { hiN = 0; keepBare(grabHi()); }
    align.up = calAuto && rotSteps === 0; refScore();
    try { localStorage.setItem('dart.cal', JSON.stringify({ vw: vw, vh: vh, pts: calPts, zoom: zoomCaps ? +$('zoom').value : null, score: align.ref, up: calAuto && rotSteps === 0 })); } catch (e) {}
    if (calBack) backToGame(); else startGame();
  };

  function evPos(e) {
    var r = $('overlay').getBoundingClientRect();
    return { x: (e.clientX - r.left) * vw / r.width, y: (e.clientY - r.top) * vh / r.height, scale: vw / r.width };
  }
  var ov = $('overlay');
  ov.addEventListener('pointerdown', function (e) {
    if (phase !== 'cal') return;
    var p = evPos(e), best = -1, bd = 36 * p.scale;
    calPts.forEach(function (c, i) { var d = Math.hypot(c.x - p.x, c.y - p.y); if (d < bd) { bd = d; best = i; } });
    autoTry = false;
    if (best < 0 && calPts.length < 4) { calPts.push({ x: p.x, y: p.y }); best = calPts.length - 1; }
    dragIdx = best;
    if (best >= 0) { ov.setPointerCapture(e.pointerId); updateCalUi(); }
  });
  ov.addEventListener('pointermove', function (e) {
    if (phase !== 'cal' || dragIdx < 0) return;
    var p = evPos(e); calPts[dragIdx] = { x: p.x, y: p.y }; updateCalUi();
  });
  ov.addEventListener('pointerup', function () { dragIdx = -1; });
  ov.addEventListener('pointercancel', function () { dragIdx = -1; });

  function drawOverlay() {
    var c = ov.getContext('2d');
    if (!vw) return;
    c.clearRect(0, 0, vw, vh);
    var lw = Math.max(2, vw / 400);
    if (Hinv && (phase === 'cal' || phase === 'game')) {
      c.lineWidth = lw; c.strokeStyle = COL.accent + 'e0';
      [C.R.bullInner, C.R.bullOuter, C.R.tripleIn, C.R.tripleOut, C.R.doubleIn, C.R.doubleOut].forEach(function (r) {
        c.beginPath();
        for (var i = 0; i <= 96; i++) {
          var p = C.polar(i * 360 / 96, r), q = C.apply(Hinv, p.x, p.y);
          if (i) c.lineTo(q.x, q.y); else c.moveTo(q.x, q.y);
        }
        c.stroke();
      });
      c.strokeStyle = COL.accent + '70';
      for (var k = 0; k < 20; k++) {
        var a = C.polar(9 + 18 * k, C.R.bullOuter), b = C.polar(9 + 18 * k, C.R.doubleOut);
        var qa = C.apply(Hinv, a.x, a.y), qb = C.apply(Hinv, b.x, b.y);
        c.beginPath(); c.moveTo(qa.x, qa.y); c.lineTo(qb.x, qb.y); c.stroke();
      }
    }
    if (Hinv && phase === 'cal') {
      c.font = NUMFONT.replace('%s', Math.round(vw / 30)); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(255,255,255,.9)';
      C.SECTORS.forEach(function (n, i) { var pp = C.polar(i * 18, 135), qq = C.apply(Hinv, pp.x, pp.y); c.fillText(String(n), qq.x, qq.y); });
      c.textAlign = 'start';
    }
    if (phase === 'cal') {
      c.font = NUMFONT.replace('%s', Math.round(vw / 24)); c.textBaseline = 'middle';
      calPts.forEach(function (p, i) {
        c.fillStyle = COL.gold; c.strokeStyle = '#0b0e12'; c.lineWidth = lw;
        c.beginPath(); c.arc(p.x, p.y, vw / 70, 0, 7); c.fill(); c.stroke();
        c.fillStyle = '#fff'; c.fillText(String(i + 1), p.x + vw / 55, p.y - vw / 55);
      });
    }
    if (phase === 'game' && lastTip) {
      c.strokeStyle = COL.gold; c.lineWidth = lw * 1.5;
      c.beginPath(); c.arc(lastTip.x, lastTip.y, vw / 60, 0, 7); c.stroke();
      c.fillStyle = COL.gold; c.font = NUMFONT.replace('%s', Math.round(vw / 20));
      c.fillText(lastTip.label, lastTip.x + vw / 50, lastTip.y - vw / 50);
    }
  }

  // ---------- Spiel ----------
  // Zurück ins laufende Spiel, Stand und Würfe bleiben
  function backToGame() {
    calBack = false; align.bad = 0; align.lost = false; align.next = 0; align.img = null; clearWarn();
    det.rebase = true; det.prev = null; det.changed = false; det.turnStart = !turn.darts.length; det.want = 0; det.scan = false; clearTurnState(); hideAlt();
    show('game'); render(); setStatus(stream ? 'Warte auf ruhiges Bild…' : '');
    if (sticking() && !bare) note('Zieh zuerst alle Pfeile. Die App braucht ein Bild der leeren Scheibe.');
  }
  function startGame() {
    if (pend) { var o = pend; pend = null; resumeGame(o); return; }
    cfg.mode = pick.mode || null; if (cfg.mode === 'train') { trainOn(); bare = null; det.stuck = null; }
    cfg.start = +$('startScore').value; cfg.dbl = $('doubleOut').checked;
    var all = store.players();
    cfg.so = cfg.dbl ? all.filter(function (p) { return p.so && selected.indexOf(p.id) >= 0; }).map(function (p) { return p.id; }) : [];
    players = selected.map(function (id) { return all.filter(function (p) { return p.id === id; })[0]; })
      .filter(Boolean).map(function (pp) { return { id: pp.id, name: pp.name, fun: !!pp.fun, rem: cfg.start, darts: 0, pts: 0, l: 0, s: 0 }; });
    if (!players.length) { show('setup'); return; }
    match = { id: store.newGameId(), legs: cfg.mode ? 1 : cfg.legs, sets: cfg.mode ? 1 : cfg.sets, set: 1, leg: 1, ts: Date.now() };
    if (cfg.mode) { gameLog = null; players.forEach(function (q) { q.st = M.MODES[cfg.mode].init(); }); } else newLog();
    align.bad = 0; align.lost = false; align.next = 0; align.img = null; clearWarn();
    cur = 0; history = []; lastTip = null; lastBig = { id: null, val: null }; lastDarts = 0; det.want = 0; det.scan = false;
    turn = { start: cfg.start, darts: [] };
    det.rebase = true; det.prev = null; det.changed = false; det.turnStart = true; clearTurnState(); hideAlt();
    show('game'); render();
    setStatus(stream ? 'Warte auf ruhiges Bild…' : '');
    if (cfg.mode === 'train') trainCall(true); else say([{ text: 'Das Spiel startet!', clip: ['Das Spiel startet!'] }].concat(turnCall()));
  }
  function multi() { return !!match && match.legs * match.sets > 1; }
  // Jedes Leg wird wie ein eigenes Spiel gespeichert, damit Schnitt, First 9 und bestes Leg stimmen
  function newLog() {
    gameLog = { id: store.newGameId(), ts: Date.now(), start: cfg.start, dbl: cfg.dbl, so: cfg.so, pl: players.map(function (p) { return p.id; }), turns: [], done: false, w: null };
    if (multi()) gameLog.m = { id: match.id, legs: match.legs, sets: match.sets, set: match.set, leg: match.leg };
  }
  // Was bedeutet ein gewonnenes Leg für den Spieler? Satz- und Spielstand danach
  function afterLeg(p) {
    var l = p.l + 1, set = l >= match.legs, s = p.s + (set ? 1 : 0);
    return { l: l, s: s, set: set, all: set && s >= match.sets };
  }
  function nextLeg() {
    var p = players[cur], a = afterLeg(p), n = players.length;
    if (a.set) { p.s = a.s; players.forEach(function (q) { q.l = 0; }); match = Object.assign({}, match, { set: match.set + 1, leg: 1 }); }
    else { p.l = a.l; match = Object.assign({}, match, { leg: match.leg + 1 }); }
    players.forEach(function (q) { q.rem = cfg.start; q.last = null; });
    cur = (match.set - 1 + match.leg - 1) % n;   // Anwurf wechselt mit jedem Leg und jedem Satz
    newLog();
  }
  function turnRecord(p, t, bust) {
    return { p: p.id, s: t.start, d: t.darts.map(function (d) { return [d.m, d.n, d.x == null ? null : d.x, d.y == null ? null : d.y]; }), b: bust ? 1 : 0 };
  }
  // Spielstand mit der laufenden Runde sichern. Läuft nach jeder Änderung, damit beim Schließen der Seite nichts fehlt.
  // Ergebnis eines Übungsspiels sichern (ohne einzelne Würfe, zählt nicht in den Schnitt)
  function saveMode() {
    var e = ev(), m = M.MODES[cfg.mode], ok = true;
    if (m.quiet) return;
    if (!e.won) store.removeGame(match.id);
    else {
      var sts = players.map(function (p, i) { return i === cur && !match.fin ? e.st : p.st; }), w = M.leader(cfg.mode, sts), res = {};
      players.forEach(function (p, i) { if (!m.low || sts[i].win) res[p.id] = m.score(sts[i]); });
      ok = store.upsertGame({ id: match.id, ts: match.ts, mode: cfg.mode, pl: players.map(function (p) { return p.id; }), turns: [], res: res, done: true, w: players.length > 1 && w >= 0 ? players[w].id : null });
    }
    $('saveErr').classList.toggle('hidden', ok && ls !== memStore);
  }
  function saveGame() {
    if (cfg.mode && match) { saveMode(); return; }
    if (!gameLog) return;
    var won = ev().won, g = {}, k; for (k in gameLog) g[k] = gameLog[k];
    g.turns = turn.darts.length ? gameLog.turns.concat([turnRecord(players[cur], turn, ev().bust)]) : gameLog.turns;
    g.done = won; g.w = won ? players[cur].id : null;
    var ok = g.turns.length ? store.upsertGame(g) : (store.removeGame(g.id), true);
    $('saveErr').classList.toggle('hidden', ok && ls !== memStore);
  }
  $('btnNew').onclick = function () {
    if (phase === 'game') {
      saveGame(); saveOpen(); gameLog = null; cloudSync(true);
    }
    det.want = 0; det.scan = false; stopListen(); hideTalk(); show('setup');
  };

  function mustDouble() { return SD.needsDouble(cfg, players[cur] && players[cur].id); }
  function others() { return players.filter(function (p, i) { return i !== cur; }).map(function (p) { return p.st; }); }
  function ev() {
    if (cfg.mode && players[cur] && players[cur].st) {
      if (match.fin) return { rem: M.MODES[cfg.mode].show(players[cur].st), st: players[cur].st, done: true, won: true, bust: false };
      var s = M.play(cfg.mode, players[cur].st, turn.darts, others());
      return { rem: M.MODES[cfg.mode].show(s), st: s, done: turn.darts.length > 2 || !!s.stop || !!s.win, won: !!s.win, bust: !!s.bust };
    }
    return evX(); }
  function evX() { return C.evaluateTurn(turn.start, turn.darts, mustDouble()); }

  var lastBig = { id: null, val: null }, lastDarts = 0;
  function tween(el, from, to) {
    if (from === to || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) { el.textContent = to; return; }
    var t0 = performance.now(), dur = Math.min(700, 260 + Math.abs(from - to) * 3);
    (function step(t) {
      var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = Math.round(from + (to - from) * e);
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  }
  function avgOf(pl) { return pl.darts ? fmtAvg(pl.pts / pl.darts * 3) : '–'; }
  function fmtAvg(v) { return v.toFixed(1).replace('.', ','); }
  function slotClass(d) { return d.m === 0 ? 'miss' : d.n === 25 ? 'bull' : d.m === 3 ? 't3' : d.m === 2 ? 'd2' : ''; }

  function render() {
    if (cfg.mode) { renderMode(); renderTurn(ev(), players[cur]); saveGame(); saveOpen(); return; }
    var e = ev(), p = players[cur], prev = lastBig;
    var sub = e.done ? (e.won ? 'Gewonnen' : stream && $('autoNext').checked ? 'Pfeile ziehen' : 'Pfeile ziehen, dann „Weiter“') : 'Wurf ' + (turn.darts.length + 1) + ' von 3';
    var co = !e.done && !e.bust ? SD.checkout(e.rem, 3 - turn.darts.length, mustDouble()) : null;
    $('board').innerHTML = '<div class="score" role="table" aria-label="Spielstand"><div class="srow shead" role="row"><span role="columnheader">' + (multi() ? (match.sets > 1 ? 'Satz ' + match.set + ', ' : '') + 'Leg ' + match.leg : 'Name') + '</span><span role="columnheader">Punkte</span><span role="columnheader">Rest</span></div>' +
      players.map(function (pl, i) {
        var on = i === cur, pts = on ? (e.bust ? 'Bust' : turn.darts.length ? turn.start - e.rem : '–') : pl.last == null ? '–' : pl.last;
        return '<div class="srow' + (on ? ' on' : '') + '" role="row"' + (on ? ' aria-current="true"' : '') + '><span class="sname" role="cell"><b>' + esc(pl.name) + '</b><small>' + (on ? sub : 'Ø ' + avgOf(pl)) + (cfg.so.indexOf(pl.id) >= 0 && !(on && e.done) ? ', Single-Out' : '') + '</small>' + (multi() ? '<small class="legs">' + (match.sets > 1 ? '<b>' + pl.s + '</b> ' + (pl.s === 1 ? 'Satz' : 'Sätze') + ', ' : '') + '<b>' + pl.l + '</b> ' + (pl.l === 1 ? 'Leg' : 'Legs') + '</small>' : '') + '</span>' +
          '<span class="spts' + (on && e.bust ? ' bust' : '') + '" role="cell">' + pts + '</span><span class="srest" role="cell"' + (on ? ' id="bigRem"' : '') + '>' + (on ? e.rem : pl.rem) + '</span>' + (on && co ? '<span class="fin" role="cell">Finish ' + co.join(' ') + '</span>' : '') + '</div>';
      }).join('') + '</div>';
    var onRow = $('board').querySelector('.srow.on');
    if (prev.id === p.id && prev.val != null && prev.val !== e.rem) tween($('bigRem'), prev.val, e.rem);
    if (prev.id !== p.id || prev.val !== e.rem) $('sr').textContent = p.name + ', Rest ' + e.rem;
    lastBig = { id: p.id, val: e.rem };
    renderTurn(e, p); saveGame(); saveOpen();
  }
  function renderTurn(e, p) {
    var chips = '', added = turn.darts.length > lastDarts ? turn.darts.length - 1 : -1;
    for (var i = 0; i < 3; i++) {
      var d = turn.darts[i];
      chips += d ? '<div class="slot ' + slotClass(d) + (i === added ? ' pop' : '') + '" data-i="' + i + '" role="button" tabindex="0" aria-label="Wurf ' + (i + 1) + ': ' + d.label + ', korrigieren">' + d.label + '<small>' + d.pts + ' Punkte</small></div>'
                : '<div class="slot empty">' + (i + 1) + '</div>';
    }
    lastDarts = turn.darts.length;
    var ld = turn.darts[turn.darts.length - 1];
    $('miniHit').innerHTML = ld ? '<b>' + ld.label + '</b> ' + ld.pts + ' Punkte' : '<span>' + esc(p.name) + ' wirft</span>';
    drawMini();
    $('chips').innerHTML = chips;
    var m = $('turnMsg'), win = e.won ? afterLeg(p) : null;
    m.className = 'turnmsg hidden';
    if (cfg.mode) modeMsg(m, e, p);
    else if (e.done) {
      if (e.won) { m.classList.remove('hidden'); m.classList.add('win'); m.textContent = p.name + ' gewinnt' + (!multi() ? '' : win.all ? ' das Spiel' : win.set ? ' den Satz' : ' das Leg') + '. Finish mit ' + turn.start + ' Punkten.'; }
      else if (e.bust) { m.classList.remove('hidden'); m.classList.add('bust'); m.textContent = 'Überworfen: Diese Runde zählt nicht, der Rest bleibt bei ' + turn.start + '.'; }
    }
    $('nextLabel').textContent = !win ? 'Weiter' : win.all ? 'Neues Spiel' : win.set ? 'Nächster Satz' : 'Nächstes Leg';
    if (sticking()) $('nextLabel').textContent = 'Foto machen';
    $('btnAdd').disabled = e.done || sticking(); renderQuick();
    document.body.classList.toggle('many', players.length > 3);
    var bo = $('board'), act = bo.querySelector('.srow.on');
    if (act) bo.scrollTop = Math.max(0, act.offsetTop - bo.offsetTop - (bo.clientHeight - act.offsetHeight) / 2);
    $('btnScan').disabled = e.done || !!det.want || det.scan;
  }
  // Spielstand der Übungsspiele
  function modePts(e) { return M.MODES[cfg.mode].out || cfg.mode === 'count' ? turn.darts.reduce(function (a, d) { return a + d.pts; }, 0) : e.st.good || 0; }
  function renderMode() {
    var m = M.MODES[cfg.mode], e = ev(), sum = m.out || cfg.mode === 'count';
    $('board').innerHTML = '<div class="score" role="table" aria-label="Spielstand"><div class="srow shead" role="row"><span role="columnheader">' + m.name + '</span><span role="columnheader">' + (sum ? 'Aufnahme' : 'Treffer') + '</span><span role="columnheader">' + m.col + '</span></div>' +
      players.map(function (pl, i) {
        var on = i === cur && !match.fin, st = on ? e.st : pl.st, goal = on && !e.done ? m.goal(st) : '';
        var co = on && m.out && !e.done ? SD.checkout(st.rem, Math.min(3 - turn.darts.length, st.left), true) : null;
        return '<div class="srow' + (on ? ' on' : '') + '" role="row"' + (on ? ' aria-current="true"' : '') + '><span class="sname" role="cell"><b>' + esc(pl.name) + '</b><small class="info">' + (pl.st.over && !on ? 'Fertig' + (m.out ? ', höchstes Finish ' + (st.best || '–') : '') : m.info(st)) + '</small></span>' +
          '<span class="spts' + (on && e.bust ? ' bust' : '') + '" role="cell">' + (on ? (e.bust ? 'Bust' : turn.darts.length ? modePts(e) : '–') : pl.last == null ? '–' : pl.last) + '</span><span class="srest" role="cell">' + (m.out && pl.st.over && !on ? st.best || '–' : m.show(st)) + '</span>' +
          (goal || co ? '<span class="goal" role="cell">' + goal + (co ? (goal ? ': ' : '') + co.join(' ') : '') + '</span>' : '') + '</div>';
      }).join('') + '</div>';
    if (lastBig.id !== players[cur].id || lastBig.val !== e.rem) $('sr').textContent = players[cur].name + ', ' + m.col + ' ' + e.rem + '. ' + (e.done ? '' : m.goal(e.st));
    lastBig = { id: players[cur].id, val: e.rem };
  }
  function modeMsg(el, e, p) {
    var m = M.MODES[cfg.mode], t = '', cls = '';
    if (e.won) {
      cls = 'win';
      var sts = players.map(function (q, i) { return i === cur && !match.fin ? e.st : q.st; }), w = M.leader(cfg.mode, sts);
      if (m.quiet) t = 'Fertig, ' + m.score(sts[0]) + ' Pfeile. Die Spitzen prüfst du am PC unter Statistik, Mehr.';
      else if (players.length > 1) t = w < 0 ? 'Unentschieden.' : players[w].name + ' gewinnt' + (e.st.win && cfg.mode === 'shanghai' ? ' mit einem Shanghai' : '') + '.';
      else t = m.low ? 'Geschafft mit ' + m.score(sts[0]) + ' Darts.' : m.out ? (m.score(sts[0]) ? 'Fertig. Höchstes Finish: ' + m.score(sts[0]) + '.' : 'Fertig, diesmal ohne Finish.') : 'Fertig mit ' + m.score(sts[0]) + ' Punkten.';
      var old = store.games().filter(function (g) { return g.mode === cfg.mode && g.id !== match.id && g.res && g.res[players[0].id] != null; }).map(function (g) { return g.res[players[0].id]; });
      if (players.length === 1 && old.length) { var b = Math[m.low ? 'min' : 'max'].apply(null, old), v = m.score(sts[0]); t += (m.low ? v < b : v > b) ? ' Neuer Bestwert, vorher ' + b + '.' : ' Bestwert: ' + b + '.'; }
    } else if (e.bust) { cls = 'bust'; t = 'Überworfen: Diese Aufnahme zählt nicht.'; }
    else if (e.st.hit) { cls = 'win'; t = e.st.t + ' ausgemacht.'; }
    if (t) { el.className = 'turnmsg ' + cls; el.textContent = t; }
  }
  $('chips').addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('slot')) { e.preventDefault(); e.target.click(); } });
  $('chips').onclick = function (e) {
    var el = e.target.closest('.slot'); if (!el || el.classList.contains('empty')) return;
    var i = +el.getAttribute('data-i');
    openPad('Wurf ' + (i + 1) + ' korrigieren', function (d) {
      fixDart(i, d, 'Tippen');
    });
  };

  // Hinweis im Spiel, verschwindet mit dem nächsten Wurf
  function note(t) { $('gameNote').textContent = t; $('gameNote').classList.toggle('hidden', !t); }
  // Knappe Entscheidung: zweitwahrscheinlichstes Feld mit einem Tipp übernehmen
  function hideAlt() { $('miniAlt').classList.add('hidden'); note(''); }
  // Unsicherer Fund: ein Tipp zählt ihn
  function askNew(d, second) {
    var b = $('miniAlt'); b.textContent = (second || 'Unsicher.') + ' ' + d.label + ' zählen?'; b.classList.remove('hidden');
    b.onclick = function () { hideAlt(); if (ev().done) return; if (!second) logMissed(d, 'Vorschlag'); addDart(d); drawOverlay(); };
  }
  function showAlt(d, i) {
    var b = $('miniAlt'); b.textContent = (i < turn.darts.length - 1 ? turn.darts[i].label + ' unsicher' : 'Unsicher') + '. War es ' + d.label + '?'; b.classList.remove('hidden');
    b.onclick = function () { if (turn.darts[i]) { fixDart(i, d, 'Vorschlag'); say(String(d.pts)); } };
  }

  // Wurf i ersetzen (d = null löscht ihn) und die Korrektur protokollieren
  function fixDart(i, d, by) {
    var old = turn.darts[i]; if (!old) return;
    logFix(old, d, by);
    if (d) { if (old.lid) d.lid = old.lid; if (old.pos) d.pos = old.pos; turn.darts[i] = d; } else turn.darts.splice(i, 1);
    hideAlt(); hideTalk(); lastTip = null; render(); drawOverlay();
  }

  // Kleines Kamerabild im Spiel: Scheibe mit den Treffern dieser Runde
  function drawMini() {
    if (phase !== 'game' || !stream || !miniBox || !Hinv || $('video').readyState < 2) return;
    var cv = $('miniCv'), c = cv.getContext('2d'), S = cv.width, f = S / miniBox.s;
    c.fillStyle = '#0b0e12'; c.fillRect(0, 0, S, S);
    c.drawImage($('video'), -miniBox.x * f, -miniBox.y * f, vw * f, vh * f);
    turn.darts.forEach(function (d, i) {
      if (d.x == null) return;
      var q = C.apply(Hinv, d.x, d.y), x = (q.x - miniBox.x) * f, y = (q.y - miniBox.y) * f, last = i === turn.darts.length - 1;
      c.lineWidth = last ? 5 : 3; c.strokeStyle = '#0b0e12'; c.beginPath(); c.arc(x, y, last ? 15 : 9, 0, 7); c.stroke();
      c.lineWidth = last ? 3 : 2; c.strokeStyle = last ? COL.gold : '#fff'; c.beginPath(); c.arc(x, y, last ? 15 : 9, 0, 7); c.stroke();
    });
    if (cfg.mode === 'train' && players[cur] && players[cur].st) M.targets(players[cur].st).forEach(function (t, i) {
      if (!sticking() && i !== turn.darts.length) return;
      var q = C.apply(Hinv, t.x, t.y), x = (q.x - miniBox.x) * f, y = (q.y - miniBox.y) * f;
      [['#0b0e12', 7], [COL.gold, 4]].forEach(function (k) { c.strokeStyle = k[0]; c.lineWidth = k[1]; c.beginPath(); c.arc(x, y, 14, 0, 7); c.stroke(); });
      if (!sticking()) return;
      c.font = '800 26px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 6; c.strokeStyle = '#0b0e12'; c.strokeText(i + 1, x, y < 50 ? y + 32 : y - 30); c.fillStyle = COL.gold; c.fillText(i + 1, x, y < 50 ? y + 32 : y - 30);
    });
  }

  // before: Punkte weiterer Würfe, die gerade zugleich dazukamen (Rescan)
  function addDart(d, before, how) {
    if (ev().done) return;
    turn.darts.push(d); render();
    var e = ev();
    var legOnly = e.won && !afterLeg(players[cur]).all;
    var c = $('talk').checked && !legOnly ? cfg.mode ? null : X.comment(e, turn.darts, turn.start, players[cur].name, players[cur].fun, talkCtx(e)) : null, basis = e.won || e.bust ? { text: e.won ? 'Gewonnen!' : 'Überworfen!', clip: [e.won ? 'Gewonnen!' : 'Überworfen!'] } : String(d.pts);
    if (legOnly) basis = { text: (afterLeg(players[cur]).set ? 'Satz' : 'Leg') + ' für ' + players[cur].name + '!' };
    before = (before || []).map(String); if (how) before.unshift({ text: how });
    if (cfg.mode && e.st.hit) basis = { text: 'Geschafft!' };
    var aim = cfg.mode === 'train' && M.part(e.st) === 2 && M.targets(e.st)[turn.darts.length]; if (aim) basis = { text: d.pts + '. Jetzt ' + aim.say };
    if (c) c.clip = ownVoice(c.clip, players[cur].name);
    // „Überworfen“ und „Gewonnen“ stecken schon im Kommentar
    say(before.concat(!c ? [basis] : e.won || e.bust ? [c] : [basis, c]), listenSoon);
    if (c) showTalk(c); else hideTalk();
  }
  var talkTimer = null;
  function hideTalk() { clearTimeout(talkTimer); $('talkMsg').classList.add('hidden'); }
  function showTalk(c) {
    var m = $('talkMsg'); clearTimeout(talkTimer);
    m.textContent = c.text; m.className = 'talk' + (/^(max|super|bull|win)$/.test(c.kind) ? ' gross' : '');
    talkTimer = setTimeout(hideTalk, 5000);
  }
  $('btnAdd').onclick = function () { openPad('Wurf eintragen', function (d) { if (d) { hideAlt(); lastTip = null; absorb(d, logMissed(d)); addDart(d); drawOverlay(); } }, true); };
  // Ein von Hand oder per Sprache nachgetragener Pfeil steckt meist schon: aktuelles Bild merken, damit er nicht doppelt zählt
  // Von Hand eingetragen: Taucht der Pfeil gleich noch im Bild auf, nicht doppelt zählen. Einen anderen Pfeil aber schon.
  function absorb(d, known) { if (!stream || !roi || !det.baseline || known) return; det.recheck = 0; det.skip = { d: d, until: performance.now() + 8000 }; det.changed = true; }
  function nearField(a, b) {
    if (a.label === b.label) return true;
    if (!b.m) return Math.hypot(a.x, a.y) > 160;
    return (b.n === 25 ? [0] : b.m === 3 ? [103] : b.m === 2 ? [166] : [60, 135]).some(function (r) { var c = r ? C.polar(18 * C.SECTORS.indexOf(b.n), r) : { x: 0, y: 0 }; return Math.hypot(a.x - c.x, a.y - c.y) < 35; });
  }

  $('btnUndo').onclick = function () {
    det.want = 0; det.scan = false;
    stopListen(); hideTalk();
    if (turn.darts.length) { logFix(turn.darts[turn.darts.length - 1], null, 'Zurück'); turn.darts.pop(); }
    else if (history.length) {
      var h = history.pop();
      players = h.players; cur = h.cur; turn = { start: h.start, darts: h.darts.slice() };   // ganze Runde zurückholen, erst der nächste Tipp nimmt einen Wurf weg
      det.rebase = true; det.turnStart = false; clearTurnState();
      gameLog = h.log; match = h.match;
      if (gameLog) gameLog.turns.length = h.tl;
    }
    hideAlt(); lastTip = null; render(); drawOverlay();
  };

  $('btnNext').onclick = function () { if (sticking() && stream) { det.force = true; det.changed = true; setStatus('Foto, sobald das Bild ruhig ist'); return; } nextTurn(); };
  // Spielstand für die Kommentare: frühere Aufnahmen, Gegner, Finish in Reichweite
  function talkCtx(e) {
    var id = players[cur].id, dbl = mustDouble();
    return {
      hist: history.filter(function (h) { return h.log === gameLog && h.players[h.cur].id === id; }).map(function (h) { var q = C.evaluateTurn(h.start, h.darts, dbl); return q.bust ? 0 : h.start - q.rem; }),
      rivals: players.filter(function (p, i) { return i !== cur; }).map(function (p) { return p.rem; }),
      out: !!SD.checkout(e.rem, 3, dbl), dbl: dbl, can: hasClips
    };
  }
  // Wer dran ist, wird nur ab zwei Spielern angesagt
  function turnCall() { if (players.length < 2) return []; var t = players[cur].name + ' ist dran!'; return { text: t, clip: ownVoice([t], players[cur].name) }; }
  function nextTurn(auto) {
    stopListen(); keepGood(); log.trim(); shareSoon();
    var e = ev(), was = players[cur], had = turn.darts.length, short = !e.done;
    if (e.won && afterLeg(was).all) {
      saveGame();
      var wid = players[cur].id; gameLog = null; cloudSync(true);
      show('setup'); openStats(wid); return;
    }
    // auch eine unvollständige Runde (z. B. weniger als 3 Pfeile) lässt sich beenden
    history.push({ players: JSON.parse(JSON.stringify(players)), cur: cur, start: turn.start, darts: turn.darts.slice(), tl: gameLog ? gameLog.turns.length : 0, log: gameLog, match: match });
    if (cfg.mode) {
      var q = players[cur], n = players.length, i = 0;
      q.last = e.bust ? 0 : modePts(e); q.st = M.finish(cfg.mode, e.st, had);
      do { cur = (cur + 1) % n; i++; } while (players[cur].st.over && i < n);
      if (players[cur].st.over) match = Object.assign({}, match, { fin: true });
    } else if (e.won) saveGame();
    else if (gameLog) { gameLog.turns.push(turnRecord(players[cur], turn, e.bust)); }
    var p = players[cur];
    if (!cfg.mode) { p.rem = e.rem; p.darts += turn.darts.length; p.pts += e.bust ? 0 : turn.start - e.rem; p.last = e.bust ? 0 : turn.start - e.rem;
    if (e.won) { nextLeg(); cloudSync(true); } else cur = (cur + 1) % players.length; }
    turn = { start: cfg.mode ? 0 : players[cur].rem, darts: [] };
    lastTip = null; det.rebase = true; det.changed = false; det.want = 0; det.scan = false;
    det.turnStart = true; clearTurnState(); hideAlt();
    render(); drawOverlay();
    if (match.fin) { saveGame(); say({ text: 'Fertig!' }); setStatus('Fertig'); return; }
    if (cfg.mode === 'train') trainCall(false); else say(e.won ? [{ text: (match.leg === 1 ? 'Satz ' + match.set : 'Leg ' + match.leg) + '.' }].concat(turnCall()) : turnCall());
    setStatus(stream ? 'Warte auf ruhiges Bild…' : '');
    if (auto && short) note('Bei ' + was.name + (had === 1 ? ' wurde nur 1 Wurf' : ' wurden nur ' + had + ' Würfe') + ' erkannt. Fehlt einer? „Zurück“ und nachtragen.');
  }

  // ---------- Eingabe-Pad ----------
  (function () {
    var h = '';
    for (var i = 1; i <= 20; i++) h += '<button data-n="' + i + '">' + i + '</button>';
    $('padNums').innerHTML = h;
  })();
  // Ohne Kamera bleibt das Zahlenfeld im Spiel immer offen
  var quickM = 1;
  (function () { var h = ''; for (var n = 1; n <= 20; n++) h += '<button data-n="' + n + '">' + n + '</button>'; $('quickNums').innerHTML = h + '<button data-q="25">25</button>'; })();
  function setQuick(m) {
    quickM = m;
    [].forEach.call($('quickMult').children, function (b) { var on = +b.getAttribute('data-m') === m; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    renderQuick();
  }
  function renderQuick() {
    var on = phase === 'game' && !stream, full = on && ev().done;
    $('quick').classList.toggle('hidden', !on); $('btnAdd').classList.toggle('hidden', on);
    [].forEach.call($('quick').querySelectorAll('[data-n],[data-q]'), function (b) { b.disabled = full || quickM === 3 && b.getAttribute('data-q') === '25'; });
  }
  $('quick').onclick = function (e) {
    var b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.hasAttribute('data-m')) { setQuick(+b.getAttribute('data-m')); return; }
    var n = b.getAttribute('data-n'), q = b.getAttribute('data-q');
    var d = n ? C.dart(quickM, +n) : q === '25' ? C.dart(quickM, 25) : q === '50' ? C.dart(2, 25) : C.dart(0, 0);
    hideAlt(); lastTip = null; quickM = 1; addDart(d); setQuick(1); drawOverlay();
  };
  function openPad(title, cb, noDelete) {
    padCb = cb; padMult = 1; $('padTitle').textContent = title;
    [].forEach.call($('padMult').children, function (b) { var on = b.getAttribute('data-m') === '1'; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    $('padDel').classList.toggle('hidden', !!noDelete);
    $('pad').classList.remove('hidden');
  }
  function closePad() { $('pad').classList.add('hidden'); padCb = null; }
  $('padMult').onclick = function (e) {
    var b = e.target.closest('button'); if (!b) return;
    padMult = +b.getAttribute('data-m');
    [].forEach.call($('padMult').children, function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
  };
  $('pad').onclick = function (e) {
    var b = e.target.closest('button'), cb = padCb; if (!b || !cb) return;
    if (b.id === 'padClose') return closePad();
    if (b.id === 'padDel') { closePad(); return cb(null); }
    var n = b.getAttribute('data-n'), q = b.getAttribute('data-q');
    if (n === null && q === null) return;   // z. B. Einfach/Doppel/Dreifach
    var d = n ? C.dart(padMult, +n) : q === '25' ? C.dart(1, 25) : q === '50' ? C.dart(2, 25) : C.dart(0, 0);
    closePad(); cb(d);
  };
  $('pad').addEventListener('pointerdown', function (e) { if (e.target === $('pad')) closePad(); });


  // ---------- Statistik ----------
  function fmt(v, d) { return (+v).toFixed(d == null ? 1 : d).replace('.', ','); }
  var TABS = [['ueber', 'Überblick'], ['verlauf', 'Verlauf'], ['treffer', 'Treffer'], ['heat', 'Heatmap'], ['vergleich', 'Vergleich'], ['spiele', 'Spiele']];
  var PERIODS = [['all', 'Alle'], ['30', '30 Tage'], ['7', '7 Tage'], ['today', 'Heute']];
  var PNAME = { all: 'Alle', '30': 'Letzte 30 Tage', '7': 'Letzte 7 Tage', today: 'Heute' };
  var CH = window.DartCharts;

  function openStats(pid) {
    var list = store.players();
    if (!list.length) { statsPid = null; }
    else if (pid && list.some(function (p) { return p.id === pid; })) { statsPid = pid; statsTab = 'ueber'; }
    else if (store.me()) statsPid = store.me();
    else if (!statsPid || !list.some(function (p) { return p.id === statsPid; })) statsPid = (selected[0] && list.some(function (p) { return p.id === selected[0]; })) ? selected[0] : list[0].id;
    if (view !== 'stats' || page) { if (view === 'stats') window.history.back(); else go('stats'); }
    $('stats').scrollTop = 0;
    $('stats').style.setProperty('--ovh', document.querySelector('#stats .ovbar').offsetHeight + 'px');
    renderStats();
  }
  $('btnStats').onclick = function () { openStats(null); };
  $('statsClose').onclick = function () { go('play'); };

  // ---------- Navigation: Spielen, Statistik, Einstellungen ----------
  // Jede Ansicht steht im Browserverlauf, damit die Zurück-Taste des Handys eine Ebene zurückgeht
  var PAGES = { ton: 'Ansage und Sprache', kamera: 'Kamera und Erkennung', training: 'KI-Training', spieler: 'Spieler', daten: 'Speicher und Sicherung', version: 'Version' };
  function here() { var q = window.history.state; return q && q.v ? q : { v: 'play', p: '', d: 0 }; }
  function go(v, p) {
    var q = here(); p = p || '';
    if (q.v === v && q.p === p) { apply(v, p); return; }
    if (v === 'play') { apply('play', ''); if (q.d) window.history.go(-q.d); return; }
    var deeper = q.v === 'play' || (v === q.v && !q.p), st = { v: v, p: p, d: deeper ? q.d + 1 : q.d };
    if (deeper) window.history.pushState(st, ''); else window.history.replaceState(st, '');
    apply(v, p);
  }
  function apply(v, p) {
    var was = view + '/' + page; view = v; page = v === 'stats' || (v === 'cfg' && PAGES[p]) ? p || '' : '';
    tipHide(); $('stats').classList.toggle('hidden', v !== 'stats'); $('cfg').classList.toggle('hidden', v !== 'cfg');
    [].forEach.call($('nav').children, function (b) { if (b.getAttribute('data-go') === v) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    if (v === 'cfg') {
      $('cfgTitle').textContent = page ? PAGES[page] : 'Einstellungen'; $('cfgBack').classList.toggle('hidden', !page); $('cfgHome').classList.toggle('hidden', !!page);
      [].forEach.call(document.querySelectorAll('[data-page]'), function (b) { b.classList.toggle('hidden', b.getAttribute('data-page') !== page); });
      renderCfg();
      if (page === 'training') { showLogInfo(); renderAway(); pullTips(); }
      if (was !== view + '/' + page) { $('cfg').scrollTop = 0; $('cfgTitle').focus({ preventScroll: true }); }
    } else if (v === 'stats') {
      $('statsTitle').textContent = page ? 'Spielverlauf' : 'Statistik'; $('statsBack').classList.toggle('hidden', !page);
      if (was !== view + '/' + page) { moveAt = -1; if (!page) markAt = -1; }
    } else if (v === 'play' && phase === 'setup') renderOuts(store.players());
  }
  window.addEventListener('popstate', function () {
    var q = here(); if (tv && !q.t) closeTipView(true);
    if (q.v === 'stats') { var y = q.p ? 0 : statsY; apply('stats', q.p); if (!statsPid) openStats(null); else renderStats(); $('stats').scrollTop = y; } else apply(q.v, q.p);
  });
  $('nav').onclick = function (e) { var b = e.target.closest('[data-go]'); if (!b) return; var v = b.getAttribute('data-go'); if (v === 'stats') openStats(null); else go(v); };
  $('statsBack').onclick = function () { window.history.back(); };
  $('cfgBack').onclick = function () { window.history.back(); };
  function renderCfg() {
    if (view !== 'cfg') return;
    var n = store.players().length, cs = !cloud.on ? 'Sicherung als Datei' : !cloud.ready ? 'Verbinde…' : !cloud.user ? 'Nicht angemeldet, alles liegt nur auf diesem Gerät' : cloud.state === 'err' ? 'Abgleich klappt gerade nicht' : 'Angemeldet, wird online gespeichert';
    var info = { ton: (soundOn ? 'Ansage an' : 'Ansage aus') + ', Kommentare ' + ($('talk').checked ? 'an' : 'aus') + ($('voice').checked ? ', Sprachbefehle an' : ''), kamera: 'KI ' + ($('kiMode').checked ? 'an' : 'aus') + ', Empfindlichkeit ' + (sens.auto ? 'automatisch' : 'von Hand'),
      training: $('trainMode').checked ? 'Trainingsbilder an' : 'Trainingsbilder aus', spieler: n === 1 ? '1 Spieler' : n + ' Spieler', daten: cs, version: 'Version ' + VER + (newest > VER ? ', Update ist da' : '') };
    var icon = { ton: 'vol', kamera: 'camera', training: 'aim', spieler: 'user', daten: 'up', version: 'info' };
    $('cfgHome').innerHTML = [['ton', 'kamera', 'training'], ['spieler', 'daten', 'version']].map(function (g) {
      return '<div class="cfggroup">' + g.map(function (k) { return '<button class="cfgrow" data-cfg="' + k + '">' + ic(icon[k]) + '<span><b>' + PAGES[k] + '</b><small>' + info[k] + '</small></span><svg class="i chev"><use href="#i-next"/></svg></button>'; }).join('') + '</div>';
    }).join('');
    $('soundSw').checked = soundOn;
    if (page === 'spieler') renderCfgPlayers();
  }
  function renderCfgPlayers() {
    var me = store.me();
    $('cfgPlayers').innerHTML = store.players().slice().sort(function (a, b) { return (b.id === me) - (a.id === me); }).map(function (p) {
      var on = p.id === me;
      return '<div class="cfgpl" data-id="' + esc(p.id) + '"><b>' + esc(p.name) + '</b><button class="pill' + (on ? ' on' : '') + '" data-pl="me" aria-pressed="' + on + '" aria-label="' + esc(p.name) + ' bin ich">Ich</button><button class="iconbtn" data-pl="name" aria-label="' + esc(p.name) + ' umbenennen">' + ic('edit') + '</button><button class="iconbtn danger" data-pl="del" aria-label="' + esc(p.name) + ' löschen">' + ic('trash') + '</button></div>';
    }).join('') || '<div class="panel"><p class="hint">Noch keine Spieler.</p></div>';
  }
  $('cfg').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var id = b.id, pl = b.getAttribute('data-pl'), to = b.getAttribute('data-cfg');
    if (to) { if (page) { window.history.replaceState({ v: 'cfg', p: to, d: here().d }, ''); apply('cfg', to); } else go('cfg', to); }
    else if (id === 'exportBtn') saveJson(store.exportAll(), 'darts-backup-');
    else if (id === 'importBtn') $('importFile').click();
    else if (id === 'tipsOpen') openTipView();
    else if (id === 'tipsAway') openAway();
    else if (id === 'kiTest') kiSpeed();
    else if (id === 'logSave') saveLog();
    else if (id === 'logClear') { if (confirm('Protokoll mit allen Bildern löschen?')) { shots = []; log.clear().then(showLogInfo).then(function () { shareNow(); }); } }
    else if (pl) {
      var pid = b.parentNode.getAttribute('data-id'), p = store.players().filter(function (q) { return q.id === pid; })[0]; if (!p) return;
      if (pl === 'me') store.setMe(pid);
      else if (pl === 'name') { var nn = prompt('Neuer Name:', p.name); if (!nn || !store.renamePlayer(pid, nn)) return; }
      else {
        if (!confirm(p.name + ' mit allen Würfen und Statistiken löschen? Das lässt sich nicht rückgängig machen.')) return;
        store.removePlayer(pid, true); selected = selected.filter(function (x) { return x !== pid; }); store.setSelection(selected); if (statsPid === pid) statsPid = null;
      }
      renderPlayers(); renderCfg();
    }
  });
  $('importFile').onchange = function () {
    var f = this.files && this.files[0], r = new FileReader(); if (!f) return;
    r.onload = function () {
      var ok = false; try { ok = store.importAll(JSON.parse(r.result)); } catch (er) {}
      alert(ok ? 'Sicherung eingespielt.' : 'Die Datei ist keine gültige Darts-Sicherung.');
      selected = store.selection(); renderPlayers(); renderCfg();
    };
    r.readAsText(f); this.value = '';
  };
  $('soundSw').onchange = function () { if (soundOn !== this.checked) $('btnSound').click(); };

  function ic(n) { return '<svg class="i"><use href="#i-' + n + '"/></svg>'; }
  function p2(n) { return ('0' + n).slice(-2); }
  function dShort(ts) { var d = new Date(ts); return p2(d.getDate()) + '.' + p2(d.getMonth() + 1) + '.'; }
  function dLong(ts) { var d = new Date(ts); return dShort(ts) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()); }
  function statCard(v, l, sub, cls) { return '<div class="stat' + (cls ? ' ' + cls : '') + '"><div class="v">' + v + '</div><div class="l">' + l + '</div>' + (sub ? '<div class="s">' + sub + '</div>' : '') + '</div>'; }
  function barRow(name, count, total) {
    var pct = total ? count / total * 100 : 0;
    return '<div class="barrow"><span class="n">' + name + '</span><span class="bar"><i style="width:' + pct.toFixed(1) + '%"></i></span><span class="p">' + fmt(pct, 0) + ' %</span></div>';
  }
  function sec(t) { return '<div class="sec">' + t + '</div>'; }
  function seg(attr, items, cur, label) {
    return '<div class="seg" role="group" aria-label="' + label + '">' + items.map(function (x) {
      return '<button data-' + attr + '="' + x[0] + '" aria-pressed="' + (String(x[0]) === String(cur)) + '"' + (String(x[0]) === String(cur) ? ' class="on"' : '') + '>' + x[1] + '</button>';
    }).join('') + '</div>';
  }

  function emptyHtml(c) {
    return '<div class="panel"><p>' + (statsPeriod === 'all'
      ? 'Diese Ansicht braucht einzelne Würfe, und für <b>' + esc(c.pl.name) + '</b> ist noch keiner gespeichert. Nach dem nächsten Spiel erscheint sie hier.'
      : 'Im Zeitraum „' + PNAME[statsPeriod] + '“ hat <b>' + esc(c.pl.name) + '</b> noch nicht gespielt. Wähle oben einen längeren Zeitraum.') + '</p></div>';
  }

  // ----- Überblick -----
  function tabOverview(c) {
    var st = c.all, h = '';
    if (st.darts) {
      if (st.form.length) h += '<div class="form" role="img" aria-label="Letzte Spiele: ' + st.form.map(function (w) { return w ? 'Sieg' : 'Niederlage'; }).join(', ') + '"><span>Letzte Spiele</span>' +
        st.form.map(function (w) { return '<i class="fd ' + (w ? 'w' : 'l') + '">' + (w ? 'S' : 'N') + '</i>'; }).join('') + '</div>';
      h += '<div class="grid2">' +
        statCard(fmt(st.avg3), 'Ø 3-Dart', 'First 9: ' + fmt(st.first9), 'wide2') +
        statCard(st.games, 'Spiele', 'gewonnen: ' + st.wins + ' (' + fmt(st.winPct, 0) + ' %)') +
        highCard(c) +
        statCard(st.c180, '180er', '140+: ' + st.c140 + ' · 100+: ' + st.c100 + ' · 60+: ' + st.c60) +
        statCard(st.highFinish || '–', 'Höchstes Finish', st.avgFinish ? 'Ø Finish: ' + fmt(st.avgFinish, 0) : '') +
        statCard(st.bestLeg || '–', 'Bestes Leg (Darts)', '') +
        statCard(st.dblAttempts ? fmt(st.dblPct, 0) + ' %' : '–', 'Doppelquote (Finish)', st.dblHits + ' von ' + st.dblAttempts + ' Versuchen') +
        statCard(fmt(st.triPct, 1) + ' %', 'Triple-Quote', st.triples + ' von ' + st.darts + ' Darts') +
        (st.newDarts ? statCard(fmt(st.t20Pct, 1) + ' %', 'Triple-20-Quote', st.t20 + ' von ' + st.newDarts + ' Darts') +
          statCard(st.busts, 'Überworfen', st.turns ? 'in ' + st.turns + ' Aufnahmen' : '') : '') +
        '</div>';
    }
    if (c.train.length) {
      h += sec('Übungsspiele') + '<div class="panel">' + Object.keys(M.MODES).map(function (k) {
        var m = M.MODES[k], v = c.train.filter(function (g) { return g.mode === k; }).map(function (g) { return g.res[statsPid]; });
        if (!v.length) return '';
        return '<div class="grow"><div class="gi"><b>' + m.name + '</b><div class="dim">' + v.length + (v.length === 1 ? ' Spiel' : ' Spiele') + ', zuletzt ' + v[v.length - 1] + '</div></div><div class="gavg"><b>' + Math[m.low ? 'min' : 'max'].apply(null, v) + '</b><span>' + (m.low ? 'Darts' : m.out ? 'Finish' : 'Bestwert') + '</span></div></div>';
      }).join('') + '</div>';
    }
    return h || emptyHtml(c);
  }

  // ----- Verlauf -----
  // Ein einzelnes Übungsspiel
  function tabModes(c) {
    return statsModes.map(function (k) { return (statsModes.length > 1 ? sec(M.MODES[k.slice(1)].name) : '') + tabMode(c, k.slice(1)); }).join('');
  }
  function tabMode(c, k) {
    var m = M.MODES[k], l = c.train.filter(function (g) { return g.mode === k; }), v = l.map(function (g) { return g.res[statsPid]; }), un = m.low ? 'Darts' : m.out ? 'höchstes Finish' : 'Punkte';
    if (!v.length) return emptyHtml(c);
    var duel = l.filter(function (g) { return g.pl.length > 1; }), sum = v.reduce(function (a, b) { return a + b; }, 0);
    var h = '<div class="grid2">' + statCard(Math[m.low ? 'min' : 'max'].apply(null, v), 'Bestwert', un + (m.low ? ', weniger ist besser' : ''), 'wide2') +
      statCard(fmt(sum / v.length), 'Durchschnitt', un) + statCard(v[v.length - 1], 'Zuletzt', dLong(l[l.length - 1].ts)) +
      statCard(v.length, v.length === 1 ? 'Spiel' : 'Spiele', '') + (duel.length ? statCard(duel.filter(function (g) { return g.w === statsPid; }).length, 'Siege', 'aus ' + duel.length + ' mit mehreren Spielern') : '') + '</div>';
    if (v.length > 1) h += sec('Verlauf') + '<div class="panel">' + CH.line({ label: m.name + ', Ergebnis pro Spiel', fmt: function (x) { return fmt(x, 0); },
      pts: l.slice(-30).map(function (g) { var x = g.res[statsPid]; return { v: x, x: dShort(g.ts), tip: x + ' ' + un + '\n' + dLong(g.ts) }; }) }) + '</div>';
    h += sec('Letzte Spiele') + '<div class="panel">' + l.slice(-20).reverse().map(function (g) {
      return '<div class="grow"><div class="gi"><b>' + dLong(g.ts) + '</b><div class="dim">' + (g.pl.length > 1 ? g.w === statsPid ? 'Gewonnen' : g.w ? 'Verloren' : 'Unentschieden' : 'Allein gespielt') + '</div></div><div class="gavg"><b>' + g.res[statsPid] + '</b></div>' +
        '<button class="iconbtn ghost" data-gdel="' + esc(g.id) + '" aria-label="Spiel vom ' + dLong(g.ts) + ' löschen">' + ic('trash') + '</button></div>';
    }).join('') + '</div>';
    return h;
  }
  function tabTrend(c) {
    var st = c.st, tr = st.trend;
    if (!st.darts) return emptyHtml(c);
    var h = '';
    if (tr.length < 2) h += '<div class="panel"><p class="hint">Für einen Verlauf braucht es mindestens zwei Spiele.</p></div>';
    else {
      h += sec('Ø 3-Dart pro Spiel') + '<div class="panel"><p class="cs">Letzte ' + tr.length + ' Spiele. Die gestrichelte Linie ist der Durchschnitt dieser Ansicht (' + fmt(st.avg3) + ').</p>' +
        CH.line({
          label: 'Ø 3-Dart pro Spiel, zuletzt ' + fmt(tr[tr.length - 1].avg), ref: { v: st.avg3, label: 'Ø ' + fmt(st.avg3) },
          pts: tr.map(function (t) { return { v: t.avg, x: dShort(t.ts), tip: fmt(t.avg) + ' Ø 3-Dart\n' + dLong(t.ts) + (t.win ? ' · Sieg' : '') }; })
        }) +
        CH.table(['Datum', 'Ø 3-Dart', 'Ergebnis'], tr.map(function (t) { return [dLong(t.ts), fmt(t.avg), t.win ? 'Sieg' : '']; })) + '</div>';
      var dq = tr.filter(function (t) { return t.a > 0; });
      if (dq.length >= 2) h += sec('Doppelquote pro Spiel') + '<div class="panel"><p class="cs">Anteil der Darts auf ein mögliches Finish, die das Doppel getroffen haben.</p>' +
        CH.line({
          label: 'Doppelquote pro Spiel', fmt: function (v, d) { return fmt(v, d == null ? 0 : d) + '%'; }, minZero: true,
          pts: dq.map(function (t) { var q = t.h / t.a * 100; return { v: q, x: dShort(t.ts), tip: fmt(q, 0) + ' %\n' + t.h + ' von ' + t.a + ' · ' + dLong(t.ts) }; })
        }) + '</div>';
    }
    var lab = ['0', '20', '40', '60', '80', '100', '140'], rng = ['0–19', '20–39', '40–59', '60–79', '80–99', '100–139', '140+'];
    h += sec('Aufnahmen nach Punkten') + '<div class="panel"><p class="cs">Wie oft du pro Aufnahme (3 Darts) in welcher Punktegruppe gelandet bist. Unter jeder Säule steht die Untergrenze.</p>' +
      CH.columns({
        label: 'Aufnahmen nach Punkten', valueLabels: true,
        items: st.hist.map(function (n, i) { return { x: lab[i], v: n, cls: i >= 5 ? 'gold' : '', tip: n + (n === 1 ? ' Aufnahme' : ' Aufnahmen') + '\n' + rng[i] + ' Punkte' }; })
      }) + CH.table(['Punkte', 'Aufnahmen'], st.hist.map(function (n, i) { return [rng[i], n]; })) + '</div>';
    return h;
  }

  // ----- Treffer -----
  function tabHits(c) {
    var st = c.st, d = st.dist, tot = st.darts, i;
    if (!tot) return emptyHtml(c);
    var h = sec('Trefferverteilung (' + tot + ' Darts)') + '<div class="panel">' +
      barRow('Single', d.single, tot) + barRow('Double', d.double, tot) + barRow('Triple', d.triple, tot) +
      barRow('Bull 25', d.bull25, tot) + barRow('Bullseye', d.bull50, tot) + barRow('Daneben', d.miss, tot) + '</div>';
    var items = [], rows = [];
    for (i = 1; i <= 21; i++) {
      var n = i === 21 ? 25 : i, q = st.num[n] || { s: 0, d: 0, t: 0 }, sum = q.s + q.d + q.t, name = n === 25 ? 'Bull' : String(n);
      items.push({ x: n === 25 ? 'B' : String(n), segs: [{ v: q.s, cls: 's' }, { v: q.d, cls: 'd' }, { v: q.t, cls: 't' }], tip: sum + ' Treffer\nFeld ' + name + ' · Single ' + q.s + ' · Double ' + q.d + (n === 25 ? '' : ' · Triple ' + q.t) });
      rows.push([name, q.s, q.d, q.t, sum]);
    }
    h += sec('Treffer je Feld') + '<div class="panel"><p class="cs">Welche Zahlen du triffst und ob als Single, Double oder Triple. B steht für Bull (25 und Bullseye).</p>' +
      CH.stacked({ label: 'Treffer je Feld', items: items, legend: [{ cls: 's', name: 'Single' }, { cls: 'd', name: 'Double' }, { cls: 't', name: 'Triple' }] }) +
      CH.table(['Feld', 'Single', 'Double', 'Triple', 'Gesamt'], rows) + '</div>';
    var di = [], dr = [], mxq = 0;
    for (i = 1; i <= 21; i++) {
      var k = i === 21 ? 25 : i, b = st.dblBy[k] || { a: 0, h: 0 }, qq = b.a ? b.h / b.a * 100 : 0; if (qq > mxq) mxq = qq;
      di.push({ x: k === 25 ? 'B' : String(k), v: qq, cls: 'gold', tip: b.a ? fmt(qq, 0) + ' %\n' + (k === 25 ? 'Bullseye' : 'D' + k) + ' · ' + b.h + ' von ' + b.a : 'Keine Versuche\n' + (k === 25 ? 'Bullseye' : 'D' + k) });
      if (b.a) dr.push([k === 25 ? 'Bullseye' : 'D' + k, b.h, b.a, fmt(qq, 0) + ' %']);
    }
    if (st.dblAttempts) h += sec('Doppelquote je Feld') + '<div class="panel"><p class="cs">Bei welchem Doppel du am häufigsten abschließt. Ein Versuch ist jeder Dart, bei dem dieses Doppel zum Finish gereicht hätte.</p>' +
      CH.columns({ label: 'Doppelquote je Feld', small: true, max: Math.max(mxq, 10), fmt: function (v) { return fmt(v, 0) + '%'; }, items: di }) +
      CH.table(['Doppel', 'Treffer', 'Versuche', 'Quote'], dr) + '</div>';
    h += sec('Punkte pro Pfeil') + '<div class="panel"><p class="cs">Durchschnittliche Punkte deines ersten, zweiten und dritten Darts einer Aufnahme.</p>' +
      CH.columns({
        label: 'Punkte pro Pfeil', valueLabels: true, fmt: function (v) { return fmt(v, v % 1 ? 1 : 0); },
        items: st.pos.map(function (q, j) { var a = q.n ? q.p / q.n : 0; return { x: (j + 1) + '. Pfeil', v: a, tip: fmt(a, 1) + ' Punkte\n' + (j + 1) + '. Pfeil · ' + q.n + ' Darts' }; })
      }) + '</div>';
    h += sec('Meistgetroffene Felder') + '<div class="panel">' + st.favs.map(function (f) { return barRow(f.n === 25 ? 'Bull' : String(f.n), f.count, tot); }).join('') + '</div>';
    return h;
  }

  // ----- Heatmap -----
  function tabHeat(c) {
    var st = c.st;
    if (!st.darts) return emptyHtml(c);
    var games = st.heatGames.filter(function (g) { return g.pts.length; }).slice(-10).reverse();
    if (heatGame !== 'all' && !games.some(function (g) { return String(g.ts) === heatGame; })) heatGame = 'all';
    var h = seg('hmode', [['punkte', 'Punkte'], ['hitze', 'Hitze'], ['beides', 'Beides']], heatMode, 'Darstellung');
    h += '<div class="heatwrap"><canvas id="heat" width="800" height="800" role="img" aria-label="Dartscheibe mit der genauen Position deiner Würfe"></canvas>' +
      (heatMode !== 'hitze' ? '<div class="dotleg"><span><i class="dt d1"></i>1. Pfeil</span><span><i class="dt d2"></i>2. Pfeil</span><span><i class="dt d3"></i>3. Pfeil</span></div>' : '') +
      (heatMode !== 'punkte' ? '<div class="legend"></div><div class="lgl"><span>wenige Würfe</span><span>viele Würfe</span></div>' : '') +
      '<div id="heatInfo" class="hint"></div></div>';
    h += '<div class="panel heatpanel"><div class="lbl">Welcher Pfeil</div>' + seg('hpos', [[0, 'Alle'], [1, '1.'], [2, '2.'], [3, '3.']], heatPos, 'Welcher Pfeil') +
      '<div class="hsel"><label>Spiel<select id="heatGameSel"><option value="all">Alle Spiele</option>' +
      games.map(function (g) { return '<option value="' + g.ts + '"' + (String(g.ts) === heatGame ? ' selected' : '') + '>' + dLong(g.ts) + '</option>'; }).join('') + '</select></label>' +
      '<label>Ausschnitt<select id="heatZoomSel">' + [['full', 'Ganze Scheibe'], ['t20', 'Triple 20'], ['bull', 'Bull']].map(function (z) { return '<option value="' + z[0] + '"' + (z[0] === heatZoom ? ' selected' : '') + '>' + z[1] + '</option>'; }).join('') + '</select></label></div>' +
      '<label class="chk"><input type="checkbox" id="heatSpread"' + (heatSpread ? ' checked' : '') + '> Schwerpunkt und Streuung zeigen</label></div>';
    postDraw = function () { drawHeat(st); };
    return h;
  }

  // ----- Vergleich -----
  var METRICS = [
    { k: 'avg', name: 'Ø 3-Dart', get: function (m) { return m.avg; }, f: function (v) { return fmt(v, 1); } },
    { k: 'win', name: 'Siegquote', get: function (m) { return m.winPct; }, f: function (v) { return fmt(v, 0) + ' %'; } },
    { k: 'games', name: 'Spiele', get: function (m) { return m.games; }, f: function (v) { return String(v); } },
    { k: 'dbl', name: 'Doppelquote', get: function (m) { return m.dblPct; }, f: function (v) { return fmt(v, 1) + ' %'; } },
    { k: 'tri', name: 'Triple-Quote', get: function (m) { return m.triPct; }, f: function (v) { return fmt(v, 1) + ' %'; } },
    { k: 'c60', name: 'Aufnahmen ab 60', get: function (m) { return m.c60; }, f: function (v) { return String(v); } },
    { k: 'c180', name: '180er', get: function (m) { return m.c180; }, f: function (v) { return String(v); } },
    { k: 'high', name: 'Höchste Aufnahme', get: function (m) { return m.highTurn || null; }, f: function (v) { return String(v); } },
    { k: 'fin', name: 'Höchstes Finish', get: function (m) { return m.highFinish || null; }, f: function (v) { return String(v); } }
  ];
  function tabCompare(c) {
    var list = c.list, M = METRICS.filter(function (x) { return x.k === cmpMetric; })[0] || METRICS[0], rows = [];
    var all = list.map(function (p) { return { p: p, m: SD.metrics(SD.computeStats(c.games, p.id), statsPeriod === 'all' && !statsModes.length ? store.legacy(p.id) : null) }; });
    all.forEach(function (x) { x.v = M.get(x.m); });
    all.sort(function (a, b) { return (b.v == null ? -1e9 : b.v) - (a.v == null ? -1e9 : a.v) || a.p.name.localeCompare(b.p.name); });
    all.forEach(function (x) { rows.push({ name: x.p.name, v: x.v, text: x.v == null ? '' : M.f(x.v), hi: x.p.id === statsPid, tip: (x.v == null ? 'Kein Wert' : M.f(x.v)) + '\n' + x.p.name + ' · ' + M.name }); });
    var h = '<div class="heatctl"><label for="cmpSel">Anzeigen:</label><select id="cmpSel">' + METRICS.map(function (x) { return '<option value="' + x.k + '"' + (x.k === M.k ? ' selected' : '') + '>' + x.name + '</option>'; }).join('') + '</select></div>';
    h += '<div class="panel">' + CH.ranking({ rows: rows }) + '</div>';
    h += sec('Alle Zahlen') + '<div class="panel"><table class="cmp"><tr><th>Spieler</th><th>Sp.</th><th>Siege</th><th>Ø</th><th>180</th><th>Finish</th></tr>' +
      all.slice().sort(function (a, b) { return list.indexOf(a.p) - list.indexOf(b.p); }).map(function (x) {
        return '<tr><td>' + esc(x.p.name) + '</td><td>' + x.m.games + '</td><td>' + x.m.wins + '</td><td>' + (x.m.avg ? fmt(x.m.avg) : '–') + '</td><td>' + x.m.c180 + '</td><td>' + (x.m.highFinish || '–') + '</td></tr>';
      }).join('') + '</table></div>';
    return h;
  }

  // ----- Mehr: Spieleliste und Daten -----
  function saveJson(obj, name) { saveBlob(new Blob([JSON.stringify(obj)], { type: 'application/json' }), name); }
  function saveBlob(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }
  // ---------- Version ----------
  var VERS = window.DartVersions || [], VER = VERS.length ? VERS[0].v : 0, newest = VER, checked = 0, verOpen = false;
  function verDate(s) { return s.slice(8, 10) + '.' + s.slice(5, 7) + '.' + s.slice(0, 4) + ', ' + s.slice(11) + ' Uhr'; }
  function verHtml() {
    var old = newest > VER;
    return '<div class="panel"><p><b>Version ' + VER + '</b> läuft auf diesem Gerät. <span class="dim">' + (old ? 'Version ' + newest + ' ist da.' : checked ? 'Das ist die neueste.' : 'Suche nach einer neueren…') + '</span></p>' +
      '<div class="row"><button class="' + (old ? 'primary' : 'ghost') + '" data-verup="1">' + (old ? 'Jetzt aktualisieren' : 'Nach Update suchen') + '</button></div>' +
      '<details class="vers"' + (verOpen ? ' open' : '') + '><summary><svg class="i chev"><use href="#i-next"/></svg>Versionsverlauf</summary>' + VERS.map(function (v) { return '<div class="ver"><b>' + v.v + '</b><div>' + esc(v.text) + '<small>' + verDate(v.at) + '</small></div></div>'; }).join('') + '</details></div>';
  }
  // Wie schnell rechnet das Netz auf diesem Gerät?
  var kiText = '', kiBusy = false;
  function kiShow(t) { kiText = t; if ($('kiInfo')) { $('kiInfo').innerHTML = t; $('kiTest').disabled = kiBusy; } }
  function kiSpeed() {
    if (kiBusy) return;
    kiBusy = true; kiShow('KI wird geladen…');
    Netz.speed(10, function (i, n) { kiShow('Messung ' + Math.min(i + 1, n) + ' von ' + n + '…'); }, function (r) {
      kiBusy = false;
      if (!r) { kiShow('Die KI ließ sich nicht laden oder war zu langsam. Prüf die Internetverbindung, lade die Seite neu und versuch es noch mal. Solange zählt die bisherige Erkennung.'); log.put({ id: logId(), ts: Date.now(), kind: 'tempo', text: 'Fehler' }); return; }
      var a = r.ms.slice().sort(function (x, y) { return x - y; }), m = (a[4] + a[5]) / 2, s = function (v) { return (v / 1000).toFixed(2).replace('.', ',') + ' s'; };
      kiShow('<b class="kinum">' + s(m) + '</b> pro Wurf. ' + (m < 700 ? 'Das ist schnell, beim Spielen merkst du davon kaum etwas.' : m < 1500 ? 'Das reicht gut zum Spielen.' : m < 3000 ? 'Das ist spürbar. Warte nach jedem Wurf kurz.' : 'Das ist langsam. Ohne KI-Erkennung geht es flüssiger.') +
        '<br>Schnellste Messung ' + s(a[0]) + ', langsamste ' + s(a[9]) + '.' + (r.load ? ' Laden: ' + s(r.load) + '.' : ''));
      log.put({ id: logId(), ts: Date.now(), kind: 'tempo', ms: Math.round(m), text: r.ms.join(' ') + ', Laden ' + r.load });
    });
  }
  function renderVer() { var b = document.querySelector('[data-ver]'); if (b) { var d = b.querySelector('details'); verOpen = !!(d && d.open); b.innerHTML = verHtml(); } }
  function checkVer() {
    return fetch('versions.js?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
      var m = /\bv: (\d+)/.exec(t); if (!m) return; newest = +m[1]; checked = Date.now(); renderVer(); renderCfg();
    }).catch(function () {});
  }
  // Alle Dateien frisch holen und neu starten. Je Version nur ein Versuch, damit nichts in einer Schleife lädt.
  function update(byHand) {
    var key = 'dart.upd' + newest; try { if (!byHand && sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch (e) { if (!byHand) return; }
    var l = [].map.call(document.querySelectorAll('script[src],link[rel=stylesheet]'), function (n) { return n.src || n.href; }).filter(function (u) { return u.indexOf(location.origin) === 0; });
    Promise.all(l.concat(location.pathname).map(function (u) { return fetch(u, { cache: 'reload' }); })).then(function (rs) { if (rs.every(function (r) { return r.ok; })) location.reload(); }).catch(function () {});
  }
  function autoVer() { if (document.hidden || Date.now() - checked < 60000) return; checkVer().then(function () { if (newest > VER && phase === 'setup' && view === 'play' && document.activeElement.tagName !== 'INPUT') update(); }); }
  document.addEventListener('visibilitychange', autoVer);
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-verup]'); if (!b) return;
    if (newest > VER) { b.textContent = 'Lade…'; update(true); } else { b.textContent = 'Suche…'; checkVer().then(renderVer); }
  });
  // Datei stückweise bauen: Mit vielen Bildern passt sie nicht in einen einzigen Text
  function saveLog() {
    log.all().then(async function (l) {
      var parts = ['{"v":1,"ua":' + JSON.stringify(navigator.userAgent) + ',"log":['];
      for (var i = 0; i < l.length; i++) {
        var e = l[i], img = e.pic ? await log.pic(e.id) : null; delete e.pic; if (img) e.img = img;
        parts.push(new Blob([(i ? ',' : '') + JSON.stringify(e)]));
      }
      parts.push(']}'); saveBlob(new Blob(parts, { type: 'application/json' }), 'darts-protokoll-');
    });
  }
  function showLogInfo() {
    log.all().then(function (l) {
      var s = X.logSummary(l), el = $('logInfo'); if (!el) return;
      el.textContent = s.darts || s.missed ? s.darts + ' Würfe erkannt, davon ' + s.wrong + ' korrigiert. ' + s.missed + ' nachgetragen. ' + s.images + (s.images === 1 ? ' Fall' : ' Fälle') + ' mit Bildern' + (s.images ? ', etwa ' + Math.ceil(s.images * 0.5) + ' MB' : '') + '.' : 'Noch keine Würfe mit der Kamera aufgezeichnet.';
      var n = X.openTips(l).length, b = $('tipsOpen'), k = l.filter(function (e) { return e.kind === 'tip'; }).length;
      b.disabled = !n; b.textContent = n ? 'Pfeilspitzen bestätigen (' + n + ' offen)' : 'Alle Pfeilspitzen bestätigt'; $('tipsDone').textContent = k ? k + ' schon geprüft.' : '';
    });
  }
  // ---------- Pfeilspitzen bestätigen: Das Bild wird unter einem festen Kreuz verschoben, so verdeckt kein Finger die Spitze ----------
  var tv = null;
  function openTipView() {
    log.all().then(function (l) {
      startTips(X.openTips(l), function (e) { return log.pic(e.id).then(function (p) { return { e: e, p: p }; }); }, function (o) { log.put(o); });
    });
  }
  function startTips(q, load, put) { if (!q.length) return; tv = { l: q, i: 0, k: 0, nr: 0, load: load, put: put, got: {} }; $('tips').classList.remove('hidden'); $('tips').scrollTop = 0; var q0 = here(); window.history.pushState({ v: q0.v, p: q0.p, d: q0.d + 1, t: 1 }, ''); showTip(); }
  function closeTipView(popped) { if (popped !== true && here().t) { if (tv && !tv.end) { tv.end = true; window.history.back(); } return; } if (away.wait) sendTips(); tv = null; $('tips').classList.add('hidden'); showLogInfo(); shareSoon(); }
  // Am PC: Bilder ansehen, die das Handy geteilt hat. Bestätigte Spitzen gehen online zurück.
  var away = { busy: false, text: '', mine: [], wait: 0, code: '', sent: null };
  function awayCode() {
    var c = null, s = cloud.share && cloud.share.state(); try { c = JSON.parse(ls.getItem('dart.shareCode')); } catch (e) {}
    return cloud.user && c && c.uid === cloud.user.uid && /^[0-9a-f]{32,}$/.test(c.code || '') && !(s && s.code === c.code) ? c.code : '';
  }
  function myTips() { var k = ls.getItem('dart.tipDev'); if (!k) { k = 't_' + logId(); ls.setItem('dart.tipDev', k); } return k; }
  function openAway() {
    var code = awayCode(); if (!code || away.busy) return;
    away.busy = true; away.text = 'Lade die Liste der Bilder…'; renderAway();
    Promise.resolve(away.sent).then(function () { return cloud.reader.open(code, myTips()); }).then(function (r) {
      away.busy = false; away.code = code; away.mine = away.fail ? r.mine.filter(function (q) { return !away.mine.some(function (w) { return w.id === q.id; }); }).concat(away.mine) : r.mine;
      if (away.fail) { r.open = r.open.filter(function (q) { return !away.mine.some(function (w) { return w.of === q.id; }); }); sendTips(); }
      away.text = r.open.length ? '' : 'Alle ' + r.done + ' Bilder sind geprüft. Neue kommen, sobald das Handy sie hochgeladen hat.'; renderAway();
      startTips(r.open, function (e) { return cloud.reader.doc(code, 'i_' + e.id).then(function (d) { return { e: d, p: d.img }; }); }, function (o) {
        away.mine = away.mine.filter(function (q) { return q.id !== o.id; }).concat([o]); clearTimeout(away.wait); away.wait = setTimeout(sendTips, 2500);
      });
    }).catch(function (er) { away.busy = false; away.text = DartCloud.errorText(er); renderAway(); });
  }
  function sendTips() {
    clearTimeout(away.wait); away.wait = 0;
    var body = JSON.stringify({ log: away.mine }), code = away.code;
    away.sent = Promise.resolve(away.sent).then(function () { return cloud.fb.logPut(code, myTips(), body); }).then(function () { away.text = away.mine.length + ' Bilder hier geprüft und online gespeichert.'; away.fail = false; }, function (er) { away.fail = true; away.text = 'Die letzten Spitzen sind noch nicht online. Lass diese Seite offen, es wird gleich noch mal versucht.'; away.wait = setTimeout(sendTips, 15000); }).then(function () { renderAway(); if (tv && tv.cur) drawTip(); });
  }
  window.addEventListener('beforeunload', function (ev) { if (away.wait) { sendTips(); ev.preventDefault(); ev.returnValue = ''; } });
  function renderAway() {
    var p = document.querySelector('[data-away]'); if (!p) return; var c = awayCode();
    p.innerHTML = !c ? '' : '<div class="row"><button id="tipsAway"' + (away.busy ? ' disabled' : '') + '>Bilder vom Handy prüfen</button></div><p class="hint" role="status">' + esc(away.text || 'Dein Handy teilt seine Bilder. Hier kannst du die Spitzen mit Maus und Tastatur prüfen.') + '</p>';
  }
  // Am Handy: Spitzen übernehmen, die am PC geprüft wurden
  var tipsPulled = false;
  function pullTips() {
    var s = cloud.user && cloud.share && cloud.share.state(); if (!s || tipsPulled) return; tipsPulled = true;
    Promise.all([cloud.reader.tips(s.code), log.all()]).then(function (r) {
      var have = {}, n = 0; r[1].forEach(function (e) { have[e.id] = e.ts; });
      r[0].forEach(function (d) { d.log.forEach(function (o) { if (have[o.of] && !(have[o.id] >= o.ts)) { log.put(o); n++; } }); });
      if (n) setTimeout(showLogInfo, 500);
    }).catch(function () { tipsPulled = false; });
  }
  function picOf(src) { return new Promise(function (ok, no) { var m = new Image(); m.onload = function () { ok(m); }; m.onerror = no; m.src = src; }); }
  function showTip() {
    if (!tv) return;
    if (tv.i >= tv.l.length) { closeTipView(); return; }
    var nr = ++tv.nr, t = tv; tv.cur = null; drawTip();
    function get(i) { var q = t.l[i]; if (!q) return null; if (!t.got[i]) { t.got[i] = t.load(q); t.got[i].catch(function () { delete t.got[i]; }); } return t.got[i]; }
    Object.keys(tv.got).forEach(function (i) { if (Math.abs(i - tv.i) > 3) delete tv.got[i]; });
    get(tv.i).then(function (got) {
      var p = got.p, e = got.e; if (!p) throw 0; t.l[t.i] = e; get(t.i + 1);
      return Promise.all([picOf(p.cur), picOf(p.ref)]).then(function (m) {
        if (tv !== t || tv.nr !== nr) return;
        var Hp = C.calibrate(p.pts), set = p.tips ? t.set && t.set.id === e.id ? t.set : { id: e.id, l: p.tips.map(function (a) { return { tip: a }; }) } : null, k = set ? Math.min(t.k, set.l.length - 1) : 0, own = set ? set.l[k].label ? set.l[k].tip : nearGoal(Hp, e, k, p.tips[k]) : p.tip, q = own ? { x: own[0], y: own[1] } : e.x != null ? C.apply(C.invert(Hp), e.x, e.y) : null, mid = C.apply(C.invert(Hp), 0, 0);
        tv.set = set; tv.k = k; if (tv.mapOf !== e.id) { tv.map = tipMap(m[0], m[1]); tv.mapOf = e.id; } tv.cur = m[0]; tv.ref = m[1]; tv.H = Hp; tv.old = false; tv.fit = 1 / Math.max(m[0].width, m[0].height); tv.x = (q || mid).x; tv.y = (q || mid).y; tv.z = !q ? 1 : set && own !== p.tips[k] && !set.l[k].label ? 4 : 7; drawTip();
      });
    }).catch(function () { if (tv === t && tv.nr === nr) { tv.miss = (tv.miss || 0) + 1; if (tv.miss > 4) { away.text = 'Die Bilder lassen sich gerade nicht laden. Später noch mal versuchen.'; closeTipView(); renderAway(); return; } tv.i++; tv.k = 0; showTip(); } });
  }
  // Beim Stecken ist das Ziel bekannt: Liegt der Fund weit daneben, beginnt das Kreuz am Ziel
  function nearGoal(Hp, e, k, t) {
    var g = M.aim(e.goals && e.goals[k]); if (!g) return t; var b = C.apply(Hp, t[0], t[1]);
    if (Math.hypot(b.x - g.x, b.y - g.y) < 30) return t; b = C.apply(C.invert(Hp), g.x, g.y); return [b.x, b.y];
  }
  function tipField() { var b = C.fixRing(tv.l[tv.i].rings || null, C.apply(tv.H, tv.x, tv.y)); return C.scoreAt(b.x, b.y).label; }
  // Übersicht: Nur was seit dem Vorher-Bild neu ist, bleibt hell
  function tipMap(cur, ref) {
    var k = 320 / Math.max(cur.width, cur.height), w = Math.round(cur.width * k), h = Math.round(cur.height * k), c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }), n = w * h, i, j, x, y;
    c.width = w; c.height = h; g.drawImage(ref, 0, 0, w, h); var b = g.getImageData(0, 0, w, h).data; g.drawImage(cur, 0, 0, w, h); var im = g.getImageData(0, 0, w, h), a = im.data, sa = 0, sb = 0, d = new Float32Array(n), on = new Uint8Array(n);
    for (i = 0; i < 4 * n; i += 4) { sa += a[i] + a[i + 1] + a[i + 2]; sb += b[i] + b[i + 1] + b[i + 2]; }
    var f = sb ? sa / sb : 1;   // Helligkeit angleichen
    var near = []; for (y = -2; y <= 2; y++) for (x = -2; x <= 2; x++) near.push(y * w + x);
    for (i = 2 * w + 2; i < n - 2 * w - 2; i++) {   // kleinster Unterschied zu den Nachbarn, damit Drähte und Zahlen nach einem Wackler dunkel bleiben
      d[i] = 1e9; near.forEach(function (o) { var t = 0; for (j = 0; j < 3; j++) t += Math.abs(a[4 * i + j] - f * b[4 * (i + o) + j]); if (t < d[i]) d[i] = t; });
    }
    for (y = 2; y < h - 2; y++) for (x = 2; x < w - 2; x++) {
      i = y * w + x; var s = (d[i] + d[i - 1] + d[i + 1] + d[i - w] + d[i + w]) / 5; if (s < Math.max(60, 0.3 * (a[4 * i] + a[4 * i + 1] + a[4 * i + 2]))) continue;
      for (var v = -2; v <= 2; v++) for (var u = -2; u <= 2; u++) on[i + v * w + u] = 1;
    }
    for (i = 0; i < n; i++) for (j = 0; j < 3; j++) a[4 * i + j] = on[i] ? Math.min(255, a[4 * i + j] * 1.5 + 25) : a[4 * i + j] * 0.35;
    g.putImageData(im, 0, 0); return c;
  }
  // Lage der Übersicht in der Ecke, in Bildpunkten der Zeichenfläche
  function mapBox(W, Hh) { var k = (W > 2 * Hh ? 0.95 : 0.42) * Math.min(W, Hh) / Math.max(tv.map.width, tv.map.height); return { k: k * tv.map.width / tv.cur.width, w: tv.map.width * k, h: tv.map.height * k }; }
  function drawTip() {
    var c = $('tipsPic'), r = c.getBoundingClientRect(), d = Math.min(3, window.devicePixelRatio || 1), W = Math.round(r.width * d), Hh = Math.round(r.height * d), g = c.getContext('2d');
    if (c.width !== W || c.height !== Hh) { c.width = W; c.height = Hh; }
    g.clearRect(0, 0, W, Hh);
    ['tipsOk', 'tipsNone', 'tipsSkip'].forEach(function (k) { $(k).disabled = !tv.cur; }); $('tipsBack').disabled = !tv.i && !tv.k;
    if (!tv.cur) { $('tipsInfo').textContent = 'Lade Bild…'; $('tipsField').textContent = ''; return; }
    var e = tv.l[tv.i], s = Math.min(W, Hh) * tv.fit * tv.z, m = tv.old ? tv.ref : tv.cur, want = tv.set ? e.goals && e.goals[tv.k] : e.fix ? e.fix.to : e.found;
    g.imageSmoothingEnabled = true; g.drawImage(m, W / 2 - tv.x * s, Hh / 2 - tv.y * s, m.width * s, m.height * s);
    if (tv.set) tv.set.l.forEach(function (o, i) {   // die anderen Pfeile dieses Bildes
      if (i === tv.k || !o.tip) return; var x = W / 2 + (o.tip[0] - tv.x) * s, y = Hh / 2 + (o.tip[1] - tv.y) * s;
      [['#000', 5], [COL.gold, 2.5]].forEach(function (q) { g.strokeStyle = q[0]; g.lineWidth = q[1] * d; g.beginPath(); g.arc(x, y, 9 * d, 0, 7); g.stroke(); });
    });
    [['#000', 4], ['#fff', 1.5]].forEach(function (q) {   // Kreuz mit freier Mitte
      g.strokeStyle = q[0]; g.lineWidth = q[1] * d; g.beginPath();
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (v) { g.moveTo(W / 2 + v[0] * 7 * d, Hh / 2 + v[1] * 7 * d); g.lineTo(W / 2 + v[0] * 26 * d, Hh / 2 + v[1] * 26 * d); });
      g.stroke();
    });
    var mb = mapBox(W, Hh); g.drawImage(tv.map, 0, 0, mb.w, mb.h); g.strokeStyle = '#fff'; g.lineWidth = d; g.strokeRect(0, 0, mb.w, mb.h);
    g.save(); g.beginPath(); g.rect(0, 0, mb.w, mb.h); g.clip();
    (tv.set ? tv.set.l : []).forEach(function (o, i) { if (i !== tv.k && o.label) ring(o.tip[0], o.tip[1], COL.gold, 5); }); ring(tv.x, tv.y, '#fff', 8); g.restore();
    function ring(x, y, col, r) { [['#000', 4], [col, 2]].forEach(function (q) { g.strokeStyle = q[0]; g.lineWidth = q[1] * d; g.beginPath(); g.arc(x * mb.k, y * mb.k, r * d, 0, 7); g.stroke(); }); }
    $('tipsInfo').textContent = 'Bild ' + (tv.i + 1) + ' von ' + tv.l.length + (tv.set ? ', Pfeil ' + (tv.k + 1) + ' von ' + tv.set.l.length + '. Setz das Kreuz genau auf die Spitze. Die Reihenfolge ist egal, jeder Pfeil bekommt einen Punkt.' : '. Setz das Kreuz genau auf die Spitze des neuen Pfeils. Er leuchtet in der kleinen Übersicht.') + (away.fail ? ' ' + away.text : '');
    $('tipsField').textContent = 'Im Kreuz: ' + tipField() + (want ? (tv.set ? ', gesteckt werden sollte: ' : ', eingetragen: ') + want : '');
    $('tipsNone').textContent = tv.set ? 'Pfeil fehlt' : 'Kein neuer Pfeil';
    $('tipsRef').setAttribute('aria-pressed', tv.old ? 'true' : 'false'); $('tipsRef').textContent = tv.old ? 'Nachher' : 'Vorher';
  }
  function saveTip(none) {
    if (!tv || !tv.cur) return;
    var e = tv.l[tv.i], o = { id: 'tip_' + e.id, ts: Date.now(), kind: 'tip', of: e.id };
    var one = none ? { none: 1 } : { tip: [+tv.x.toFixed(1), +tv.y.toFixed(1)], label: tipField() };
    tv.miss = 0;
    if (tv.set) {   // mehrere Pfeile im Bild: erst speichern, wenn alle durch sind
      tv.set.l[tv.k] = one; if (++tv.k < tv.set.l.length) { showTip(); return; }
      o.tips = tv.set.l;
    } else Object.assign(o, one);
    tv.put(o); stepTip(1);
  }
  function stepTip(n) { tv.i += n; tv.k = n < 0 ? 9 : 0; showTip(); }
  $('tipsOk').onclick = function () { saveTip(false); };
  $('tipsNone').onclick = function () { saveTip(true); };
  $('tipsSkip').onclick = function () { if (tv && tv.cur) stepTip(1); };
  $('tipsBack').onclick = function () { if (!tv) return; if (tv.k && tv.set) { tv.k--; showTip(); } else if (tv.i) stepTip(-1); };
  $('tipsClose').onclick = closeTipView;
  $('tipsRef').onclick = function () { if (tv && tv.cur) { tv.old = !tv.old; drawTip(); } };
  $('tipsIn').onclick = function () { if (tv && tv.cur) { tv.z = Math.min(14, tv.z * 1.6); drawTip(); } };
  $('tipsOut').onclick = function () { if (tv && tv.cur) { tv.z = Math.max(1, tv.z / 1.6); drawTip(); } };
  window.addEventListener('resize', function () { if (tv) drawTip(); });
  document.addEventListener('keydown', function (ev) {
    if (!tv) return; var k = ev.key, mv = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k];
    if (k === 'Escape') closeTipView();
    else if (k === 'Backspace') $('tipsBack').click();
    else if (!tv.cur) return;
    else if (mv) { var f = ev.shiftKey ? 5 : 0.5; tv.x = Math.max(0, Math.min(tv.cur.width, tv.x + mv[0] * f)); tv.y = Math.max(0, Math.min(tv.cur.height, tv.y + mv[1] * f)); drawTip(); }
    else if (k === 'Enter') { if (ev.repeat) return; $('tipsOk').click(); }
    else if (k === '+') $('tipsIn').click(); else if (k === '-') $('tipsOut').click();
    else if (k === 'v' || k === 'V') $('tipsRef').click(); else return;
    ev.preventDefault();
  });
  $('tipsPic').addEventListener('wheel', function (ev) { if (!tv || !tv.cur) return; ev.preventDefault(); tv.z = Math.max(1, Math.min(14, tv.z * Math.exp(-ev.deltaY / 500))); drawTip(); }, { passive: false });
  (function () {
    var c = $('tipsPic'), at = null;
    function go(ev, f) { var s = Math.min(c.clientWidth, c.clientHeight) * tv.fit * tv.z; f(s); tv.x = Math.max(0, Math.min(tv.cur.width, tv.x)); tv.y = Math.max(0, Math.min(tv.cur.height, tv.y)); drawTip(); }
    c.addEventListener('pointerdown', function (ev) { if (!tv || !tv.cur || at) return; at = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, sum: 0 }; try { c.setPointerCapture(ev.pointerId); } catch (e) {} });
    c.addEventListener('pointermove', function (ev) {
      if (!at || ev.pointerId !== at.id || !tv || !tv.cur) return;
      var dx = ev.clientX - at.x, dy = ev.clientY - at.y; at.x = ev.clientX; at.y = ev.clientY; at.sum += Math.hypot(dx, dy);
      go(ev, function (s) { tv.x -= dx / s; tv.y -= dy / s; });
    });
    c.addEventListener('pointerup', function (ev) {
      if (!at || ev.pointerId !== at.id) return; var tap = at.sum < 5; at = null;
      if (tap && tv && tv.cur) go(ev, function (s) { var q = c.getBoundingClientRect(), b = mapBox(q.width, q.height), px = ev.clientX - q.left, py = ev.clientY - q.top; if (px < b.w && py < b.h) { tv.x = px / b.k; tv.y = py / b.k; return; } tv.x += (ev.clientX - q.left - q.width / 2) / s; tv.y += (ev.clientY - q.top - q.height / 2) / s; });   // Antippen holt die Stelle ins Kreuz
    });
    c.addEventListener('pointercancel', function () { at = null; });
  })();
  // Höchste Aufnahme; steckt sie in einem gespeicherten Spiel, führt die Kachel dorthin
  function highCard(c) {
    var v = c.st.highTurn, hit = null;
    if (v) c.games.forEach(function (g) { g.turns.forEach(function (t, i) { if (t.p === statsPid && !t.b && turnSum(t) === v) hit = { g: g, i: i }; }); });
    if (!hit) return statCard(v, 'Höchste Aufnahme', 'aus ' + c.st.darts + ' Darts');
    return '<button class="stat link" data-gopen="' + esc(hit.g.id) + '" data-gmark="' + hit.i + '"><div class="v">' + v + '</div><div class="l">Höchste Aufnahme</div><div class="s">am ' + dLong(hit.g.ts) + '</div>' + '<svg class="i chev"><use href="#i-next"/></svg></button>';
  }
  function turnSum(t) { return t.d.reduce(function (a, d) { return a + SD.pts(d[0], d[1]); }, 0); }
  // Ein gespeichertes Spiel: Übersicht je Spieler und jede Aufnahme mit allen Pfeilen
  function renderGame(body) {
    var g = store.games().filter(function (x) { return x.id === page; })[0], list = store.players(), names = {};
    if (!g) { body.innerHTML = '<p class="hint">Dieses Spiel gibt es nicht mehr.</p>'; return; }
    list.forEach(function (p) { names[p.id] = p.name; });
    function nm(id) { return esc(names[id] || '?'); }
    var open = store.openGames().some(function (o) { return o.gid === g.id; }) || (gameLog && gameLog.id === g.id);
    var h = '<p class="gmeta"><b>' + dLong(g.ts) + '</b> ' + g.start + (g.dbl ? ', Double-Out' : '') + (g.m ? ', ' + (g.m.sets > 1 ? 'Satz ' + g.m.set + ', ' : '') + 'Leg ' + g.m.leg : '') + (g.done ? '' : ', offen') + '</p>';
    h += '<div class="gsum">' + g.pl.map(function (id) {
      var q = SD.computeStats([g], id, true);
      return '<div class="panel' + (g.done && g.w === id ? ' won' : '') + '"><h3>' + nm(id) + (g.done && g.w === id ? '<small>Gewonnen</small>' : '') + '</h3><dl><div><dt>Ø 3-Dart</dt><dd>' + (q.darts ? fmt(q.avg3) : '–') + '</dd></div><div><dt>Höchste</dt><dd>' + (q.highTurn || '–') + '</dd></div><div><dt>Darts</dt><dd>' + q.darts + '</dd></div><div><dt>Doppel</dt><dd>' + (q.dblAttempts ? q.dblHits + '/' + q.dblAttempts : '–') + '</dd></div></dl></div>';
    }).join('') + '</div>' + sec('Alle Aufnahmen') + '<p class="hint">' + (open ? 'Das Spiel läuft noch. Wenn es beendet ist, kannst du Aufnahmen hier anderen Spielern zuordnen.' : 'Hat jemand anderes geworfen? Tippe auf die Aufnahme, um sie umzubuchen.') + '</p><div class="tlist">' + g.turns.map(function (t, i) {
      var sum = turnSum(t), rest = t.b ? t.s : t.s - sum, later = g.turns.some(function (q, k) { return k > i && q.p === t.p; }), on = i === moveAt && !open;
      var cells = [0, 1, 2].map(function (k) { var d = t.d[k]; return '<i' + (!d ? ' class="no"' : !d[0] || !d[1] ? ' class="miss"' : d[0] === 3 || d[1] === 25 ? ' class="hot"' : '') + '>' + (d ? !d[0] || !d[1] ? '0' : dartLabel({ m: d[0], n: d[1] }).replace('Bullseye', 'Bull').replace(/^Bull$/, d[0] >= 2 ? 'Bull' : '25') : '') + '</i>'; }).join('');
      return '<div class="titem' + (i === markAt ? ' mark' : '') + '"><button class="trow" data-move="' + i + '" aria-expanded="' + on + '"' + (open ? ' disabled' : '') + '><span class="who">' + nm(t.p) + '</span><span class="ds">' + cells + '</span><span class="sum"><b>' + (t.b ? '0' : sum) + '</b><small>' + (t.b ? 'Überworfen' : 'Rest ' + rest) + '</small></span></button>' +
        (on ? '<div class="tmove"><p>Wer hat hier geworfen?</p>' + (later ? '<label class="switch"><span>Auch alle späteren<small>Alle weiteren Aufnahmen von ' + nm(t.p) + ' in diesem Spiel</small></span><input type="checkbox" id="moveRest"></label>' : '') +
          '<div class="plist">' + list.filter(function (p) { return p.id !== t.p; }).map(function (p) { return '<button class="pchip" data-moveto="' + esc(p.id) + '">' + esc(p.name) + '</button>'; }).join('') + '<button class="pchip" data-moveto="">' + ic('plus') + 'Neuer Spieler</button></div></div>' : '') + '</div>';
    }).join('') + '</div>';
    body.innerHTML = h;
  }
  function openGame(id, mark) { statsY = $('stats').scrollTop; go('stats', id); markAt = mark; renderStats(); var m = document.querySelector('.titem.mark'); if (m) m.scrollIntoView({ block: 'center' }); else $('stats').scrollTop = 0; $('statsTitle').focus({ preventScroll: true }); }
  function tabGames(c) {
    var names = {}; c.list.forEach(function (p) { names[p.id] = p.name; });
    var mine = c.games.filter(function (g) { return g.turns.some(function (t) { return t.p === statsPid; }); }).slice(-20).reverse();
    var h = sec('Letzte Spiele');
    if (!mine.length) h += '<div class="panel"><p class="hint">Im gewählten Zeitraum keine Spiele.</p></div>';
    else h += '<div class="panel">' + mine.map(function (g) {
      var q = SD.computeStats([g], statsPid), who = g.pl.map(function (id) { return (g.done && g.w === id ? '✓ ' : '') + esc(names[id] || '?'); }).join(', ');
      return '<div class="grow"><button class="gi" data-gopen="' + esc(g.id) + '"><b>' + dLong(g.ts) + '</b> <span class="dim">' + g.start + (g.dbl ? ' · Double-Out' : '') + (g.m ? ' · ' + (g.m.sets > 1 ? 'Satz ' + g.m.set + ', ' : '') + 'Leg ' + g.m.leg : '') + (g.done ? '' : ' · offen') + '</span><span class="dim ln">' + who + '</span></button>' +
        '<div class="gavg"><b>' + (q.darts ? fmt(q.avg3) : '–') + '</b><span>Ø</span></div>' +
        '<button class="iconbtn ghost" data-gdel="' + esc(g.id) + '" aria-label="Spiel vom ' + dLong(g.ts) + ' löschen">' + ic('trash') + '</button></div>' +
        (g.done ? '' : '<div class="gwin"><span class="dim">Sieger nachtragen:</span>' + g.pl.filter(function (id) { return names[id]; }).map(function (id) { return '<button class="pchip" data-gwin="' + esc(g.id) + '" data-wpid="' + esc(id) + '">' + esc(names[id]) + '</button>'; }).join('') + '</div>');
    }).join('') + '</div>';
    return h;
  }

  var postDraw = null;
  function renderStats() {
    var list = store.players(), body = $('statsBody');
    tipHide();
    if (page) { renderGame(body); return; }
    if (!list.length) { body.innerHTML = '<p class="hint">Noch keine Spieler. Lege auf dem Startbildschirm Spieler an und spiele ein Spiel, dann erscheinen hier die Statistiken.</p>'; return; }
    // Spielmodus: 'x501' = Startzahl, 'mbob' = Übungsspiel. Zur Auswahl steht, was dieser Spieler gespielt hat
    function modeKey(g) { return g.mode ? 'm' + g.mode : 'x' + g.start; }
    var cnt = {}, stored = store.games().filter(function (g) { return !g.mode || M.MODES[g.mode]; });
    stored.forEach(function (g) { if (g.mode ? g.res && g.res[statsPid] != null : g.turns.some(function (t) { return t.p === statsPid; })) { var k = modeKey(g); cnt[k] = (cnt[k] || 0) + 1; } });
    statsModes = statsModes.filter(function (k) { return cnt[k]; });
    var xs = Object.keys(cnt).filter(function (k) { return k[0] === 'x'; }).sort(function (a, b) { return a.slice(1) - b.slice(1); }), ms = Object.keys(M.MODES).filter(function (k) { return cnt['m' + k]; });
    function mchip(k, n) { var on = k ? statsModes.indexOf(k) >= 0 : !statsModes.length; return '<button class="pchip' + (on ? ' on' : '') + '" data-smode="' + k + '" aria-pressed="' + on + '">' + (on ? '<b>' + ic('check') + '</b>' : '') + n + (k ? '<small>' + cnt[k] + '</small>' : '') + '</button>'; }
    var modeSel = xs.length + ms.length > 1 ? '<div class="modesel"><span id="modeLab">Spielmodus, mehrere möglich</span><div class="plist scroll" id="modeRow" role="group" aria-labelledby="modeLab">' + mchip('', 'Alle') +
      xs.map(function (k) { return mchip(k, k.slice(1)); }).join('') + ms.map(function (k) { return mchip('m' + k, M.MODES[k].name); }).join('') + '</div></div>' : '';
    var every = SD.filterGames(stored, statsPeriod).filter(function (g) { return !statsModes.length || statsModes.indexOf(modeKey(g)) >= 0; }), games = every.filter(function (g) { return !g.mode; }), st = SD.computeStats(games, statsPid, statsModes.length > 0 && statsModes.every(function (k) { return k[0] === 'm' || +k.slice(1) < 301; })), pl = list.filter(function (p) { return p.id === statsPid; })[0];
    var c = { train: every.filter(function (g) { return g.mode && M.MODES[g.mode] && g.res && g.res[statsPid] != null; }), list: list, games: games, st: st, pl: pl, all: SD.merge(st, statsPeriod === 'all' && !statsModes.length ? store.legacy(statsPid) : null) };
    var me = store.me(), ordered = list.slice().sort(function (a, b) { return (b.id === me) - (a.id === me); });
    var h = '<div class="plist scroll">' + ordered.map(function (p) { return '<button class="pchip' + (p.id === statsPid ? ' on' : '') + '" data-pid="' + p.id + '" aria-pressed="' + (p.id === statsPid) + '">' + (p.id === statsPid ? '<b>' + ic('check') + '</b>' : '') + esc(p.name) + (p.id === me ? '<small>Ich</small>' : '') + '</button>'; }).join('') + '</div>' +
      '<div class="period">' + seg('period', PERIODS, statsPeriod, 'Zeitraum') + '</div>' + modeSel;
    var single = statsModes.length > 0 && statsModes.every(function (k) { return k[0] === 'm'; });   // nur Übungsspiele
    if (!single) h += '<div class="tabs" role="tablist">' + TABS.map(function (t) { return '<button role="tab" data-tab="' + t[0] + '" aria-selected="' + (t[0] === statsTab) + '"' + (t[0] === statsTab ? ' class="on"' : '') + '>' + t[1] + '</button>'; }).join('') + '</div>';
    postDraw = null;
    var fn = single ? tabModes : { ueber: tabOverview, verlauf: tabTrend, treffer: tabHits, heat: tabHeat, vergleich: tabCompare, spiele: tabGames }[statsTab] || tabOverview;
    var row = $('modeRow'), rowX = row ? row.scrollLeft : 0;
    body.innerHTML = h + '<div id="tabpanel" role="tabpanel">' + fn(c) + '</div>';
    if ($('modeRow')) $('modeRow').scrollLeft = rowX;
    if (postDraw) postDraw();
    renderCloud();
    var pls = body.querySelector('.plist.scroll'), on = pls && pls.querySelector('.pchip.on');
    if (on) pls.scrollLeft = on.getBoundingClientRect().left - pls.getBoundingClientRect().left + pls.scrollLeft - (pls.clientWidth - on.offsetWidth) / 2;
  }
  function keepTabsInView() {
    var tb = document.querySelector('#statsBody .tabs'), ov = $('stats'); if (!tb) return;
    var top = tb.getBoundingClientRect().top - ov.getBoundingClientRect().top + ov.scrollTop - (parseFloat(ov.style.getPropertyValue('--ovh')) || 64) - 8;
    if (ov.scrollTop > top) ov.scrollTop = Math.max(0, top);
  }

  // ----- Dartscheibe und Würfe -----
  var HEAT_EXTENT = 200;
  function heatColor(v) {
    var stops = [[0, 0, 60, 255], [.25, 0, 200, 255], [.5, 60, 220, 60], [.75, 255, 220, 0], [1, 255, 40, 0]], i = 1;
    while (i < stops.length - 1 && v > stops[i][0]) i++;
    var a = stops[i - 1], b = stops[i], t = Math.min(1, Math.max(0, (v - a[0]) / (b[0] - a[0])));
    return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
  }
  var BOARD_VIEWS = { full: { cx: 0, cy: 0, ext: 228 }, t20: { cx: 0, cy: -104, ext: 60 }, bull: { cx: 0, cy: 0, ext: 50 } };
  var DOT = { 1: '#4cc3ff', 2: '#ffd23f', 3: '#ff8ad8' };
  var boardCache = { key: '', cv: null };

  // Scheibe nach echten Maßen (mm): schwarz/cremefarbene Felder, rote/grüne Ringe, Drahtspinne, Zahlenring
  function drawBoardReal(c, size, v) {
    var k = size / (2 * v.ext), ox = size / 2 - v.cx * k, oy = size / 2 - v.cy * k, R = C.R, i, rnd = 12345;
    function circ(r, fill) { c.beginPath(); c.arc(ox, oy, r * k, 0, 7); c.fillStyle = fill; c.fill(); }
    function ring(n, r0, r1, col) {
      var a0 = (n * 18 - 9 - 90) * Math.PI / 180, a1 = a0 + 18 * Math.PI / 180;
      c.fillStyle = col; c.beginPath(); c.arc(ox, oy, r1 * k, a0, a1); c.arc(ox, oy, r0 * k, a1, a0, true); c.closePath(); c.fill();
    }
    c.fillStyle = '#07080a'; c.fillRect(0, 0, size, size);
    circ(226, '#2a2e35'); circ(224, '#101216');
    for (i = 0; i < 20; i++) {
      var even = i % 2 === 0, single = even ? '#17181b' : '#e6dbb2', rg = even ? '#b8282c' : '#1f7a3c';
      ring(i, R.bullOuter, R.tripleIn, single); ring(i, R.tripleIn, R.tripleOut, rg);
      ring(i, R.tripleOut, R.doubleIn, single); ring(i, R.doubleIn, R.doubleOut, rg);
    }
    circ(R.bullOuter, '#1f7a3c'); circ(R.bullInner, '#b8282c');
    // Sisal-Maserung
    c.save(); c.beginPath(); c.arc(ox, oy, R.doubleOut * k, 0, 7); c.clip();
    var n = Math.round(size * size / 90), sp = Math.max(1.2, size / 560);
    for (i = 0; i < n; i++) {
      rnd = (rnd * 16807) % 2147483647; var rx = rnd / 2147483647;
      rnd = (rnd * 16807) % 2147483647; var ry = rnd / 2147483647;
      rnd = (rnd * 16807) % 2147483647;
      c.fillStyle = (rnd & 1) ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.13)'; c.fillRect(rx * size, ry * size, sp, sp);
    }
    c.restore();
    // Drähte
    var wl = Math.max(1, 1.1 * k);
    function wire(draw) { c.beginPath(); draw(); c.strokeStyle = 'rgba(0,0,0,.4)'; c.lineWidth = wl + 1.2; c.stroke(); c.strokeStyle = 'rgba(214,218,224,.92)'; c.lineWidth = wl; c.stroke(); }
    [R.bullInner, R.bullOuter, R.tripleIn, R.tripleOut, R.doubleIn, R.doubleOut].forEach(function (r) { wire(function () { c.arc(ox, oy, r * k, 0, 7); }); });
    for (i = 0; i < 20; i++) {
      var a = (i * 18 - 9 - 90) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
      wire(function () { c.moveTo(ox + ca * R.bullOuter * k, oy + sa * R.bullOuter * k); c.lineTo(ox + ca * R.doubleOut * k, oy + sa * R.doubleOut * k); });
    }
    // Tiefe: heller in der Mitte, dunkler zum Rand
    c.save(); c.beginPath(); c.arc(ox, oy, 224 * k, 0, 7); c.clip();
    var gr = c.createRadialGradient(ox, oy, 0, ox, oy, 224 * k);
    gr.addColorStop(0, 'rgba(255,255,255,.07)'); gr.addColorStop(.55, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(0,0,0,.3)');
    c.fillStyle = gr; c.fillRect(0, 0, size, size); c.restore();
    // Zahlen
    c.fillStyle = '#f2eee0'; c.font = NUMFONT.replace('%s', Math.round(25 * k)); c.textAlign = 'center'; c.textBaseline = 'middle';
    C.SECTORS.forEach(function (num, j) { var p = C.polar(j * 18, 197); c.fillText(String(num), ox + p.x * k, oy + p.y * k + k); });
  }
  function boardImage(size, v) {
    var key = heatZoom + size;
    if (boardCache.key !== key) { var cv = document.createElement('canvas'); cv.width = cv.height = size; drawBoardReal(cv.getContext('2d'), size, v); boardCache = { key: key, cv: cv }; }
    return boardCache.cv;
  }

  var heatSel = { pts: [], proj: [], hl: -1, off: null };
  function heatSelect(st) {
    var pts;
    if (heatGame !== 'all') { var g = st.heatGames.filter(function (x) { return String(x.ts) === heatGame; })[0]; pts = g ? g.pts.slice() : []; }
    else pts = SD.heatPoints(st, 0, 0);
    return heatPos ? pts.filter(function (p) { return p.i === heatPos; }) : pts;
  }
  function dartLabel(p) { return !p.m || !p.n ? 'Daneben' : p.n === 25 ? (p.m >= 2 ? 'Bullseye' : 'Bull') : ['', 'S', 'D', 'T'][p.m] + p.n; }

  function paintHeat() {
    var cv = $('heat'); if (!cv) return;
    var c = cv.getContext('2d'), size = cv.width, v = BOARD_VIEWS[heatZoom] || BOARD_VIEWS.full, k = size / (2 * v.ext), pts = heatSel.pts, sc = size / 800;
    c.drawImage(boardImage(size, v), 0, 0);
    var X = function (x) { return size / 2 + (x - v.cx) * k; }, Y = function (y) { return size / 2 + (y - v.cy) * k; };
    if (heatSel.off) { c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(heatSel.off, 0, 0, size, size); }
    heatSel.proj = [];
    if (!pts.length) {
      c.fillStyle = 'rgba(0,0,0,.65)'; c.fillRect(0, size / 2 - 40 * sc, size, 80 * sc);
      c.fillStyle = '#fff'; c.font = Math.round(28 * sc) + 'px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('Keine Würfe mit Kamera-Position', size / 2, size / 2);
      return;
    }
    if (heatMode !== 'hitze') {
      pts.forEach(function (p, idx) {
        var x = X(p.x), y = Y(p.y); heatSel.proj.push([x, y]);
        if (x < -20 || y < -20 || x > size + 20 || y > size + 20) return;
        c.beginPath(); c.arc(x, y, 10 * sc, 0, 7); c.fillStyle = 'rgba(0,0,0,.6)'; c.fill();
        c.beginPath(); c.arc(x, y, 7.5 * sc, 0, 7); c.fillStyle = DOT[p.i] || '#ffd23f'; c.fill(); c.lineWidth = 2.2 * sc; c.strokeStyle = '#fff'; c.stroke();
      });
      if (heatSel.hl >= 0 && heatSel.proj[heatSel.hl]) {
        var h = heatSel.proj[heatSel.hl]; c.beginPath(); c.arc(h[0], h[1], 17 * sc, 0, 7); c.lineWidth = 3.5 * sc; c.strokeStyle = '#fff'; c.stroke();
        c.beginPath(); c.arc(h[0], h[1], 20 * sc, 0, 7); c.lineWidth = 1.5 * sc; c.strokeStyle = 'rgba(0,0,0,.7)'; c.stroke();
      }
    }
    if (heatSpread && pts.length >= 3) {
      var b = SD.bias(pts), bx = X(b.x), by = Y(b.y);
      c.save(); c.setLineDash([12 * sc, 9 * sc]); c.beginPath(); c.arc(bx, by, b.spread * k, 0, 7); c.lineWidth = 5 * sc; c.strokeStyle = 'rgba(0,0,0,.55)'; c.stroke(); c.lineWidth = 2.5 * sc; c.strokeStyle = '#fff'; c.stroke(); c.restore();
      c.beginPath(); c.moveTo(bx - 15 * sc, by); c.lineTo(bx + 15 * sc, by); c.moveTo(bx, by - 15 * sc); c.lineTo(bx, by + 15 * sc);
      c.lineWidth = 6 * sc; c.strokeStyle = 'rgba(0,0,0,.65)'; c.stroke(); c.lineWidth = 3 * sc; c.strokeStyle = '#fff'; c.stroke();
    }
  }

  function drawHeat(st) {
    var cv = $('heat'); if (!cv) return;
    var v = BOARD_VIEWS[heatZoom] || BOARD_VIEWS.full, pts = heatSel.pts = heatSelect(st), info = $('heatInfo');
    heatSel.hl = -1; heatSel.off = null;
    if (heatMode !== 'punkte' && pts.length >= 5) {
      var N = 120, sig = Math.max(3, 9 * v.ext / 218), grid = SD.heatGrid(pts.map(function (p) { return { x: p.x - v.cx, y: p.y - v.cy }; }), N, v.ext, sig);
      var off = document.createElement('canvas'); off.width = off.height = N;
      var octx = off.getContext('2d'), img = octx.createImageData(N, N);
      for (var i = 0; i < N * N; i++) {
        var g = grid[i], col = heatColor(g), a = g < 0.03 ? 0 : Math.min(0.85, Math.pow(g, 0.55) * 0.92);
        img.data[4 * i] = col[0]; img.data[4 * i + 1] = col[1]; img.data[4 * i + 2] = col[2]; img.data[4 * i + 3] = a * 255;
      }
      octx.putImageData(img, 0, 0); heatSel.off = off;
    }
    paintHeat();
    var txt = pts.length + ' Würfe mit Kamera-Position' + (heatGame === 'all' && !heatPos ? ' (von ' + st.darts + ' Darts)' : '') + '. ';
    if (pts.length >= 3) {
      var b = SD.bias(pts), dirs = [];
      if (Math.abs(b.x) >= 4) dirs.push(fmt(Math.abs(b.x), 0) + ' mm ' + (b.x < 0 ? 'links' : 'rechts'));
      if (Math.abs(b.y) >= 4) dirs.push(fmt(Math.abs(b.y), 0) + ' mm ' + (b.y < 0 ? 'über' : 'unter'));
      txt += 'Das Kreuz ist der Schwerpunkt: ' + (dirs.length ? dirs.join(', ') + ' der Scheibenmitte' : 'in der Scheibenmitte') + '. Der gestrichelte Kreis zeigt die Streuung (ca. ' + fmt(b.spread, 0) + ' mm, je kleiner, desto gleichmäßiger).';
    } else if (!pts.length) txt = 'Die Karte braucht Würfe, die per Kamera erkannt wurden. Von Hand eingetippte haben keine Position.';
    info.textContent = txt + (heatMode !== 'hitze' && pts.length ? ' Tippe auf einen Punkt für Feld, Punkte und Zeit.' : '');
    // Punkt unter dem Finger oder Mauszeiger suchen; das Tooltip übernimmt der gemeinsame Handler über data-tip
    function nearest(e) {
      var r = cv.getBoundingClientRect(), x = (e.clientX - r.left) * cv.width / r.width, y = (e.clientY - r.top) * cv.height / r.height, best = -1, bd = (e.pointerType === 'mouse' ? 26 : 42) * cv.width / 800;
      heatSel.proj.forEach(function (q, j) { var d = Math.hypot(q[0] - x, q[1] - y); if (d < bd) { bd = d; best = j; } });
      return best;
    }
    function hover(e) {
      if (heatMode === 'hitze') return;
      var j = nearest(e), p = heatSel.pts[j];
      if (p) cv.setAttribute('data-tip', dartLabel(p) + ' · ' + SD.pts(p.m, p.n) + ' Punkte\n' + dLong(p.ts) + ' · ' + p.i + '. Pfeil'); else cv.removeAttribute('data-tip');
      if (j !== heatSel.hl) { heatSel.hl = j; paintHeat(); }
    }
    cv.addEventListener('pointermove', hover); cv.addEventListener('pointerdown', hover);
    cv.addEventListener('pointerleave', function () { if (heatSel.hl >= 0) { heatSel.hl = -1; paintHeat(); } });
    cv.addEventListener('pointerup', function (e) { if (e.pointerType !== 'mouse') setTimeout(function () { if (heatSel.hl >= 0) { heatSel.hl = -1; paintHeat(); } }, 2500); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if ($('heat') === cv) { boardCache.key = ''; paintHeat(); } });
  }

  // ----- Tooltip (gilt für alle Diagramme: Elemente mit data-tip) -----
  var tipEl = $('tip'), tipHost = null, tipTxt = '', tipTimer = 0;
  function tipHide() { if (!tipEl) return; tipEl.classList.add('hidden'); if (tipHost) { tipHost.classList.remove('on'); tipHost = null; } }
  function tipShow(host, x, y) {
    var txt = host.getAttribute('data-tip');
    if (host !== tipHost || txt !== tipTxt) {
      if (tipHost && tipHost !== host) tipHost.classList.remove('on');
      tipHost = host; tipTxt = txt; host.classList.add('on');
      var parts = txt.split('\n'), b = document.createElement('b');
      tipEl.textContent = ''; b.textContent = parts[0]; tipEl.appendChild(b);
      if (parts[1]) { var sp = document.createElement('span'); sp.textContent = parts.slice(1).join(' · '); tipEl.appendChild(sp); }
    }
    tipEl.classList.remove('hidden');
    var w = tipEl.offsetWidth, hh = tipEl.offsetHeight, left = Math.max(8, Math.min(window.innerWidth - w - 8, x - w / 2)), top = y - hh - 18;
    if (top < 8) top = y + 26;
    tipEl.style.left = left + 'px'; tipEl.style.top = top + 'px';
  }
  function tipEvent(e) {
    var host = e.target.closest ? e.target.closest('[data-tip]') : null;
    clearTimeout(tipTimer);
    if (!host) return tipHide();
    tipShow(host, e.clientX, e.clientY);
    if (e.type === 'pointerup' && e.pointerType !== 'mouse') tipTimer = setTimeout(tipHide, 2500);
  }
  ['pointerdown', 'pointermove', 'pointerup'].forEach(function (ev) { $('statsBody').addEventListener(ev, tipEvent); });
  $('statsBody').addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') tipHide(); });
  $('stats').addEventListener('scroll', tipHide, { passive: true });

  $('statsBody').addEventListener('click', function (e) {
    var chip = e.target.closest('[data-pid]');
    if (chip) { statsPid = chip.getAttribute('data-pid'); return renderStats(); }
    var btn = e.target.closest('button'); if (!btn) return;
    var id = btn.id, ds = btn.dataset;
    if (ds.smode != null) {
      var mi = statsModes.indexOf(ds.smode);
      if (!ds.smode) statsModes = []; else if (mi >= 0) statsModes.splice(mi, 1); else statsModes.push(ds.smode);
      return renderStats();
    }
    if (ds.period) { statsPeriod = ds.period; return renderStats(); }
    if (ds.tab) { statsTab = ds.tab; renderStats(); return keepTabsInView(); }
    if (ds.hmode) { heatMode = ds.hmode; return renderStats(); }
    if (ds.hpos != null) { heatPos = +ds.hpos; return renderStats(); }
    if (ds.gwin) { store.dropOpen(ds.gwin); store.setWinner(ds.gwin, ds.wpid); return renderStats(); }
    if (ds.gopen) return openGame(ds.gopen, ds.gmark == null ? -1 : +ds.gmark);
    if (ds.move != null) { moveAt = moveAt === +ds.move ? -1 : +ds.move; renderStats(); var tb = document.querySelector('[data-move="' + ds.move + '"]'); tb.focus({ preventScroll: true }); tb.parentNode.scrollIntoView({ block: 'nearest' }); return; }
    if (ds.moveto != null) {
      var to = ds.moveto, rest = !!($('moveRest') && $('moveRest').checked);
      if (!to) { var nn = prompt('Name:'), np = nn && store.addPlayer(nn); if (!np) return; to = np.id; renderPlayers(); }
      if (store.moveTurns(page, moveAt, to, rest)) { markAt = moveAt; moveAt = -1; } renderStats(); var mk = document.querySelector('.titem.mark button'); if (mk) mk.focus(); return;
    }
    if (ds.gdel) {
      if (confirm('Dieses Spiel löschen? Es fließt dann nicht mehr in die Statistik ein.')) { store.dropOpen(ds.gdel); store.removeGame(ds.gdel); renderStats(); }
      return;
    }
  });
  $('statsBody').addEventListener('change', function (e) {
    if (e.target.id === 'cmpSel') { cmpMetric = e.target.value; renderStats(); }
    else if (e.target.id === 'heatSpread') { heatSpread = e.target.checked; renderStats(); }
    else if (e.target.id === 'heatGameSel') { heatGame = e.target.value; renderStats(); }
    else if (e.target.id === 'heatZoomSel') { heatZoom = e.target.value; renderStats(); }
  });

  // ---------- Online-Speicher (Firebase) ----------
  // Der Browser speichert immer zuerst, der Abgleich läuft kurz danach im Hintergrund.
  function cloudTouch() {
    if (!cloud || !cloud.user) return;
    if (!cloud.timer) cloud.timer = setTimeout(function () { cloudSync(false); }, 10000);
  }
  function cloudSync(pull) {
    clearTimeout(cloud.timer); cloud.timer = null;
    if (!cloud.user) return Promise.resolve();
    if (cloud.busy) { cloud.again = cloud.again || (pull ? 2 : 1); if (pull) cloud.again = 2; return cloud.busy; }
    var uid = cloud.user.uid, full = pull && !gameLog;
    cloud.state = 'busy'; renderCloud();
    // gameLog erneut prüfen: Ein inzwischen gestartetes Spiel darf nicht unter der Hand umgebaut werden
    var go = function () { return cloud.sync.run(uid, full, function () { return !gameLog; }); };
    cloud.busy = (navigator.locks ? navigator.locks.request('dart-sync', go) : go()).then(function (r) {
      cloud.state = 'ok';
      if (r.changed) { selected = store.selection(); renderPlayers(); if (!$('stats').classList.contains('hidden')) { if (!store.players().some(function (p) { return p.id === statsPid; })) openStats(null); else renderStats(); } }
    }).catch(function (e) { cloud.state = 'err'; cloud.err = DartCloud.errorText(e); console.warn('Abgleich', e); }).then(function () {
      cloud.busy = null; renderCloud();
      if (cloud.again && cloud.state === 'ok') { var a = cloud.again; cloud.again = 0; return cloudSync(a === 2); }
      cloud.again = 0;
    });
    return cloud.busy;
  }
  function cloudHtml() {
    if (!cloud.ready) return '<p class="hint">' + (cloud.err ? esc(cloud.err) : 'Verbinde…') + '</p>';
    if (!cloud.user) return '<p class="hint">Melde dich mit deinem Google-Konto an, dann bleiben Spieler und Statistiken auch erhalten, wenn du das Handy wechselst oder Browserdaten löschst.</p>' +
      (cloud.err ? '<p class="err" role="alert">' + esc(cloud.err) + '</p>' : '') + '<div class="row"><button class="ghost" data-cl="in">' + ic('up') + 'Mit Google anmelden</button></div>';
    var st = cloud.sync.state(), at = st && st.uid === cloud.user.uid && st.at;
    var line = cloud.state === 'err' ? '<p class="err" role="alert">' + esc(cloud.err) + '</p>' : '<p class="hint" role="status">' + (cloud.state === 'busy' ? 'Wird abgeglichen…' : at ? 'Online gespeichert, zuletzt ' + dLong(at) + '.' : gameLog ? 'Der erste Abgleich folgt nach diesem Spiel.' : '') + '</p>';
    return '<p>Angemeldet als <b class="mail">' + esc(cloud.user.email || 'Google-Konto') + '</b></p>' + line +
      '<div class="row"><button class="ghost" data-cl="sync">' + ic('up') + 'Jetzt abgleichen</button><button class="ghost" data-cl="out">Abmelden</button></div>' +
      '<div class="row"><button class="ghost danger" data-cl="wipe">' + ic('trash') + 'Online-Daten löschen</button></div>' +
      '<p class="hint">Gespeichert werden Spielernamen, Würfe und Ergebnisse, bei Google Firebase. Kamerabilder und das Protokoll bleiben auf dem Gerät, außer du teilst das Protokoll unter „KI-Training“.</p>';
  }
  function renderCloud() {
    if (!cloud.on) return;
    var p = document.querySelector('[data-cloud]');
    if (p) p.innerHTML = cloudHtml();
    renderCfg();
    renderShare(); renderAway();
  }
  // ----- Protokoll online teilen -----
  var share = { busy: null, err: '', timer: null, again: false, left: 0 };
  function leftText() { return share.left ? 'Wird hochgeladen… Noch ' + share.left + (share.left === 1 ? ' Fall' : ' Fälle') + ' mit Bildern.' : 'Wird hochgeladen…'; }
  function renderShare() {
    var p = document.querySelector('[data-logshare]'); if (!p || !cloud.on) return;
    var s = cloud.user && cloud.share.state(); if (s && s.uid !== cloud.user.uid) s = null;
    p.innerHTML = '<h3>Protokoll online teilen</h3>' + (!cloud.user ? '<p class="hint">Dafür musst du angemeldet sein.</p><div class="row"><button class="ghost" data-cfg="daten">Zum Online-Speicher</button></div>'
      : !s ? '<p class="hint">Lädt das Protokoll mit den Bildern der Scheibe und erkannten Sprachbefehlen hoch und hält es aktuell. Lesen kann es jeder, der den Code hat.</p><div class="row"><button class="ghost" data-ls="on">' + ic('up') + 'Teilen einschalten</button></div>'
      : '<p class="hint">Code zum Weitergeben:</p><p><b class="mail" id="shareCode">' + s.code + '</b></p><div class="row"><button class="ghost" data-ls="copy">Code kopieren</button><button class="ghost" data-ls="now"' + (share.busy ? ' disabled' : '') + '>' + ic('up') + 'Jetzt hochladen</button></div>' +
        '<div class="row"><button class="ghost danger" data-ls="off">' + ic('trash') + 'Teilen beenden und online löschen</button></div>' +
        '<p class="hint" role="status" id="shareLeft">' + (share.busy ? leftText() : s.at ? 'Hochgeladen: ' + dLong(s.at) + '. ' + (s.wait ? s.wait + (s.wait === 1 ? ' Fall mit Bildern wartet' : ' Fälle mit Bildern warten') + ' auf WLAN.' : 'Neues folgt automatisch.') : 'Noch nicht hochgeladen.') + '</p>') +
      (share.err ? '<p class="err" role="alert">' + esc(share.err) + '</p>' : '');
  }
  // Auch die am PC geprüften Spitzen online löschen, vorher hier sichern
  function stopShare() {
    var s = cloud.share.state(); if (!s) return Promise.resolve();
    return cloud.reader.tips(s.code).then(function (l) {
      return Promise.all(l.map(function (d) { return Promise.all(d.log.map(function (o) { return log.put(o); })); })).then(function () { return l.map(function (d) { return d.k; }); });
    }).then(function (k) { return cloud.share.stop(k); });
  }
  function shareNow(byHand) {
    clearTimeout(share.timer); share.timer = null;
    var net = navigator.connection, cell = !byHand && !!net && net.type === 'cellular';   // große Bilder nicht über mobile Daten schicken
    if (!cloud.user || !cloud.share.state()) return Promise.resolve();
    if (share.busy) { share.again = true; return share.busy; }
    share.err = '';
    share.busy = cloud.share.run(cloud.user.uid, { ua: navigator.userAgent }, { wait: cell, step: function (n) { share.left = n; var el = $('shareLeft'); if (el) el.textContent = leftText(); } }).catch(function (er) { share.err = DartCloud.errorText(er); }).then(function () {
      share.busy = null; share.left = 0; renderShare(); if (share.again) { share.again = false; if (!share.err) return shareNow(); }
    });
    renderShare(); return share.busy;
  }
  function shareSoon() { if (cloud.user && cloud.share.state() && !share.timer) share.timer = setTimeout(shareNow, 20000); }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-ls]'); if (!b) return;
    var a = b.getAttribute('data-ls');
    if (a === 'on') { cloud.share.start(cloud.user.uid); shareNow(true); }
    else if (a === 'now') shareNow(true);
    else if (a === 'copy') {
      var t = $('shareCode'), sel = function () { getSelection().selectAllChildren(t); b.textContent = 'Markiert, jetzt kopieren'; };
      if (navigator.clipboard) navigator.clipboard.writeText(t.textContent).then(function () { b.textContent = 'Kopiert'; }, sel); else sel();
    }
    else if (a === 'off' && confirm('Teilen beenden und das Protokoll online löschen? Auf diesem Gerät bleibt es erhalten.')) {
      clearTimeout(share.timer); share.timer = null; share.again = false; share.err = '';
      Promise.resolve(share.busy).then(function () { return stopShare(); }).catch(function (er) { share.err = DartCloud.errorText(er); }).then(renderShare);
    }
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-cl]'); if (!b) return;
    var a = b.getAttribute('data-cl');
    cloud.err = '';
    if (a === 'in') cloud.fb.signIn().catch(function (er) { cloud.err = DartCloud.errorText(er); renderCloud(); });
    else if (a === 'sync') cloudSync(true);
    else if (a === 'out') cloudSync(false).then(function () {
      if (cloud.state === 'err' && !confirm('Die letzten Änderungen sind noch nicht online. Trotzdem abmelden? Auf diesem Gerät bleiben sie gespeichert.')) return;
      if (cloud.share.state()) return stopShare().then(function () { return cloud.fb.signOut(); });
      return cloud.fb.signOut();
    }).catch(function (er) { cloud.err = DartCloud.errorText(er); renderCloud(); });
    else if (a === 'wipe' && confirm('Alle Spieler und Spiele aus deinem Online-Speicher löschen und abmelden? Auf diesem Gerät bleiben sie erhalten.')) {
      Promise.resolve(cloud.busy).then(function () { return cloud.share.state() ? stopShare() : null; }).then(function () { return cloud.fb.wipe(); }).then(function () { cloud.sync.reset(); return cloud.fb.signOut(); })
        .catch(function (er) { cloud.state = 'err'; cloud.err = DartCloud.errorText(er); renderCloud(); });
    }
  });
  function startCloud() {
    if (!cloud.on) return;
    renderCloud();
    var s = document.createElement('script'); s.src = 'vendor/firebase.js';
    s.onerror = function () { cloud.err = 'Der Online-Speicher ist gerade nicht erreichbar. Das Handy speichert weiter.'; renderCloud(); };
    s.onload = function () {
      cloud.fb = window.DartFirebase(window.DartFirebaseConfig); cloud.reader = DartCloud.createLogReader(window.DartFirebaseConfig); cloud.sync = DartCloud.createSync(ls, cloud.fb); cloud.share = DartCloud.createLogShare(ls, cloud.fb, function () { return log.all(); }, function (id) { return log.pic(id); });
      cloud.fb.onUser(function (u) {
        var st = cloud.sync.state();
        cloud.ready = true;
        if (u && st && st.uid !== u.uid && !confirm('Auf diesem Gerät liegen Statistiken aus einem anderen Konto. Auch in ' + (u.email || 'dieses Konto') + ' übernehmen?')) { cloud.user = null; cloud.fb.signOut(); return; }
        cloud.user = u; cloud.state = ''; renderCloud(); if (u) { cloudSync(true); shareSoon(); }
      });
    };
    document.head.appendChild(s);
    document.addEventListener('visibilitychange', function () { if (!cloud.user) return; if (document.hidden) { if (cloud.timer) cloudSync(false); } else cloudSync(true); });
    window.addEventListener('online', function () { cloudSync(true); });
  }

  // ---------- Fehlerprotokoll ----------
  // Jeder erkannte Wurf bekommt einen Eintrag; bei Korrekturen kommen die Bilder vorher/nachher dazu.
  function logId() { return Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36); }
  var lamp = '';   // '1', '2' oder 'tag', siehe renderLamp
  function logShot(d, r, curImg, refImg) {
    var e = { id: logId(), ts: Date.now(), kind: d ? 'dart' : 'unsure', found: d ? d.label : null, x: d ? d.x : null, y: d ? d.y : null, nr: turn.darts.length + 1,
      score: r.score == null ? null : +r.score.toFixed(2), margin: r.margin == null ? null : +r.margin.toFixed(2), alt: r.alt ? C.scoreAt(r.alt.x, r.alt.y).label : null,
      lean: r.lean || null, by: r.by, mic: rec ? 1 : undefined, froze: det.froze || undefined, net: r.net == null ? undefined : +r.net.toFixed(2), app: r.was, ms: r.net == null ? undefined : Netz.ms, rings: rings, thr: thr, auto: sens.auto ? 1 : undefined, nose: r.nose == null ? undefined : +r.nose.toFixed(1), light: Math.round(lightNow), lamp: lamp || undefined, art: artNow(), noise: +moveLimit(maskN / tileB / tileB).toFixed(1), angle: Math.round(C.viewAngle(H, vw, vh)), size: [vw, vh], hi: [HW, HH] };
    if (d) d.lid = e.id;
    shots.push({ e: e, cur: curImg, ref: refImg, w: HW, h: HH, cam: camHi(), pts: calPts.map(toHi), tip: r.tip }); if (shots.length > 6) shots.shift();
    log.put(e);
  }
  // Nur der Ausschnitt mit der Scheibe, damit möglichst wenig vom Raum im Bild ist
  function cropShot(s) {
    var W = s.w, Hs = s.h, m = C.dartMask(C.calibrate(s.pts), W, Hs, s.cam), x0 = W, y0 = Hs, x1 = 0, y1 = 0, x, y;
    for (y = 0; y < Hs; y++) for (x = 0; x < W; x++) if (m[y * W + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 <= x0 || y1 <= y0) return null;
    var c = document.createElement('canvas'), g = c.getContext('2d'); c.width = x1 - x0 + 1; c.height = y1 - y0 + 1;
    function jpg(a) { g.putImageData(new ImageData(new Uint8ClampedArray(a), W, Hs), -x0, -y0); return c.toDataURL('image/jpeg', 0.88); }
    return { ref: jpg(s.ref), cur: jpg(s.cur), tips: s.tips ? s.tips.map(function (t) { return [+(t.x - x0).toFixed(1), +(t.y - y0).toFixed(1)]; }) : undefined, tip: s.tip ? [+(s.tip.x - x0).toFixed(1), +(s.tip.y - y0).toFixed(1)] : undefined, cam: { cx: s.cam.cx - x0, cy: s.cam.cy - y0, w: s.cam.w }, pts: s.pts.map(function (p) { return { x: +(p.x - x0).toFixed(2), y: +(p.y - y0).toFixed(2) }; }) };
  }
  function shotOf(id) { return shots.filter(function (s) { return s.e.id === id; })[0]; }
  function saveFix(s, d, by, heard) {
    s.e.fix = { to: d ? d.label : null, by: by, ts: Date.now() }; if (heard) s.e.fix.heard = heard;
    if (!s.e.img && s.e.fix.to !== s.e.found) { try { s.e.img = cropShot(s) || undefined; } catch (err) {} }
    log.put(s.e); shareSoon();
  }
  // Zum Vergleich auch Bilder von einem unkorrigierten Wurf je Runde behalten, mit „Trainingsbilder“ von allen
  function keepGood() {
    var l = shots.filter(function (q) { return q.e.kind === 'dart' && !q.e.fix && !q.e.img && turn.darts.some(function (d) { return d.lid === q.e.id; }); });
    if (!$('trainMode').checked && l.length) l = [l[Math.floor(Math.random() * l.length)]];   // mal der erste, mal der dritte Pfeil
    l.forEach(function (s, i) { setTimeout(function () { if (!s.e.img) { try { s.e.img = cropShot(s) || undefined; } catch (err) {} } log.put(s.e); }, 1200 + 700 * i); });
  }
  function logFix(old, d, by) { var s = old && old.lid && shotOf(old.lid); if (s) saveFix(s, d, by, heardNow); }
  // Wurf von Hand nachgetragen, obwohl die Kamera läuft: Sie hat ihn übersehen oder war unsicher
  // Rückgabe: true, wenn der Pfeil als „unsicher“ schon im Vergleichsbild steckt
  function logMissed(d, by) {
    if (!stream || !dmask || !det.baseline || align.lost) return false;
    var s = shots[shots.length - 1], known = !!s && s.e.kind === 'unsure' && !s.e.fix;
    if (!known) {
      s = { e: { id: logId(), ts: Date.now(), kind: 'missed', found: null, lamp: lamp || undefined, art: artNow(), nr: turn.darts.length + 1, trail: recent(), thr: thr, angle: Math.round(C.viewAngle(H, vw, vh)), size: [vw, vh], hi: [HW, HH] }, cur: grabHi(), ref: det.baseline, w: HW, h: HH, cam: camHi(), pts: calPts.map(toHi) };
      shots.push(s); if (shots.length > 6) shots.shift();
    }
    d.lid = s.e.id; saveFix(s, d, by || (heardNow ? 'Zusatz' : 'Nachgetragen'), heardNow);
    return known;
  }

  // ---------- Korrektur per Sprache ----------
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition, rec = null, heardNow = null, listenTurn = null, listenAgain = 0;
  $('voice').checked = !!SR && ls.getItem('dart.voice') === '1';
  function voiceError(t) { $('voiceErr').textContent = t; $('voiceErr').classList.toggle('hidden', !t); if (t) { $('voice').checked = false; ls.setItem('dart.voice', '0'); } }
  $('voice').onchange = function () {
    voiceError('');
    if (!this.checked) { ls.setItem('dart.voice', '0'); stopListen(); return; }
    if (!SR) { voiceError('Dieser Browser hat keine Spracherkennung. In Chrome auf Android sollte es gehen.'); return; }
    ls.setItem('dart.voice', '1'); listen();   // gleich hier nach dem Mikrofon fragen, nicht erst mitten im Spiel
  };
  function stopListen() { listenAgain = 0; if (rec) { var r = rec; rec = null; try { r.abort(); } catch (e) {} } $('micState').classList.add('hidden'); }
  function listenSoon(any) { if ($('voice').checked && phase === 'game' && (turn.darts.length || any === true)) { listenAgain = 1; listen(); } }
  function listen() {
    if (!SR) return;
    var again = listenAgain; stopListen(); listenAgain = again; listenTurn = turn;
    var r = new SR(); rec = r;
    r.lang = 'de-DE'; r.maxAlternatives = 5; r.interimResults = false; r.continuous = false;
    r.onstart = function () { if (rec === r) $('micState').classList.toggle('hidden', phase !== 'game'); };
    r.onresult = function (ev2) {
      if (rec !== r) return;
      var res = ev2.results[ev2.results.length - 1], texts = [], i;
      for (i = 0; i < res.length; i++) texts.push(res[i].transcript);
      heard(texts);
    };
    r.onerror = function (ev2) {
      if (rec !== r) return;
      if (ev2.error === 'not-allowed' || ev2.error === 'service-not-allowed') { listenAgain = 0; voiceError('Kein Zugriff auf das Mikrofon. Erlaube es in den Einstellungen des Browsers und schalte die Korrektur hier wieder ein.'); note('Spracherkennung aus: kein Zugriff auf das Mikrofon.'); }
      else if (ev2.error === 'network') { listenAgain = 0; note('Spracherkennung braucht eine Internetverbindung.'); }
    };
    // Kam nichts Brauchbares, einmal weiter zuhören
    r.onend = function () { if (rec !== r) return; rec = null; $('micState').classList.add('hidden'); if (listenAgain > 0 && phase === 'game') { listenAgain--; listen(); } };
    try { r.start(); } catch (e) { rec = null; }
  }
  // texts = mögliche Schreibweisen desselben Satzes, die wahrscheinlichste zuerst
  function heard(texts) {
    if (phase !== 'game') return;
    var all = texts.map(function (t) { return { t: t, p: X.parseCorrection(t) }; }), hit = all.filter(function (a) { return a.p && !a.p.key; })[0], key = all.filter(function (a) { return a.p; })[0];
    if (!key) return;   // kein „falsch“: nichts tun und nichts speichern
    if (!hit) {
      log.put({ id: logId(), ts: Date.now(), kind: 'voice', heard: texts });
      note('Verstanden: „' + texts[0] + '“. Sage zum Beispiel ' + (key.p.add ? '„Zusatz 20“.' : '„Falsch, Triple 20“.')); listenAgain = 1; return;
    }
    listenAgain = 0;
    if (hit.p.rescan) {
      if (listenTurn !== turn) return;
      if (!stream) { note('Rescan geht nur mit Kamera.'); return; }
      if (ev().done) { note('Diese Runde ist schon vollständig. Mit „Falsch“ änderst du einen Wurf.'); return; }
      scanVoice = true; startScan(); return;
    }
    if (hit.p.add && listenTurn === turn) {
      if (ev().done) { note('Diese Runde ist schon vollständig. Mit „Falsch“ änderst du einen Wurf.'); return; }
      var nd = C.dart(hit.p.m, hit.p.n);
      hideAlt(); lastTip = null; heardNow = texts; var known = logMissed(nd); heardNow = null; absorb(nd, known);
      addDart(nd, null, 'Zusatz'); drawOverlay(); note('Wurf ' + turn.darts.length + ' nachgetragen: ' + nd.label + '.');
      return;
    }
    if (listenTurn !== turn || !turn.darts.length) { note('Die Runde ist schon vorbei. Tippe auf „Zurück“ und korrigiere dann.'); return; }
    var p = hit.p, i = p.which == null ? turn.darts.length - 1 : p.which;
    if (!turn.darts[i]) { note('Diesen Wurf gibt es in der Runde noch nicht.'); return; }
    var d = p.remove ? null : C.dart(p.m, p.n), was = turn.darts[i].label;
    heardNow = texts; fixDart(i, d, 'Sprache'); heardNow = null;
    note('Wurf ' + (i + 1) + ': ' + was + (d ? ' durch ' + d.label + ' ersetzt.' : ' gelöscht.'));
    say(d ? [{ text: 'Korrigiert.', clip: ['Korrigiert.'] }, String(d.pts)] : { text: 'Gelöscht.', clip: ['Gelöscht.'] });
  }

  // ---------- Ansage ----------
  // Deutsche Stimmen des Geräts. Ohne eigene Wahl zuerst die, die als natürlicher gelten (online / neural)
  var voices = [];
  function loadVoices() {
    if (!('speechSynthesis' in window)) return;
    function rank(v) { return (/natural|neural|premium|enhanced|erweitert/i.test(v.name) ? 4 : 0) + (/google/i.test(v.name) ? 2 : 0) + (v.localService ? 0 : 1); }
    voices = (speechSynthesis.getVoices() || []).filter(function (v) { return /^de/i.test(v.lang); }).sort(function (a, b) { return rank(b) - rank(a); });
    var box = $('voicePick'), want = ls.getItem('dart.sayVoice') || '';
    box.innerHTML = '<option value="">Aufnahme (elevenlabs.io)</option><option value="auto">Gerät, automatisch</option>' + voices.map(function (v) { return '<option value="' + esc(v.voiceURI) + '">' + esc(v.name) + (v.localService ? '' : ' (online)') + '</option>'; }).join('');
    box.value = want === 'auto' || voices.some(function (v) { return v.voiceURI === want; }) ? want : '';
  }
  loadVoices();
  if ('speechSynthesis' in window && speechSynthesis.addEventListener) speechSynthesis.addEventListener('voiceschanged', loadVoices);
  $('voicePick').onchange = function () { ls.setItem('dart.sayVoice', this.value); };
  $('voiceTry').onclick = function () { say(['60', { text: 'Triple! Einmal mit Sahne, bitte.', clip: ['Triple! Einmal mit Sahne, bitte.'], mood: X.mood('triple') }, { text: '26. Solide wie ein Käsebrot.', clip: ['26', 'Solide wie ein Käsebrot.'], mood: X.mood('mittel') }], null, true); };
  // ----- Aufgenommene Stimme: voice/clips.bin enthält alle MP3s hintereinander, clips.json sagt, wo welcher Text liegt -----
  var clip = { map: null, bin: null, ctx: null, buf: {}, src: null }, sayNr = 0;
  Promise.all([fetch('voice/clips.json').then(function (r) { if (!r.ok) throw 0; return r.json(); }), fetch('voice/clips.bin').then(function (r) { if (!r.ok) throw 0; return r.arrayBuffer(); })])
    .then(function (r) { clip.map = r[0]; clip.bin = r[1]; }).catch(function () {});   // ohne Aufnahmen spricht die Gerätestimme
  // Browser erlauben Ton erst nach einem Tippen
  document.addEventListener('click', function () {
    try { if (!clip.ctx) clip.ctx = new (window.AudioContext || window.webkitAudioContext)(); if (clip.ctx.state === 'suspended') clip.ctx.resume(); } catch (e) {}
  }, true);
  // Kommentare zu Birgit spricht eine tiefe Frauenstimme. Deren Clips heißen „b:“ + Text, Zahlen bleiben beim Ansager
  var OWN_VOICE = { Birgit: 'b:' };
  function ownVoice(keys, name) {
    var pre = OWN_VOICE[name];
    return !pre || !keys || !clip.map ? keys : keys.map(function (k) { return clip.map[pre + k] ? pre + k : k; });
  }
  function hasClips(keys) { return !!(clip.bin && clip.ctx && $('voicePick').value === '' && keys && keys.every(function (k) { return Object.prototype.hasOwnProperty.call(clip.map, k); })); }
  function decode(k) {
    var at = clip.map[k];
    return clip.buf[k] ? Promise.resolve(clip.buf[k]) : clip.ctx.decodeAudioData(clip.bin.slice(at[0], at[0] + at[1])).then(function (b) { clip.buf[k] = b; return b; });
  }
  function playClips(keys, nr, done) {
    Promise.all(keys.map(decode)).then(function (bufs) {
      (function next(i) {
        if (nr !== sayNr) return;
        if (i >= bufs.length) { clip.src = null; done(); return; }
        var q = clip.ctx.createBufferSource(); q.buffer = bufs[i]; q.connect(clip.ctx.destination); q.onended = function () { next(i + 1); };
        clip.src = q; q.start();
      })(0);
    }).catch(function () { if (nr === sayNr) done(); });
  }
  function speakText(p, nr, done) {
    if (!('speechSynthesis' in window)) { done(); return; }
    var want = $('voicePick').value, v = voices.filter(function (q) { return q.voiceURI === want; })[0] || voices[0], u = new SpeechSynthesisUtterance(p.text || p);
    u.lang = 'de-DE'; if (v) u.voice = v; if (p.mood) { u.rate = p.mood.r; u.pitch = p.mood.p; }
    u.onend = function () { if (nr === sayNr) done(); };
    say.u = u; speechSynthesis.speak(u);   // Verweis halten, sonst kommt onend manchmal nicht
  }
  function hush() { sayNr++; try { if ('speechSynthesis' in window) speechSynthesis.cancel(); if (clip.src) clip.src.stop(); } catch (e) {} clip.src = null; return sayNr; }
  // parts: Text oder Liste aus Texten und {text, clip, mood}. Zahlen sind selbst ein Clip. then läuft nach dem letzten Teil
  function say(parts, then, force) {
    if (!(soundOn || force)) { if (then) then(); return; }
    var nr = hush(), l = [].concat(parts);
    (function next(i) {
      if (i >= l.length) { if (then) then(); return; }
      var p = l[i], keys = p.clip || [String(p)], go = function () { next(i + 1); };
      try { if (hasClips(keys)) playClips(keys, nr, go); else speakText(p, nr, go); } catch (e) {}
    })(0);
  }
  $('btnSound').onclick = function () { soundOn = !soundOn; if (!soundOn) hush(); this.classList.toggle('muted', !soundOn); this.setAttribute('aria-pressed', soundOn ? 'true' : 'false'); };

  // ---------- Erkennung ----------
  // Bei ruhigem Bild mehrere Kamerabilder mitteln, das drückt das Rauschen bei wenig Licht
  var hiN = 0;
  function addHi() { if (hiN >= 4) return; hiN++; hctx.globalAlpha = 1 / hiN; hctx.drawImage($('video'), roi.x, roi.y, roi.w, roi.h, 0, 0, HW, HH); hctx.globalAlpha = 1; }
  function toHi(p) { return { x: (p.x - roi.x) * HW / roi.w, y: (p.y - roi.y) * HW / roi.w }; }
  function fromHi(p) { return { x: p.x * roi.w / HW + roi.x, y: p.y * roi.w / HW + roi.y }; }
  function camHi() { var c = toHi({ x: vw / 2, y: vh / 2 }); return { cx: c.x, cy: c.y, w: vw * HW / roi.w }; }
  // Ausschnitt festlegen: Scheibe plus der Raum davor, in dem Pfeile stehen können. Kleine Korrekturen am Raster lassen ihn unverändert.
  function setRoi(pts) {
    var Hr = C.calibrate(pts), inv = Hr && C.invert(Hr), pose = inv && C.poseOf(inv, vw, vh); if (!inv) return;
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (var a = 0; a < 360; a += 15) for (var z = 0; z <= 150; z += 75) {
      var b = C.polar(a, z ? 185 : 200), q = z && pose ? pose(b.x, b.y, z) : C.apply(inv, b.x, b.y);
      x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y);
    }
    x0 = Math.max(0, x0 - 12); y0 = Math.max(0, y0 - 12); x1 = Math.min(vw, x1 + 12); y1 = Math.min(vh, y1 + 12);
    if (!(x1 - x0 > 50 && y1 - y0 > 50)) { x0 = y0 = 0; x1 = vw; y1 = vh; }
    if (roi && Math.max(Math.abs(x0 - roi.x), Math.abs(y0 - roi.y), Math.abs(x1 - roi.x - roi.w), Math.abs(y1 - roi.y - roi.h)) < 0.03 * vw) return;
    var k = Math.min(1, 1000 / Math.max(x1 - x0, y1 - y0));
    HW = Math.round((x1 - x0) * k); HH = Math.round((y1 - y0) * k);
    roi = { x: Math.round(x0), y: Math.round(y0), w: HW / k, h: HH / k };
    hi.width = HW; hi.height = HH; hiN = 0;
    // Bilder mit anderem Ausschnitt lassen sich nicht mehr vergleichen
    det.baseline = null; det.empty = null; det.rebase = true;
  }
  function grabHi() { if (!hiN) addHi(); return hctx.getImageData(0, 0, HW, HH).data; }
  function grab() {
    sctx.drawImage($('video'), 0, 0, DW, DH);
    var d = sctx.getImageData(0, 0, DW, DH).data, g = new Uint8Array(DW * DH);
    for (var i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
    return g;
  }
  // Punkte an den Ringkanten im hochaufgelösten Bild ausrichten; null, wenn das nicht sicher klappt
  function sharpen(pts, data) {
    if (!data) { setRoi(pts); if (!roi) return null; hiN = 0; data = grabHi(); }
    var f = C.fineBoard(data, HW, HH, pts.map(toHi));
    return f.ok ? f.points.map(fromHi) : null;
  }
  // ----- Kamera bewegt? -----
  function ptsDet() { return calPts.map(function (p) { return { x: p.x / K, y: p.y / K }; }); }
  function refScore() { try { align.ref = C.boardFit(grabRGBA(), DW, DH, ptsDet()); } catch (e) { align.ref = null; } }
  function saveCal() { try { localStorage.setItem('dart.cal', JSON.stringify({ vw: vw, vh: vh, pts: calPts, zoom: zoomCaps ? +$('zoom').value : null, score: align.ref, up: align.up })); } catch (e) {} }
  function warn(text, bad) { $('camWarnText').textContent = text; $('camWarn').classList.toggle('bad', !!bad); $('camWarn').classList.remove('hidden'); }
  function clearWarn() { $('camWarn').classList.add('hidden'); }
  $('camWarnBtn').onclick = function () { clearWarn(); align.lost = false; enterCal(); };
  function maxMove(a, b) { var m = 0; for (var i = 0; i < a.length; i++) m = Math.max(m, Math.hypot(a[i].x - b[i].x, a[i].y - b[i].y)); return m; }
  // Vergleichsbild und leere Scheibe über einen Wackler retten: später in die neue Lage umrechnen, statt ein Bild
  // zu nehmen, in dem womöglich schon ein ungezählter Pfeil steckt
  function carry() { if (det.baseline && !det.rebase && calPts.length === 4) det.keep = { img: det.baseline, empty: det.empty, w: HW, h: HH, pts: calPts.map(toHi) }; }
  function shifted(gray) {
    var m = align.img ? C.boardShift(align.img, gray, DW, DH) : null;
    if (!m || m.fit <= 0.35 || Math.hypot(m.dx, m.dy) < 1.6) return false;
    adopt(align.img.pts.map(function (p) { return { x: p.x + m.dx, y: p.y + m.dy }; }), align.ref, gray); clearWarn(); return true;
  }
  function adopt(pts, score, gray) {
    carry();
    align.img = C.boardSig(gray, DW, DH, pts);
    calPts = pts.map(function (p) { return { x: p.x * K, y: p.y * K }; });
    applyCal(); align.ref = score; align.bad = 0; align.lost = false; saveCal();
    det.rebase = true; det.changed = false; det.empty = null; hiN = 0; lastTip = null; drawOverlay();
  }
  function onBoardAgain() { align.bad = 0; if (align.lost) { align.lost = false; carry(); det.rebase = true; clearWarn(); setStatus('Bereit – wirf!'); } }
  // Wird im Ruhezustand regelmäßig aufgerufen: Steht die Kamera noch wie beim Einmessen?
  // Zuerst zählt der Bildvergleich, denn Licht und Schatten ändern die Farben, aber nicht die Lage der Drähte.
  function checkAlign(now, gray) {
    if (now < align.next) return;
    align.next = now + 2500;
    var old = ptsDet(), m = align.img ? C.boardShift(align.img, gray, DW, DH) : null;
    if (m && m.fit > 0.35) {
      if (Math.hypot(m.dx, m.dy) < 1.6) { onBoardAgain(); return; }
      if (++align.bad < 2) return;                        // erst bei zwei Messungen hintereinander
      // leicht verrutscht: Raster still mitschieben. Gezählt wird ab der Lage, zu der das gemerkte Bild gehört
      adopt(align.img.pts.map(function (p) { return { x: p.x + m.dx, y: p.y + m.dy }; }), align.ref, gray); clearWarn(); return;
    }
    // Kein gemerktes Bild (Spielstart) oder das Bild sieht ganz anders aus: über die Ringfarben prüfen
    var data = grabRGBA(), s = C.boardFit(data, DW, DH, old);
    if (align.ref == null) align.ref = s;
    if (s >= align.ref * 0.85) { align.img = C.boardSig(gray, DW, DH, old); onBoardAgain(); return; }
    if (++align.bad < 2) return;
    // Umziehen nur, wenn die Scheibe woanders deutlich besser passt als hier
    function better(a) { return a.score >= align.ref * 0.7 && a.score > s * 1.25 && maxMove(a.points, old) > 4; }
    var a = C.alignBoard(data, DW, DH, old), f;
    if (!better(a) && align.up && (f = C.findBoard(data, DW, DH)).ok) a = C.alignBoard(data, DW, DH, f.points);
    if (better(a)) { adopt(a.points, a.score, gray); setStatus('Kamera war bewegt – neu eingemessen'); clearWarn(); return; }
    // Fast keine Passung mehr und auch sonst nirgends eine Scheibe. Hand oder Schatten senken die Passung weniger.
    if (s < align.ref * 0.4) { align.lost = true; setStatus('Scheibe nicht im Bild'); warn('Die Scheibe ist nicht im Bild. Richte die Kamera wieder auf die Scheibe aus, dann geht es von selbst weiter.', true); }
    else if (!align.img) { align.img = C.boardSig(gray, DW, DH, old); align.ref = s; onBoardAgain(); }   // nur anderes Licht als beim Einmessen
  }

  // Ab wie vielen veränderten Kacheln gilt es als Bewegung? Dauerndes leichtes Zittern oder Flackern zählt als Grundrauschen.
  function moveLimit(n) {
    var l = det.noise.slice().sort(function (a, b) { return a - b; });
    return Math.max(2, Math.min(0.06 * n, 1.6 * (l[Math.floor(l.length * 0.4)] || 0)));
  }
  function isMoving(count, n) {
    var m = count > moveLimit(n);
    det.noise.push(count); if (det.noise.length > 40) det.noise.shift();
    return m;
  }

  // Nach Wackler oder Spielerwechsel mit dem geretteten Vergleichsbild weitermachen
  function resume(tl) {
    var k = det.keep, now = grabHi(), fine = sharpen(calPts, now);
    det.rebase = false;
    if (fine && maxMove(fine, calPts) > 0.4) { calPts = fine; applyCal(); saveCal(); drawOverlay(); }
    if (det.rebase) return;   // Ausschnitt hat sich geändert: noch ein ruhiges Bild abwarten
    function move(img) {
      if (k.w === HW && k.h === HH && maxMove(calPts.map(toHi), k.pts) < 0.3) return img;
      det.moved = true; return C.warpImage(img, k.w, k.h, C.calibrate(k.pts), HW, HH, Hhi);
    }
    det.moved = false; det.baseline = move(k.img); det.empty = !k.empty ? null : k.empty === k.img ? det.baseline : move(k.empty);
    det.keep = null; det.still = tl; det.changed = true; det.handN = 0;
    if (det.turnStart) { det.turnStart = false; keepBare(det.empty); }
    // Beim Ziehen wackelt oft das Handy mit: Ist die Scheibe leer, war eine Hand da
    else if (det.empty && det.onBoard) { var l = find(now, det.empty, true); if (l.status === 'none' || l.status === 'shadow' || l.status === 'changed' && l.area < 0.12 * det.full) det.handN = 4; }
    setStatus('Bereit – wirf!');
  }
  // Etwas verdeckt anscheinend die Scheibe. Eine Hand hält nie sekundenlang ganz still: Dann war es nur anderes Licht, und es geht mit einem neuen Vergleichsbild weiter
  function blocked(now, img, tl, text) {
    if (!det.block) det.block = now;
    if (now - det.block < 4000) { det.changed = true; det.hold = now + 900; hiN = 0; if (now - det.block > 800) setStatus(text); return; }
    det.block = 0; det.handN = 0; det.keep = null; det.retry = false;
    log.put({ id: logId(), ts: Date.now(), kind: 'blocked', text: text, nr: turn.darts.length, noise: Math.round(moveLimit(tl.n)) });
    if (!turn.darts.length && !det.onBoard) { det.rebase = true; det.turnStart = true; return; }
    det.baseline = img; det.still = tl; det.free = true;   // die leere Scheibe bleibt gemerkt, damit gezogene Pfeile nicht als Wurf zählen
    setStatus('Bereit – wirf! Fehlt ein Wurf? „Rescan“ tippen.');
  }
  function dim(t) { return lightNow ? Math.max(4, t * Math.min(1, lightNow / 130)) : t; }   // im Dunkeln ändert ein Pfeil weniger
  function tick() {
    if (!stream || phase !== 'game' || !mask || !sctx || $('video').readyState < 2) return;
    var now = performance.now(), v = $('video'), frame;
    // Manche Handys halten das Kamerabild an, wenn das Mikrofon angeht. Dann weiterlaufen lassen oder das Zuhören beenden.
    if (v.paused) v.play().catch(function () {});
    if (v.currentTime !== det.vt) { if (det.vtAt && now - det.vtAt > 1500) { det.changed = true; det.lastMotion = now; hiN = 0; } det.vt = v.currentTime; det.vtAt = now; }
    else if (now - det.vtAt > 1500) {
      if (rec) { stopListen(); det.froze = true; note('Das Mikrofon hat die Kamera angehalten. Zuhören beendet, damit kein Wurf fehlt.'); }
      setStatus('Kamerabild steht. Einen Moment…'); return;
    }
    frame = grab();
    drawMini();
    var tl = C.tiles(frame, mask, DW, DH, tileB);
    if (!det.prev) { det.prev = tl; det.lastMotion = now; det.rebase = true; return; }
    var moving = isMoving(C.tileChange(tl, det.prev, dim(10)), tl.n);
    det.prev = tl;
    if (det.scan) return;
    if (det.want && now > det.want) { det.want = 0; render(); setStatus('Das Bild ist zu unruhig. Handy ruhig halten und noch mal tippen.'); }
    if (moving) {
      det.recheck = 0; det.block = 0; det.lastMotion = now; det.changed = true; hiN = 0;
      // Eine Hand verdeckt mehrere Bilder lang viel mehr Fläche als ein Pfeil
      if (det.still && C.tileChange(tl, det.still, dim(12)) > 0.05 * tl.n) det.handN++;
      // kurze Unruhe nicht anzeigen
      if (++det.moveN > 4) setStatus(handSeen() && det.onBoard ? 'Hand an der Scheibe' : 'Bewegung…');
      return;
    }
    if (det.net) return;
    var still = now - det.lastMotion;
    det.moveN = 0;
    if (still > 250) addHi();
    if (det.want) { if (still > 800) rescan(tl); return; }
    if (det.rebase) {
      if (still > 900 && det.keep) { resume(tl); return; }
      if (still > 900) {
        det.baseline = grabHi(); det.still = tl; det.rebase = false;
        var fine = sharpen(calPts, det.baseline);
        if (fine && maxMove(fine, calPts) > 0.4) { calPts = fine; applyCal(); saveCal(); drawOverlay(); } det.changed = false; det.handN = 0;
        rings = C.ringFit(det.baseline, HW, HH, Hhi) || rings; lightNow = C.boardLight(det.baseline, HW, HH, Hhi);
        if (det.turnStart) { det.empty = det.baseline; det.turnStart = false; if (!sticking() || !bare) keepBare(det.empty); }
        setStatus('Bereit – wirf!');
      } else setStatus('Warte auf ruhiges Bild…');
      return;
    }
    if (still > 1200) checkAlign(now, frame);
    if (align.lost || !dmask || det.rebase) return;
    if (sticking()) { stick(now, tl, still); return; }
    if (det.recheck && now > det.recheck && !ev().done) {
      det.recheck = 0;
      if (find(grabHi(), det.baseline).status === 'shadow') { det.baseline = grabHi(); det.still = tl; setStatus('Bereit – wirf!'); return; }
      det.changed = true;
    }
    // Sicherheitsnetz: Steckt etwas in der Scheibe, das im Bildwechsel untergegangen ist?
    if (!det.changed && still > 1500 && det.still && now > det.look) { det.look = now + 1500; if (C.tileChange(tl, det.still, dim(10)) > moveLimit(tl.n)) { det.changed = true; det.still = tl; } }
    if (!det.changed || still < 650 || now < det.hold) return;
    det.changed = false;
    var now2 = grabHi(), done = ev().done;
    // Wie viel steckt noch in der Scheibe, verglichen mit der leeren Scheibe am Rundenanfang?
    var lvl = det.empty ? find(now2, det.empty, true) : null, left = !lvl ? null : lvl.status === 'changed' ? lvl.area : lvl.status === 'hand' ? det.free ? null : Infinity : 0;
    if (handSeen()) {
      if (left === Infinity) { blocked(now, now2, tl, 'Hand an der Scheibe'); return; }
      if (det.onBoard && autoNext()) {
        var cleared = left !== null ? left < 0.12 * det.full : done && find(now2, det.baseline, true).status === 'changed';
        if (cleared && ev().won && afterLeg(players[cur]).all) { setStatus('Gewonnen!'); return; }
        if (cleared) {
          nextTurn(true);
          if (left === 0 && phase === 'game') det.keep = { img: now2, empty: now2, w: HW, h: HH, pts: calPts.map(toHi) };   // die Scheibe ist jetzt sicher leer
          return;
        }
      }
      // Pfeile gezogen, die noch aus der Runde davor steckten: leere Scheibe neu merken
      if (!turn.darts.length && !det.onBoard) { det.rebase = true; det.turnStart = true; return; }
    }
    if (done) { setStatus(left ? 'Pfeile ziehen, dann geht es weiter' : 'Runde fertig'); return; }
    // Es steckt weniger als vorher: Da wird gerade gezogen, kein neuer Wurf
    if (left !== null && det.full && left < (handSeen() ? 0.95 : 0.7) * det.full) {
      // Ohne Hand im Bild kann es auch ein Wurf sein, der alte Pfeile verdeckt: Das sieht das Netz
      if (!handSeen() && kiOn() && Netz.state === 'bereit') { askNet(now2, tl, function (P, hands) { if (P && P[0] && P[0].v >= 0.7) landed(judged(find(now2, det.baseline), P), now2, tl, null, hands, P); else pulled(now2, tl, left); }); return; }
      pulled(now2, tl, left); return;
    }
    var r = find(now2, det.baseline);
    if ((r.status === 'hand' || r.status === 'unsure') && shifted(frame)) { setStatus('Handy hat gewackelt. Einen Moment…'); return; }
    if (r.status === 'hand') { blocked(now, now2, tl, 'Hand oder großes Objekt im Bild'); return; }
    det.block = 0;
    if (r.status === 'unsure' && !det.retry) { det.retry = true; det.changed = true; det.hold = now + 500; hiN = 0; return; }   // mit frischem Bild noch mal versuchen
    // Zweite Meinung vom gelernten Netz. Solange es rechnet, läuft nur die Bewegungserkennung weiter
    if (kiOn() && Netz.state === 'bereit') { askNet(now2, tl, function (P, hands) { landed(P ? judged(r, P) : r, now2, tl, left, hands, P); }); return; }
    landed(r, now2, tl, left, det.handN, null);
  }
  function askNet(now2, tl, then) {
    var mine = turn, H0 = Hhi, n0 = turn.darts.length, hands = det.handN;
    det.net = true;
    Netz.run(now2, det.baseline, HW, HH, Hhi, Netz.boxOf(dmask, HW, HH), function (P) {
      det.net = false;
      if (turn !== mine || phase !== 'game' || Hhi !== H0 || turn.darts.length !== n0) { det.changed = true; return; }   // inzwischen hat sich etwas geändert
      then(P, hands);
    });
  }
  // Es steckt weniger als vorher
  function pulled(now2, tl, left) {
    var now = performance.now();
    if (!det.block) det.block = now;
    if (now - det.block < 4000) { det.changed = true; det.hold = now + 900; hiN = 0; setStatus('Pfeile werden gezogen'); return; }
    det.block = 0; det.handN = 0; det.full = left; det.baseline = now2; det.still = tl; setStatus('Bereit – wirf!');   // es bleibt dabei: ab hier neu vergleichen
  }
  // Das Bild ist ausgewertet: zählen, nachfragen oder nichts tun. hands: so viele Bilder mit Hand gab es schon vor der Auswertung
  function landed(r, now2, tl, left, hands, P) {
    var now = performance.now();
    det.retry = false;
    var skip = det.skip; det.skip = null;
    if ((r.status === 'none' || r.status === 'shadow') && (det.moved || r.light)) { det.moved = false; det.baseline = now2; det.still = tl; }
    if (r.status === 'shadow') { det.recheck = now + 1500; setStatus('Nur ein Schatten – bereit'); return; }
    if (r.status === 'none') { setStatus('Bereit – wirf!'); return; }
    // Fund genau dort, wo schon ein gezählter Pfeil steckte: Ist die Scheibe leer, wurde er gezogen und nicht neu geworfen
    if (r.status === 'dart' && det.empty && nearCounted(seen(r))) {
      var gone = find(now2, det.empty).status;
      if (gone === 'none' || gone === 'shadow') {
        if (autoNext()) nextTurn(true); else { det.baseline = now2; det.still = tl; setStatus('Pfeile gezogen'); }
        return;
      }
    }
    var before = det.baseline;
    det.baseline = now2; det.still = tl; det.handN = Math.max(0, det.handN - hands); det.onBoard = true; det.full = left || det.full; det.moved = false;
    // Diesen Pfeil hast du schon von Hand eingetragen
    if (skip && now < skip.until && (r.status === 'unsure' || nearField(seen(r), skip.d))) { setStatus('Bereit – wirf!'); return; }
    if (r.status === 'unsure') {
      logShot(null, r, now2, before); setStatus('Nicht sicher erkannt. „Rescan“ tippen oder den Wurf eintragen.');
      if (r.tip && (r.ask == null ? r.score > 4 : r.ask)) askNew(seen(r));
      listenSoon(true); return;
    }
    var tipV = fromHi(r.tip), vx = tipV.x, vy = tipV.y, d = seen(r);
    lastTip = { x: vx, y: vy, label: d.label };
    logShot(d, r, now2, before);
    hideAlt(); addDart(d); drawOverlay();
    det.hold = performance.now() + 1500; hiN = 0;   // kurze Pause, damit derselbe Pfeil nicht gleich noch mal gezählt wird. Ein Wurf in der Pause wird danach erkannt
    if (r.alt && r.margin < 1) { var ad = dartAt(r.alt); showAlt(ad, turn.darts.length - 1); }
    // Zwei Würfe kurz hintereinander sind selten, meist ist es ein Schatten oder der Schaft: nur anbieten, nie selbst zählen
    var r2 = P || ev().done || !d.pos || r.light ? null : C.secondDart(now2, r.ref || C.settle(now2, before, HW, HH, Hhi), dmask, HW, HH, { thr: thr, H: Hhi, cam: camHi(), rings: rings }, d.pos, r.area);
    if (P && P[1] && P[1].v >= 0.6 && !ev().done) askNew(seen({ tip: C.apply(C.invert(Hhi), P[1].x, P[1].y) }), 'Noch ein Pfeil?');
    if (r2 && r2.nose >= 3) {
      var dd = seen(r2);
      log.put({ id: logId(), ts: Date.now(), kind: 'second', found: dd.label, nr: turn.darts.length + 1, nose: +r2.nose.toFixed(1) });
      if ($('miniAlt').classList.contains('hidden')) askNew(dd, 'Noch ein Pfeil?');
    }
    setStatus('Falsch? Oben auf den Wurf tippen.');
  }
  // r.was: was die bisherige Erkennung allein gesagt hätte, fürs Protokoll
  function judged(r, P) { var q = Netz.judge(r, P, Hhi); q.was = r.status === 'dart' ? seen(r).label : r.status; if (q.status === 'dart' && !q.lean) q.lean = lastLean; else if (q.lean) lastLean = q.lean; return q; }
  var lastLean = [0, 0];
  // Alle Pfeile auf einmal suchen: mit dem Netz, sonst wie bisher einen nach dem anderen. each(Fund) nach jedem, end(Funde, letzter Versuch) am Schluss
  function scanAll(img, ref, known, room, ok, each, end) {
    var found = [], next = null;
    function step() {
      if (!ok()) return;
      if (!next) next = C.dartScanner(img, ref, dmask, HW, HH, { thr: thr, H: Hhi, cam: camHi(), rings: rings }, known);
      var f = found.length < room ? next() : null;
      if (f) { found.push(f); each(found.length); setTimeout(step, 30); return; }
      end(found, next.last);
    }
    if (!kiOn() || Netz.state !== 'bereit') { setTimeout(step, 30); return; }
    setTimeout(function () {
      if (!ok()) return;
      Netz.run(img, ref, HW, HH, Hhi, Netz.boxOf(dmask, HW, HH), function (P) {
        if (!ok()) return;
        if (!P) { step(); return; }
        var inv = C.invert(Hhi);
        end(Netz.many(P, known).slice(0, room).map(function (p) { return { x: p.x, y: p.y, lean: lastLean, r: { status: 'dart', tip: C.apply(inv, p.x, p.y), lean: lastLean, net: p.v, margin: p.v < 0.5 ? 0.5 : 2 } }; }), null);
      });
    }, 30);
  }
  function nearCounted(d) { return !!d.pos && turn.darts.some(function (q) { return q.pos && Math.hypot(q.pos.x - d.pos.x, q.pos.y - d.pos.y) < 14; }); }
  function dartAt(b) { b = C.fixRing(rings, b); var d = C.scoreAt(b.x, b.y); d.x = Math.round(b.x); d.y = Math.round(b.y); return d; }
  // Wurf aus einem Fund; pos ist die Lage im Bild, damit ein Rescan denselben Pfeil wiedererkennt
  function seen(r) { var b = C.apply(Hhi, r.tip.x, r.tip.y), d = dartAt(b); if (r.lean) d.pos = { x: b.x, y: b.y, lean: r.lean }; return d; }

  // ----- Rescan: Scheibe noch mal ansehen und fehlende Pfeile nachtragen -----
  // bare ist das letzte Bild, das sicher die leere Scheibe zeigt. Es gilt über Runden und Spiele hinweg,
  // denn am Rundenanfang können noch Pfeile stecken.
  function fitBare() {
    if (!bare) return null;
    var pts = calPts.map(toHi);
    if (bare.w === HW && bare.h === HH && maxMove(pts, bare.pts) < 1.5) return bare.img;
    return C.warpImage(bare.img, bare.w, bare.h, C.calibrate(bare.pts), HW, HH, Hhi);
  }
  function keepBare(img) {
    var old = fitBare();
    if (old && C.emptier(old, img, HW, HH, Hhi) > 0) return;   // im neuen Bild stecken noch Pfeile
    bare = { img: img, w: HW, h: HH, pts: calPts.map(toHi) };
  }
  // ---------- KI-Training, Teil 3: drei Pfeile stecken, die App macht das Foto ----------
  function sticking() { return cfg.mode === 'train' && !!match && !match.fin && !!players[cur] && !!players[cur].st && M.part(players[cur].st) === 3; }
  function trainCall(first) {
    var s = players[cur].st, p = M.part(s), fresh = s.r === 0 || M.part({ r: s.r - 1 }) !== p, t = M.targets(s), say1 = [];
    if (p === 1) { if (fresh) say1.push({ text: 'Teil 1. Wirf wie in einem normalen Spiel.' }); }
    else if (p === 2) say1.push({ text: (fresh ? 'Teil 2. Wirf jetzt auf die angesagten Felder. ' : '') + t[0].say });
    else if (p === 3) say1.push({ text: (fresh ? 'Teil 3. Zieh alle Pfeile und steck sie an diese Stellen: ' : first ? '' : 'Foto gemacht. Steck um: ') + t.map(function (q) { return q.say; }).join(', ') });
    if (fresh && p === 2) note('Ab jetzt auf die angezeigten Felder werfen. Daneben ist nicht schlimm.');
    if (fresh && p === 3) note('Steck drei Pfeile an die Stellen 1 bis 3. Ist die Hand weg, macht die App das Foto von selbst.');
    if (say1.length) say(say1);
  }
  function stick(now, tl, still) {
    if (!det.changed && det.still && now > det.look) { det.look = now + 1200; if (C.tileChange(tl, det.still, dim(10)) > moveLimit(tl.n)) det.changed = true; }
    // Stecken zwei sicher und ändert sich lange nichts, reicht das: Die fehlende Spitze wird am PC gesetzt
    if (!det.changed && det.near && still > 7000 && det.near.n > 1) { var q = det.near; det.near = null; snapStick(q.img, q.ref, q.hit, tl); return; }
    if (!det.changed || still < 900 || now < det.hold) return;
    det.changed = false; det.still = tl; det.near = null;
    var force = det.force, img = grabHi(), ref = fitBare(), goals = M.targets(players[cur].st), mine = turn, found = [];
    if (!ref) { det.rebase = true; det.turnStart = true; return; }
    ref = C.settle(img, ref, HW, HH, Hhi);
    if (!force && C.emptier(img, ref, HW, HH, Hhi) > 0) { setStatus('Steck die drei Pfeile'); return; }
    det.scan = true; setStatus('Schaue hin…');
    scanAll(img, ref, [], 3, function () { return turn === mine && det.scan && phase === 'game'; }, function () {}, function (all) {
      found = all; det.scan = false;
      // Was noch an der Stelle vom letzten Foto steckt, wurde nicht umgesteckt
      var neu = found.filter(function (a) { return !(det.stuck || []).some(function (b) { return Math.hypot(a.x - b.x, a.y - b.y) < 12; }); });
      var hit = C.pairUp(goals, neu), good = hit.map(function (h, i) { return h && Math.hypot(h.x - goals[i].x, h.y - goals[i].y) < 35 ? h : null; }), n = good.filter(Boolean).length;
      if (force || n === 3) { det.force = false; snapStick(img, ref, good, tl); return; }   // Funde weit weg von den Zielen sind meist Schatten oder eine Hand
      det.near = { n: n, img: img, ref: ref, hit: good };
      setStatus(n + ' von 3 erkannt. Stecken alle? „Foto machen“ tippen.');
    });
  }
  function snapStick(img, ref, hit, tl) {
    var goals = M.targets(players[cur].st), inv = C.invert(Hhi), e = { id: logId(), ts: Date.now(), kind: 'steck', goals: goals.map(function (g) { return g.t; }), found: hit.map(function (h) { return h ? seen(h.r).label : null; }),
      rings: rings, thr: thr, light: Math.round(lightNow), lamp: lamp || undefined, art: artNow(), angle: Math.round(C.viewAngle(H, vw, vh)), size: [vw, vh], hi: [HW, HH] };
    try { e.img = cropShot({ cur: img, ref: ref, w: HW, h: HH, cam: camHi(), pts: calPts.map(toHi), tips: hit.map(function (h, i) { return h ? h.r.tip : C.apply(inv, goals[i].x, goals[i].y); }) }) || undefined; } catch (err) {}
    if (!e.img) { setStatus('Das Foto hat nicht geklappt. Bitte noch mal tippen.'); return; }
    log.put(e);
    det.stuck = hit.map(function (h, i) { return { x: (h || goals[i]).x, y: (h || goals[i]).y }; }); det.near = null; det.still = tl;
    turn.darts = goals.map(function (g, i) { return hit[i] ? seen(hit[i].r) : C.dart(g.m, g.n); });
    nextTurn(true);
  }
  $('btnScan').onclick = function () { scanVoice = false; startScan(); };
  function startScan() {
    if (sticking()) { det.changed = true; det.look = 0; return; }
    if (!stream || ev().done || det.want || det.scan) return;
    if (align.lost || !dmask) { setStatus('Die Scheibe ist nicht im Bild.'); return; }
    det.want = performance.now() + 8000; $('btnScan').disabled = true; hideAlt(); stopListen(); setStatus('Schaue noch mal hin…');
  }
  // Ein gesprochenes „Rescan“ endet ohne Fund: gleich wieder zuhören, damit „Zusatz 20“ geht
  var scanVoice = false;
  function rescan(tl) {
    var now = grabHi(), mine = turn, refs = [det.empty, fitBare()].filter(Boolean).map(function (r) { return C.settle(now, r, HW, HH, Hhi); });
    det.want = 0;
    function stop(text) { det.scan = false; render(); setStatus(text); if (scanVoice) { scanVoice = false; listenSoon(true); } }
    if (!refs.length) { stop('Die leere Scheibe fehlt zum Vergleich. Pfeile bitte über „Wurf“ eintragen.'); return; }
    var ref = refs.length > 1 && C.emptier(refs[1], refs[0], HW, HH, Hhi) > 0 ? refs[1] : refs[0];
    if (C.emptier(now, ref, HW, HH, Hhi) > 0) { stop('In der Scheibe steckt kein Pfeil.'); return; }
    det.scan = true;
    var known = turn.darts.filter(function (d) { return d.pos; }), blind = turn.darts.filter(function (d) { return !d.pos; });
    var room = 3 - known.length, found = [];
    function finish(all, last) {
      found = all;
      var list = found.map(function (f) { f.r.by = 'Rescan'; return { d: seen(f.r), r: f.r }; });
      // Von Hand eingetragene Würfe haben keine Lage: dem passenden Fund zuordnen, damit keiner doppelt zählt
      blind.forEach(function (b) {
        if (!list.length) return;
        var c = b.n === 25 ? { x: 0, y: 0 } : C.polar(18 * C.SECTORS.indexOf(b.n), b.m === 3 ? 103 : b.m === 2 ? 166 : 130), bi = 0, bv = 1e9;
        list.forEach(function (q, i) { var v = q.d.label === b.label ? -1 : b.m ? Math.hypot(q.d.x - c.x, q.d.y - c.y) : Math.abs(190 - Math.hypot(q.d.x, q.d.y)); if (v < bv) { bv = v; bi = i; } });
        b.pos = list.splice(bi, 1)[0].d.pos;
      });
      var lvl = find(now, ref, true);
      det.scan = false; det.keep = null; det.baseline = now; det.empty = ref; det.still = tl; det.rebase = false; det.turnStart = false; det.changed = false; det.handN = 0;
      if (lvl.status === 'changed') { det.onBoard = true; det.full = lvl.area; }
      if (!list.length) {
        if (last && last.status === 'unsure') { last.by = 'Rescan'; logShot(null, last, now, ref); }
        stop(last && last.status === 'hand' ? 'Etwas verdeckt die Scheibe. Bitte noch mal tippen.' : (turn.darts.length ? 'Kein weiterer' : 'Kein') + ' Pfeil gefunden. Fehlt einer? Über „Wurf“ eintragen.'); return;
      }
      scanVoice = false;
      var pts = [], shaky = null, n = 0;
      for (var i = 0; i < list.length && !ev().done; i++) {
        var q = list[i], end;
        logShot(q.d, q.r, now, ref);
        if (q.r.alt && q.r.margin < 1 && (!shaky || q.r.margin < shaky.m)) shaky = { m: q.r.margin, d: dartAt(q.r.alt), i: turn.darts.length };
        turn.darts.push(q.d); end = ev().done; turn.darts.pop(); n++;
        if (i === list.length - 1 || end) { var tv = fromHi(q.r.tip); lastTip = { x: tv.x, y: tv.y, label: q.d.label }; addDart(q.d, pts); }
        else { turn.darts.push(q.d); pts.push(q.d.pts); }
      }
      drawOverlay();
      if (shaky && turn.darts[shaky.i]) showAlt(shaky.d, shaky.i);
      setStatus((n === 1 ? '1 Pfeil' : n + ' Pfeile') + ' nachgetragen. Falsch? Oben antippen.');
    }
    scanAll(now, ref, known.map(function (d) { return d.pos; }), room, function () { return turn === mine && det.scan && phase === 'game'; }, function (n) { setStatus('Schaue noch mal hin… ' + n + ' gefunden'); }, finish);
  }
  function find(a, b, quick) {
    function run(ref, t) { return C.findDart(a, ref, dmask, HW, HH, { thr: t, H: Hhi, cam: camHi(), rings: rings, quick: !!quick }); }
    var r = run(b, thr); if (quick || r.status === 'dart' || r.status === 'none') return r;
    // Zweifel: Bilder genau übereinanderlegen, dann notfalls empfindlicher hinsehen. Es zählt nur ein sicher wiedererkannter Pfeil.
    var ref = C.settle(a, b, HW, HH, Hhi), q = ref === b ? r : run(ref, thr); q.ref = ref;
    if (q !== r && (q.status === 'dart' && q.nose >= 3.5 || q.status === 'none' || q.status === 'shadow' && r.status !== 'dart')) { if (q.status !== 'dart') q.light = true; r = q; }
    if (sens.auto && (r.status === 'unsure' || r.status === 'shadow')) { q = run(ref, 20); if (q.status === 'dart' && q.nose >= 3.5) { r = q; r.ref = ref; } }
    return r;
  }
  function handSeen() { return det.handN >= 4; }
  function kiOn() { return $('kiMode').checked; }
  try { $('kiMode').checked = localStorage.getItem('dart.ki') !== '0'; } catch (e) {}
  $('kiMode').onchange = function () { try { localStorage.setItem('dart.ki', this.checked ? '1' : '0'); } catch (e) {} if (this.checked && stream) Netz.start(); };
  function autoNext() { return $('autoNext').checked; }
  try { $('autoNext').checked = localStorage.getItem('dart.auto') !== '0'; } catch (e) {}
  try { $('trainMode').checked = localStorage.getItem('dart.train') === '1'; } catch (e) {}
  $('trainMode').onchange = function () { try { localStorage.setItem('dart.train', this.checked ? '1' : '0'); } catch (e) {} renderLamp(); };
  // Licht an der Scheibe, nur für die Trainingsbilder
  function renderLamp() {
    $('lampRow').classList.toggle('hidden', !$('trainMode').checked); lamp = $('trainMode').checked ? lampPick : '';
    [].forEach.call($('lampSeg').children, function (b) { var on = b.getAttribute('data-lamp') === lampPick; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    [].forEach.call($('artSeg').children, function (b) { var on = b.getAttribute('data-art') === artPick; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  }
  var lampPick = ''; try { lampPick = localStorage.getItem('dart.lamp') || ''; } catch (e) {}
  // Welche Pfeile: nur eindeutig, wenn einer allein spielt
  var artPick = 'ich'; try { artPick = localStorage.getItem('dart.art') || 'ich'; } catch (e) {}
  function artNow() { return $('trainMode').checked && players.length === 1 ? artPick : undefined; }
  $('artSeg').onclick = function (ev) { var b = ev.target.closest('[data-art]'); if (!b) return; artPick = b.getAttribute('data-art'); try { localStorage.setItem('dart.art', artPick); } catch (e) {} renderLamp(); };
  $('lampSeg').onclick = function (ev) { var b = ev.target.closest('[data-lamp]'); if (!b) return; lampPick = b.getAttribute('data-lamp'); try { localStorage.setItem('dart.lamp', lampPick); } catch (e) {} renderLamp(); };
  renderLamp();
  $('autoNext').onchange = function () { try { localStorage.setItem('dart.auto', this.checked ? '1' : '0'); } catch (e) {} };
  setInterval(tick, 110);

  show('setup');
  autoVer();
  // Einmal je Version vermerken, damit im Protokoll steht, was auf dem Handy läuft
  try { if (localStorage.getItem('dart.ver') !== String(VER)) { localStorage.setItem('dart.ver', VER); log.put({ id: logId(), ts: Date.now(), kind: 'version' }); setTimeout(shareSoon, 5000); } } catch (e) {}
  // Zum Testen von außen
  startCloud();
  renderVer(); $('cloudSec').classList.toggle('hidden', !cloud.on);
  // Nach dem Neuladen dort weitermachen, wo man war
  (function () { var q = here(); if (q.t) window.history.replaceState(q = { v: q.v, p: q.p, d: q.d }, ''); if (q.v !== 'play') apply(q.v, q.p); if (q.v === 'stats') { var pg = page; page = ''; openStats(null); if (pg) { page = pg; renderStats(); } } })();
  window.__dart = { cloud: cloud, setZoom: setZoom, get state() { return { phase: phase, players: players, turn: turn, calPts: calPts, H: H }; } };
})();
