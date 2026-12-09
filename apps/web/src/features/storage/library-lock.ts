const LOCK_NAME = 'mado-library-write';

/**
 * Runs a read-then-write as one step, so two edits at once can't both read the
 * same old record and lose one change. IndexedDB gave us this for free with a
 * transaction, but the store can't hold one open across a desktop IPC call.
 *
 * Never call a locked function from inside another one. It would wait for itself.
 */
export function withLibraryLock<T>(task: () => Promise<T>): Promise<T> {
  // Web Locks also cover a second browser tab.
  return navigator.locks.request(LOCK_NAME, task);
}
