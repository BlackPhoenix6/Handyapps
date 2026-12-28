// Kleine Hülle um das Firebase-SDK. Bauen (in einem leeren Ordner außerhalb des Repos):
//   npm i firebase esbuild
//   NODE_PATH=node_modules npx esbuild <repo>/dart/tools/firebase-entry.js --bundle --minify --format=iife --target=es2020 --outfile=<repo>/dart/vendor/firebase.js
import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, GoogleAuthProvider, signInWithPopup, signInWithCredential, onAuthStateChanged, signOut } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, collection, doc, query, where, orderBy, getDocs, setDoc, writeBatch, serverTimestamp, Timestamp } from 'firebase/firestore/lite';

window.DartFirebase = function (config) {
  const app = initializeApp(config), auth = getAuth(app), db = getFirestore(app);
  if (config.emulator) { connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); connectFirestoreEmulator(db, '127.0.0.1', 8080); }
  auth.languageCode = 'de';
  const items = () => collection(db, 'users', auth.currentUser.uid, 'items');
  const enc = encodeURIComponent, dec = decodeURIComponent;
  return {
    onUser: cb => onAuthStateChanged(auth, u => cb(u ? { uid: u.uid, email: u.email } : null)),
    signIn: () => { const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); return signInWithPopup(auth, p); },
    signInTest: token => signInWithCredential(auth, GoogleAuthProvider.credential(token)),
    signOut: () => signOut(auth),
    async pull(since) {
      const s = await getDocs(since ? query(items(), where('u', '>', Timestamp.fromMillis(since)), orderBy('u')) : query(items(), orderBy('u')));
      return s.docs.map(d => { const v = d.data(); return { k: dec(d.id), j: v.j, del: v.del, u: v.u.toMillis() }; });
    },
    async push(rows) {
      const b = writeBatch(db), c = items();
      rows.forEach(r => b.set(doc(c, enc(r.k)), { j: r.j, del: r.del, u: serverTimestamp() }));
      await b.commit();
    },
    // Geteiltes Fehlerprotokoll unter einem zufälligen Code
    async logPut(code, k, j) { await setDoc(doc(db, 'protokolle', code, 'e', k), { j, o: auth.currentUser.uid, u: serverTimestamp() }); },
    async logDel(code, keys) {
      const c = collection(db, 'protokolle', code, 'e');
      if (!keys) keys = (await getDocs(c)).docs.map(d => d.id);
      for (let i = 0; i < keys.length; i += 400) { const b = writeBatch(db); keys.slice(i, i + 400).forEach(k => b.delete(doc(c, k))); await b.commit(); }
    },
    async wipe() {
      const s = await getDocs(items());
      for (let i = 0; i < s.docs.length; i += 400) { const b = writeBatch(db); s.docs.slice(i, i + 400).forEach(d => b.delete(d.ref)); await b.commit(); }
    }
  };
};
