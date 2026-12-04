const auth = window.supabase.createClient(
  'https://qvhkfanckdrqhwjhuupy.supabase.co',
  'sb_publishable_if4qrhDGNZVs05VffY9JaA_A5Ac3uKx',
);

const login = document.querySelector('#login');
const workspace = document.querySelector('#workspace');
const editor = document.querySelector('#editor');
const list = document.querySelector('#notes');
const status = document.querySelector('#status');
const editorTitle = document.querySelector('#editor-title');
const cancel = document.querySelector('#cancel');
const logout = document.querySelector('#logout');
let session;
let editing;
let refresh = 0;

async function api(path = '', method = 'GET', data) {
  if (!session) throw new Error('로그인해 주세요.');
  const response = await fetch(`/api/notes${path}`, {
    method,
    headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  if (response.status === 401) throw new Error('로그인 세션을 확인할 수 없습니다. 다시 로그인해 주세요.');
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

async function loadNotes() {
  const request = ++refresh;
  const notes = await api();
  if (request !== refresh || !session) return;
  list.replaceChildren(...notes.map(note => {
    const item = document.createElement('li');
    const title = document.createElement('strong');
    const body = document.createElement('p');
    title.textContent = note.title;
    body.textContent = note.body;
    item.append(title, body, button('수정', async () => {
      const current = await api(`/${note.id}`);
      if (!session) return;
      editing = current.id;
      editor.elements.title.value = current.title;
      editor.elements.body.value = current.body;
      editorTitle.textContent = '가상 메모 수정';
      cancel.hidden = false;
      editor.elements.title.focus();
    }), button('삭제', async () => {
      if (!window.confirm('이 가상 메모를 삭제할까요?')) return;
      await api(`/${note.id}`, 'DELETE');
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

auth.auth.onAuthStateChange((_event, next) => {
  const oldUser = session?.user.id;
  session = next;
  login.hidden = Boolean(session);
  workspace.hidden = !session;
  status.textContent = session ? '' : '가상 메모를 보려면 로그인해 주세요.';
  if (!session || session.user.id !== oldUser) {
    refresh++;
    list.replaceChildren();
    resetEditor();
    if (session) setTimeout(() => {
      if (session) loadNotes().catch(error => { status.textContent = error.message; });
    }, 0);
  }
});

login.addEventListener('submit', event => {
  event.preventDefault();
  busy(event.submitter, async () => {
    const { error } = await auth.auth.signInWithPassword({
      email: login.elements.email.value.trim(), password: login.elements.password.value,
    });
    login.elements.password.value = '';
    if (error) throw new Error(error.code === 'invalid_credentials'
      ? '이메일이나 비밀번호를 확인해 주세요.' : '로그인에 실패했습니다. 잠시 후 다시 시도해 주세요.');
  });
});

logout.addEventListener('click', () => busy(logout, async () => {
  const { error } = await auth.auth.signOut({ scope: 'local' });
  if (error) throw new Error('로그아웃에 실패했습니다. 다시 시도해 주세요.');
}));

editor.addEventListener('submit', event => {
  event.preventDefault();
  busy(event.submitter, async () => {
    await api(editing ? `/${editing}` : '', editing ? 'PUT' : 'POST', {
      title: editor.elements.title.value, body: editor.elements.body.value,
    });
    resetEditor();
    if (!session) return;
    await loadNotes();
    status.textContent = '메모를 저장했습니다.';
  });
});

cancel.addEventListener('click', resetEditor);
