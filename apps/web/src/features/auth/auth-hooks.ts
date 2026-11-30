import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';

import type { AuthGoogleSignInState, AuthUser } from './auth.type';
import { renameAccount, signInWithGoogle } from './auth-actions';
import { authClient } from './auth-client';
import { authSessionQueryKey } from './auth-session';

const SIGN_OUT_ERROR = 'Could not sign out. Please try again.';
const CONNECT_ERROR = 'Could not connect. Please try again.';

// Signing out lands on the guest library, because guest data stays on this device.
export function useSignOut() {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  // *** signOut ***
  async function signOut() {
    if (pending) return;
    setPending(true);
    setError('');
    try {
      const result = await authClient.signOut();
      if (result.error) throw new Error(SIGN_OUT_ERROR);
      await queryClient.cancelQueries();
      queryClient.clear();
      window.location.replace('/library');
    } catch {
      setError(SIGN_OUT_ERROR);
      setPending(false);
    }
  }

  return { signOut, pending, error };
}

// A full-page redirect, so the next page load picks the right account storage.
export function useGoogleSignIn(): AuthGoogleSignInState {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  // A ref, because two fast clicks both run before the pending state renders.
  const starting = useRef(false);

  // Back can restore this page from the cache with the button still busy.
  useEffect(() => {
    function handlePageShow(event: PageTransitionEvent) {
      if (!event.persisted) return;
      starting.current = false;
      setPending(false);
    }
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, []);

  // *** start ***
  async function start(returnTo: string) {
    if (starting.current) return;
    starting.current = true;
    setPending(true);
    setError('');
    try {
      const result = await signInWithGoogle(returnTo);
      // Stay busy until the browser leaves for Google.
      if (!result.error) return;
      setError(result.error);
    } catch {
      setError(CONNECT_ERROR);
    }
    starting.current = false;
    setPending(false);
  }

  return { start, pending, error };
}

// The page reads the user from the cached session, so a new name goes there and the route reads it again.
export function useRenameAccount() {
  const queryClient = useQueryClient();
  const router = useRouter();
  return useMutation({
    // The default pauses offline and saves later without a word; an error is clearer.
    networkMode: 'always',
    mutationFn: renameAccount,
    onSuccess: async (name) => {
      queryClient.setQueryData<AuthUser | null>(authSessionQueryKey, (user) =>
        user ? { ...user, name } : user,
      );
      await router.invalidate();
    },
  });
}
