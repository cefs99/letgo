import 'server-only'
import { createClient } from '@supabase/supabase-js'

// Verify Supabase Auth identity from Authorization header (Bearer <access_token>).
// Returns { userId, error } — never trusts client-provided session id.
export async function getVerifiedUserId(req) {
  const authHeader = req.headers.get('authorization') || req.headers.get('Authorization') || ''
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null
  if (!token) return { userId: null, error: 'missing Authorization' }
  // Use anon client to validate the user JWT (service role would bypass auth checks)
  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { global: { fetch: (url, opts) => fetch(url, { ...opts, cache: 'no-store', next: { revalidate: 0 } }) } },
  )
  try {
    const { data: { user }, error } = await client.auth.getUser(token)
    if (error || !user?.id) return { userId: null, error: error?.message || 'invalid token' }
    return { userId: user.id, error: null }
  } catch (e) {
    return { userId: null, error: e.message }
  }
}
