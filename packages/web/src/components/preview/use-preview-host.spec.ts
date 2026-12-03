import { renderHook, waitFor } from '@testing-library/react';

import { usePreviewHost } from './use-preview-host';


describe('usePreviewHost', () => {
  afterEach(() => {
    rs.unstubAllGlobals();
  });

  it('should ask nothing while inactive', () => {
    const fetch = rs.fn();
    rs.stubGlobal('fetch', fetch);

    const { result } = renderHook(() => usePreviewHost(false));

    expect(result.current).toEqual({ status: 'loading' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('should read the preview domain once active', async () => {
    rs.stubGlobal('fetch', rs.fn(async () => new Response(JSON.stringify({ host: 'preview.example.com' }))));

    const { result } = renderHook(() => usePreviewHost(true));

    await waitFor(() => expect(result.current).toEqual({ status: 'ready', host: 'preview.example.com' }));
  });
});
