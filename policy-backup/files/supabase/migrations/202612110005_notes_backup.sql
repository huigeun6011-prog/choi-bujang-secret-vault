-- 10단계: 메모를 처음 만들 때 남기는 비공개 사본입니다.
-- 일반 로그인 권한은 모두 회수하고 서버 전용 역할에는 읽기·추가만 줍니다. 수정·삭제 권한이 없어 사본을 덮어쓸 수 없습니다.
begin;

create table if not exists public.notes_backup (
  note_id uuid primary key,
  owner_id uuid not null,
  title text not null,
  content text not null,
  content_sha256 text not null check (content_sha256 ~ '^[0-9a-f]{64}$'),
  backed_up_at timestamptz not null default now()
);

alter table public.notes_backup enable row level security;
revoke all on table public.notes_backup from public, anon, authenticated, service_role;
grant select, insert on table public.notes_backup to service_role;

commit;
