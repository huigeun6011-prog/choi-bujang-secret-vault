# BYTE BACK 방어전 자료실 R5

## 현재 단계

4단계 자료실은 Supabase Auth로 로그인한 계정에 자기 가상 메모의 조회·추가·수정·삭제를 허용합니다. 서버는 기존 `src/verify-login.mjs`로 토큰을 검증하고 소유자 ID를 결정합니다. 소유자 필드가 포함된 쓰기 요청은 거부합니다. 토큰이 없거나 유효하지 않으면 HTTP 401과 JSON 오류를 반환합니다.

- 새 데이터베이스에는 `supabase/migrations`의 SQL을 파일명 순으로 적용합니다. 기존 3단계 DB에는 `202612040003_note_owner_policies.sql`을 적용합니다. `anon`의 권한을 회수하고 `authenticated`에는 네 가지 메모 작업만 허용합니다. RLS는 모든 작업을 자기 행으로 제한하며, 행의 소유자 변경도 검사합니다. 실습 계정의 소유권은 Supabase에서 관리합니다.
- Vercel 프로젝트의 Production 환경 변수에 `SUPABASE_URL`과 `SUPABASE_SECRET_KEY`를 설정한 뒤 GitHub에서 배포합니다. 서버 전용 키는 브라우저, 저장소, 응답, 로그에 넣지 않습니다.
- `npm ci` 후 `npm run build -- --local`로 정적 빌드를 확인합니다. 실제 로그인을 확인하려면 Supabase Authentication의 Users에서 만든 실습 계정으로 배포 사이트에 로그인합니다. 로그인 뒤 메모를 추가·수정·삭제하고 로그아웃하면 로그인 화면으로 돌아옵니다.
- 배포의 `/api/notes`는 비로그인 요청에 HTTP 401을 반환합니다. `/data.json`은 404를 유지하며 `/aleph.json`에는 배포 단계와 커밋이 표시됩니다. `/`에는 `X-Content-Type-Options: nosniff`가 설정돼 있습니다. 옛 공개 커밋과 배포 이력에는 1단계 자료가 남을 수 있습니다.
- `bundle-notes.json`에 설명을 작성한 뒤 `npm run bundle`을 실행하면 현재 커밋의 제출 묶음이 `artifacts/submission.json`에 생성됩니다. 이 두 파일은 Git에 올리지 않습니다. 최종 판정은 방어전 상황실에서 확인합니다.

## 시작 틀과 다음 단계

1단계는 본인의 공개 GitHub 저장소와 Vercel 배포를 만들고, `/data.json`에 실습용 가상 자료가 보이는 상태를 제출하는 단계였습니다. `vercel.json`은 `public` 디렉터리를 배포하며, 빌드는 Vercel의 GitHub 저장소·커밋·URL 정보로 `/aleph.json`을 생성합니다. 해당 정보가 없는 운영 빌드는 실패합니다. 심판은 공개 저장소의 커밋과 실제 배포도 확인합니다.

이후 단계는 [AGENTS.md](AGENTS.md)와 단계별 안내를 따릅니다. `src/decider.mjs`와 `src/detect.mjs`의 로컬 시험은 운영 심판 결과와 별개입니다.
