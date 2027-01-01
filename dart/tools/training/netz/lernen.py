"""Lernt ein kleines neuronales Netz, das Pfeilspitzen findet.

  python lernen.py <Code>            alles: laden, lernen, vergleichen, ausgeben
  python lernen.py <Code> --kurz     nur ein schneller Probelauf

Eingabe ist die Scheibe von vorn (512 x 512, 440 mm breit) jetzt und vorher, Ausgabe eine Karte mit den neuen Spitzen.
Geprüft wird fünffach: Jedes Bild wird einmal von einem Netz beurteilt, das es nie gesehen hat.
"""
import sys, os, io, json, re, math, time, base64, zipfile, argparse, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image
import webbrowser
import torch, torch.nn as nn, torch.nn.functional as F
from seite import Seite

HIER = os.path.dirname(os.path.abspath(__file__))
SEITE = 'https://blackphoenix6.github.io/Handyapps/'
N, MM = 512, 440 / 512          # Bildgröße und mm je Bildpunkt
TEILE = 5
SICHER = .35                    # ab dieser Sicherheit gilt ein Fund auf der Verlaufsseite
SEKTOR = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5]


# ---------- Bilder holen ----------
def hole(url):
    for v in range(5):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers={'Referer': 'https://blackphoenix6.github.io/'}), timeout=60).read().decode('utf8')
        except Exception as e:
            if v == 4: raise
            time.sleep(2 * v + 1)


def laden(code):
    cfg = hole(SEITE + 'firebase-config.js')
    wert = lambda k: re.search(k + r": '([^']+)'", cfg).group(1)
    basis = f"https://firestore.googleapis.com/v1/projects/{wert('projectId')}/databases/(default)/documents/protokolle/{code}/e"
    key = 'key=' + wert('apiKey')
    docs, seite = [], ''
    while True:
        j = json.loads(hole(f'{basis}?pageSize=300&mask.fieldPaths=o&{key}' + ('&pageToken=' + urllib.parse.quote(seite) if seite else '')))
        docs += j.get('documents', []); seite = j.get('nextPageToken', '')
        if not seite: break
    ordner = os.path.join(HIER, 'daten', 'protokoll'); os.makedirs(ordner, exist_ok=True)

    def eins(d):
        name = d['name'].split('/')[-1]
        datei = os.path.join(ordner, re.sub(r'\W', '_', name) + '_' + re.sub(r'\D', '', d['updateTime']) + '.json')
        if not os.path.exists(datei):
            t = json.loads(hole(f'{basis}/{urllib.parse.quote(name)}?{key}'))['fields']['j']['stringValue']
            with open(datei + '.neu', 'w', encoding='utf8') as f: f.write(t)
            os.replace(datei + '.neu', datei)
        with open(datei, encoding='utf8') as f: return json.load(f)
    with ThreadPoolExecutor(8) as ex: teile = list(ex.map(eins, docs))
    log = {}
    for e in sorted((e for t in teile for e in (t['log'] if 'log' in t else [t])), key=lambda e: bool(e.get('img'))): log[e['id']] = e
    return log


# ---------- Geometrie, wie in core.js ----------
def homographie(src, dst):
    A, b = [], []
    for (x, y), (u, v) in zip(src, dst):
        A += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]; b += [u, v]
    return np.append(np.linalg.solve(np.array(A, float), np.array(b, float)), 1).reshape(3, 3)


def kalibriert(pts):
    ziel = [(170 * math.sin(math.radians(a)), -170 * math.cos(math.radians(a))) for a in KAL]
    return homographie([(p['x'], p['y']) for p in pts], ziel)


def anwenden(H, x, y):
    w = H @ np.array([x, y, 1.0]); return w[0] / w[2], w[1] / w[2]


def feld(x, y, ringe=None):
    r = math.hypot(x, y)
    if ringe and r >= 15.9:
        aus = lambda f: f[0] + f[1] * (-y / r) + f[2] * (x / r)
        t, d = aus(ringe['t']), aus(ringe['d']); a, b = 103 + t, 166 + d
        r -= t * (r - 15.9) / (a - 15.9) if r < a else t + (d - t) * (r - a) / (b - a) if r < b else d
    if r <= 6.35: return 'D25'
    if r <= 15.9: return 'S25'
    if r > 170: return 'Fehl'
    n = SEKTOR[int(((math.degrees(math.atan2(x, -y)) + 369) % 360) // 18)]
    return ('T' if 99 <= r <= 107 else 'D' if r >= 162 else 'S') + str(n)


def vorbereiten(log):
    """Beide Bilder gerade ziehen: 1 Bildpunkt = 440/512 mm, Scheibenmitte in der Bildmitte"""
    tips = {}
    for t in sorted((e for e in log.values() if e['kind'] == 'tip'), key=lambda e: e['ts']): tips[t['of']] = t
    with open(os.path.join(HIER, 'korrektur.json'), encoding='utf8') as f: fest = json.load(f)      # falsch gesetzte Punkte: richtige Lage in mm, null = Bild weglassen
    liste = []
    for i, t in tips.items():
        if i in fest and fest[i] is None: continue
        e = log.get(i)
        if not e or not e.get('img') or not e['img'].get('ref'): continue
        p = [a['tip'] for a in t['tips'] if a.get('tip')] if t.get('tips') else [t['tip']] if t.get('tip') else []
        einzeln = []
        for a in p:                       # derselbe Pfeil aus Versehen zweimal markiert
            if all(math.dist(a, b) > 4 for b in einzeln): einzeln.append(a)
        if not einzeln and not t.get('none'): continue
        # Steck-Foto mit weniger als drei Spitzen: Es steckt womöglich noch ein nicht markierter Pfeil im Bild
        H = kalibriert(e['img']['pts'])
        liste.append(dict(id=i, ts=e['ts'], art=e['kind'], licht=e.get('lamp') or 'früher', pfeile=e.get('art') or '?', ringe=e.get('rings'),
                          mm=[anwenden(H, *a) for a in einzeln], H=H, img=e['img'], offen=e['kind'] == 'steck' and len(einzeln) < 3))
    for e in liste:
        if e['id'] in fest: e['mm'] = [tuple(p) for p in fest[e['id']]]
    liste.sort(key=lambda e: e['ts'])

    def eins(e):
        Z = np.linalg.inv(e['H']) @ np.array([[MM, 0, -N / 2 * MM + MM / 2], [0, MM, -N / 2 * MM + MM / 2], [0, 0, 1]]); Z /= Z[2, 2]
        out = []
        for k in ('cur', 'ref'):
            im = Image.open(io.BytesIO(base64.b64decode(e['img'][k].split(',', 1)[1]))).convert('RGB')
            # PIL rechnet mit Bildpunktmitten bei +0,5
            V = np.array([[1, 0, .5], [0, 1, .5], [0, 0, 1]]) @ Z @ np.array([[1, 0, -.5], [0, 1, -.5], [0, 0, 1]]); V /= V[2, 2]
            out.append(np.asarray(im.transform((N, N), Image.Transform.PERSPECTIVE, V.flatten()[:8].tolist(), Image.Resampling.BICUBIC)))
        return np.concatenate(out, 2).transpose(2, 0, 1)
    with ThreadPoolExecutor(8) as ex: X = np.stack(list(ex.map(eins, liste)))
    for e in liste:
        e['px'] = [((x / MM) + N / 2 - .5, (y / MM) + N / 2 - .5) for x, y in e['mm']]; del e['img'], e['H']
    return X, liste


# ---------- Netz ----------
def block(a, b, s=1):
    return nn.Sequential(nn.Conv2d(a, b, 3, s, 1, bias=False), nn.BatchNorm2d(b), nn.ReLU(True), nn.Conv2d(b, b, 3, 1, 1, bias=False), nn.BatchNorm2d(b), nn.ReLU(True))


class Netz(nn.Module):
    """Kleines U-Netz: 6 x 512 x 512 (jetzt, vorher, Werte 0 bis 255) -> 1 x 256 x 256 (Wahrscheinlichkeit je Stelle)"""
    def __init__(s, b=(16, 32, 48, 80, 112, 128)):
        super().__init__()
        s.ein = nn.Sequential(nn.Conv2d(9, b[0], 5, 2, 2, bias=False), nn.BatchNorm2d(b[0]), nn.ReLU(True))
        s.ab = nn.ModuleList(block(b[i], b[i + 1], 2) for i in range(5))
        s.auf = nn.ModuleList(block(b[i + 1] + b[i], b[i]) for i in range(5))
        s.aus = nn.Conv2d(b[0], 1, 1); nn.init.constant_(s.aus.bias, -5)

    def roh(s, x):
        x = x / 127.5 - 1; x = torch.cat([x, x[:, :3] - x[:, 3:]], 1)
        h = [s.ein(x)]
        for a in s.ab: h.append(a(h[-1]))
        y = h[5]
        for i in range(4, -1, -1): y = s.auf[i](torch.cat([F.interpolate(y, scale_factor=2.0, mode='bilinear', align_corners=False), h[i]], 1))
        return s.aus(y)

    def forward(s, x): return torch.sigmoid(s.roh(x))


class Blick:
    """Hält für die Verlaufsseite fest, wie stark ausgewählte Verbindungen sind (je Schicht 8 Kanäle)"""
    def __init__(s, netz, name, runden):
        s.w = [netz.ein[0].weight] + [a[0].weight for a in netz.ab] + [a[0].weight for a in reversed(netz.auf)] + [netz.aus.weight]
        # Aufwärts stecken im Eingang zuerst die Kanäle von unten, dann die Abkürzung aus dem Abstieg
        s.haupt = [w.shape[1] for w in s.w]
        for i in range(6, 11): s.haupt[i] = s.w[i - 1].shape[0]
        wahl = lambda n: [int(round(k)) for k in np.linspace(0, n - 1, min(8, n))]
        s.kanal = [list(range(9))] + [wahl(w.shape[0]) for w in s.w]; s.start = [w.detach().clone() for w in s.w]; s.alle = max(1, runden // 80)
        s.d = dict(name=name, kanal=s.kanal, zahl=[9] + [w.shape[0] for w in s.w], runde=[], linien=[], bogen=[], neu=[]); s.merken(0)

    def merken(s, runde):
        if runde % s.alle and runde > 2: return
        li, bo, neu = [], [], []
        with torch.no_grad():
            for i, w in enumerate(s.w):
                v = w[s.kanal[i + 1]][:, s.kanal[i]].float(); f = math.sqrt(w.shape[2] * w.shape[3])
                li.append([round(x, 4) for x in (v.flatten(2).norm(dim=2) / f * torch.where(v.sum((2, 3)) < 0, -1., 1.)).flatten().tolist()])
                if 6 <= i <= 10: bo.append(round(float(w[:, s.haupt[i]:].pow(2).mean().sqrt()), 4))
                neu.append(round(100 * float((w - s.start[i]).norm() / s.start[i].norm())))
        s.d['runde'].append(runde); s.d['linien'].append(li); s.d['bogen'].append(bo); s.d['neu'].append(neu)


# ---------- Bilder verändern, damit das Netz mit anderem Licht und Blickwinkel klarkommt ----------
def verwandeln(x, px, offen, g):
    B, dev = len(x), x.device
    z = lambda a, b, *f: torch.rand(f or (B,), device=dev, generator=g) * (b - a) + a
    x = x.float()
    w, m, tx, ty = z(-.14, .14), z(.92, 1.08), z(-.05, .05), z(-.05, .05); sp = torch.where(z(0, 1) < .5, -1., 1.)
    c, s, o = torch.cos(w) / m, torch.sin(w) / m, torch.zeros(B, device=dev)
    T = torch.stack([torch.stack([c * sp, -s, tx], 1), torch.stack([s * sp, c, ty], 1)], 1)      # Ausgabe -> Eingabe
    # Das Vorher-Bild liegt nie ganz genau auf dem neuen
    v = torch.where(z(0, 1) < .7, 1., 2.5); R = T.clone(); R[:, 0, 2] += z(-.004, .004) * v; R[:, 1, 2] += z(-.004, .004) * v
    R[:, 0, 0] *= 1 + z(-.003, .003); R[:, 1, 1] *= 1 + z(-.003, .003)
    zieh = lambda b, M: F.grid_sample(b, F.affine_grid(M, b.shape, align_corners=False), align_corners=False)
    a, r = zieh(x[:, :3], T), zieh(x[:, 3:], R)
    Ti = torch.linalg.inv(T[:, :, :2]); ziel = []
    for i, p in enumerate(px):
        q = []
        for u in p:
            e = torch.tensor([(u[0] + .5) / N * 2 - 1, (u[1] + .5) / N * 2 - 1], device=dev, dtype=torch.float32); q.append((((Ti[i] @ (e - T[i, :, 2])) + 1) * N / 2 - .5).tolist())
        ziel.append(q)
    # Helligkeit und Farbe: gemeinsam stark (Abend, andere Lampe), zwischen den Bildern leicht
    gem = torch.exp(z(-1.1, .35)).view(B, 1, 1, 1) * torch.exp(z(-.18, .18, B, 3, 1, 1)); gam = torch.exp(z(-.25, .25)).view(B, 1, 1, 1)
    def licht(b, f): return 255 * ((b.clamp(0, 255) / 255) ** gam * f).clamp(0, 1)
    a = licht(a, gem * torch.exp(z(-.12, .12, B, 1, 1, 1))); r = licht(r, gem * torch.exp(z(-.12, .12, B, 1, 1, 1)))
    # Weicher Schattenfleck im neuen Bild
    gr = F.interpolate(z(-1, 1, B, 1, 5, 5), (N, N), mode='bicubic', align_corners=False); a = a * (1 - .45 * (gr.clamp(0, 1)) * (z(0, 1) < .4).view(B, 1, 1, 1))
    st = z(0, 7).view(B, 1, 1, 1); a = a + torch.randn_like(a) * st; r = r + torch.randn_like(r) * st
    fall = z(0, 1).tolist()
    for i in range(B):
        if fall[i] < .07: r[i] = a[i] + torch.randn_like(a[i]) * 3; ziel[i] = []; offen[i] = False            # nichts passiert
        elif fall[i] < .13 and not offen[i]: a[i], r[i] = r[i].clone(), a[i].clone(); ziel[i] = []               # Pfeil gezogen
        elif fall[i] < .19: a[i] = F.avg_pool2d(a[i][None], 3, 1, 1)[0]; r[i] = F.avg_pool2d(r[i][None], 3, 1, 1)[0]    # unscharf
    return torch.cat([a, r], 1).clamp(0, 255), ziel


def karte(ziel, dev, sig=1.6):
    n = N // 2; g = torch.arange(n, device=dev).float(); K = torch.zeros(len(ziel), 1, n, n, device=dev)
    for i, p in enumerate(ziel):
        for x, y in p:
            x, y = (x + .5) / 2 - .5, (y + .5) / 2 - .5
            e = torch.exp(-((g[None] - x) ** 2 + (g[:, None] - y) ** 2) / (2 * sig * sig))
            if 0 <= round(x) < n and 0 <= round(y) < n: e[round(y), round(x)] = 1.
            K[i, 0] = torch.maximum(K[i, 0], e)
    return K


def verlust(l, K, offen):
    l = l.float(); p = torch.sigmoid(l).clamp(1e-5, 1 - 1e-5); pos = K >= .999
    gew = torch.ones(len(K), device=K.device); gew[torch.tensor(offen, device=K.device)] = .1
    v = -(pos * (1 - p) ** 2 * torch.log(p) * 1.0).sum((1, 2, 3)) - ((~pos) * (1 - K) ** 4 * p ** 2 * torch.log(1 - p)).sum((1, 2, 3)) * gew
    # Lage genauer: in der Nähe der Spitze auch die Form der Karte treffen
    v = v + ((K > .05) * (p - K) ** 2).sum((1, 2, 3)) * .3
    return v.sum() / max(1, int(pos.sum()))


def spitzen(k, anz, schwelle=.05):
    """Hügel in der Karte -> [(Wert, x, y)] in Bildpunkten des 512er-Bildes"""
    k = k.copy(); out = []
    for _ in range(anz):
        j = int(k.argmax()); y, x = divmod(j, k.shape[1]); v = float(k[y, x])
        if v < schwelle: break
        y0, y1, x0, x1 = max(0, y - 2), y + 3, max(0, x - 2), x + 3; a = k[y0:y1, x0:x1]; s = a.sum()
        cy = (a.sum(1) * np.arange(y0, y0 + a.shape[0])).sum() / s; cx = (a.sum(0) * np.arange(x0, x0 + a.shape[1])).sum() / s
        out.append((v, cx * 2 + .5, cy * 2 + .5)); k[max(0, y - 5):y + 6, max(0, x - 5):x + 6] = 0
    return out


# ---------- Lernen ----------
def lernen(X, L, nummern, runden, stapel, dev, name, start, seite, te=(), app=None):
    torch.manual_seed(1); rnd = np.random.default_rng(1); g = torch.Generator(dev).manual_seed(1)
    netz = Netz().to(dev); ruhig = Netz().to(dev); ruhig.load_state_dict(netz.state_dict())
    blick = Blick(netz, name, runden); seite.netz = blick.d
    schritte = max(1, len(nummern) // stapel); opt = torch.optim.AdamW(netz.parameters(), 2e-3, weight_decay=1e-2)
    plan = torch.optim.lr_scheduler.OneCycleLR(opt, 2e-3, total_steps=runden * schritte, pct_start=.15)
    amp = dev == 'cuda'; sk = torch.amp.GradScaler('cuda', enabled=amp); n = 0; t0 = time.time()
    seite.status = name + ' lernt'; seite.fehler[name] = []
    if len(te): seite.treffer[name] = []
    for r in range(runden):
        netz.train(); folge = rnd.permutation(nummern); sm = 0.
        for k in range(schritte):
            b = folge[k * stapel:(k + 1) * stapel]; offen = [L[i]['offen'] for i in b]
            x, ziel = verwandeln(torch.from_numpy(X[b]).to(dev), [L[i]['px'] for i in b], offen, g)
            with torch.autocast(dev, enabled=amp): l = netz.roh(x)
            v = verlust(l, karte(ziel, dev), offen)
            opt.zero_grad(set_to_none=True); sk.scale(v).backward(); sk.unscale_(opt); nn.utils.clip_grad_norm_(netz.parameters(), 5.); sk.step(opt); sk.update(); plan.step()
            n += 1; d = min(.998, n / (n + 20)); sm += float(v.detach())
            with torch.no_grad():
                for p, q in zip(ruhig.state_dict().values(), netz.state_dict().values()):
                    if p.dtype.is_floating_point: p.mul_(d).add_(q, alpha=1 - d)
                    else: p.copy_(q)
        blick.merken(r + 1); seite.schritt += 1; seite.fehler[name].append((r + 1, sm / schritte))
        if len(te) and ((r + 1) % max(1, runden // 16) == 0 or r + 1 == runden):
            l = [L[i] for i in te if L[i]['id'] in app]; f = sicher(beurteilen(ruhig.eval(), X, L, te, dev)); z = zaehlen(l, f); seite.zwischen = [zeile_fuer_seite(e, f[e['id']], app[e['id']]) for e in l]
            seite.treffer[name].append((r + 1, round(100 * z['Feld'] / max(1, z['Spitzen']), 1)))
        seite.schreiben()
        if r == 1 or (r + 1) % max(1, runden // 8) == 0:
            je = (time.time() - t0) / (r + 1)
            print(f'  {name}: Runde {r + 1}/{runden}, Fehler {sm / schritte:.2f}, noch etwa {je * (runden - r - 1) / 60:.0f} min für dieses Netz, bisher insgesamt {(time.time() - start) / 60:.0f} min', flush=True)
    return ruhig.eval()


def sicher(funde): return {k: [q[1:] for q in f if q[0] >= SICHER] for k, f in funde.items()}


def beurteilen(netz, X, L, nummern, dev):
    out = {}
    with torch.no_grad():
        for i in nummern:
            k = netz(torch.from_numpy(X[i:i + 1]).to(dev).float())[0, 0].cpu().numpy()
            out[L[i]['id']] = [(v, (x + .5 - N / 2) * MM, (y + .5 - N / 2) * MM) for v, x, y in spitzen(k, 3 if L[i]['art'] == 'steck' else 1)]
    return out


# ---------- Vergleich mit der jetzigen App ----------
def zuordnen(e, f):
    """Funde [(x, y)] den Spitzen zuordnen, nächste zuerst: (Paare (Fund, Spitze, mm), nicht gefundene Spitzen, übrige Funde)"""
    paare, fi, rj = [], set(), set()
    for d, i, j in sorted((math.dist(a, b), i, j) for i, a in enumerate(f) for j, b in enumerate(e['mm'])):
        if i not in fi and j not in rj: fi.add(i); rj.add(j); paare.append((f[i], e['mm'][j], d))
    return paare, [b for j, b in enumerate(e['mm']) if j not in rj], len(f) - len(fi)


def zaehlen(L, funde):
    """Funde je Bild als [(x, y)] in mm -> Zahlen"""
    z = dict(Spitzen=0, Feld=0, falsch=0, nicht=0, genau=0, leer=0, blind=0, weg=[])
    for e in L:
        paare, fehlt, mehr = zuordnen(e, funde[e['id']]); z['Spitzen'] += len(e['mm']); z['nicht'] += len(fehlt)
        if not e['mm']: z['leer'] += 1; z['blind'] += mehr > 0
        for a, b, d in paare: z['weg'].append(d); z['genau'] += d <= 3; z['Feld' if feld(*a, e['ringe']) == feld(*b, e['ringe']) else 'falsch'] += 1
    return z


def zeile_fuer_seite(e, ki, app):
    def w(f):
        paare, fehlt, mehr = zuordnen(e, f); g = lambda p: [round(float(p[0]), 1), round(float(p[1]), 1), feld(*p, e['ringe'])]
        return dict(paare=[g(b) + g(a) + [round(float(d), 2)] for a, b, d in paare], fehlt=[g(b) for b in fehlt], zuviel=mehr)
    return dict(a=e['art'], l=e['licht'], p=e['pfeile'], ki=w(ki), app=w(app))


def bericht(L, netz, app, schwelle):
    nf = {k: [(x, y) for v, x, y in f if v >= schwelle] for k, f in netz.items()}; zeilen = []
    def zeile(name, l):
        for wer, f in (('App jetzt', app), ('Netz', nf)):
            z = zaehlen(l, f); s = max(1, z['Spitzen'])
            zeilen.append(f"{name:<26}{wer:<10}{z['Spitzen']:>5} Spitzen | Feld richtig {z['Feld']:>4} ({100 * z['Feld'] / s:3.0f} %) | falsches Feld {z['falsch']:>3} | nicht gefunden {z['nicht']:>3} | auf 3 mm genau {z['genau']:>4} | ohne Pfeil: {z['blind']} von {z['leer']} falsch gemeldet")
    zeile('Alle Bilder', L); zeile('Würfe', [e for e in L if e['art'] != 'steck']); zeile('Steck-Fotos', [e for e in L if e['art'] == 'steck'])
    for k in sorted({(e['licht'], e['pfeile']) for e in L}): zeile(f'Licht {k[0]}, Pfeile {k[1]}', [e for e in L if (e['licht'], e['pfeile']) == k])
    return '\n'.join(zeilen)


def zeigen(seite, X, L, funde, app):
    """Bisher geprüfte Bilder und Beispiele auf die Verlaufsseite bringen"""
    V = [i for i, e in enumerate(L) if e['id'] in funde and e['id'] in app]; nf = sicher(funde)
    seite.zwischen = []; seite.zeilen = [zeile_fuer_seite(L[i], nf[L[i]['id']], app[L[i]['id']]) for i in V]
    def schlimm(e): z = zaehlen([e], nf); return 1000 * (z['nicht'] + z['blind']) + max(z['weg'], default=0)
    folge = sorted(V, key=lambda i: -schlimm(L[i])); folge = folge[:12] + folge[12::max(1, len(folge) // 8)][:8]; seite.bilder = []
    for i in folge:
        e = L[i]; f = nf[e['id']]; z = zaehlen([e], nf); namen = lambda l: ', '.join(feld(*p, e['ringe']) for p in l)
        seite.bilder.append(seite.bild(X[i][:3], e['px'], [(x / MM + N / 2 - .5, y / MM + N / 2 - .5) for x, y in f], 'Du: ' + (namen(e['mm']) or 'kein neuer Pfeil'), 'KI: ' + (namen(f) or 'nichts gefunden') + (f", {max(z['weg']):.1f} mm daneben".replace('.', ',') if z['weg'] else '') + time.strftime(', Bild vom %d.%m. um %H:%M', time.localtime(e['ts'] / 1000))))
    seite.schreiben(True)


def main():
    a = argparse.ArgumentParser(); a.add_argument('code'); a.add_argument('--kurz', action='store_true'); a.add_argument('--runden', type=int, default=160); a.add_argument('--stapel', type=int, default=12); a.add_argument('--teile', type=int, default=TEILE); a.add_argument('--cpu', action='store_true'); o = a.parse_args()
    dev = 'cuda' if torch.cuda.is_available() and not o.cpu else 'cpu'
    print('Rechnet auf:', torch.cuda.get_device_name(0) if dev == 'cuda' else 'PROZESSOR (sehr langsam, die Grafikkarte wurde nicht gefunden)', flush=True)
    if dev == 'cpu' and not (o.kurz or o.cpu): sys.exit('Abbruch: Ohne Grafikkarte dauert das zu lange. Siehe Anleitung, Abschnitt „Wenn etwas nicht klappt“.')
    if os.name == 'nt':                                                        # Windows soll währenddessen nicht schlafen gehen
        import ctypes; ctypes.windll.kernel32.SetThreadExecutionState(0x80000001)
    if dev == 'cuda': torch.backends.cudnn.benchmark = True
    runden = 2 if o.kurz else o.runden; teile = 1 if o.kurz else o.teile; seite = Seite([f'Prüfung {t + 1}' for t in range(teile)] + ['Endgültiges Netz'], runden)
    print('Den Verlauf siehst du hier:', seite.datei, flush=True)
    if not o.cpu: webbrowser.open('file:///' + seite.datei.replace(os.sep, '/').lstrip('/'))
    print('Lade Bilder ...', flush=True); X, L = vorbereiten(laden(o.code))
    print(f"{len(L)} geprüfte Bilder, {sum(len(e['mm']) for e in L)} Spitzen", flush=True)
    with open(os.path.join(HIER, 'app_stand.json'), encoding='utf8') as f: app = json.load(f)
    start = seite.start = time.time(); funde = {}
    appf = {k: [tuple(p) for p in f] for k, f in app['funde'].items()}; z = zaehlen([e for e in L if e['id'] in appf], appf); seite.app = 100 * z['Feld'] / max(1, z['Spitzen'])
    seite.info = [['Geprüfte Bilder', str(len(L))], ['Markierte Spitzen', str(sum(len(e['mm']) for e in L))], ['Bilder ohne neuen Pfeil', str(sum(not e['mm'] for e in L))], ['Größe des Netzes', f'{sum(p.numel() for p in Netz().parameters()):,} Werte'.replace(',', '.')], ['Runden je Netz', str(runden)], ['Rechnet auf', torch.cuda.get_device_name(0) if dev == 'cuda' else 'Prozessor'], ['Vergleich mit', f"App-Version {app['version']}"]]
    gruppe = np.arange(len(L)) // 12 % TEILE                                   # benachbarte Bilder bleiben zusammen
    for t in range(teile):
        te = np.where(gruppe == t)[0]; netz = lernen(X, L, np.where(gruppe != t)[0], runden, o.stapel, dev, f'Prüfung {t + 1}/{teile}', start, seite, te, appf); funde.update(beurteilen(netz, X, L, te, dev)); zeigen(seite, X, L, funde, appf)
    V = [e for e in L if e['id'] in funde and e['id'] in app['funde']]          # nur Bilder, zu denen es beide Ergebnisse gibt
    text = f"App-Version {app['version']}, {len(V)} Bilder, jedes von einem Netz beurteilt, das es nicht kannte\n\n" + '\n\n'.join(f'Ab Sicherheit {s}:\n' + bericht(V, funde, appf, s) for s in (.2, .35, .5))
    print('\n' + text + '\n', flush=True)
    netz = lernen(X, L, np.arange(len(L)), runden, o.stapel, dev, 'Endgültiges Netz', start, seite).cpu()
    ziel = os.path.join(HIER, 'ergebnis'); os.makedirs(ziel, exist_ok=True); p = lambda n: os.path.join(ziel, n)
    with open(p('bericht.txt'), 'w', encoding='utf8') as f: f.write(text + f'\n\nRunden {runden}, Stapel {o.stapel}, {(time.time() - start) / 60:.0f} min auf {dev}\n')
    with open(p('funde.json'), 'w', encoding='utf8') as f: json.dump({k: [[round(float(c), 3) for c in q] for q in v] for k, v in funde.items()}, f)
    torch.save(netz.state_dict(), p('netz.pt'))
    try: torch.onnx.export(netz, (torch.zeros(1, 6, N, N),), p('netz.onnx'), input_names=['bilder'], output_names=['karte'], opset_version=17, dynamo=False)
    except Exception as e: print('netz.onnx ließ sich nicht schreiben, netz.pt reicht aber aus:', e)
    with open(p('netz.onnx'), 'rb') if os.path.exists(p('netz.onnx')) else io.BytesIO() as f: print(f'netz.onnx: {len(f.read()) / 1e6:.1f} MB')
    seite.fertig = True; seite.status = f'Fertig nach {(time.time() - start) / 60:.0f} Minuten. Schick die Datei ergebnis.zip in den Darts-Chat.'; seite.schreiben()
    with zipfile.ZipFile(os.path.join(HIER, 'ergebnis.zip'), 'w', zipfile.ZIP_DEFLATED) as z:
        for n in os.listdir(ziel): z.write(p(n), n)
        z.writestr('verlauf.html', seite.einzeln())
    print(f'FERTIG nach {(time.time() - start) / 60:.0f} Minuten. Schick die Datei {os.path.join(HIER, "ergebnis.zip")} in den Darts-Chat.')


KAL = (9, 99, 189, 279)
if __name__ == '__main__': main()
