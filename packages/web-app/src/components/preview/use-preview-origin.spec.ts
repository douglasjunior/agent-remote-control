import { renderHook, waitFor } from '@testing-library/react';

import { usePreviewOrigin } from './use-preview-origin';


describe('usePreviewOrigin', () => {
  afterEach(() => {
    rs.unstubAllGlobals();
  });

  it('should ask nothing while inactive', () => {
    const fetch = rs.fn();
    rs.stubGlobal('fetch', fetch);

    const { result } = renderHook(() => usePreviewOrigin(false));

    expect(result.current).toEqual({ status: 'loading' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('should read the preview origin once active', async () => {
    rs.stubGlobal('fetch', rs.fn(async () => new Response(JSON.stringify({ origin: 'https://preview.example.com' }))));

    const { result } = renderHook(() => usePreviewOrigin(true));

    await waitFor(() => expect(result.current).toEqual({ status: 'ready', origin: 'https://preview.example.com' }));
  });
});
