import { lastSent } from './artifact-fixtures.js';
import { FakeServerConnection } from './fake-server-connection.js';


describe('lastSent', () => {
  it('should return the last command of the requested type', () => {
    const connection = new FakeServerConnection();
    connection.send({ type: 'artifact.update', id: 'T-1', changes: { status: 'done' } } as never);
    connection.send({ type: 'artifact.update', id: 'T-2', changes: { status: 'blocked' } } as never);

    expect(lastSent({ connection }, 'artifact.update')).toMatchObject({ id: 'T-2' });
  });

  it('should throw when no command of the requested type was sent', () => {
    const connection = new FakeServerConnection();

    expect(() => lastSent({ connection }, 'artifact.update')).toThrowError('No artifact.update was sent');
  });
});
