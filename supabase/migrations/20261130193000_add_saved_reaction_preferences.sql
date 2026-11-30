alter table public.profiles
  add column if not exists reaction_emojis text[] not null
  default array['❤️', '😂', '😮', '🔥', '👍']::text[];

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_reaction_emojis_count_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_reaction_emojis_count_check
      check (cardinality(reaction_emojis) between 1 and 8);
  end if;
end
$$;
