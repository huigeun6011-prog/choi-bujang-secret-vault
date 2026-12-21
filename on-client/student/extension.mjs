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
    renderStatus() { return '학생 구현 대기: 기기·세션·알림과 연결 점검 상태를 구분하세요.'; },
    renderVulnerabilities() { return '학생 구현 대기: 정확한 설치 버전·OSV 출처·조회 시각·부분 결과·조회 실패를 구분하세요.'; },
    renderAiConnection() { return '학생 구현 대기: 모델 응답 점검과 실제 사건 설명을 구분하고 AI 오류·취소·수동 복구를 안내하세요.'; },
    renderExplanation() { return '학생 구현 대기: 선택한 사건의 근거·규칙·현재 상태와 AI 설명을 연결하세요. 제안은 자동 실행하지 않습니다.'; },
    renderAction() { return '학생 구현 대기: 현재 사건·조치·실제 대상·사람 확인·ACK와 원천 효과·unknown을 구분하세요.'; },
  };
}
