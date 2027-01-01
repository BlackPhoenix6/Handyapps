"""Verlaufsseite: verlauf.html lädt verlauf_daten.js alle paar Sekunden nach, solange gelernt wird."""
import base64, io, json, os, time
from PIL import Image, ImageDraw

HIER = os.path.dirname(os.path.abspath(__file__))


def vorlage():
    with open(os.path.join(HIER, 'seite.html'), encoding='utf8') as f: t = f.read()
    css = ''
    for name, datei in (('Big Shoulders Display', 'big-shoulders-display-latin-wght-normal.woff2'), ('Hanken Grotesk', 'hanken-grotesk-latin-wght-normal.woff2')):
        for ordner in (os.path.join(HIER, 'fonts'), os.path.join(HIER, '..', '..', '..', 'fonts')):
            if os.path.exists(os.path.join(ordner, datei)):
                with open(os.path.join(ordner, datei), 'rb') as f: css += f"@font-face{{font-family:'{name}';src:url(data:font/woff2;base64,{base64.b64encode(f.read()).decode()}) format('woff2');font-weight:100 900}}"
                break
    return t.replace('/*SCHRIFT*/', css)


class Seite:
    def __init__(s, stufen, runden):
        s.datei, s.stufen, s.runden, s.start = os.path.join(HIER, 'verlauf.html'), stufen, runden, time.time()
        s.fehler, s.treffer, s.app, s.zeilen, s.zwischen, s.bilder, s.info, s.status, s.fertig, s.schritt, s.netz = {}, {}, None, [], [], [], [], 'Die Bilder werden geladen', False, 0, None
        s.datei_schreiben('verlauf_bilder.js', ''); s.schreiben(); s.datei_schreiben('verlauf.html', vorlage())

    def datei_schreiben(s, name, text):
        ziel = os.path.join(HIER, name)
        for _ in range(4):
            try:
                with open(ziel + '.neu', 'w', encoding='utf8') as f: f.write(text)
                os.replace(ziel + '.neu', ziel); return
            except OSError: time.sleep(.2)      # der Browser liest gerade

    def js(s, name, wert): return f'window.{name}=' + json.dumps(wert, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/') + ';'

    def schreiben(s, bilder=False):
        teil = s.schritt / max(1, len(s.stufen) * s.runden)
        s.daten = dict(stand=f'{time.time():.2f}', status=s.status, fertig=s.fertig, schritt=s.schritt, runden=s.runden, stufen=s.stufen, rest=(time.time() - s.start) * (1 - teil) / teil / 60 if s.schritt > 1 else None,
                       fehler=[[k, [[a, round(b, 3)] for a, b in v]] for k, v in s.fehler.items()], treffer=[[k, v] for k, v in s.treffer.items()], app=s.app, zeilen=s.zeilen + s.zwischen, info=s.info, bilder=bool(s.bilder))
        if bilder: s.datei_schreiben('verlauf_bilder.js', s.js('BILDER', s.bilder))
        s.datei_schreiben('verlauf_netz.js', s.js('NETZ', s.netz))
        s.datei_schreiben('verlauf_daten.js', s.js('DATEN', s.daten))

    def einzeln(s):
        """Fertige Seite als eine Datei zum Weitergeben"""
        return vorlage().replace('/*DATEN*/', 'window.FEST=true;' + s.js('DATEN', s.daten) + s.js('BILDER', s.bilder) + s.js('NETZ', s.netz))

    def bild(s, x, soll, ist, titel, text):
        """x: 3 x 512 x 512, soll und ist in Bildpunkten"""
        im = Image.fromarray(x.transpose(1, 2, 0)); p = soll + ist; cx, cy = (p[0] if p else (256, 256)); r = 75
        if len(p) > 2 or any(max(abs(a - cx), abs(b - cy)) > 60 for a, b in p): cx, cy, r = 256, 256, 256
        cx, cy = min(max(cx, r), 512 - r), min(max(cy, r), 512 - r); k = 360 / (2 * r)
        im = im.resize((360, 360), Image.Resampling.BICUBIC, (cx - r, cy - r, cx + r, cy + r)); d = ImageDraw.Draw(im); t = lambda q: ((q[0] + .5 - cx + r) * k, (q[1] + .5 - cy + r) * k)
        for q in soll: a, b = t(q); d.ellipse((a - 9, b - 9, a + 9, b + 9), outline=(0, 0, 0), width=4); d.ellipse((a - 8, b - 8, a + 8, b + 8), outline=(255, 255, 255), width=2)
        for q in ist:
            a, b = t(q)
            for f, w in (((0, 0, 0), 5), ((185, 150, 255), 2)): d.line((a - 12, b, a + 12, b), f, w); d.line((a, b - 12, a, b + 12), f, w)
        puffer = io.BytesIO(); im.save(puffer, 'JPEG', quality=82); return 'data:image/jpeg;base64,' + base64.b64encode(puffer.getvalue()).decode(), titel, text
