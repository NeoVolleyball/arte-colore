-- Archivio Arte Colore: tables, rules and file bucket.
-- Run once in Supabase → SQL Editor → New query → Run.
-- Everyone who can sign in (the 3 accounts created by hand) can read and change everything.

create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.items (id) on delete cascade,
  kind text not null check (kind in ('folder', 'file')),
  name text not null check (char_length(name) between 1 and 120),
  size bigint not null default 0,
  mime text not null default '',
  version int not null default 0,
  updated_at timestamptz not null default now(),
  updated_by text not null default coalesce(auth.jwt() ->> 'email', '')
);

-- no two things with the same name in the same folder (case-insensitive)
create unique index if not exists items_unique_name
  on public.items (coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));
create index if not exists items_parent on public.items (parent_id);
create index if not exists items_updated on public.items (updated_at desc);

create table if not exists public.versions (
  item_id uuid not null references public.items (id) on delete cascade,
  n int not null,
  size bigint not null,
  path text not null,
  created_at timestamptz not null default now(),
  created_by text not null default coalesce(auth.jwt() ->> 'email', ''),
  primary key (item_id, n)
);

alter table public.items enable row level security;
alter table public.versions enable row level security;

drop policy if exists "staff all items" on public.items;
create policy "staff all items" on public.items
  for all to authenticated using (true) with check (true);

drop policy if exists "staff all versions" on public.versions;
create policy "staff all versions" on public.versions
  for all to authenticated using (true) with check (true);

-- private bucket for the files (max 50 MB each, the free-plan limit)
insert into storage.buckets (id, name, public, file_size_limit)
values ('archivio', 'archivio', false, 52428800)
on conflict (id) do nothing;

drop policy if exists "staff read files" on storage.objects;
create policy "staff read files" on storage.objects
  for select to authenticated using (bucket_id = 'archivio');

drop policy if exists "staff add files" on storage.objects;
create policy "staff add files" on storage.objects
  for insert to authenticated with check (bucket_id = 'archivio');

drop policy if exists "staff delete files" on storage.objects;
create policy "staff delete files" on storage.objects
  for delete to authenticated using (bucket_id = 'archivio');

-- starting folders (only if the archive is empty)
insert into public.items (kind, name, updated_by)
select 'folder', f, 'archivio'
from unnest(array['Preventivi', 'Fornitori', 'Foto lavori', 'Banca e amministrazione']) as f
where not exists (select 1 from public.items);
