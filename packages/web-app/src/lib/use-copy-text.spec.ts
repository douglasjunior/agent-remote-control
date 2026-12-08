import { act, renderHook } from '@testing-library/react';
import type { MouseEvent } from 'react';

import { stubClipboard } from '../test/clipboard.js';

import { COPY_STATUS_RESET_MS, useCopyText } from './use-copy-text.js';


function clickEvent() {
  return { currentTarget: document.createElement('button') } as unknown as MouseEvent<HTMLElement>;
}

describe('useCopyText', () => {
  afterEach(() => {
    rs.useRealTimers();
  });

  it('should reset status to idle after copied and after failed', async () => {
    rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    stubClipboard({ secure: true, writeText: rs.fn(async () => undefined) });
    const { result } = renderHook(({ text }) => useCopyText(text), { initialProps: { text: 'first' } });
    expect(result.current.status).toBe('idle');

    await act(async () => {
      await result.current.copy(clickEvent());
    });
    expect(result.current.status).toBe('copied');

    act(() => rs.advanceTimersByTime(COPY_STATUS_RESET_MS - 1));
    expect(result.current.status).toBe('copied');

    act(() => rs.advanceTimersByTime(1));
    expect(result.current.status).toBe('idle');

    stubClipboard({ secure: false, execCommand: () => false });
    await act(async () => {
      await result.current.copy(clickEvent());
    });
    expect(result.current.status).toBe('failed');

    act(() => rs.advanceTimersByTime(COPY_STATUS_RESET_MS));
    expect(result.current.status).toBe('idle');
  });

  it('should restart the reset timer when copied again before it expires', async () => {
    rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    stubClipboard({ secure: true, writeText: rs.fn(async () => undefined) });
    const { result } = renderHook(({ text }) => useCopyText(text), { initialProps: { text: 'first' } });

    await act(async () => {
      await result.current.copy(clickEvent());
    });
    act(() => rs.advanceTimersByTime(COPY_STATUS_RESET_MS / 2));

    await act(async () => {
      await result.current.copy(clickEvent());
    });
    act(() => rs.advanceTimersByTime(COPY_STATUS_RESET_MS / 2));
    expect(result.current.status).toBe('copied');

    act(() => rs.advanceTimersByTime(COPY_STATUS_RESET_MS / 2));
    expect(result.current.status).toBe('idle');
  });

  it('should reset status to idle immediately when text changes', async () => {
    rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    stubClipboard({ secure: true, writeText: rs.fn(async () => undefined) });
    const { result, rerender } = renderHook(({ text }) => useCopyText(text), { initialProps: { text: 'first' } });

    await act(async () => {
      await result.current.copy(clickEvent());
    });
    expect(result.current.status).toBe('copied');

    rerender({ text: 'second' });
    expect(result.current.status).toBe('idle');
  });

  it('should ignore a copy that finishes after text has changed', async () => {
    let resolveWrite!: () => void;
    const writeText = rs.fn(() => new Promise<void>((resolve) => {
      resolveWrite = resolve;
    }));
    stubClipboard({ secure: true, writeText });
    const { result, rerender } = renderHook(({ text }) => useCopyText(text), { initialProps: { text: 'first' } });

    let pending!: Promise<void>;
    act(() => {
      pending = result.current.copy(clickEvent());
    });
    rerender({ text: 'second' });

    await act(async () => {
      resolveWrite();
      await pending;
    });
    expect(result.current.status).toBe('idle');
  });
});
