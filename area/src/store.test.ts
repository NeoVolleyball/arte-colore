import 'fake-indexeddb/auto';
import { createDemoStore } from './store/demo';
import { descendants, sortItems } from './store/names';
import { fileKind, personName } from './format';

const file = (name: string, text: string, type = 'text/plain') => new File([text], name, { type });

describe('demo archive', () => {
  it('saves files, turns same-name uploads into versions and restores old ones', async () => {
    const s = createDemoStore();
    await s.signIn('luca.rossi@artecoloresrl.it', '');
    const root = await s.list(null);
    expect(root.map((i) => i.name)).toContain('Preventivi');

    const prev = root.find((i) => i.name === 'Preventivi')!;
    const first = await s.upload(prev.id, file('Preventivo Bianchi.docx', 'uno'));
    expect(first.isNewVersion).toBe(false);
    const second = await s.upload(prev.id, file('preventivo bianchi.docx', 'due-due'));
    expect(second.isNewVersion).toBe(true);
    expect(second.item.version).toBe(2);
    expect(second.item.updatedBy).toBe('luca.rossi@artecoloresrl.it');

    const vers = await s.versions(first.item.id);
    expect(vers.map((v) => v.n)).toEqual([2, 1]);

    const restored = await s.restore(first.item.id, 1);
    expect(restored.version).toBe(3);
    expect(restored.size).toBe(3);

    expect((await s.search('bianchi')).map((i) => i.name)).toEqual(['Preventivo Bianchi.docx']);
    expect((await s.recent(5))[0].id).toBe(first.item.id);
  });

  it('blocks duplicate names and moving a folder into itself, deletes folders with contents', async () => {
    const s = createDemoStore();
    await s.signIn('a@b.it', '');
    const a = await s.createFolder(null, 'Cartella A');
    await expect(s.createFolder(null, 'cartella a')).rejects.toThrow(/già/);
    const b = await s.createFolder(a.id, 'Dentro');
    await expect(s.move(a.id, b.id)).rejects.toThrow(/sé stessa/);
    const f = await s.upload(b.id, file('foto.jpg', 'x', 'image/jpeg'));
    await s.remove(a.id);
    expect(await s.get(b.id)).toBeNull();
    expect(await s.versions(f.item.id)).toEqual([]);
  });
});

describe('helpers', () => {
  it('sorts folders first with natural numbers', () => {
    const it = (name: string, kind: 'file' | 'folder' = 'file') => ({ id: name, parentId: null, kind, name, size: 0, mime: '', version: 1, updatedAt: '', updatedBy: '' });
    expect(sortItems([it('b 10'), it('Z', 'folder'), it('b 2')]).map((i) => i.name)).toEqual(['Z', 'b 2', 'b 10']);
  });
  it('finds everything inside a folder', () => {
    expect([...descendants([{ id: 'b', parentId: 'a' }, { id: 'c', parentId: 'b' }, { id: 'd', parentId: null }], 'a')].sort()).toEqual(['a', 'b', 'c']);
  });
  it('labels file types and people', () => {
    expect(fileKind({ name: 'x.XLSX', mime: '' }).id).toBe('excel');
    expect(fileKind({ name: 'scan', mime: 'image/png' }).id).toBe('foto');
    expect(personName('luca.rossi@x.it')).toBe('Luca Rossi');
  });
});
