import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { cleanName, descendants, MAX_FILE_BYTES, sameName, sortItems, storageSafe } from './names';
import { StoreError, type Item, type Store, type Version } from './types';

const BUCKET = 'archivio';

type ItemRow = {
  id: string;
  parent_id: string | null;
  kind: 'folder' | 'file';
  name: string;
  size: number;
  mime: string;
  version: number;
  updated_at: string;
  updated_by: string;
};
type VersionRow = { item_id: string; n: number; size: number; path: string; created_at: string; created_by: string };

const toItem = (r: ItemRow): Item => ({
  id: r.id,
  parentId: r.parent_id,
  kind: r.kind,
  name: r.name,
  size: Number(r.size),
  mime: r.mime,
  version: r.version,
  updatedAt: r.updated_at,
  updatedBy: r.updated_by,
});

/** Turns Supabase errors into short Italian messages. */
function fail(error: { message: string; code?: string } | null): never {
  const msg = error?.message ?? '';
  if (error?.code === '23505') throw new StoreError('In questa cartella c\'è già qualcosa con questo nome.');
  if (/invalid login credentials/i.test(msg)) throw new StoreError('Email o password non corrette.');
  if (/jwt|not authenticated|session/i.test(msg)) throw new StoreError('Sessione scaduta: accedi di nuovo.');
  if (/payload too large|exceeded the maximum/i.test(msg)) throw new StoreError('Il file è troppo grande (massimo 50 MB).');
  if (/fetch|network/i.test(msg)) throw new StoreError('Connessione assente. Riprova tra poco.');
  throw new StoreError(msg ? `Errore: ${msg}` : 'Qualcosa non ha funzionato. Riprova.');
}

export function createSupabaseStore(url: string, anonKey: string): Store {
  const sb: SupabaseClient = createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
  const items = () => sb.from('items');

  async function me() {
    const { data } = await sb.auth.getSession();
    const email = data.session?.user.email;
    if (!email) throw new StoreError('Sessione scaduta: accedi di nuovo.');
    return email;
  }

  async function need(id: string): Promise<Item> {
    const { data, error } = await items().select('*').eq('id', id).maybeSingle();
    if (error) fail(error);
    if (!data) throw new StoreError('Non trovato: forse è stato eliminato da un collega.');
    return toItem(data as ItemRow);
  }

  async function addVersion(item: Item, file: Blob, isNew: boolean): Promise<Item> {
    if (file.size > MAX_FILE_BYTES) throw new StoreError('Il file è troppo grande (massimo 50 MB).');
    const by = await me();
    const n = item.version + 1;
    const path = `${item.id}/${n}-${storageSafe(item.name)}`;
    const up = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type || item.mime || 'application/octet-stream', upsert: false });
    if (up.error) fail(up.error);

    const now = new Date().toISOString();
    const row = { size: file.size, mime: file.type || item.mime, version: n, updated_at: now, updated_by: by };
    const saved = isNew
      ? await items().insert({ id: item.id, parent_id: item.parentId, kind: 'file', name: item.name, ...row }).select().single()
      : // only move forward if nobody else saved a newer version meanwhile
        await items().update(row).eq('id', item.id).eq('version', item.version).select().maybeSingle();
    if (saved.error || !saved.data) {
      await sb.storage.from(BUCKET).remove([path]);
      if (saved.error) fail(saved.error);
      throw new StoreError('Un collega ha appena salvato questo file. Ricarica la pagina e riprova.');
    }
    const v = await sb.from('versions').insert({ item_id: item.id, n, size: file.size, path, created_by: by });
    if (v.error) fail(v.error);
    return toItem(saved.data as ItemRow);
  }

  async function versionPath(itemId: string, n: number) {
    const { data, error } = await sb.from('versions').select('path').eq('item_id', itemId).eq('n', n).maybeSingle();
    if (error) fail(error);
    if (!data) throw new StoreError('Versione non trovata.');
    return (data as { path: string }).path;
  }

  return {
    mode: 'cloud',
    async currentUser() {
      const { data } = await sb.auth.getSession();
      return data.session?.user.email ?? null;
    },
    async signIn(email, password) {
      const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
      if (error) fail(error);
      return data.user?.email ?? email;
    },
    async signOut() {
      await sb.auth.signOut();
    },
    async get(id) {
      const { data, error } = await items().select('*').eq('id', id).maybeSingle();
      if (error) fail(error);
      return data ? toItem(data as ItemRow) : null;
    },
    async list(parentId) {
      const q = items().select('*');
      const { data, error } = await (parentId ? q.eq('parent_id', parentId) : q.is('parent_id', null));
      if (error) fail(error);
      return sortItems((data as ItemRow[]).map(toItem));
    },
    async search(query) {
      const q = query.trim().replace(/[%_\\]/g, (c) => `\\${c}`);
      if (!q) return [];
      const { data, error } = await items().select('*').ilike('name', `%${q}%`).limit(100);
      if (error) fail(error);
      return sortItems((data as ItemRow[]).map(toItem));
    },
    async recent(limit) {
      const { data, error } = await items().select('*').eq('kind', 'file').order('updated_at', { ascending: false }).limit(limit);
      if (error) fail(error);
      return (data as ItemRow[]).map(toItem);
    },
    async createFolder(parentId, raw) {
      const name = cleanName(raw);
      const { data, error } = await items().insert({ parent_id: parentId, kind: 'folder', name, updated_by: await me() }).select().single();
      if (error) fail(error);
      return toItem(data as ItemRow);
    },
    async upload(parentId, file) {
      const name = cleanName(file.name);
      const siblings = await this.list(parentId);
      const existing = siblings.find((i) => sameName(i.name, name));
      if (existing?.kind === 'folder') throw new StoreError(`C'è già una cartella chiamata "${existing.name}".`);
      if (existing) return { item: await addVersion(existing, file, false), isNewVersion: true };
      const fresh: Item = { id: crypto.randomUUID(), parentId, kind: 'file', name, size: 0, mime: file.type, version: 0, updatedAt: '', updatedBy: '' };
      return { item: await addVersion(fresh, file, true), isNewVersion: false };
    },
    async uploadVersion(itemId, file) {
      return addVersion(await need(itemId), file, false);
    },
    async rename(id, raw) {
      const name = cleanName(raw);
      const { data, error } = await items().update({ name, updated_at: new Date().toISOString(), updated_by: await me() }).eq('id', id).select().single();
      if (error) fail(error);
      return toItem(data as ItemRow);
    },
    async move(id, parentId) {
      if (parentId) {
        const { data, error } = await items().select('id, parent_id');
        if (error) fail(error);
        const all = (data as { id: string; parent_id: string | null }[]).map((r) => ({ id: r.id, parentId: r.parent_id }));
        if (descendants(all, id).has(parentId)) throw new StoreError('Non puoi spostare una cartella dentro sé stessa.');
      }
      const { data, error } = await items().update({ parent_id: parentId }).eq('id', id).select().single();
      if (error) fail(error);
      return toItem(data as ItemRow);
    },
    async remove(id) {
      const { data, error } = await items().select('id, parent_id');
      if (error) fail(error);
      const ids = [...descendants((data as { id: string; parent_id: string | null }[]).map((r) => ({ id: r.id, parentId: r.parent_id })), id)];
      const vers = await sb.from('versions').select('path').in('item_id', ids);
      if (vers.error) fail(vers.error);
      const paths = (vers.data as { path: string }[]).map((v) => v.path);
      for (let i = 0; i < paths.length; i += 100) {
        const rm = await sb.storage.from(BUCKET).remove(paths.slice(i, i + 100));
        if (rm.error) fail(rm.error);
      }
      const del = await items().delete().eq('id', id); // children and versions follow (on delete cascade)
      if (del.error) fail(del.error);
    },
    async versions(itemId) {
      const { data, error } = await sb.from('versions').select('*').eq('item_id', itemId).order('n', { ascending: false });
      if (error) fail(error);
      return (data as VersionRow[]).map(
        (v): Version => ({ itemId: v.item_id, n: v.n, size: Number(v.size), createdAt: v.created_at, createdBy: v.created_by }),
      );
    },
    async fileUrl(itemId, n, download) {
      const it = await need(itemId);
      const path = await versionPath(itemId, n ?? it.version);
      const label = n && n !== it.version ? it.name.replace(/(\.[^.]+)?$/, ` (versione ${n})$1`) : it.name;
      const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(path, 60 * 10, download ? { download: label } : undefined);
      if (error) fail(error);
      return data.signedUrl;
    },
    async restore(itemId, n) {
      const it = await need(itemId);
      const { data, error } = await sb.storage.from(BUCKET).download(await versionPath(itemId, n));
      if (error) fail(error);
      return addVersion(it, data, false);
    },
  };
}
