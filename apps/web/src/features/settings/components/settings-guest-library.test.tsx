import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { toast, Toaster } from '@repo/ui/sonner';

import type { Source } from '#/features/sources/source.type';
import {
  openGuestDatabase,
  STORES,
  toCompletion,
} from '#/features/storage/database';
import { getLibraryStore } from '#/features/storage/library-store';
import { setStorageAccount } from '#/features/storage/storage-account';

import { SettingsGuestLibrary } from './settings-guest-library';

// OPFS does not exist in jsdom, so files live in Maps, one per library. Records
// go through the real IndexedDB store (fake-indexeddb).
const media = vi.hoisted(() => ({
  guest: new Map<string, File>(),
  account: new Map<string, File>(),
  beforeWrite: (_key: string): Promise<void> => Promise.resolve(),
}));
vi.mock('#/features/sources/source-media', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#/features/sources/source-media')>()),
  readGuestMediaFile: async (key: string) => {
    const file = media.guest.get(key);
    if (!file) throw new DOMException('Gone', 'NotFoundError');
    return file;
  },
  writeMediaFile: async (key: string, file: File) => {
    await media.beforeWrite(key);
    media.account.set(key, file);
  },
  deleteMediaFile: async (key: string) => {
    media.account.delete(key);
  },
}));

let account = 0;

beforeEach(async () => {
  account += 1;
  setStorageAccount(`guest-library-${account}`);
  media.guest.clear();
  media.account.clear();
  media.beforeWrite = () => Promise.resolve();
  await clearGuest();
});

afterEach(() => {
  // Sonner keeps toasts in a module store, so an old one would come back in
  // the next test's Toaster and could pass its assertion.
  toast.dismiss();
});

describe('settings.spec.md: Account, Guest library', () => {
  it('shows nothing when this device has no guest records', async () => {
    const { queryClient } = renderGuestLibrary();

    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('says what the guest saved, and copies nothing before the click', async () => {
    await seedGuest(2);
    renderGuestLibrary();

    expect(
      await screen.findByText(
        /^2 sources and 1 collection saved on this device/,
      ),
    ).toBeInTheDocument();
    expect(await getLibraryStore().listSources()).toEqual([]);
  });

  it('copies on click, says so, and the second click makes no copies', async () => {
    await seedGuest(2);
    const user = userEvent.setup();
    renderGuestLibrary();

    await user.click(await copyButton());
    expect(
      await screen.findByText(
        'Copied 2 sources and 1 collection to your account.',
      ),
    ).toBeInTheDocument();
    await user.click(await copyButton());

    expect(
      await screen.findByText('Everything was already in your account.'),
    ).toBeInTheDocument();
    expect(await getLibraryStore().listSources()).toHaveLength(2);
    expect([...media.account.keys()]).toEqual(['key-1', 'key-2']);
  });

  it('shows progress while it runs, also after the settings close and open again', async () => {
    await seedGuest(2);
    let release = () => {};
    media.beforeWrite = (key) =>
      key === 'key-2'
        ? new Promise((resolve) => (release = resolve))
        : Promise.resolve();
    const user = userEvent.setup();
    const first = renderGuestLibrary();

    await user.click(await copyButton());
    await screen.findByText('Copying source 1 of 2…');
    first.unmount();
    renderGuestLibrary(first.queryClient);

    expect(
      await screen.findByRole('progressbar', { name: 'Copy progress' }),
    ).toHaveAttribute('aria-valuenow', '1');
    expect(screen.getByRole('button', { name: 'Copying…' })).toBeDisabled();
    release();
    await screen.findByText(
      'Copied 2 sources and 1 collection to your account.',
    );
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('says the disk is full, and the next click finishes the copy', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await seedGuest(2);
    media.beforeWrite = (key) =>
      key === 'key-2'
        ? Promise.reject(new DOMException('Full', 'QuotaExceededError'))
        : Promise.resolve();
    const user = userEvent.setup();
    renderGuestLibrary();

    await user.click(await copyButton());
    expect(
      await screen.findByText(
        'Not enough space on this device to copy everything. Free some space and try again.',
      ),
    ).toBeInTheDocument();
    media.beforeWrite = () => Promise.resolve();
    await user.click(await copyButton());

    expect(
      await screen.findByText(
        'Copied 1 source to your account. 1 source was already there.',
      ),
    ).toBeInTheDocument();
  });

  it('says how many sources could not be copied', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await seedGuest(2);
    media.beforeWrite = (key) =>
      key === 'key-2' ? Promise.reject(new Error('hiccup')) : Promise.resolve();
    const user = userEvent.setup();
    renderGuestLibrary();

    await user.click(await copyButton());

    expect(
      await screen.findByText(
        'Copied 1 source and 1 collection to your account. 1 source could not be copied. Please try again.',
      ),
    ).toBeInTheDocument();
  });
});

// *** renderGuestLibrary ***
function renderGuestLibrary(
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  }),
) {
  const view = render(
    <QueryClientProvider client={queryClient}>
      <SettingsGuestLibrary />
      <Toaster />
    </QueryClientProvider>,
  );
  return { ...view, queryClient };
}

// *** copyButton ***
// Waits, because the button is off until the last copy has refreshed the lists.
async function copyButton() {
  const button = await screen.findByRole('button', {
    name: 'Copy to my account',
  });
  await waitFor(() => expect(button).toBeEnabled());
  return button;
}

// *** seedGuest ***
async function seedGuest(sourceCount: number) {
  const database = await openGuestDatabase();
  const transaction = database.transaction(
    [STORES.collections, STORES.sources],
    'readwrite',
  );
  transaction.objectStore(STORES.collections).put({
    id: 'folder',
    name: 'Moodboard',
    parentId: null,
    color: null,
    saveCount: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
  });
  for (let index = 1; index <= sourceCount; index += 1) {
    transaction.objectStore(STORES.sources).put(buildSource(index));
    media.guest.set(`key-${index}`, new File(['image bytes'], `key-${index}`));
  }
  await toCompletion(transaction);
}

// *** clearGuest ***
// Every test shares the one guest database, unlike accounts.
async function clearGuest() {
  const database = await openGuestDatabase();
  const transaction = database.transaction(
    [STORES.collections, STORES.sources],
    'readwrite',
  );
  transaction.objectStore(STORES.collections).clear();
  transaction.objectStore(STORES.sources).clear();
  await toCompletion(transaction);
}

// *** buildSource ***
function buildSource(index: number): Source {
  return {
    id: `source-${index}`,
    name: `Image ${index}`,
    url: null,
    note: null,
    tags: [],
    collectionIds: ['folder'],
    kind: 'image',
    fileName: `image-${index}.png`,
    mimeType: 'image/png',
    sizeBytes: 11,
    width: 800,
    height: 600,
    durationSeconds: null,
    storageKey: `key-${index}`,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
  };
}
