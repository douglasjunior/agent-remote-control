import { FakeSupervisor } from '../../host-supervisor/testing/fake-supervisor.js';
import { workspaceDirectoryAt } from '../../paths/testing/fixed-directories.js';
import type { WayIn } from '../models/way-in.model.js';

import { SupervisorWayInPresenterAdapter } from './supervisor-way-in-presenter.adapter.js';


const wayIn = (overrides: Partial<WayIn> = {}): WayIn => ({
  port: 4317,
  token: 'secret',
  localUrl: 'http://localhost:4317/#token=secret',
  lanUrl: null,
  remoteLink: null,
  ...overrides,
});

describe('SupervisorWayInPresenterAdapter', () => {
  it('should send ready first, then every change as wayIn', async () => {
    const supervisor = new FakeSupervisor();
    const presenter = new SupervisorWayInPresenterAdapter(supervisor, workspaceDirectoryAt('/projects'));

    await presenter.present(wayIn());
    await presenter.present(wayIn({ remoteLink: 'https://arc.example.com/i/abc', lanUrl: 'http://10.0.0.5:4317/#token=secret' }));

    expect(supervisor.sent).toEqual([
      { type: 'ready', port: 4317, token: 'secret', workspaceDir: '/projects', wayIn: {} },
      { type: 'wayIn', lanUrl: 'http://10.0.0.5:4317/#token=secret', remoteLink: 'https://arc.example.com/i/abc' },
    ]);
  });
});
