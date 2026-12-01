import { useCallback, useEffect, useRef, useState } from 'react';
import { fileKind, formatDate, formatSize, formatWhen, opensInBrowser, personName } from './format';
import type { Item, Store, Version } from './store';
import { Dialog, Icon, KindChip } from './ui';

/** Opens or downloads a file. The tab is opened before the await so phones don't block it. */
export async function openFile(store: Store, item: Item, n?: number) {
  const view = opensInBrowser(item);
  const tab = view ? window.open('', '_blank') : null;
  try {
    const url = await store.fileUrl(item.id, n, !view);
    if (tab) {
      tab.location.href = url;
      return;
    }
    const a = document.createElement('a');
    a.href = url;
    a.download = item.name;
    a.rel = 'noopener';
    document.body.append(a);
    a.click();
    a.remove();
  } catch (err) {
    tab?.close();
    throw err;
  }
}

type SheetProps = {
  store: Store;
  item: Item;
  onClose: () => void;
  onChanged: (msg: string) => void;
  onError: (msg: string) => void;
  onRename: () => void;
  onMove: () => void;
  onDelete: () => void;
  onShowFolder?: () => void;
};

/** Everything about one file: open, new version, history, rename, move, delete. */
export function FileSheet({ store, item: initial, onClose, onChanged, onError, onRename, onMove, onDelete, onShowFolder }: SheetProps) {
  const [item, setItem] = useState(initial);
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [busy, setBusy] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const kind = fileKind(item);

  const load = useCallback(() => {
    store.versions(item.id).then(setVersions, (e: Error) => onError(e.message));
  }, [store, item.id, onError]);
  useEffect(load, [load]);

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  return (
    <Dialog title={item.name} onClose={onClose} wide>
      <div className="sheet">
        <div className="sheet__id">
          <KindChip item={item} />
          <div>
            <p className="sheet__meta">
              {kind.label} · {formatSize(item.size)} · versione {item.version}
            </p>
            <p className="sheet__meta muted">
              Modificato {formatWhen(item.updatedAt)} da {personName(item.updatedBy)}
            </p>
          </div>
        </div>

        <div className="sheet__main-actions">
          <button type="button" className="btn btn--primary" disabled={!!busy} onClick={() => run('open', () => openFile(store, item))}>
            <Icon name={opensInBrowser(item) ? 'open' : 'download'} />
            {opensInBrowser(item) ? 'Apri' : 'Scarica e apri'}
          </button>
          <button type="button" className="btn" disabled={!!busy} onClick={() => picker.current?.click()}>
            <Icon name="upload" />
            {busy === 'version' ? 'Caricamento…' : 'Carica nuova versione'}
          </button>
          <input
            ref={picker}
            type="file"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f)
                run('version', async () => {
                  const next = await store.uploadVersion(item.id, f);
                  setItem(next);
                  load();
                  onChanged(`Salvata la versione ${next.version} di "${next.name}".`);
                });
            }}
          />
        </div>

        {kind.id === 'word' || kind.id === 'excel' ? (
          <p className="hint">
            Per modificarlo: scaricalo, cambialo con {kind.label} sul PC e ricaricalo qui con <strong>Carica nuova versione</strong>
            {' '}(oppure caricalo nella cartella con lo stesso nome). La versione vecchia resta nella cronologia.
          </p>
        ) : null}

        <div className="sheet__links">
          <button type="button" className="link-btn" onClick={onRename}>
            <Icon name="edit" /> Rinomina
          </button>
          <button type="button" className="link-btn" onClick={onMove}>
            <Icon name="move" /> Sposta
          </button>
          {onShowFolder ? (
            <button type="button" className="link-btn" onClick={onShowFolder}>
              <Icon name="folder" /> Apri la cartella
            </button>
          ) : null}
          <button type="button" className="link-btn link-btn--danger" onClick={onDelete}>
            <Icon name="trash" /> Elimina
          </button>
        </div>

        <section className="history" aria-label="Cronologia versioni">
          <h3>
            <Icon name="history" /> Cronologia
          </h3>
          {!versions ? (
            <p className="muted">Caricamento…</p>
          ) : (
            <ol role="list">
              {versions.map((v) => (
                <li key={v.n} className={v.n === item.version ? 'is-current' : ''}>
                  <span className="history__n">v{v.n}</span>
                  <span className="history__who">
                    {personName(v.createdBy)}
                    <small>
                      {formatDate(v.createdAt)} · {formatSize(v.size)}
                      {v.n === item.version ? ' · attuale' : ''}
                    </small>
                  </span>
                  <span className="history__actions">
                    <button type="button" className="icon-btn" aria-label={`Scarica versione ${v.n}`} disabled={!!busy} onClick={() => run('dl', () => openFile(store, item, v.n))}>
                      <Icon name="download" />
                    </button>
                    {v.n !== item.version ? (
                      <button
                        type="button"
                        className="btn btn--small"
                        disabled={!!busy}
                        onClick={() =>
                          run('restore', async () => {
                            const next = await store.restore(item.id, v.n);
                            setItem(next);
                            load();
                            onChanged(`Ripristinata la versione ${v.n}: ora è la versione ${next.version}.`);
                          })
                        }
                      >
                        Ripristina
                      </button>
                    ) : null}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </Dialog>
  );
}

/** Folder actions (the "⋯" button on a folder). */
export function FolderMenu({ item, onClose, onRename, onMove, onDelete }: { item: Item; onClose: () => void; onRename: () => void; onMove: () => void; onDelete: () => void }) {
  return (
    <Dialog title={item.name} onClose={onClose}>
      <div className="menu-list">
        <button type="button" onClick={onRename}>
          <Icon name="edit" /> Rinomina
        </button>
        <button type="button" onClick={onMove}>
          <Icon name="move" /> Sposta in un'altra cartella
        </button>
        <button type="button" className="is-danger" onClick={onDelete}>
          <Icon name="trash" /> Elimina la cartella
        </button>
      </div>
    </Dialog>
  );
}

/** Pick a destination folder by browsing. */
export function MoveDialog({ store, item, onClose, onMoved }: { store: Store; item: Item; onClose: () => void; onMoved: (msg: string) => void }) {
  const [at, setAt] = useState<Item | null>(null);
  const [trail, setTrail] = useState<Item[]>([]);
  const [folders, setFolders] = useState<Item[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setFolders(null);
    store.list(at?.id ?? null).then(
      (list) => setFolders(list.filter((i) => i.kind === 'folder' && i.id !== item.id)),
      (e: Error) => setError(e.message),
    );
  }, [store, at, item.id]);

  const here = at?.id ?? null;
  return (
    <Dialog title={`Sposta "${item.name}"`} onClose={onClose}>
      <div className="stack">
        <p className="move__where">
          {at ? (
            <button
              type="button"
              className="link-btn"
              onClick={() => {
                const t = trail.slice(0, -1);
                setTrail(t);
                setAt(t[t.length - 1] ?? null);
              }}
            >
              <Icon name="back" /> Indietro
            </button>
          ) : null}
          <strong>{at ? at.name : 'Archivio'}</strong>
        </p>
        <ul role="list" className="move__list">
          {folders === null ? <li className="muted">Caricamento…</li> : null}
          {folders?.length === 0 ? <li className="muted">Nessuna sottocartella.</li> : null}
          {folders?.map((f) => (
            <li key={f.id}>
              <button
                type="button"
                onClick={() => {
                  setTrail([...trail, f]);
                  setAt(f);
                }}
              >
                <Icon name="folder" /> {f.name}
              </button>
            </li>
          ))}
        </ul>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <div className="dialog__actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>Annulla</button>
          <button
            type="button"
            className="btn btn--primary"
            disabled={busy || here === item.parentId}
            onClick={async () => {
              setBusy(true);
              setError('');
              try {
                await store.move(item.id, here);
                onMoved(`"${item.name}" spostato in ${at ? at.name : 'Archivio'}.`);
                onClose();
              } catch (e) {
                setError((e as Error).message);
                setBusy(false);
              }
            }}
          >
            {here === item.parentId ? 'È già qui' : 'Sposta qui'}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
