# BYTE BACK 방어전 자료실 R10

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

## 10단계 · 백업에서 자료실을 되살립니다

### 안전 정책 사본

안전 정책은 `src/decider.mjs`, `aleph.config.json`의 `allowedRoutes`, `supabase/migrations`의 DB 접근 정책입니다. `policy-backup/`에 사본과 SHA-256 해시(`manifest.json`)가 있습니다. 시험 정책은 `policy-test/`에만 만들며 Git에 올리지 않습니다. 실제 운영 파일은 도구가 바꾸지 않습니다. 사본이 없거나 해시가 맞지 않으면 모든 명령이 중단됩니다.

1. `node scripts/policy-backup.mjs simulate`: 시험 사본을 만들고 기기 규칙 한 줄을 일부러 끕니다.
2. `node scripts/policy-backup.mjs diff`: 검증한 사본과 시험 정책의 차이만 봅니다.
3. `node scripts/policy-backup.mjs restore`: 되돌릴 버전과 바뀔 항목만 보여 주고 실행하지 않습니다.
4. `node scripts/policy-backup.mjs restore --yes`: 바뀐 파일만 사본으로 되돌리고 다시 대조합니다.
5. 운영 정책을 바꾼 뒤에는 `node scripts/policy-backup.mjs snapshot --force`로 새 사본을 만듭니다.

### 메모 한 건 복구

- **서비스·경로:** `notes` 서비스의 `POST /api/notes/:id/restore` (`aleph.config.json`의 `restoreRoute`).
- **사본:** 메모를 만들거나 고칠 때마다(`POST /api/notes`, `PUT /api/notes/:id`) 내용을 비공개 테이블 `notes_backup`에 새 버전으로 쌓습니다(`202612110005`, `202612110006` 마이그레이션). 일반 로그인 권한은 없고 서버 전용 역할에는 읽기·추가만 있어 사본을 덮어쓰거나 지울 수 없습니다.
- **대조:** 복구는 요청자 소유의 사본 버전만 봅니다. 현재 내용과 같은 마지막 버전의 바로 앞 버전(삭제됐으면 가장 최근 버전, 사본에 없는 내용이면 가장 최근 버전)을 고르고, 그 버전의 내용 해시가 맞을 때만 그 한 건을 되살립니다. 변조된 메모는 덮어쓰고 삭제된 메모는 다시 넣습니다. 다른 메모와 다른 사용자의 자료는 건드리지 않으며, 응답에는 ID와 해시만 담습니다. 다른 사람의 메모 ID는 `BACKUP_NOT_FOUND`로 거부합니다.
- **한계:** 사본이 원본과 같은 Supabase 프로젝트에 있습니다. API를 통한 변조·삭제는 되돌릴 수 있지만, 프로젝트 전체 손실이나 서버 전용 키 유출에는 함께 영향을 받습니다. 다른 저장소·다른 권한으로 분리하는 것은 이후 개선 과제입니다.
- **복원 대상:** 시험 계정 B는 심판 발급자의 계정이며 메모 ID는 심판이 정합니다. 그래서 고정 ID는 적지 않았습니다. 심판 실행에서 B가 만든 메모 가운데 하나가 대상입니다.

### 복구 뒤 다시 확인할 순서

| 순서 | 명령·요청 | 기대 결과 | 상태 |
|---|---|---|---|
| 1 | `node scripts/policy-backup.mjs diff` | 차이 없음 | 로컬 실행함 |
| 2 | `npm run decider:test` | 네 항목 통과 (6·7단계) | 로컬 실행함 |
| 3 | `npm run detect:test` | 여섯 항목 통과 (9단계) | 로컬 실행함 |
| 4 | `npm run test:restore` | 변조 뒤 복구, 두 번 복구, 복구 뒤 삭제, 재변조, 남의 메모, 사본 해시 불일치 6항목 통과 | 로컬 실행함 |
| 5 | `npm run bundle`의 점검 | 비로그인 `/api/notes`·복구 경로 401, 구역 점검 기대대로, 정책 사본 해시 확인, `post_restore_retest`(기기 규칙을 끈 변조 정책은 미등록 기기를 못 막고 사본으로 되돌린 정책은 모두 통과) | bundle 때 실행, 결과는 제출 묶음에 기록 |
| 6 | 배포에서 생성 → 정상 수정 → 변조 → 복구 → 다시 복구 → 삭제 → 복구 → 재수정·재변조 → 복구 | 정상 수정본으로 복구, 두 번째 복구는 변경 없음, 삭제 뒤에도 변조본이 아닌 정상본, 재변조 뒤 새 정상본 | 브라우저에서 수동 실측함 (2026-12-11, 일회용 실습 계정). 제출 묶음 점검에는 들어 있지 않음 |
| 7 | B가 A의 메모 ID로 복구·조회·수정·삭제·같은 ID 생성 | 404, 404, 404, 404, 409 거부 | 브라우저에서 수동 실측함 (2026-12-11, 일회용 실습 계정 두 개, 버전 사본 이전 코드. 소유자 대조 부분은 바뀌지 않음). 제출 묶음 점검에는 들어 있지 않음 |
| 8 | B의 시도 뒤 A의 메모와 사본 | 내용·소유자 그대로 | SQL로 확인함 (2026-12-11) |
| 9 | 심판의 시험 계정 B로 복구 | 심판 판정 | 미실행 (심판이 실행) |

## 시작 틀과 다음 단계

1단계는 본인의 공개 GitHub 저장소와 Vercel 배포를 만들고, `/data.json`에 실습용 가상 자료가 보이는 상태를 제출하는 단계였습니다. `vercel.json`은 `public` 디렉터리를 배포하며, 빌드는 Vercel의 GitHub 저장소·커밋·URL 정보로 `/aleph.json`을 생성합니다. 해당 정보가 없는 운영 빌드는 실패합니다. 심판은 공개 저장소의 커밋과 실제 배포도 확인합니다.

이후 단계는 [AGENTS.md](AGENTS.md)와 단계별 안내를 따릅니다. `src/decider.mjs`와 `src/detect.mjs`의 로컬 시험은 운영 심판 결과와 별개입니다.
