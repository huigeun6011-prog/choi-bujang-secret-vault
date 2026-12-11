import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { createLoginVerifier } from '../src/verify-login.mjs';
import { getSessionCookies, isAppOrigin } from '../src/session-cookies.mjs';

const config = JSON.parse(readFileSync(new URL('../aleph.config.json', import.meta.url), 'utf8'));
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const fields = 'id:note_id,title,body:content';
let services;

function getServices() {
  if (services) return services;
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!key || url !== new URL(config.identityProvider.issuer).origin) {
    throw new Error('notes configuration is invalid');
  }
  const db = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  services = { db, verify: createLoginVerifier({ config, supabaseSecretKey: key }) };
  return services;
}

// 사본 검증용 내용 해시입니다. 메모 ID와 소유자는 따로 대조합니다.
const contentHash = ({ title, content }) => createHash('sha256')
  .update(JSON.stringify([title, content])).digest('hex');

// 생성·수정·복구 때마다 내용을 덮어쓸 수 없는 새 기록으로 쌓습니다. 사본 실패는 원래 요청을 되돌리지 않고 결과로만 알립니다.
async function saveVersion(db, noteId, ownerId, input, kind = 'write') {
  const { error } = await db.from('notes_backup').insert({
    note_id: noteId, owner_id: ownerId, title: input.title, content: input.content,
    content_sha256: contentHash(input), kind,
  });
  return !error;
}

// 기록을 오래된 순으로 읽어 유효한 버전만 남깁니다. 복구 기록을 만나면 그 내용까지 되감아 그 뒤의 변조 버전을 버립니다.
function validHistory(rows) {
  const history = [];
  for (const row of rows) {
    if (row.kind !== 'restore') { history.push(row); continue; }
    while (history.length && history.at(-1).content_sha256 !== row.content_sha256) history.pop();
    if (!history.length) history.push(row);
  }
  return history;
}

// 10단계: 요청자 소유의 사본 기록만 봅니다. 현재 내용과 같은 유효 버전의 바로 앞 버전(삭제됐거나 사본에 없는 내용이면
// 가장 최근 유효 버전)을 해시로 검증한 뒤 그 한 건만 되살립니다. 다른 메모는 건드리지 않습니다.
export async function restoreNote(db, noteId, ownerId, response) {
  const { data: newest, error } = await db.from('notes_backup')
    .select('version_id,kind,title,content,content_sha256')
    .eq('note_id', noteId).eq('owner_id', ownerId)
    .order('version_id', { ascending: false }).limit(200);
  if (error) return response.status(503).json({ error: 'BACKUP_UNAVAILABLE' });
  if (!newest?.length) return response.status(404).json({ error: 'BACKUP_NOT_FOUND' });
  const rows = [...newest].reverse();
  const history = validHistory(rows);
  const notes = db.from('notes');
  const { data: current, error: readError } = await notes.select('owner_id,title,content')
    .eq('note_id', noteId).maybeSingle();
  if (readError) return response.status(503).json({ error: 'NOTES_UNAVAILABLE' });
  if (current && current.owner_id !== ownerId) return response.status(409).json({ error: 'NOTE_CONFLICT' });
  let target = history.at(-1);
  if (current) {
    const currentHash = contentHash(current);
    const last = rows.at(-1);
    // 방금 복구한 내용 그대로면 다시 부르더라도 아무것도 바꾸지 않습니다.
    if (last.kind === 'restore' && last.content_sha256 === currentHash) {
      return response.status(200).json({ id: noteId, restored: false, contentSha256: currentHash });
    }
    const match = history.findLastIndex(version => version.content_sha256 === currentHash);
    target = match === -1 ? history.at(-1) : history[match - 1];
  }
  if (!target) {
    return response.status(200).json({ id: noteId, restored: false, contentSha256: contentHash(current) });
  }
  if (contentHash(target) !== target.content_sha256) {
    return response.status(409).json({ error: 'BACKUP_HASH_MISMATCH' });
  }
  const restored = { title: target.title, content: target.content };
  const { error: writeError } = current
    ? await notes.update(restored).eq('note_id', noteId).eq('owner_id', ownerId)
    : await notes.insert({ ...restored, note_id: noteId, owner_id: ownerId });
  if (writeError) return response.status(503).json({ error: 'NOTES_UNAVAILABLE' });
  await saveVersion(db, noteId, ownerId, restored, 'restore');
  return response.status(200).json({ id: noteId, restored: true, contentSha256: target.content_sha256 });
}

function noteInput(body) {
  if (typeof body?.title !== 'string' || typeof body.body !== 'string'
      || Object.hasOwn(body, 'owner_id')) return null;
  const title = body.title.trim();
  const content = body.body.trim();
  if (!title || title.length > 120 || !content || content.length > 5000) return null;
  return { title, content };
}

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  const bearer = request.headers?.authorization;
  const { access } = getSessionCookies(request);
  const auth = bearer || (access && `Bearer ${access}`);
  if (!auth) return response.status(401).json({ error: 'AUTH_REQUIRED' });
  if (!bearer && request.method !== 'GET' && !isAppOrigin(request, config.publicAppUrl)) {
    return response.status(403).json({ error: 'ORIGIN_DENIED' });
  }

  try {
    const { db, verify } = getServices();
    const principal = await verify(auth);
    if (!principal) return response.status(401).json({ error: 'INVALID_AUTH' });

    const noteId = request.query?.noteId;
    const item = noteId !== undefined;
    if (item && (typeof noteId !== 'string' || !uuid.test(noteId))) {
      return response.status(400).json({ error: 'INVALID_NOTE_ID' });
    }
    // vercel.json이 POST /api/notes/:id/restore를 restore=1로 넘깁니다.
    const restore = request.query?.restore !== undefined;
    if (restore && (!item || request.query.restore !== '1')) {
      return response.status(404).json({ error: 'NOT_FOUND' });
    }
    const allowed = restore ? ['POST'] : item ? ['GET', 'PUT', 'DELETE'] : ['GET', 'POST'];
    if (!allowed.includes(request.method)) {
      response.setHeader('Allow', allowed.join(', '));
      return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
    }
    if (restore) return await restoreNote(db, noteId, principal.userId, response);

    const notes = db.from('notes');
    if (request.method === 'POST') {
      const input = noteInput(request.body);
      const id = request.body?.id === undefined ? randomUUID() : request.body.id;
      if (!input || typeof id !== 'string' || !uuid.test(id)) {
        return response.status(400).json({ error: 'INVALID_NOTE' });
      }
      const { error } = await notes.insert({ ...input, note_id: id, owner_id: principal.userId });
      if (error?.code === '23505') return response.status(409).json({ error: 'NOTE_CONFLICT' });
      if (error) return response.status(503).json({ error: 'NOTES_UNAVAILABLE' });
      return response.status(201).json({ id, backedUp: await saveVersion(db, id, principal.userId, input) });
    }

    if (!item) {
      const { data, error } = await notes.select(fields).eq('owner_id', principal.userId).order('id');
      if (error) return response.status(503).json({ error: 'NOTES_UNAVAILABLE' });
      return response.status(200).json(data);
    }

    let query;
    if (request.method === 'GET') {
      query = notes.select(fields);
    } else if (request.method === 'PUT') {
      const input = noteInput(request.body);
      if (!input) return response.status(400).json({ error: 'INVALID_NOTE' });
      query = notes.update(input).select(fields);
    } else {
      query = notes.delete().select('id:note_id');
    }

    const { data, error } = await query.eq('note_id', noteId).eq('owner_id', principal.userId).maybeSingle();
    if (error) return response.status(503).json({ error: 'NOTES_UNAVAILABLE' });
    if (!data) return response.status(404).json({ error: 'NOTE_NOT_FOUND' });
    if (request.method === 'DELETE') return response.status(204).end();
    if (request.method === 'PUT') await saveVersion(db, noteId, principal.userId, { title: data.title, content: data.body });
    return response.status(200).json(data);
  } catch {
    return response.status(503).json({ error: 'NOTES_UNAVAILABLE' });
  }
}
