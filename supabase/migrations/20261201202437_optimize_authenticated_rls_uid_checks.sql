-- Keep the existing permissions while avoiding per-row auth.uid() evaluation.
drop policy if exists "Read your own conversations" on public.messages;
create policy "Read your own conversations"
  on public.messages for select to authenticated
  using (
    (select auth.uid()) = sender_id
    or (select auth.uid()) = receiver_id
  );

drop policy if exists "Receiver marks messages as read" on public.messages;
create policy "Receiver marks messages as read"
  on public.messages for update to authenticated
  using ((select auth.uid()) = receiver_id)
  with check ((select auth.uid()) = receiver_id);

drop policy if exists "Send messages as yourself" on public.messages;
create policy "Send messages as yourself"
  on public.messages for insert to authenticated
  with check ((select auth.uid()) = sender_id);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

drop policy if exists "Change your own reaction" on public.reactions;
create policy "Change your own reaction"
  on public.reactions for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "React as yourself" on public.reactions;
create policy "React as yourself"
  on public.reactions for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.messages m
      where m.id = reactions.message_id
        and (
          (select auth.uid()) = m.sender_id
          or (select auth.uid()) = m.receiver_id
        )
    )
  );

drop policy if exists "Remove your own reaction" on public.reactions;
create policy "Remove your own reaction"
  on public.reactions for delete to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "See reactions in your conversations" on public.reactions;
create policy "See reactions in your conversations"
  on public.reactions for select to authenticated
  using (
    exists (
      select 1
      from public.messages m
      where m.id = reactions.message_id
        and (
          (select auth.uid()) = m.sender_id
          or (select auth.uid()) = m.receiver_id
        )
    )
  );
