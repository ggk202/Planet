// IndexedDB persistence. Every call resolves to { ok: true, value } or { ok: false, error }; never throws.
const DB = 'planet', VERSION = 1;
let dbPromise = null;

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore('worlds', { keyPath: 'id' });
        db.createObjectStore('worldData');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('database blocked'));
    }).catch((e) => { dbPromise = null; throw e; });
  }
  return dbPromise;
}

async function tx(stores, mode, fn) {
  try {
    const db = await open();
    return await new Promise((resolve, reject) => {
      const t = db.transaction(stores, mode);
      let value;
      Promise.resolve(fn(t)).then((v) => { value = v; }, reject);
      t.oncomplete = () => resolve({ ok: true, value });
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error('transaction aborted'));
    });
  } catch (error) {
    return { ok: false, error: String(error && error.message || error) };
  }
}

const req = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

export const saveWorld = (id, name, data) => tx(['worlds', 'worldData'], 'readwrite', (t) => {
  t.objectStore('worlds').put({ id, name, updatedAt: Date.now(), seed: data.seed, k: data.k });
  t.objectStore('worldData').put(data, id);
});
export const loadWorld = (id) => tx(['worldData'], 'readonly', (t) => req(t.objectStore('worldData').get(id)));
export const listWorlds = () => tx(['worlds'], 'readonly', async (t) => (await req(t.objectStore('worlds').getAll())).sort((a, b) => b.updatedAt - a.updatedAt));
export const deleteWorld = (id) => tx(['worlds', 'worldData'], 'readwrite', (t) => {
  t.objectStore('worlds').delete(id);
  t.objectStore('worldData').delete(id);
});
