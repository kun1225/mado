import '@testing-library/jest-dom/vitest';

import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Vitest runs without globals, so Testing Library cannot register this itself.
afterEach(cleanup);

// jsdom differs from browsers in ways the app relies on. Each patch makes
// it match the browser, so a test never passes or fails because of jsdom.

// TextEncoder comes from Node, but Uint8Array from jsdom, so `instanceof` fails
// (client-zip checks it).
const NodeTextEncoder = globalThis.TextEncoder;
globalThis.TextEncoder = class extends NodeTextEncoder {
  override encode(input?: string) {
    return new Uint8Array(super.encode(input));
  }
};

// jsdom's Blob has no stream(), which client-zip reads files with.
Object.defineProperty(Blob.prototype, 'stream', {
  configurable: true,
  value(this: Blob) {
    const blob = this;
    return new ReadableStream<Uint8Array>({
      async start(controller) {
        controller.enqueue(new Uint8Array(await blob.arrayBuffer()));
        controller.close();
      },
    });
  },
});

// In a browser a DOMException is an Error; the app checks `instanceof Error`.
Object.setPrototypeOf(DOMException.prototype, Error.prototype);

// jsdom has no layout, so it leaves out these two. Shared primitives (tabs,
// highlights) and the theme call them on mount. With no layout there is
// nothing to observe, and every media query is false, like a plain screen.
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
// Sonner captures the pointer when a toast is pressed.
Element.prototype.setPointerCapture = () => {};
window.matchMedia = (query: string) => ({
  matches: false,
  media: query,
  onchange: null,
  addEventListener: () => {},
  removeEventListener: () => {},
  addListener: () => {},
  removeListener: () => {},
  dispatchEvent: () => false,
});
