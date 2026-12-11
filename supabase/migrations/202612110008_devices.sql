-- 11단계: 승인한 기기와 그 기기에 묶인 짧은 서명 세션입니다.
-- 기기는 승인 대기(approved_at 비어 있음)로 등록되고, 관리자가 이 DB에서 approved_at을 채워야 승인됩니다.
-- 일반 로그인 권한은 모두 회수하고 서버 전용 역할에만 필요한 권한을 줍니다. 서버 역할은 기기를 삭제할 수 없습니다.
begin;

create table if not exists public.devices (
  device_id text primary key check (device_id ~ '^[0-9a-f]{16}$'),
  owner_id uuid not null references auth.users (id) on delete cascade,
  credential_id text not null unique,
  public_key text not null,
  sign_count bigint not null default 0,
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  revoked_at timestamptz
);

create table if not exists public.device_sessions (
  session_id uuid primary key,
  device_id text not null references public.devices (device_id) on delete cascade,
  owner_id uuid not null,
  session_key text not null,
  expires_at timestamptz not null
);

create index if not exists devices_owner_idx on public.devices (owner_id);

alter table public.devices enable row level security;
alter table public.device_sessions enable row level security;
revoke all on table public.devices, public.device_sessions from public, anon, authenticated, service_role;
grant select, insert on table public.devices to service_role;
grant update (sign_count) on table public.devices to service_role;
grant select, insert on table public.device_sessions to service_role;

commit;
