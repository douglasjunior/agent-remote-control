import { outputSourceKey, PREVIEW_TICKET_QUERY_PARAM, previewTicketUrl, setupProgress } from './preview.js';


describe('previewTicketUrl', () => {
  it('should put the encoded ticket in the query parameter of the proxy origin', () => {
    const url = new URL(previewTicketUrl('http://arc.local:5201', 'a/b+c'));

    expect(url.origin).toBe('http://arc.local:5201');
    expect(url.searchParams.get(PREVIEW_TICKET_QUERY_PARAM)).toBe('a/b+c');
  });
});

describe('setupProgress', () => {
  it('should say a setup failed, runs or is done from its steps', () => {
    const active = (setup: Parameters<typeof setupProgress>[0]['setup']) => setupProgress({ status: 'active', setup, services: [] });

    expect(active([])).toBe('done');
    expect(active([{ name: 'install', status: 'done' }, { name: 'generate', status: 'waiting' }])).toBe('running');
    expect(active([{ name: 'install', status: 'failed', error: 'x' }, { name: 'generate', status: 'waiting' }])).toBe('failed');
  });
});

describe('outputSourceKey', () => {
  it('should name a setup step and a phase of a service apart', () => {
    expect(outputSourceKey({ kind: 'setup', step: 'install' })).toBe('setup:install');
    expect(outputSourceKey({ kind: 'service', service: 'api', phase: 'prepare' })).toBe('service:api:prepare');
  });
});
