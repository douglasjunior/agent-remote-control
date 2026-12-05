import { isDocumentRequest, RESTARTING_PAGE_HTML, RESTARTING_PAGE_LIMIT_MS, RESTARTING_PAGE_POLL_MS } from './preview-restarting-page.util.js';


describe('restarting page', () => {
  describe('isDocumentRequest', () => {
    it.each(['document', 'iframe', 'frame', 'Document'])('should take Sec-Fetch-Dest %s as a page', (dest) => {
      expect(isDocumentRequest('GET', dest, '*/*')).toBe(true);
    });

    it.each(['script', 'empty', 'image', 'style'])('should take Sec-Fetch-Dest %s as an asset, whatever Accept says', (dest) => {
      expect(isDocumentRequest('GET', dest, 'text/html')).toBe(false);
    });

    it('should fall back to Accept when there is no Sec-Fetch-Dest', () => {
      expect(isDocumentRequest('GET', undefined, 'text/html,application/xhtml+xml;q=0.9')).toBe(true);
      expect(isDocumentRequest('GET', undefined, '*/*')).toBe(false);
      expect(isDocumentRequest('GET', undefined, undefined)).toBe(false);
    });

    it('should never take a method other than GET as a page', () => {
      expect(isDocumentRequest('POST', 'document', 'text/html')).toBe(false);
    });
  });

  describe('the page script', () => {
    type FakePage = { title: string; detail: string; reloads: number; fetches: number };

    function run(answers: (() => Promise<{ status: number }>)[]): FakePage {
      const page: FakePage = { title: '', detail: '', reloads: 0, fetches: 0 };
      const elements: Record<string, { textContent: string }> = {
        title: { set textContent(value: string) { page.title = value; } } as { textContent: string },
        detail: { set textContent(value: string) { page.detail = value; } } as { textContent: string },
      };
      const script = /<script>([\s\S]*?)<\/script>/.exec(RESTARTING_PAGE_HTML)![1]!;
      new Function('document', 'location', 'fetch', script)(
        { getElementById: (id: string) => elements[id] },
        { href: 'http://host/deep', reload: () => { page.reloads += 1; } },
        () => answers[Math.min(page.fetches++, answers.length - 1)]!(),
      );
      return page;
    }

    beforeEach(() => {
      rs.useFakeTimers();
    });
    afterEach(() => {
      rs.useRealTimers();
    });

    it('should reload once something other than 502 answers', async () => {
      const page = run([() => Promise.resolve({ status: 502 }), () => Promise.reject(new Error('down')), () => Promise.resolve({ status: 200 })]);

      await rs.advanceTimersByTimeAsync(RESTARTING_PAGE_POLL_MS * 3);

      expect(page.fetches).toBe(3);
      expect(page.reloads).toBe(1);
    });

    it('should stop asking and say so after the limit', async () => {
      const page = run([() => Promise.resolve({ status: 502 })]);

      await rs.advanceTimersByTimeAsync(RESTARTING_PAGE_LIMIT_MS + RESTARTING_PAGE_POLL_MS * 2);
      const fetches = page.fetches;
      await rs.advanceTimersByTimeAsync(RESTARTING_PAGE_POLL_MS * 5);

      expect(page.reloads).toBe(0);
      expect(page.title).toBe('The app isn\'t answering.');
      expect(page.detail).toBe('Check the preview panel.');
      expect(page.fetches).toBe(fetches);
    });
  });
});
