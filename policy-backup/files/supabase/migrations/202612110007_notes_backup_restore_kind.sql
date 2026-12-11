-- 10단계: 사본 기록에 복구 기록 행을 함께 쌓습니다. 복구 기록 이후로는 되돌린 변조 버전을 다시 고르지 않습니다.
-- 기록은 계속 추가만 할 수 있습니다.
begin;

alter table public.notes_backup add column if not exists kind text not null default 'write';
alter table public.notes_backup drop constraint if exists notes_backup_kind_check;
alter table public.notes_backup add constraint notes_backup_kind_check check (kind in ('write', 'restore'));

revoke all on table public.notes_backup from public, anon, authenticated, service_role;
grant select, insert on table public.notes_backup to service_role;
grant usage on sequence public.notes_backup_version_id_seq to service_role;

commit;
