begin;

revoke all on table public.notes from public, anon, authenticated;

commit;
