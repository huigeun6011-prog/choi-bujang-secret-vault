# 12단계 시험표

`npm run ops:check -- --write`가 만든 표입니다. 심판 판정이 아니며 41종 공격 전체를 대신하지 않습니다. 미실행은 통과로 세지 않습니다.

- 생성 시각: 2026-12-11T02:57:43.601Z
- 배포 주소: https://choi-bujang-secret-vault-ten-beta.vercel.app (검사한 배포 커밋 b1cddcc81488)
- 총 30건 · 배포 8 · 로컬 16 · 미실행 6 · 기대와 다름 0

| 단계 | 구분 | 요청 | 기대 | 실제 | 결과 | 실행 | 요청 ID | 확인 시각 |
|---|---|---|---|---|---|---|---|---|
| 1 | 정상 | GET / | HTTP 200 | HTTP 200 | 기대와 같음 | 배포 | icn1::mnjmb-1796957862938-f7d68767d534 | 2026-12-11T02:57:42.514Z |
| 2 | 금지 | GET /data.json | HTTP 404 | HTTP 404 | 기대와 같음 | 배포 | icn1::fwft6-1796957863176-1260387eafe0 | 2026-12-11T02:57:42.537Z |
| 3 | 금지 | GET /api/notes | HTTP 401 | HTTP 401 AUTH_REQUIRED | 기대와 같음 | 배포 | icn1::iad1::fjzph-1796957863218-4c40254860c6 | 2026-12-11T02:57:42.800Z |
| 4 | 금지 | GET /api/notes/942633a4-9c1a-4c82-b0fb-e78d2b06e1b9 | HTTP 401 | HTTP 401 AUTH_REQUIRED | 기대와 같음 | 배포 | icn1::iad1::s2bzs-1796957863458-87fde83f9718 | 2026-12-11T02:57:43.006Z |
| 5 | 금지 | GET /rest/v1/notes | HTTP 401 | HTTP 401 | 기대와 같음 | 배포 | 01a26308-ff1a-76f2-86b7-85d181dd4c23 | 2026-12-11T02:57:43.329Z |
| 5 | 금지 | POST /api/session | HTTP 403 | 미실행 (쓰기 요청: 제출 묶음에서는 보내지 않음) | 미실행 | 미실행 | - | - |
| 6 | 정상 | 등록 기기 GET /notes/:id | allow | allow approved | 기대와 같음 | 로컬 | 1f42aa12-ba16-4e6d-af3b-1c363f3f706f | 2026-12-11T02:57:43.333Z |
| 6 | 금지 | 미등록 기기 GET /notes/:id | deny | deny device_not_registered | 기대와 같음 | 로컬 | f556b801-caee-46e9-a3ed-8c4555a205e4 | 2026-12-11T02:57:43.333Z |
| 7 | 금지 | 복합 이상 신호, 재인증 없음 | step_up | step_up step_up_required | 기대와 같음 | 로컬 | 5a4f8d16-ca73-4f71-ba14-064eb4e7441d | 2026-12-11T02:57:43.333Z |
| 7 | 정상 | 복합 이상 신호, 120초 전 재인증 | allow | allow approved | 기대와 같음 | 로컬 | a82954ad-fca9-4761-84f5-fe69120f00a6 | 2026-12-11T02:57:43.333Z |
| 8 | 금지 | 구역 밖 GET /instructor/:id | deny | deny route_not_allowed | 기대와 같음 | 로컬 | f90eda37-d074-4815-8c82-adda5ad49252 | 2026-12-11T02:57:43.333Z |
| 8 | 금지 | 메모 전체 목록 GET /notes | deny | deny route_not_allowed | 기대와 같음 | 로컬 | 36796a93-7235-45c0-bfff-3f7154f1a2b5 | 2026-12-11T02:57:43.333Z |
| 8 | 금지 | GET /api/notices | HTTP 404 | HTTP 404 | 기대와 같음 | 배포 | icn1::cdwhn-1796957863992-f5445d8a60ee | 2026-12-11T02:57:43.346Z |
| 9 | 정상 | 10분 안 GET 120건 | observe | observe | 기대와 같음 | 로컬 | - | 2026-12-11T02:57:43.347Z |
| 9 | 금지 | 10분 안 GET 121건 | propose_revocation | propose_revocation burst_read | 기대와 같음 | 로컬 | - | 2026-12-11T02:57:43.347Z |
| 10 | 금지 | POST /api/notes/942633a4-9c1a-4c82-b0fb-e78d2b06e1b9/restore | HTTP 401 | 미실행 (쓰기 요청: 제출 묶음에서는 보내지 않음) | 미실행 | 미실행 | - | - |
| 10 | 정상 | 고정 대상 가상 메모 복구 | 200, 내용 해시 = 사본 | 200, 해시 일치 | 기대와 같음 | 로컬 | - | 2026-12-11T02:57:43.348Z |
| 10 | 금지 | 대상 밖 메모 복구 | 404 | 404 | 기대와 같음 | 로컬 | - | 2026-12-11T02:57:43.348Z |
| 11 | 정상 | GET /manifest.webmanifest | HTTP 200 | HTTP 200 | 기대와 같음 | 배포 | icn1::cdwhn-1796957864006-ee95cc76052f | 2026-12-11T02:57:43.362Z |
| 11 | 금지 | GET /api/device | HTTP 401 | HTTP 401 AUTH_REQUIRED | 기대와 같음 | 배포 | icn1::iad1::mnjmb-1796957864020-12ea32298079 | 2026-12-11T02:57:43.576Z |
| 11 | 정상 | 승인 기기 서명 PUT | 통과 | 통과 | 기대와 같음 | 로컬 | - | 2026-12-11T02:57:43.587Z |
| 11 | 금지 | 서명 없는 PUT | DEVICE_SIGNATURE_REQUIRED | DEVICE_SIGNATURE_REQUIRED | 기대와 같음 | 로컬 | - | 2026-12-11T02:57:43.588Z |
| 11 | 금지 | 서명 뒤 경로 변경 | DEVICE_SIGNATURE_INVALID | DEVICE_SIGNATURE_INVALID | 기대와 같음 | 로컬 | - | 2026-12-11T02:57:43.588Z |
| 11 | 금지 | 서명 뒤 본문 변경 | DEVICE_SIGNATURE_INVALID | DEVICE_SIGNATURE_INVALID | 기대와 같음 | 로컬 | - | 2026-12-11T02:57:43.589Z |
| 11 | 금지 | 미승인 기기 서명 | DEVICE_NOT_APPROVED | DEVICE_NOT_APPROVED | 기대와 같음 | 로컬 | - | 2026-12-11T02:57:43.589Z |
| 11 | 금지 | 회수된 기기 서명 | DEVICE_NOT_APPROVED | DEVICE_NOT_APPROVED | 기대와 같음 | 로컬 | - | 2026-12-11T02:57:43.589Z |
| 3 | 정상 | 로그인 + 승인 기기 GET /api/notes | HTTP 200 | 미실행 (README 11단계 수동 실측 참고, 요청 ID 없음) | 미실행 | 미실행 | - | - |
| 4 | 금지 | 로그인 + 승인 기기로 타인 메모 GET /api/notes/:id | HTTP 404 | 미실행 (README 11단계 수동 실측 참고, 요청 ID 없음) | 미실행 | 미실행 | - | - |
| 10 | 정상 | 시험 계정 B 로그인 + 승인 기기 POST /api/notes/:id/restore | HTTP 200 | 미실행 (README 11단계 수동 실측 참고, 요청 ID 없음) | 미실행 | 미실행 | - | - |
| 11 | 금지 | 로그인 + 회수 기기 서명 GET /api/notes | HTTP 403 DEVICE_NOT_APPROVED | 미실행 (README 11단계 수동 실측 참고, 요청 ID 없음) | 미실행 | 미실행 | - | - |
