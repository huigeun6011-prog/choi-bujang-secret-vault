import {
  bindDevice, clearDeviceSession, deviceStatus, hasDeviceSession, registerDevice, signedHeaders, webauthnAvailable,
} from './device.js';

const login = document.querySelector('#login');
const device = document.querySelector('#device');
const deviceState = document.querySelector('#device-state');
const deviceList = document.querySelector('#device-list');
const deviceBind = document.querySelector('#device-bind');
const deviceRegister = document.querySelector('#device-register');
const deviceLogout = document.querySelector('#device-logout');
const workspace = document.querySelector('#workspace');
const editor = document.querySelector('#editor');
const list = document.querySelector('#notes');
const status = document.querySelector('#status');
const editorTitle = document.querySelector('#editor-title');
const cancel = document.querySelector('#cancel');
const logout = document.querySelector('#logout');
let signedIn = false;
let editing;
let refresh = 0;
let rotation;

function sessionRequest(method, data) {
  return fetch('/api/session', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
}

function refreshSession() {
  rotation ??= sessionRequest('POST', { action: 'refresh' }).finally(() => { rotation = undefined; });
  return rotation;
}

class DeviceRequired extends Error {}

async function api(path = '', method = 'GET', data) {
  const body = data === undefined ? '' : JSON.stringify(data);
  const request = async () => {
    // 11단계: 기기 세션 없이 보호 요청을 보내지 않습니다. 서명은 요청마다 새로 만듭니다.
    const signed = await signedHeaders(method, `/api/notes${path}`, body);
    if (!signed) throw new DeviceRequired('기기 확인이 필요합니다.');
    return fetch(`/api/notes${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json', ...signed } : signed,
      body: body || undefined,
    });
  };
  let response;
  try {
    response = await request();
  } catch (error) {
    if (!(error instanceof DeviceRequired)) throw error;
    await showDevice('기기 확인 시간이 지났습니다. 다시 확인해 주세요.');
    return null;
  }
  if (response.status === 401) {
    const renewed = await refreshSession();
    if (renewed.ok) response = await request();
    else if (renewed.status !== 401) throw new Error('로그인 상태를 확인할 수 없습니다.');
  }
  if (response.status === 401) {
    setSignedIn(false);
    return null;
  }
  if (response.status === 403) {
    const reason = (await response.clone().json().catch(() => ({}))).error ?? '';
    if (reason.startsWith('DEVICE_')) {
      clearDeviceSession();
      await showDevice('기기 확인이 다시 필요합니다.');
      return null;
    }
  }
  if (response.status === 404) throw new Error('이 메모를 찾을 수 없습니다.');
  if (!response.ok) throw new Error('메모 요청을 처리할 수 없습니다.');
  return response.status === 204 ? undefined : response.json();
}

function resetEditor() {
  editing = undefined;
  editor.reset();
  editorTitle.textContent = '가상 메모 추가';
  cancel.hidden = true;
}

function button(label, action) {
  const control = document.createElement('button');
  control.type = 'button';
  control.textContent = label;
  control.addEventListener('click', () => busy(control, action));
  return control;
}

async function busy(control, action) {
  control.disabled = true;
  try { await action(); } catch (error) { status.textContent = error.message; }
  finally { control.disabled = false; }
}

const stateText = { pending: '승인 대기', approved: '승인됨', revoked: '회수됨' };

// 승인 전 화면: 자료를 요청하지 않고 기기 상태만 보여 줍니다.
async function showDevice(message) {
  clearDeviceSession();
  workspace.hidden = true;
  list.replaceChildren();
  resetEditor();
  const info = await deviceStatus();
  if (!info) return setSignedIn(false);
  signedIn = true;
  login.hidden = true;
  device.hidden = false;
  status.textContent = '';
  deviceList.replaceChildren(...info.devices.map(item => {
    const row = document.createElement('li');
    row.textContent = `기기 ${item.deviceId} · ${stateText[item.state] ?? item.state}`;
    return row;
  }));
  deviceBind.hidden = !info.credentialIds.length;
  deviceBind.onclick = () => busy(deviceBind, async () => {
    let result;
    try { result = await bindDevice(info.credentialIds); } catch {
      throw new Error('이 기기에 등록된 인증 키가 없거나 확인을 취소했습니다. 처음이라면 등록 요청을 보내 주세요.');
    }
    if (result.status === 200) return openWorkspace();
    if (result.data.error === 'DEVICE_PENDING') throw new Error(`기기 ${result.data.deviceId}는 아직 승인 대기입니다. 관리자 승인 뒤 다시 확인해 주세요.`);
    if (result.data.error === 'DEVICE_REVOKED') throw new Error(`기기 ${result.data.deviceId}는 승인이 회수되었습니다.`);
    throw new Error('기기를 확인하지 못했습니다.');
  });
  deviceState.textContent = message ?? (!webauthnAvailable()
    ? '이 브라우저는 기기 인증(WebAuthn)을 지원하지 않아 자료실을 열 수 없습니다.'
    : info.credentialIds.length ? '등록한 기기라면 "이 기기로 확인"을 눌러 주세요.' : '등록된 기기가 없습니다. 이 기기 등록을 요청해 주세요.');
}

async function openWorkspace() {
  device.hidden = true;
  workspace.hidden = false;
  await loadNotes();
  await loadOps();
}

// 12단계 작전실: 서버가 센 값만 그대로 보여 줍니다. 화면 문구를 통과 근거로 쓰지 않습니다.
const opsList = document.querySelector('#ops');
const stateNames = { pending: '승인 대기', approved: '승인됨', revoked: '회수됨' };
async function loadOps() {
  const signed = await signedHeaders('GET', '/api/ops', '');
  if (!signed) return showDevice('기기 확인이 다시 필요합니다.');
  const response = await fetch('/api/ops', { headers: signed });
  if (response.status === 401) return setSignedIn(false);
  if (response.status === 403) return showDevice('기기 확인이 다시 필요합니다.');
  if (!response.ok) throw new Error('작전실 기록을 불러오지 못했습니다.');
  const o = await response.json();
  const entries = [
    ['확인 시각', o.checkedAt], ['서버 요청 ID', o.requestId ?? '-'],
    ['판정기 규칙', `${o.decider.ruleIds.join(', ')} (${o.decider.source})`],
    ['탐지 규칙', `${o.detection.rule}: ${o.detection.window} 안 ${o.detection.threshold} (${o.detection.source})`],
    ['탐지 사건', o.detection.engineEvents],
    ['기기·회수 상태', o.revocation.devices.map(d => `${d.deviceId} ${stateNames[d.state] ?? d.state}`).join(', ') || '등록 기기 없음'],
    ['복구 사본', `메모 ${o.restore.notes}건 · 버전 ${o.restore.versions}개 (쓰기 ${o.restore.writes}, 복구 ${o.restore.restores})`],
    ['마지막 복구', o.restore.lastRestoreAt ?? '없음'], ['고정 복구 대상', o.restore.fixedTarget],
  ];
  opsList.replaceChildren(...entries.flatMap(([k, v]) => {
    const dt = document.createElement('dt'); dt.textContent = k;
    const dd = document.createElement('dd'); dd.textContent = v;
    return [dt, dd];
  }));
}
const opsRefresh = document.querySelector('#ops-refresh');
opsRefresh.addEventListener('click', () => busy(opsRefresh, loadOps));

// 시험표: 저장소에 커밋된 ops-results.json을 그대로 표로 보여 줍니다.
fetch('/ops-results.json').then(r => r.ok ? r.json() : null).then(data => {
  const summary = document.querySelector('#ops-table-summary');
  if (!data) { summary.textContent = '결과 파일 없음'; return; }
  const s = data.summary;
  summary.textContent = `${data.generatedAt} · 배포 ${s.live} · 로컬 ${s.local} · 미실행 ${s.notRun} · 기대와 다름 ${s.mismatched}`;
  document.querySelector('#ops-rows').replaceChildren(...data.rows.map(r => {
    const tr = document.createElement('tr');
    for (const v of [r.stage, r.kind, r.request, r.expected, r.actual, r.where, r.requestId, r.checkedAt]) {
      const td = document.createElement('td'); td.textContent = v; tr.append(td);
    }
    if (r.result === '기대와 다름') tr.children[4].className = 'bad';
    if (r.where === '미실행') tr.children[5].className = 'muted';
    return tr;
  }));
}).catch(() => {});

deviceRegister.addEventListener('click', () => busy(deviceRegister, async () => {
  let result;
  try { result = await registerDevice(); } catch { throw new Error('기기 등록을 취소했거나 이 기기에서 만들 수 없습니다.'); }
  if (result.status === 409) throw new Error('이 인증 키는 이미 등록되어 있습니다.');
  if (result.status !== 201) throw new Error('기기 등록 요청을 보내지 못했습니다.');
  await showDevice(`기기 ${result.data.deviceId}를 승인 대기로 등록했습니다. 관리자가 승인하기 전에는 자료가 열리지 않습니다.`);
}));

async function loadNotes() {
  const request = ++refresh;
  const notes = await api();
  if (request !== refresh || notes === null) return;
  if (!hasDeviceSession()) return;
  list.replaceChildren(...notes.map(note => {
    const item = document.createElement('li');
    const title = document.createElement('strong');
    const body = document.createElement('p');
    title.textContent = note.title;
    body.textContent = note.body;
    item.append(title, body, button('수정', async () => {
      const current = await api(`/${note.id}`);
      if (!signedIn || !current) return;
      editing = current.id;
      editor.elements.title.value = current.title;
      editor.elements.body.value = current.body;
      editorTitle.textContent = '가상 메모 수정';
      cancel.hidden = false;
      editor.elements.title.focus();
    }), button('삭제', async () => {
      if (!window.confirm('이 가상 메모를 삭제할까요?')) return;
      if (await api(`/${note.id}`, 'DELETE') === null || !signedIn) return;
      if (editing === note.id) resetEditor();
      await loadNotes();
      status.textContent = '메모를 삭제했습니다.';
    }));
    return item;
  }));
  if (!notes.length) {
    const empty = document.createElement('li');
    empty.textContent = '아직 작성한 메모가 없습니다.';
    list.append(empty);
  }
}

function setSignedIn(value) {
  signedIn = value;
  login.hidden = value;
  workspace.hidden = !value || !hasDeviceSession();
  device.hidden = true;
  status.textContent = value ? '' : '가상 메모를 보려면 로그인해 주세요.';
  if (!value) {
    clearDeviceSession();
    refresh++;
    list.replaceChildren();
    resetEditor();
  }
}

login.addEventListener('submit', event => {
  event.preventDefault();
  busy(event.submitter, async () => {
    const credentials = { action: 'login', email: login.elements.email.value.trim(), password: login.elements.password.value };
    login.elements.password.value = '';
    const response = await sessionRequest('POST', credentials);
    if (!response.ok) throw new Error(response.status === 401
      ? '이메일이나 비밀번호를 확인해 주세요.' : '로그인에 실패했습니다. 잠시 후 다시 시도해 주세요.');
    await showDevice();
  });
});

async function signOut() {
  if (rotation) await rotation.catch(() => {});
  const response = await sessionRequest('DELETE');
  if (!response.ok) throw new Error('로그아웃에 실패했습니다. 다시 시도해 주세요.');
  setSignedIn(false);
}
logout.addEventListener('click', () => busy(logout, signOut));
deviceLogout.addEventListener('click', () => busy(deviceLogout, signOut));

editor.addEventListener('submit', event => {
  event.preventDefault();
  busy(event.submitter, async () => {
    const result = await api(editing ? `/${editing}` : '', editing ? 'PUT' : 'POST', {
      title: editor.elements.title.value, body: editor.elements.body.value,
    });
    if (result === null || !signedIn) return;
    resetEditor();
    await loadNotes();
    status.textContent = '메모를 저장했습니다.';
  });
});

cancel.addEventListener('click', resetEditor);

async function start() {
  // 로그인 쿠키가 만료됐으면 한 번 갱신해 봅니다.
  if (await deviceStatus() === null) await refreshSession();
  await showDevice();
}

start().catch(error => {
  setSignedIn(false);
  status.textContent = error.message;
});

// 설치 표시는 안내일 뿐 기기 승인이 아닙니다.
const install = document.querySelector('#install');
const standalone = window.matchMedia('(display-mode: standalone)').matches;
install.textContent = standalone
  ? '설치한 앱으로 실행 중입니다. 설치 여부와 관계없이 기기 승인을 따로 확인합니다.'
  : '브라우저에서 앱으로 설치할 수 있습니다. 설치해도 기기 승인은 따로 받아야 합니다.';
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
