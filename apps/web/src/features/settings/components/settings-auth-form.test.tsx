import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SettingsSearch } from '#/features/settings/settings.type';

import { SettingsAccountTab } from './settings-account-tab';

// The better-auth client is the network edge: it posts to the API and then
// sends the browser to Google, which jsdom cannot follow.
const { socialSignIn } = vi.hoisted(() => ({ socialSignIn: vi.fn() }));
vi.mock('#/features/auth/auth-client', () => ({
  authClient: { signIn: { social: socialSignIn } },
}));

beforeEach(() => {
  socialSignIn.mockReset();
  vi.stubEnv('VITE_FLAG_AUTH_EMAIL_PASSWORD', 'false');
  window.history.replaceState(null, '', '/library');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('settings.spec.md: Account, guest', () => {
  it('shows a note that saves stay on this device, then Sign in and Continue with Google with the Google mark', () => {
    renderGuestTab();

    expect(
      screen.getByText(
        'You are using Mado as a guest. Your saves only stay on this device.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Sign in' }),
    ).toBeInTheDocument();
    const google = screen.getByRole('button', {
      name: 'Continue with Google',
    });
    expect(google.querySelector('svg')).toBeInTheDocument();
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
  });

  it('shows errors from Google under the button', async () => {
    socialSignIn.mockResolvedValue({ error: { status: 500 } });
    const user = userEvent.setup();
    renderGuestTab();

    await user.click(googleButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not sign in with Google. Please try again.',
    );
  });
});

describe('auth.spec.md: Google sign-in', () => {
  it('starts Google sign-in and comes back to the same page without the settings params', async () => {
    socialSignIn.mockReturnValue(new Promise(() => {}));
    window.history.replaceState(
      null,
      '',
      '/collection/c1?settings=account&source=s1',
    );
    const user = userEvent.setup();
    renderGuestTab();

    await user.click(googleButton());

    expect(socialSignIn).toHaveBeenCalledWith({
      provider: 'google',
      callbackURL: `${window.location.origin}/collection/c1?source=s1`,
      errorCallbackURL: `${window.location.origin}/collection/c1?source=s1&settings=account`,
    });
  });

  it('comes back to /library when the page is not a safe library or collection path', async () => {
    socialSignIn.mockReturnValue(new Promise(() => {}));
    window.history.replaceState(null, '', '/privacy?settings=account');
    const user = userEvent.setup();
    renderGuestTab();

    await user.click(googleButton());

    expect(socialSignIn).toHaveBeenCalledWith(
      expect.objectContaining({
        callbackURL: `${window.location.origin}/library`,
      }),
    );
  });

  it('says "Connecting…" and ignores more clicks until the browser leaves', async () => {
    socialSignIn.mockResolvedValue({ data: { url: 'https://google' } });
    const user = userEvent.setup();
    renderGuestTab();

    await user.click(googleButton());
    const connecting = await screen.findByRole('button', {
      name: 'Connecting…',
    });
    await user.click(connecting);

    expect(connecting).toBeDisabled();
    expect(socialSignIn).toHaveBeenCalledTimes(1);
  });

  it('works again when Back restores the page', async () => {
    socialSignIn.mockResolvedValue({ data: { url: 'https://google' } });
    const user = userEvent.setup();
    renderGuestTab();

    await user.click(googleButton());
    await screen.findByRole('button', { name: 'Connecting…' });
    act(() => {
      window.dispatchEvent(
        new PageTransitionEvent('pageshow', { persisted: true }),
      );
    });
    await user.click(googleButton());

    expect(socialSignIn).toHaveBeenCalledTimes(2);
  });

  it.each([
    {
      code: 'access_denied',
      text: 'Google sign-in was canceled. Please try again.',
    },
    {
      code: 'account_not_linked',
      text: 'This email already has an unfinished Mado account. Contact support.',
    },
    {
      code: 'something_else',
      text: 'Could not sign in with Google. Please try again.',
    },
  ])(
    'reopens the panel with fixed copy for the $code error, never the raw provider text',
    ({ code, text }) => {
      renderGuestTab({ error: code });

      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent(text);
      expect(alert).not.toHaveTextContent(code);
    },
  );

  it('shows "Too many tries. Please wait a minute." on a 429 reply', async () => {
    socialSignIn.mockResolvedValue({ error: { status: 429 } });
    const user = userEvent.setup();
    renderGuestTab();

    await user.click(googleButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many tries. Please wait a minute.',
    );
    expect(googleButton()).toBeEnabled();
  });
});

// *** renderGuestTab ***
function renderGuestTab(search: Partial<SettingsSearch> = {}) {
  return render(
    <SettingsAccountTab
      authUser={null}
      search={{
        tab: 'account',
        authMode: 'sign-in',
        verified: false,
        ...search,
      }}
      onAuthModeChange={() => {}}
    />,
  );
}

// *** googleButton ***
function googleButton() {
  return screen.getByRole('button', { name: 'Continue with Google' });
}
