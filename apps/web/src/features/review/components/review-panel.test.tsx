import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { toast, Toaster } from '@repo/ui/sonner';

import type { Source } from '#/features/sources/source.type';
import { getLibraryStore } from '#/features/storage/library-store';
import { setStorageAccount } from '#/features/storage/storage-account';

import { ReviewPanel } from './review-panel';

// OPFS does not exist in jsdom. Text sources keep their content in the record.
vi.mock('#/features/sources/source-media', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#/features/sources/source-media')>()),
  isMediaStorageSupported: true,
}));

let account = 0;

beforeEach(() => {
  account += 1;
  setStorageAccount(`review-panel-${account}`);
});

afterEach(() => {
  toast.dismiss();
});

describe('review.spec.md: the Review tab', () => {
  it('shows one source at a time until all are kept or deleted', async () => {
    await seed(['a', 'b', 'c']);
    const user = userEvent.setup();
    renderPanel();

    expect(await screen.findByText('3 left')).toBeInTheDocument();
    expect(screen.getAllByRole('figure')).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: /Keep/ }));
    expect(await screen.findByText('2 left')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Delete/ }));
    expect(await screen.findByText('1 left')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Keep/ }));

    expect(await screen.findByText('All reviewed')).toBeInTheDocument();
    const sources = await getLibraryStore().listSources();
    expect(sources.filter((source) => source.deletedAt)).toHaveLength(1);
    expect(sources.filter((source) => source.reviewedAt)).toHaveLength(2);
  });

  it('keeps with K and deletes with Backspace', async () => {
    await seed(['a', 'b']);
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText('2 left');

    await user.keyboard('k');
    await screen.findByText('1 left');
    await user.keyboard('{Backspace}');

    expect(await screen.findByText('All reviewed')).toBeInTheDocument();
    const sources = await getLibraryStore().listSources();
    expect(sources.filter((source) => source.deletedAt)).toHaveLength(1);
  });

  it('brings a deleted source back to the review with Undo', async () => {
    await seed(['a']);
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText('1 left');

    await user.click(screen.getByRole('button', { name: /Delete/ }));
    await user.click(await screen.findByRole('button', { name: 'Undo' }));

    expect(await screen.findByText('1 left')).toBeInTheDocument();
  });

  it('skips kept sources after a reload, and can start again', async () => {
    await seed(['a', 'b']);
    const user = userEvent.setup();
    const first = renderPanel();
    await screen.findByText('2 left');
    await user.keyboard('k');
    await screen.findByText('1 left');
    first.unmount();

    renderPanel();
    expect(await screen.findByText('1 left')).toBeInTheDocument();
    await user.keyboard('k');
    await user.click(
      await screen.findByRole('button', { name: 'Review everything again' }),
    );

    expect(await screen.findByText('2 left')).toBeInTheDocument();
  });

  it('says "Nothing here yet" for an empty library', async () => {
    renderPanel();

    expect(await screen.findByText('Nothing here yet')).toBeInTheDocument();
  });
});

// *** renderPanel ***
function renderPanel() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <ReviewPanel />
      <Toaster />
    </QueryClientProvider>,
  );
}

// *** seed ***
async function seed(ids: string[]) {
  const now = '2026-12-01T00:00:00.000Z';
  const sources = ids.map((id): Source => ({
    id,
    name: `Source ${id}`,
    url: null,
    note: null,
    tags: [],
    collectionIds: [],
    kind: 'text',
    text: { body: `Body ${id}`, format: 'plain', fileName: `${id}.txt` },
    fileName: '',
    mimeType: '',
    sizeBytes: 0,
    width: null,
    height: null,
    durationSeconds: null,
    storageKey: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  }));
  await getLibraryStore().putSources(sources);
}
