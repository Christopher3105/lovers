-- Lovers: shared photo albums.
-- Run once after the core relationship-space.sql setup.
-- Photos keep their own photo_date, so one album can contain memories from many dates.

create table if not exists public.relationship_photo_albums (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 240),
  created_by uuid not null default auth.uid()
    references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists relationship_photo_albums_created_by_idx
  on public.relationship_photo_albums(created_by);
create index if not exists relationship_photo_albums_name_idx
  on public.relationship_photo_albums(lower(name));

alter table public.relationship_photo_albums enable row level security;

drop policy if exists "Relationship members can read photo albums" on public.relationship_photo_albums;
create policy "Relationship members can read photo albums"
  on public.relationship_photo_albums for select to authenticated
  using (exists (
    select 1 from public.relationship_members m
    where m.user_id = (select auth.uid())
  ));

drop policy if exists "Members can create their own photo albums" on public.relationship_photo_albums;
create policy "Members can create their own photo albums"
  on public.relationship_photo_albums for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (
      select 1 from public.relationship_members m
      where m.user_id = (select auth.uid())
    )
  );

drop policy if exists "Members can update their own photo albums" on public.relationship_photo_albums;
create policy "Members can update their own photo albums"
  on public.relationship_photo_albums for update to authenticated
  using (
    created_by = (select auth.uid())
    and exists (
      select 1 from public.relationship_members m
      where m.user_id = (select auth.uid())
    )
  )
  with check (
    created_by = (select auth.uid())
    and exists (
      select 1 from public.relationship_members m
      where m.user_id = (select auth.uid())
    )
  );

drop policy if exists "Members can delete their own photo albums" on public.relationship_photo_albums;
create policy "Members can delete their own photo albums"
  on public.relationship_photo_albums for delete to authenticated
  using (
    created_by = (select auth.uid())
    and exists (
      select 1 from public.relationship_members m
      where m.user_id = (select auth.uid())
    )
  );

alter table public.relationship_photos
  add column if not exists album_id uuid
  references public.relationship_photo_albums(id) on delete set null;
create index if not exists relationship_photos_album_date_idx
  on public.relationship_photos(album_id, photo_date desc, created_at desc);

grant select, insert, update, delete on public.relationship_photo_albums to authenticated;
grant update (caption, album_id) on public.relationship_photos to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'relationship_photo_albums'
  ) then
    alter publication supabase_realtime add table public.relationship_photo_albums;
  end if;
end $$;
