import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import { formatSize, formatWhen, personName } from './format';
import { FileSheet, FolderMenu, MoveDialog } from './sheets';
import type { Item, Store } from './store';
import { ConfirmDialog, Icon, KindChip, NameDialog } from './ui';

type Modal =
  | { type: 'newFolder' }
  | { type: 'file'; item: Item; fromSearch?: boolean }
  | { type: 'folderMenu'; item: Item }
  | { type: 'rename'; item: Item }
  | { type: 'move'; item: Item }
  | { type: 'delete'; item: Item };

type Toast = { id: number; text: string; tone: 'ok' | 'error' };

/** Folder in the address (#/cartella/<id>) so the phone's back button goes up a level. */
const folderFromHash = () => /^#\/cartella\/([\w-]+)/.exec(location.hash)?.[1] ?? null;

export function Archive({ store, user, onSignOut }: { store: Store; user: string; onSignOut: () => void }) {
  const [folderId, setFolderId] = useState<string | null>(folderFromHash);
  const [trail, setTrail] = useState<Item[]>([]);
  const [items, setItems] = useState<Item[] | null>(null);
  const [recent, setRecent] = useState<Item[]>([]);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Item[] | null>(null);
  const [modal, setModal] = useState<Modal | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [uploading, setUploading] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const toastId = useRef(0);

  const toast = useCallback((text: string, tone: Toast['tone'] = 'ok') => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-2), { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'error' ? 7000 : 4000);
  }, []);
  const showError = useCallback((msg: string) => toast(msg, 'error'), [toast]);

  const go = useCallback((id: string | null) => {
    const hash = id ? `#/cartella/${id}` : '#/';
    if (location.hash !== hash) location.hash = hash;
    setFolderId(id);
    setQuery('');
  }, []);

  useEffect(() => {
    const onHash = () => setFolderId(folderFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const load = useCallback(async () => {
    try {
      const [list, rec] = await Promise.all([store.list(folderId), folderId ? Promise.resolve(null) : store.recent(6)]);
      const t: Item[] = [];
      for (let id = folderId; id; ) {
        const f = await store.get(id);
        if (!f) break;
        t.unshift(f);
        id = f.parentId;
      }
      if (folderId && !t.length) {
        showError('Questa cartella non esiste più.');
        go(null);
        return;
      }
      setItems(list);
      setTrail(t);
      if (rec) setRecent(rec);
    } catch (e) {
      showError((e as Error).message);
      setItems((cur) => cur ?? []);
    }
  }, [store, folderId, go, showError]);

  useEffect(() => {
    setItems(null);
    load();
  }, [load]);

  // see colleagues' changes when coming back to the app
  useEffect(() => {
    const onVisible = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load]);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults(null);
      return;
    }
    const t = setTimeout(() => store.search(q).then(setResults, (e: Error) => showError(e.message)), 220);
    return () => clearTimeout(t);
  }, [query, store, showError]);

  async function uploadAll(files: File[]) {
    if (!files.length) return;
    const target = folderId;
    for (const f of files) {
      setUploading((u) => [...u, f.name]);
      try {
        const { item, isNewVersion } = await store.upload(target, f);
        toast(isNewVersion ? `"${item.name}" aggiornato: ora è la versione ${item.version}.` : `"${item.name}" caricato.`);
      } catch (e) {
        showError(`${f.name}: ${(e as Error).message}`);
      } finally {
        setUploading((u) => {
          const i = u.indexOf(f.name);
          return i < 0 ? u : [...u.slice(0, i), ...u.slice(i + 1)];
        });
      }
    }
    load();
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (results) return;
    uploadAll([...e.dataTransfer.files]);
  };

  const current = trail[trail.length - 1];
  const shown = results ?? items;
  const changed = (msg: string) => {
    toast(msg);
    load();
    if (query) store.search(query).then(setResults, () => {});
  };

  return (
    <div
      className={`app${dragging ? ' is-dragging' : ''}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
      onDrop={onDrop}
    >
      <header className="topbar">
        <a className="topbar__brand" href="#/" onClick={() => go(null)} aria-label="Archivio, cartella principale">
          <img src="./logo.webp" alt="" width={96} height={65} />
          <span>Archivio</span>
        </a>
        <div className="topbar__user">
          <span className="avatar" aria-hidden="true">{personName(user).slice(0, 1)}</span>
          <span className="topbar__name">{personName(user)}</span>
          <button type="button" className="icon-btn" onClick={onSignOut} aria-label="Esci" title="Esci">
            <Icon name="logout" />
          </button>
        </div>
      </header>

      {store.mode === 'demo' ? (
        <p className="demo-banner">
          Versione di prova: i file restano solo su questo dispositivo e non li vedono i colleghi.
        </p>
      ) : null}

      <main className="main">
        <div className="search">
          <Icon name="search" />
          <input
            type="search"
            placeholder="Cerca in tutto l'archivio…"
            aria-label="Cerca file e cartelle"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        {results ? (
          <div className="folder-head">
            <p className="kicker">Ricerca</p>
            <h1 className="folder-title">
              {results.length} {results.length === 1 ? 'risultato' : 'risultati'} <em>per “{query.trim()}”</em>
            </h1>
          </div>
        ) : (
          <div className="folder-head">
            <nav aria-label="Percorso" className="crumbs">
              <ol role="list">
                <li>
                  <button type="button" onClick={() => go(null)} aria-current={!current ? 'page' : undefined}>
                    <Icon name="home" /> Archivio
                  </button>
                </li>
                {trail.map((f, i) => (
                  <li key={f.id}>
                    <button type="button" onClick={() => go(f.id)} aria-current={i === trail.length - 1 ? 'page' : undefined}>
                      {f.name}
                    </button>
                  </li>
                ))}
              </ol>
            </nav>
            <h1 className="folder-title">{current ? current.name : <>I file <em>del negozio.</em></>}</h1>
            <div className="toolbar">
              <button type="button" className="btn btn--primary" onClick={() => picker.current?.click()}>
                <Icon name="upload" /> Carica file
              </button>
              <button type="button" className="btn" onClick={() => setModal({ type: 'newFolder' })}>
                <Icon name="plusFolder" /> Nuova cartella
              </button>
              <button type="button" className="icon-btn toolbar__refresh" onClick={() => load()} aria-label="Aggiorna" title="Aggiorna">
                <Icon name="refresh" />
              </button>
              <input
                ref={picker}
                type="file"
                multiple
                hidden
                onChange={(e) => {
                  const files = [...(e.target.files ?? [])];
                  e.target.value = '';
                  uploadAll(files);
                }}
              />
            </div>
          </div>
        )}

        {uploading.length ? (
          <p className="uploading" role="status">
            <span className="spinner" aria-hidden="true" /> Caricamento di {uploading.length === 1 ? `"${uploading[0]}"` : `${uploading.length} file`}…
          </p>
        ) : null}

        {!shown ? (
          <ul role="list" className="list" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <li key={i} className="row row--skeleton" />
            ))}
          </ul>
        ) : shown.length === 0 ? (
          <div className="empty">
            {results ? (
              <p>Nessun file o cartella con questo nome.</p>
            ) : (
              <>
                <p className="empty__title">Questa cartella è vuota.</p>
                <p className="muted">Carica un file con il pulsante qui sopra{matchMedia('(pointer: fine)').matches ? ' o trascinalo qui' : ''}.</p>
              </>
            )}
          </div>
        ) : (
          <ul role="list" className="list">
            {shown.map((it) => (
              <li key={it.id} className="row">
                <button
                  type="button"
                  className="row__main"
                  onClick={() => (it.kind === 'folder' ? go(it.id) : setModal({ type: 'file', item: it, fromSearch: !!results }))}
                >
                  <KindChip item={it} />
                  <span className="row__text">
                    <span className="row__name">{it.name}</span>
                    <span className="row__meta">
                      {it.kind === 'folder'
                        ? 'Cartella'
                        : `${formatSize(it.size)} · ${formatWhen(it.updatedAt)} · ${personName(it.updatedBy)}${it.version > 1 ? ` · v${it.version}` : ''}`}
                    </span>
                  </span>
                </button>
                {it.kind === 'folder' ? (
                  <button type="button" className="icon-btn row__more" aria-label={`Altre azioni per ${it.name}`} onClick={() => setModal({ type: 'folderMenu', item: it })}>
                    <Icon name="more" />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        {!results && !folderId && recent.length ? (
          <section className="recent" aria-labelledby="recent-title">
            <h2 id="recent-title">Modificati di recente</h2>
            <ul role="list" className="recent__grid">
              {recent.map((it) => (
                <li key={it.id}>
                  <button type="button" className="swatch" onClick={() => setModal({ type: 'file', item: it, fromSearch: true })}>
                    <KindChip item={it} />
                    <span className="swatch__name">{it.name}</span>
                    <span className="swatch__meta">
                      {formatWhen(it.updatedAt)} · {personName(it.updatedBy)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </main>

      <div className="drop-hint" aria-hidden="true">
        <p>Rilascia per caricare in <strong>{current ? current.name : 'Archivio'}</strong></p>
      </div>

      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <p key={t.id} className={`toast toast--${t.tone}`}>
            {t.text}
          </p>
        ))}
      </div>

      {modal?.type === 'newFolder' ? (
        <NameDialog
          title="Nuova cartella"
          label="Nome della cartella"
          confirm="Crea"
          onClose={() => setModal(null)}
          onSubmit={async (name) => {
            const f = await store.createFolder(folderId, name);
            changed(`Cartella "${f.name}" creata.`);
          }}
        />
      ) : null}

      {modal?.type === 'file' ? (
        <FileSheet
          store={store}
          item={modal.item}
          onClose={() => {
            setModal(null);
            load();
          }}
          onChanged={toast}
          onError={showError}
          onRename={() => setModal({ type: 'rename', item: modal.item })}
          onMove={() => setModal({ type: 'move', item: modal.item })}
          onDelete={() => setModal({ type: 'delete', item: modal.item })}
          onShowFolder={
            modal.fromSearch
              ? () => {
                  setModal(null);
                  go(modal.item.parentId);
                }
              : undefined
          }
        />
      ) : null}

      {modal?.type === 'folderMenu' ? (
        <FolderMenu
          item={modal.item}
          onClose={() => setModal(null)}
          onRename={() => setModal({ type: 'rename', item: modal.item })}
          onMove={() => setModal({ type: 'move', item: modal.item })}
          onDelete={() => setModal({ type: 'delete', item: modal.item })}
        />
      ) : null}

      {modal?.type === 'rename' ? (
        <NameDialog
          title={modal.item.kind === 'folder' ? 'Rinomina cartella' : 'Rinomina file'}
          label="Nuovo nome"
          initial={modal.item.name}
          confirm="Salva"
          onClose={() => setModal(null)}
          onSubmit={async (name) => {
            const r = await store.rename(modal.item.id, name);
            changed(`Rinominato in "${r.name}".`);
          }}
        />
      ) : null}

      {modal?.type === 'move' ? <MoveDialog store={store} item={modal.item} onClose={() => setModal(null)} onMoved={changed} /> : null}

      {modal?.type === 'delete' ? (
        <ConfirmDialog
          title={modal.item.kind === 'folder' ? 'Eliminare la cartella?' : 'Eliminare il file?'}
          text={
            modal.item.kind === 'folder' ? (
              <>
                Elimini <strong>{modal.item.name}</strong> e <strong>tutto quello che contiene</strong>, anche per i colleghi. Non si può annullare.
              </>
            ) : (
              <>
                Elimini <strong>{modal.item.name}</strong> con tutte le sue versioni, anche per i colleghi. Non si può annullare.
              </>
            )
          }
          confirm="Elimina"
          danger
          onClose={() => setModal(null)}
          onConfirm={async () => {
            await store.remove(modal.item.id);
            changed(`"${modal.item.name}" eliminato.`);
          }}
        />
      ) : null}
    </div>
  );
}
