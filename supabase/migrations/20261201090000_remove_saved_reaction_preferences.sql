-- Remove per-profile emoji shortcut preferences. Actual message reactions
-- are stored in public.reactions and are intentionally preserved.
alter table public.profiles
  drop constraint if exists profiles_reaction_emojis_count_check;

alter table public.profiles
  drop column if exists reaction_emojis;

-- Allow full Unicode emoji sequences, including joined/family emoji.
alter table public.reactions
  drop constraint if exists reactions_emoji_check;

alter table public.reactions
  add constraint reactions_emoji_check
  check (char_length(emoji) between 1 and 64);
