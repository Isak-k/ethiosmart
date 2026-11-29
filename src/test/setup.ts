import "@testing-library/jest-dom";

// Guard: `window` only exists in browser-like environments (jsdom).
// Node-environment test files share this setup file, so we skip the
// matchMedia stub when `window` is not defined.
if (typeof window !== 'undefined') {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => {},
    }),
  });
}
