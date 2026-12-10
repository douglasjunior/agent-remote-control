import type { PreviewView } from './preview-view.js';
import { requestedPreview } from './use-preview-choice.js';


const view = (previews: string[]): PreviewView => ({ configured: true, previews, state: { status: 'stopped', reason: 'not-started' } });

describe('requestedPreview', () => {
  it('should ask for the wanted preview while the project offers it, or before the server said what it offers', () => {
    expect(requestedPreview('admin', undefined, null)).toBe('admin');
    expect(requestedPreview('admin', undefined, view(['store', 'admin']))).toBe('admin');
  });

  it('should leave the choice to the server for no wanted preview, a refused one or one the project no longer offers', () => {
    expect(requestedPreview(undefined, undefined, view(['store']))).toBeUndefined();
    expect(requestedPreview('admin', 'admin', null)).toBeUndefined();
    expect(requestedPreview('admin', undefined, view(['store']))).toBeUndefined();
  });
});
