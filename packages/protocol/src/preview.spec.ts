import {
  outputSourceKey,
  PREVIEW_PAGE_BACK_MESSAGE,
  PREVIEW_TICKET_QUERY_PARAM,
  previewPageReportSchema,
  previewTicketUrl,
  setupProgress,
  withoutQueryParam,
  withQueryParam,
} from './preview.js';


describe('previewTicketUrl', () => {
  it('should put the encoded ticket in the query parameter of the proxy origin', () => {
    const url = new URL(previewTicketUrl('http://arc.local:5201', 'a/b+c'));

    expect(url.origin).toBe('http://arc.local:5201');
    expect(url.searchParams.get(PREVIEW_TICKET_QUERY_PARAM)).toBe('a/b+c');
  });

  it.each([
    ['/', '/?__arc_ticket=t'],
    ['/a/b', '/a/b?__arc_ticket=t'],
    ['/a?flag&q=%20x', '/a?flag&q=%20x&__arc_ticket=t'],
    ['/a?', '/a?__arc_ticket=t'],
    ['/a#/route?x=1', '/a?__arc_ticket=t#/route?x=1'],
    ['/a?q=1#top', '/a?q=1&__arc_ticket=t#top'],
  ])('should append the ticket to the path %s', (path, expected) => {
    expect(previewTicketUrl('http://arc.local:5201', 't', path)).toBe(`http://arc.local:5201${expected}`);
  });
});

describe('withQueryParam', () => {
  it.each([
    ['/a', '/a?s=1'],
    ['/a?', '/a?s=1'],
    ['/a?flag&q=%20x', '/a?flag&q=%20x&s=1'],
    ['/a#top', '/a?s=1#top'],
    ['/a?q=1#/r?x=1', '/a?q=1&s=1#/r?x=1'],
  ])('should add the parameter after the ones %s has', (address, expected) => {
    expect(withQueryParam(address, 's', '1')).toBe(expected);
  });

  it('should encode the value', () => {
    expect(withQueryParam('/a', 's', 'a b&c')).toBe('/a?s=a%20b%26c');
  });
});

describe('withoutQueryParam', () => {
  it.each([
    ['/a', '/a'],
    ['/a?', '/a?'],
    ['/a?flag&q=%20x+y', '/a?flag&q=%20x+y'],
    ['/a?t=1', '/a'],
    ['/a?t', '/a'],
    ['/a?t=1&', '/a'],
    ['/a?flag&t=1&q=%20', '/a?flag&q=%20'],
    ['/a?t=1&b=2&t=3', '/a?b=2'],
    ['/a?%74=1&b', '/a?b'],
    ['/a??t=1', '/a??t=1'],
    ['/a?tt=1&at=2', '/a?tt=1&at=2'],
    ['/a?t=1#x?t=2', '/a#x?t=2'],
    ['/a#x?t=2', '/a#x?t=2'],
  ])('should take the parameter out of %s textually', (address, expected) => {
    expect(withoutQueryParam(address, 't')).toBe(expected);
  });
});

describe('preview page messages', () => {
  const report = { arcPreview: 1, type: 'page.at', path: '/a?b#c', canGoBack: true };

  it('should read where the page of a preview is', () => {
    expect(previewPageReportSchema.parse(report)).toEqual(report);
  });

  it.each([
    ['a path that is not absolute', { path: 'https://evil.example/' }],
    ['a path that is too long', { path: `/${'a'.repeat(8192)}` }],
    ['another message', { type: 'socket.open' }],
    ['another protocol', { arcPreview: 2 }],
    ['a missing history flag', { canGoBack: undefined }],
  ])('should refuse %s', (_name, change) => {
    expect(previewPageReportSchema.safeParse({ ...report, ...change }).success).toBe(false);
  });

  it('should ask the page to go back', () => {
    expect(PREVIEW_PAGE_BACK_MESSAGE).toEqual({ arcPreview: 1, type: 'page.back' });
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
