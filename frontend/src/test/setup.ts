// The shared setup first (project-standards#1512): jsdom stand-ins such as ResizeObserver that the design-system kit tests need.
import './standard-setup';

import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';

// jsdom has no matchMedia; the toaster and drawer read it to follow the system theme.
window.matchMedia ??= (query: string) =>
  ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }) as MediaQueryList;

// jsdom has no ResizeObserver; a Radix Switch inside a form measures itself with one.
window.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  document.documentElement.className = '';
  // Pages are URLs (#62); each test starts on the dashboard.
  window.history.replaceState(null, '', '/dashboard'); // #504: the tests were written for the dashboard start page
});

// #504: the tests were written for the dashboard start page. The shared afterEach above resets the address to '/'
// and runs after this file's, so the start page is set before each test instead.
beforeEach(() => {
  window.history.replaceState(null, '', '/dashboard');
});
