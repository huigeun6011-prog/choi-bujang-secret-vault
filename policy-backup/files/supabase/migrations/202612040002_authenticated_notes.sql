begin;

alter table public.notes add column if not exists note_id uuid not null default gen_random_uuid();
create unique index if not exists notes_note_id_key on public.notes (note_id);
create index if not exists notes_owner_id_idx on public.notes (owner_id);

grant select, insert, update, delete on table public.notes to service_role;
grant usage on sequence public.notes_id_seq to service_role;

commit;
