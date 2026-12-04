import { randomUUID } from 'node:crypto';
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
    const allowed = item ? ['GET', 'PUT', 'DELETE'] : ['GET', 'POST'];
    if (!allowed.includes(request.method)) {
      response.setHeader('Allow', allowed.join(', '));
      return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
    }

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
      return response.status(201).json({ id });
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
