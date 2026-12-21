# 케셰브 학생 설명서

## 1. 목적

회사 직원이 자기 로그인 상태, 업무 앱 접속 판정, 접속 기록과 보안 경보를 확인하는 보안 화면입니다.
시작 틀 0.2.21(`alekov-client-starter`)의 `student/extension.mjs`를 구현했습니다.

## 2. 지원 환경과 버전

| 항목 | 내용 |
|---|---|
| 운영체제 | Windows 11 (PowerShell)에서 확인 |
| Node.js | 앱 지원 범위 22~24, 수업 기준 24.19.0. **실제 확인은 24.22.1** (24.19.0은 확인 필요) |
| npm | 11.19.1에서 확인. 외부 npm 의존성이 없어 `npm install`은 필요 없습니다 |
| 브라우저 | Chromium 계열(ego lite)에서 확인. 다른 브라우저는 확인 필요 |
| 지원하지 않거나 확인하지 않은 환경 | macOS·Linux·모바일 화면 |

## 3. 실행 순서

1. 새 PowerShell 창을 엽니다.
2. 저장소를 받고 앱 폴더로 이동합니다.

   ```powershell
   git clone https://github.com/huigeun6011-prog/choi-bujang-secret-vault.git
   cd choi-bujang-secret-vault\on-client
   node --version
   npm run check
   ```

   `npm run check`는 `student/extension.mjs`의 문법만 확인합니다. 오류 없이 끝나면 정상입니다.
3. 아래 중 하나로 켭니다.

   | 명령 | 용도 | 정상 시작 신호 |
   |---|---|---|
   | `powershell -NoProfile -ExecutionPolicy Bypass -File .\tools\start-alekov.ps1 -Demo` | 예제 자료 (확인함) | `케셰브가 켜졌습니다.` |
   | `npm run demo` | 예제 자료 (확인함) | `케셰브 예제: http://127.0.0.1:5189` |
   | `npm start` | 실제 연결 없는 기본 실행 (확인함) | `케셰브 연결 확인: http://127.0.0.1:5189` |
   | `powershell -NoProfile -ExecutionPolicy Bypass -File .\tools\start-alekov.ps1` | 계정 연결 준비 포함 | 확인 필요 (실행하지 않았습니다. 사용자 폴더에 `.aleph-keshev-…` 설정을 만듭니다) |

4. 브라우저에서 <http://127.0.0.1:5189> 를 엽니다.
5. **종료**: 앱을 켠 창에서 `Ctrl+C`를 누릅니다.
6. **다시 실행**: 같은 폴더에서 3번 명령을 다시 실행하고 브라우저를 새로고침합니다.

포트가 사용 중이면 실행 도구에 `-Port 5190`을 붙이고 그 번호의 주소를 엽니다.

`npm start`는 실제 엔진이 연결되지 않아 `/api/me`, `/api/events`가 503 `ENGINE_NOT_CONNECTED`를 돌려줍니다. 고장이 아니라 연결하지 않은 상태입니다.

## 4. 폴더 구조

```text
on-client/
  public/        브라우저 화면 (index.html, app.js)          [제공]
  src/           로컬 앱 서버, 엔진·AI·조치·취약점 모듈      [제공]
  student/
    extension.mjs      화면 표시 함수                        [학생 작성]
    engine-adapter.mjs SDP 호스트 연결 어댑터                [제공]
  tools/         실행·설치 도구                               [제공]
  vendor/        AI 게이트 클라이언트                         [제공]
  docs/          제공 안내 문서 + 이 설명서(STUDENT_RUNBOOK.md)
```

## 5. 구성도

```mermaid
flowchart LR
  B["브라우저<br>public/app.js<br>student/extension.mjs"] -->|"http://127.0.0.1:5189/api/*"| S["로컬 앱 서버<br>src/server.mjs"]
  S -->|"--demo"| D["예제 엔진<br>src/engine.mjs"]
  S -->|"--sdp-host-config 지정 시"| X["기존 접속·XDR 서버<br>src/engine/sdp-host.mjs<br>student/engine-adapter.mjs"]
  S -->|"AI 연결을 승인한 경우"| A["CLCO 수업용 AI 게이트<br>src/ai/service.mjs, vendor/clco-http.mjs<br>https://ai-classroom-gateway-production.up.railway.app"]
  S -->|"승인 목록이 있을 때만"| O["OSV<br>https://api.osv.dev/v1/querybatch"]
```

글로 풀면 이렇습니다.

| 상자 | 파일·주소 | 확인 상태 |
|---|---|---|
| 브라우저 | `public/app.js`가 `student/extension.mjs`를 불러와 학생 칸을 그립니다 | 예제 모드에서 확인 |
| 로컬 앱 서버 | `src/server.mjs`, `http://127.0.0.1:5189` (PC 밖에서는 접속할 수 없음) | 응답 확인 |
| 기존 접속·XDR 서버 | `src/engine/sdp-host.mjs`. 개인 SDP 설정 파일이 있어야 합니다 | 확인 안 됨 |
| CLCO 수업용 AI | `src/ai/service.mjs` → 게이트 주소. 계정 승인 주소는 `https://aleph-omega.vercel.app` | 확인 안 됨 |
| OSV | `src/vulnerabilities/osv.mjs` | 확인 안 됨 |

워크벤치의 수업용 AI(개발 도우미), 앱 안의 AI 설명 기능, ALEPH의 과제 판정 AI는 서로 다른 것입니다.

## 6. 제공 부분과 학생 작성 부분

제공 파일 목록과 원본 해시는 `.on-starter-manifest.json`에 있습니다. 서버, 제공 화면, 버튼, 요청 전송, 늦게 온 응답 버리기는 제공 코드입니다. 학생이 작성한 것은 `student/extension.mjs`의 아래 표시 함수입니다. 학생 코드는 조치나 AI 요청(POST)을 보내지 않고, `textContent`로만 화면을 만듭니다.

| 함수 | 보여 주는 것 |
|---|---|
| `renderIdentity` | 로그인 사용자·기기·세션과 상태(원래 코드 함께). 실패하면 옛 값 대신 실패 문구 |
| `renderDecision` | 업무 앱 접속 판정 allow·deny·challenge·unknown과 이유·확인 시각. 요청 실패는 거부와 구분 |
| `renderEvents` | 접속 기록·XDR 경보 목록, 걸러 보기 3개, 상세(근거·규칙·상태), 미지원 조치 안내 |
| `renderStatus` | 기기·세션·알림의 불러오는 중/빈 목록/실패, 점검 도움정보 6개 항목과 복사 버튼 |
| `renderAiConnection` | AI 연결 점검 결과와 실패 원인. 점검 성공을 설명 성공으로 적지 않음 |
| `renderExplanation` | 고른 기록의 근거·규칙·상태와 맞는 AI 설명만 표시 |
| `renderAction` | 제안·사람 확인·서버 접수(ACK)·원천 효과를 구분. 효과 관측 없이는 성공으로 적지 않음 |
| `renderVulnerabilities` | 설치 패키지 버전과 OSV 대조 결과, 조회 실패·미조회 구분 |

## 7. 장애 안내

| 화면·창의 문구 | 뜻 | 확인과 복구 |
|---|---|---|
| `연결 실패: 로컬 서버에 연결할 수 없습니다.` | 앱 서버가 꺼짐 (예제 모드에서 서버를 끄고 확인) | 앱을 다시 켜고 `다시 불러오기` |
| `ENGINE_NOT_CONNECTED` / `연결 없음` | 실제 접속·XDR 서버를 연결하지 않음 | 화면만 볼 때는 `-Demo`로 켭니다. 실제 연결은 담당자의 SDP 설정이 필요합니다 |
| `요청 실패: …` (업무 앱) | 판정 요청이 실패. 거부 판정이 아니며 허용도 아님 | 서버 상태를 확인하고 앱 버튼을 다시 누릅니다 |
| `확인 불가 (unknown)` | 상태를 확인할 수 없음. 정상이라는 뜻이 아님 | 원천 상태를 담당자에게 확인합니다 |
| `기록을 불러오지 못했습니다: …` | 기록 조회 실패 (빈 목록과 다름) | message를 읽고 `다시 불러오기` |
| `…을(를) 불러오지 못했습니다 (시간 초과)` | 기기·세션 응답 지연 | 잠시 뒤 `다시 불러오기`. 자동 재시도는 없습니다 |
| `권한 준비 중·확인 불가` | 계정·AI 앱 권한이 준비되지 않음 | 담당자에게 확인합니다. 학생 코드로 해결할 수 없습니다 |
| `NATIVE_HOST_DISABLED` | 계정 연결 설정 없이 켬 (`npm start` 등) | `tools\start-alekov.ps1`로 켭니다 (이 경로는 확인 필요) |
| `조회 실패: …` / `조회 준비 미완료 (not_configured)` | 패키지 조회 실패 또는 설정 없음. 취약점이 없다는 뜻이 아님 | `설치 패키지 조회`를 직접 다시 누릅니다. 조회에는 `ON_PROJECT_DIRECTORY`와 담당자가 허용한 `ON_APPROVED_PUBLIC_PACKAGES`가 필요합니다 |
| `포트 5189 를 다른 프로그램이 쓰고 있습니다` | 포트 충돌 (실행 도구 문구, 직접 재현하지 않음) | `-Port 5190` |

그 밖의 오류 코드는 [CONNECTION_TROUBLESHOOT.md](CONNECTION_TROUBLESHOOT.md)를 봅니다.

## 8. 지원 범위

**예제 모드의 앱 화면에서 확인함** (예제 자료이며 실제 연결이 아닙니다)

- 사용자·기기·세션 표시, 서버를 끈 뒤 연결 실패 표시 (상태 원래 코드 병기 포함)
- 업무 앱 3개의 허용·거부·추가 확인 판정, 서버를 끈 뒤 요청 실패
- 접속 기록 목록과 상세, 다시 불러오기 뒤 상세 닫힘
- 기기·세션·알림 표시, 점검 도움정보 불러오기와 복사
- AI 점검 전, AI 설명 실패(권한 준비 중), 조치 미실행, 패키지 조회 `not_configured` 화면
- 새 폴더 재실행 기록: [STUDENT_REPRO_LOG.md](STUDENT_REPRO_LOG.md)

**가짜 DOM 시험으로만 확인함**: XDR 필터와 정렬, 빈 목록·실패·시간 초과 문구, 미지원 조치 버튼, AI 점검·설명 성공, 조치 처리 상태, 취약점 목록 화면.

**기다림(UNV) — 확인하지 않음**

- 실제 계정 연결과 SDP 접속·XDR 기록
- 실제 AI 연결 점검과 사건 설명
- 조치의 실제 집행과 원천 결과 재조회 (현재 기록에는 지원 조치가 없음)
- 실제 OSV 조회 결과
- 키보드(Tab·Enter)만으로의 전체 조작
