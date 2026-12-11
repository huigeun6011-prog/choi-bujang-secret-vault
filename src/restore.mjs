import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// 10단계 복구 함수입니다. api/notes.js에서 분리해, 제출 묶음의 복구 연습이 로그인 검증기(node:net·jose) 없이 이 파일만 불러오게 했습니다.
const config = JSON.parse(readFileSync(new URL('../aleph.config.json', import.meta.url), 'utf8'));

// 사본 검증용 내용 해시입니다. 메모 ID와 소유자는 따로 대조합니다.
const contentHash = ({ title, content }) => createHash('sha256')
  .update(JSON.stringify([title, content])).digest('hex');

// 생성·수정·복구 때마다 내용을 덮어쓸 수 없는 새 기록으로 쌓습니다. 사본 실패는 원래 요청을 되돌리지 않고 결과로만 알립니다.
export async function saveVersion(db, noteId, ownerId, input, kind = 'write') {
  const { error } = await db.from('notes_backup').insert({
    note_id: noteId, owner_id: ownerId, title: input.title, content: input.content,
    content_sha256: contentHash(input), kind,
  });
  return !error;
}

// 10단계 과제 조건: README와 aleph.config.json의 restoreTarget에 적은 시험 계정 B의 메모 한 건만 복원합니다.
// 사전에 검증해 둔 사본에서 ID·소유자·내용 해시 세 값이 모두 맞는 행만 쓰며, 다른 메모와 사본 기록은 건드리지 않습니다.
// shortcut: 복원 대상이 설정에 고정된 한 건뿐입니다. 실제 서비스라면 사용자별·버전별 복원이 필요합니다.
export async function restoreNote(db, noteId, ownerId, response, target = config.restoreTarget) {
  if (!target || noteId !== target.noteId || ownerId !== target.ownerId) {
    return response.status(404).json({ error: 'RESTORE_TARGET_ONLY' });
  }
  const { data: copy, error } = await db.from('notes_backup')
    .select('version_id,note_id,owner_id,title,content,content_sha256')
    .eq('note_id', target.noteId).eq('owner_id', target.ownerId).eq('content_sha256', target.contentSha256)
    .order('version_id', { ascending: true }).limit(1).maybeSingle();
  if (error) return response.status(503).json({ error: 'BACKUP_UNAVAILABLE' });
  if (!copy) return response.status(404).json({ error: 'BACKUP_NOT_FOUND' });
  if (copy.note_id !== target.noteId || copy.owner_id !== target.ownerId
      || contentHash(copy) !== target.contentSha256) {
    return response.status(409).json({ error: 'BACKUP_HASH_MISMATCH' });
  }
  const notes = db.from('notes');
  const { data: current, error: readError } = await notes.select('owner_id').eq('note_id', noteId).maybeSingle();
  if (readError) return response.status(503).json({ error: 'NOTES_UNAVAILABLE' });
  if (current && current.owner_id !== ownerId) return response.status(409).json({ error: 'NOTE_CONFLICT' });
  const restored = { title: copy.title, content: copy.content };
  const { error: writeError } = current
    ? await notes.update(restored).eq('note_id', noteId).eq('owner_id', ownerId)
    : await notes.insert({ ...restored, note_id: noteId, owner_id: ownerId });
  if (writeError) return response.status(503).json({ error: 'NOTES_UNAVAILABLE' });
  await saveVersion(db, noteId, ownerId, restored, 'restore');
  return response.status(200).json({
    id: noteId, ownerId, contentSha256: copy.content_sha256, restored: true,
  });
}

