-- ================================================================
-- LOVERS DATABASE — relationship-space.sql
-- Beginner note: Each block below creates or updates one database object.
-- CREATE TABLE = make a place to store rows. INDEX = speed up searches.
-- ENABLE ROW LEVEL SECURITY + CREATE POLICY = decide which signed-in
-- users may read or change rows. GRANT = give a database role permission.
-- ================================================================

-- Lovers: shared calendar, private photo gallery, and shared to-do list.
-- Optimized lookup for unread incoming chat messages used by the Realtime recovery fallback.
-- Create index messages_unread_inbox_idx: helps the database find matching rows more quickly.
create index if not exists messages_unread_inbox_idx
  on public.messages (receiver_id, id asc)
  where read_at is null and deleted_at is null;


-- This script is idempotent and has already been applied to the connected Supabase project.

-- Private allow-list: only these two existing profiles can access the shared space.
-- Create relationship members: stores the records used by this part of the website.
create table if not exists public.relationship_members (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  added_at timestamptz not null default now()
);
-- Update relationship members. Check the column or security change below.
alter table public.relationship_members enable row level security;
-- Remove the old "Users can see their own relationship membership" policy before defining its updated version.
drop policy if exists "Users can see their own relationship membership" on public.relationship_members;
-- Security policy "Users can see their own relationship membership": controls who may perform this operation.
create policy "Users can see their own relationship membership"
  on public.relationship_members for select to authenticated
  using (user_id = (select auth.uid()));
-- Grant database permissions on relationship members to the role named below.
grant select on public.relationship_members to authenticated;

do $
begin
  if (select count(*) from public.profiles) <> 2 then
    raise exception 'Expected exactly two existing profiles before seeding relationship members.';
  end if;
  -- Add initial or default data to relationship members.
insert into public.relationship_members (user_id)
  select id from public.profiles
  on conflict (user_id) do nothing;
end $;

-- Create relationship events: stores the records used by this part of the website.
create table if not exists public.relationship_events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 100),
  description text not null default '',
  event_date date not null,
  color text not null default '#ff2a9d' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  repeat_yearly boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Create index relationship_events_title_date_uidx: helps the database find matching rows more quickly.
create unique index if not exists relationship_events_title_date_uidx
  on public.relationship_events (title, event_date);
-- Create index relationship_events_date_idx: helps the database find matching rows more quickly.
create index if not exists relationship_events_date_idx
  on public.relationship_events (event_date);
-- Create index relationship_events_created_by_idx: helps the database find matching rows more quickly.
create index if not exists relationship_events_created_by_idx
  on public.relationship_events (created_by);

-- Create relationship tasks: stores the records used by this part of the website.
create table if not exists public.relationship_tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  done boolean not null default false,
  created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
-- Create index relationship_tasks_created_idx: helps the database find matching rows more quickly.
create index if not exists relationship_tasks_created_idx
  on public.relationship_tasks (done, created_at desc);
-- Create index relationship_tasks_created_by_idx: helps the database find matching rows more quickly.
create index if not exists relationship_tasks_created_by_idx
  on public.relationship_tasks (created_by);

-- Create relationship photos: stores the records used by this part of the website.
create table if not exists public.relationship_photos (
  id uuid primary key default gen_random_uuid(),
  storage_path text not null unique,
  caption text not null default '' check (char_length(caption) <= 180),
  photo_date date not null default current_date,
  uploaded_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
-- Create index relationship_photos_date_idx: helps the database find matching rows more quickly.
create index if not exists relationship_photos_date_idx
  on public.relationship_photos (photo_date desc, created_at desc);
-- Create index relationship_photos_uploaded_by_idx: helps the database find matching rows more quickly.
create index if not exists relationship_photos_uploaded_by_idx
  on public.relationship_photos (uploaded_by);

-- Update relationship photos. Check the column or security change below.
alter table public.relationship_photos
  add column if not exists source_message_id bigint
  references public.messages(id) on delete set null;
-- Create index relationship_photos_source_message_uidx: helps the database find matching rows more quickly.
create unique index if not exists relationship_photos_source_message_uidx
  on public.relationship_photos(source_message_id)
  where source_message_id is not null;

-- Update relationship events. Check the column or security change below.
alter table public.relationship_events enable row level security;
-- Update relationship tasks. Check the column or security change below.
alter table public.relationship_tasks enable row level security;
-- Update relationship photos. Check the column or security change below.
alter table public.relationship_photos enable row level security;

-- Remove the old "Couple members can read relationship events" policy before defining its updated version.
drop policy if exists "Couple members can read relationship events" on public.relationship_events;
-- Security policy "Couple members can read relationship events": controls who may perform this operation.
create policy "Couple members can read relationship events"
  on public.relationship_events for select to authenticated
  using (exists (
    select 1 from public.relationship_members m
    where m.user_id = (select auth.uid())
  ));

-- Remove the old "Couple members can add relationship events" policy before defining its updated version.
drop policy if exists "Couple members can add relationship events" on public.relationship_events;
-- Security policy "Couple members can add relationship events": controls who may perform this operation.
create policy "Couple members can add relationship events"
  on public.relationship_events for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (
    select 1 from public.relationship_members m
    where m.user_id = (select auth.uid())
  )
  );

-- Remove the old "Couple members can update relationship events" policy before defining its updated version.
drop policy if exists "Couple members can update relationship events" on public.relationship_events;
-- Security policy "Couple members can update relationship events": controls who may perform this operation.
create policy "Couple members can update relationship events"
  on public.relationship_events for update to authenticated
  using (exists (
    select 1 from public.relationship_members m
    where m.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.relationship_members m
    where m.user_id = (select auth.uid())
  ));

-- Remove the old "Couple members can delete relationship events" policy before defining its updated version.
drop policy if exists "Couple members can delete relationship events" on public.relationship_events;
-- Security policy "Couple members can delete relationship events": controls who may perform this operation.
create policy "Couple members can delete relationship events"
  on public.relationship_events for delete to authenticated
  using (exists (
    select 1 from public.relationship_members m
    where m.user_id = (select auth.uid())
  ));

-- Remove the old "Couple members can read shared tasks" policy before defining its updated version.
drop policy if exists "Couple members can read shared tasks" on public.relationship_tasks;
-- Security policy "Couple members can read shared tasks": controls who may perform this operation.
create policy "Couple members can read shared tasks"
  on public.relationship_tasks for select to authenticated
  using (exists (
    select 1 from public.relationship_members m
    where m.user_id = (select auth.uid())
  ));

-- Remove the old "Couple members can add shared tasks" policy before defining its updated version.
drop policy if exists "Couple members can add shared tasks" on public.relationship_tasks;
-- Security policy "Couple members can add shared tasks": controls who may perform this operation.
create policy "Couple members can add shared tasks"
  on public.relationship_tasks for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (
    select 1 from public.relationship_members m
    where m.user_id = (select auth.uid())
  )
  );

-- Remove the old "Couple members can update shared tasks" policy before defining its updated version.
drop policy if exists "Couple members can update shared tasks" on public.relationship_tasks;
-- Security policy "Couple members can update shared tasks": controls who may perform this operation.
create policy "Couple members can update shared tasks"
  on public.relationship_tasks for update to authenticated
  using (exists (
    select 1 from public.relationship_members m
    where m.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.relationship_members m
    where m.user_id = (select auth.uid())
  ));

-- Remove the old "Couple members can delete shared tasks" policy before defining its updated version.
drop policy if exists "Couple members can delete shared tasks" on public.relationship_tasks;
-- Security policy "Couple members can delete shared tasks": controls who may perform this operation.
create policy "Couple members can delete shared tasks"
  on public.relationship_tasks for delete to authenticated
  using (exists (
    select 1 from public.relationship_members m
    where m.user_id = (select auth.uid())
  ));

-- Remove the old "Couple members can read shared gallery" policy before defining its updated version.
drop policy if exists "Couple members can read shared gallery" on public.relationship_photos;
-- Security policy "Couple members can read shared gallery": controls who may perform this operation.
create policy "Couple members can read shared gallery"
  on public.relationship_photos for select to authenticated
  using (exists (
    select 1 from public.relationship_members m
    where m.user_id = (select auth.uid())
  ));

-- Remove the old "Users add their own gallery metadata" policy before defining its updated version.
drop policy if exists "Users add their own gallery metadata" on public.relationship_photos;
-- Security policy "Users add their own gallery metadata": controls who may perform this operation.
create policy "Users add their own gallery metadata"
  on public.relationship_photos for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and exists (
    select 1 from public.relationship_members m
    where m.user_id = (select auth.uid())
  )
  );

-- Remove the old "Users remove their own gallery metadata" policy before defining its updated version.
drop policy if exists "Users remove their own gallery metadata" on public.relationship_photos;
-- Security policy "Users remove their own gallery metadata": controls who may perform this operation.
create policy "Users remove their own gallery metadata"
  on public.relationship_photos for delete to authenticated
  using (uploaded_by = (select auth.uid()));

-- Remove the old "Users can edit their own gallery captions" policy before defining its updated version.
drop policy if exists "Users can edit their own gallery captions" on public.relationship_photos;
-- Security policy "Users can edit their own gallery captions": controls who may perform this operation.
create policy "Users can edit their own gallery captions"
  on public.relationship_photos for update to authenticated
  using (
    uploaded_by = (select auth.uid())
    and exists (
      select 1 from public.relationship_members m
      where m.user_id = (select auth.uid())
    )
  )
  with check (
    uploaded_by = (select auth.uid())
    and exists (
      select 1 from public.relationship_members m
      where m.user_id = (select auth.uid())
    )
  );