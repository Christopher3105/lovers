-- ================================================================
-- LOVERS DATABASE — relationship-tools.sql
-- Beginner note: Each block below creates or updates one database object.
-- CREATE TABLE = make a place to store rows. INDEX = speed up searches.
-- ENABLE ROW LEVEL SECURITY + CREATE POLICY = decide which signed-in
-- users may read or change rows. GRANT = give a database role permission.
-- ================================================================

-- Lovers: shared notes and personal saved/pinned messages
-- Run after the core Lovers database setup and relationship-space.sql.

-- Create relationship notes: stores the records used by this part of the website.
create table if not exists public.relationship_notes (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  content text not null default '' check (char_length(content) <= 12000),
  created_by uuid not null default auth.uid()
    references public.profiles(id) on delete cascade,
  updated_by uuid not null default auth.uid()
    references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Create index relationship_notes_updated_idx: helps the database find matching rows more quickly.
create index if not exists relationship_notes_updated_idx
  on public.relationship_notes(updated_at desc);

-- Update relationship notes. Check the column or security change below.
alter table public.relationship_notes enable row level security;
-- Remove the old "Relationship members can read shared notes" policy before defining its updated version.
drop policy if exists "Relationship members can read shared notes" on public.relationship_notes;
-- Security policy "Relationship members can read shared notes": controls who may perform this operation.
create policy "Relationship members can read shared notes"
  on public.relationship_notes for select to authenticated
  using (exists (
    select 1 from public.relationship_members m
    where m.user_id = (select auth.uid())
  ));
-- Remove the old "Relationship members can create shared notes" policy before defining its updated version.
drop policy if exists "Relationship members can create shared notes" on public.relationship_notes;
-- Security policy "Relationship members can create shared notes": controls who may perform this operation.
create policy "Relationship members can create shared notes"
  on public.relationship_notes for insert to authenticated
  with check (
    created_by = (select auth.uid()) and updated_by = (select auth.uid())
    and exists (select 1 from public.relationship_members m where m.user_id = (select auth.uid()))
  );
-- Remove the old "Relationship members can edit shared notes" policy before defining its updated version.
drop policy if exists "Relationship members can edit shared notes" on public.relationship_notes;
-- Security policy "Relationship members can edit shared notes": controls who may perform this operation.
create policy "Relationship members can edit shared notes"
  on public.relationship_notes for update to authenticated
  using (exists (select 1 from public.relationship_members m where m.user_id = (select auth.uid())))
  with check (
    updated_by = (select auth.uid())
    and exists (select 1 from public.relationship_members m where m.user_id = (select auth.uid()))
  );
-- Remove the old "Relationship members can delete shared notes" policy before defining its updated version.
drop policy if exists "Relationship members can delete shared notes" on public.relationship_notes;
-- Security policy "Relationship members can delete shared notes": controls who may perform this operation.
create policy "Relationship members can delete shared notes"
  on public.relationship_notes for delete to authenticated
  using (exists (select 1 from public.relationship_members m where m.user_id = (select auth.uid())));
-- Grant database permissions on relationship notes to the role named below.
grant select, insert, update, delete on public.relationship_notes to authenticated;

-- Create relationship saved messages: stores the records used by this part of the website.
create table if not exists public.relationship_saved_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  message_id bigint not null references public.messages(id) on delete cascade,
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, message_id)
);
-- Create index relationship_saved_messages_user_pin_idx: helps the database find matching rows more quickly.
create index if not exists relationship_saved_messages_user_pin_idx
  on public.relationship_saved_messages(user_id, pinned desc, created_at desc);

-- Update relationship saved messages. Check the column or security change below.
alter table public.relationship_saved_messages enable row level security;
-- Remove the old "Users can read their own saved messages" policy before defining its updated version.
drop policy if exists "Users can read their own saved messages" on public.relationship_saved_messages;
-- Security policy "Users can read their own saved messages": controls who may perform this operation.
create policy "Users can read their own saved messages"
  on public.relationship_saved_messages for select to authenticated
  using (user_id = (select auth.uid()));
-- Remove the old "Users can save messages from their conversations" policy before defining its updated version.
drop policy if exists "Users can save messages from their conversations" on public.relationship_saved_messages;
-- Security policy "Users can save messages from their conversations": controls who may perform this operation.
create policy "Users can save messages from their conversations"
  on public.relationship_saved_messages for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.messages msg
      where msg.id = message_id
        and (msg.sender_id = (select auth.uid()) or msg.receiver_id = (select auth.uid()))
    )
  );
-- Remove the old "Users can pin their own saved messages" policy before defining its updated version.
drop policy if exists "Users can pin their own saved messages" on public.relationship_saved_messages;
-- Security policy "Users can pin their own saved messages": controls who may perform this operation.
create policy "Users can pin their own saved messages"
  on public.relationship_saved_messages for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
-- Remove the old "Users can remove their own saved messages" policy before defining its updated version.
drop policy if exists "Users can remove their own saved messages" on public.relationship_saved_messages;
-- Security policy "Users can remove their own saved messages": controls who may perform this operation.
create policy "Users can remove their own saved messages"
  on public.relationship_saved_messages for delete to authenticated
  using (user_id = (select auth.uid()));
-- Grant database permissions on relationship saved messages to the role named below.
grant select, insert, update, delete on public.relationship_saved_messages to authenticated;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='relationship_notes') then
    -- Add a table to the supabase_realtime realtime publication so subscribed clients can receive changes.
alter publication supabase_realtime add table public.relationship_notes;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='relationship_saved_messages') then
    -- Add a table to the supabase_realtime realtime publication so subscribed clients can receive changes.
alter publication supabase_realtime add table public.relationship_saved_messages;
  end if;
end $$;
