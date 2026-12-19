import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';

import { ConnectionProvider } from '../../connection/connection-context.js';
import { FakeServerConnection } from '../../test/fake-server-connection.js';

import { useVariablesMissing } from './use-variables-missing.js';


function setup(project = 'shop') {
  const connection = new FakeServerConnection();
  const wrapper = ({ children }: { readonly children: ReactNode }) => <ConnectionProvider connection={connection}>{children}</ConnectionProvider>;
  const hook = renderHook(() => useVariablesMissing(project), { wrapper });
  return { connection, ...hook };
}

const asked = (connection: FakeServerConnection) => connection.sent.filter(command => command.type === 'project.variables.keys');

describe('useVariablesMissing', () => {
  it('should ask for the keys once the connection is open, and again when it reopens', () => {
    const { connection } = setup();
    expect(asked(connection)).toHaveLength(0);

    act(() => connection.emitStatus('open'));
    expect(asked(connection)).toMatchObject([{ type: 'project.variables.keys', project: 'shop' }]);

    act(() => connection.emitStatus('closed'));
    act(() => connection.emitStatus('open'));
    expect(asked(connection)).toHaveLength(2);
  });

  it('should take whether a key lacks a value from the answer it asked for, and from the broadcast of its project', () => {
    const { connection, result } = setup();
    act(() => connection.emitStatus('open'));
    const [{ requestId }] = asked(connection) as { requestId: string }[];

    act(() => connection.emitEvent({ type: 'project.variables.keyList', requestId: 'other', project: 'shop', services: [], missing: true }));
    expect(result.current).toBe(false);
    act(() => connection.emitEvent({ type: 'project.variables.keyList', requestId, project: 'shop', services: [{ service: 'api', keys: [{ key: 'K', hasValue: false }] }], missing: true }));
    expect(result.current).toBe(true);

    act(() => connection.emitEvent({ type: 'project.variables.changed', project: 'blog', missing: false }));
    expect(result.current).toBe(true);
    act(() => connection.emitEvent({ type: 'project.variables.changed', project: 'shop', missing: false }));
    expect(result.current).toBe(false);
  });
});
