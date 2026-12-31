// Holt ein geteiltes Fehlerprotokoll ab: node tools/fetch-log.js <Code> <Zieldatei.json>
// Danach zum Beispiel: node tools/replay.js <Zieldatei.json>
const fs = require('fs'), path = require('path');
const [code, out] = process.argv.slice(2);
if (!/^[0-9a-f]{32}$/.test(code || '') || !out) { console.error('Aufruf: node tools/fetch-log.js <Code> <Zieldatei.json>'); process.exit(1); }
const src = fs.readFileSync(path.join(__dirname, '../firebase-config.js'), 'utf8'), get = k => (src.match(new RegExp(k + ": '([^']+)'")) || [])[1];
const host = process.env.FIRESTORE_URL || 'https://firestore.googleapis.com', project = process.env.FIRESTORE_PROJECT || get('projectId');
const base = `${host}/v1/projects/${project}/databases/(default)/documents/protokolle/${code}/e`, key = 'key=' + get('apiKey');
const cache = out + '.cache';   // schon geholte Bilder, damit jeder Abruf nur Neues lädt
async function load(u) {
  const r = await fetch(u, { headers: { Referer: 'https://blackphoenix6.github.io/' } }), j = await r.json();
  if (!r.ok) throw new Error(r.status + ' ' + (j.error && j.error.message)); return j;
}
(async () => {
  let page = '', info = {}, log = [], docs = [], neu = 0;
  do {   // erst nur die Namen, ohne Inhalt
    const j = await load(`${base}?pageSize=300&mask.fieldPaths=o&${key}${page && '&pageToken=' + encodeURIComponent(page)}`);
    docs = docs.concat(j.documents || []); page = j.nextPageToken || '';
  } while (page);
  fs.mkdirSync(cache, { recursive: true });
  const queue = docs.slice();
  await Promise.all([...Array(8)].map(async () => {
    for (let d; (d = queue.shift());) {
      const id = d.name.split('/').pop(), f = path.join(cache, encodeURIComponent(id) + '@' + d.updateTime.replace(/\D/g, '')); let t;
      if (fs.existsSync(f)) t = fs.readFileSync(f, 'utf8');
      else { t = (await load(`${base}/${encodeURIComponent(id)}?${key}`)).fields.j.stringValue; fs.writeFileSync(f, t); neu++; }
      const v = JSON.parse(t); if (v.log) { info = v.info || info; log = log.concat(v.log); } else log.push(v);
    }
  }));
  log = [...new Map(log.sort((a, b) => !!a.img - !!b.img).map(e => [e.id, e])).values()].sort((a, b) => a.ts - b.ts);
  fs.writeFileSync(out, JSON.stringify(Object.assign({ v: 1 }, info, { log })));
  console.log(log.length + ' Einträge, davon ' + log.filter(e => e.img).length + ' mit Bildern (' + neu + ' Teile neu geladen)');
})().catch(e => { console.error('Fehler:', e.message); process.exit(1); });
