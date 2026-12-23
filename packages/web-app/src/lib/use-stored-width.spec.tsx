import { afterEach, beforeEach, describe, expect, it, rs } from '@rstest/core';
import { act, renderHook } from '@testing-library/react';

import { useStoredWidth } from './use-stored-width.js';


describe('useStoredWidth', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    rs.restoreAllMocks();
  });

  it('should start with the default width when nothing is stored', () => {
    expect(renderHook(() => useStoredWidth('k')).result.current[0]).toBeNull();
  });

  it.each(['wide', '-20', '0', 'Infinity'])('should ignore the stored value %s', (stored) => {
    localStorage.setItem('k', stored);

    expect(renderHook(() => useStoredWidth('k')).result.current[0]).toBeNull();
  });

  it('should store the width, restore it in a new mount and forget it for the default one', () => {
    const first = renderHook(() => useStoredWidth('k'));
    act(() => first.result.current[1](360));
    expect(first.result.current[0]).toBe(360);
    expect(renderHook(() => useStoredWidth('k')).result.current[0]).toBe(360);

    act(() => first.result.current[1](null));

    expect(first.result.current[0]).toBeNull();
    expect(localStorage.getItem('k')).toBeNull();
  });

  it('should keep working in memory when storage throws', () => {
    for (const method of ['getItem', 'setItem', 'removeItem'] as const) {
      rs.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new Error('blocked');
      });
    }
    const { result } = renderHook(() => useStoredWidth('k'));
    expect(result.current[0]).toBeNull();

    act(() => result.current[1](360));
    expect(result.current[0]).toBe(360);
    act(() => result.current[1](null));
    expect(result.current[0]).toBeNull();
  });
});
