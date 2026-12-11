import type { PreviewServiceState } from '@agent-remote-control/protocol/preview';

import { failedEntries, timelineOf } from './preview-timeline-model.js';
import type { PreviewView } from './preview-view.js';


const view = (services: PreviewServiceState[], setup: Extract<PreviewView['state'], { status: 'active' }>['setup'] = []): PreviewView =>
  ({ configured: true, previews: ['web'], state: { status: 'active', setup, services } });

describe('timelineOf', () => {
  it('should list nothing for a preview that is unknown or stopped', () => {
    expect(timelineOf(null, 'web')).toEqual([]);
    expect(timelineOf({ configured: true, previews: ['web'], state: { status: 'stopped', reason: 'idle' } }, 'web')).toEqual([]);
  });

  it('should list the setup steps, then each phase of each service with the phases before the current one done', () => {
    const entries = timelineOf(view([
      { name: 'api', web: false, dependsOn: [], phases: ['prepare', 'start'], status: 'starting', phase: 'prepare' },
      { name: 'web', web: true, dependsOn: ['api'], phases: ['prepare', 'start'], status: 'failed', phase: 'start', error: 'x', code: 'preview.serviceStopped' },
      { name: 'admin', web: true, dependsOn: [], phases: ['start'], status: 'waiting' },
    ], [{ name: 'install', status: 'done' }]), 'web');

    expect(entries.map(({ key, status, needed }) => [key, status, needed])).toEqual([
      ['setup:install', 'done', true],
      ['service:api:prepare', 'running', true],
      ['service:api:start', 'waiting', true],
      ['service:web:prepare', 'done', true],
      ['service:web:start', 'failed', true],
      ['service:admin:start', 'waiting', false],
    ]);
    expect(entries[4].failure).toEqual({ error: 'x', code: 'preview.serviceStopped' });
  });

  it('should put the causes first, the shown service\'s own before the others, and leave out what it does not need', () => {
    const entries = timelineOf(view([
      { name: 'db', web: false, dependsOn: [], phases: ['start'], status: 'failed', phase: 'start', error: 'db' },
      { name: 'web', web: true, dependsOn: ['db'], phases: ['start'], status: 'failed', phase: 'start', error: 'web' },
      { name: 'admin', web: true, dependsOn: [], phases: ['start'], status: 'failed', phase: 'start', error: 'admin' },
    ], [{ name: 'install', status: 'failed', error: 'install' }]), 'web');

    expect(failedEntries(entries, 'web').map(entry => entry.key)).toEqual(['service:web:start', 'setup:install', 'service:db:start']);
    expect(timelineOf(view([], []), null)).toEqual([]);
  });

  it('should put a failure that only says a dependency did not start after its cause', () => {
    const entries = timelineOf(view([
      { name: 'api', web: false, dependsOn: [], phases: ['prepare', 'start'], status: 'failed', phase: 'prepare', error: 'migrations' },
      { name: 'web', web: true, dependsOn: ['api'], phases: ['start'], status: 'failed', phase: 'start', error: 'api', code: 'preview.dependencyFailed', params: { dependency: 'api' } },
    ]), 'web');

    expect(failedEntries(entries, 'web').map(entry => entry.key)).toEqual(['service:api:prepare', 'service:web:start']);
  });
});
