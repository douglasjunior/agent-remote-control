import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';

import { ConnectionProvider } from '../../connection/connection-context.js';
import { FakeServerConnection } from '../../test/fake-server-connection.js';

import { usePreview } from './use-preview.js';


describe('usePreview', () => {
  it('should count a preview.reload of its own target while it is not watching', () => {
    const connection = new FakeServerConnection();
    const wrapper = ({ children }: { readonly children: ReactNode }) => (
      <ConnectionProvider connection={connection}>{children}</ConnectionProvider>
    );
    const { result, rerender } = renderHook(({ active }) => usePreview('c1', { project: 'shop' }, 'dev', active), { wrapper, initialProps: { active: false } });
    act(() => connection.emitStatus('open'));

    act(() => connection.emitEvent({ type: 'preview.reload', project: 'blog' }));
    act(() => connection.emitEvent({ type: 'preview.reload', project: 'shop' }));
    expect(result.current.reloadCount).toBe(1);

    rerender({ active: true });
    expect(result.current.reloadCount).toBe(1);
  });
});
