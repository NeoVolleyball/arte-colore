/** A folder or a file in the shared archive. */
export type Item = {
  id: string;
  parentId: string | null;
  kind: 'folder' | 'file';
  name: string;
  /** Size of the current version in bytes (0 for folders). */
  size: number;
  mime: string;
  /** Current version number (1, 2, 3…); 0 for folders. */
  version: number;
  updatedAt: string;
  updatedBy: string;
};

/** One saved version of a file. Every upload of a file with the same name adds one. */
export type Version = {
  itemId: string;
  n: number;
  size: number;
  createdAt: string;
  createdBy: string;
};

/** What the screens need; implemented by the demo store (browser only) and the Supabase store. */
export interface Store {
  mode: 'demo' | 'cloud';
  currentUser(): Promise<string | null>;
  signIn(email: string, password: string): Promise<string>;
  signOut(): Promise<void>;
  get(id: string): Promise<Item | null>;
  list(parentId: string | null): Promise<Item[]>;
  search(query: string): Promise<Item[]>;
  recent(limit: number): Promise<Item[]>;
  createFolder(parentId: string | null, name: string): Promise<Item>;
  /** Saves a file in a folder. If a file with the same name is already there, it becomes a new version of it. */
  upload(parentId: string | null, file: File): Promise<{ item: Item; isNewVersion: boolean }>;
  uploadVersion(itemId: string, file: File): Promise<Item>;
  rename(id: string, name: string): Promise<Item>;
  move(id: string, parentId: string | null): Promise<Item>;
  /** Deletes a file, or a folder with everything inside it. */
  remove(id: string): Promise<void>;
  versions(itemId: string): Promise<Version[]>;
  /** A temporary address to open or download a version (the current one if `n` is omitted). */
  fileUrl(itemId: string, n?: number, download?: boolean): Promise<string>;
  /** Makes an old version the current one again (saved as a new version, nothing is lost). */
  restore(itemId: string, n: number): Promise<Item>;
}

export class StoreError extends Error {}
