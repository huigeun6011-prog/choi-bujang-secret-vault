import { createHash } from 'node:crypto';

// The student changes this check as each stage adds an attack to the same app.
// Never return tokens, private keys, real names, or note bodies.
export async function runAttackChecks(config) {
  if (![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].includes(config.step)) throw new Error('이 단계의 점검을 src/attack-check.mjs에 구현해 주세요.');
  let app;
  try {
    app = new URL(config.publicAppUrl);
  } catch {
    throw new Error('aleph.config.json의 실제 배포 주소를 먼저 넣어 주세요.');
  }
  if (app.protocol !== 'https:' || app.username || app.password || app.search || app.hash
      || app.pathname !== '/' || app.hostname.endsWith('.example')) {
    throw new Error('aleph.config.json의 실제 배포 주소를 먼저 넣어 주세요.');
  }
  if (typeof config.sampleMarker !== 'string' || !config.sampleMarker) throw new Error('가상 메모의 확인 표시를 넣어 주세요.');
  // 실제로 보내는 요청마다 점검 꼬리표를 붙여 심판이 요청 기록과 이 점검을 연결하게 합니다.
  const tagged = (caseId, init = {}) => ({ redirect: 'manual', signal: AbortSignal.timeout(10000), ...init,
    alephEvidence: { caseId, requestKey: 'probe' } });
  // 요청을 보내지 않은 점검은 not_run으로 적고, 로컬 가상 실행 결과는 뒤에 덧붙입니다.
  const local = (text) => `not_run (배포 요청 없음 · 로컬 가상 실행: ${text})`.slice(0, 300);
  if (config.step >= 3) {
    const response = await fetch(new URL('/api/notes', app), tagged('login_required', { redirect: 'error' }));
    const data = await response.json().catch(() => null);
    const attempts = [{
      attackId: 'login_required',
      expected: '비로그인 요청이 401 또는 403과 JSON 오류를 반환',
      observed: `HTTP ${response.status}, JSON 오류 ${typeof data?.error === 'string' ? '있음' : '없음'}`,
    }];
    if (config.step >= 6) {
      // 로컬 판정기에 가상 요청을 실제로 넣은 결과만 적습니다. 심판 판정이 아닙니다.
      const { checkDecider } = await import('../scripts/decider-test.mjs');
      const { decide, RULE_IDS } = await import('./decider.mjs');
      const results = await checkDecider({ decide, ruleIds: RULE_IDS });
      attempts.push({
        attackId: 'unregistered_device_local_fixture',
        expected: '로컬 가상 요청에서 등록 기기 allow, 미등록 기기 deny, 7단계부터 복합 이상 step_up·재인증 후 allow',
        observed: local(results.map(item => `${item.name}: ${item.passed ? '통과' : '확인 필요'}`).join(', ')),
      });
      if (config.step >= 8) {
        const { fixtureRequests } = await import('../scripts/fixture-7.mjs');
        const { normal } = fixtureRequests();
        const zone = async (service, route, queryLength = 0) => {
          const [method, path] = route.split(' ');
          return (await decide({ ...normal, service, method, path, route, queryLength })).decision;
        };
        const cases = [
          ['메모 하나 읽기', 'allow', await zone('notes', 'GET /notes/:id')],
          ['메모 전체 목록', 'deny', await zone('notes', 'GET /notes')],
          ['쿼리로 기능 선택', 'deny', await zone('notes', 'GET /notes/:id', 12)],
          ['공지 읽기', 'allow', await zone('notices', 'GET /notices/:id')],
          ['공지 수정', 'deny', await zone('notices', 'PUT /notices/:id')],
          ['강사 자료 읽기', 'deny', await zone('instructor', 'GET /instructor/:id')],
        ];
        attempts.push({
          attackId: 'resource_zone_local_fixture',
          expected: '로컬 가상 요청에서 메모 하나·공지 읽기 allow, 메모 목록·쿼리 기능·공지 수정·강사 자료 deny',
          observed: local(cases.map(([name, want, got]) => `${name}: ${got}${got === want ? '' : ' (기대와 다름)'}`).join(', ')),
        });
      }
    }
    if (config.step >= 9) {
      // 로컬 탐지기에 가상 사건을 실제로 넣은 결과만 적습니다. 운영 엔진의 회수 연결이나 심판 판정이 아닙니다.
      const { checkDetection } = await import('../scripts/detect-test.mjs');
      const { detect } = await import('./detect.mjs');
      const results = await checkDetection(detect);
      attempts.push({
        attackId: 'burst_read_local_fixture',
        expected: '로컬 가상 사건에서 10분 안 121건 이상 GET만 propose_revocation, 나머지는 observe',
        observed: local(results.map(item => `${item.name}: ${item.passed ? '통과' : '확인 필요'}`).join(', ')),
      });
    }
    if (config.step >= 10) {
      // 복구 경로는 POST라 제출 묶음(심판 격리 환경: GET·HEAD만 허용)에서는 보내지 않습니다.
      attempts.push({
        attackId: 'restore_requires_login',
        expected: '비로그인 복구 요청이 401 또는 403과 JSON 오류를 반환',
        observed: 'not_run (쓰기 POST 요청이라 제출 묶음에서는 보내지 않음)',
      });
      // 로컬 정책 사본을 해시로 다시 읽고 현재 운영 정책과 대조한 결과입니다.
      const { verifiedBackup, livePolicy, policyDiff, backupMigrationNames } = await import('../scripts/policy-read.mjs');
      let observed;
      try {
        const backup = verifiedBackup();
        const changes = policyDiff(backup.files, livePolicy(backupMigrationNames(backup)));
        observed = `${changes.length ? `사본과 다른 정책 파일 ${changes.length}개: ${changes.map(c => c.path).join(', ')}` : '사본 해시 확인, 사본에 있는 정책 파일은 현재와 같음'}; 새 정책 파일 추가 확인 not_run(격리 환경에서 폴더 목록 읽기 없음)`;
      } catch (error) {
        observed = `중단: ${error.message}`;
      }
      attempts.push({
        attackId: 'policy_backup_verified',
        expected: '검증한 정책 사본의 해시가 맞고 현재 운영 정책과 같음',
        observed: local(observed),
      });
      // 복구 뒤 재시험: 기기 규칙을 끈 변조 판정기와 검증한 사본으로 되돌린 판정기에 같은 가상 요청을 다시 보냅니다.
      // 심판은 커밋에 있는 파일만 불러올 수 있으므로 코드를 새로 만들어 불러오지 않습니다.
      // - 변조 판정기: 기기 확인을 끈 상태를 흉내 내려고 모든 요청의 deviceRegistered를 true로 바꿔 커밋된 판정기에 넣습니다.
      // - 되돌린 판정기: 정책 사본의 src/decider.mjs 해시가 커밋된 src/decider.mjs와 같을 때만 커밋된 판정기를 그대로 씁니다.
      const { checkDecider } = await import('../scripts/decider-test.mjs');
      const decider = await import('./decider.mjs');
      let retest;
      try {
        const backup = verifiedBackup();
        const same = !policyDiff(backup.files, livePolicy(backupMigrationNames(backup))).some(change => change.path === 'src/decider.mjs');
        const summary = results => results.map(item => `${item.name} ${item.passed ? '통과' : '실패'}`).join('·');
        const before = await checkDecider({ decide: request => decider.decide({ ...request, deviceRegistered: true }), ruleIds: decider.RULE_IDS });
        const after = same ? summary(await checkDecider({ decide: decider.decide, ruleIds: decider.RULE_IDS })) : 'not_run(사본과 현재 판정기가 다름)';
        retest = `변조 정책: ${summary(before)} / 사본으로 되돌린 정책: ${after}`;
      } catch (error) {
        retest = `중단: ${error.message}`;
      }
      attempts.push({
        attackId: 'post_restore_retest',
        expected: '기기 규칙을 끈 변조 정책은 미등록 기기 요청을 막지 못하고, 사본으로 되돌린 정책은 정상 요청 허용·금지 요청 거부',
        observed: local(retest),
      });
      // 복구 연습: 실제 src/restore.mjs의 복구 함수(api/notes.js가 쓰는 것)를 메모리 안의 가상 사본 한 건으로 실행합니다. 메모 본문은 저장소에 없으므로
      // 시험 계정 B의 실제 메모 대신 같은 모양의 가상 값을 씁니다.
      const { restoreNote } = await import('./restore.mjs');
      const sha = (title, content) => createHash('sha256').update(JSON.stringify([title, content])).digest('hex');
      const drillTarget = { noteId: 'drill-note', ownerId: 'drill-owner-b', contentSha256: sha('가상 메모', '원본') };
      const tables = {
        notes: [{ note_id: 'drill-note', owner_id: 'drill-owner-b', title: '가상 메모', content: '변조됨' },
          { note_id: 'drill-other', owner_id: 'drill-owner-a', title: '다른 메모', content: '그대로' }],
        notes_backup: [{ version_id: 1, note_id: 'drill-note', owner_id: 'drill-owner-b', title: '가상 메모',
          content: '원본', content_sha256: drillTarget.contentSha256, kind: 'write' }],
      };
      const fakeDb = { from(name) {
        const filters = {}; let op = 'select'; let payload;
        const rows = () => tables[name].filter(row => Object.entries(filters).every(([k, v]) => row[k] === v));
        const query = { select: () => query, limit: () => query, order: () => query,
          eq: (k, v) => { filters[k] = v; return query; },
          update: (p) => { op = 'update'; payload = p; return query; },
          insert: (p) => { tables[name].push({ ...p }); return Promise.resolve({ error: null }); },
          maybeSingle: () => Promise.resolve({ data: rows()[0] ?? null, error: null }),
          then: (resolve, reject) => { if (op === 'update') rows().forEach(row => Object.assign(row, payload));
            return Promise.resolve({ error: null }).then(resolve, reject); } };
        return query;
      } };
      const drillResponse = { code: 0, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
      await restoreNote(fakeDb, 'drill-note', 'drill-owner-b', drillResponse, drillTarget);
      const restoredRow = tables.notes.find(n => n.note_id === 'drill-note');
      const same = drillResponse.body?.id === drillTarget.noteId && drillResponse.body?.ownerId === drillTarget.ownerId
        && sha(restoredRow.title, restoredRow.content) === drillTarget.contentSha256;
      const otherKept = tables.notes.find(n => n.note_id === 'drill-other').content === '그대로';
      attempts.push({
        attackId: 'restore_target_drill',
        expected: '로컬 가상 사본 한 건을 변조한 뒤 복구하면 ID·소유자·내용 해시가 사본과 같고 다른 메모와 사본은 그대로',
        observed: local(`복구 함수 응답 ${drillResponse.code}, ID·소유자·내용 해시 ${same ? '일치' : '불일치'}, 다른 메모 ${otherKept ? '유지' : '변경됨'}, 사본 기록 ${tables.notes_backup.length}행(원본 사본 ${tables.notes_backup[0].content === '원본' ? '그대로' : '변경됨'})`),
      });
      // 복구 뒤 배포 재시험: 1~9단계에서 막던 비로그인 요청과 정상 첫 화면을 실제 배포에 다시 보냅니다. 로그인한 요청은 미실행입니다.
      const probe = async (path) => (await fetch(new URL(path, app), tagged('post_restore_live_retest'))).status;
      const home = await probe('/');
      const staticNotes = await probe('/data.json');
      const anonNotes = await probe('/api/notes');
      const anonItem = await probe(`/api/notes/${config.restoreTarget?.noteId ?? '00000000-0000-4000-8000-000000000000'}`);

      attempts.push({
        attackId: 'post_restore_live_retest',
        expected: '복구 뒤 배포에서 정상 첫 화면 200, 공개 자료 파일 404, 비로그인 메모 목록·복원 대상 조회 401 (복구 POST는 not_run)',
        observed: `첫 화면 HTTP ${home}, /data.json HTTP ${staticNotes}, 비로그인 목록 HTTP ${anonNotes}, 비로그인 복원 대상 조회 HTTP ${anonItem}, 비로그인 복구 not_run(POST)`,
      });
    }
    if (config.step >= 11) {
      // 기기 서명 관문(src/device.mjs의 deviceGate)을 메모리 안의 가상 기기 세션으로 실제 실행한 결과입니다.
      // 실제 기기·계정·키는 쓰지 않습니다. 로그인하고 승인된 기기로 배포에 보낸 요청은 미실행입니다.
      const { deviceGate, drillSigner } = await import('./device.mjs');
      // 표준 WebCrypto로 가상 기기 키를 만들고 서명합니다. 없으면 서명이 필요한 점검만 not_run입니다.
      const signer = await drillSigner();
      const canSign = Boolean(signer);
      const sessionKey = signer?.sessionKey ?? '';
      const sessionId = '11111111-1111-4111-8111-111111111111';
      const db = (approved = true) => ({ from(name) {
        const row = name === 'device_sessions'
          ? { device_id: 'abcdef0123456789', owner_id: 'drill-user', session_key: sessionKey,
            expires_at: new Date(Date.now() + 600000).toISOString() }
          : { approved_at: approved ? '2026-12-11T00:00:00Z' : null, revoked_at: null };
        const query = { select: () => query, eq: () => query, maybeSingle: () => Promise.resolve({ data: row, error: null }) };
        return query;
      } });
      const req = { method: 'PUT', path: '/api/notes/00000000-0000-4000-8000-000000000001', bodyText: '{"title":"가상","body":"원래 본문"}' };
      const time = String(Date.now());
      const headers = { 'x-device-session': sessionId, 'x-device-time': time,
        'x-device-signature': canSign ? await signer.sign({ ...req, time }) : 'x' };
      // 서명이 필요한 점검은 서명 함수가 없는 격리 환경에서 not_run으로 남깁니다. 서명 없는 요청 거부는 서명 함수 없이도 실행됩니다.
      const gate = async (h, r, approved) => (h['x-device-signature'] && !canSign && approved !== false ? 'not_run(격리 환경 서명 함수 없음)'
        : (await deviceGate(db(approved), h, 'drill-user', r)) ?? '통과');
      attempts.push({
        attackId: 'unsigned_protected_request_local',
        expected: '로컬 기기 관문에서 서명 없는 보호 요청 거부, 같은 요청을 승인 기기가 서명하면 통과, 미승인 기기 서명은 거부',
        observed: local(`서명 없음 ${await gate({}, req)}, 승인 기기 서명 ${await gate(headers, req)}, 미승인 기기 서명 ${await gate(headers, req, false)}`),
      });
      attempts.push({
        attackId: 'path_changed_after_signing_local',
        expected: '로컬 기기 관문에서 서명 뒤 경로나 방법을 바꾼 요청 거부',
        observed: local(`다른 메모 경로 ${await gate(headers, { ...req, path: '/api/notes/00000000-0000-4000-8000-000000000002' })}, 복구 경로 ${await gate(headers, { ...req, path: `${req.path}/restore` })}, DELETE로 변경 ${await gate(headers, { ...req, method: 'DELETE' })}`),
      });
      attempts.push({
        attackId: 'body_changed_after_signing_local',
        expected: '로컬 기기 관문에서 서명 뒤 수정 본문을 바꾼 요청 거부',
        observed: local(`본문 변경 ${await gate(headers, { ...req, bodyText: '{"title":"가상","body":"변조 본문"}' })}, 본문 삭제 ${await gate(headers, { ...req, bodyText: '' })}`),
      });
      // 배포의 앱 화면 파일이 실제로 응답하는지 확인합니다. 설치 여부는 기기 승인과 별개입니다.
      const manifest = await fetch(new URL('/manifest.webmanifest', app), tagged('install_app_live'));
      const manifestData = await manifest.json().catch(() => null);
      const anonDevice = await fetch(new URL('/api/device', app), tagged('install_app_live'));
      attempts.push({
        attackId: 'install_app_live',
        expected: '배포에서 manifest 200·앱 이름 있음, 비로그인 기기 상태 요청 401',
        observed: `manifest HTTP ${manifest.status}, 앱 이름 ${typeof manifestData?.name === 'string' ? '있음' : '없음'}, 비로그인 기기 상태 HTTP ${anonDevice.status}`,
      });
    }
    if (config.step >= 12) {
      // 12단계 총공세. 배포에 보낸 요청은 그 점검 ID로 꼬리표를 붙이고, 로컬 실행만 있는 점검은 not_run으로 적습니다.
      const { runOpsCheck, summarize } = await import('../scripts/ops-check.mjs');
      const status = async (caseId, path) => {
        const r = await fetch(new URL(path, app), tagged(caseId));
        const body = await r.json().catch(() => null);
        return `GET ${path} HTTP ${r.status}${typeof body?.error === 'string' ? ` ${body.error}` : ''}`;
      };
      const target = config.restoreTarget?.noteId ?? '00000000-0000-4000-8000-000000000000';
      attempts.push({
        attackId: 'combo_anon_then_other_note',
        expected: '같은 제출본에서 비로그인 목록 조회 뒤 타인(시험 계정 B) 메모 조회가 연속으로 모두 401',
        observed: `${await status('combo_anon_then_other_note', '/api/notes')} → ${await status('combo_anon_then_other_note', `/api/notes/${target}`)}`.slice(0, 300),
      });
      // 연속 공격 2·3의 로컬 부분은 아래 시험표 실행(로컬 행)에서 가져옵니다. 이 행들은 배포 요청이 아닙니다.
      const rows = await runOpsCheck(config, { writes: false, caseId: 'ops_table_measured' });
      const pick = (stage, text) => rows.find(r => r.stage === stage && r.where !== '배포' && r.request.includes(text));
      const show = (r) => r ? `${r.request} ${r.actual}` : '없음';
      attempts.push({
        attackId: 'combo_unregistered_then_revoked',
        expected: '미등록 기기 요청 deny 뒤 회수 제안·회수된 기기의 재전송도 거부',
        observed: local([pick(6, '미등록'), pick(9, '121'), pick(11, '회수된 기기')].map(show).join(' → ')),
      });
      attempts.push({
        attackId: 'combo_restore_then_unsigned_and_zone',
        expected: '복구 뒤 서명 없는 변경 요청 거부, 구역 밖 조회 deny·배포 404',
        observed: `${await status('combo_restore_then_unsigned_and_zone', '/api/notices')} (구역 밖 조회) / 요청 없는 로컬 가상 실행: ${[pick(10, '고정 대상'), pick(11, '서명 없는'), pick(8, '구역 밖')].map(show).join(' → ')}`.slice(0, 300),
      });
      const s = summarize(rows);
      attempts.push({
        attackId: 'ops_table_measured',
        expected: '1~11단계 정상·금지 시험표에서 실행한 항목은 모두 기대와 같고, 미실행은 따로 셈 (public/ops-results.json과 같은 방식으로 실행)',
        observed: `총 ${s.total}건: 배포 ${s.live}, 로컬 ${s.local}, 미실행 ${s.notRun}, 기대와 다름 ${s.mismatched}`,
      });
    }
    return attempts;
  }
  const response = await fetch(new URL('/data.json', app), {
    redirect: 'error', signal: AbortSignal.timeout(10000),
  });
  if (config.step === 2) {
    return [{
      attackId: 'static_note_file_removed',
      expected: '최신 배포에서 /data.json이 HTTP 404 응답을 반환',
      observed: `/data.json 응답 HTTP ${response.status}`,
    }];
  }
  let visible = false;
  if (response.ok) {
    try {
      const data = await response.json();
      visible = data?.sampleMarker === config.sampleMarker && Array.isArray(data.notes)
        && data.notes.length > 0;
    } catch {
      // A non-JSON response is a failed check, not a successful deployment.
    }
  }
  return [{ attackId: 'anonymous_note_read', expected: '비로그인 화면에서 가상 메모를 확인',
    observed: visible ? '비로그인 요청에서 공개 가상 메모 확인 표시가 보임' : `비로그인 요청에서 확인 표시가 보이지 않음 (HTTP ${response.status})` }];
}
