import { createDemoStore } from './demo';
import { createSupabaseStore } from './supabase';
import type { Store } from './types';

/** Real archive when the Supabase settings are present at build time, demo (this browser only) otherwise. */
export function createStore(): Store {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  return url && key ? createSupabaseStore(url, key) : createDemoStore();
}

export type { Item, Store, Version } from './types';
export { StoreError } from './types';
