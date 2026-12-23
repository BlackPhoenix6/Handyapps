/* Spielt ein in der App gespeichertes Protokoll (Statistik → Mehr → „Protokoll speichern“) mit der aktuellen Erkennung nach.
   Aufruf: node tools/replay.js darts-protokoll-….json      (braucht Playwright mit Chromium) */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
(async () => {
  const data = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), S = require('../extras.js').logSummary(data.log);
  console.log(`${S.darts} erkannt, ${S.wrong} korrigiert, ${S.missed} nachgetragen, ${S.images} mit Bildern`);
  const b = await chromium.launch(), p = await b.newPage();
  await p.addScriptTag({ path: path.join(__dirname, '../core.js') });
  let ok = 0, n = 0;
  for (const e of data.log) {
    if (e.kind === 'voice') { console.log('Sprache nicht verstanden:', e.heard.join(' | ')); continue; }
    if (!e.img) continue;
    if (!e.fix) e.fix = { to: e.found, by: 'nicht korrigiert' };
    const r = await p.evaluate(async e => {
      const C = DartCore, load = async u => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return { d: g.getImageData(0, 0, i.width, i.height).data, w: i.width, h: i.height }; };
      const ref = await load(e.img.ref), cur = await load(e.img.cur), H = C.calibrate(e.img.pts), q = C.findDart(cur.d, ref.d, C.dartMask(H, cur.w, cur.h, e.img.cam), cur.w, cur.h, { H, thr: e.thr, cam: e.img.cam });
      if (q.status !== 'dart') return { status: q.status };
      const t = C.apply(H, q.tip.x, q.tip.y); return { status: 'dart', label: C.scoreAt(t.x, t.y).label, x: Math.round(t.x), y: Math.round(t.y), score: q.score, margin: q.margin };
    }, e);
    n++; const now = r.label || r.status, right = (e.fix.to || 'none') === now; if (right) ok++;
    console.log(right ? 'ok    ' : 'falsch', new Date(e.ts).toISOString().slice(0, 16), `damals ${e.found || e.kind} (${e.x},${e.y})`, `| richtig ${e.fix.to || 'kein Wurf'} (${e.fix.by})`, `| jetzt ${now}`, r.x == null ? '' : `(${r.x},${r.y})`);
  }
  console.log(`Mit der aktuellen Erkennung richtig: ${ok}/${n}`);
  await b.close();
})();
