'use client';

import { createClient } from './client';

// Ensure an anonymous Supabase session exists. Returns the user id, which is
// the V0 session/owner id used for items.owner_session_id and claims.claimer_session_id.
// Persists across reloads via the @supabase/ssr cookie storage.
export async function ensureAnonSession() {
  const supabase = createClient();

  const {
    data: { session },
    error: getError,
  } = await supabase.auth.getSession();

  if (getError) {
    throw getError;
  }

  if (session?.user?.id) {
    return { userId: session.user.id, session };
  }

  const { data, error } = await supabase.auth.signInAnonymously();

  if (error) {
    throw error;
  }

  const userId = data?.user?.id;
  if (!userId) {
    throw new Error('Anonymous sign-in succeeded but no user was returned');
  }

  return { userId, session: data.session };
}

export function isAnonymousDisabledError(error) {
  if (!error) return false;
  const message = `${error.code ?? ''} ${error.message ?? ''}`.toLowerCase();
  return (
    message.includes('anonymous') &&
    (message.includes('not enabled') ||
      message.includes('disabled') ||
      message.includes('not allowed'))
  );
}

export const ANONYMOUS_DISABLED_STEPS = [
  'Supabase Dashboard → your project → Authentication → Providers',
  'Find “Anonymous Providers / Anonymous Sign-Ins” and toggle Enable ON',
  'Save. Alternative UI: Authentication → Settings → Providers → Anonymous → Enable.',
].join('\n');
