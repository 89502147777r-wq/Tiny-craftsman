// Project persistence: IndexedDB on the device (typed arrays stored natively)
// and a portable JSON file (typed arrays as base64) for Blender / backups.
const DB = 'tiny-craftsman', STORE = 'projects', KEY = 'current';

// The slots (the owner, 2026-12-22: levels): the free building — '' , the keys as they always were («p:…», the old single record) —
// and a plot of its own for each level («s:<slot>:…»). One slot is open at a time (chosen before the game starts); a slot is
// never written or cleared from another one.
let _slot = '';
try { _slot = localStorage.getItem('tc-slot') || ''; } catch { /* no storage: the free one */ }
export const slot = () => _slot;
export function chooseSlot(name) { try { if (name) localStorage.setItem('tc-slot', name); else localStorage.removeItem('tc-slot'); } catch { /* private mode */ } }
const keyOf = (k) => (_slot ? `s:${_slot}:${k.slice(2)}` : k);   // ('p:…' → the slot's own)
export async function clearSlot(name) {
  if (!name) throw new Error('the free building is not cleared this way');
  const db = await openDB();
  await new Promise((res) => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).delete(IDBKeyRange.bound(`s:${name}:`, `s:${name}:\uffff`)); tx.oncomplete = res; tx.onerror = res; });
  db.close();
}

function openDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export async function saveLocal(project) {
  const db = await openDB();
  await new Promise((res, rej) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(project, KEY);
    tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error);
  });
  db.close();
}

export async function loadLocal() {
  if (_slot) return null;   // (the old single record: the free building's)
  try {
    const db = await openDB();
    const v = await new Promise((res, rej) => {
      const r = db.transaction(STORE).objectStore(STORE).get(KEY);
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    db.close();
    return v || null;
  } catch (e) {
    console.warn('IndexedDB unavailable', e);
    return null;
  }
}

export async function clearLocal() {
  const db = await openDB();
  await new Promise((res) => { const tx = db.transaction(STORE, 'readwrite'); const st = tx.objectStore(STORE); st.delete(IDBKeyRange.bound(keyOf('p:'), keyOf('p:') + '\uffff')); if (!_slot) st.delete(KEY); tx.oncomplete = res; tx.onerror = res; });
  db.close();
}

// The project saved by parts (BUILD 187): what changed since the last save only — the ground
// by tiles, the journal by entries, the rest small. Keys 'p:…'; the old single 'current'
// record goes once the parts are written.
let _db = null;
const db1 = async () => (_db ||= await openDB());
export async function saveParts(puts, dels = [], dropLegacy = false) {
  const db = await db1();
  await new Promise((res, rej) => {
    const tx = db.transaction(STORE, 'readwrite'), st = tx.objectStore(STORE);
    for (const [k, v] of puts) st.put(v, keyOf(k));
    for (const k of dels) st.delete(keyOf(k));
    if (dropLegacy && !_slot) st.delete(KEY);
    tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error);
  });
}
export async function loadParts() {
  try {
    const db = await db1();
    return await new Promise((res, rej) => {
      const out = new Map(), r = db.transaction(STORE).objectStore(STORE).openCursor(IDBKeyRange.bound(keyOf('p:'), keyOf('p:') + '\uffff')), cut = keyOf('p:').length;
      r.onsuccess = () => { const c = r.result; if (c) { out.set('p:' + c.key.slice(cut), c.value); c.continue(); } else res(out); };
      r.onerror = () => rej(r.error);
    });
  } catch (e) {
    console.warn('IndexedDB unavailable', e);
    return new Map();
  }
}

// The sold houses (homeBake.js), one record each: 'h:<which house it was>' — apart from the slots: a plot cleared leaves them standing
export async function saveHome(n, v) { const db = await db1(); await new Promise((res, rej) => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put(v, `h:${n}`); tx.oncomplete = res; tx.onerror = tx.onabort = () => rej(tx.error); }); }
export async function loadHome(n) { const db = await db1(); return new Promise((res, rej) => { const r = db.transaction(STORE).objectStore(STORE).get(`h:${n}`); r.onsuccess = () => res(r.result || null); r.onerror = () => rej(r.error); }); }
// (keep: the numbers of those still standing)
export async function clearHomes(keep = []) { const db = await db1(), on = new Set(keep.map((n) => `h:${n}`)); await new Promise((res) => { const tx = db.transaction(STORE, 'readwrite'), st = tx.objectStore(STORE), r = st.getAllKeys(IDBKeyRange.bound('h:', 'h:\uffff')); r.onsuccess = () => { for (const k of r.result) if (!on.has(k)) st.delete(k); }; tx.oncomplete = tx.onerror = tx.onabort = res; }); }

// ---- JSON with typed arrays -------------------------------------------------------
const TYPES = { Float32Array, Uint32Array, Int16Array, Uint8Array };

function b64(u8) {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
  return btoa(s);
}

function unb64(str) {
  const s = atob(str);
  const u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  return u8;
}

export function toJSON(project) {
  return JSON.stringify(project, (_k, v) => {
    if (ArrayBuffer.isView(v) && !(v instanceof DataView)) {
      return { __typed: v.constructor.name, data: b64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) };
    }
    return v;
  });
}

// The same JSON as a Blob built piece by piece (the owner's phone reloaded on «export»: the project as one string — 64 MB of text, 130 MB
// in the page, and the copies for packing it on top of the game's own 270 MB): the frame of the project small, every typed array
// written into the Blob in base64 chunks of 96 KB, the pieces folded into the Blob every 4 MB — the bytes held by the browser, not the page
export function toBlob(project, type = 'application/json') {
  const arrays = [], MARK = '\u0001TC';
  const frame = JSON.stringify(project, (_k, v) => {
    if (ArrayBuffer.isView(v) && !(v instanceof DataView)) { arrays.push(v); return { __typed: v.constructor.name, data: MARK + (arrays.length - 1) + MARK }; }
    return v;
  });
  const chunks = []; let pend = [], size = 0;   // (a flat list of 4 MB Blobs — not a Blob nested in a Blob: read back slowly)
  const put = (s) => { pend.push(s); size += s.length; if (size > 4e6) { chunks.push(new Blob(pend)); pend = []; size = 0; } };
  const re = /\\u0001TC(\d+)\\u0001TC/g;   // (as JSON.stringify wrote the mark: escaped)
  let at = 0, m;
  while ((m = re.exec(frame))) {
    put(frame.slice(at, m.index));
    const v = arrays[+m[1]], u8 = new Uint8Array(v.buffer, v.byteOffset, v.byteLength), CH = 0x8000 * 3;
    for (let i = 0; i < u8.length; i += CH) put(btoa(String.fromCharCode.apply(null, u8.subarray(i, Math.min(u8.length, i + CH)))));
    at = m.index + m[0].length;
  }
  put(frame.slice(at));
  return new Blob([...chunks, ...pend], { type });
}

// packed (gzip) when the browser can, as a stream — never whole in the page
export async function gzipBlob(blob) {
  if (typeof CompressionStream === 'undefined') return null;
  return new Blob([await new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob()], { type: 'application/gzip' });
}

export function fromJSON(text) {
  return JSON.parse(text, (_k, v) => {
    if (v && typeof v === 'object' && v.__typed && TYPES[v.__typed]) {
      const u8 = unb64(v.data);
      return new TYPES[v.__typed](u8.buffer, 0, u8.byteLength / TYPES[v.__typed].BYTES_PER_ELEMENT);
    }
    return v;
  });
}

export async function download(name, text, type = 'application/json') {
  const blob = text instanceof Blob ? text : new Blob([text], { type });
  // iPhone / iPad: the share sheet («Сохранить в Файлы», a messenger) — Safari does not save
  // a blob link (an error in a home-screen app)
  try {
    const file = new File([blob], name, { type: blob.type || type });
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: name }); return 'shared'; }
  } catch (e) { if (e?.name === 'AbortError') return 'cancelled'; }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return 'downloaded';
}
