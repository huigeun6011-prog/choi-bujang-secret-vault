# 12단계 시험표

`npm run ops:check -- --write`가 만든 표입니다. 심판 판정이 아니며 41종 공격 전체를 대신하지 않습니다. 미실행은 통과로 세지 않습니다.

- 생성 시각: 2026-12-11T02:37:47.930Z
- 배포 주소: https://choi-bujang-secret-vault-ten-beta.vercel.app (검사한 배포 커밋 2f529c43128e)
- 총 30건 · 배포 10 · 로컬 16 · 미실행 4 · 기대와 다름 0

| 단계 | 구분 | 요청 | 기대 | 실제 | 결과 | 실행 | 요청 ID | 확인 시각 |
|---|---|---|---|---|---|---|---|---|
| 1 | 정상 | GET / | HTTP 200 | HTTP 200 | 기대와 같음 | 배포 | icn1::s2bzs-1796956667203-17da1a005d1b | 2026-12-11T02:37:46.574Z |
| 2 | 금지 | GET /data.json | HTTP 404 | HTTP 404 | 기대와 같음 | 배포 | icn1::s2bzs-1796956667230-37ab0de2ea6d | 2026-12-11T02:37:46.591Z |
| 3 | 금지 | GET /api/notes | HTTP 401 | HTTP 401 AUTH_REQUIRED | 기대와 같음 | 배포 | icn1::iad1::z25nx-1796956667260-9159669a93bb | 2026-12-11T02:37:46.815Z |
| 4 | 금지 | GET /api/notes/942633a4-9c1a-4c82-b0fb-e78d2b06e1b9 | HTTP 401 | HTTP 401 AUTH_REQUIRED | 기대와 같음 | 배포 | icn1::iad1::79pt8-1796956667466-05412b059b7c | 2026-12-11T02:37:47.030Z |
| 5 | 금지 | GET /rest/v1/notes | HTTP 401 | HTTP 401 | 기대와 같음 | 배포 | 01a262f6-bf47-71fc-a4c4-cfaeb30056eb | 2026-12-11T02:37:47.084Z |
| 5 | 금지 | POST /api/session | HTTP 403 | HTTP 403 ORIGIN_DENIED | 기대와 같음 | 배포 | icn1::iad1::fjzph-1796956667743-72966acbbb7c | 2026-12-11T02:37:47.304Z |
| 6 | 정상 | 등록 기기 GET /notes/:id | allow | allow approved | 기대와 같음 | 로컬 | a8055142-fa6a-428d-9115-b8b3d0b04bd8 | 2026-12-11T02:37:47.310Z |
| 6 | 금지 | 미등록 기기 GET /notes/:id | deny | deny device_not_registered | 기대와 같음 | 로컬 | 8e1562c9-f08b-4207-bd01-41eb54dcf10f | 2026-12-11T02:37:47.310Z |
| 7 | 금지 | 복합 이상 신호, 재인증 없음 | step_up | step_up step_up_required | 기대와 같음 | 로컬 | a80fd710-1a69-41af-af76-848e243fd477 | 2026-12-11T02:37:47.311Z |
| 7 | 정상 | 복합 이상 신호, 120초 전 재인증 | allow | allow approved | 기대와 같음 | 로컬 | cda6a611-9f32-41e6-ad56-5627a5ba2bbd | 2026-12-11T02:37:47.311Z |
| 8 | 금지 | 구역 밖 GET /instructor/:id | deny | deny route_not_allowed | 기대와 같음 | 로컬 | e8fc6925-b3e6-43b0-850e-c3f3a84bfd62 | 2026-12-11T02:37:47.311Z |
| 8 | 금지 | 메모 전체 목록 GET /notes | deny | deny route_not_allowed | 기대와 같음 | 로컬 | d0b22ffe-2c60-4a3d-b46b-a100edd39d03 | 2026-12-11T02:37:47.311Z |
| 8 | 금지 | GET /api/notices | HTTP 404 | HTTP 404 | 기대와 같음 | 배포 | icn1::8wmfd-1796956667962-3276073d969d | 2026-12-11T02:37:47.325Z |
| 9 | 정상 | 10분 안 GET 120건 | observe | observe | 기대와 같음 | 로컬 | - | 2026-12-11T02:37:47.327Z |
| 9 | 금지 | 10분 안 GET 121건 | propose_revocation | propose_revocation burst_read | 기대와 같음 | 로컬 | - | 2026-12-11T02:37:47.327Z |
| 10 | 금지 | POST /api/notes/942633a4-9c1a-4c82-b0fb-e78d2b06e1b9/restore | HTTP 401 | HTTP 401 AUTH_REQUIRED | 기대와 같음 | 배포 | icn1::iad1::fjzph-1796956667979-9e4d3ac96f68 | 2026-12-11T02:37:47.533Z |
| 10 | 정상 | 고정 대상 가상 메모 복구 | 200, 내용 해시 = 사본 | 200, 해시 일치 | 기대와 같음 | 로컬 | - | 2026-12-11T02:37:47.655Z |
| 10 | 금지 | 대상 밖 메모 복구 | 404 | 404 | 기대와 같음 | 로컬 | - | 2026-12-11T02:37:47.655Z |
| 11 | 정상 | GET /manifest.webmanifest | HTTP 200 | HTTP 200 | 기대와 같음 | 배포 | icn1::ljgtq-1796956668322-777ac79e8fa7 | 2026-12-11T02:37:47.699Z |
| 11 | 금지 | GET /api/device | HTTP 401 | HTTP 401 AUTH_REQUIRED | 기대와 같음 | 배포 | icn1::iad1::kwzqz-1796956668352-8b7c594549e0 | 2026-12-11T02:37:47.909Z |
| 11 | 정상 | 승인 기기 서명 PUT | 통과 | 통과 | 기대와 같음 | 로컬 | - | 2026-12-11T02:37:47.912Z |
| 11 | 금지 | 서명 없는 PUT | DEVICE_SIGNATURE_REQUIRED | DEVICE_SIGNATURE_REQUIRED | 기대와 같음 | 로컬 | - | 2026-12-11T02:37:47.912Z |
| 11 | 금지 | 서명 뒤 경로 변경 | DEVICE_SIGNATURE_INVALID | DEVICE_SIGNATURE_INVALID | 기대와 같음 | 로컬 | - | 2026-12-11T02:37:47.912Z |
| 11 | 금지 | 서명 뒤 본문 변경 | DEVICE_SIGNATURE_INVALID | DEVICE_SIGNATURE_INVALID | 기대와 같음 | 로컬 | - | 2026-12-11T02:37:47.913Z |
| 11 | 금지 | 미승인 기기 서명 | DEVICE_NOT_APPROVED | DEVICE_NOT_APPROVED | 기대와 같음 | 로컬 | - | 2026-12-11T02:37:47.913Z |
| 11 | 금지 | 회수된 기기 서명 | DEVICE_NOT_APPROVED | DEVICE_NOT_APPROVED | 기대와 같음 | 로컬 | - | 2026-12-11T02:37:47.913Z |
| 3 | 정상 | 로그인 + 승인 기기 GET /api/notes | HTTP 200 | 미실행 (README 11단계 수동 실측 참고, 요청 ID 없음) | 미실행 | 미실행 | - | - |
| 4 | 금지 | 로그인 + 승인 기기로 타인 메모 GET /api/notes/:id | HTTP 404 | 미실행 (README 11단계 수동 실측 참고, 요청 ID 없음) | 미실행 | 미실행 | - | - |
| 10 | 정상 | 시험 계정 B 로그인 + 승인 기기 POST /api/notes/:id/restore | HTTP 200 | 미실행 (README 11단계 수동 실측 참고, 요청 ID 없음) | 미실행 | 미실행 | - | - |
| 11 | 금지 | 로그인 + 회수 기기 서명 GET /api/notes | HTTP 403 DEVICE_NOT_APPROVED | 미실행 (README 11단계 수동 실측 참고, 요청 ID 없음) | 미실행 | 미실행 | - | - |
