import { renderHook } from '@testing-library/react';

import { resetWindowWidth, setWindowWidth } from '../test/window-width.js';

import { useWindowWidth } from './use-window-width.js';


describe('useWindowWidth', () => {
  afterEach(() => {
    rs.restoreAllMocks();
    resetWindowWidth();
  });

  it('should follow the width of the window as it changes', () => {
    setWindowWidth(900);
    const { result } = renderHook(() => useWindowWidth());
    expect(result.current).toBe(900);

    setWindowWidth(1600);

    expect(result.current).toBe(1600);
  });

  it('should stop listening once unmounted', () => {
    const removed = rs.spyOn(window, 'removeEventListener');
    const { unmount } = renderHook(() => useWindowWidth());

    unmount();

    expect(removed).toHaveBeenCalledWith('resize', expect.any(Function));
  });
});
