-- Keep chat sends idempotent when the browser retries after a lost response.
-- Remove the unused native Android FCM token table. Browser Web Push subscriptions
-- and all messages/media remain untouched.

alter table public.messages
  add column if not exists client_id uuid;

create unique index if not exists messages_sender_client_id_uidx
  on public.messages (sender_id, client_id)
  where client_id is not null;

drop table if exists public.relationship_push_tokens;
