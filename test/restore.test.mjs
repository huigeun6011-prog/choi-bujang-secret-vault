import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { restoreNote } from '../src/restore.mjs';

// 메모리 안의 가짜 테이블로 10단계 복구를 재현합니다. 실제 DB나 비밀값은 쓰지 않습니다.
const hash = (title, content) => createHash('sha256').update(JSON.stringify([title, content])).digest('hex');
const B = 'owner-b';
const A = 'owner-a';
const TARGET = { noteId: 'note-b', ownerId: B, contentSha256: hash('B 메모', '원본') };

function fakeDb() {
  const tables = {
    notes: [
      { note_id: 'note-b', owner_id: B, title: 'B 메모', content: '원본' },
      { note_id: 'note-a', owner_id: A, title: 'A 메모', content: 'A 원본' },
    ],
    notes_backup: [{ version_id: 1, note_id: 'note-b', owner_id: B, title: 'B 메모', content: '원본',
      content_sha256: TARGET.contentSha256, kind: 'write' }],
  };
  const from = (name) => {
    const filters = {};
    let op = 'select', payload;
    const rows = () => tables[name].filter(row => Object.entries(filters).every(([k, v]) => row[k] === v));
    const query = {
      select: () => query, limit: () => query, order: () => query,
      eq: (k, v) => { filters[k] = v; return query; },
      update: (p) => { op = 'update'; payload = p; return query; },
      insert: (p) => { tables[name].push({ ...p }); return Promise.resolve({ error: null }); },
      maybeSingle: () => Promise.resolve({ data: rows()[0] ?? null, error: null }),
      then: (resolve, reject) => {
        if (op === 'update') rows().forEach(row => Object.assign(row, payload));
        return Promise.resolve({ error: null }).then(resolve, reject);
      },
    };
    return query;
  };
  return { tables, from };
}

async function restore(db, noteId, ownerId) {
  const response = { code: 0, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await restoreNote(db, noteId, ownerId, response, TARGET);
  return response;
}
const contentOf = (db, id) => db.tables.notes.find(n => n.note_id === id)?.content ?? null;

test('변조된 B 메모를 사본과 같은 ID·소유자·내용 해시로 되살린다', async () => {
  const db = fakeDb();
  db.tables.notes[0].content = '변조';
  const r = await restore(db, 'note-b', B);
  assert.equal(r.code, 200);
  assert.deepEqual([r.body.id, r.body.ownerId, r.body.contentSha256], [TARGET.noteId, TARGET.ownerId, TARGET.contentSha256]);
  assert.equal(contentOf(db, 'note-b'), '원본');
});

test('삭제된 B 메모를 다시 넣는다', async () => {
  const db = fakeDb();
  db.tables.notes = db.tables.notes.filter(n => n.note_id !== 'note-b');
  assert.equal((await restore(db, 'note-b', B)).code, 200);
  assert.equal(contentOf(db, 'note-b'), '원본');
});

test('다른 메모와 사본 기록은 건드리지 않는다', async () => {
  const db = fakeDb();
  db.tables.notes[0].content = '변조';
  await restore(db, 'note-b', B);
  assert.equal(contentOf(db, 'note-a'), 'A 원본');
  assert.equal(db.tables.notes_backup[0].content, '원본');
  assert.equal(db.tables.notes_backup.at(-1).kind, 'restore');
});

test('복원 대상이 아닌 메모나 다른 사용자는 거부한다', async () => {
  const db = fakeDb();
  assert.equal((await restore(db, 'note-a', A)).code, 404);
  assert.equal((await restore(db, 'note-b', A)).code, 404);
  assert.equal(contentOf(db, 'note-a'), 'A 원본');
});

test('사본이 없거나 사본 해시가 맞지 않으면 복원하지 않는다', async () => {
  const noCopy = fakeDb();
  noCopy.tables.notes_backup = [];
  assert.equal((await restore(noCopy, 'note-b', B)).code, 404);
  const badCopy = fakeDb();
  badCopy.tables.notes_backup[0].content = '오염된 사본';
  badCopy.tables.notes[0].content = '변조';
  assert.equal((await restore(badCopy, 'note-b', B)).code, 409);
  assert.equal(contentOf(badCopy, 'note-b'), '변조');
});
