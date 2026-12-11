-- 10단계: 메모 사본을 생성·수정 때마다 쌓는 버전 기록으로 바꿉니다.
-- 사본은 계속 추가만 할 수 있고, 서버 전용 역할에도 수정·삭제 권한이 없습니다.
begin;

alter table public.notes_backup drop constraint if exists notes_backup_pkey;
alter table public.notes_backup add column if not exists version_id bigint generated always as identity;
alter table public.notes_backup add primary key (version_id);
create index if not exists notes_backup_note_owner_version_idx
  on public.notes_backup (note_id, owner_id, version_id desc);

revoke all on table public.notes_backup from public, anon, authenticated, service_role;
grant select, insert on table public.notes_backup to service_role;
grant usage on sequence public.notes_backup_version_id_seq to service_role;

commit;
