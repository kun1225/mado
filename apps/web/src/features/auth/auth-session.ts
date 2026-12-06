import type { QueryClient } from '@tanstack/react-query';
import { redirect } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import {
  getRequestHeader,
  setResponseHeader,
} from '@tanstack/react-start/server';
import { z } from 'zod';

import { isFlagOn } from '#/features/flags/flags';
import {
  getStorageAccount,
  setStorageAccount,
} from '#/features/storage/storage-account';

import { AUTH_USER_PLANS } from './auth.type';

export const authSessionQueryKey = ['auth-session'] as const;

// Guests are not sent to sign-in, because they use this device's local data.
// The session is cached for the page's life: opening settings is a navigation, and
// asking the API each time froze the panel. Sign-in and sign-out reload the page,
// and SignedInGuard catches a switch made in another tab.
export async function loadPageSession(
  returnTo: string,
  queryClient: QueryClient,
) {
  const user = await queryClient.query({
    queryKey: authSessionQueryKey,
    queryFn: () => getAuthSession(),
    // 'static' also ignores invalidateQueries, so a sync refresh never asks the API again.
    staleTime: 'static',
    // No component observes this query, so the default would drop it after five minutes.
    gcTime: Infinity,
  });

  if (typeof window !== 'undefined') {
    const previousAccount = getStorageAccount();
    if (previousAccount && previousAccount !== user?.id) {
      // Reload so unsaved local writes cannot leak into another account.
      throw redirect({ href: safeReturnTo(returnTo), reloadDocument: true });
    }

    if (user) setStorageAccount(user.id);
  }

  return { authUser: user };
}

// *** getAuthSession ***
const getAuthSession = createServerFn({ method: 'GET' }).handler(async () => {
  setResponseHeader('Cache-Control', 'private, no-store');

  if (shouldSkipSessionCheck()) return null;

  const origin = process.env.API_ORIGIN ?? 'http://localhost:4000';
  const response = await fetch(
    `${origin}/api/auth/get-session?disableRefresh=true`,
    {
      headers: { cookie: getRequestHeader('cookie') ?? '' },
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (!response.ok)
    throw new Error('Could not check your session. Please try again.');
  const session: unknown = await response.json();
  if (session === null) return null;
  return z.object({ user: authUserSchema }).parse(session).user;
});

// *** shouldSkipSessionCheck ***
// Development runs as a guest so it works without the auth API. With every
// sign-in method off no one can have a session, so the app works without it too.
function shouldSkipSessionCheck() {
  return isDevAuthBypass() || !isSignInOn();
}

// *** isSignInOn ***
export function isSignInOn() {
  return isFlagOn('authGoogle') || isFlagOn('authEmailPassword');
}

// *** isDevAuthBypass ***
function isDevAuthBypass() {
  return (
    import.meta.env.DEV === true &&
    import.meta.env.VITE_DEV_AUTH_BYPASS !== 'false'
  );
}

// *** authUserSchema ***
const authUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  image: z.string().nullish(),
  // An older API sends no plan. Free is the safe guess: it keeps sync off.
  plan: z.enum(AUTH_USER_PLANS).catch('free'),
});

// *** safeReturnTo ***
export function safeReturnTo(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.includes('\\') ||
    [...value].some((character) => character.charCodeAt(0) <= 32)
  )
    return '/library';
  const url = new URL(value, 'https://mado.invalid');
  if (!/^\/(library|collection)(\/|$)/.test(url.pathname)) return '/library';
  return `${url.pathname}${url.search}${url.hash}`;
}

export { isDevAuthBypass, shouldSkipSessionCheck };
