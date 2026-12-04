begin;

alter table public.notes enable row level security;
revoke all on table public.notes from public, anon, authenticated;
grant select, insert, update, delete on table public.notes to authenticated;

drop policy if exists notes_owner_select on public.notes;
create policy notes_owner_select on public.notes for select to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists notes_owner_insert on public.notes;
create policy notes_owner_insert on public.notes for insert to authenticated
  with check ((select auth.uid()) = owner_id);

drop policy if exists notes_owner_update on public.notes;
create policy notes_owner_update on public.notes for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

drop policy if exists notes_owner_delete on public.notes;
create policy notes_owner_delete on public.notes for delete to authenticated
  using ((select auth.uid()) = owner_id);

commit;
