import { StoreError, type Item } from './types';

/** Trims a folder/file name and rejects ones that can't be saved. */
export function cleanName(raw: string): string {
  const name = raw.replace(/\s+/g, ' ').trim();
  if (!name) throw new StoreError('Scrivi un nome.');
  if (name.length > 120) throw new StoreError('Il nome è troppo lungo (massimo 120 caratteri).');
  if (/[\\/]/.test(name)) throw new StoreError('Il nome non può contenere / o \\.');
  return name;
}

export const sameName = (a: string, b: string) => a.localeCompare(b, 'it', { sensitivity: 'accent' }) === 0;

/** Folders first, then by name (natural order: "Preventivo 2" before "Preventivo 10"). */
export function sortItems(items: Item[]): Item[] {
  return [...items].sort(
    (a, b) =>
      (a.kind === b.kind ? 0 : a.kind === 'folder' ? -1 : 1) ||
      a.name.localeCompare(b.name, 'it', { numeric: true, sensitivity: 'base' }),
  );
}

/** Ids of an item and everything inside it (for deleting folders and blocking moves into themselves). */
export function descendants(all: Pick<Item, 'id' | 'parentId'>[], id: string): Set<string> {
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const it of all) {
      if (it.parentId && out.has(it.parentId) && !out.has(it.id)) {
        out.add(it.id);
        grew = true;
      }
    }
  }
  return out;
}

/** Safe file name for storage paths (keeps the extension readable). */
export function storageSafe(name: string): string {
  return (
    name
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^\w.-]+/g, '_')
      .slice(-80) || 'file'
  );
}

export const MAX_FILE_BYTES = 50 * 1024 * 1024;
