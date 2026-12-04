import { createClient } from '@supabase/supabase-js';

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
  }

  const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
  if (!url || !key) {
    return response.status(503).json({ error: 'NOTES_UNAVAILABLE' });
  }

  try {
    const supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await supabase.from('notes')
      .select('title,content').order('id');
    if (error) return response.status(503).json({ error: 'NOTES_UNAVAILABLE' });
    return response.status(200).json({ notes: data });
  } catch {
    return response.status(503).json({ error: 'NOTES_UNAVAILABLE' });
  }
}
