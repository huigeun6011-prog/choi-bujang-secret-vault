# BYTE BACK 방어전 자료실 R5

## 현재 단계

2단계 자료실은 Vercel의 `GET /api/notes`를 통해 Supabase의 가상 메모를 읽습니다. 브라우저는 제목과 본문만 받습니다. API는 3단계에서 로그인을 붙이기 전까지 누구나 호출할 수 있으므로 실습용 가상 메모만 저장합니다.

- Supabase SQL Editor에서 `supabase/migrations/202612040001_create_notes.sql`을 실행합니다. `notes` 테이블에는 `owner_id`가 있고 RLS가 켜져 있습니다. `anon`과 `authenticated`에는 읽기 권한이 없으며, 서버 함수는 `service_role`로 읽습니다.
- Vercel 프로젝트의 Production 환경 변수에 `SUPABASE_URL`과 `SUPABASE_SECRET_KEY`를 설정한 뒤 GitHub에서 배포합니다. 서버 전용 키는 브라우저, 저장소, 응답, 로그에 넣지 않습니다.
- `npm run build -- --local`로 로컬 정적 빌드를 확인합니다. 실제 메모 읽기와 배포 식별 정보는 Vercel 배포에서 확인합니다.
- 새 배포에서 `/`의 가상 메모 네 건, `/data.json`의 HTTP 404, `/aleph.json`의 단계와 커밋, `/`의 `X-Content-Type-Options: nosniff`를 확인합니다. 가상 메모 본문 네 건을 `git grep -F`로 최신 공개 커밋에서 검색하고 정적 결과물에서도 확인합니다. 옛 공개 커밋과 배포 이력에는 1단계 자료가 남을 수 있습니다.
- `bundle-notes.json`에 설명을 작성한 뒤 `npm run bundle`을 실행하면 현재 커밋의 제출 묶음이 `artifacts/submission.json`에 생성됩니다. 이 두 파일은 Git에 올리지 않습니다. 최종 판정은 방어전 상황실에서 확인합니다.

## 시작 틀과 다음 단계

1단계는 본인의 공개 GitHub 저장소와 Vercel 배포를 만들고, `/data.json`에 실습용 가상 자료가 보이는 상태를 제출하는 단계였습니다. `vercel.json`은 `public` 디렉터리를 배포하며, 빌드는 Vercel의 GitHub 저장소·커밋·URL 정보로 `/aleph.json`을 생성합니다. 해당 정보가 없는 운영 빌드는 실패합니다. 심판은 공개 저장소의 커밋과 실제 배포도 확인합니다.

3단계 이후에는 [AGENTS.md](AGENTS.md)와 해당 단계 안내에 따라 로그인, 허용 경로, 원본 API, 정책 규칙을 추가합니다. `src/decider.mjs`와 `src/detect.mjs`의 로컬 시험은 운영 심판 결과와 별개입니다.
