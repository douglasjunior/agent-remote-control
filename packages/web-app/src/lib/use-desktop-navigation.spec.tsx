import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation } from 'react-router';

import { fakeDesktopApi } from '../test/fake-desktop-api.js';

import { useDesktopNavigation } from './use-desktop-navigation.js';


const wrapper = ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter>;

function renderNavigation() {
  return renderHook(() => {
    useDesktopNavigation();
    return useLocation().pathname;
  }, { wrapper });
}

describe('useDesktopNavigation', () => {
  afterEach(() => {
    delete window.arcDesktop;
  });

  it('should show the path the main process asks for through the router', () => {
    const api = fakeDesktopApi();
    window.arcDesktop = api;
    const { result } = renderNavigation();

    act(() => api.navigate('/c/abc'));

    expect(result.current).toBe('/c/abc');
  });

  it('should leave the location alone in a browser', () => {
    const { result } = renderNavigation();

    expect(result.current).toBe('/');
  });

  it('should stop listening once the page is gone', () => {
    const api = fakeDesktopApi();
    window.arcDesktop = api;
    const { result, unmount } = renderNavigation();
    unmount();

    act(() => api.navigate('/c/abc'));

    expect(result.current).toBe('/');
  });
});
