import 'fake-indexeddb/auto';

// Browsers have Web Locks; Node 22 and jsdom don't. A test is one tab, so a
// queue per lock name is all of it the app relies on.
const lockQueues = new Map<string, Promise<unknown>>();
Object.defineProperty(navigator, 'locks', {
  configurable: true,
  value: {
    request(name: string, callback: () => unknown) {
      const result = (lockQueues.get(name) ?? Promise.resolve()).then(() =>
        callback(),
      );
      lockQueues.set(
        name,
        result.catch(() => undefined),
      );
      return result;
    },
  },
});
