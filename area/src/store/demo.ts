import { cleanName, descendants, MAX_FILE_BYTES, sameName, sortItems } from './names';
import { StoreError, type Item, type Store, type Version } from './types';

/**
 * Demo store: everything stays in this browser (IndexedDB). Used when the app has no
 * Supabase settings, so the shop can try it before the real archive is switched on.
 */
const DB = 'arte-colore-archivio-demo';
type Row = Version & { key: string };
/** Bytes are stored as ArrayBuffer: the most portable format across browsers' IndexedDB. */
type BlobRow = { key: string; data: ArrayBuffer; type: string };

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('items', { keyPath: 'id' });
      db.createObjectStore('versions', { keyPath: 'key' }).createIndex('itemId', 'itemId');
      db.createObjectStore('blobs', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const done = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const key = (itemId: string, n: number) => `${itemId}:${n}`;
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
/** FileReader works in every browser (and in the test environment). */
const readBytes = (blob: Blob) =>
  new Promise<ArrayBuffer>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as ArrayBuffer);
    r.onerror = () => reject(r.error);
    r.readAsArrayBuffer(blob);
  });
const USER_KEY = 'ac-archivio-demo-user';

export function createDemoStore(): Store {
  let dbp: Promise<IDBDatabase> | null = null;
  const db = () => (dbp ??= open().then(async (d) => (await seed(d), d)));
  let user: string | null = null;
  try {
    user = localStorage.getItem(USER_KEY);
  } catch {
    /* storage blocked: stay signed out */
  }

  const tx = async (stores: string[], mode: IDBTransactionMode = 'readonly') =>
    (await db()).transaction(stores, mode);
  const all = async () => done<Item[]>((await tx(['items'])).objectStore('items').getAll());

  async function seed(d: IDBDatabase) {
    const t = d.transaction(['items'], 'readwrite');
    const count = await done(t.objectStore('items').count());
    if (count) return;
    const now = new Date().toISOString();
    for (const name of ['Preventivi', 'Fornitori', 'Foto lavori', 'Banca e amministrazione']) {
      t.objectStore('items').put({ id: uid(), parentId: null, kind: 'folder', name, size: 0, mime: '', version: 0, updatedAt: now, updatedBy: 'prova' } satisfies Item);
    }
  }

  async function need(id: string) {
    const it = await done<Item | undefined>((await tx(['items'])).objectStore('items').get(id));
    if (!it) throw new StoreError('Non trovato: forse è stato eliminato da un collega.');
    return it;
  }

  async function assertFree(parentId: string | null, name: string, except?: string) {
    const clash = (await all()).find((i) => i.parentId === parentId && i.id !== except && sameName(i.name, name));
    if (clash) throw new StoreError(`In questa cartella c'è già "${clash.name}".`);
  }

  async function addVersion(item: Item, file: Blob, by: string): Promise<Item> {
    if (file.size > MAX_FILE_BYTES) throw new StoreError('Il file è troppo grande (massimo 50 MB).');
    const n = item.version + 1;
    const now = new Date().toISOString();
    const data = await readBytes(file);
    const next: Item = { ...item, version: n, size: file.size, mime: file.type || item.mime, updatedAt: now, updatedBy: by };
    const t = await tx(['items', 'versions', 'blobs'], 'readwrite');
    t.objectStore('items').put(next);
    t.objectStore('versions').put({ key: key(item.id, n), itemId: item.id, n, size: file.size, createdAt: now, createdBy: by } satisfies Row);
    t.objectStore('blobs').put({ key: key(item.id, n), data, type: file.type || item.mime } satisfies BlobRow);
    await new Promise((r, j) => ((t.oncomplete = r), (t.onerror = () => j(t.error))));
    return next;
  }

  const me = () => {
    if (!user) throw new StoreError('Accedi di nuovo.');
    return user;
  };

  return {
    mode: 'demo',
    async currentUser() {
      return user;
    },
    async signIn(email) {
      const e = email.trim().toLowerCase();
      if (!e.includes('@')) throw new StoreError('Scrivi un indirizzo email valido.');
      user = e;
      try {
        localStorage.setItem(USER_KEY, e);
      } catch {
        /* fine for this session */
      }
      return e;
    },
    async signOut() {
      user = null;
      try {
        localStorage.removeItem(USER_KEY);
      } catch {
        /* nothing to clear */
      }
    },
    async get(id) {
      return (await all()).find((i) => i.id === id) ?? null;
    },
    async list(parentId) {
      return sortItems((await all()).filter((i) => i.parentId === parentId));
    },
    async search(query) {
      const q = query.trim().toLocaleLowerCase('it');
      if (!q) return [];
      return sortItems((await all()).filter((i) => i.name.toLocaleLowerCase('it').includes(q))).slice(0, 100);
    },
    async recent(limit) {
      return (await all())
        .filter((i) => i.kind === 'file')
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, limit);
    },
    async createFolder(parentId, raw) {
      const name = cleanName(raw);
      await assertFree(parentId, name);
      const item: Item = { id: uid(), parentId, kind: 'folder', name, size: 0, mime: '', version: 0, updatedAt: new Date().toISOString(), updatedBy: me() };
      await done((await tx(['items'], 'readwrite')).objectStore('items').put(item));
      return item;
    },
    async upload(parentId, file) {
      const name = cleanName(file.name);
      const existing = (await all()).find((i) => i.parentId === parentId && sameName(i.name, name));
      if (existing?.kind === 'folder') throw new StoreError(`C'è già una cartella chiamata "${existing.name}".`);
      const base: Item = existing ?? { id: uid(), parentId, kind: 'file', name, size: 0, mime: file.type, version: 0, updatedAt: '', updatedBy: '' };
      return { item: await addVersion(base, file, me()), isNewVersion: Boolean(existing) };
    },
    async uploadVersion(itemId, file) {
      return addVersion(await need(itemId), file, me());
    },
    async rename(id, raw) {
      const it = await need(id);
      const name = cleanName(raw);
      await assertFree(it.parentId, name, id);
      const next = { ...it, name, updatedAt: new Date().toISOString(), updatedBy: me() };
      await done((await tx(['items'], 'readwrite')).objectStore('items').put(next));
      return next;
    },
    async move(id, parentId) {
      const it = await need(id);
      if (parentId && descendants(await all(), id).has(parentId)) throw new StoreError('Non puoi spostare una cartella dentro sé stessa.');
      await assertFree(parentId, it.name, id);
      const next = { ...it, parentId };
      await done((await tx(['items'], 'readwrite')).objectStore('items').put(next));
      return next;
    },
    async remove(id) {
      const ids = descendants(await all(), id);
      const t = await tx(['items', 'versions', 'blobs'], 'readwrite');
      const vers = await done<Row[]>(t.objectStore('versions').getAll());
      for (const i of ids) t.objectStore('items').delete(i);
      for (const v of vers) if (ids.has(v.itemId)) (t.objectStore('versions').delete(v.key), t.objectStore('blobs').delete(v.key));
      await new Promise((r, j) => ((t.oncomplete = r), (t.onerror = () => j(t.error))));
    },
    async versions(itemId) {
      const rows = await done<Row[]>((await tx(['versions'])).objectStore('versions').index('itemId').getAll(itemId));
      return rows.map(({ key: _k, ...v }) => v).sort((a, b) => b.n - a.n);
    },
    async fileUrl(itemId, n) {
      const it = await need(itemId);
      const row = await done<BlobRow | undefined>((await tx(['blobs'])).objectStore('blobs').get(key(itemId, n ?? it.version)));
      if (!row) throw new StoreError('Versione non trovata.');
      return URL.createObjectURL(new File([row.data], it.name, { type: row.type }));
    },
    async restore(itemId, n) {
      const it = await need(itemId);
      const row = await done<BlobRow | undefined>((await tx(['blobs'])).objectStore('blobs').get(key(itemId, n)));
      if (!row) throw new StoreError('Versione non trovata.');
      return addVersion(it, new Blob([row.data], { type: row.type }), me());
    },
  };
}
