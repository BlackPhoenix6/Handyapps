// node tools/voice/liste.js > liste.json : alle Aufnahmen, die neu gesprochen werden sollen. Alles mit Birgit bleibt, wie es ist.
const fs = require('fs'), path = require('path'), X = require('../../extras.js');
const map = JSON.parse(fs.readFileSync(path.join(__dirname, '../../voice/clips.json')));
const NAMEN = ['Arthur', 'Zoe', 'Ilja', 'Levi', 'Felix', 'Jonah', 'Sasha', 'Renate'].concat(process.argv.slice(2));
const E = ['null', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn'], Z = ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];
function wort(n) { if (n >= 100) return 'hundert' + (n > 100 ? wort(n - 100) : ''); if (n < 20) return E[n]; const e = n % 10; return (e ? (e === 1 ? 'ein' : E[e]) + 'und' : '') + Z[Math.floor(n / 10)]; }
const keys = new Set(Object.keys(map).filter(k => !k.startsWith('b:') && !/Birgit/.test(k)));
for (const n of NAMEN) { keys.add(n + ' ist dran!'); for (const k in X.TALK.fav) for (const t of X.TALK.fav[k]) keys.add(X.clips(t, n, 60).pop()); }
const out = [...keys].map((k, i) => { const w = /^\d+$/.test(k) ? wort(+k) : null; return { datei: String(i).padStart(4, '0') + '.mp3', key: k, text: w ? w[0].toUpperCase() + w.slice(1) + '.' : k }; });
if (require.main === module) console.log(JSON.stringify(out, null, 1));
module.exports = { out, wort };
