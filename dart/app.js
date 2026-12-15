(function () {
  'use strict';
  var C = window.DartCore;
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
  var dragIdx = -1, nameCount = 2, autoTry = false, autoStable = null, rotSteps = 0, calAuto = false;
  var padCb = null, padMult = 1, track = null, zoomCaps = null, zoomTimer = null;

  // ---------- Setup ----------
  function renderNames() {
    var old = [].map.call(document.querySelectorAll('#names input'), function (i) { return i.value; });
    var h = '';
    for (var i = 0; i < nameCount; i++) {
      h += '<input type="text" maxlength="14" placeholder="Spieler ' + (i + 1) + '" value="' + esc(old[i] || '') + '">';
    }
    $('names').innerHTML = h;
  }
  $('addPlayer').onclick = function () { if (nameCount < 4) { nameCount++; renderNames(); } };
  $('delPlayer').onclick = function () { if (nameCount > 1) { nameCount--; renderNames(); } };
  $('sens').oninput = function () { thr = +this.value; };
  renderNames();

  function show(p) {
    phase = p;
    $('setup').classList.toggle('hidden', p !== 'setup');
    $('cal').classList.toggle('hidden', p !== 'cal');
    $('game').classList.toggle('hidden', p !== 'game');
    $('camwrap').classList.toggle('hidden', !stream || p === 'setup');
    $('zoomRow').classList.toggle('hidden', !zoomCaps || p === 'setup');
    document.body.classList.toggle('nocam', !stream || p === 'setup');
    $('btnNew').classList.toggle('hidden', p === 'setup');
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
      calPts = saved.pts; applyCal(); startGame();
    } else { enterCal(); }
  };
  $('goManual').onclick = function () { startGame(); };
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
      : (calAuto ? '✅ Scheibe erkannt. Liegt das Raster genau auf der Scheibe und steht die <b>20 oben</b>? Dann <b>Fertig</b>. Sonst „↻ Drehen“ oder Punkte verschieben.'
                 : 'Passt das Raster auf die Scheibe? Sonst Punkte verschieben.');
    $('calDone').disabled = n < 4;
    if (n === 4) { H = C.calibrate(calPts); Hinv = H ? C.invert(H) : null; }
    drawOverlay();
  }
  $('calReset').onclick = function () { calPts = []; H = null; Hinv = null; calAuto = false; autoTry = false; updateCalUi(); };
  $('calDone').onclick = function () {
    applyCal();
    try { localStorage.setItem('dart.cal', JSON.stringify({ vw: vw, vh: vh, pts: calPts, zoom: zoomCaps ? +$('zoom').value : null })); } catch (e) {}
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
      c.lineWidth = lw; c.strokeStyle = 'rgba(61,220,132,.85)';
      [C.R.bullInner, C.R.bullOuter, C.R.tripleIn, C.R.tripleOut, C.R.doubleIn, C.R.doubleOut].forEach(function (r) {
        c.beginPath();
        for (var i = 0; i <= 96; i++) {
          var p = C.polar(i * 360 / 96, r), q = C.apply(Hinv, p.x, p.y);
          if (i) c.lineTo(q.x, q.y); else c.moveTo(q.x, q.y);
        }
        c.stroke();
      });
      c.strokeStyle = 'rgba(61,220,132,.45)';
      for (var k = 0; k < 20; k++) {
        var a = C.polar(9 + 18 * k, C.R.bullOuter), b = C.polar(9 + 18 * k, C.R.doubleOut);
        var qa = C.apply(Hinv, a.x, a.y), qb = C.apply(Hinv, b.x, b.y);
        c.beginPath(); c.moveTo(qa.x, qa.y); c.lineTo(qb.x, qb.y); c.stroke();
      }
    }
    if (Hinv && phase === 'cal') {
      c.font = 'bold ' + (vw / 36) + 'px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(255,255,255,.9)';
      C.SECTORS.forEach(function (n, i) { var pp = C.polar(i * 18, 135), qq = C.apply(Hinv, pp.x, pp.y); c.fillText(String(n), qq.x, qq.y); });
      c.textAlign = 'start';
    }
    if (phase === 'cal') {
      c.font = (vw / 28) + 'px system-ui'; c.textBaseline = 'middle';
      calPts.forEach(function (p, i) {
        c.fillStyle = 'rgba(255,204,77,.9)'; c.strokeStyle = '#000'; c.lineWidth = lw;
        c.beginPath(); c.arc(p.x, p.y, vw / 70, 0, 7); c.fill(); c.stroke();
        c.fillStyle = '#fff'; c.fillText(String(i + 1), p.x + vw / 55, p.y - vw / 55);
      });
    }
    if (phase === 'game' && lastTip) {
      c.strokeStyle = '#ff5d5d'; c.lineWidth = lw * 1.5;
      c.beginPath(); c.arc(lastTip.x, lastTip.y, vw / 60, 0, 7); c.stroke();
      c.fillStyle = '#ff5d5d'; c.font = 'bold ' + (vw / 24) + 'px system-ui';
      c.fillText(lastTip.label, lastTip.x + vw / 50, lastTip.y - vw / 50);
    }
  }

  // ---------- Spiel ----------
  function startGame() {
    cfg.start = +$('startScore').value; cfg.dbl = $('doubleOut').checked;
    var ins = document.querySelectorAll('#names input');
    players = [];
    for (var i = 0; i < nameCount; i++) {
      players.push({ name: (ins[i] && ins[i].value.trim()) || ('Spieler ' + (i + 1)), rem: cfg.start, darts: 0, pts: 0 });
    }
    cur = 0; history = []; lastTip = null;
    turn = { start: cfg.start, darts: [] };
    det.rebase = true; det.prev = null; det.changed = false;
    show('game'); render();
    setStatus(stream ? 'Warte auf ruhiges Bild…' : '');
    say('Spiel startet. ' + players[0].name + ' beginnt.');
  }
  $('btnNew').onclick = function () {
    if (phase === 'game' && !confirm('Spiel abbrechen?')) return;
    show('setup');
  };

  function ev() { return C.evaluateTurn(turn.start, turn.darts, cfg.dbl); }

  function render() {
    var e = ev(), p = players[cur];
    $('board').innerHTML = players.map(function (pl, i) {
      var shown = i === cur ? e.rem : pl.rem;
      var avg = pl.darts ? (pl.pts / pl.darts * 3).toFixed(1) : '–';
      return '<div class="pl' + (i === cur ? ' act' : '') + '"><div class="nm">' + esc(pl.name) + '</div>' +
        '<div class="big">' + shown + '</div><div class="sm">Ø ' + avg + '</div></div>';
    }).join('');
    $('turnInfo').textContent = p.name + ' ist dran' + (e.rem <= 170 && e.rem > 1 && !e.done ? ' · Rest ' + e.rem : '');
    var chips = '';
    for (var i = 0; i < 3; i++) {
      var d = turn.darts[i];
      chips += d ? '<div class="chip" data-i="' + i + '">' + d.pts + '<small>' + d.label + '</small></div>'
                : '<div class="chip empty">–<small>Wurf ' + (i + 1) + '</small></div>';
    }
    $('chips').innerHTML = chips;
    var m = $('turnMsg');
    m.className = 'turnmsg hidden';
    if (e.done) {
      var total = turn.start - e.rem;
      m.classList.remove('hidden');
      if (e.won) { m.classList.add('win'); m.textContent = '🏆 ' + p.name + ' gewinnt!'; }
      else if (e.bust) { m.classList.add('bust'); m.textContent = 'Überworfen – Runde zählt nicht. Pfeile ziehen.'; }
      else m.textContent = total + ' Punkte – Pfeile ziehen, dann „Weiter“.';
    }
    $('btnNext').textContent = e.won ? 'Neues Spiel' : 'Weiter ▶';
    $('btnAdd').disabled = e.done;
  }
  $('chips').onclick = function (e) {
    var el = e.target.closest('.chip'); if (!el || el.classList.contains('empty')) return;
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
      if (!h.darts.length) turn.darts = [];
    }
    lastTip = null; render(); drawOverlay();
  };

  $('btnNext').onclick = function () {
    var e = ev();
    if (e.won) { show('setup'); return; }
    // auch eine unvollständige Runde (z. B. weniger als 3 Pfeile) lässt sich beenden
    history.push({ players: JSON.parse(JSON.stringify(players)), cur: cur, start: turn.start, darts: turn.darts.slice() });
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
    [].forEach.call($('padMult').children, function (b) { b.classList.toggle('on', b.getAttribute('data-m') === '1'); });
    $('padDel').classList.toggle('hidden', !!noDelete);
    $('pad').classList.remove('hidden');
  }
  function closePad() { $('pad').classList.add('hidden'); padCb = null; }
  $('padMult').onclick = function (e) {
    var b = e.target.closest('button'); if (!b) return;
    padMult = +b.getAttribute('data-m');
    [].forEach.call($('padMult').children, function (x) { x.classList.toggle('on', x === b); });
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

  // ---------- Ansage ----------
  function say(t) {
    if (!soundOn || !('speechSynthesis' in window)) return;
    try {
      speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(t); u.lang = 'de-DE'; speechSynthesis.speak(u);
    } catch (e) {}
  }
  $('btnSound').onclick = function () { soundOn = !soundOn; this.textContent = soundOn ? '🔊' : '🔇'; };

  // ---------- Erkennung ----------
  function grab() {
    sctx.drawImage($('video'), 0, 0, DW, DH);
    var d = sctx.getImageData(0, 0, DW, DH).data, g = new Uint8Array(DW * DH);
    for (var i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
    return g;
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
    if (ev().done || !det.changed || still < 600) return;
    det.changed = false;
    var r = C.detectDart(frame, det.baseline, mask, DW, DH, { thr: thr });
    if (r.status === 'hand') { setStatus('Hand oder großes Objekt im Bild – ignoriert'); return; }
    if (r.status !== 'dart') { setStatus('Bereit – wirf!'); return; }
    var vx = r.tip.x * K, vy = r.tip.y * K, b = C.apply(H, vx, vy), d = C.scoreAt(b.x, b.y);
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
