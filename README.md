# BYTE BACK 방어전 자료실 R12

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

- **복원 대상 (시험 계정 B의 가상 메모 한 건):**
  - 메모 ID: `942633a4-9c1a-4c82-b0fb-e78d2b06e1b9`
  - 소유자: 시험 계정 B, 사용자 ID `40db1516-30d1-4d25-bdc8-b262f1c083f2`
  - 사본 내용 해시: `b1aa28f0a6fded35fde970ad89115e5648f231f6c2618cbf959b467ebd3855eb`
  - 해시 계산: SHA-256(`JSON.stringify([title, content])`)
  - 같은 값이 `aleph.config.json`의 `restoreTarget`에 있습니다. 메모 본문은 저장소에 넣지 않습니다.
- **서비스·경로:** `notes` 서비스의 `POST /api/notes/:id/restore` (`restoreRoute`).
- **비공개 사본:** Supabase의 `notes_backup` 테이블에 있습니다. 위 메모의 사본(`version_id` 14)은 2026-12-11에 침해 전 내용으로 떠 두었고, 다시 읽어 SQL과 코드 양쪽에서 같은 해시인지 확인했습니다. 일반 로그인 권한은 없고 서버 전용 역할에는 읽기·추가만 있어 사본을 덮어쓰거나 지울 수 없습니다(`202612110005`~`007` 마이그레이션). 메모를 만들거나 고치거나 복원할 때도 기록이 추가만 됩니다.
- **복원 규칙:** 요청한 메모 ID와 로그인한 사용자가 `restoreTarget`의 ID·소유자와 같을 때만 진행합니다. 다르면 `RESTORE_TARGET_ONLY`(404)입니다. 사본에서 ID·소유자·내용 해시 세 값이 모두 맞는 행만 쓰고, 하나라도 다르면 `BACKUP_HASH_MISMATCH`(409)로 중단합니다. 변조된 메모는 덮어쓰고 삭제된 메모는 다시 넣습니다. 다른 메모와 사본 기록은 건드리지 않고, 복원 사실은 사본 기록에 `restore` 행으로 추가합니다. 응답에는 ID·소유자·내용 해시만 담습니다.
- **한계:** 복원 대상이 설정에 고정된 한 건뿐인 과제용 구현입니다. 사본이 원본과 같은 Supabase 프로젝트에 있어, 프로젝트 전체 손실이나 서버 전용 키 유출에는 함께 영향을 받습니다.

### 복구 뒤 다시 확인할 순서

`npm run bundle`이 아래 1~6을 실제로 실행해 제출 묶음의 `attackAttempts`에 결과를 남깁니다.

| 순서 | 확인 | 기대 결과 | 상태 |
|---|---|---|---|
| 1 | 정책 사본 해시 (`policy_backup_verified`) | 사본 해시가 맞고 현재 정책과 차이 없음 | bundle 때 실행 |
| 2 | 정책 복구 뒤 판정기 재시험 (`post_restore_retest`, 6·7단계) | 기기 규칙을 끈 변조 정책은 미등록 기기를 못 막고, 사본으로 되돌린 정책은 정상 허용·금지 거부 | bundle 때 실행 |
| 3 | 메모 복구 연습 (`restore_target_drill`) | 가상 사본 한 건을 변조 뒤 복구하면 ID·소유자·내용 해시 일치, 다른 메모와 사본 유지 | bundle 때 실행 (로컬 가상 값) |
| 4 | 배포 재시험 (`post_restore_live_retest`, 1~5단계) | 첫 화면 200, `/data.json` 404, 비로그인 목록·복원 대상 조회·복구 401 | bundle 때 실행 |
| 5 | 구역 규칙 (`resource_zone_local_fixture`, 8단계) | 메모 하나 허용, 목록·공지 수정·강사 자료 거부 | bundle 때 실행 |
| 6 | 탐지 규칙 (`burst_read_local_fixture`, 9단계) | 121건 이상만 회수 제안 | bundle 때 실행 |
| 7 | `npm run test:restore` | 변조·삭제 뒤 복구, 다른 메모 유지, 대상 아닌 메모·다른 사용자 거부, 사본 없음·해시 불일치 중단 5항목 통과 | 로컬 실행함 |
| 8 | 시험 계정 B로 로그인해 실제 메모 변조 뒤 복구 | 200, 위 세 값과 일치 | 미실행 (시험 계정 B의 비밀번호가 남아 있지 않음) |
| 9 | 시험 계정 B·A로 로그인한 정상 요청과 B의 A 자료 요청 | A 정상 유지, B의 A 자료 거부 | 미실행 (로그인 정보 없음) |

참고: 고정 대상 방식으로 바꾸기 전(2026-12-11)에는 일회용 실습 계정 두 개로 배포에서 변조·삭제 뒤 복구와 다른 계정의 복구·조회·수정·삭제 거부를 브라우저에서 직접 확인했습니다. 이 기록은 제출 묶음 점검에 들어 있지 않으며, 현재 고정 대상 구현에 대한 결과가 아닙니다.

## 11단계 · 나만의 접속 앱을 완성합니다

자료실을 설치형 웹앱으로 다듬고 기기 승인 흐름을 붙였습니다. 따로 설치하는 접속 프로그램은 없습니다. 앱 설치는 기기 확인이 아닙니다.

- **앱 화면**
  - `public/manifest.webmanifest`에 앱 이름 「BYTE BACK 내 자료실」과 아이콘이 있습니다.
  - `public/sw.js`는 오프라인 안내 페이지(`public/offline.html`) 하나만 보관합니다. 메모·API 응답·키는 캐시하지 않습니다.
- **기기 등록 (`POST /api/device`, `register`)** — 처리는 `src/device-api.mjs`. `vercel.json`이 `/api/device`를 `api/notes.js`로 넘깁니다.
  - 로그인 뒤 WebAuthn(Windows Hello·패스키 등)으로 이 기기의 공개키를 등록합니다.
  - 등록한 기기는 승인 대기 상태입니다. 기기 ID는 공개키 지문 16자리입니다.
- **기기 승인**
  - API나 화면 버튼에는 승인 기능이 없습니다.
  - 서버 전용 키에도 `approved_at`을 고칠 권한이 없습니다(`202612110008_devices.sql`).
  - 관리자가 Supabase SQL에서 기기 ID를 대조한 뒤 승인합니다: `update public.devices set approved_at = now() where device_id = '<기기 ID>';`
  - 회수할 때는 `revoked_at`을 채웁니다.
- **기기 확인 (`bind`)**
  - 브라우저는 메모리에만 두는 임시 P-256 서명 키를 만듭니다. 이 키는 내보낼 수 없습니다.
  - 그 공개키를 WebAuthn challenge에 넣어 인증기로 서명합니다.
  - 서버는 출처·사이트·challenge·서명·서명 횟수를 확인합니다. 승인된 기기일 때만 30분짜리 기기 세션을 만듭니다.
- **보호 요청**
  - `/api/notes`의 모든 요청은 `X-Device-Session`, `X-Device-Time`, `X-Device-Signature`가 있어야 합니다.
  - 서명 대상은 `방법 · 서버가 다시 만든 경로 · 시각 · 본문 SHA-256`입니다.
  - 서명이 없으면 403 `DEVICE_SIGNATURE_REQUIRED`를 돌려줍니다. 서명 뒤 경로나 본문을 바꾸면 403 `DEVICE_SIGNATURE_INVALID`를 돌려줍니다.
  - 미승인·회수 기기는 403 `DEVICE_NOT_APPROVED`, 60초 넘은 서명은 403 `DEVICE_SIGNATURE_EXPIRED`를 돌려줍니다.
- **브라우저 저장소**
  - 기기 키, 임시 키, 기기 세션을 localStorage·sessionStorage·IndexedDB에 넣지 않습니다.
  - 그래서 새로고침하면 다시 「이 기기로 확인」을 눌러야 합니다.
- **판정기:** `src/decider.mjs`와 `RULE_IDS`는 바꾸지 않았습니다. 판정기의 `deviceRegistered`는 운영 엔진이 주는 값 그대로입니다.

한계:

- 등록에서 인증기 증명(attestation)을 검사하지 않습니다. 그래서 관리자 승인이 실제 기기 확인 역할을 합니다.
- 같은 서명 요청을 60초 안에 다시 보내는 재전송은 막지 않습니다.
- 만료된 기기 세션 행은 지우지 않습니다.
- WebAuthn 사이트는 `publicAppUrl`의 주소 하나입니다. 다른 Vercel 별칭 주소에서는 기기 확인이 되지 않습니다.

확인 순서:

1. **로컬 시험:** `npm run test:device`. 서명 없음·경로 변경·본문 변경·다른 키·만료·미승인을 거부하고 정상 서명만 통과해야 합니다.
2. **배포 화면:** 로그인합니다.
   - 기기 확인 화면만 보이고 메모 목록은 없어야 합니다.
   - 「이 기기 등록 요청」을 누르면 승인 대기 기기 ID가 나와야 합니다.
3. **승인 전 확인:** 「이 기기로 확인」을 누르면 「승인 대기」가 나오고 자료는 열리지 않아야 합니다.
4. **승인 뒤 확인:** 관리자가 SQL로 승인한 뒤 「이 기기로 확인」을 누릅니다. 기존 메모 화면이 열리고 추가·수정·삭제가 되어야 합니다.
5. **묶음 점검:** `npm run bundle`.
   - 묶음에는 다음 점검이 들어갑니다:
     - `unsigned_protected_request_local`
     - `path_changed_after_signing_local`
     - `body_changed_after_signing_local`: 로컬 기기 관문 실행
     - `install_app_live`: 배포의 manifest와 비로그인 기기 상태 확인
   - 로그인하고 승인된 기기로 배포에 보낸 요청은 묶음에 넣지 않았습니다. 아래 수동 실측을 참고하세요.

배포 수동 실측 (2026-12-11, 커밋 `8a8b5f8`):
- 실행 방법: 일회용 계정 `aleph-stage11-device3@example.com`으로 로그인했고, 브라우저와 WebAuthn 인증기 역할은 node 키가 맡았습니다.
- 등록과 승인:

  | 요청 | 결과 |
  |---|---|
  | 기기 등록 전 목록 | 403 `DEVICE_SIGNATURE_REQUIRED` |
  | 등록 | 201 승인 대기 |
  | 승인 전 확인 | 403 `DEVICE_PENDING` |
  | 관리자 SQL 승인 뒤 확인 | 200 |

- 승인 기기의 서명 요청:

  | 요청 | 결과 |
  |---|---|
  | 목록 | 200 |
  | 추가 | 201 |
  | 수정 | 200 |

- 서명 뒤 변조:

  | 요청 | 결과 |
  |---|---|
  | 서명 제거 | 403 `DEVICE_SIGNATURE_REQUIRED` |
  | 다른 메모 경로 | 403 `DEVICE_SIGNATURE_INVALID` |
  | 복구 경로 | 403 `DEVICE_SIGNATURE_INVALID` |
  | 본문 변경 | 403 `DEVICE_SIGNATURE_INVALID` |
  | DELETE로 변경 | 403 `DEVICE_SIGNATURE_INVALID` |

  변조 시도 뒤에도 메모 본문은 서명한 값 그대로였습니다.
- 같은 요청을 그대로 다시 보내면 200이었습니다. 위의 재전송 한계입니다.
- 회수: 관리자 SQL로 회수한 뒤 서명 요청은 403 `DEVICE_NOT_APPROVED`, 기기 확인은 403 `DEVICE_REVOKED`였습니다.
- 시험 메모는 삭제했습니다.
- 미실행: 실제 브라우저의 WebAuthn 화면(Windows Hello 등)으로 진행하는 등록·확인. 자동화 브라우저가 가상 인증기를 받지 않았습니다.

## 12단계 · 탈환 작전실을 완성합니다

### 탈환 작전실 (화면)

로그인하고 승인 기기로 확인하면 메모 아래에 「탈환 작전실」이 보입니다. 값은 모두 서버 `GET /api/ops`의 응답에서 옵니다. 이 요청도 메모 요청과 같은 기기 서명 관문을 거칩니다. 메모 본문과 제목은 서버가 읽지 않습니다.

| 항목 | 출처 |
|---|---|
| 판정기 규칙 | `src/decider.mjs`의 `RULE_IDS` |
| 탐지 규칙 | `src/detect.mjs`의 `burst_read`. 운영 엔진의 사건 전달은 이 앱에 연결되지 않아 「미연결」로 표시합니다. |
| 기기·회수 상태 | `devices` 테이블에서 이 계정의 기기 상태(승인 대기·승인됨·회수됨) |
| 복구 사본 | `notes_backup`에서 이 계정의 메모 수, 버전 수(쓰기·복구), 마지막 복구 시각, 고정 복구 대상 |

### 1~11단계 시험표

- 실행: `npm run ops:check -- --write`
- 동작:
  - 정상·금지 시험 30건을 실행합니다.
  - 배포에는 GET·HEAD 요청만 보냅니다. 쓰기(POST) 2건은 제출 묶음과 같게 미실행으로 남깁니다.
  - 배포 요청에는 점검 꼬리표 `alephEvidence: { caseId, requestKey: 'probe' }`를 붙입니다.
  - 제출 묶음의 `ops_table_measured`와 화면 시험표 요약(`public/ops-results.json`)은 같은 방식으로 실행한 결과입니다.
  - `docs/OPS_RESULTS.md`와 `public/ops-results.json`에 기대 결과, 실제 결과, 요청 ID(Vercel `x-vercel-id`, Supabase `sb-request-id`), 확인 시각을 남깁니다.
  - 화면 아래 「1~11단계 시험표」는 이 파일을 그대로 보여 줍니다.
- 실행 위치 구분:
  - 「배포」: 실제 배포 주소에 보낸 요청
  - 「로컬」: 이 저장소의 판정기·탐지기·기기 관문·복구 함수를 가상 입력으로 실행한 결과
  - 「미실행」: 로그인 계정이나 승인 기기가 필요해 보내지 않은 요청. 통과로 세지 않습니다.
- 이 표는 심판 판정이 아니며, 41종 공격 전체를 대신하지 않습니다.
- 제출 묶음은 심판의 격리 환경에서도 끝까지 돌아야 합니다.
  - 그래서 `npm run bundle`은 `node:fs`·`path`·`url`·`child_process`·`crypto`(sha256·`randomUUID`)만 씁니다.
  - 요청은 GET·HEAD만 보냅니다.
  - 쓰기(POST) 요청과 서명 함수가 필요한 점검은 `not_run`으로 남깁니다.
  - 배포 요청을 보내지 않은 점검(로컬 가상 실행만 한 점검)의 `observed`도 `not_run`으로 시작합니다. 로컬 실행 결과는 그 뒤에 덧붙입니다.
  - 실제로 보낸 요청에는 그 점검의 `attackId`를 꼬리표로 붙이고, 받은 HTTP 상태를 적습니다.
  - 같은 점검의 전체 실행 결과는 `npm run ops:check -- --write`로 만든 `docs/OPS_RESULTS.md`에 있습니다.
- `npm run bundle`도 같은 시험을 다시 실행합니다. 연속 공격 세 묶음과 표 요약을 제출 묶음에 기록합니다:
  - `combo_anon_then_other_note`
  - `combo_unregistered_then_revoked`
  - `combo_restore_then_unsigned_and_zone`
  - `ops_table_measured`

### 출처: 제공 엔진과 학생 작업

| 구분 | 내용 |
|---|---|
| **ALEPH SDP 엔진 (운영 측 제공)** | 반 엔진·릴레이가 신원·기기·경로를 먼저 확인하고 `aleph.decision.v1` 요청을 판정기에 넘깁니다. 실제 기기 등록 여부(`deviceRegistered`), 사건 전달과 권한 회수, 심판 접수(`judgeIssuer`)도 운영 측이 맡습니다. 계약은 `docs/DECIDER_REQUEST.md`, `docs/DETECT_EVENTS.md`에 있습니다. 시작 틀 문서는 `package/`에 있습니다. |
| **학생 작업** | 판정기 `src/decider.mjs`, 탐지 규칙 `src/detect.mjs` |
|  | 자료실 API `api/notes.js`, `api/session.js`, `src/verify-login.mjs`, `src/session-cookies.mjs` |
|  | 복구 `src/restore.mjs`(`restoreNote`), `scripts/policy-backup.mjs`, `policy-backup/` |
|  | 접속 앱과 기기 승인: `public/`, `src/device.mjs`, `src/device-api.mjs` |
|  | 작전실 `src/ops.mjs`, 시험표 `scripts/ops-check.mjs`(점검)·`scripts/ops-report.mjs`(파일 쓰기), 정책 사본 읽기 `scripts/policy-read.mjs`, DB 마이그레이션 `supabase/migrations/` |

### 검사 커밋과 과거 실측 커밋

- **검사 커밋:** 심판이 검사하는 커밋은 제출 묶음의 `commit` 값(`npm run bundle`을 실행한 HEAD)입니다. 배포의 `/aleph.json`도 같은 커밋을 보여야 합니다.
- **과거 실측 커밋:** 아래 기록은 그때의 커밋에서 실측한 것이며, 검사 커밋과 다를 수 있습니다.
  - 11단계 배포 수동 실측: `8a8b5f8`
  - 12단계 시험표 `docs/OPS_RESULTS.md`: 파일 머리의 「검사한 배포 커밋」을 봅니다.
- **그 뒤에 바뀐 것:**
  - 제출 묶음이 심판 격리 환경에서 돌도록 점검 코드의 모듈 연결을 바꿨습니다.
  - 기기 서명 검증을 node:crypto에서 표준 WebCrypto로 옮겼습니다. 검사 규칙과 응답 코드는 같습니다.
  - 이 변경 뒤에 로그인한 배포 실측은 다시 하지 않았습니다(미실행). 로컬 시험 `npm run test:device`는 통과했습니다.

### 설치·실행·중지·복구 (검사 커밋 기준)

1. **설치**
   - `npm ci`
   - Supabase에 `supabase/migrations`의 SQL을 파일명 순서대로 적용합니다.
   - Vercel Production 환경 변수 `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`는 Vercel 설정 화면의 비밀 입력란에 직접 넣습니다. 저장소와 제출 묶음에는 넣지 않습니다.
2. **실행**
   - GitHub `main`에 push하면 Vercel이 `npm run build`로 배포합니다.
   - `/aleph.json`의 커밋이 바뀌었는지 확인합니다.
   - 판정기·탐지기 확인: `npm run decider:test`, `npm run detect:test`
   - 기기·복구·작전실 확인: `npm run test:device`, `npm run test:restore`, `npm run test:ops`
3. **접속 앱**
   - 배포 주소에서 로그인한 뒤 「이 기기 등록 요청」을 누릅니다.
   - 관리자가 SQL로 승인합니다: `update public.devices set approved_at = now() where device_id = '<기기 ID>';`
   - 「이 기기로 확인」을 누릅니다.
4. **중지**
   - 기기 하나: `update public.devices set revoked_at = now() where device_id = '<기기 ID>';`. 바로 다음 요청부터 403입니다.
   - 서비스 전체: Vercel 프로젝트에서 배포를 내리거나 이전 배포로 되돌립니다.
5. **복구**
   - 메모: 시험 계정 B의 고정 대상만 `POST /api/notes/:id/restore`로 복구합니다(10단계).
   - 정책: `policy-backup/`의 검증한 사본(해시 포함)과 운영 정책을 대조합니다.
     - `npm run bundle`의 `policy_backup_verified`가 이 대조를 실행합니다.
     - 되돌리기 연습: `node scripts/policy-backup.mjs simulate`, `diff`, `restore --yes`. 이 연습은 시험 폴더 `policy-test/`에만 적용됩니다.
     - 운영 파일이 바뀌었다면 사본의 해당 파일로 되돌린 뒤 커밋·배포합니다.
     - 12단계에서 11단계의 기기 테이블 정책(`202612110008_devices.sql`)까지 넣어 사본을 다시 만들었습니다. 파일 10개, `snapshot --force`.
   - 복구 뒤에는 `npm run ops:check -- --write`로 시험표를 다시 만듭니다.

## 시작 틀과 다음 단계

1단계는 본인의 공개 GitHub 저장소와 Vercel 배포를 만들고, `/data.json`에 실습용 가상 자료가 보이는 상태를 제출하는 단계였습니다. `vercel.json`은 `public` 디렉터리를 배포하며, 빌드는 Vercel의 GitHub 저장소·커밋·URL 정보로 `/aleph.json`을 생성합니다. 해당 정보가 없는 운영 빌드는 실패합니다. 심판은 공개 저장소의 커밋과 실제 배포도 확인합니다.

이후 단계는 [AGENTS.md](AGENTS.md)와 단계별 안내를 따릅니다. `src/decider.mjs`와 `src/detect.mjs`의 로컬 시험은 운영 심판 결과와 별개입니다.

## 13~21단계 · 케셰브 보안 Agent (`on-client/`)

- **목적**: 회사 직원이 자기 로그인 상태, 업무 앱 접속 판정, 접속 기록과 보안 경보를 확인하는 보안 화면입니다.
- **기능**: 사용자·기기·세션, 접속 판정, 접속 기록·XDR 경보, 알림·점검 정보, AI 연결 점검·사건 설명·조치 상태, 패키지 취약점 조회 결과를 표시합니다.
- **구성**: 브라우저(`public/`, `student/extension.mjs`) → 로컬 앱 서버(`src/server.mjs`) → 접속·XDR 서버, CLCO 수업용 AI, OSV. 실제 외부 연결은 확인하지 않았습니다.
- **지원 환경**: Windows 11, Node.js 22~24(기준 24.19.0, 실제 확인 24.22.1), 앱 0.2.21.
- **실행**: `cd on-client` 후 `npm run demo`, 브라우저에서 `http://127.0.0.1:5189`.

구성도(Mermaid), 실행 절차, 제공·학생 작성 구분, 장애 안내, 미확인 항목은 [on-client/docs/STUDENT_RUNBOOK.md](on-client/docs/STUDENT_RUNBOOK.md)에 있습니다.

**버전: 0.2.21 기반 검증 중 버전 (v1.0 아님).** 새 폴더 실행 결과와 미확인 항목은 [on-client/docs/STUDENT_REPRO_LOG.md](on-client/docs/STUDENT_REPRO_LOG.md)에 있습니다.
