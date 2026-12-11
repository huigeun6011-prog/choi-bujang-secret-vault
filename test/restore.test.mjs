import assert from 'node:assert/strict';
import test from 'node:test';
import { restoreNote } from '../api/notes.js';

// 메모리 안의 가짜 테이블로 복구 순서를 재현합니다. 실제 DB나 비밀값은 쓰지 않습니다.
function fakeDb() {
  const tables = { notes: [], notes_backup: [] };
  let nextVersion = 1;
  const from = (name) => {
    const filters = {};
    let op = 'select', payload, descending = false;
    const rows = () => tables[name].filter(row => Object.entries(filters).every(([k, v]) => row[k] === v));
    const query = {
      select: () => query, limit: () => query,
      eq: (k, v) => { filters[k] = v; return query; },
      order: (_, options) => { descending = !options.ascending; return query; },
      update: (p) => { op = 'update'; payload = p; return query; },
      insert: (p) => {
        tables[name].push(name === 'notes_backup' ? { version_id: nextVersion++, kind: 'write', ...p } : { ...p });
        return Promise.resolve({ error: null });
      },
      maybeSingle: () => Promise.resolve({ data: rows()[0] ?? null, error: null }),
      then: (resolve, reject) => {
        if (op === 'update') { rows().forEach(row => Object.assign(row, payload)); return Promise.resolve({ error: null }).then(resolve, reject); }
        const data = [...rows()].sort((a, b) => (descending ? -1 : 1) * (a.version_id - b.version_id));
        return Promise.resolve({ data, error: null }).then(resolve, reject);
      },
    };
    return query;
  };
  return { tables, from };
}

const ID = 'note-1';
const write = async (db, owner, content) => {
  const existing = db.tables.notes.find(n => n.note_id === ID);
  if (existing) existing.content = content; else db.tables.notes.push({ note_id: ID, owner_id: owner, title: 't', content });
  await db.from('notes_backup').insert({ note_id: ID, owner_id: owner, title: 't', content,
    content_sha256: (await import('node:crypto')).createHash('sha256').update(JSON.stringify(['t', content])).digest('hex') });
};
const restore = async (db, owner) => {
  const response = { code: 0, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await restoreNote(db, ID, owner, response);
  return { code: response.code, content: db.tables.notes.find(n => n.note_id === ID)?.content ?? null };
};

test('변조 뒤 복구는 직전 정상 수정본으로 돌아간다', async () => {
  const db = fakeDb();
  await write(db, 'B', 'v1'); await write(db, 'B', 'v2'); await write(db, 'B', 'HACK');
  assert.deepEqual(await restore(db, 'B'), { code: 200, content: 'v2' });
});

test('복구를 두 번 불러도 같은 결과다', async () => {
  const db = fakeDb();
  await write(db, 'B', 'v1'); await write(db, 'B', 'v2'); await write(db, 'B', 'HACK');
  await restore(db, 'B');
  assert.deepEqual(await restore(db, 'B'), { code: 200, content: 'v2' });
});

test('변조를 되돌린 뒤 삭제되면 변조본이 아니라 정상본으로 돌아간다', async () => {
  const db = fakeDb();
  await write(db, 'B', 'v1'); await write(db, 'B', 'v2'); await write(db, 'B', 'HACK');
  await restore(db, 'B');
  db.tables.notes = [];
  assert.deepEqual(await restore(db, 'B'), { code: 200, content: 'v2' });
});

test('복구 뒤 정상 수정과 다시 변조가 오면 새 정상본으로 돌아간다', async () => {
  const db = fakeDb();
  await write(db, 'B', 'v1'); await write(db, 'B', 'HACK');
  await restore(db, 'B');
  await write(db, 'B', 'v3'); await write(db, 'B', 'HACK2');
  assert.deepEqual(await restore(db, 'B'), { code: 200, content: 'v3' });
});

test('다른 사용자는 남의 메모를 복구하지 못한다', async () => {
  const db = fakeDb();
  await write(db, 'A', 'a1'); await write(db, 'A', 'HACK');
  assert.deepEqual(await restore(db, 'B'), { code: 404, content: 'HACK' });
});

test('사본 해시가 맞지 않으면 복구하지 않는다', async () => {
  const db = fakeDb();
  await write(db, 'B', 'v1'); await write(db, 'B', 'HACK');
  db.tables.notes_backup[0].content = 'tampered backup';
  assert.equal((await restore(db, 'B')).code, 409);
});
