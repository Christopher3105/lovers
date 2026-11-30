-- Limit each account to five saved quick-reaction emojis.
-- Keep the first five chosen emojis if an older preference contains more.
update public.profiles
set reaction_emojis = reaction_emojis[1:5]
where cardinality(reaction_emojis) > 5;

alter table public.profiles
  drop constraint if exists profiles_reaction_emojis_count_check;

alter table public.profiles
  add constraint profiles_reaction_emojis_count_check
  check (cardinality(reaction_emojis) between 1 and 5);
