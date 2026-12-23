import { act, fireEvent } from '@testing-library/react';


const defaultWidth = window.innerWidth;

/** Resizes the window the way a browser does: `innerWidth` changes and `resize` fires. */
export function setWindowWidth(width: number): void {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width });
  act(() => {
    fireEvent(window, new Event('resize'));
  });
}

export function resetWindowWidth(): void {
  setWindowWidth(defaultWidth);
}
