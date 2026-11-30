-- Private push-device registry for native Lovers notifications.
-- This migration is additive: it does not alter or delete existing messages or media.

create table if not exists public.relationship_push_tokens (
  user_id uuid not null references public.profiles(id) on delete cascade,
  token text not null,
  platform text not null default 'android'
    check (platform in ('android')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, token)
);

alter table public.relationship_push_tokens enable row level security;

drop policy if exists "Users manage their own push tokens"
  on public.relationship_push_tokens;

create policy "Users manage their own push tokens"
  on public.relationship_push_tokens
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.relationship_push_tokens from anon, public;
grant select, insert, update, delete
  on public.relationship_push_tokens to authenticated;
grant all on public.relationship_push_tokens to service_role;
