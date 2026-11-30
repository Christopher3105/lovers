-- ================================================================
-- LOVERS DATABASE — gallery-thumbnails-and-storage.sql
-- Beginner note: Each block below creates or updates one database object.
-- CREATE TABLE = make a place to store rows. INDEX = speed up searches.
-- ENABLE ROW LEVEL SECURITY + CREATE POLICY = decide which signed-in
-- users may read or change rows. GRANT = give a database role permission.
-- ================================================================

-- Lightweight gallery previews and private storage dashboard metrics.

-- Create relationship photo thumbnails: stores the records used by this part of the website.
create table if not exists public.relationship_photo_thumbnails (
  photo_id uuid primary key references public.relationship_photos(id) on delete cascade,
  thumbnail_path text not null unique,
  created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Update relationship photo thumbnails. Check the column or security change below.
alter table public.relationship_photo_thumbnails enable row level security;

-- Remove the old "Couple members can view gallery thumbnails" policy before defining its updated version.
drop policy if exists "Couple members can view gallery thumbnails"
  on public.relationship_photo_thumbnails;
-- Security policy "Couple members can view gallery thumbnails": controls who may perform this operation.
create policy "Couple members can view gallery thumbnails"
  on public.relationship_photo_thumbnails for select to authenticated
  using (exists (select 1 from public.relationship_members m where m.user_id = (select auth.uid())));

-- Remove the old "Members can register their own gallery thumbnails" policy before defining its updated version.
drop policy if exists "Members can register their own gallery thumbnails"
  on public.relationship_photo_thumbnails;
-- Security policy "Members can register their own gallery thumbnails": controls who may perform this operation.
create policy "Members can register their own gallery thumbnails"
  on public.relationship_photo_thumbnails for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (select 1 from public.relationship_members m where m.user_id = (select auth.uid()))
  );

-- Grant database permissions on relationship photo thumbnails to the role named below.
grant select, insert on public.relationship_photo_thumbnails to authenticated;

-- Remove the old "Relationship members can delete gallery preview files" policy before defining its updated version.
drop policy if exists "Relationship members can delete gallery preview files" on storage.objects;
-- Security policy "Relationship members can delete gallery preview files": controls who may perform this operation.
create policy "Relationship members can delete gallery preview files"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'relationship-gallery'
    and (storage.foldername(name))[2] = '_thumbnails'
    and exists (select 1 from public.relationship_members m where m.user_id = (select auth.uid()))
  );

-- Function public.get_lovers_storage_usage: reusable SQL logic called by the app or another database object.
create or replace function public.get_lovers_storage_usage()
returns table (category text, bytes bigint, file_count bigint, metric_type text)
language sql
stable
security invoker
set search_path = ''
as $function$
  with authorized_member as (
    select exists (
      select 1 from public.relationship_members m where m.user_id = (select auth.uid())
    ) as allowed
  ),
  database_usage as (
    select pg_catalog.pg_database_size(pg_catalog.current_database())::bigint as used_bytes
    from authorized_member where allowed
  ),
  storage_usage as (
    select
      o.bucket_id,
      (o.bucket_id = 'relationship-gallery' and (storage.foldername(o.name))[2] = '_thumbnails') as is_preview,
      coalesce(sum(coalesce(nullif(o.metadata->>'size', '')::bigint, 0)), 0)::bigint as used_bytes,
      count(*)::bigint as used_files
    from storage.objects o
    cross join authorized_member a
    where a.allowed and o.bucket_id in ('relationship-gallery','chat-images','profile-media','relationship-voice')
    group by o.bucket_id, is_preview
  )
  select 'Database'::text, d.used_bytes, 0::bigint, 'database'::text from database_usage d
  union all
  select
    case
      when s.bucket_id = 'relationship-gallery' and s.is_preview then 'Gallery previews'
      when s.bucket_id = 'relationship-gallery' then 'Gallery photos'
      when s.bucket_id = 'chat-images' then 'Chat images'
      when s.bucket_id = 'profile-media' then 'Profile media'
      when s.bucket_id = 'relationship-voice' then 'Voice recordings'
      else s.bucket_id
    end::text,
    s.used_bytes,
    s.used_files,
    'storage'::text
  from storage_usage s;
$function$;

revoke all on function public.get_lovers_storage_usage() from public;
revoke all on function public.get_lovers_storage_usage() from anon;
-- Grant database permissions on function to the role named below.
grant execute on function public.get_lovers_storage_usage() to authenticated;


-- Index used for thumbnail ownership and profile cleanup.
-- Create index relationship_photo_thumbnails_created_by_idx: helps the database find matching rows more quickly.
create index if not exists relationship_photo_thumbnails_created_by_idx
  on public.relationship_photo_thumbnails(created_by);
