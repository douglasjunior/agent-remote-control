import { PREVIEW_TICKET_QUERY_PARAM, previewTicketUrl } from './preview.js';


describe('previewTicketUrl', () => {
  it('should put the encoded ticket in the query parameter of the proxy origin', () => {
    const url = new URL(previewTicketUrl('http://arc.local:5201', 'a/b+c'));

    expect(url.origin).toBe('http://arc.local:5201');
    expect(url.searchParams.get(PREVIEW_TICKET_QUERY_PARAM)).toBe('a/b+c');
  });
});
