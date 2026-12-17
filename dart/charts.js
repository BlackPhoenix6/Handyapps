/* Kleine SVG-Diagramme für die Statistik (ohne DOM, testbar in Node). Alle Funktionen liefern HTML-Text.
   Farben und Schriften kommen aus style.css (Klassen .ch, .bar, .ln ...). Jede Fläche mit Tooltip trägt
   data-tip="Wert\nBeschriftung"; die Anzeige übernimmt app.js. Namen werden vorher maskiert. */
(function (root) {
  'use strict';

  function e(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function f(v) { return (Math.round(v * 100) / 100).toString(); }   // Zahl für SVG-Attribute
  function de(v, d) { return (+v).toFixed(d == null ? 1 : d).replace('.', ','); }

  // Runde Achsenwerte: liefert {min, max, ticks}
  function niceTicks(lo, hi, n) {
    if (!(hi > lo)) { hi = lo + 1; }
    var raw = (hi - lo) / n, p = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), m = raw / p;
    var step = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
    var min = Math.floor(lo / step + 1e-9) * step, max = Math.ceil(hi / step - 1e-9) * step, ticks = [];
    for (var v = min; v <= max + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
    return { min: min, max: max, ticks: ticks };
  }

  function roundTop(x, y, w, h, r) {   // Rechteck, oben abgerundet (Datenende), unten gerade (Grundlinie)
    r = Math.min(r, w / 2, h);
    return 'M' + f(x) + ' ' + f(y + h) + 'V' + f(y + r) + 'Q' + f(x) + ' ' + f(y) + ' ' + f(x + r) + ' ' + f(y) + 'H' + f(x + w - r) +
      'Q' + f(x + w) + ' ' + f(y) + ' ' + f(x + w) + ' ' + f(y + r) + 'V' + f(y + h) + 'Z';
  }

  function svgOpen(w, h, label) { return '<svg class="ch" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + e(label) + '">'; }

  // ---------- Liniendiagramm ----------
  // o: {pts:[{v, x:'Beschriftung unter der Achse', tip:'Wert\nText'}], fmt, ref:{v,label}, label, w, h, minZero}
  function line(o) {
    var pts = o.pts || [], n = pts.length, w = o.w || 320, h = o.h || 150, fm = o.fmt || de;
    var pl = 34, pr = 14, pt = 14, pb = 24, iw = w - pl - pr, ih = h - pt - pb, i;
    if (!n) return '';
    var vals = pts.map(function (p) { return p.v; }); if (o.ref) vals.push(o.ref.v);
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    if (o.minZero) lo = Math.min(lo, 0);
    var tk = niceTicks(lo, hi, 3), sy = function (v) { return pt + ih - (v - tk.min) / (tk.max - tk.min) * ih; };
    var step = n > 1 ? iw / (n - 1) : iw, sx = function (k) { return n > 1 ? pl + k * step : pl + iw / 2; };
    var s = svgOpen(w, h, o.label);
    tk.ticks.forEach(function (t) {
      s += '<line class="grid" x1="' + pl + '" x2="' + (w - pr) + '" y1="' + f(sy(t)) + '" y2="' + f(sy(t)) + '"/><text class="ax" x="' + (pl - 6) + '" y="' + f(sy(t) + 4) + '" text-anchor="end">' + e(fm(t, t % 1 ? 1 : 0)) + '</text>';
    });
    if (o.ref) s += '<line class="ref" x1="' + pl + '" x2="' + (w - pr) + '" y1="' + f(sy(o.ref.v)) + '" y2="' + f(sy(o.ref.v)) + '"/><text class="ax ref-t" x="' + (pl + 4) + '" y="' + f(sy(o.ref.v) - 5) + '">' + e(o.ref.label) + '</text>';
    var d = pts.map(function (p, k) { return (k ? 'L' : 'M') + f(sx(k)) + ' ' + f(sy(p.v)); }).join('');
    if (n > 1) s += '<path class="ar" d="' + d + 'L' + f(sx(n - 1)) + ' ' + f(pt + ih) + 'L' + f(sx(0)) + ' ' + f(pt + ih) + 'Z"/>';
    s += '<path class="ln" d="' + d + '"/>';
    var all = n <= 14, hw = Math.max(24, step);
    pts.forEach(function (p, k) {
      var x = sx(k), y = sy(p.v), show = all || k === n - 1;
      s += '<g class="pt" data-tip="' + e(p.tip) + '"><rect class="hit" x="' + f(x - hw / 2) + '" y="' + pt + '" width="' + f(hw) + '" height="' + ih + '"/><line class="xh" x1="' + f(x) + '" x2="' + f(x) + '" y1="' + pt + '" y2="' + (pt + ih) + '"/><circle class="dot' + (show ? ' show' : '') + '" cx="' + f(x) + '" cy="' + f(y) + '" r="4"/></g>';
    });
    var last = pts[n - 1];
    s += '<text class="val" x="' + f(Math.min(sx(n - 1), w - pr)) + '" y="' + f(sy(last.v) - 9) + '" text-anchor="end">' + e(fm(last.v)) + '</text>';
    // x-Beschriftung: nur Anfang und Ende
    if (pts[0].x) s += '<text class="ax" x="' + pl + '" y="' + (h - 5) + '">' + e(pts[0].x) + '</text>';
    if (n > 1 && last.x) s += '<text class="ax" x="' + (w - pr) + '" y="' + (h - 5) + '" text-anchor="end">' + e(last.x) + '</text>';
    return s + '</svg>';
  }

  // ---------- Säulen ----------
  // o: {items:[{x:'Beschriftung', v, tip, cls}], fmt, max, valueLabels, small, label, w, h}
  function columns(o) {
    var it = o.items || [], n = it.length, w = o.w || 320, h = o.h || 140, fm = o.fmt || function (v) { return de(v, 0); };
    var pl = 30, pr = 6, pt = 14, pb = o.small ? 20 : 22, iw = w - pl - pr, ih = h - pt - pb;
    if (!n) return '';
    var mx = o.max != null ? o.max : Math.max.apply(null, it.map(function (x) { return x.v; })), tk = niceTicks(0, mx || 1, 3);
    var sy = function (v) { return pt + ih - v / tk.max * ih; }, band = iw / n, bw = Math.min(24, band - 4);
    var s = svgOpen(w, h, o.label);
    tk.ticks.forEach(function (t) {
      s += '<line class="grid" x1="' + pl + '" x2="' + (w - pr) + '" y1="' + f(sy(t)) + '" y2="' + f(sy(t)) + '"/><text class="ax" x="' + (pl - 6) + '" y="' + f(sy(t) + 4) + '" text-anchor="end">' + e(fm(t)) + '</text>';
    });
    it.forEach(function (b, k) {
      var cx = pl + band * (k + .5), bh = b.v > 0 ? Math.max(2, ih * b.v / tk.max) : 0;
      s += '<g class="col" data-tip="' + e(b.tip) + '"><rect class="hit" x="' + f(pl + band * k) + '" y="' + pt + '" width="' + f(band) + '" height="' + ih + '"/>';
      if (bh) s += '<path class="bar ' + (b.cls || '') + '" d="' + roundTop(cx - bw / 2, pt + ih - bh, bw, bh, 4) + '"/>';
      if (o.valueLabels && b.v > 0) s += '<text class="val" x="' + f(cx) + '" y="' + f(pt + ih - bh - 4) + '" text-anchor="middle">' + e(fm(b.v)) + '</text>';
      s += '<text class="ax' + (o.small ? ' sm' : '') + '" x="' + f(cx) + '" y="' + (h - 5) + '" text-anchor="middle">' + e(b.x) + '</text></g>';
    });
    return s + '</svg>';
  }

  // ---------- Gestapelte Säulen ----------
  // o: {items:[{x, segs:[{v, cls}], tip}], legend:[{cls, name}], label, w, h}
  function stacked(o) {
    var it = o.items || [], n = it.length, w = o.w || 320, h = o.h || 150;
    var pl = 30, pr = 4, pt = 12, pb = 20, iw = w - pl - pr, ih = h - pt - pb;
    if (!n) return '';
    var mx = Math.max.apply(null, it.map(function (b) { return b.segs.reduce(function (a, g) { return a + g.v; }, 0); })), tk = niceTicks(0, mx || 1, 3);
    var band = iw / n, bw = Math.min(24, band - 3), s = '';
    if (o.legend) s += '<div class="legend-row">' + o.legend.map(function (l) { return '<span><i class="sw ' + e(l.cls) + '"></i>' + e(l.name) + '</span>'; }).join('') + '</div>';
    s += svgOpen(w, h, o.label);
    tk.ticks.forEach(function (t) {
      var y = pt + ih - t / tk.max * ih;
      s += '<line class="grid" x1="' + pl + '" x2="' + (w - pr) + '" y1="' + f(y) + '" y2="' + f(y) + '"/><text class="ax" x="' + (pl - 6) + '" y="' + f(y + 4) + '" text-anchor="end">' + t + '</text>';
    });
    it.forEach(function (b, k) {
      var cx = pl + band * (k + .5), y = pt + ih, segs = b.segs.filter(function (g) { return g.v > 0; });
      s += '<g class="col" data-tip="' + e(b.tip) + '"><rect class="hit" x="' + f(pl + band * k) + '" y="' + pt + '" width="' + f(band) + '" height="' + ih + '"/>';
      segs.forEach(function (g, j) {
        var sh = g.v / tk.max * ih, top = j === segs.length - 1;
        var hh = Math.max(top ? 2 : 1, sh - (top ? 0 : 2));   // 2 px Fläche der Oberfläche trennt die Teile
        y -= sh;
        s += top ? '<path class="bar ' + e(g.cls) + '" d="' + roundTop(cx - bw / 2, y, bw, hh, 3) + '"/>' : '<rect class="bar ' + e(g.cls) + '" x="' + f(cx - bw / 2) + '" y="' + f(y + 2) + '" width="' + f(bw) + '" height="' + f(hh) + '"/>';
      });
      s += '<text class="ax sm" x="' + f(cx) + '" y="' + (h - 5) + '" text-anchor="middle">' + e(b.x) + '</text></g>';
    });
    return s + '</svg>';
  }

  // ---------- Rangliste (waagerechte Balken, HTML) ----------
  // o: {rows:[{name, v (null = kein Wert), text, tip, hi}], max}
  function ranking(o) {
    var rows = o.rows || [], mx = o.max != null ? o.max : Math.max.apply(null, rows.map(function (r) { return r.v || 0; }).concat([1e-9]));
    return '<div class="rank">' + rows.map(function (r) {
      var pct = r.v == null ? 0 : Math.max(r.v > 0 ? 2 : 0, r.v / mx * 100);
      return '<div class="rk' + (r.hi ? ' hi' : '') + '" data-tip="' + e(r.tip) + '"><span class="n">' + e(r.name) + '</span><span class="bar"><i style="width:' + f(pct) + '%"></i></span><span class="p">' + (r.v == null ? '–' : e(r.text)) + '</span></div>';
    }).join('') + '</div>';
  }

  // ---------- Scheibe mit Treffern je Feld ----------
  // o: {sectors:[20,1,18,...], counts:{zahl:anzahl, 25:bull}, bull50, label}
  function board(o) {
    var sec = o.sectors, cnt = o.counts || {}, R0 = 24, R1 = 100, i, tot = 0, mx = 0;
    sec.forEach(function (n) { var c = cnt[n] || 0; tot += c; if (c > mx) mx = c; });
    var b25 = cnt[25] || 0, b50 = o.bull50 || 0; tot += b25 + b50;
    mx = Math.max(mx, b25, b50, 1);
    var pc = function (c) { return tot ? Math.round(c / tot * 1000) / 10 : 0; };
    var s = svgOpen(240, 240, o.label).replace('viewBox="0 0 240 240"', 'viewBox="-120 -120 240 240"') + '<circle r="102" class="bd-bg"/>';
    var P = function (r, a) { var t = a * Math.PI / 180; return f(r * Math.sin(t)) + ' ' + f(-r * Math.cos(t)); };
    for (i = 0; i < sec.length; i++) {
      var n = sec[i], c = cnt[n] || 0, a0 = i * 18 - 9, a1 = a0 + 18, am = i * 18, op = c ? 0.16 + 0.84 * c / mx : 0;
      s += '<g class="sec-w" data-tip="' + e(c + (c === 1 ? ' Treffer' : ' Treffer') + ' (' + de(pc(c), 1) + ' %)\nFeld ' + n) + '">' +
        '<path class="wedge" d="M' + P(R0, a0) + 'L' + P(R1, a0) + 'A' + R1 + ' ' + R1 + ' 0 0 1 ' + P(R1, a1) + 'L' + P(R0, a1) + 'A' + R0 + ' ' + R0 + ' 0 0 0 ' + P(R0, a0) + 'Z"/>' +
        '<path class="wedge-fill" style="fill-opacity:' + f(op) + '" d="M' + P(R0, a0) + 'L' + P(R1, a0) + 'A' + R1 + ' ' + R1 + ' 0 0 1 ' + P(R1, a1) + 'L' + P(R0, a1) + 'A' + R0 + ' ' + R0 + ' 0 0 0 ' + P(R0, a0) + 'Z"/>' +
        '<text class="bv" x="' + P(86, am).split(' ')[0] + '" y="' + (parseFloat(P(86, am).split(' ')[1]) + 4) + '" text-anchor="middle">' + n + '</text></g>';
    }
    s += '<g data-tip="' + e(b25 + ' Treffer (' + de(pc(b25), 1) + ' %)\nBull 25') + '"><circle class="wedge" r="' + R0 + '"/><circle class="wedge-fill" r="' + R0 + '" style="fill-opacity:' + f(b25 ? 0.16 + 0.84 * b25 / mx : 0) + '"/></g>' +
      '<g data-tip="' + e(b50 + ' Treffer (' + de(pc(b50), 1) + ' %)\nBullseye') + '"><circle class="wedge" r="10"/><circle class="wedge-fill" r="10" style="fill-opacity:' + f(b50 ? 0.16 + 0.84 * b50 / mx : 0) + '"/></g>';
    return s + '</svg>';
  }

  // ---------- Werte als Tabelle ----------
  function table(headers, rows) {
    return '<details class="tbl"><summary>Werte als Tabelle</summary><table class="cmp"><tr>' + headers.map(function (x, k) { return '<th' + (k ? '' : '') + '>' + e(x) + '</th>'; }).join('') + '</tr>' +
      rows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + e(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></details>';
  }

  var api = { line: line, columns: columns, stacked: stacked, ranking: ranking, board: board, table: table, niceTicks: niceTicks, esc: e };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DartCharts = api;
})(typeof self !== 'undefined' ? self : this);
