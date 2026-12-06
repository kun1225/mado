import { useSyncExternalStore } from 'react';

/** Progress kept outside React, so a dialog opened again mid-task still shows the bar. */
export function createProgressStore<T>() {
  let current: T | null = null;
  const listeners = new Set<() => void>();

  function useProgress(): T | null {
    return useSyncExternalStore(
      subscribe,
      () => current,
      () => null,
    );
  }

  // *** subscribe ***
  function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  // *** setProgress ***
  function setProgress(progress: T | null) {
    current = progress;
    listeners.forEach((listener) => listener());
  }

  return { useProgress, setProgress };
}
