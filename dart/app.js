(function () {
  'use strict';
  var C = window.DartCore, SD = window.DartStats;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  // ---------- Zustand ----------
  var stream = null, vw = 0, vh = 0, DW = 640, DH = 360, K = 1;
  var small = document.createElement('canvas'), sctx = null;
  var calPts = [], H = null, Hinv = null, mask = null;
  var phase = 'setup';                     // setup | cal | game
  var cfg = { start: 501, dbl: true };
  var players = [], cur = 0, turn = { start: 501, darts: [] }, history = [];
  var soundOn = true, lastTip = null, thr = 35;
  var det = { prev: null, baseline: null, lastMotion: 0, changed: false, rebase: true };
  var cs0 = getComputedStyle(document.documentElement);
  function cv(n, d) { return (cs0.getPropertyValue(n) || d).trim() || d; }
  var COL = { green: cv('--green', '#2fbf71'), gold: cv('--gold', '#e8b94a'), red: cv('--red', '#e5484d') };
  var NUMFONT = '800 %spx "Big Shoulders Display", system-ui, sans-serif';
  var align = { ref: null, bad: 0, next: 0, lost: false, up: false };
  var dragIdx = -1, autoTry = false, autoStable = null, rotSteps = 0, calAuto = false;
  var padCb = null, padMult = 1, track = null, zoomCaps = null, zoomTimer = null;

  // ---------- Speicher & Spieler ----------
  var mem = {}, ls = { getItem: function (k) { return k in mem ? mem[k] : null; }, setItem: function (k, v) { mem[k] = String(v); } };
  try { window.localStorage.setItem('dart.t', '1'); window.localStorage.removeItem('dart.t'); ls = window.localStorage; } catch (e) {}
  var store = DartStats.createStore(ls), selected = store.selection(), gameLog = null;
  var statsPid = null, heatRange = 0, heatDots = true;
  // Beim allerersten Start die Spieler und Summen aus der alten App übernehmen (einmalig; später über „Daten“ erneut möglich)
  if (window.DartLegacySeed && !ls.getItem('dart.seeded')) { store.importLegacy(window.DartLegacySeed); ls.setItem('dart.seeded', '1'); }

  // ---------- Setup ----------
  function renderPlayers() {
    var list = store.players();
    selected = selected.filter(function (id) { return list.some(function (p) { return p.id === id; }); });
    $('plist').innerHTML = list.length ? list.map(function (p) {
      var i = selected.indexOf(p.id);
      return '<button class="pchip' + (i >= 0 ? ' on' : '') + '" data-id="' + p.id + '">' + (i >= 0 ? '<b>' + (i + 1) + '</b>' : '') + esc(p.name) + '</button>';
    }).join('') : '<p class="hint">Noch keine Spieler. Namen eingeben und „Hinzufügen“ tippen. Spieler und Statistiken bleiben auf diesem Handy gespeichert.</p>';
  }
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
  $('startSeg').onclick = function (e) {
    var b = e.target.closest('button'); if (!b) return;
    $('startScore').value = b.getAttribute('data-v');
    [].forEach.call($('startSeg').children, function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
  };
  function needPlayers() {
    if (!selected.length) {
      $('camError').textContent = 'Bitte mindestens einen Spieler auswählen oder hinzufügen.';
      $('camError').classList.remove('hidden'); return false;
    }
    return true;
  }
  $('sens').oninput = function () { thr = +this.value; };
  renderPlayers();

  function show(p) {
    phase = p;
    var mainEl = document.querySelector('main'); if (mainEl) mainEl.scrollTop = 0;
    $('setup').classList.toggle('hidden', p !== 'setup');
    $('cal').classList.toggle('hidden', p !== 'cal');
    $('game').classList.toggle('hidden', p !== 'game');
    $('camwrap').classList.toggle('hidden', !stream || p === 'setup');
    $('zoomRow').classList.toggle('hidden', !zoomCaps || p === 'setup');
    document.body.classList.toggle('nocam', !stream || p === 'setup');
    $('btnNew').classList.toggle('hidden', p === 'setup');
    if (p === 'setup') renderPlayers();
    $('btnRecal').classList.toggle('hidden', !(p === 'game' && stream));
    drawOverlay();
  }

  function setStatus(t) { $('status').textContent = t; }

  // ---------- Kamera ----------
  async function startCamera() {
    if (stream) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('Kamera-Zugriff braucht https (oder localhost).');
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false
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

  $('goCam').onclick = async function () {
    $('camError').classList.add('hidden');
    if (!needPlayers()) return;
    try {
      await startCamera();
    } catch (e) {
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
  };
  $('goManual').onclick = function () { $('camError').classList.add('hidden'); if (needPlayers()) startGame(); };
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
  function enterCal() {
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
    calPts = pts; autoTry = false; calAuto = true; updateCalUi();
  }
  setInterval(function () { if (phase === 'cal' && autoTry && calPts.length === 0) runAuto(false); }, 900);
  $('calAuto').onclick = function () { rotSteps = 0; runAuto(true); autoTry = calPts.length === 0; };
  $('calRot').onclick = function () { rotSteps = (rotSteps + 1) % 10; calPts = []; runAuto(true); };
  function applyCal() {
    H = calPts.length === 4 ? C.calibrate(calPts) : null;
    Hinv = H ? C.invert(H) : null;
    mask = null;
    if (H) mask = C.buildMask(H, DW, DH, K, 200);
  }
  function updateCalUi() {
    var n = calPts.length;
    $('calText').innerHTML = n < 4
      ? 'Punkt <b>' + (n + 1) + ' von 4</b>: Draht zwischen <b>' + C.CAL_NAMES[n] + '</b>'
      : (calAuto ? 'Scheibe erkannt. Liegt das Raster genau auf der Scheibe und steht die <b>20 oben</b>? Dann <b>Fertig</b>. Sonst „Drehen“ oder Punkte verschieben.'
                 : 'Passt das Raster auf die Scheibe? Sonst Punkte verschieben.');
    $('calDone').disabled = n < 4;
    if (n === 4) { H = C.calibrate(calPts); Hinv = H ? C.invert(H) : null; }
    drawOverlay();
  }
  $('calReset').onclick = function () { calPts = []; H = null; Hinv = null; calAuto = false; autoTry = false; updateCalUi(); };
  $('calDone').onclick = function () {
    applyCal();
    align.up = calAuto && rotSteps === 0; refScore();
    try { localStorage.setItem('dart.cal', JSON.stringify({ vw: vw, vh: vh, pts: calPts, zoom: zoomCaps ? +$('zoom').value : null, score: align.ref, up: calAuto && rotSteps === 0 })); } catch (e) {}
    startGame();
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
      c.lineWidth = lw; c.strokeStyle = COL.green + 'e0';
      [C.R.bullInner, C.R.bullOuter, C.R.tripleIn, C.R.tripleOut, C.R.doubleIn, C.R.doubleOut].forEach(function (r) {
        c.beginPath();
        for (var i = 0; i <= 96; i++) {
          var p = C.polar(i * 360 / 96, r), q = C.apply(Hinv, p.x, p.y);
          if (i) c.lineTo(q.x, q.y); else c.moveTo(q.x, q.y);
        }
        c.stroke();
      });
      c.strokeStyle = COL.green + '70';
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
  function startGame() {
    cfg.start = +$('startScore').value; cfg.dbl = $('doubleOut').checked;
    var all = store.players();
    players = selected.map(function (id) { return all.filter(function (p) { return p.id === id; })[0]; })
      .filter(Boolean).map(function (pp) { return { id: pp.id, name: pp.name, rem: cfg.start, darts: 0, pts: 0 }; });
    if (!players.length) { show('setup'); return; }
    gameLog = { id: store.newGameId(), ts: Date.now(), start: cfg.start, dbl: cfg.dbl, pl: players.map(function (p) { return p.id; }), turns: [], done: false, w: null };
    align.bad = 0; align.lost = false; align.next = 0; clearWarn();
    cur = 0; history = []; lastTip = null; lastBig = { id: null, val: null }; lastDarts = 0;
    turn = { start: cfg.start, darts: [] };
    det.rebase = true; det.prev = null; det.changed = false;
    show('game'); render();
    setStatus(stream ? 'Warte auf ruhiges Bild…' : '');
    say('Spiel startet. ' + players[0].name + ' beginnt.');
  }
  function turnRecord(p, t, bust) {
    return { p: p.id, s: t.start, d: t.darts.map(function (d) { return [d.m, d.n, d.x == null ? null : d.x, d.y == null ? null : d.y]; }), b: bust ? 1 : 0 };
  }
  function saveGame() {
    if (!gameLog) return;
    if (gameLog.turns.length) store.upsertGame(gameLog); else store.removeGame(gameLog.id);
  }
  $('btnNew').onclick = function () {
    if (phase === 'game') {
      if (!confirm('Spiel abbrechen? Bisherige Würfe bleiben in der Statistik.')) return;
      if (gameLog && turn.darts.length) { gameLog.turns.push(turnRecord(players[cur], turn, ev().bust)); }
      saveGame(); gameLog = null;
    }
    show('setup');
  };

  function ev() { return C.evaluateTurn(turn.start, turn.darts, cfg.dbl); }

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
    var e = ev(), p = players[cur], prev = lastBig;
    var others = players.map(function (pl, i) {
      return i === cur ? '' : '<div class="mini"><span class="mn">' + esc(pl.name) + '</span><b>' + pl.rem + '</b><span class="ma">Ø ' + avgOf(pl) + '</span></div>';
    }).join('');
    var sub = e.done ? '<span class="cta">Pfeile ziehen, dann „Weiter“</span>' : 'Wurf ' + (turn.darts.length + 1) + ' von 3';
    if (!e.done && cfg.dbl && SD.isDoubleChance(e.rem)) sub += '<b class="fin">Finish ' + (e.rem === 50 ? 'Bull' : 'D' + e.rem / 2) + '</b>';
    var tsum = !turn.darts.length ? '' : e.bust ? '<span class="tsum bust">Überworfen</span>' : '<span class="tsum">−' + (turn.start - e.rem) + '</span>';
    $('board').innerHTML = '<div class="hero"><div class="hero-top"><span class="pname">' + esc(p.name) + '</span><span class="avg">Ø ' + avgOf(p) + '</span></div>' +
      '<div class="bigrow"><div class="bignum" id="bigRem">' + e.rem + '</div>' + tsum + '</div><div class="hero-sub">' + sub + '</div></div>' +
      (others ? '<div class="others">' + others + '</div>' : '');
    if (prev.id === p.id && prev.val != null && prev.val !== e.rem) tween($('bigRem'), prev.val, e.rem);
    if (prev.id !== p.id || prev.val !== e.rem) $('sr').textContent = p.name + ', Rest ' + e.rem;
    lastBig = { id: p.id, val: e.rem };

    var chips = '', added = turn.darts.length > lastDarts ? turn.darts.length - 1 : -1;
    for (var i = 0; i < 3; i++) {
      var d = turn.darts[i];
      chips += d ? '<div class="slot ' + slotClass(d) + (i === added ? ' pop' : '') + '" data-i="' + i + '" role="button" tabindex="0" aria-label="Wurf ' + (i + 1) + ': ' + d.label + ', korrigieren">' + d.label + '<small>' + d.pts + ' Punkte</small></div>'
                : '<div class="slot empty">' + (i + 1) + '</div>';
    }
    lastDarts = turn.darts.length;
    $('chips').innerHTML = chips;
    var m = $('turnMsg');
    m.className = 'turnmsg hidden';
    if (e.done) {
      if (e.won) { m.classList.remove('hidden'); m.classList.add('win'); m.textContent = p.name + ' gewinnt. Finish mit ' + turn.start + ' Punkten.'; }
      else if (e.bust) { m.classList.remove('hidden'); m.classList.add('bust'); m.textContent = 'Überworfen: Diese Runde zählt nicht, der Rest bleibt bei ' + turn.start + '.'; }
    }
    $('nextLabel').textContent = e.won ? 'Neues Spiel' : 'Weiter';
    $('btnAdd').disabled = e.done;
  }
  $('chips').addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('slot')) { e.preventDefault(); e.target.click(); } });
  $('chips').onclick = function (e) {
    var el = e.target.closest('.slot'); if (!el || el.classList.contains('empty')) return;
    var i = +el.getAttribute('data-i');
    openPad('Wurf ' + (i + 1) + ' korrigieren', function (d) {
      if (d === null) turn.darts.splice(i, 1); else turn.darts[i] = d;
      lastTip = null; render(); drawOverlay();
    });
  };

  function addDart(d) {
    if (ev().done) return;
    turn.darts.push(d); render();
    var e = ev();
    say(e.won ? 'Gewonnen!' : e.bust ? 'Überworfen' : String(d.pts));
  }
  $('btnAdd').onclick = function () { openPad('Wurf eintragen', function (d) { if (d) { lastTip = null; addDart(d); drawOverlay(); } }, true); };

  $('btnUndo').onclick = function () {
    if (turn.darts.length) { turn.darts.pop(); }
    else if (history.length) {
      var h = history.pop();
      players = h.players; cur = h.cur; turn = { start: h.start, darts: h.darts.slice(0, -1) };
      if (gameLog) { gameLog.turns.length = h.tl; gameLog.done = false; gameLog.w = null; saveGame(); }
    }
    lastTip = null; render(); drawOverlay();
  };

  $('btnNext').onclick = function () {
    var e = ev();
    if (e.won) {
      if (gameLog) { gameLog.turns.push(turnRecord(players[cur], turn, false)); gameLog.done = true; gameLog.w = players[cur].id; saveGame(); }
      var wid = players[cur].id; gameLog = null;
      show('setup'); openStats(wid); return;
    }
    // auch eine unvollständige Runde (z. B. weniger als 3 Pfeile) lässt sich beenden
    history.push({ players: JSON.parse(JSON.stringify(players)), cur: cur, start: turn.start, darts: turn.darts.slice(), tl: gameLog ? gameLog.turns.length : 0 });
    if (gameLog) { gameLog.turns.push(turnRecord(players[cur], turn, e.bust)); saveGame(); }
    var p = players[cur];
    p.rem = e.rem; p.darts += turn.darts.length; p.pts += e.bust ? 0 : turn.start - e.rem;
    cur = (cur + 1) % players.length;
    turn = { start: players[cur].rem, darts: [] };
    lastTip = null; det.rebase = true; det.changed = false;
    render(); drawOverlay();
    say(players[cur].name);
    setStatus(stream ? 'Warte auf ruhiges Bild…' : '');
  };

  // ---------- Eingabe-Pad ----------
  (function () {
    var h = '';
    for (var i = 1; i <= 20; i++) h += '<button data-n="' + i + '">' + i + '</button>';
    $('padNums').innerHTML = h;
  })();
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
  function openStats(pid) {
    var list = store.players();
    if (!list.length) { statsPid = null; }
    else if (pid && list.some(function (p) { return p.id === pid; })) statsPid = pid;
    else if (!statsPid || !list.some(function (p) { return p.id === statsPid; })) statsPid = (selected[0] && list.some(function (p) { return p.id === selected[0]; })) ? selected[0] : list[0].id;
    $('stats').classList.remove('hidden'); $('stats').scrollTop = 0;
    renderStats();
  }
  $('btnStats').onclick = function () { openStats(null); };
  $('statsClose').onclick = function () { $('stats').classList.add('hidden'); };

  function ic(n) { return '<svg class="i"><use href="#i-' + n + '"/></svg>'; }
  function statCard(v, l, sub, cls) { return '<div class="stat' + (cls ? ' ' + cls : '') + '"><div class="v">' + v + '</div><div class="l">' + l + '</div>' + (sub ? '<div class="s">' + sub + '</div>' : '') + '</div>'; }
  function barRow(name, count, total) {
    var pct = total ? count / total * 100 : 0;
    return '<div class="barrow"><span class="n">' + name + '</span><span class="bar"><i style="width:' + pct.toFixed(1) + '%"></i></span><span class="p">' + fmt(pct, 0) + ' %</span></div>';
  }
  function sparkline(trend) {
    if (trend.length < 2) return '<p class="hint">Noch zu wenige Spiele für einen Verlauf.</p>';
    var W = 300, Hh = 70, vals = trend.map(function (t) { return t.avg; }), mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals);
    if (mx - mn < 1) { mx += 1; mn -= 1; }
    var pts = vals.map(function (v, i) { return (i / (vals.length - 1) * (W - 8) + 4).toFixed(1) + ',' + (Hh - 6 - (v - mn) / (mx - mn) * (Hh - 12)).toFixed(1); });
    return '<svg class="spark" viewBox="0 0 ' + W + ' ' + Hh + '" preserveAspectRatio="none"><polyline fill="none" style="stroke:var(--green)" stroke-width="2.5" stroke-linejoin="round" points="' + pts.join(' ') + '"/></svg>' +
      '<div class="hint">Ø 3-Dart pro Spiel (letzte ' + vals.length + ' Spiele): ' + fmt(vals[0]) + ' → ' + fmt(vals[vals.length - 1]) + '</div>';
  }

  function legacyHtml(lg) {
    var gp = lg.games ? lg.wins / lg.games * 100 : 0, lp = lg.legs ? lg.legsWon / lg.legs * 100 : 0;
    return '<div class="sec">Aus der alten App</div><div class="grid2">' +
      statCard(fmt(lg.avg, 2), 'Ø 3-Dart', 'First 9: ' + fmt(lg.first9, 2), 'wide2') +
      statCard(lg.games, 'Spiele', 'gewonnen: ' + lg.wins + ' (' + fmt(gp, 0) + ' %)') +
      statCard(lg.legs, 'Legs', 'gewonnen: ' + lg.legsWon + ' (' + fmt(lp, 0) + ' %)') +
      statCard(lg.max, 'Höchste Aufnahme', '') +
      statCard(lg.c180, '180er', '140+: ' + lg.c140 + ' · 100+: ' + lg.c100 + ' · 60+: ' + lg.c60) +
      statCard(lg.maxCo || '–', 'Höchstes Finish', lg.minDarts ? 'Wenigste Darts: ' + lg.minDarts : '') +
      statCard(fmt(lg.coPct, 1) + ' %', 'Checkout-Quote', '') +
      statCard(fmt(lg.dbl, 1) + ' %', 'Doppelquote', 'Triple: ' + fmt(lg.tri, 1) + ' %') +
      '</div><p class="hint">Aus den Summen der alten App. Einzelne Würfe gibt es dort nicht, deshalb fehlen hier Heatmap und Verlauf. Neue Spiele zählen separat dazu.</p>';
  }

  function renderStats() {
    var list = store.players(), body = $('statsBody');
    if (!list.length) { body.innerHTML = '<p class="hint">Noch keine Spieler. Lege auf dem Startbildschirm Spieler an und spiele ein Spiel, dann erscheinen hier die Statistiken.</p>'; return; }
    var games = store.games(), st = SD.computeStats(games, statsPid), pl = list.filter(function (p) { return p.id === statsPid; })[0];
    var h = '<div class="plist">' + list.map(function (p) { return '<button class="pchip' + (p.id === statsPid ? ' on' : '') + '" data-pid="' + p.id + '" aria-pressed="' + (p.id === statsPid) + '">' + (p.id === statsPid ? '<b>' + ic('check') + '</b>' : '') + esc(p.name) + '</button>'; }).join('') + '</div>';
    var lg = store.legacy(statsPid);
    if (!st.darts) {
      if (lg) h += legacyHtml(lg);
      h += '<div class="panel"><p>Für <b>' + esc(pl.name) + '</b> gibt es noch keine neuen Würfe. Nach dem nächsten Spiel siehst du hier Durchschnitt, Checkout-Quote, 180er und deine Heatmap.</p></div>';
    } else {
      h += '<div class="sec">Überblick</div><div class="grid2">' +
        statCard(fmt(st.avg3), 'Ø 3-Dart', 'First 9: ' + fmt(st.first9), 'wide2') +
        statCard(st.games, 'Spiele', 'gewonnen: ' + st.wins + ' (' + fmt(st.winPct, 0) + ' %)') +
        statCard(st.highTurn, 'Höchste Aufnahme', '') +
        statCard(st.c180, '180er', '140+: ' + st.c140 + ' · 100+: ' + st.c100 + ' · 60+: ' + st.c60) +
        statCard(st.highFinish || '–', 'Höchstes Finish', st.avgFinish ? 'Ø Finish: ' + fmt(st.avgFinish, 0) : '') +
        statCard(st.bestLeg || '–', 'Bestes Leg (Darts)', '') +
        statCard(st.dblAttempts ? fmt(st.dblPct, 0) + ' %' : '–', 'Doppelquote', st.dblHits + ' von ' + st.dblAttempts + ' Versuchen') +
        statCard(fmt(st.t20Pct, 1) + ' %', 'Triple-20-Quote', st.t20 + ' von ' + st.darts + ' Darts') +
        '</div>';
      if (lg) h += legacyHtml(lg);
      var d = st.dist, tot = st.darts;
      h += '<div class="sec">Trefferverteilung (' + tot + ' Darts)</div><div class="panel">' +
        barRow('Single', d.single, tot) + barRow('Double', d.double, tot) + barRow('Triple', d.triple, tot) +
        barRow('Bull 25', d.bull25, tot) + barRow('Bullseye', d.bull50, tot) + barRow('Daneben', d.miss, tot) + '</div>';
      h += '<div class="sec">Meistgetroffene Felder</div><div class="panel">' +
        st.favs.map(function (f) { return barRow(f.n === 25 ? 'Bull' : String(f.n), f.count, tot); }).join('') + '</div>';
      h += '<div class="sec">Verlauf</div><div class="panel">' + sparkline(st.trend) + '</div>';
      h += '<div class="sec">Heatmap – wohin wirfst du?</div><div class="heatwrap"><div class="heatctl">' +
        '<select id="heatRange"><option value="0"' + (heatRange === 0 ? ' selected' : '') + '>Alle Würfe</option><option value="10"' + (heatRange === 10 ? ' selected' : '') + '>Letzte 10 Spiele</option><option value="3"' + (heatRange === 3 ? ' selected' : '') + '>Letzte 3 Spiele</option></select>' +
        '<label><input type="checkbox" id="heatDots"' + (heatDots ? ' checked' : '') + '> Einzelwürfe</label></div>' +
        '<canvas id="heat" width="420" height="420"></canvas><div class="legend"></div><div id="heatInfo" class="hint"></div></div>';
    }
    if (list.length > 1) {
      h += '<div class="sec">Spielervergleich</div><div class="panel"><table class="cmp"><tr><th>Spieler</th><th>Sp.</th><th>Siege</th><th>Ø</th><th>180</th><th>Finish</th></tr>' +
        list.map(function (p) {
          var q = SD.computeStats(games, p.id), l = store.legacy(p.id) || {};
          return '<tr><td>' + esc(p.name) + '</td><td>' + (q.games + (l.games || 0)) + '</td><td>' + (q.wins + (l.wins || 0)) + '</td><td>' + (q.darts ? fmt(q.avg3) : l.avg ? fmt(l.avg) : '–') + '</td><td>' + (q.c180 + (l.c180 || 0)) + '</td><td>' + (Math.max(q.highFinish, l.maxCo || 0) || '–') + '</td></tr>';
        }).join('') + '</table><p class="hint">Spiele, Siege, 180er und Finish zählen alte und neue Spiele zusammen. Ø kommt aus den neuen Spielen, sonst aus der alten App.</p></div>';
    }
    h += '<div class="sec">Daten</div><div class="panel"><div class="row"><button id="exportBtn" class="ghost">' + ic('down') + 'Sichern</button><button id="importBtn" class="ghost">' + ic('up') + 'Einspielen</button></div>' +
      (window.DartLegacySeed ? '<div class="row"><button id="legacyBtn" class="ghost">' + ic('up') + 'Daten der alten App übernehmen</button></div>' : '') +
      '<input type="file" id="importFile" accept="application/json,.json" class="hidden">' +
      '<div class="row"><button id="renameBtn" class="ghost">' + ic('edit') + 'Umbenennen</button><button id="delBtn" class="ghost danger">' + ic('trash') + esc(pl.name) + ' löschen</button></div>' +
      '<p class="hint">Alles liegt nur in diesem Browser. Mit „Sichern“ erzeugst du eine Datei als Backup, z. B. vor einem Handywechsel.</p></div>';
    body.innerHTML = h;
    if (st.darts) drawHeat(st);
  }

  // ----- Heatmap -----
  var HEAT_EXTENT = 200;
  function heatColor(v) {
    var stops = [[0, 0, 60, 255], [.25, 0, 200, 255], [.5, 60, 220, 60], [.75, 255, 220, 0], [1, 255, 40, 0]], i = 1;
    while (i < stops.length - 1 && v > stops[i][0]) i++;
    var a = stops[i - 1], b = stops[i], t = Math.min(1, Math.max(0, (v - a[0]) / (b[0] - a[0])));
    return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
  }
  function drawBoardBase(c, size) {
    var k = size / (2 * HEAT_EXTENT), cx = size / 2, cy = size / 2, R = C.R, i;
    c.fillStyle = '#0b0d11'; c.fillRect(0, 0, size, size);
    c.fillStyle = '#16181d'; c.beginPath(); c.arc(cx, cy, 190 * k, 0, 7); c.fill();
    function wedge(i, r0, r1, col) {
      var a0 = (i * 18 - 9 - 90) * Math.PI / 180, a1 = a0 + 18 * Math.PI / 180;
      c.fillStyle = col; c.beginPath(); c.arc(cx, cy, r1 * k, a0, a1); c.arc(cx, cy, r0 * k, a1, a0, true); c.closePath(); c.fill();
    }
    for (i = 0; i < 20; i++) {
      var even = i % 2 === 0, single = even ? '#26282d' : '#8d8870', ring = even ? '#7a2424' : '#206b3d';
      wedge(i, R.bullOuter, R.tripleIn, single); wedge(i, R.tripleIn, R.tripleOut, ring);
      wedge(i, R.tripleOut, R.doubleIn, single); wedge(i, R.doubleIn, R.doubleOut, ring);
    }
    c.fillStyle = '#206b3d'; c.beginPath(); c.arc(cx, cy, R.bullOuter * k, 0, 7); c.fill();
    c.fillStyle = '#7a2424'; c.beginPath(); c.arc(cx, cy, R.bullInner * k, 0, 7); c.fill();
    c.fillStyle = 'rgba(255,255,255,.75)'; c.font = NUMFONT.replace('%s', Math.round(size / 22)); c.textAlign = 'center'; c.textBaseline = 'middle';
    C.SECTORS.forEach(function (n, j) { var p = C.polar(j * 18, 183); c.fillText(String(n), cx + p.x * k, cy + p.y * k); });
  }
  function drawHeat(st) {
    var cv = $('heat'); if (!cv) return;
    var c = cv.getContext('2d'), size = cv.width, k = size / (2 * HEAT_EXTENT);
    var pts = SD.heatPoints(st, heatRange);
    drawBoardBase(c, size);
    var info = $('heatInfo');
    if (pts.length < 5) {
      c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(0, size / 2 - 34, size, 68);
      c.fillStyle = '#fff'; c.font = Math.round(size / 24) + 'px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('Noch zu wenige Würfe mit Kamera-Position', size / 2, size / 2);
      info.textContent = 'Die Heatmap braucht Würfe, die per Kamera erkannt wurden (von Hand eingetippte haben keine Position). Bisher: ' + pts.length + '.';
      return;
    }
    var N = 100, grid = SD.heatGrid(pts, N, HEAT_EXTENT, 9), off = document.createElement('canvas'); off.width = off.height = N;
    var octx = off.getContext('2d'), img = octx.createImageData(N, N);
    for (var i = 0; i < N * N; i++) {
      var v = grid[i], col = heatColor(v), a = v < 0.03 ? 0 : Math.min(0.88, Math.pow(v, 0.55) * 0.95);
      img.data[4 * i] = col[0]; img.data[4 * i + 1] = col[1]; img.data[4 * i + 2] = col[2]; img.data[4 * i + 3] = a * 255;
    }
    octx.putImageData(img, 0, 0);
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(off, 0, 0, size, size);
    if (heatDots) {
      c.fillStyle = 'rgba(255,255,255,.85)'; c.strokeStyle = 'rgba(0,0,0,.7)'; c.lineWidth = 1;
      pts.forEach(function (p) { c.beginPath(); c.arc(size / 2 + p.x * k, size / 2 + p.y * k, 2.4, 0, 7); c.fill(); c.stroke(); });
    }
    var b = SD.bias(pts);
    c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath();
    var bx = size / 2 + b.x * k, by = size / 2 + b.y * k;
    c.moveTo(bx - 9, by); c.lineTo(bx + 9, by); c.moveTo(bx, by - 9); c.lineTo(bx, by + 9); c.stroke();
    var dirs = [];
    if (Math.abs(b.x) >= 4) dirs.push(fmt(Math.abs(b.x), 0) + ' mm ' + (b.x < 0 ? 'links' : 'rechts'));
    if (Math.abs(b.y) >= 4) dirs.push(fmt(Math.abs(b.y), 0) + ' mm ' + (b.y < 0 ? 'über' : 'unter'));
    info.innerHTML = pts.length + ' Würfe mit Position (von ' + st.darts + '). Das Kreuz ist der Schwerpunkt deiner Würfe: ' + (dirs.length ? dirs.join(', ') + ' der Scheibenmitte' : 'in der Scheibenmitte') + '. Streuung: ca. ' + fmt(b.spread, 0) + ' mm (je kleiner, desto gleichmäßiger).';
  }

  $('statsBody').addEventListener('click', function (e) {
    var chip = e.target.closest('[data-pid]');
    if (chip) { statsPid = chip.getAttribute('data-pid'); return renderStats(); }
    var btn = e.target.closest('button'), id = btn ? btn.id : e.target.id;
    if (id === 'exportBtn') {
      var blob = new Blob([JSON.stringify(store.exportAll())], { type: 'application/json' }), a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'darts-backup-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    } else if (id === 'importBtn') { $('importFile').click(); }
    else if (id === 'legacyBtn') {
      var n = store.importLegacy(window.DartLegacySeed);
      alert(n + ' Spieler mit Statistiken aus der alten App übernommen.');
      renderPlayers(); renderStats();
    }
    else if (id === 'renameBtn') {
      var cur0 = store.players().filter(function (p) { return p.id === statsPid; })[0], nn = prompt('Neuer Name:', cur0 ? cur0.name : '');
      if (nn && store.renamePlayer(statsPid, nn)) { renderStats(); renderPlayers(); }
    } else if (id === 'delBtn') {
      var pp = store.players().filter(function (p) { return p.id === statsPid; })[0];
      if (pp && confirm(pp.name + ' mit allen Würfen und Statistiken löschen? Das lässt sich nicht rückgängig machen.')) {
        store.removePlayer(statsPid, true); selected = selected.filter(function (x) { return x !== statsPid; }); store.setSelection(selected);
        statsPid = null; renderPlayers(); openStats(null);
      }
    }
  });
  $('statsBody').addEventListener('change', function (e) {
    if (e.target.id === 'heatRange') { heatRange = +e.target.value; renderStats(); }
    else if (e.target.id === 'heatDots') { heatDots = e.target.checked; renderStats(); }
    else if (e.target.id === 'importFile') {
      var f = e.target.files && e.target.files[0]; if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        var ok = false; try { ok = store.importAll(JSON.parse(r.result)); } catch (er) {}
        alert(ok ? 'Sicherung eingespielt.' : 'Die Datei ist keine gültige Darts-Sicherung.');
        selected = store.selection(); renderPlayers(); renderStats();
      };
      r.readAsText(f);
    }
  });

  // ---------- Ansage ----------
  function say(t) {
    if (!soundOn || !('speechSynthesis' in window)) return;
    try {
      speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(t); u.lang = 'de-DE'; speechSynthesis.speak(u);
    } catch (e) {}
  }
  $('btnSound').onclick = function () { soundOn = !soundOn; this.classList.toggle('muted', !soundOn); this.setAttribute('aria-pressed', soundOn ? 'true' : 'false'); };

  // ---------- Erkennung ----------
  function grab() {
    sctx.drawImage($('video'), 0, 0, DW, DH);
    var d = sctx.getImageData(0, 0, DW, DH).data, g = new Uint8Array(DW * DH);
    for (var i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
    return g;
  }
  // ----- Kamera bewegt? -----
  function ptsDet() { return calPts.map(function (p) { return { x: p.x / K, y: p.y / K }; }); }
  function refScore() { try { align.ref = C.boardFit(grabRGBA(), DW, DH, ptsDet()); } catch (e) { align.ref = null; } }
  function saveCal() { try { localStorage.setItem('dart.cal', JSON.stringify({ vw: vw, vh: vh, pts: calPts, zoom: zoomCaps ? +$('zoom').value : null, score: align.ref, up: align.up })); } catch (e) {} }
  function warn(text, bad) { $('camWarnText').textContent = text; $('camWarn').classList.toggle('bad', !!bad); $('camWarn').classList.remove('hidden'); }
  function clearWarn() { $('camWarn').classList.add('hidden'); }
  $('camWarnBtn').onclick = function () { clearWarn(); align.lost = false; enterCal(); };
  function maxMove(a, b) { var m = 0; for (var i = 0; i < a.length; i++) m = Math.max(m, Math.hypot(a[i].x - b[i].x, a[i].y - b[i].y)); return m; }
  function adopt(pts, score) {
    calPts = pts.map(function (p) { return { x: p.x * K, y: p.y * K }; });
    applyCal(); align.ref = score; align.bad = 0; align.lost = false; saveCal();
    det.rebase = true; det.changed = false; lastTip = null; drawOverlay();
  }
  // Wird im Ruhezustand regelmäßig aufgerufen: passt das Raster noch zur Scheibe?
  function checkAlign(now) {
    if (now < align.next) return;
    align.next = now + 2500;
    var data = grabRGBA(), old = ptsDet(), s = C.boardFit(data, DW, DH, old);
    if (align.ref == null) { align.ref = s; saveCal(); return; }
    if (s >= align.ref * 0.85) { align.bad = 0; if (align.lost) { align.lost = false; clearWarn(); setStatus('Bereit – wirf!'); } return; }
    if (++align.bad < 2) return;                          // erst bei zwei Messungen hintereinander
    var a = C.alignBoard(data, DW, DH, old);
    if (maxMove(a.points, old) < 2.5) { return; }          // Raster blieb stehen: Hand oder Schatten, keine Bewegung
    if (a.score >= align.ref * 0.8) { adopt(a.points, Math.max(a.score, align.ref * 0.9)); setStatus('Kamera war bewegt – neu eingemessen'); clearWarn(); return; }
    if (align.up) {                                        // große Bewegung: Scheibe komplett neu suchen
      var f = C.findBoard(data, DW, DH);
      if (f.ok) { var b = C.alignBoard(data, DW, DH, f.points); if (b.score >= align.ref * 0.8) { adopt(b.points, b.score); setStatus('Kamera war bewegt – Scheibe neu erkannt'); clearWarn(); return; } }
    }
    align.lost = true;
    warn('Kamera wurde bewegt, die Scheibe liegt nicht mehr im Raster. Würfe werden nicht erkannt.', true);
  }

  function tick() {
    if (!stream || phase !== 'game' || !mask || !sctx || $('video').readyState < 2) return;
    var now = performance.now(), frame = grab();
    if (!det.prev) { det.prev = frame; det.baseline = frame; det.lastMotion = now; det.rebase = true; return; }
    var moving = C.motionCount(frame, det.prev, mask, 25) > 30;
    det.prev = frame;
    if (moving) { det.lastMotion = now; det.changed = true; setStatus('Bewegung…'); return; }
    var still = now - det.lastMotion;
    if (det.rebase) {
      if (still > 900) { det.baseline = frame; det.rebase = false; det.changed = false; setStatus('Bereit – wirf!'); }
      else setStatus('Warte auf ruhiges Bild…');
      return;
    }
    if (still > 1200 && !moving) checkAlign(now);
    if (align.lost || ev().done || !det.changed || still < 600) return;
    det.changed = false;
    var r = C.detectDart(frame, det.baseline, mask, DW, DH, { thr: thr });
    if (r.status === 'hand') { setStatus('Hand oder großes Objekt im Bild – ignoriert'); return; }
    if (r.status !== 'dart') { setStatus('Bereit – wirf!'); return; }
    var vx = r.tip.x * K, vy = r.tip.y * K, b = C.apply(H, vx, vy), d = C.scoreAt(b.x, b.y);
    d.x = Math.round(b.x); d.y = Math.round(b.y);
    det.baseline = frame;
    lastTip = { x: vx, y: vy, label: d.label };
    addDart(d); drawOverlay();
    setStatus('Erkannt: ' + d.label + ' (' + d.pts + ') – falsch? Auf den Wurf tippen.');
  }
  setInterval(tick, 110);

  show('setup');
  // Zum Testen von außen
  window.__dart = { setZoom: setZoom, get state() { return { phase: phase, players: players, turn: turn, calPts: calPts, H: H }; } };
})();
