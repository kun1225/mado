import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AuthUser } from '#/features/auth/auth.type';
import {
  openGuestDatabase,
  STORES,
  toCompletion,
} from '#/features/storage/database';
import { setStorageAccount } from '#/features/storage/storage-account';

import { SettingsDialog } from './settings-dialog';

// The better-auth client is the network edge for sign-out and renaming.
const { updateUser } = vi.hoisted(() => ({ updateUser: vi.fn() }));
vi.mock('#/features/auth/auth-client', () => ({
  authClient: { updateUser, signOut: vi.fn(), signIn: { social: vi.fn() } },
}));

const TAB_NAMES = [
  'General',
  'Account',
  'Tags',
  'Data',
  'Shortcuts',
  'Feedback',
];

let account = 0;

beforeEach(() => {
  account += 1;
  setStorageAccount(`settings-dialog-${account}`);
  updateUser.mockReset();
  vi.stubEnv('VITE_FLAG_AUTH_GOOGLE', 'true');
  vi.stubEnv('VITE_FLAG_AUTH_EMAIL_PASSWORD', 'false');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('settings.spec.md: the dialog', () => {
  it('lists General, Account, Tags, Data, Shortcuts and Feedback in the sidebar', async () => {
    await renderSettings('/library?settings=general');

    expect(tabNames()).toEqual(TAB_NAMES);
  });

  it('names the open tab in the header', async () => {
    const user = userEvent.setup();
    await renderSettings('/library?settings=general');

    await user.click(sidebarTab('Data'));

    expect(
      await screen.findByRole('heading', { name: 'Data' }),
    ).toBeInTheDocument();
    expect(sidebarTab('Data')).toHaveAttribute('aria-current', 'page');
  });

  it('replaces the URL when switching tabs, so Back closes the panel', async () => {
    const user = userEvent.setup();
    const { router } = await renderSettings('/library');
    await router.navigate({ to: '/library', search: { settings: 'general' } });
    await screen.findByRole('dialog');

    await user.click(sidebarTab('Data'));
    await user.click(sidebarTab('Feedback'));
    expect(router.state.location.search).toEqual({ settings: 'feedback' });
    router.history.back();

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(router.state.location.search).toEqual({});
  });

  it('shows Sign in for a guest, which opens Account from any tab and moves focus to the Google button', async () => {
    const user = userEvent.setup();
    const { router } = await renderSettings('/library?settings=data');

    expect(
      screen.queryByRole('button', { name: 'Sign out' }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(router.state.location.search).toEqual({ settings: 'account' });
    const google = await screen.findByRole('button', {
      name: 'Continue with Google',
    });
    await waitFor(() => expect(google).toHaveFocus());
  });

  it('shows Sign out for a signed-in user', async () => {
    await renderSettings('/library?settings=general', buildUser());

    expect(screen.getByRole('button', { name: 'Sign out' })).toBeEnabled();
    expect(
      screen.queryByRole('button', { name: 'Sign in' }),
    ).not.toBeInTheDocument();
  });

  it('hides the Account tab and Sign in from a guest when every sign-in flag is off, and opens General for ?settings=account', async () => {
    vi.stubEnv('VITE_FLAG_AUTH_GOOGLE', 'false');
    await renderSettings('/library?settings=account');

    expect(tabNames()).toEqual(TAB_NAMES.filter((tab) => tab !== 'Account'));
    expect(
      screen.queryByRole('button', { name: 'Sign in' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'General' }),
    ).toBeInTheDocument();
  });

  it('still shows Account and Sign out to a signed-in user when every sign-in flag is off', async () => {
    vi.stubEnv('VITE_FLAG_AUTH_GOOGLE', 'false');
    await renderSettings('/library?settings=account', buildUser());

    expect(tabNames()).toEqual(TAB_NAMES);
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeEnabled();
    expect(
      screen.getByRole('heading', { name: 'Account' }),
    ).toBeInTheDocument();
  });

  it.each([
    { how: 'Esc', close: (user: UserEvent) => user.keyboard('{Escape}') },
    {
      how: 'the close button',
      close: (user: UserEvent) =>
        user.click(screen.getByRole('button', { name: 'Close settings' })),
    },
  ])(
    'closes with $how and drops every settings param but keeps the rest',
    async ({ close }) => {
      const user = userEvent.setup();
      const { router } = await renderSettings(
        '/library?source=s1&settings=account&auth=sign-up&error=access_denied&error_description=raw',
      );

      await close(user);

      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
      );
      expect(router.state.location.search).toEqual({ source: 's1' });
    },
  );

  it('opens the Shortcuts tab when ? is pressed anywhere in the app', async () => {
    const user = userEvent.setup();
    const { router } = await renderSettings('/library');

    await user.keyboard('?');

    expect(
      await screen.findByRole('heading', { name: 'Shortcuts' }),
    ).toBeInTheDocument();
    expect(router.state.location.search).toEqual({ settings: 'shortcuts' });
  });
});

describe('settings.spec.md: Account, signed in', () => {
  it('shows the picture, a name field and the email', async () => {
    await renderSettings(
      '/library?settings=account',
      buildUser({ image: 'https://example.com/me.png' }),
    );
    const dialog = screen.getByRole('dialog');

    expect(within(dialog).getByRole('img')).toHaveAttribute(
      'src',
      'https://example.com/me.png',
    );
    expect(within(dialog).getByLabelText('Name')).toHaveValue('Kun');
    expect(within(dialog).getByText('kun@example.com')).toBeInTheDocument();
  });

  it('shows Save after an edit, saves on Enter and says "Name saved."', async () => {
    updateUser.mockResolvedValue({ data: { status: true } });
    const user = userEvent.setup();
    await renderSettings('/library?settings=account', buildUser());
    const name = screen.getByLabelText('Name');

    expect(
      screen.queryByRole('button', { name: 'Save' }),
    ).not.toBeInTheDocument();
    await user.clear(name);
    await user.type(name, 'Kun Lin');
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
    await user.keyboard('{Enter}');

    expect(await screen.findByRole('status')).toHaveTextContent('Name saved.');
    expect(updateUser).toHaveBeenCalledWith({ name: 'Kun Lin' });
  });

  it('shows errors under the name field', async () => {
    updateUser.mockResolvedValue({ error: { status: 500 } });
    const user = userEvent.setup();
    await renderSettings('/library?settings=account', buildUser());

    await user.type(screen.getByLabelText('Name'), '!');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not save your name. Please try again.',
    );
  });
});

describe('settings.spec.md: Account, Guest library', () => {
  it('shows the copy button to a signed-in user, never to a guest', async () => {
    await saveAsGuest();
    const { unmount } = await renderSettings('/library?settings=account');
    await screen.findByRole('button', { name: 'Continue with Google' });
    expect(
      screen.queryByRole('heading', { name: 'Guest library' }),
    ).not.toBeInTheDocument();
    unmount();

    await renderSettings('/library?settings=account', buildUser());

    expect(
      await screen.findByRole('button', { name: 'Copy to my account' }),
    ).toBeEnabled();
  });
});

type UserEvent = ReturnType<typeof userEvent.setup>;

// *** renderSettings ***
// A real memory router, because the panel lives in the URL.
async function renderSettings(url: string, authUser: AuthUser | null = null) {
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <Outlet />
        <SettingsDialog authUser={authUser} />
      </>
    ),
  });
  const libraryRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/library',
    component: () => <p>Library</p>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([libraryRoute]),
    history: createMemoryHistory({ initialEntries: [url] }),
  });
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  const { unmount } = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await screen.findByText('Library');
  return { router, unmount };
}

// *** saveAsGuest ***
async function saveAsGuest() {
  const database = await openGuestDatabase();
  const transaction = database.transaction(STORES.collections, 'readwrite');
  transaction
    .objectStore(STORES.collections)
    .put({ id: 'guest-folder', name: 'Moodboard', parentId: null });
  await toCompletion(transaction);
}

// *** tabNames ***
function tabNames() {
  const sidebar = screen.getByRole('navigation', { name: 'Settings' });
  return within(sidebar)
    .getAllByRole('button')
    .filter((button) => button.hasAttribute('data-settings-tab'))
    .map((button) => button.textContent);
}

// *** sidebarTab ***
function sidebarTab(name: string) {
  const sidebar = screen.getByRole('navigation', { name: 'Settings' });
  return within(sidebar).getByRole('button', { name });
}

// *** buildUser ***
function buildUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 'u1',
    name: 'Kun',
    email: 'kun@example.com',
    plan: 'free',
    ...overrides,
  };
}
