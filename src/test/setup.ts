import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';

// ResizeObserver polyfill for React Flow & virtualized containers in jsdom
class ResizeObserverPolyfill {
  observe() {}
  unobserve() {}
  disconnect() {}
}

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = ResizeObserverPolyfill as unknown as typeof ResizeObserver;
}

// React Flow reads the viewport scale on dynamic handle updates.
// jsdom exposes CSS transforms as strings without a layout engine.
if (typeof window.DOMMatrixReadOnly === 'undefined') {
  Object.defineProperty(window, 'DOMMatrixReadOnly', {
    configurable: true,
    value: class {
      readonly m22: number;
      constructor(transform: string) {
        this.m22 = Number(/scale\(([\d.]+)/.exec(transform)?.[1] ?? 1);
      }
    },
  });
}
