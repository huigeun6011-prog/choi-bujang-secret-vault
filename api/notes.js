import { createClient } from '@supabase/supabase-js';

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
  }

  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!url || !key) {
    console.error('notes configuration missing', { urlConfigured: Boolean(url), keyConfigured: Boolean(key) });
    return response.status(503).json({ error: 'NOTES_UNAVAILABLE' });
  }
  if (!key.startsWith('sb_secret_') && !key.startsWith('eyJ')) {
    console.error('notes server credential format is invalid');
    return response.status(503).json({ error: 'NOTES_UNAVAILABLE' });
  }

  try {
    const supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error, status } = await supabase.from('notes')
      .select('title,content').order('id');
    if (error) {
      console.error('notes database read failed', { status });
      return response.status(503).json({ error: 'NOTES_UNAVAILABLE' });
    }
    return response.status(200).json({ notes: data });
  } catch {
    console.error('notes database client initialization failed');
    return response.status(503).json({ error: 'NOTES_UNAVAILABLE' });
  }
}
