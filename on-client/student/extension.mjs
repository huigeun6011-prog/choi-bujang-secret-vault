// 이 파일은 학생이 같은 프로젝트에서 이어서 구현합니다.
// 제공 UI를 받은 것만으로 단계 완료를 인정하지 않습니다.
// 13단계: 서버가 준 상태값을 화면 글자로 바꾸는 표. 표에 없는 값은 '확인 불가'로 처리합니다.
const DEVICE_LABELS = { compliant: '보안 기준 충족', noncompliant: '보안 기준 미충족', unknown: '확인 불가' };
const SESSION_LABELS = { active: '활성', expired: '만료', revoked: '철회됨', unknown: '확인 불가' };
const MODE_LABELS = { demo: '예제 자료', disconnected: '연결 없음', unknown: '확인 불가' };

// 한국어 뜻 옆에 서버가 준 원래 코드도 함께 보여 줍니다.
// 14단계: 접속 판정. 네 값이 아니면 허용처럼 보이지 않게 unknown 으로 처리합니다.
const DECISION_LABELS = {
  allow: '허용', deny: '거부', challenge: '추가 확인 필요 (이 앱은 확인 절차를 대신하지 않습니다)', unknown: '확인 불가',
};

const labelOf = (table, value) => `${table[value] ?? '확인 불가'} (${value ?? '값 없음'})`;

function node(tag, text, className) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (className) el.className = className;
  return el;
}

// 자료 하나(me·devices·sessions)의 loading/error 를 글자로 바꿉니다. ok 면 null.
function stateLine(res) {
  if (res?.status === 'loading') return '불러오는 중';
  if (res?.status === 'error') return `연결 실패: ${res.error?.message ?? '확인 불가'}`;
  return res?.status === 'ok' ? null : '확인 불가';
}

function section(title, res, rows) {
  const box = node('section');
  box.append(node('h3', title));
  const line = stateLine(res);
  if (line) { box.append(node('p', line)); return box; }
  const list = node('ul');
  for (const row of rows(res.data)) list.append(node('li', row));
  if (!list.children.length) list.append(node('li', '항목 없음'));
  box.append(list);
  return box;
}

// 15단계: 접속 기록(access)과 저장된 XDR 경보(xdr).
const KIND_NAMES = { access: '접속 기록', xdr: 'XDR 경보' };
const ACCESS_LABELS = { allowed: '허용', denied: '거부', unknown: '확인 불가' };

function eventDetail(event) {
  const box = node('div');
  box.dataset.studentEventDetail = event.id;
  box.append(node('p', `사건 ID: ${event.id} · 앱: ${event.appId ?? '확인 불가'}`));
  for (const [title, entries] of [['근거', event.evidence], ['규칙', event.rules]]) {
    const list = node('ul');
    for (const entry of entries ?? []) list.append(node('li', `${entry.id}: ${entry.text}`));
    if (!list.children.length) list.append(node('li', '없음'));
    box.append(node('h4', title), list);
  }
  box.append(
    node('p', `접속 상태: ${labelOf(ACCESS_LABELS, event.state?.access)}`),
    node('p', `세션 상태: ${labelOf(SESSION_LABELS, event.state?.session)}`),
    node('p', `기기 상태: ${labelOf(DEVICE_LABELS, event.state?.device)}`),
  );
  // 16단계: 연결되지 않은 조치. 누를 수 없고 어떤 요청도 보내지 않습니다.
  for (const action of event.supportedActions ?? []) {
    const button = node('button', `${action} 미지원`);
    button.type = 'button';
    button.disabled = true;
    box.append(button, node('p', `${action}: 아직 지원하지 않는 조치입니다. 조치 실행 연결은 준비 중이며 아무것도 실행되지 않았습니다.`));
  }
  return box;
}

function eventRow(event) {
  const row = node('li');
  row.dataset.studentEventId = event.id;
  row.append(node('p', `${event.id} · ${event.at} · ${KIND_NAMES[event.kind] ?? '종류 확인 불가'} (${event.kind}) · 앱 ${event.appId ?? '확인 불가'} · ${event.summary}`));
  const button = node('button', `${event.id} 상세`);
  button.type = 'button';
  button.setAttribute('aria-expanded', 'false');
  let detail = null;
  button.addEventListener('click', () => {
    if (detail) { detail.remove(); detail = null; } else row.append(detail = eventDetail(event));
    button.setAttribute('aria-expanded', String(Boolean(detail)));
  });
  row.append(button);
  return row;
}

// 선택 상자 하나. 값은 원래 kind·appId·state.access 값, 전체는 all.
function filterSelect(name, values, current, onPick) {
  const label = node('label', `${name} `);
  const select = node('select');
  select.setAttribute('aria-label', name);
  for (const value of ['all', ...values]) {
    const option = node('option', value === 'all' ? '전체 (all)' : value);
    option.value = value;
    select.append(option);
  }
  select.value = current;
  select.addEventListener('change', () => onPick(select.value));
  label.append(select);
  return label;
}

// 16단계: 기기·세션·알림·점검 정보.
const RETRY_GUIDE = '다시 시도는 위쪽 다시 불러오기 버튼을 직접 누르세요';

function resourceBox(title, res, emptyText, rowText) {
  const box = node('section');
  box.append(node('h3', title));
  if (res?.status === 'loading') box.append(node('p', `${title} 불러오는 중`));
  else if (res?.status === 'error') {
    const timeout = /TIMEOUT/.test(res.error?.code ?? '') ? ' (시간 초과)' : '';
    box.append(node('p', `${title}을(를) 불러오지 못했습니다${timeout}: ${res.error?.message ?? '확인 불가'}`), node('p', RETRY_GUIDE));
  } else if (res?.status === 'ok' && Array.isArray(res.data)) {
    if (!res.data.length) box.append(node('p', emptyText));
    else {
      const list = node('ul');
      for (const row of res.data) list.append(node('li', rowText(row)));
      box.append(list);
    }
  } else box.append(node('p', `${title} 확인 불가 (unknown)`));
  return box;
}

// 화면과 복사에 쓰는 값은 여기 적은 항목뿐입니다. 응답의 다른 필드는 옮기지 않습니다.
function safeDiagnostics(d) {
  return [
    ['requestId', d?.requestId], ['component', d?.component], ['version', d?.version], ['checkedAt', d?.checkedAt],
    ['engine.mode', d?.engine?.mode], ['engine.code', d?.engine?.code],
  ].map(([name, value]) => `${name}: ${value ?? '확인 불가'}`);
}

function diagnosticsBox(res) {
  const box = node('section');
  box.append(node('h3', '연결 점검 도움정보'));
  const ok = res?.status === 'ok';
  const lines = ok ? safeDiagnostics(res.data) : [];
  if (ok) for (const text of lines) box.append(node('p', text));
  else if (res?.status === 'error') box.append(node('p', `점검 결과를 불러오지 못했습니다: ${res.error?.message ?? '확인 불가'}`), node('p', RETRY_GUIDE));
  else if (res?.status === 'idle') box.append(node('p', '아직 불러오지 않았습니다. 위쪽 도움정보 불러오기 버튼을 누르세요'));
  else box.append(node('p', res?.status === 'loading' ? '점검 결과 불러오는 중' : '점검 결과 확인 불가 (unknown)'));
  const result = node('p', '이 버튼은 도움 요청에 붙일 위 정보를 복사합니다.');
  const button = node('button', '도움정보 복사');
  button.type = 'button';
  button.disabled = !ok;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      result.textContent = '도움정보를 복사했습니다.';
    } catch {
      result.textContent = '복사하지 못했습니다. 위 글자를 직접 선택해 복사하세요.';
    }
  });
  box.append(button, result);
  return box;
}

// 17단계: AI 연결 점검의 실패 원인. 원문 오류나 열쇠는 쓰지 않고 code 로만 나눕니다.
const AI_CAUSES = [
  ['권한 준비 중·확인 불가: 담당자에게 계정 연결과 앱 권한 확인을 요청하세요 (학생 코드의 잘못이 아닙니다)', ['ON_AI_PROVISIONING_PENDING', 'ON_AI_TRANSPORT_PENDING', 'ON_AI_AUTHORIZATION_CHANGED', 'AI_REQUEST_UNVERIFIED', 'SERVICE_UNAVAILABLE']],
  ['인증 실패: 계정 연결을 다시 확인하고 담당자에게 확인하세요', ['WB_CLCO_AUTH_REQUIRED', 'WB_CLCO_INVALID_TOKEN']],
  ['접근 제한: 계정 연결을 다시 확인하고 담당자에게 확인하세요', ['WB_CLCO_ACCESS_BLOCKED']],
  ['사용량·이용 한도: 담당자에게 확인하세요', ['WB_CLCO_COHORT_BUDGET_EXHAUSTED', 'WB_CLCO_LIMIT_REACHED']],
  ['이용 시간 아님: 이용 시간을 확인하세요', ['WB_CLCO_SESSION_CLOSED']],
  ['요청 제한: 잠시 뒤 직접 다시 점검하세요', ['WB_CLCO_RATE_LIMITED']],
  ['시간 초과: 잠시 뒤 직접 다시 점검하세요', ['WB_CLCO_TIMEOUT', 'REQUEST_TIMEOUT', 'ENGINE_TIMEOUT', 'TIMEOUT']],
  ['네트워크 오류: 잠시 뒤 직접 다시 점검하세요', ['WB_CLCO_NETWORK_ERROR', 'WB_CLCO_SERVER_UNAVAILABLE']],
  ['취소됨: 이전 결과는 현재 결과가 아닙니다', ['WB_CLCO_CANCELLED', 'CANCELLED', 'REQUEST_CANCELLED']],
  ['쓸 수 있는 모델 없음: 담당자에게 모델 허용 설정 확인을 요청하세요', ['ON_AI_MODEL_LIST_EMPTY', 'MODEL_NOT_CONFIGURED']],
];
const AUTH_LABELS = { test: '시험 연결 점검', verified: '앱 권한 확인 후 점검' };
const AI_RECHECK_GUIDE = '자동으로 다시 점검하지 않습니다. 다시 점검하려면 현재 API 연결 점검 버튼을 직접 누르세요';

// 18단계: AI 설명은 고른 기록의 근거·규칙·상태와 맞을 때만 보여 줍니다.
const STATE_TITLES = { access: '접속', session: '세션', device: '기기' };

// 설명을 쓸 수 없는 까닭. 쓸 수 있으면 null.
function rejectReason(event, data) {
  if (data?.executed !== false || data?.requiresHumanConfirmation !== true) return '이미 실행했다고 답했거나 사람 확인 조건이 없는 설명은 쓸 수 없습니다';
  const known = new Set((event.evidence ?? []).map((e) => e.id));
  const cites = (ids) => Array.isArray(ids) && ids.length > 0 && ids.every((id) => known.has(id));
  if (!known.size) return '이 기록에는 근거가 없어 설명할 수 없습니다 (근거 부족)';
  const proposals = data.proposals;
  if (!cites(data.evidenceIds) || !Array.isArray(proposals) || !proposals.every((p) => cites(p.evidenceIds))) return '근거가 맞지 않습니다: 이 기록에 없는 근거이거나 인용한 근거가 없습니다';
  if (!proposals.every((p) => event.supportedActions?.includes(p.action))) return '원천이 지원하지 않는 조치를 제안해 쓸 수 없습니다';
  return null;
}

function textList(title, rows) {
  const box = node('section');
  const list = node('ul');
  for (const row of rows.length ? rows : ['없음']) list.append(node('li', row));
  box.append(node('h4', title), list);
  return box;
}

// 19단계: 제안·사람 확인·서버 접수(ACK)·원천 효과를 서로 다른 문장으로 보여 줍니다.
const ACTION_LINES = {
  idle: '아직 미실행 (idle)',
  loading: '원천에 확인하는 중 (loading). 결과는 아직 없습니다',
  prepared: '준비됨·미실행 (prepared). 제공 화면의 확인 버튼을 사람이 직접 눌러야 전달됩니다',
  executing: '서버에 전달 중 (executing). 결과는 아직 확인되지 않았습니다',
  pending: '서버 접수·처리 중 (pending). 서버가 받았다는 것(ACK)은 효과가 아닙니다',
  succeeded: '효과 확인 (succeeded)',
  denied: '거절 (denied): 원천이 조치를 허용하지 않았습니다',
  failed: '실패 (failed): 원천에서 처리하지 못했습니다',
  unknown: '결과 불명 (unknown). 효과 없음으로도 성공으로도 판단하지 마세요. 다시 집행하지 말고 원천 결과만 재조회 버튼으로 확인하세요',
  expired: '확인 기한 지남 (expired). 조치를 다시 준비하세요',
  error: '요청이 처리되지 않았습니다 (error)',
};

// 20단계: 설치 버전의 OSV 대조 결과. 조회 실패·미조회는 '취약점 없음'이 아닙니다.
const SCAN_LABELS = {
  complete: '모두 조회', partial: '일부 조회 실패', not_checked: '아직 조회 안 함',
  not_configured: '조회 준비 미완료', unverifiable: 'lock 파일 확인 불가',
};
const PACKAGE_LABELS = { known_vulnerabilities: '알려진 항목 있음', none_found: '알려진 항목 없음', unverifiable: '조회 확인 불가' };

function packageRow(pkg) {
  const row = node('li');
  row.dataset.studentPackageName = pkg.name;
  row.dataset.studentPackageVersion = pkg.version;
  row.append(node('p', `${pkg.name} ${pkg.version} · ${labelOf(PACKAGE_LABELS, pkg.status)}`));
  row.append(node('p', `출처: ${pkg.source ?? '확인 불가'} · 확인 시각: ${pkg.checkedAt ?? '확인 불가'}`));
  const found = pkg.vulnerabilities ?? [];
  if (pkg.status === 'unverifiable') {
    row.append(node('p', found.length ? '일부 확인·전체 조회 확인 불가: 받은 ID 는 남겨 둡니다' : '조회하지 못했으며 취약점이 없다는 뜻이 아닙니다'));
  }
  if (found.length) {
    const list = node('ul');
    for (const v of found) list.append(node('li', `${v.id} · 수정 시각 ${v.modified ?? '확인 불가'}`));
    row.append(list);
  }
  return row;
}

export function createStudentView() {
  // 걸러 보기 선택만 기억합니다. 목록과 상세는 새 자료가 오면 새로 그립니다.
  const filters = { kind: 'all', appId: 'all', access: 'all' };
  const pickers = { kind: (e) => e.kind, appId: (e) => e.appId, access: (e) => e.state?.access };
  const names = { kind: '기록 종류', appId: '업무 앱', access: '접속 상태' };

  return {
    renderIdentity({ me, devices, sessions } = {}) {
      const root = node('div');
      // loading·error 에서도 mode 안내를 함께 보여 줍니다(connected 는 안내 없음).
      for (const res of [me, devices, sessions]) {
        const mode = res?.mode === 'connected' ? null : MODE_LABELS[res?.mode] ?? MODE_LABELS.unknown;
        if (mode && !root.querySelector(`[data-mode="${res?.mode}"]`)) {
          const tag = node('p', mode, 'tag');
          tag.dataset.mode = String(res?.mode);
          root.append(tag);
        }
      }
      root.append(
        section('현재 로그인', me, (d) => [
          `사용자: ${d.user?.label ?? d.user?.id ?? '확인 불가'}`,
          `기기: ${d.device?.label ?? d.device?.id ?? '확인 불가'} · ${labelOf(DEVICE_LABELS, d.device?.status)}`,
          `세션: ${labelOf(SESSION_LABELS, d.session?.status)}`,
        ]),
        section('내 기기', devices, (list) => list.map((d) => `${d.label ?? d.id}: ${labelOf(DEVICE_LABELS, d.status)}`)),
        section('내 세션', sessions, (list) => list.map((s) => `${s.id}: ${labelOf(SESSION_LABELS, s.status)}`)),
      );
      return root;
    },
    renderDecision({ status, mode, data, error, appId } = {}) {
      const root = node('div');
      const modeText = mode === 'connected' || status === 'idle' ? null : MODE_LABELS[mode] ?? MODE_LABELS.unknown;
      if (modeText) root.append(node('p', modeText, 'tag'));
      const line = (text) => root.append(node('p', text));
      if (status === 'idle') line('앱을 골라 접속을 요청하세요');
      else if (status === 'loading') line(`판정 확인 중 · 앱 ${appId ?? '확인 불가'}`);
      else if (status === 'error') {
        line(`요청 실패: ${error?.message ?? '확인 불가'}`);
        line(`이것은 거부 판정이 아니며, 접속이 허용된 것도 아닙니다. 앱 ${appId ?? '확인 불가'}`);
      } else if (status === 'ok') {
        const code = Object.hasOwn(DECISION_LABELS, data?.decision) ? data.decision : 'unknown';
        root.dataset.studentDecision = code;
        line(`판정: ${DECISION_LABELS[code]} (${code})`);
        line(`앱: ${data?.appId ?? appId ?? '확인 불가'}`);
        line(`이유: ${data?.reason ?? '확인 불가'}`);
        line(`확인 시각: ${data?.checkedAt ?? '확인 불가'}`);
      } else line('확인 불가 (unknown)');
      return root;
    },
    renderEvents({ status, mode, data, error } = {}) {
      const root = node('div');
      const modeText = mode === 'connected' || status === 'loading' ? null : MODE_LABELS[mode] ?? MODE_LABELS.unknown;
      if (modeText) root.append(node('p', modeText, 'tag'));
      const line = (text) => { root.append(node('p', text)); return root; };
      if (status === 'loading') return line('기록을 불러오는 중');
      if (status === 'error') {
        const title = error?.code === 'CONTRACT_MISMATCH' ? '확인 불가: 기록 형식을 확인할 수 없습니다' : '기록을 불러오지 못했습니다';
        return line(`${title}: ${error?.message ?? '확인 불가'}`);
      }
      if (status !== 'ok' || !Array.isArray(data)) return line('확인 불가 (unknown)');
      if (!data.length) return line('표시할 기록이 없습니다');

      const events = [...data].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
      const list = node('ul');
      const draw = () => {
        const shown = events.filter((e) => Object.keys(filters).every((k) => filters[k] === 'all' || pickers[k](e) === filters[k]));
        list.replaceChildren(...(shown.length ? shown.map(eventRow) : [node('li', '선택한 조건에 맞는 기록이 없습니다')]));
      };
      for (const key of Object.keys(filters)) {
        const values = [...new Set(events.map(pickers[key]).filter(Boolean))];
        if (!values.includes(filters[key])) filters[key] = 'all';
        root.append(filterSelect(names[key], values, filters[key], (value) => { filters[key] = value; draw(); }));
      }
      draw();
      root.append(list);
      return root;
    },
    renderStatus({ devices, sessions, notifications, diagnostics, mode } = {}) {
      const root = node('div');
      const modeText = mode === 'connected' ? null : MODE_LABELS[mode] ?? MODE_LABELS.unknown;
      if (modeText) root.append(node('p', modeText, 'tag'));
      const alerts = node('section');
      alerts.append(node('h3', '알림'));
      if (!notifications?.length) alerts.append(node('p', '주의할 알림이 없습니다'));
      else {
        const list = node('ul');
        for (const n of notifications) list.append(node('li', `[${n.resource}] ${n.code}: ${n.message}`));
        alerts.append(list);
      }
      root.append(
        resourceBox('등록 기기', devices, '등록된 기기가 없습니다', (d) => `${d.label ?? d.id}: ${labelOf(DEVICE_LABELS, d.status)}`),
        resourceBox('현재 세션', sessions, '현재 연결이 없습니다', (x) => `${x.id}: ${labelOf(SESSION_LABELS, x.status)}`),
        node('p', '세션은 지금 검증된 연결 하나만 표시합니다.'),
        alerts,
        diagnosticsBox(diagnostics),
      );
      return root;
    },
    // 호출마다 새로 그리므로 오류·조회 중에는 이전 표가 남지 않습니다.
    renderVulnerabilities({ status, mode, data, error } = {}) {
      const root = node('div');
      const modeText = mode === 'connected' || status === 'idle' || status === 'loading' ? null : MODE_LABELS[mode] ?? MODE_LABELS.unknown;
      if (modeText) root.append(node('p', modeText, 'tag'));
      const line = (text) => root.append(node('p', text));
      if (status === 'idle') line('조회 전 (idle)');
      else if (status === 'loading') line('조회 중 (loading)');
      else if (status === 'error') {
        line(`조회 실패: ${error?.message ?? '확인 불가'}`);
        line('취약점이 없다는 뜻이 아닙니다. 설치 패키지 조회 버튼으로 직접 다시 조회하세요');
      } else if (status === 'ok' && data) {
        line(`전체 조회 상태: ${labelOf(SCAN_LABELS, data.status)}`);
        line(`lockfileVersion: ${data.lockfileVersion ?? '확인 불가'}`);
        line(`lockfileHash: ${data.lockfileHash ?? '확인 불가'}`);
        line(`확인 시각: ${data.checkedAt ?? '확인 불가'}`);
        const packages = data.packages ?? [];
        if (!packages.length) line('표시할 패키지가 없습니다. 취약점이 없다는 뜻이 아닙니다');
        else {
          const list = node('ul');
          for (const pkg of packages) list.append(packageRow(pkg));
          root.append(list);
        }
      } else line('확인 불가 (unknown)');
      return root;
    },
    // 호출마다 새 화면을 만들므로 이전 오류나 성공 결과가 남지 않습니다. idle 이 오면 점검 전으로 돌아갑니다.
    renderAiConnection({ status, mode, data, error, checkedAt } = {}) {
      const root = node('div');
      const modeText = mode === 'connected' || status === 'idle' || status === 'loading' ? null : MODE_LABELS[mode] ?? MODE_LABELS.unknown;
      if (modeText) root.append(node('p', modeText, 'tag'));
      const line = (text) => root.append(node('p', text));
      if (status === 'idle') line('AI 연결 점검 전 (idle)');
      else if (status === 'loading') line('AI 연결 점검 중 (loading)');
      else if (status === 'ok') {
        line(`${labelOf(AUTH_LABELS, data?.audienceAuthorization)} · 쓸 수 있는 모델 수 ${data?.modelCount ?? '확인 불가'}`);
        line(`확인 시각: ${checkedAt ?? '확인 불가'}`);
        line('연결만 점검했습니다. 사건 설명은 아직 실행하지 않았으며, 모델 목록 응답은 사건 설명이 아닙니다');
        line(AI_RECHECK_GUIDE);
      } else if (status === 'error') {
        const cause = AI_CAUSES.find(([, codes]) => codes.includes(error?.code))?.[0] ?? '원인 확인 불가: 담당자에게 확인하세요';
        line(`AI 연결 점검 실패 (${error?.code ?? 'UNVERIFIED'}): ${error?.message ?? '확인 불가'}`);
        line(cause);
        line(AI_RECHECK_GUIDE);
      } else line('AI 연결 확인 불가 (unknown)');
      return root;
    },
    renderExplanation({ event, explanation, checkedAt } = {}) {
      const root = node('div');
      const line = (text) => root.append(node('p', text));
      const status = explanation?.status;
      if (!event) { line('보안 기록에서 기록을 먼저 고르세요'); return root; }
      if (explanation?.mode && explanation.mode !== 'connected') root.append(node('p', MODE_LABELS[explanation.mode] ?? MODE_LABELS.unknown, 'tag'));
      if (status === 'loading') { line(`사건 ${event.id} 설명 요청 중 (loading)`); return root; }
      if (status === 'error') {
        line(`사건 ${event.id} AI 설명 실패 (${explanation.error?.code ?? 'UNVERIFIED'}): ${explanation.error?.message ?? '확인 불가'}`);
        line('기록은 그대로입니다. 과제 실패가 아닙니다');
        return root;
      }
      if (status !== 'ok') { line(`사건 ${event.id} 설명 요청 전 (idle)`); return root; }

      const data = explanation.data;
      const reason = rejectReason(event, data);
      if (reason) {
        line(`사건 ${event.id}: 이 AI 설명은 쓸 수 없습니다. ${reason}`);
        line('기록은 그대로입니다');
        return root;
      }
      root.dataset.studentExplanationEvent = event.id;
      line(`사건 ID: ${event.id}`);
      line(`확인 시각: ${checkedAt ?? '확인 불가'}`);
      const evidence = new Map(event.evidence.map((e) => [e.id, e.text]));
      const unknown = Object.entries(STATE_TITLES).filter(([key]) => event.state?.[key] === 'unknown');
      root.append(
        node('h3', 'AI 설명(참고용)'),
        node('p', data.summary),
        textList('인용한 근거', data.evidenceIds.map((id) => `${id} — ${evidence.get(id)}`)),
        textList('규칙', (event.rules ?? []).map((r) => `${r.id} — ${r.text}`)),
        textList('확인할 수 없는 상태', unknown.map(([, title]) => `${title}: 확인 불가(unknown)`)),
      );
      if (!data.proposals.length) {
        line(event.supportedActions?.length ? 'AI 가 제안한 조치가 없습니다' : '원천이 지원하는 조치가 없어 제안이 없습니다(정상)');
      } else {
        root.append(textList('AI 제안', data.proposals.map((p) => `${p.action} — ${p.reason} (근거 ${p.evidenceIds.join(', ')})`)));
        line('사람 확인이 필요하며 실행되지 않았습니다');
      }
      return root;
    },
    renderAction({ status, event, actionId, target, receipt, observation, message, confirmationExpiresAt, error } = {}) {
      const root = node('div');
      const line = (text) => root.append(node('p', text));
      // 영수증이 지금 고른 사건·조치의 것이 아니면 결과를 보여 주지 않습니다.
      if ((receipt?.eventId && receipt.eventId !== event?.id) || (receipt?.actionId && receipt.actionId !== actionId)) {
        line('결과 불명 (unknown): 영수증이 현재 사건·조치와 맞지 않습니다');
        return root;
      }
      // 원천 효과가 관측되지 않은 succeeded 는 성공으로 적지 않습니다.
      const shown = status === 'succeeded' && observation?.effectApplied !== true ? 'unknown' : status;
      line(Object.hasOwn(ACTION_LINES, shown) ? ACTION_LINES[shown] : '조치 상태 확인 불가 (unknown)');
      if (shown === 'succeeded') line(`관측 시각: ${observation.observedAt ?? '확인 불가'} · effectApplied: true`);
      if (status === 'idle' && message) line(message);
      if (event) {
        line(`사건 ID: ${event.id}`);
        line(`근거 ID: ${(event.evidence ?? []).map((e) => e.id).join(', ') || '없음'}`);
        if (!event.supportedActions?.length) line('원천이 지원하는 조치가 없어 조치 준비 버튼이 없는 것이 정상입니다');
      }
      if (actionId) line(`조치: ${actionId}`);
      if (target) line(`실제 대상: ${target.id} · 세대 ${target.generation}`);
      if (receipt?.requestId) line(`요청 ID: ${receipt.requestId}`);
      if (receipt?.receiptId) line(`receiptId: ${receipt.receiptId}`);
      if (receipt?.version) line(`버전: ${receipt.version}`);
      if (receipt?.superseded) line('이전 조회는 최신 결과를 대신하지 않습니다 (superseded)');
      if (confirmationExpiresAt) line(`사람 확인 기한: ${confirmationExpiresAt}`);
      if (error) line(`원인 (${error.code ?? 'UNVERIFIED'}): ${error.message ?? '확인 불가'}`);
      if (event && receipt?.requestId) {
        root.dataset.studentActionEvent = event.id;
        root.dataset.studentActionRequest = receipt.requestId;
      }
      return root;
    },
  };
}
