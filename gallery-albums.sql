-- ================================================================
-- LOVERS DATABASE — gallery-albums.sql
-- Beginner note: Each block below creates or updates one database object.
-- CREATE TABLE = make a place to store rows. INDEX = speed up searches.
-- ENABLE ROW LEVEL SECURITY + CREATE POLICY = decide which signed-in
-- users may read or change rows. GRANT = give a database role permission.
-- ================================================================

-- Lovers: shared photo albums.
-- Run once after the core relationship-space.sql setup.
-- Photos keep their own photo_date, so one album can contain memories from many dates.

-- Create relationship photo albums: stores the records used by this part of the website.
create table if not exists public.relationship_photo_albums (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 240),
  created_by uuid not null default auth.uid()
    references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Create index relationship_photo_albums_created_by_idx: helps the database find matching rows more quickly.
create index if not exists relationship_photo_albums_created_by_idx
  on public.relationship_photo_albums(created_by);
-- Create index relationship_photo_albums_name_idx: helps the database find matching rows more quickly.
create index if not exists relationship_photo_albums_name_idx
  on public.relationship_photo_albums(lower(name));

-- Update relationship photo albums. Check the column or security change below.
alter table public.relationship_photo_albums enable row level security;

-- Remove the old "Relationship members can read photo albums" policy before defining its updated version.
drop policy if exists "Relationship members can read photo albums" on public.relationship_photo_albums;
-- Security policy "Relationship members can read photo albums": controls who may perform this operation.
create policy "Relationship members can read photo albums"
  on public.relationship_photo_albums for select to authenticated
  using (exists (
    select 1 from public.relationship_members m
    where m.user_id = (select auth.uid())
  ));

-- Remove the old "Members can create their own photo albums" policy before defining its updated version.
drop policy if exists "Members can create their own photo albums" on public.relationship_photo_albums;
-- Security policy "Members can create their own photo albums": controls who may perform this operation.
create policy "Members can create their own photo albums"
  on public.relationship_photo_albums for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (
      select 1 from public.relationship_members m
      where m.user_id = (select auth.uid())
    )
  );

-- Remove the old "Members can update their own photo albums" policy before defining its updated version.
drop policy if exists "Members can update their own photo albums" on public.relationship_photo_albums;
-- Security policy "Members can update their own photo albums": controls who may perform this operation.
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

-- Remove the old "Members can delete their own photo albums" policy before defining its updated version.
drop policy if exists "Members can delete their own photo albums" on public.relationship_photo_albums;
-- Security policy "Members can delete their own photo albums": controls who may perform this operation.
create policy "Members can delete their own photo albums"
  on public.relationship_photo_albums for delete to authenticated
  using (
    created_by = (select auth.uid())
    and exists (
      select 1 from public.relationship_members m
      where m.user_id = (select auth.uid())
    )
  );

-- Update relationship photos. Check the column or security change below.
alter table public.relationship_photos
  add column if not exists album_id uuid
  references public.relationship_photo_albums(id) on delete set null;
-- Create index relationship_photos_album_date_idx: helps the database find matching rows more quickly.
create index if not exists relationship_photos_album_date_idx
  on public.relationship_photos(album_id, photo_date desc, created_at desc);

-- Grant database permissions on relationship photo albums to the role named below.
grant select, insert, update, delete on public.relationship_photo_albums to authenticated;
-- Grant database permissions on relationship photos to the role named below.
grant update (caption, album_id) on public.relationship_photos to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'relationship_photo_albums'
  ) then
    -- Add a table to the supabase_realtime realtime publication so subscribed clients can receive changes.
alter publication supabase_realtime add table public.relationship_photo_albums;
  end if;
end $$;
