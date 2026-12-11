import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { createLoginVerifier } from '../src/verify-login.mjs';
import { getSessionCookies, isAppOrigin } from '../src/session-cookies.mjs';
import { bodyTextOf, deviceGate, notesPath } from '../src/device.mjs';
import { deviceHandler } from '../src/device-api.mjs';
import { opsSummary } from '../src/ops.mjs';
import { restoreNote, saveVersion } from '../src/restore.mjs';

const config = JSON.parse(readFileSync(new URL('../aleph.config.json', import.meta.url), 'utf8'));
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const fields = 'id:note_id,title,body:content';
let services;

export function getServices() {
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

export { restoreNote };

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
  // vercel.json이 /api/device를 device=1로 넘깁니다. 시작 틀의 서버 함수 목록을 늘리지 않으려고 같은 함수에서 처리합니다.
  if (request.query?.device !== undefined) return deviceHandler(request, response, getServices);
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

    // 12단계: vercel.json이 /api/ops를 ops=1로 넘깁니다. 메모와 같은 기기 서명 관문을 거칩니다.
    if (request.query?.ops !== undefined) {
      if (request.method !== 'GET') {
        response.setHeader('Allow', 'GET');
        return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
      }
      const opsError = await deviceGate(db, request.headers, principal.userId, { method: 'GET', path: '/api/ops', bodyText: '' });
      if (opsError) return response.status(403).json({ error: opsError });
      return response.status(200).json({
        checkedAt: new Date().toISOString(), requestId: request.headers['x-vercel-id'] ?? null,
        ...await opsSummary(db, principal.userId, config.restoreTarget),
      });
    }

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
    // 11단계: 승인된 기기가 이 요청 그대로(방법·경로·본문)에 서명했을 때만 자료에 닿습니다.
    const deviceError = await deviceGate(db, request.headers, principal.userId, {
      method: request.method, path: notesPath(noteId, restore), bodyText: bodyTextOf(request.body),
    });
    if (deviceError) return response.status(403).json({ error: deviceError });
    if (restore) return await restoreNote(db, noteId, principal.userId, response, config.restoreTarget);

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
