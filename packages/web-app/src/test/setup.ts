import { afterEach, expect } from '@rstest/core';
import * as jestDomMatchers from '@testing-library/jest-dom/matchers';
import { cleanup } from '@testing-library/react';

import { initializeI18n } from '../i18n/i18n.js';


expect.extend(jestDomMatchers);

initializeI18n('en');


afterEach(() => {
  cleanup();
  initializeI18n('en');
});

class ResizeObserverStub {
  observe = rs.fn();
  unobserve = rs.fn();
  disconnect = rs.fn();
}

rs.stubGlobal('ResizeObserver', ResizeObserverStub);

rs.stubGlobal('matchMedia', () => ({
  matches: false,
  addEventListener: rs.fn(),
  removeEventListener: rs.fn(),
}));

Element.prototype.scrollTo = rs.fn() as unknown as typeof Element.prototype.scrollTo;
Element.prototype.scrollBy = rs.fn() as unknown as typeof Element.prototype.scrollBy;
// Sonner captures the pointer to let a toast that can be closed be swiped away.
Element.prototype.setPointerCapture = () => undefined;
Element.prototype.releasePointerCapture = () => undefined;
