/* Rechnet das Netz im Hintergrund, damit Kamera und Anzeige nicht stocken */
importScripts('vendor/ort/ort.wasm.min.js');
ort.env.wasm.wasmPaths = new URL('vendor/ort/', self.location.href).href;
ort.env.wasm.numThreads = 1;
var n = 512 * 512, netz = ort.InferenceSession.create('netz.onnx').then(function (s) {
  return s.run({ bilder: new ort.Tensor('float32', new Float32Array(6 * n), [1, 6, 512, 512]) }).then(function () { postMessage({ ready: true }); return s; });
});
netz.catch(function (e) { postMessage({ error: String(e) }); });
onmessage = function (e) {
  var m = e.data, x = new Float32Array(6 * n); x.set(m.a); x.set(m.b, 3 * n);
  netz.then(function (s) { return s.run({ bilder: new ort.Tensor('float32', x, [1, 6, 512, 512]) }); })
    .then(function (r) { postMessage({ id: m.id, karte: r.karte.data }); }, function (err) { postMessage({ error: String(err) }); });
};
