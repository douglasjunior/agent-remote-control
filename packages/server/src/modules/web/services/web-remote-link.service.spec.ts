import { FakeClientConnection } from '../testing/fake-client-connection.js';
import { createRemoteLink } from '../testing/remote-link.fixture.js';


describe('WebRemoteLinkService', () => {
  const setup = () => {
    const fixture = createRemoteLink();
    const connection = new FakeClientConnection('c1');
    fixture.registry.register(connection);
    fixture.web.onModuleInit();
    return { ...fixture, connection };
  };

  it('should tell the link as it stands, null while remote access is off', async () => {
    const { web, link } = setup();

    expect(web.event()).toEqual({ type: 'remote.link', link: null });

    await link.publish('https://arc.example.com/i/a');

    expect(web.event()).toEqual({ type: 'remote.link', link: 'https://arc.example.com/i/a' });
  });

  it('should tell every connection when the link changes, and stop once destroyed', async () => {
    const { web, link, connection } = setup();

    await link.publish('https://arc.example.com/i/a');
    await link.publish('https://arc.example.com/i/a');
    await link.publish('https://other.example.com/i/a');
    web.onModuleDestroy();
    await link.publish(null);

    expect(connection.sent).toEqual([
      { type: 'remote.link', link: 'https://arc.example.com/i/a' },
      { type: 'remote.link', link: 'https://other.example.com/i/a' },
    ]);
  });
});
