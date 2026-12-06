// Per browser, not per account: persistence covers the whole site.
const ASKED_KEY = 'mado:persistent-storage-asked';

/**
 * Asks the browser not to delete the library when the disk runs low. Firefox
 * shows a popup for it, so it asks at most once per browser. It never throws,
 * because keeping the library is a bonus on top of saving it.
 */
export async function requestPersistentStorage(): Promise<void> {
  try {
    if (!canPersist() || localStorage.getItem(ASKED_KEY)) return;
    if (await navigator.storage.persisted()) return;
    localStorage.setItem(ASKED_KEY, 'true');
    await navigator.storage.persist();
  } catch (error) {
    console.error('Failed to ask for persistent storage', error);
  }
}

// *** canPersist ***
// Insecure pages have no `navigator.storage` at all, which the DOM types don't show.
function canPersist(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'storage' in navigator &&
    typeof navigator.storage.persist === 'function' &&
    typeof navigator.storage.persisted === 'function'
  );
}
