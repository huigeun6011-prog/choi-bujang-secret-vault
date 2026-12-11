# BYTE BACK 방어전 자료실 R9

## 현재 단계

5단계 자료실은 로그인·세션 갱신·로그아웃을 Vercel의 `/api/session`에서 처리합니다. 브라우저는 같은 출처의 `/api/notes`에 요청하고, 서버는 `src/verify-login.mjs`로 로그인과 소유자를 확인합니다. 세션은 `HttpOnly`, `Secure`, `SameSite=Strict` 쿠키로 전달하며, 쿠키를 사용하는 쓰기 요청에는 자료실과 같은 출처를 요구합니다.

- 새 데이터베이스에는 `supabase/migrations`의 SQL을 파일명 순으로 적용합니다. 기존 4단계 DB에는 `202612040004_revoke_direct_notes_access.sql`을 적용해 메모 테이블에서 `PUBLIC`, `anon`, `authenticated`의 직접 권한을 회수합니다. RLS 정책과 서버 함수의 소유자 검사도 유지합니다. 원본 자료 경로는 `aleph.config.json`의 `originalApiUrl`에 기록합니다.
- Vercel 프로젝트의 Production 환경 변수에 `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`를 설정한 뒤 GitHub에서 배포합니다. 로그인은 서버 함수의 공개 키를 사용하고, 메모 요청은 별도의 서버 전용 키를 사용합니다. 브라우저 배포 파일에는 두 키 모두 들어가지 않습니다.
- `npm ci` 후 `npm run build -- --local`로 정적 빌드를 확인합니다. 실제 로그인을 확인하려면 Supabase Authentication의 Users에서 만든 실습 계정으로 배포 사이트에 로그인합니다. 로그인 뒤 메모를 추가·수정·삭제하고 로그아웃하면 로그인 화면으로 돌아옵니다.
- 배포의 `/api/notes`는 비로그인 요청에 HTTP 401을 반환합니다. `/data.json`은 404를 유지하며 `/aleph.json`에는 배포 단계와 커밋이 표시됩니다. `/`에는 `X-Content-Type-Options: nosniff`가 설정돼 있습니다. 옛 공개 커밋과 배포 이력에는 1단계 자료가 남을 수 있습니다.
- `bundle-notes.json`에 설명을 작성한 뒤 `npm run bundle`을 실행하면 현재 커밋의 제출 묶음이 `artifacts/submission.json`에 생성됩니다. 이 두 파일은 Git에 올리지 않습니다. 최종 판정은 방어전 상황실에서 확인합니다.

## 6단계 · 등록한 기기만 자료실에 들어옵니다

`src/decider.mjs`의 `device_registered` 규칙은 엔진이 전달한 `request.deviceRegistered`가 `true`일 때만 `allow`를 반환합니다. 값이 `false`이거나 없으면 `deny`와 이유 코드 `device_not_registered`로 거부합니다. 5단계의 로그인·세션·메모 API는 그대로입니다. 따로 설치할 접속 프로그램은 없습니다.

확인 순서:

1. `npm run decider:test`
2. `통과 · 등록 기기의 정상 요청`과 `통과 · 미등록 기기의 가상 요청`이 함께 나오는지 봅니다.
3. 이 명령은 가상 요청 연습입니다. 미등록 기기 공격은 심판이 따로 보냅니다.

## 7단계 · 평소와 다른 접속은 다시 확인합니다

`src/decider.mjs`의 `step_up_required` 규칙은 엔진이 넘긴 `signals`와 `recentEvents`에서 이상 신호를 셉니다. 기준은 `region: foreign`, `network: unusual`, 0~5시, 최근 사건 합계 10건 이상입니다. `unknown`이나 없는 값은 세지 않으며, 정상값으로 채우지도 않습니다. 이상 신호가 하나라도 있으면 영구 차단 대신 `step_up`을 돌려줍니다. `stepUp.verified`가 true이고 재인증이 300초 이내일 때만 허용합니다. 6단계 기기 규칙은 먼저 적용됩니다.

확인 순서:

1. `npm run decider:test`에서 네 항목이 모두 `통과`로 나오는지 봅니다.
2. `npm run fixture:7`에서 `정상 사건: allow`, `복합 이상 사건: step_up`이 나오는지 봅니다.
3. 엔진의 재로그인 시각 확인 계약은 이 저장소에 없습니다. 실제 자료 차단과 재로그인 뒤 허용은 미실행입니다. 기준선(시각, 사건 수, 300초)은 심판 판정을 보고 조정합니다.

## 8단계 · 자료마다 갈 수 있는 구역을 나눕니다

`src/decider.mjs`의 `resource_zone` 규칙은 서비스와 정확한 경로 모양으로 구역을 나눕니다. 메모(`notes`)는 ID 하나를 고르는 `GET·PUT·DELETE /notes/:id`만 허용하고, ID 없는 목록 경로는 거부합니다. 반 공지(`notices`)는 읽기만 허용하고 쓰기는 모두 거부합니다. 강사 자료와 알 수 없는 서비스·경로, 쿼리가 붙은 요청도 거부합니다. 거부 이유 코드는 `route_not_allowed`입니다. 메모 주인 비교는 판정기가 아니라 `api/notes.js`에서 합니다. 이 API는 검증된 사용자와 저장된 `owner_id`를 대조해 남의 메모에 404를 돌려줍니다. 판정기 규칙은 기기 → 구역 → 이상 접속 재확인 순으로 적용합니다. `aleph.config.json`의 `allowedRoutes`에는 판정기가 허용하는 메모 경로만 적었습니다.

확인 순서:

1. `npm run decider:test`에서 네 항목이 모두 `통과`로 나오는지 봅니다.
2. `npm run bundle`의 `resource_zone_local_fixture` 점검에서 `(기대와 다름)` 표시가 없는지 봅니다.
3. 공지 서비스 이름 `notices`는 계약에 없어 짐작한 값입니다. 이 앱에는 공지·강사 자료 API가 없어 강사 권한 대조는 미실행입니다.

## 9단계 · 도플갱어를 찾고 권한을 거둡니다

`src/detect.mjs`의 `detect(events)`는 사건마다 `at`·`method`·`identity.sub` 세 값만 읽습니다. `burst_read` 규칙은 같은 가명 사용자의 GET 사건이 어느 10분 구간(10분 미만 간격)에서든 120건을 넘으면 `{action: "propose_revocation", reasonCode: "burst_read", subject}`를 돌려줍니다. 그 밖에는 `{action: "observe"}`입니다. 정확히 120건, 다른 사용자끼리 합친 사건, 10분 밖으로 흩어진 사건은 의심하지 않습니다. 탐지기는 회수를 제안만 하며, 실제 권한 회수와 재접속 차단은 운영 엔진이 맡습니다. 판정기 응답 형식은 바꾸지 않았습니다.

확인 순서:

1. `npm run detect:test`에서 여섯 항목이 모두 `통과`로 나오는지 봅니다.
2. 이 명령은 가상 사건 연습입니다. 운영 반 엔진의 사건 전달과 접속 회수 연결은 이 저장소에서 시험하지 않았습니다.

## 시작 틀과 다음 단계

1단계는 본인의 공개 GitHub 저장소와 Vercel 배포를 만들고, `/data.json`에 실습용 가상 자료가 보이는 상태를 제출하는 단계였습니다. `vercel.json`은 `public` 디렉터리를 배포하며, 빌드는 Vercel의 GitHub 저장소·커밋·URL 정보로 `/aleph.json`을 생성합니다. 해당 정보가 없는 운영 빌드는 실패합니다. 심판은 공개 저장소의 커밋과 실제 배포도 확인합니다.

이후 단계는 [AGENTS.md](AGENTS.md)와 단계별 안내를 따릅니다. `src/decider.mjs`와 `src/detect.mjs`의 로컬 시험은 운영 심판 결과와 별개입니다.
