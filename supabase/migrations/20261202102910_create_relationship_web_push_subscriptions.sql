-- Browser Web Push subscriptions for messages delivered while a Lovers tab is closed.
-- Subscription endpoints and encryption keys are private capability data: users can
-- manage only their own rows; the server-side Edge Function uses service_role.

create table if not exists public.relationship_web_push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  subscription jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint relationship_web_push_endpoint_https
    check (endpoint ~ '^https://')
);

create index if not exists relationship_web_push_subscriptions_user_id_idx
  on public.relationship_web_push_subscriptions(user_id);

alter table public.relationship_web_push_subscriptions enable row level security;

drop policy if exists "Users manage their own web push subscriptions"
  on public.relationship_web_push_subscriptions;

create policy "Users manage their own web push subscriptions"
  on public.relationship_web_push_subscriptions
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.relationship_web_push_subscriptions from anon, public;
grant select, insert, update, delete
  on public.relationship_web_push_subscriptions to authenticated;
grant all on public.relationship_web_push_subscriptions to service_role;
