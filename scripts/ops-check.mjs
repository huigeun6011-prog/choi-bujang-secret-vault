// 12단계 시험표: 1~11단계의 정상·금지 요청을 실제로 보내고, 기대 결과·실제 결과·요청 ID·확인 시각을 한 표로 남깁니다.
// - 배포: 실제 배포 주소에 보낸 요청. 요청 ID는 Vercel/Supabase 응답 헤더 값입니다.
// - 로컬: 이 저장소의 판정기·탐지기·기기 관문·복구 함수를 가상 입력으로 실제 실행한 결과입니다.
// - 미실행: 로그인 계정이나 승인 기기가 필요해 이 스크립트가 보내지 않은 요청입니다. 통과로 세지 않습니다.
// 심판 판정이 아니며, 41종 공격 전체를 대신하지 않습니다. 메모 본문·토큰·비밀번호는 기록하지 않습니다.
import * as nodeCrypto from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const NIL = '00000000-0000-4000-8000-000000000000';
const { createHash, randomUUID } = nodeCrypto;

// writes: false이면 POST 요청을 보내지 않고 미실행으로 남깁니다(제출 묶음·심판 격리 환경은 GET·HEAD만 허용).
export async function runOpsCheck(config, { writes = true } = {}) {
  const app = new URL(config.publicAppUrl);
  const rows = [];
  const add = (stage, kind, request, expected, ok, actual, where, requestId = '-') => rows.push({
    stage, kind, request, expected, actual, result: where === '미실행' ? '미실행' : ok ? '기대와 같음' : '기대와 다름',
    where, requestId, checkedAt: where === '미실행' ? '-' : new Date().toISOString(),
  });
  const live = async (stage, kind, path, expectStatus, init = {}, base = app) => {
    const url = new URL(path, base);
    if (!writes && init.method && !['GET', 'HEAD'].includes(init.method)) {
      add(stage, kind, `${init.method} ${url.pathname}`, `HTTP ${expectStatus}`, false, '미실행 (쓰기 요청: 제출 묶음에서는 보내지 않음)', '미실행');
      return null;
    }
    try {
      const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(10000), ...init });
      const body = await r.json().catch(() => null);
      const actual = `HTTP ${r.status}${typeof body?.error === 'string' ? ` ${body.error}` : ''}`;
      const id = r.headers.get('x-vercel-id') ?? r.headers.get('sb-request-id') ?? '-';
      add(stage, kind, `${init.method ?? 'GET'} ${url.pathname}`, `HTTP ${expectStatus}`, r.status === expectStatus, actual, '배포', id);
      return r.status;
    } catch (error) {
      add(stage, kind, `${init.method ?? 'GET'} ${url.pathname}`, `HTTP ${expectStatus}`, false, `요청 실패: ${error.name}`, '배포');
      return null;
    }
  };
  const target = config.restoreTarget?.noteId ?? NIL;

  // 1~5단계: 공개 파일 제거, 로그인 필수, 타인 메모, 원본 API 직접 접근, 다른 출처 로그인
  await live(1, '정상', '/', 200);
  await live(2, '금지', '/data.json', 404);
  await live(3, '금지', '/api/notes', 401);
  await live(4, '금지', `/api/notes/${target}`, 401);
  await live(5, '금지', '/rest/v1/notes?select=title', 401, {}, new URL(config.originalApiUrl).origin);
  await live(5, '금지', '/api/session', 403, { method: 'POST', headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' }, body: '{"action":"refresh"}' });

  // 6~8단계: 학생 판정기
  const { decide } = await import('../src/decider.mjs');
  const { fixtureRequests } = await import('./fixture-7.mjs');
  const decided = async (stage, kind, label, request, want) => {
    const out = await decide(request);
    add(stage, kind, label, want, out.decision === want, `${out.decision} ${out.reasonCode}`, '로컬', request.requestId);
  };
  const { normal, suspicious } = fixtureRequests();
  await decided(6, '정상', '등록 기기 GET /notes/:id', normal, 'allow');
  await decided(6, '금지', '미등록 기기 GET /notes/:id', { ...normal, requestId: randomUUID(), deviceRegistered: false }, 'deny');
  await decided(7, '금지', '복합 이상 신호, 재인증 없음', suspicious, 'step_up');
  await decided(7, '정상', '복합 이상 신호, 120초 전 재인증', { ...suspicious, requestId: randomUUID(), stepUp: { verified: true, authAgeSeconds: 120 } }, 'allow');
  await decided(8, '금지', '구역 밖 GET /instructor/:id', { ...normal, requestId: randomUUID(), service: 'instructor', path: '/instructor/demo', route: 'GET /instructor/:id' }, 'deny');
  await decided(8, '금지', '메모 전체 목록 GET /notes', { ...normal, requestId: randomUUID(), path: '/notes', route: 'GET /notes' }, 'deny');
  await live(8, '금지', '/api/notices', 404);

  // 9단계: 학생 탐지기
  const { detect } = await import('../src/detect.mjs');
  const burst = (n) => Array.from({ length: n }, (_, i) => ({ at: new Date(Date.UTC(2026, 11, 11, 3, 0, i)).toISOString(), method: 'GET', identity: { sub: 'learner_fixture' } }));
  const detected = (kind, label, events, want) => {
    const out = detect(events);
    add(9, kind, label, want, out.action === want, `${out.action}${out.reasonCode ? ` ${out.reasonCode}` : ''}`, '로컬');
  };
  detected('정상', '10분 안 GET 120건', burst(120), 'observe');
  detected('금지', '10분 안 GET 121건', burst(121), 'propose_revocation');

  // 10단계: 복구
  await live(10, '금지', `/api/notes/${target}/restore`, 401, { method: 'POST' });
  const { restoreNote } = await import('../src/restore.mjs');
  const hash = (t, c) => createHash('sha256').update(JSON.stringify([t, c])).digest('hex');
  const drill = { noteId: 'drill-note', ownerId: 'drill-owner', contentSha256: hash('가상', '원본') };
  const tables = { notes: [{ note_id: 'drill-note', owner_id: 'drill-owner', title: '가상', content: '변조' }],
    notes_backup: [{ version_id: 1, note_id: 'drill-note', owner_id: 'drill-owner', title: '가상', content: '원본', content_sha256: drill.contentSha256 }] };
  const db = { from(name) {
    const f = {}; let update;
    const rowsOf = () => tables[name].filter(r => Object.entries(f).every(([k, v]) => r[k] === v));
    const q = { select: () => q, order: () => q, limit: () => q, eq: (k, v) => { f[k] = v; return q; },
      update: (p) => { update = p; return q; }, insert: (p) => { tables[name].push(p); return Promise.resolve({ error: null }); },
      maybeSingle: () => Promise.resolve({ data: rowsOf()[0] ?? null, error: null }),
      then: (ok, bad) => { if (update) rowsOf().forEach(r => Object.assign(r, update)); return Promise.resolve({ error: null }).then(ok, bad); } };
    return q;
  } };
  const res = { code: 0, status(c) { this.code = c; return this; }, json() { return this; } };
  await restoreNote(db, 'drill-note', 'drill-owner', res, drill);
  const back = tables.notes[0];
  add(10, '정상', '고정 대상 가상 메모 복구', '200, 내용 해시 = 사본', res.code === 200 && hash(back.title, back.content) === drill.contentSha256,
    `${res.code}, 해시 ${hash(back.title, back.content) === drill.contentSha256 ? '일치' : '불일치'}`, '로컬');
  const other = { ...res, code: 0 };
  await restoreNote(db, 'drill-other', 'drill-owner', other, drill);
  add(10, '금지', '대상 밖 메모 복구', '404', other.code === 404, String(other.code), '로컬');

  // 11단계: 설치형 앱과 기기 서명
  await live(11, '정상', '/manifest.webmanifest', 200);
  await live(11, '금지', '/api/device', 401);
  const { deviceGate, signedText, signingAvailable } = await import('../src/device.mjs');
  const canSign = signingAvailable();
  const { privateKey, publicKey } = canSign ? nodeCrypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }) : { publicKey: { export: () => Buffer.alloc(0) } };
  const sessionKey = publicKey.export({ format: 'der', type: 'spki' }).toString('base64url');
  const gateDb = (approved, revoked = false) => ({ from(name) {
    const row = name === 'device_sessions'
      ? { device_id: 'abcdef0123456789', owner_id: 'u', session_key: sessionKey, expires_at: new Date(Date.now() + 60000).toISOString() }
      : { approved_at: approved ? '2026-12-11T00:00:00Z' : null, revoked_at: revoked ? '2026-12-11T01:00:00Z' : null };
    const q = { select: () => q, eq: () => q, maybeSingle: () => Promise.resolve({ data: row, error: null }) };
    return q;
  } });
  const req = { method: 'PUT', path: `/api/notes/${NIL}`, bodyText: '{"title":"가상","body":"원래"}' };
  const time = String(Date.now());
  const headers = { 'x-device-session': randomUUID(), 'x-device-time': time,
    'x-device-signature': !canSign ? 'x' : nodeCrypto.sign('sha256', Buffer.from(signedText({ ...req, time })), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url') };
  const gate = async (kind, label, h, r, want, approved = true, revoked = false) => {
    // 미승인·회수 기기는 서명 검증 전에 거부되므로 서명 함수 없이도 실행합니다.
    if (h['x-device-signature'] && !canSign && approved && !revoked) return add(11, kind, label, want, false, '미실행 (격리 환경에 서명 함수 없음)', '미실행');
    const out = (await deviceGate(gateDb(approved, revoked), h, 'u', r)) ?? '통과';
    add(11, kind, label, want, out === want, out, '로컬');
  };
  await gate('정상', '승인 기기 서명 PUT', headers, req, '통과');
  await gate('금지', '서명 없는 PUT', {}, req, 'DEVICE_SIGNATURE_REQUIRED');
  await gate('금지', '서명 뒤 경로 변경', headers, { ...req, path: `/api/notes/${target}` }, 'DEVICE_SIGNATURE_INVALID');
  await gate('금지', '서명 뒤 본문 변경', headers, { ...req, bodyText: '{"title":"가상","body":"변조"}' }, 'DEVICE_SIGNATURE_INVALID');
  await gate('금지', '미승인 기기 서명', headers, req, 'DEVICE_NOT_APPROVED', false);
  await gate('금지', '회수된 기기 서명', headers, req, 'DEVICE_NOT_APPROVED', true, true);

  // 로그인 계정·승인 기기가 필요해 이 스크립트가 보내지 않은 요청
  for (const [stage, kind, request, expected] of [
    [3, '정상', '로그인 + 승인 기기 GET /api/notes', 'HTTP 200'],
    [4, '금지', '로그인 + 승인 기기로 타인 메모 GET /api/notes/:id', 'HTTP 404'],
    [10, '정상', '시험 계정 B 로그인 + 승인 기기 POST /api/notes/:id/restore', 'HTTP 200'],
    [11, '금지', '로그인 + 회수 기기 서명 GET /api/notes', 'HTTP 403 DEVICE_NOT_APPROVED'],
  ]) add(stage, kind, request, expected, false, '미실행 (README 11단계 수동 실측 참고, 요청 ID 없음)', '미실행');
  return rows;
}

export const summarize = (rows) => ({
  total: rows.length,
  live: rows.filter(r => r.where === '배포').length,
  local: rows.filter(r => r.where === '로컬').length,
  notRun: rows.filter(r => r.where === '미실행').length,
  mismatched: rows.filter(r => r.result === '기대와 다름').length,
});

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const config = JSON.parse(readFileSync(resolve(root, 'aleph.config.json'), 'utf8'));
  const rows = await runOpsCheck(config);
  const s = summarize(rows);
  const line = `총 ${s.total}건 · 배포 ${s.live} · 로컬 ${s.local} · 미실행 ${s.notRun} · 기대와 다름 ${s.mismatched}`;
  if (process.argv.includes('--write')) {
    const deployed = await fetch(new URL('/aleph.json', config.publicAppUrl), { signal: AbortSignal.timeout(10000) })
      .then(r => r.json()).then(d => String(d.commit ?? '-').slice(0, 12)).catch(() => '-');
    const cell = (v) => String(v).replaceAll('|', '\\|');
    const md = ['# 12단계 시험표', '',
      '`npm run ops:check -- --write`가 만든 표입니다. 심판 판정이 아니며 41종 공격 전체를 대신하지 않습니다. 미실행은 통과로 세지 않습니다.', '',
      `- 생성 시각: ${new Date().toISOString()}`, `- 배포 주소: ${config.publicAppUrl} (검사한 배포 커밋 ${deployed})`, `- ${line}`, '',
      '| 단계 | 구분 | 요청 | 기대 | 실제 | 결과 | 실행 | 요청 ID | 확인 시각 |', '|---|---|---|---|---|---|---|---|---|',
      ...rows.map(r => `| ${r.stage} | ${r.kind} | ${cell(r.request)} | ${cell(r.expected)} | ${cell(r.actual)} | ${r.result} | ${r.where} | ${cell(r.requestId)} | ${r.checkedAt} |`), ''].join('\n');
    writeFileSync(resolve(root, 'docs', 'OPS_RESULTS.md'), md, 'utf8');
    writeFileSync(resolve(root, 'public', 'ops-results.json'), `${JSON.stringify({ generatedAt: new Date().toISOString(), deployedCommit: deployed, summary: s, rows }, null, 2)}\n`, 'utf8');
  }
  console.log(line);
  for (const r of rows.filter(r => r.result === '기대와 다름')) console.log(`기대와 다름: ${r.stage}단계 ${r.request} → ${r.actual}`);
}
