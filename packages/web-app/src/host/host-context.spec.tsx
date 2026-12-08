import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';

import { browserHost } from '../test/test-host.js';

import { HostProvider, useHost } from './host-context.js';


describe('useHost', () => {
  it('should give the host the entry provides', () => {
    const host = browserHost();
    const wrapper = ({ children }: { children: ReactNode }) => <HostProvider host={host}>{children}</HostProvider>;

    expect(renderHook(() => useHost(), { wrapper }).result.current).toBe(host);
  });

  it('should throw outside the provider', () => {
    rs.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => renderHook(() => useHost())).toThrow('useHost must be used inside HostProvider');
    rs.restoreAllMocks();
  });
});
