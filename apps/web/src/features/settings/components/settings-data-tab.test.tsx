import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { toast, Toaster } from '@repo/ui/sonner';

import type { Collection } from '#/features/collections/collection.type';
import type { Source } from '#/features/sources/source.type';
import { getLibraryStore } from '#/features/storage/library-store';
import { setStorageAccount } from '#/features/storage/storage-account';

import { SettingsDataTab } from './settings-data-tab';

// OPFS does not exist in jsdom, so media files live in a Map. Records still go
// through the real IndexedDB store (fake-indexeddb).
const media = vi.hoisted(() => ({
  files: new Map<string, File>(),
  gates: new Map<string, Promise<void>>(),
}));
vi.mock('#/features/sources/source-media', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#/features/sources/source-media')>()),
  isMediaStorageSupported: true,
  readMediaFile: async (key: string) => {
    await media.gates.get(key);
    const file = media.files.get(key);
    if (!file) throw new DOMException('Gone', 'NotFoundError');
    return file;
  },
  writeMediaFile: async (key: string, file: File) => {
    media.files.set(key, file);
  },
  deleteMediaFile: async (key: string) => {
    media.files.delete(key);
  },
}));

let account = 0;

beforeEach(() => {
  // A new account is a new database, so no test sees another's records.
  account += 1;
  setStorageAccount(`data-tab-${account}`);
  media.files.clear();
  media.gates.clear();
});

afterEach(() => {
  Reflect.deleteProperty(window, 'showSaveFilePicker');
  // Sonner keeps toasts in a module store, so an old one would come back in
  // the next test's Toaster and could pass its assertion.
  toast.dismiss();
});

describe('export.spec.md: Settings → Data → Export', () => {
  it('shows how many sources and collections there are', async () => {
    await seedLibrary({ sources: 2, collections: 1 });
    renderDataTab();

    expect(
      await screen.findByText('2 sources in 1 collection.'),
    ).toBeInTheDocument();
    expect(exportButton()).toBeEnabled();
  });

  it('turns the button off and says "Nothing to export yet." with no sources', async () => {
    renderDataTab();

    expect(
      await screen.findByText('Nothing to export yet.'),
    ).toBeInTheDocument();
    expect(exportButton()).toBeDisabled();
  });

  it('opens a "Save as" window first and writes the zip straight into the chosen file (Chrome and Edge)', async () => {
    await seedLibrary({ sources: 2, collections: 1 });
    const picker = installSavePicker();
    const user = userEvent.setup();
    renderDataTab();
    await screen.findByText('2 sources in 1 collection.');

    await user.click(exportButton());

    expect(await screen.findByText('Exported 2 sources.')).toBeInTheDocument();
    expect(picker.open).toHaveBeenCalledWith(
      expect.objectContaining({
        suggestedName: expect.stringMatching(
          /^mado-export-\d{4}-\d{2}-\d{2}\.zip$/,
        ),
      }),
    );
    // Every zip starts with the "PK" signature.
    expect([...picker.bytes().slice(0, 2)]).toEqual([0x50, 0x4b]);
  });

  it('shows "Packing file 1 of 2…" and a bar while it runs, keeps Import off, and still shows them after the tab closes and opens again', async () => {
    await seedLibrary({ sources: 2, collections: 0 });
    installSavePicker();
    const release = holdMediaFile('key-2');
    const user = userEvent.setup();
    const first = renderDataTab();
    await screen.findByText('2 sources.');

    await user.click(exportButton());
    expect(await screen.findByText('Packing file 1 of 2…')).toBeInTheDocument();
    first.unmount();
    renderDataTab(first.queryClient);

    expect(
      await screen.findByRole('progressbar', { name: 'Export progress' }),
    ).toHaveAttribute('aria-valuenow', '1');
    expect(screen.getByText('Packing file 1 of 2…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Exporting…/ })).toBeDisabled();
    expect(importButton()).toBeDisabled();
    release();
    expect(await screen.findByText('Exported 2 sources.')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('adds "1 file was missing." to the toast when a file is gone', async () => {
    await seedLibrary({ sources: 2, collections: 0 });
    media.files.delete('key-1');
    installSavePicker();
    const user = userEvent.setup();
    renderDataTab();
    await screen.findByText('2 sources.');

    await user.click(exportButton());

    expect(
      await screen.findByText('Exported 2 sources. 1 file was missing.'),
    ).toBeInTheDocument();
  });

  it('does nothing when the "Save as" window is closed: no toast', async () => {
    await seedLibrary({ sources: 1, collections: 0 });
    const picker = installSavePicker(new DOMException('Closed', 'AbortError'));
    const user = userEvent.setup();
    renderDataTab();
    await screen.findByText('1 source.');

    await user.click(exportButton());

    await waitFor(() => expect(exportButton()).toBeEnabled());
    expect(picker.open).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[data-sonner-toast]')).toBeNull();
  });

  it('shows a toast when the browser blocks the save', async () => {
    await seedLibrary({ sources: 1, collections: 0 });
    installSavePicker(new DOMException('No', 'NotAllowedError'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = userEvent.setup();
    renderDataTab();
    await screen.findByText('1 source.');

    await user.click(exportButton());

    expect(
      await screen.findByText(
        'The browser did not allow saving the file. Try again and pick another folder.',
      ),
    ).toBeInTheDocument();
  });
});

describe('import.spec.md: Settings → Data → Import a folder', () => {
  it("opens the browser's folder picker", async () => {
    const user = userEvent.setup();
    const { container } = renderDataTab();
    const input = folderInput(container);
    const opened = vi.fn();
    input.addEventListener('click', opened);

    await user.click(importButton());

    expect(opened).toHaveBeenCalledTimes(1);
    expect(input).toHaveAttribute('webkitdirectory');
  });

  it('turns the picked folder into a collection and says what happened in a toast', async () => {
    const user = userEvent.setup();
    const { container } = renderDataTab();
    await screen.findByText('Nothing to export yet.');

    await user.upload(folderInput(container), [
      folderFile('Moodboard/brief.md', '# Brief'),
      folderFile('Moodboard/Type/notes.txt', 'Serif'),
      folderFile('Moodboard/deck.pdf', '%PDF'),
    ]);

    expect(
      await screen.findByText(
        'Imported 2 sources and 2 collections. 1 file was skipped.',
      ),
    ).toBeInTheDocument();
    expect(
      await screen.findByText('2 sources in 2 collections.'),
    ).toBeInTheDocument();
  });

  it('says "Nothing new to import." when nothing is new', async () => {
    const user = userEvent.setup();
    const { container } = renderDataTab();

    await user.upload(folderInput(container), [
      folderFile('Empty/deck.pdf', '%PDF'),
    ]);

    expect(
      await screen.findByText('Nothing new to import. 1 file was skipped.'),
    ).toBeInTheDocument();
  });

  it('shows "Importing file 1 of 2…" and a bar, and keeps Export off until it ends', async () => {
    await seedLibrary({ sources: 1, collections: 0 });
    let finishReading: () => void = () => {};
    const slow = folderFile('Notes/b.md', 'Second', () => {
      return new Promise((resolve) => {
        finishReading = () => resolve('Second');
      });
    });
    const user = userEvent.setup();
    const { container } = renderDataTab();
    await screen.findByText('1 source.');

    await user.upload(folderInput(container), [
      folderFile('Notes/a.md', 'First'),
      slow,
    ]);

    expect(
      await screen.findByText('Importing file 1 of 2…'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('progressbar', { name: 'Import progress' }),
    ).toHaveAttribute('aria-valuemax', '2');
    expect(exportButton()).toBeDisabled();
    expect(screen.getByRole('button', { name: /Importing…/ })).toBeDisabled();
    finishReading();
    expect(
      await screen.findByText('Imported 2 sources and 1 collection.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(exportButton()).toBeEnabled());
  });
});

// *** renderDataTab ***
function renderDataTab(
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  }),
) {
  const view = render(
    <QueryClientProvider client={queryClient}>
      <SettingsDataTab />
      <Toaster />
    </QueryClientProvider>,
  );
  return { ...view, queryClient };
}

// *** seedLibrary ***
async function seedLibrary(counts: { sources: number; collections: number }) {
  const collections = Array.from({ length: counts.collections }, (_, index) =>
    buildCollection(`c${index + 1}`),
  );
  const sources = Array.from({ length: counts.sources }, (_, index) =>
    buildSource(`${index + 1}`, collections[0]?.id),
  );
  await getLibraryStore().putCollections(collections);
  await getLibraryStore().putSources(sources);
  sources.forEach((source) =>
    media.files.set(
      source.storageKey ?? '',
      new File(['image bytes'], source.fileName, { type: source.mimeType }),
    ),
  );
}

// *** buildSource ***
function buildSource(id: string, collectionId: string | undefined): Source {
  return {
    id,
    name: `Image ${id}`,
    url: null,
    note: null,
    tags: [],
    collectionIds: collectionId ? [collectionId] : [],
    kind: 'image',
    fileName: `image-${id}.png`,
    mimeType: 'image/png',
    sizeBytes: 11,
    width: 800,
    height: 600,
    durationSeconds: null,
    storageKey: `key-${id}`,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
  };
}

// *** buildCollection ***
function buildCollection(id: string): Collection {
  return {
    id,
    name: `Collection ${id}`,
    parentId: null,
    color: null,
    saveCount: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
  };
}

// *** installSavePicker ***
// The save picker is a browser window the test cannot click, so it answers at once.
function installSavePicker(error?: DOMException) {
  const chunks: Uint8Array[] = [];
  const open = vi.fn(() => {
    if (error) return Promise.reject(error);
    return Promise.resolve({
      createWritable: () =>
        Promise.resolve(
          new WritableStream<Uint8Array>({
            write: (chunk) => {
              chunks.push(chunk);
            },
          }),
        ),
    });
  });
  Object.defineProperty(window, 'showSaveFilePicker', {
    value: open,
    configurable: true,
  });
  return {
    open,
    bytes: () => new Uint8Array(chunks.flatMap((chunk) => [...chunk])),
  };
}

// *** holdMediaFile ***
function holdMediaFile(key: string) {
  let release: () => void = () => {};
  media.gates.set(
    key,
    new Promise((resolve) => {
      release = resolve;
    }),
  );
  return () => release();
}

// *** folderFile ***
// A folder picker sets `webkitRelativePath`, which `new File` cannot.
function folderFile(
  path: string,
  body: string,
  readText?: () => Promise<string>,
): File {
  const name = path.split('/').at(-1) ?? path;
  const file = new File([body], name, { type: toMimeType(name) });
  Object.defineProperty(file, 'webkitRelativePath', { value: path });
  if (readText) Object.defineProperty(file, 'text', { value: readText });
  return file;
}

// *** toMimeType ***
function toMimeType(name: string): string {
  if (name.endsWith('.md')) return 'text/markdown';
  if (name.endsWith('.txt')) return 'text/plain';
  return 'application/pdf';
}

// *** folderInput ***
function folderInput(container: HTMLElement): HTMLInputElement {
  const input = container.querySelector<HTMLInputElement>('input[type=file]');
  if (!input) throw new Error('The folder input is missing.');
  return input;
}

// *** exportButton ***
function exportButton() {
  return screen.getByRole('button', { name: /Export \.zip|Exporting…/ });
}

// *** importButton ***
function importButton() {
  return screen.getByRole('button', { name: /Import folder|Importing…/ });
}
