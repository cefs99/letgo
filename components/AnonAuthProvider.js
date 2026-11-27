'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { createClient } from '../lib/supabase/client';
import {
  ensureAnonSession,
  isAnonymousDisabledError,
  ANONYMOUS_DISABLED_STEPS,
} from '../lib/supabase/session';

const SessionContext = createContext(null);

export function useSessionId() {
  const ctx = useContext(SessionContext);
  return ctx?.userId ?? null;
}

export function AnonAuthProvider({ children }) {
  const [userId, setUserId] = useState(null);
  const [status, setStatus] = useState('loading');
  const [disabled, setDisabled] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      // Expose for debugging / verification: window.__LETGO_SESSION_ID__ and localStorage key
      try {
        const supabase = createClient();

        const {
          data: { session: existing },
        } = await supabase.auth.getSession();
        if (existing?.user?.id) {
          if (cancelled) return;
          setUserId(existing.user.id);
          setStatus('signed-in');
          try {
            window.__LETGO_SESSION_ID__ = existing.user.id;
            localStorage.setItem('letgo.sessionId', existing.user.id);
          } catch {}
          return;
        }

        const { userId: newUserId } = await ensureAnonSession();
        if (cancelled || !newUserId) return;
        setUserId(newUserId);
        setStatus('signed-in');
        try {
          window.__LETGO_SESSION_ID__ = newUserId;
          localStorage.setItem('letgo.sessionId', newUserId);
        } catch {}
      } catch (err) {
        if (cancelled) return;
        if (isAnonymousDisabledError(err)) {
          setDisabled(true);
          setStatus('disabled');
          setErrorMessage(
            'Anonymous sign-ins are not enabled for this Supabase project.\n' +
              ANONYMOUS_DISABLED_STEPS,
          );
        } else {
          setStatus('error');
          setErrorMessage(err?.message ?? String(err));
        }
      }
    }

    init();

    // Keep session id in sync if auth state changes elsewhere
    const supabase = createClient();
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (cancelled) return;
      const id = session?.user?.id ?? null;
      if (id) {
        setUserId(id);
        setStatus('signed-in');
        try {
          window.__LETGO_SESSION_ID__ = id;
          localStorage.setItem('letgo.sessionId', id);
        } catch {}
      }
    });

    return () => {
      cancelled = true;
      listener.subscription.unsubscribe();
    };
  }, []);

  const value = { userId, status, disabled, errorMessage };

  return (
    <SessionContext.Provider value={value}>
      {disabled ? (
        <main style={{ padding: 24, maxWidth: 640, fontFamily: 'system-ui' }}>
          <h1>Enable anonymous sign-ins to use LetGo</h1>
          <pre style={{ whiteSpace: 'pre-wrap', background: '#f5f5f5', padding: 16, borderRadius: 8 }}>{ANONYMOUS_DISABLED_STEPS}</pre>
          <p>
            Steps: {ANONYMOUS_DISABLED_STEPS}
          </p>
          {errorMessage && <p>{errorMessage}</p>}
          {children}
        </main>
      ) : (
        children
      )}
      {/* Hidden marker for verification — not a login UI. Two private windows → two ids. */}
      <span
        data-testid="letgo-session-id"
        data-session-id={userId ?? ''}
        hidden
        aria-hidden
      />
    </SessionContext.Provider>
  );
}
