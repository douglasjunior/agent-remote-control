import { act, render, screen } from '@testing-library/react';

import { ConnectionProvider } from '../../connection/connection-context.js';
import { FakeServerConnection } from '../../test/fake-server-connection.js';

import { RemoteLinkProvider, useRemoteLink } from './remote-link-provider.js';


function Probe() {
  const link = useRemoteLink();
  return <p>{link === undefined ? 'unknown' : link === null ? 'off' : link}</p>;
}

describe('RemoteLinkProvider', () => {
  it('should ask once the connection opens and follow every link the host sends', () => {
    const connection = new FakeServerConnection();
    render(<ConnectionProvider connection={connection}><RemoteLinkProvider><Probe /></RemoteLinkProvider></ConnectionProvider>);
    expect(connection.sent).toEqual([]);
    expect(screen.getByText('unknown')).toBeInTheDocument();

    act(() => connection.emitStatus('open'));
    act(() => connection.emitEvent({ type: 'remote.link', link: 'https://a.example.com/i/1' }));
    expect(screen.getByText('https://a.example.com/i/1')).toBeInTheDocument();
    act(() => connection.emitEvent({ type: 'remote.link', link: null }));

    expect(screen.getByText('off')).toBeInTheDocument();
    expect(connection.sent).toEqual([{ type: 'remote.link.get' }]);
  });

  it('should refuse to be read outside its provider', () => {
    expect(() => render(<Probe />)).toThrow('useRemoteLink must be used inside RemoteLinkProvider');
  });
});
