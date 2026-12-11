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

// 10단계: 백업의 소유자가 요청자와 같고 내용 해시가 맞을 때만 그 한 건을 되살립니다. 다른 메모는 건드리지 않습니다.
async function restoreNote(db, noteId, ownerId, response) {
  const { data: backup, error } = await db.from('notes_backup')
    .select('note_id,owner_id,title,content,content_sha256')
    .eq('note_id', noteId).eq('owner_id', ownerId).maybeSingle();
  if (error) return response.status(503).json({ error: 'BACKUP_UNAVAILABLE' });
  if (!backup) return response.status(404).json({ error: 'BACKUP_NOT_FOUND' });
  if (contentHash(backup) !== backup.content_sha256) {
    return response.status(409).json({ error: 'BACKUP_HASH_MISMATCH' });
  }
  const notes = db.from('notes');
  const { data: current, error: readError } = await notes.select('owner_id').eq('note_id', noteId).maybeSingle();
  if (readError) return response.status(503).json({ error: 'NOTES_UNAVAILABLE' });
  if (current && current.owner_id !== ownerId) return response.status(409).json({ error: 'NOTE_CONFLICT' });
  const restored = { title: backup.title, content: backup.content };
  const { error: writeError } = current
    ? await notes.update(restored).eq('note_id', noteId).eq('owner_id', ownerId)
    : await notes.insert({ ...restored, note_id: noteId, owner_id: ownerId });
  if (writeError) return response.status(503).json({ error: 'NOTES_UNAVAILABLE' });
  return response.status(200).json({ id: noteId, restored: true, contentSha256: backup.content_sha256 });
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
      // 생성 시점의 내용을 덮어쓸 수 없는 사본으로 남깁니다. 사본 실패는 메모 생성을 되돌리지 않고 응답에 표시합니다.
      const { error: backupError } = await db.from('notes_backup').insert({
        note_id: id, owner_id: principal.userId, ...input, content_sha256: contentHash(input),
      });
      return response.status(201).json({ id, backedUp: !backupError });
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
    return response.status(200).json(data);
  } catch {
    return response.status(503).json({ error: 'NOTES_UNAVAILABLE' });
  }
}
