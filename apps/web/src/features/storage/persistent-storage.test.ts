import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { requestPersistentStorage } from './persistent-storage';

const fakeLocalStorage = () => {
  let items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items = new Map([...items, [key, value]]);
    },
  };
};

const fakeStorage = ({ persisted = false } = {}) => ({
  persisted: vi.fn(() => Promise.resolve(persisted)),
  persist: vi.fn(() => Promise.resolve(true)),
});

describe('requestPersistentStorage', () => {
  beforeEach(() => vi.stubGlobal('localStorage', fakeLocalStorage()));
  afterEach(() => vi.unstubAllGlobals());

  it('asks the browser to keep the library', async () => {
    const storage = fakeStorage();
    vi.stubGlobal('navigator', { storage });

    await requestPersistentStorage();

    expect(storage.persist).toHaveBeenCalledOnce();
  });

  // Firefox shows a popup, and closing it without choosing would show it again.
  it('asks only once, even when the browser said no', async () => {
    const storage = fakeStorage();
    storage.persist.mockResolvedValue(false);
    vi.stubGlobal('navigator', { storage });

    await requestPersistentStorage();
    await requestPersistentStorage();

    expect(storage.persist).toHaveBeenCalledOnce();
  });

  it('does not ask when the library is already kept', async () => {
    const storage = fakeStorage({ persisted: true });
    vi.stubGlobal('navigator', { storage });

    await requestPersistentStorage();

    expect(storage.persist).not.toHaveBeenCalled();
  });

  it('does nothing when the browser cannot keep storage', async () => {
    vi.stubGlobal('navigator', { storage: {} });

    await expect(requestPersistentStorage()).resolves.toBeUndefined();
  });

  it('does not ask when it cannot remember that it asked', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const storage = fakeStorage();
    vi.stubGlobal('navigator', { storage });
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
    });

    await requestPersistentStorage();

    expect(storage.persist).not.toHaveBeenCalled();
  });

  it('does not throw when the browser fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const storage = fakeStorage();
    storage.persist.mockRejectedValue(new Error('blocked'));
    vi.stubGlobal('navigator', { storage });

    await expect(requestPersistentStorage()).resolves.toBeUndefined();
  });
});
