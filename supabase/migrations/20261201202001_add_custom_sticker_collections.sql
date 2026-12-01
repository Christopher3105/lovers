-- Keep custom sticker files private and group them into three collections.
alter table public.custom_stickers
  add column if not exists category text not null default 'husband';

alter table public.custom_stickers
  drop constraint if exists custom_stickers_category_check;

alter table public.custom_stickers
  add constraint custom_stickers_category_check
  check (category in ('husband', 'wife', 'us'));

update public.custom_stickers
set category = 'husband'
where category is null;

-- The owner index supports the foreign key and owner-scoped deletion policy.
create index if not exists custom_stickers_owner_id_idx
  on public.custom_stickers (owner_id);

-- This matches the category filter and newest-first ordering in the sticker tray.
create index if not exists custom_stickers_category_id_idx
  on public.custom_stickers (category, id desc);

-- Evaluate auth.uid() once per query instead of once per checked row.
drop policy if exists "Add stickers as yourself" on public.custom_stickers;
create policy "Add stickers as yourself"
  on public.custom_stickers
  for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and path like ((select auth.uid())::text || '/%')
  );

drop policy if exists "Remove your own stickers" on public.custom_stickers;
create policy "Remove your own stickers"
  on public.custom_stickers
  for delete
  to authenticated
  using (owner_id = (select auth.uid()));
