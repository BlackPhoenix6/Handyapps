// node tools/voice/packen.js <liste.json> <Ordner mit den MP3s> : ersetzt die Aufnahmen in voice/clips.bin und clips.json.
// Clips, die nicht in der Liste stehen (alles mit Birgit), werden unverändert übernommen.
const fs = require('fs'), path = require('path'), V = path.join(__dirname, '../../voice/');
const [, , lf, dir, ziel] = process.argv, L = JSON.parse(fs.readFileSync(lf)), map = JSON.parse(fs.readFileSync(V + 'clips.json')), bin = fs.readFileSync(V + 'clips.bin');
const fehlt = L.filter(e => !fs.existsSync(path.join(dir, e.datei)) || fs.statSync(path.join(dir, e.datei)).size <= 500);
if (fehlt.length) { console.error('Es fehlen ' + fehlt.length + ' Aufnahmen, nichts geändert:', fehlt.slice(0, 10).map(e => e.datei + ' ' + e.key)); process.exit(1); }
const neu = new Map(L.map(e => [e.key, fs.readFileSync(path.join(dir, e.datei))])), teile = [], out = {}; let o = 0;
for (const k of new Set(Object.keys(map).concat([...neu.keys()]))) { const b = neu.get(k) || bin.subarray(map[k][0], map[k][0] + map[k][1]); out[k] = [o, b.length]; teile.push(b); o += b.length; }
const Z = ziel ? path.resolve(ziel) + '/' : V; fs.writeFileSync(Z + 'clips.bin', Buffer.concat(teile)); fs.writeFileSync(Z + 'clips.json', JSON.stringify(out));
console.log(Object.keys(out).length + ' Clips, davon neu ' + neu.size + ', ' + (o / 1e6).toFixed(1) + ' MB');
