import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation } from 'react-router';

import { fakeDesktopApi } from '../test/fake-desktop-api.js';
import { browserHost, desktopHost } from '../test/test-host.js';

import type { AppHost } from './app-host.js';
import { HostProvider } from './host-context.js';
import { useHostNavigation } from './use-host-navigation.js';


function renderNavigation(host: AppHost) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <HostProvider host={host}>
      <MemoryRouter>{children}</MemoryRouter>
    </HostProvider>
  );
  return renderHook(() => {
    useHostNavigation();
    return useLocation().pathname;
  }, { wrapper });
}

describe('useHostNavigation', () => {
  it('should show the path the app asks for through the router', () => {
    const api = fakeDesktopApi();
    const { result } = renderNavigation(desktopHost(api));

    act(() => api.navigate('/c/abc'));

    expect(result.current).toBe('/c/abc');
  });

  it('should leave the location alone in a browser', () => {
    const { result } = renderNavigation(browserHost());

    expect(result.current).toBe('/');
  });

  it('should stop listening once the page is gone', () => {
    const api = fakeDesktopApi();
    const { result, unmount } = renderNavigation(desktopHost(api));
    unmount();

    act(() => api.navigate('/c/abc'));

    expect(result.current).toBe('/');
  });
});
