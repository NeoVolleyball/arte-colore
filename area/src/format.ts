import type { Item } from './store';

export type FileKind = { id: 'word' | 'excel' | 'pdf' | 'foto' | 'altro'; label: string };

const byExt: Record<string, FileKind> = {};
const add = (kind: FileKind, exts: string) => exts.split(' ').forEach((e) => (byExt[e] = kind));
add({ id: 'word', label: 'Word' }, 'doc docx odt rtf txt');
add({ id: 'excel', label: 'Excel' }, 'xls xlsx xlsm ods csv');
add({ id: 'pdf', label: 'PDF' }, 'pdf');
add({ id: 'foto', label: 'Foto' }, 'jpg jpeg png webp heic heif gif');

export function fileKind(item: Pick<Item, 'name' | 'mime'>): FileKind {
  const ext = item.name.split('.').pop()?.toLowerCase() ?? '';
  if (byExt[ext]) return byExt[ext];
  if (item.mime.startsWith('image/')) return byExt.jpg;
  return { id: 'altro', label: ext && ext !== item.name.toLowerCase() ? ext.toUpperCase().slice(0, 4) : 'File' };
}

/** Files the browser shows by itself; the others are downloaded and opened with Word/Excel. */
export const opensInBrowser = (item: Pick<Item, 'name' | 'mime'>) => ['pdf', 'foto'].includes(fileKind(item).id);

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString('it-IT', { maximumFractionDigits: 1 })} MB`;
}

const rtf = new Intl.RelativeTimeFormat('it', { numeric: 'auto' });
export function formatWhen(iso: string, now = Date.now()): string {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return '';
  const s = Math.round((t - now) / 1000);
  if (Math.abs(s) < 60) return 'adesso';
  const m = Math.round(s / 60);
  if (Math.abs(m) < 60) return rtf.format(m, 'minute');
  const h = Math.round(m / 60);
  if (Math.abs(h) < 24) return rtf.format(h, 'hour');
  const d = Math.round(h / 24);
  if (Math.abs(d) < 7) return rtf.format(d, 'day');
  return new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('it-IT', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** "luca.rossi@…" → "Luca Rossi". */
export function personName(email: string): string {
  const local = email.split('@')[0] ?? email;
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((p) => p[0].toUpperCase() + p.slice(1))
    .join(' ');
}
