// Holt ein geteiltes Fehlerprotokoll ab: node tools/fetch-log.js <Code> <Zieldatei.json>
// Danach zum Beispiel: node tools/replay.js <Zieldatei.json>
const fs = require('fs'), path = require('path');
const [code, out] = process.argv.slice(2);
if (!/^[0-9a-f]{32}$/.test(code || '') || !out) { console.error('Aufruf: node tools/fetch-log.js <Code> <Zieldatei.json>'); process.exit(1); }
const src = fs.readFileSync(path.join(__dirname, '../firebase-config.js'), 'utf8'), get = k => (src.match(new RegExp(k + ": '([^']+)'")) || [])[1];
const host = process.env.FIRESTORE_URL || 'https://firestore.googleapis.com', project = process.env.FIRESTORE_PROJECT || get('projectId');
(async () => {
  let page = '', info = {}, log = [];
  do {
    const r = await fetch(`${host}/v1/projects/${project}/databases/(default)/documents/protokolle/${code}/e?pageSize=20&key=${get('apiKey')}${page && '&pageToken=' + encodeURIComponent(page)}`, { headers: { Referer: 'https://blackphoenix6.github.io/' } });
    const j = await r.json();
    if (!r.ok) throw new Error(r.status + ' ' + (j.error && j.error.message));
    for (const d of j.documents || []) { const v = JSON.parse(d.fields.j.stringValue); if (v.log) { info = v.info || info; log = log.concat(v.log); } else log.push(v); }
    page = j.nextPageToken || '';
  } while (page);
  log.sort((a, b) => a.ts - b.ts);
  fs.writeFileSync(out, JSON.stringify(Object.assign({ v: 1 }, info, { log })));
  console.log(log.length + ' Einträge, davon ' + log.filter(e => e.img).length + ' mit Bildern');
})().catch(e => { console.error('Fehler:', e.message); process.exit(1); });
