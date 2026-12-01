-- Fix the missing privileges for sticker metadata inserts.
-- RLS continues to restrict inserts to the currently authenticated owner.
grant insert on table public.custom_stickers to authenticated;
grant usage, select on sequence public.custom_stickers_id_seq to authenticated;

-- Enable the fourth sticker collection.
alter table public.custom_stickers
  drop constraint if exists custom_stickers_category_check;

alter table public.custom_stickers
  add constraint custom_stickers_category_check
  check (category in ('husband', 'wife', 'us', 'other'));
