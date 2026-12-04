import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { getSessionCookies, isAppOrigin, setSessionCookies } from '../src/session-cookies.mjs';

const config = JSON.parse(readFileSync(new URL('../aleph.config.json', import.meta.url), 'utf8'));

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (!['POST', 'DELETE'].includes(request.method)) {
    response.setHeader('Allow', 'POST, DELETE');
    return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
  }
  if (!isAppOrigin(request, config.publicAppUrl)) {
    return response.status(403).json({ error: 'ORIGIN_DENIED' });
  }

  const { access, refresh } = getSessionCookies(request);
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!key || url !== new URL(config.identityProvider.issuer).origin) {
    return response.status(503).json({ error: 'AUTH_UNAVAILABLE' });
  }

  try {
    const { auth } = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });

    if (request.method === 'DELETE') {
      const current = access || (refresh && (await auth.refreshSession({ refresh_token: refresh })).data.session?.access_token);
      if (current) await auth.admin.signOut(current, 'local');
      setSessionCookies(response);
      return response.status(204).end();
    }

    const { action, email, password } = request.body ?? {};
    let result;
    if (action === 'login') {
      if (typeof email !== 'string' || email.length > 254 || !email.trim()
          || typeof password !== 'string' || !password || password.length > 4096) {
        return response.status(400).json({ error: 'INVALID_LOGIN' });
      }
      result = await auth.signInWithPassword({ email: email.trim(), password });
    } else if (action === 'refresh') {
      if (!refresh) return response.status(401).json({ error: 'AUTH_REQUIRED' });
      result = await auth.refreshSession({ refresh_token: refresh });
    } else {
      return response.status(400).json({ error: 'INVALID_ACTION' });
    }

    if (result.error?.status === 429) return response.status(429).json({ error: 'RATE_LIMITED' });
    if (result.error?.status >= 500 || result.error?.name === 'AuthRetryableFetchError') {
      return response.status(503).json({ error: 'AUTH_UNAVAILABLE' });
    }
    if (result.error || !result.data.session) {
      if (action === 'refresh') setSessionCookies(response);
      return response.status(401).json({ error: 'INVALID_AUTH' });
    }

    setSessionCookies(response, result.data.session);
    return response.status(204).end();
  } catch {
    return response.status(503).json({ error: 'AUTH_UNAVAILABLE' });
  }
}
