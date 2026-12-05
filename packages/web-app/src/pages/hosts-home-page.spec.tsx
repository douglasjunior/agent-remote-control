import type { PendingQuestion } from '@agent-remote-control/protocol/pending-question';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { CreateHostConnection } from '../components/hosts/use-host-connections.js';
import type { ConnectionStatus } from '../connection/server-connection.js';
import { FakeServerConnection } from '../test/fake-server-connection.js';
import { rememberHost } from '../test/host-fixtures.js';
import { ThemeProvider } from '../theme/theme-provider.js';

import { HostsHomePage } from './hosts-home-page.js';


const AT = '2026-01-01T00:00:00.000Z';

const question = (overrides: Partial<PendingQuestion> = {}): PendingQuestion => ({
  conversationId: 'c1',
  conversationTitle: 'Login flow',
  entryId: 'q1',
  askerRoleName: 'Developer',
  text: 'Which branch should I use?',
  askedAt: AT,
  ...overrides,
});

describe('HostsHomePage', () => {
  let connections: Map<string, FakeServerConnection>;
  const create: CreateHostConnection = ({ instanceId }) => {
    const connection = new FakeServerConnection();
    connections.set(instanceId, connection);
    return connection;
  };
  const show = () => render(<ThemeProvider><HostsHomePage create={create} /></ThemeProvider>);
  const card = (name: string) => screen.getByRole('heading', { name, level: 3 }).closest('li')!;
  const status = (id: string, next: ConnectionStatus) => act(() => connections.get(id)!.emitStatus(next));

  beforeEach(() => {
    localStorage.clear();
    connections = new Map();
  });

  it('should explain how to add a computer while the browser knows none', () => {
    show();

    expect(screen.getByText(/has not opened a computer yet/)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Nothing is waiting for you.');
    expect(connections.size).toBe(0);
  });

  it('should list the computers this browser opened, with the name given and a link to each', () => {
    const office = rememberHost(1, { name: 'Office PC' });
    const unnamed = rememberHost(40);
    show();

    expect(screen.getByRole('link', { name: 'Open Office PC' })).toHaveAttribute('href', `/i/${office.instanceId}`);
    expect(screen.getByRole('link', { name: `Open Computer ${unnamed.instanceId.slice(0, 6)}` })).toHaveAttribute('href', `/i/${unnamed.instanceId}`);
  });

  it('should open one connection per computer and ask each for its pending questions once it is online', () => {
    const first = rememberHost(1);
    const second = rememberHost(40);
    show();

    expect([...connections.keys()].sort()).toEqual([first.instanceId, second.instanceId].sort());
    expect([...connections.values()].map(connection => connection.connectCalls)).toEqual([1, 1]);
    status(first.instanceId, 'open');

    expect(connections.get(first.instanceId)!.sent).toEqual([{ type: 'questions.pending' }]);
    expect(connections.get(second.instanceId)!.sent).toEqual([]);
  });

  it.each([
    ['starting', 'Starting…'],
    ['connecting', 'Connecting…'],
    ['open', 'Online'],
    ['closed', 'Offline'],
    ['unauthorized', 'Needs sign-in'],
    ['incompatible', 'Needs an update'],
    ['untrusted', 'Not trusted'],
  ] as const)('should show a %s computer as "%s"', (next, label) => {
    const { instanceId } = rememberHost(1, { name: 'Office' });
    show();
    if (next !== 'connecting') {
      status(instanceId, next);
    }

    expect(within(card('Office')).getByText(label)).toBeInTheDocument();
  });

  it('should say when a relay carries an online computer', () => {
    const { instanceId } = rememberHost(1, { name: 'Office' });
    show();
    status(instanceId, 'open');
    act(() => connections.get(instanceId)!.emitTransport('turn'));

    expect(within(card('Office')).getByText('Online, through a relay')).toBeInTheDocument();
  });

  it('should not connect to a computer whose token is gone, and offer to sign in again', () => {
    rememberHost(1, { name: 'Office', token: null });
    show();

    expect(connections.size).toBe(0);
    expect(within(card('Office')).getByText('Needs sign-in')).toBeInTheDocument();
    expect(within(card('Office')).getByText(/enter its access token again/)).toBeInTheDocument();
  });

  it('should gather the pending questions of every computer in one inbox, the oldest first, each linking to its conversation', () => {
    const office = rememberHost(1, { name: 'Office' });
    const home = rememberHost(40, { name: 'Home' });
    show();
    status(office.instanceId, 'open');
    status(home.instanceId, 'open');
    act(() => {
      connections.get(office.instanceId)!.emitEvent({ type: 'questions.pending', questions: [question({ askedAt: '2026-01-02T00:00:00.000Z', text: 'Newer one' })] });
      connections.get(home.instanceId)!.emitEvent({
        type: 'questions.pending',
        questions: [question({ conversationId: 'c/2', conversationTitle: 'Billing', askerRoleName: 'Tech Lead', text: 'Older one' })],
      });
    });

    const inbox = within(screen.getByRole('region', { name: /Needs you/ }));
    expect(inbox.getByRole('heading', { level: 2 })).toHaveTextContent('Needs you (2)');
    const rows = inbox.getAllByRole('link');
    expect(rows[0]).toHaveTextContent('Home · BillingTech Lead asksOlder one');
    expect(rows[0]).toHaveAttribute('href', `/i/${home.instanceId}/c/c%2F2`);
    expect(rows[1]).toHaveTextContent('Office · Login flowDeveloper asksNewer one');
    expect(rows[1]).toHaveAttribute('href', `/i/${office.instanceId}/c/c1`);
  });

  it('should ask a computer again whenever a question is asked or settled in one of its conversations', () => {
    const { instanceId } = rememberHost(1);
    show();
    status(instanceId, 'open');
    const connection = connections.get(instanceId)!;

    act(() => connection.emitEvent({
      type: 'conversation.entry',
      conversationId: 'c1',
      position: 4,
      entry: { id: 'q1', at: AT, type: 'question', askerRole: 'DEVELOPER', askerRoleName: 'Developer', text: '?', options: [], number: 1, total: 1, closed: false },
    }));
    act(() => connection.emitEvent({ type: 'conversation.entry', conversationId: 'c1', position: 5, entry: { id: 'm', at: AT, type: 'interim', text: 'hi' } }));

    expect(connection.sent).toEqual([{ type: 'questions.pending' }, { type: 'questions.pending' }]);
  });

  it('should drop the questions of a computer that stops answering', () => {
    const { instanceId } = rememberHost(1, { name: 'Office' });
    show();
    status(instanceId, 'open');
    act(() => connections.get(instanceId)!.emitEvent({ type: 'questions.pending', questions: [question()] }));
    expect(screen.getByText('Which branch should I use?')).toBeInTheDocument();

    status(instanceId, 'closed');

    expect(screen.queryByText('Which branch should I use?')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Nothing is waiting for you.');
  });

  it('should rename a computer and keep the name in this browser', async () => {
    const user = userEvent.setup();
    const { instanceId } = rememberHost(1, { name: 'Office' });
    show();

    await user.click(screen.getByRole('button', { name: 'Rename Office' }));
    const field = screen.getByRole('textbox', { name: 'Name of Office' });
    await user.clear(field);
    await user.type(field, 'Study{Enter}');

    expect(screen.getByRole('heading', { name: 'Study', level: 3 })).toBeInTheDocument();
    expect(localStorage.getItem(`arc.remote.${instanceId}.name`)).toBe('Study');
    expect(connections.get(instanceId)!.disconnectCalls).toBe(0);
  });

  it('should remove a computer after confirming, closing its connection and forgetting it', async () => {
    const user = userEvent.setup();
    const office = rememberHost(1, { name: 'Office' });
    const home = rememberHost(40, { name: 'Home' });
    show();
    const officeConnection = connections.get(office.instanceId)!;

    await user.click(screen.getByRole('button', { name: 'Remove Office' }));
    await user.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(screen.getByRole('heading', { name: 'Office', level: 3 })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Remove Office' }));
    await user.click(await screen.findByRole('button', { name: 'Remove' }));

    expect(screen.queryByRole('heading', { name: 'Office', level: 3 })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Home', level: 3 })).toBeInTheDocument();
    expect(officeConnection.disconnectCalls).toBe(1);
    expect(connections.get(home.instanceId)!.disconnectCalls).toBe(0);
    expect(localStorage.getItem(`arc.accessToken.${office.instanceId}`)).toBeNull();
  });

  it('should close every connection when the screen goes away', () => {
    rememberHost(1);
    rememberHost(40);
    const { unmount } = show();

    unmount();

    expect([...connections.values()].map(connection => connection.disconnectCalls)).toEqual([1, 1]);
  });
});
